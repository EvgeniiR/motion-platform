import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'
import { colleague, demoPassword, startPublishingHost, teacher } from './support/publishing-host'

const taskTitle = 'Догнать велосипедиста после отметки'
const guestTitle = 'Черновик гостя'
const privateNote = 'Личная заметка преподавателя для следующего урока'
const publicNote = 'Сравните пути через один час от старта.'
const privateSample = '413/17'
const privateMarker = '413/71'
const teacherLessonId = 'teacher-private-draft'
const publicSample = '18'
const byline = 'Математический кружок'
const statement = 'Оба выезжают из пункта А. Найдите момент встречи после второго старта.'

async function screenshot(page: Page, name: string) {
  const output = process.env.MOTION_QA_DIR
  if (output) await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' })
}

async function seedDraft(page: Page, document: LessonDocument) {
  await page.addInitScript(({ key, draft }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft))
  }, { key: DRAFT_STORAGE_KEY, draft: document })
}

async function readDraft(page: Page): Promise<LessonDocument> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), DRAFT_STORAGE_KEY)
}

async function signIn(page: Page, origin: string, account: typeof teacher) {
  const result = await page.request.post(origin + '/api/auth/login', {
    data: { email: account.email, password: demoPassword },
  })
  expect(result.ok()).toBe(true)
}

async function openLibrary(page: Page) {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click()
  return page.getByRole('dialog', { name: 'Библиотека' })
}

async function browse(page: Page) {
  const library = await openLibrary(page)
  await library.getByRole('button', { name: 'Задачи учителей', exact: true }).click()
  await expect(library.getByRole('region', { name: 'Опубликованные задачи' })).toHaveAttribute('aria-busy', 'false')
  return library
}

async function owner(page: Page) {
  const library = await openLibrary(page)
  await library.getByRole('button', { name: 'Мои публикации', exact: true }).click()
  return library.getByRole('region', { name: 'Мои публикации', exact: true })
}

async function enterPublicSample(page: Page, kind: 'copy' | 'task') {
  const preview = page.getByRole('region', { name: kind === 'copy' ? 'Поделиться копией' : 'Опубликовать в задачнике' })
  const sample = preview.getByRole('textbox', { name: /Пробное значение для «Скорость второго велосипедиста/ })
  const submit = preview.getByRole('button', { name: kind === 'copy' ? 'Создать ссылку' : 'Опубликовать', exact: true })
  await expect(sample).toHaveValue('')
  await expect(submit).toBeDisabled()
  await sample.fill(publicSample)
  return { preview, submit, consent: preview.getByRole('checkbox', { name: 'Подтверждаю, что эти материалы можно включить в копию' }) }
}

function snapshotResponse(page: Page, path: string) {
  return page.waitForResponse(response =>
    new URL(response.url()).pathname === path && response.request().method() === 'GET')
}

function snapshotFrom(body: unknown) {
  if (!body || typeof body !== 'object' || !('snapshot' in body)) throw new Error('No snapshot in response')
  const value = body.snapshot
  if (!value || typeof value !== 'object' || !('lesson' in value)) throw new Error('Malformed snapshot response')
  return value as { lesson: LessonDocument['lesson']; notes?: LessonDocument['notes']; statementOverride?: string }
}

test.use({ viewport: { width: 1440, height: 900 } })

test('a teacher and guest share and publish independent snapshots', async ({ page, browser }) => {
  test.skip(process.env.MOTION_E2E_PUBLISHING !== '1', 'Publishing is enabled by an opt-in production build')
  test.setTimeout(70_000)
  const databaseDirectory = await mkdtemp(join(tmpdir(), 'motion-publishing-'))
  let site = await startPublishingHost({ databaseDirectory })
  const guest = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
  const other = await browser.newPage({ locale: 'ru-RU' })
  const linkRecipient = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
  try {
    const privateLesson = structuredClone(catalog[0])
    privateLesson.id = teacherLessonId
    privateLesson.title = taskTitle
    const hidden = privateLesson.parameters.find(parameter => parameter.id === 'second-speed')
    if (!hidden) throw new Error('The chase fixture needs a second cyclist')
    hidden.given = false
    hidden.value = privateSample
    const marker = privateLesson.parameters.find(parameter => parameter.id === 'marker-m')!
    marker.given = false
    marker.value = privateMarker

    await signIn(page, site.origin, teacher)
    await seedDraft(page, {
      version: 2, lesson: privateLesson, statementOverride: statement,
      notes: [{ id: 'private-step', text: privateNote, at: '30' }],
    })
    await seedDraft(guest, { version: 2, lesson: { ...catalog[0], title: guestTitle }, notes: [] })
    await page.goto(site.address)
    await expect(page.getByRole('heading', { name: taskTitle, exact: true })).toBeVisible()
    const manage = await owner(page)
    await manage.getByRole('button', { name: 'Создать ссылку на копию', exact: true }).click()
    const share = await enterPublicSample(page, 'copy')
    const markerSample = share.preview.getByRole('textbox', { name: /Пробное значение для «Координата отметки М/ })
    const substitutions = share.preview.getByRole('region', { name: 'Пробные значения в копии', exact: true })
    await expect(markerSample).toHaveValue('')
    await expect(substitutions).toBeHidden()
    await expect(share.preview.getByText('Введите пробное значение для каждой неизвестной величины', { exact: false })).toBeVisible()
    await expect(share.submit).toBeDisabled()
    await markerSample.fill('6')
    await expect(substitutions).toContainText('Координата отметки М')
    await expect(substitutions).toContainText('6 км')
    await expect(substitutions).toContainText('Скорость второго велосипедиста')
    await expect(substitutions).toContainText('18 км/ч')
    await expect(substitutions).not.toContainText(/413\/(17|71)/)
    await expect(share.preview.getByRole('checkbox', { name: 'Включить шаги из тетради' })).not.toBeChecked()
    await expect(share.preview.getByText(privateNote, { exact: true })).toBeHidden()
    await expect(share.submit).toBeDisabled()
    await share.consent.check()
    await markerSample.fill('7')
    await expect(substitutions).toContainText('7 км')
    await expect(share.consent).not.toBeChecked()
    await expect(share.submit).toBeDisabled()
    await markerSample.fill('6')
    await share.consent.check()
    await screenshot(page, 'teacher-copy-preview')
    const attempts: string[] = []
    let tokenFromLostResponse: string | undefined
    let firstSharePayload: { requestId: string; snapshot: unknown } | undefined
    const createShare = site.origin + '/motion/api/shares'
    await page.route(createShare, async route => {
      const request = route.request()
      if (request.method() !== 'POST') return route.continue()
      const payload = request.postDataJSON()
      attempts.push(payload.requestId)
      if (attempts.length > 1) return route.continue()
      firstSharePayload = payload
      const response = await route.fetch()
      if (response.ok()) tokenFromLostResponse = (await response.json()).token
      await route.abort('failed')
    })
    await share.submit.click()
    await expect(share.preview.getByRole('alert')).toBeVisible()
    await expect(substitutions).toContainText('6 км')
    await expect(substitutions).toContainText('18 км/ч')
    await expect(share.consent).toBeChecked()
    expect(tokenFromLostResponse).toMatch(/^[A-Za-z0-9_-]{32}$/)
    await share.submit.click()

    const linkBox = page.getByRole('textbox', { name: 'Ссылка на задачу', exact: true }).first()
    await expect(linkBox).toHaveValue(/\?copy=/)
    const shareUrl = await linkBox.inputValue()
    expect(new URL(shareUrl).searchParams.get('copy')).toBe(tokenFromLostResponse)
    expect(attempts).toHaveLength(2)
    expect(attempts[1]).toBe(attempts[0])
    await page.unroute(createShare)
    await expect(manage.getByRole('region', { name: 'Ваши ссылки и публикации' }).getByRole('listitem')).toHaveCount(1)
    await screenshot(page, 'teacher-copy-link')

    await guest.goto(site.address)
    const browseGuest = await browse(guest)
    await expect(browseGuest.getByRole('button', { name: taskTitle, exact: true })).toHaveCount(0)
    await browseGuest.getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()

    const copyResponse = snapshotResponse(guest, '/motion/api/shares/' + tokenFromLostResponse)
    await guest.goto(shareUrl)
    await expect(guest.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer')
    const guestPreview = guest.getByRole('region', { name: 'Предпросмотр задачи' })
    await expect(guestPreview.getByRole('heading', { name: taskTitle, exact: true })).toBeVisible()
    await expect(guestPreview.getByText(statement, { exact: true })).toBeVisible()
    expect((await readDraft(guest)).lesson.title).toBe(guestTitle)
    const rawCopy: unknown = await (await copyResponse).json()
    const shareSnapshot = snapshotFrom(rawCopy)
    expect(shareSnapshot.lesson.id).toBe('shared-task')
    expect(shareSnapshot.lesson.parameters.find(item => item.id === 'second-speed')).toMatchObject({ value: publicSample, given: false })
    expect(shareSnapshot.lesson.parameters.find(item => item.id === 'marker-m')).toMatchObject({ value: '6', given: false })
    expect(shareSnapshot.notes).toBeUndefined()
    expect(JSON.stringify(rawCopy)).not.toContain(privateNote)
    expect(JSON.stringify(rawCopy)).not.toContain(privateSample)
    expect(JSON.stringify(rawCopy)).not.toContain(privateMarker)
    expect(JSON.stringify(rawCopy)).not.toContain(teacherLessonId)
    expect(JSON.stringify(rawCopy)).not.toContain(teacher.email)
    expect(JSON.stringify(rawCopy)).not.toContain(teacher.uid)
    await screenshot(guest, 'guest-copy-preview')
    await guestPreview.getByRole('button', { name: 'Открыть копию', exact: true }).click()
    await expect(guest.getByRole('heading', { name: taskTitle, exact: true })).toBeVisible()
    const firstCopy = await readDraft(guest)
    expect(firstCopy.lesson.id).not.toBe(shareSnapshot.lesson.id)
    await guest.getByRole('button', { name: 'Решение', exact: true }).click()
    await expect(guest.getByRole('textbox', { name: 'Шаг 1', exact: true })).toHaveCount(0)
    await guest.getByRole('button', { name: 'Добавить шаг', exact: true }).click()
    const personalText = 'Мой способ решения в независимой копии.'
    await guest.getByRole('textbox', { name: 'Шаг 1', exact: true }).fill(personalText)
    await guest.getByRole('button', { name: 'Сохранить', exact: true }).click()
    const save = guest.getByRole('dialog', { name: 'Сохранить урок' })
    const guestCopyTitle = 'Моя копия задачи'
    await save.getByRole('textbox', { name: 'Название версии' }).fill(guestCopyTitle)
    await save.getByRole('button', { name: 'Сохранить версию', exact: true }).click()
    await expect(save).toBeHidden()

    await page.getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
    expect((await readDraft(page)).notes[0].text).toBe(privateNote)
    await page.getByRole('button', { name: 'Решение', exact: true }).click()
    await page.getByRole('textbox', { name: 'Шаг 1', exact: true }).fill(publicNote)
    const publishOwner = await owner(page)
    await publishOwner.getByRole('button', { name: 'Опубликовать задачу', exact: true }).click()
    const publish = await enterPublicSample(page, 'task')
    await publish.preview.getByRole('textbox', { name: /Пробное значение для «Координата отметки М/ }).fill('6')
    await publish.preview.getByRole('checkbox', { name: 'Включить шаги из тетради' }).check()
    await publish.preview.getByRole('textbox', { name: 'Имя автора (необязательно)' }).fill(byline)
    await publish.consent.check()
    await screenshot(page, 'teacher-publication-preview')
    if (process.env.MOTION_QA_DIR) {
      await publish.preview.locator('..').evaluate(element => { element.scrollTop = 0 })
      await screenshot(page, 'teacher-publication-review')
    }
    await publish.submit.click()
    await expect(linkBox).toHaveValue(/\?task=/)
    const publicUrl = await linkBox.inputValue()
    expect(publicUrl).not.toBe(shareUrl)
    await screenshot(page, 'teacher-publication-link')

    const taskbook = await browse(guest)
    await taskbook.getByRole('searchbox', { name: 'Поиск задач' }).fill('догнать')
    const search = guest.waitForResponse(response => new URL(response.url()).searchParams.get('q') === 'догнать')
    await taskbook.getByRole('button', { name: 'Найти', exact: true }).click()
    expect((await (await search).json()).tasks).toMatchObject([{ title: taskTitle }])
    await expect(taskbook.getByRole('button', { name: taskTitle, exact: true })).toBeVisible()
    await expect(taskbook.getByText(byline, { exact: false })).toBeVisible()
    await screenshot(guest, 'guest-public-taskbook')
    const publishedToken = new URL(publicUrl).searchParams.get('task')
    if (!publishedToken) throw new Error('The publication link has no token')
    const publishedPath = '/motion/api/publications/' + publishedToken
    const initialPublication = snapshotResponse(guest, publishedPath)
    await taskbook.getByRole('button', { name: taskTitle, exact: true }).click()
    await expect(guestPreview.getByRole('heading', { name: taskTitle, exact: true })).toBeVisible()
    const publishedSnapshot = snapshotFrom(await (await initialPublication).json())
    await guestPreview.getByRole('button', { name: 'Открыть копию', exact: true }).press('Enter')
    await expect(guest.getByRole('heading', { level: 1, name: taskTitle, exact: true })).toBeFocused()
    await guest.getByRole('button', { name: 'Решение', exact: true }).click()
    await expect(guest.getByRole('textbox', { name: 'Шаг 1', exact: true })).toHaveValue(publicNote)
    const publishedCopy = await readDraft(guest)
    expect(publishedCopy.lesson.id).not.toBe(firstCopy.lesson.id)
    expect(publishedCopy.notes[0].at).toBeUndefined()
    expect((await readDraft(page)).notes[0].at).toBe('30')
    const replacementText = 'Проверяю своё решение после снятия задачи.'
    await guest.getByRole('textbox', { name: 'Шаг 1', exact: true }).fill(replacementText)

    await signIn(other, site.origin, colleague)
    await other.goto(site.address)
    const otherOwner = await owner(other)
    await expect(otherOwner.getByText('У вас пока нет ссылок и публикаций.')).toBeVisible()
    await expect(otherOwner.getByText(taskTitle, { exact: true })).toBeHidden()
    const wrongOwner = await other.request.delete(site.origin + '/motion/api/publications/' + publishedToken, {
      headers: { origin: site.origin, 'x-expected-account': colleague.uid },
    })
    expect(wrongOwner.status()).toBe(404)

    await page.getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
    const remove = await owner(page)
    const records = remove.getByRole('region', { name: 'Ваши ссылки и публикации' })
    const publishedRecord = records.getByRole('listitem').filter({ hasText: 'В задачнике' })
    const copiedRecord = records.getByRole('listitem').filter({ hasText: 'Копия по ссылке' })
    await copiedRecord.getByRole('button', { name: 'Показать ссылку', exact: true }).click()
    await expect(copiedRecord.getByRole('textbox', { name: 'Ссылка на задачу' })).toHaveValue(shareUrl)
    await publishedRecord.getByRole('button', { name: 'Показать ссылку', exact: true }).click()
    await expect(publishedRecord.getByRole('textbox', { name: 'Ссылка на задачу' })).toHaveValue(publicUrl)
    await expect(copiedRecord.getByRole('textbox', { name: 'Ссылка на задачу' })).toHaveCount(0)
    const withdraw = publishedRecord.getByRole('button', { name: 'Убрать из задачника', exact: true })
    await expect(withdraw).toHaveAccessibleDescription('Если убрать задачу из задачника, её прямая ссылка продолжит работать.')
    await withdraw.click()
    await remove.getByRole('button', { name: 'Да, убрать из задачника', exact: true }).click()
    await expect(remove.getByText('Задача убрана из задачника. Ссылка продолжит работать.')).toBeVisible()
    const withdrawnRecord = records.getByRole('listitem').filter({ hasText: 'Убрана из задачника' })
    await expect(withdrawnRecord.getByRole('textbox', { name: 'Ссылка на задачу' })).toHaveValue(publicUrl)
    const guestList = await browse(guest)
    await expect(guestList.getByRole('button', { name: taskTitle, exact: true })).toHaveCount(0)
    await guestList.getByRole('searchbox', { name: 'Поиск задач' }).fill('Догнать')
    await guestList.getByRole('button', { name: 'Найти', exact: true }).click()
    await expect(guestList.getByText('По этому запросу задач нет.')).toBeVisible()
    await guestList.getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
    expect((await readDraft(guest)).lesson.id).toBe(publishedCopy.lesson.id)
    expect((await readDraft(guest)).notes[0].text).toBe(replacementText)
    await site.close()
    site = await startPublishingHost({ port: site.port, databaseDirectory })
    const unlistedPublication = snapshotResponse(linkRecipient, publishedPath)
    await linkRecipient.goto(publicUrl)
    const retainedPreview = linkRecipient.getByRole('region', { name: 'Предпросмотр задачи' })
    await expect(retainedPreview.getByRole('heading', { name: taskTitle, exact: true })).toBeVisible()
    expect(snapshotFrom(await (await unlistedPublication).json())).toEqual(publishedSnapshot)
    await screenshot(linkRecipient, 'guest-retained-publication-link')

    await guest.route(site.origin + '/motion/api/shares/' + tokenFromLostResponse,
      route => route.fulfill({ status: 503, json: { error: { code: 'temporarily-unavailable' } } }), { times: 1 })
    await guest.goto(shareUrl)
    const retry = guestPreview.getByRole('button', { name: 'Повторить загрузку', exact: true })
    await expect(retry).toBeVisible()
    await retry.click()
    await expect(guestPreview.getByRole('heading', { name: taskTitle, exact: true })).toBeVisible()
    await guestPreview.getByRole('button', { name: 'К моему уроку', exact: true }).click()
    expect((await readDraft(guest)).notes[0].text).toBe(replacementText)

    await remove.getByRole('button', { name: /Отозвать/ }).click()
    await remove.getByRole('button', { name: 'Да, отозвать ссылку', exact: true }).click()
    await expect(remove.getByText('Ссылка отозвана.', { exact: true })).toBeVisible()
    const replay = await page.request.post(createShare, {
      headers: { origin: site.origin, 'x-expected-account': teacher.uid },
      data: firstSharePayload,
    })
    expect(replay.ok()).toBe(true)
    expect(await replay.json()).toMatchObject({ token: tokenFromLostResponse, active: false })
    await guest.goto(shareUrl)
    await expect(guestPreview.getByRole('alert')).toContainText('Эта ссылка больше недоступна.')
    await expect(retry).toBeHidden()
    await screenshot(guest, 'guest-revoked-copy-link')
    await guestPreview.getByRole('button', { name: 'К моему уроку', exact: true }).click()
    await expect(guestPreview).toBeHidden()
    await expect(guest).toHaveURL(site.address)
    expect((await readDraft(guest)).notes[0].text).toBe(replacementText)
    const empty = await browse(guest)
    await expect(empty.getByRole('button', { name: taskTitle, exact: true })).toHaveCount(0)
    await empty.getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
    await guest.getByRole('button', { name: 'Библиотека', exact: true }).click()
    const device = guest.getByRole('dialog', { name: 'Библиотека' })
    await device.getByRole('button', { name: 'Мои задачи', exact: true }).click()
    await expect(device.getByRole('button', { name: guestTitle, exact: true })).toBeVisible()
    await device.getByRole('button', { name: guestCopyTitle, exact: true }).click()
    await device.getByRole('button', { name: 'Открыть урок', exact: true }).click()
    await guest.getByRole('button', { name: 'Решение', exact: true }).click()
    await expect(guest.getByRole('textbox', { name: 'Шаг 1', exact: true })).toHaveValue(personalText)
  } finally {
    await linkRecipient.close()
    await other.close()
    await guest.close()
    await site.close()
    await rm(databaseDirectory, { recursive: true, force: true })
  }
})

test('a published bound statement retains its references in an independent guest copy', async ({ page, browser }) => {
  test.skip(process.env.MOTION_E2E_PUBLISHING !== '1', 'Publishing is enabled by an opt-in production build')
  const host = await startPublishingHost()
  const guest = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
  try {
    const lesson = structuredClone(catalog[0])
    lesson.title = 'Велосипедисты и связанные исходные данные'
    const speed = lesson.parameters.find(parameter => parameter.id === 'second-speed')!
    speed.given = false
    speed.value = privateSample
    await signIn(page, host.origin, teacher)
    await seedDraft(page, {
      version: 3, lesson, notes: [],
      statement: { version: 1, nodes: [
        { id: 'intro', kind: 'text', text: 'Проверьте координату отметки ' },
        { id: 'bound-mark', kind: 'reference', reference: { kind: 'landmark', markId: 'm', field: 'coordinate' } },
        { id: 'continued', kind: 'text', text: '. Найдите скорость ' },
        { id: 'bound-speed', kind: 'reference', reference: { kind: 'parameter', paramId: 'second-speed', field: 'value' } },
        { id: 'end', kind: 'text', text: '.' },
      ] },
    })
    await page.goto(host.address)
    const publications = await owner(page)
    await publications.getByRole('button', { name: 'Опубликовать задачу', exact: true }).click()
    const publish = await enterPublicSample(page, 'task')
    await expect(publish.preview).toContainText(/Проверьте координату отметки\s*6\s*км/u)
    await publish.consent.check()
    await publish.submit.click()
    const link = page.getByRole('textbox', { name: 'Ссылка на задачу', exact: true })
    await expect(link).toHaveValue(/\?task=/)
    const url = await link.inputValue()

    await guest.goto(url)
    const preview = guest.getByRole('region', { name: 'Предпросмотр задачи', exact: true })
    await expect(preview).toContainText(/Проверьте координату отметки\s*6\s*км/u)
    await expect(preview).not.toContainText(privateSample)
    await screenshot(guest, 'after-linked-public-statement-preview')
    await preview.getByRole('button', { name: 'Открыть копию', exact: true }).click()
    const bound = guest.getByTestId('statement')
    await expect(bound.locator('[data-reference-id="bound-mark"]')).toHaveText('6 км')
    await expect(bound.locator('[data-reference-id="bound-speed"]')).toHaveAttribute('data-status', 'unknown')
    expect((await readDraft(guest)).version).toBe(3)

    await guest.getByRole('button', { name: 'Настроить сцену', exact: true }).click()
    const settings = guest.getByRole('dialog', { name: 'Настроить сцену', exact: true })
    await settings.getByRole('button', { name: 'Величины', exact: true }).click()
    await settings.getByRole('combobox', { name: 'Выбранная величина' }).selectOption('marker-m')
    await settings.getByTestId('parameter-marker-m').getByRole('textbox', { name: 'Значение', exact: true }).fill('9')
    await settings.getByRole('button', { name: 'Применить', exact: true }).click()
    await expect(bound.locator('[data-reference-id="bound-mark"]')).toHaveText('9 км')
    await expect(bound).not.toContainText(privateSample)
    await screenshot(guest, 'after-linked-public-copy-edited')
    await guest.goto(url)
    await expect(preview).toContainText(/Проверьте координату отметки\s*6\s*км/u)
    expect((await readDraft(guest)).lesson.parameters.find(parameter => parameter.id === 'marker-m')?.value).toBe('9')
  } finally {
    await guest.close()
    await host.close()
  }
})

test('a river preview opens the same proved scene as the recipient and labels the public trial', async ({page, browser}) => {
  test.skip(process.env.MOTION_E2E_PUBLISHING !== '1', 'Publishing is enabled by an opt-in production build')
  const site = await startPublishingHost()
  const recipient = await browser.newPage({ viewport:{width:1024,height:768}, locale:'ru-RU' })
  try {
    const lesson = structuredClone(catalog.find(lesson => lesson.id === 'river-current-from-return')!)
    lesson.parameters.find(parameter => parameter.id === 'voyage')!.value = '364'
    lesson.parameters.find(parameter => parameter.id === 'current')!.value = '413/37'
    await signIn(page, site.origin, teacher)
    await seedDraft(page, {version:4, lesson, notes:[]})
    await page.goto(site.address)
    const publications = await owner(page)
    await publications.getByRole('button', {name:'Создать ссылку на копию', exact:true}).click()
    const preview = page.getByRole('region', {name:'Поделиться копией'})
    const sample = preview.getByRole('textbox', {name:/Пробное значение для/})
    await expect(sample).toHaveValue('')
    await sample.fill('8')
    const scene = preview.locator('.publish-scene')
    const speeds = scene.getByRole('group', {name:'Скорости относительно воды и берега'})
    const rate = scene.locator('[data-actor-id="boat"][data-rate]')
    await expect(scene).toHaveAttribute('data-scene-basis', 'absolute')
    await expect(rate).toHaveAttribute('data-rate', '20')
    await expect(speeds).toBeHidden()
    const substitutions = preview.getByRole('region', {name:'Пробные значения в копии', exact:true})
    await expect(substitutions.getByText('c', {exact:true})).toBeVisible()
    await expect(substitutions).toContainText('8 км/ч')
    await expect(preview.locator('.publish-statement')).toContainText('Найдите скорость течения c (км/ч).')
    await scene.getByRole('button', {name:'Показать пробную сцену', exact:true}).click()
    await expect(scene).toHaveAttribute('data-scene-basis', 'trial')
    await expect(rate).toHaveAttribute('data-rate', '23')
    await expect(speeds).toBeVisible()
    await expect(speeds).toContainText('Относительно воды')
    await expect(speeds).toContainText('Относительно берега')
    await expect(speeds.getByText('+15', {exact:true})).toBeVisible()
    await expect(speeds.getByText('+8', {exact:true})).toBeVisible()
    await expect(speeds.getByText('+23', {exact:true})).toBeVisible()
    await expect(scene.getByText('Пробная сцена для просмотра по ссылке')).toBeVisible()
    await expect(scene.getByTestId('illustration-mismatch')).toBeVisible()
    await screenshot(page, 'river-share-preview-public-trial-desktop')
    await scene.getByRole('button', {name:'Скрыть пробную сцену', exact:true}).click()
    await expect(rate).toHaveAttribute('data-rate', '20')
    await expect(speeds).toBeHidden()
    await scene.getByRole('button', {name:'Скорости', exact:true}).click()
    await expect(speeds.getByText('c км/ч', {exact:true})).toBeVisible()
    await scene.getByRole('checkbox',{name:'Показать вычисленные значения'}).check()
    await expect(speeds.getByText('+5', {exact:true})).toBeVisible()
    await screenshot(page, 'river-share-preview-proved-desktop')

    await preview.getByRole('checkbox', {name:'Подтверждаю, что эти материалы можно включить в копию'}).check()
    await preview.getByRole('button', {name:'Создать ссылку', exact:true}).click()
    const link = page.getByRole('textbox', {name:'Ссылка на задачу', exact:true})
    await expect(link).toHaveValue(/\?copy=/)
    await recipient.goto(await link.inputValue())
    await recipient.getByRole('button', {name:'Открыть копию', exact:true}).click()
    const recipientScene = recipient.getByRole('region', {name:'Сцена и шкала времени'})
    const receivedRate = recipientScene.locator('[data-actor-id="boat"][data-rate]')
    await expect(recipientScene).toHaveAttribute('data-scene-basis', 'absolute')
    await expect(receivedRate).toHaveAttribute('data-rate', '20')
    await recipientScene.getByRole('button', {name:'Показать пробную сцену', exact:true}).click()
    await expect(receivedRate).toHaveAttribute('data-rate', '23')
    await expect(recipientScene.getByRole('group', {name:'Скорости относительно воды и берега'})).toBeHidden()
    await expect(recipient.getByRole('region', {name:'Пробные значения в копии', exact:true})).toBeHidden()
    expect((await readDraft(recipient)).lesson.parameters.find(parameter => parameter.id === 'current')?.value).toBe('8')
  } finally {
    await recipient.close()
    await site.close()
  }
})

test('the save dialog resumes after sign-in and retries the same account copy', async ({ page }) => {
  test.skip(process.env.MOTION_E2E_PUBLISHING !== '1', 'The account routes require an opt-in production build')
  const host = await startPublishingHost()
  try {
    const privateTitle = 'Сохранённая версия для класса'
    const writes: string[] = []
    await page.route(host.origin + '/motion/api/lessons/*', async route => {
      if (route.request().method() !== 'PUT') return route.continue()
      writes.push(route.request().url())
      if (writes.length > 1) return route.continue()
      const receipt = await route.fetch()
      expect(receipt.ok()).toBe(true)
      await route.fulfill({ status: 503, json: { error: { code: 'temporarily-unavailable' } } })
    })
    await page.goto(host.address)
    const banner = page.getByRole('banner')
    await expect(banner.getByRole('button', { name: 'Войти', exact: true })).toBeVisible()
    await banner.getByRole('button', { name: 'Сохранить', exact: true }).click()
    const save = page.getByRole('dialog', { name: 'Сохранить урок', exact: true })
    await save.getByRole('textbox', { name: 'Название версии', exact: true }).fill(privateTitle)
    await save.getByRole('radio', { name: 'В аккаунте', exact: true }).check()
    await save.getByRole('button', { name: 'Войти в аккаунт', exact: true }).click()
    const library = page.getByRole('dialog', { name: 'Библиотека', exact: true })
    const accountDialog = page.getByRole('dialog', { name: 'Сохранение урока в аккаунте', exact: true })
    const account = accountDialog.getByRole('region', { name: 'Вход в Math Platform', exact: true })
    await expect(accountDialog.getByText(privateTitle, { exact: true })).toBeVisible()
    await accountDialog.getByRole('button', { name: 'Вернуться к сохранению', exact: true }).click()
    await expect(save.getByRole('textbox', { name: 'Название версии', exact: true })).toHaveValue(privateTitle)
    await expect(save.getByRole('radio', { name: 'В аккаунте', exact: true })).toBeChecked()
    await save.getByRole('button', { name: 'Войти в аккаунт', exact: true }).click()
    await account.getByRole('textbox', { name: 'Почта', exact: true }).fill(teacher.email)
    await account.getByLabel('Пароль', { exact: true }).fill(demoPassword)
    await account.getByRole('button', { name: 'Войти', exact: true }).click()
    await expect(save.getByRole('textbox', { name: 'Название версии', exact: true })).toHaveValue(privateTitle)
    await expect(save.getByRole('radio', { name: 'В аккаунте', exact: true })).toBeChecked()
    await expect(save.getByText(teacher.email, { exact: true })).toBeVisible()

    expect(writes).toHaveLength(0)
    const confirm = save.getByRole('button', { name: 'Сохранить версию', exact: true })
    await confirm.click()
    await expect(save.getByRole('alert')).toContainText('Не удалось подключиться к аккаунту')
    await confirm.click()
    await expect(save).toBeHidden()
    expect(writes).toHaveLength(2)
    expect(writes[0]).toBe(writes[1])

    await banner.getByRole('button', { name: 'Аккаунт', exact: true }).click()
    await expect(library.getByRole('button', { name: 'В аккаунте', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(library.getByRole('button', { name: 'Просмотреть урок «' + privateTitle + '»', exact: true })).toHaveCount(1)
  } finally {
    await host.close()
  }
})
