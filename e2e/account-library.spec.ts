import { PGlite } from '@electric-sql/pglite'
import { expect, test } from '@playwright/test'
import Fastify, { type InjectOptions } from 'fastify'
import { join } from 'node:path'
import { motionRoutes, type MotionDatabase, type MotionQueryable } from '../server/index'
import type { LessonDocument } from '../src/library/storage'

const teacher = { uid: '11111111-0000-4000-8000-000000000000', email: 'teacher@example.test' }
const colleague = { uid: '22222222-0000-4000-8000-000000000000', email: 'colleague@example.test' }
const original = 'Велосипедисты едут вдогонку'
const saved = 'Урок в аккаунте'
const concurrent = 'Версия с другого устройства'
const statement = 'Сравните координаты двух велосипедистов.'
const note = 'Сначала найдём путь каждого участника.'

function bind(connection: Pick<PGlite, 'query' | 'exec'>): MotionQueryable {
  return {
    async query<Row extends object>(sql: string, parameters?: readonly unknown[]) {
      const result = await connection.query<Row>(sql, parameters && [...parameters])
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length }
    },
    async exec(sql) {
      await connection.exec(sql)
    },
  }
}

test.use({ viewport: { width: 1440, height: 900 } })

test('the account library stores authored lessons and protects conflicting and switched sessions', async ({ page, baseURL }) => {
  test.skip(process.env.MOTION_E2E_CLOUD !== '1', 'The account library requires the opt-in frontend build')
  test.setTimeout(45_000)
  if (!baseURL) throw new Error('Expected a Motion test URL')

  const publicOrigin = new URL(baseURL).origin
  const engine = await PGlite.create()
  const host = Fastify()
  let releasePreview: (() => void) | undefined
  try {
    const database: MotionDatabase = {
      ...bind(engine),
      transaction: run => engine.transaction(connection => run(bind(connection))),
    }
    await database.exec('create table public.users (id uuid primary key)')
    await database.query('insert into public.users (id) values ($1), ($2)', [teacher.uid, colleague.uid])

    // Simulate only the shared identity service. Motion routes and PostgreSQL data are real.
    let account = teacher
    host.get('/api/auth/me', async () => account)
    await host.register(motionRoutes, {
      db: database,
      prefix: '/motion/api',
      publicOrigin,
      requireStorageSession: async request => {
        if (request.headers['x-expected-account'] === account.uid) return account.uid
        throw Object.assign(new Error('The session changed'), { statusCode: 409, code: 'account-mismatch' })
      },
    })
    const writes: string[] = []
    let holdPreview: (() => Promise<void>) | undefined
    await page.route(url => url.origin === publicOrigin && (url.pathname.startsWith('/motion/api/') || url.pathname === '/api/auth/me'), async route => {
      const request = route.request()
      const method = request.method() as InjectOptions['method']
      const url = new URL(request.url())
      if (method === 'PUT') writes.push(url.pathname)
      const response = await host.inject({
        method, url: url.pathname + url.search,
        headers: await request.allHeaders(), payload: request.postDataBuffer() ?? undefined,
      })
      if (method === 'GET' && url.pathname === writes[0]) await holdPreview?.()
      await route.fulfill({ status: response.statusCode, contentType: 'application/json', body: response.body })
    })

    await page.goto('/motion/')
    const board = page.getByRole('heading', { name: original, exact: true })
    await expect(board).toBeVisible()
    await page.getByRole('button', { name: 'Редактировать условие', exact: true }).click()
    const editor = page.getByRole('dialog', { name: 'Редактировать условие' })
    await editor.getByRole('textbox', { name: 'Текст условия', exact: true }).fill(statement)
    await editor.getByRole('button', { name: 'Применить', exact: true }).click()
    await page.getByRole('button', { name: 'Решение', exact: true }).click()
    await page.getByRole('button', { name: 'Добавить шаг', exact: true }).click()
    const step = page.getByRole('textbox', { name: 'Шаг 1', exact: true })
    await step.fill(note)

    const library = page.getByRole('dialog', { name: 'Библиотека' })
    async function openAccount() {
      await page.getByRole('button', { name: 'Библиотека', exact: true }).click()
      await library.getByRole('button', { name: 'Мои задачи', exact: true }).click()
      await library.getByRole('button', { name: 'В аккаунте', exact: true }).click()
    }
    await openAccount()
    const preview = (title: string) => library.getByRole('button', { name: 'Просмотреть урок «' + title + '»', exact: true })
    await expect(library.getByText(teacher.email)).toBeVisible()
    await library.getByRole('textbox', { name: 'Название нового урока' }).fill(saved)
    await library.getByRole('button', { name: 'Сохранить текущий урок в аккаунте' }).click()
    await preview(saved).click()
    await expect(library.getByText(statement, { exact: true })).toBeVisible()
    await expect(library.getByText('Авторское условие может отличаться от настроек сцены.')).toBeVisible()
    const lookup = await host.inject({ url: writes[0], headers: { 'x-expected-account': teacher.uid } })
    expect(lookup.statusCode).toBe(200)
    const record = lookup.json<{ revision: number; document: LessonDocument }>()
    expect(record.document.notes[0].text).toBe(note)
    expect(record.document.statementOverride).toBe(statement)

    const otherDevice = await host.inject({
      method: 'PUT', url: writes[0],
      headers: { 'x-expected-account': teacher.uid, origin: publicOrigin, 'if-match': '"' + record.revision + '"' },
      payload: { document: { ...record.document, lesson: { ...record.document.lesson, title: concurrent } } },
    })
    expect(otherDevice.statusCode).toBe(200)
    const replace = library.getByRole('button', { name: 'Заменить эту версию текущим уроком' })
    const confirmation = library.getByRole('region', { name: 'Заменить версию в аккаунте?', exact: true })
    const replaceConfirmed = confirmation.getByRole('button', { name: 'Заменить версию', exact: true })
    await replace.click()
    await expect(confirmation).toContainText(saved)
    await expect(confirmation).toContainText(original)
    expect(writes).toHaveLength(1)
    await replaceConfirmed.click()
    await expect(library.getByRole('alert')).toContainText('Версия в аккаунте изменилась')
    const qaDir = process.env.MOTION_QA_DIR
    if (qaDir) await page.screenshot({ path: join(qaDir, 'account-conflict.png'), animations: 'disabled' })
    const conflict = library.getByRole('region', { name: 'Незавершённое действие' })
    await conflict.getByRole('button', { name: 'Посмотреть версию в аккаунте' }).click()
    await expect(library.getByRole('heading', { name: concurrent, exact: true })).toBeVisible()
    await conflict.getByRole('button', { name: 'Сохранить отдельным уроком в аккаунте' }).click()
    await expect(preview('Погоня велосипедистов')).toBeVisible()
    await preview(concurrent).click()
    await expect(replace).toBeEnabled()

    const previousWrites = writes.length
    await replace.click()
    account = colleague
    await replaceConfirmed.click()
    await expect(library.getByRole('alert')).toContainText('Сеанс аккаунта изменился')
    await expect(library.getByText(colleague.email)).toBeVisible()
    await expect(library.getByText('Сохранённых уроков в аккаунте пока нет.')).toBeVisible()
    await expect(library.getByText(concurrent, { exact: true })).toBeHidden()
    expect(writes).toHaveLength(previousWrites)

    account = teacher
    await library.getByRole('button', { name: 'Обновить', exact: true }).click()
    await expect(library.getByText(teacher.email)).toBeVisible()
    const previewInFlight = new Promise<void>(started => {
      holdPreview = () => {
        holdPreview = undefined
        return new Promise<void>(release => {
          releasePreview = release
          started()
        })
      }
    })
    const renderedPreviews = await library.evaluateHandle(dialog => {
      const titles: string[] = []
      const observer = new MutationObserver(() => {
        const heading = dialog.querySelector('.motion-cloud__preview h3')
        if ((dialog as HTMLDialogElement).open && heading?.textContent && !heading.closest('[hidden]')) titles.push(heading.textContent)
      })
      observer.observe(dialog, { childList: true, subtree: true })
      return { titles, observer }
    })
    await preview(concurrent).click()
    await previewInFlight
    await library.getByRole('button', { name: 'Закрыть библиотеку' }).click()
    account = colleague
    await openAccount()
    releasePreview?.()
    await expect(library.getByText(colleague.email)).toBeVisible()
    await expect(library.getByText('Сохранённых уроков в аккаунте пока нет.')).toBeVisible()
    expect(await renderedPreviews.evaluate(({ titles, observer }) => {
      observer.disconnect()
      return titles
    })).toEqual([])
    await renderedPreviews.dispose()

    await library.getByRole('button', { name: 'Приостановить доступ в этой вкладке' }).click()
    await expect(library.getByText(colleague.email)).toBeHidden()
    await library.getByRole('button', { name: 'Возобновить доступ к аккаунту' }).click()
    await expect(library.getByText(colleague.email)).toBeVisible()
    await library.getByRole('button', { name: 'Закрыть библиотеку' }).click()
    await expect(board).toBeVisible()
    await expect(step).toHaveValue(note)
  } finally {
    releasePreview?.()
    await host.close()
    await engine.close()
  }
})
