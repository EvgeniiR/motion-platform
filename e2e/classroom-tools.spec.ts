import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'
import { createTaskSnapshot } from '../src/sharing/snapshot'
import { demoPassword, startPublishingHost, teacher } from './support/publishing-host'

const qaDir = process.env.MOTION_QA_DIR
const note = 'При новом положении отметки пересчитаем отрыв.'
const undoLabel = 'Отменить изменение сцены'

function scene(page: Page) {
  return page.getByTestId('scene-view')
}

function transport(page: Page) {
  return page.getByRole('region', { name: 'Управление временем' })
}

function actor(page: Page, id: string) {
  return scene(page).locator('[data-actor-id="' + id + '"]')
}

function settingDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Настроить сцену' })
}

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

async function shot(page: Page, name: string) {
  if (!qaDir) return
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(qaDir, name + '.png'), animations: 'disabled' })
}

async function showLesson(page: Page, title: string) {
  await button(page, 'Библиотека').click()
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true })
  await library.getByRole('button', { name: title, exact: true }).click()
  await library.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await expect(library).toBeHidden()
}

async function seek(page: Page, value: string) {
  const ruler = transport(page)
  const toggle = ruler.getByRole('button', { name: 'Настройки времени' })
  const input = ruler.getByRole('textbox', { name: 'Точное время, мин' })
  if (!await input.isVisible()) await toggle.click()
  await input.fill(value)
  await ruler.getByRole('button', { name: 'Перейти', exact: true }).click()
  await toggle.click()
}

async function startSolver(page: Page, expected: RegExp, action = 'Показать разбор') {
  await button(page, 'Решение').click()
  const answer = page.getByTestId('solver-answer')
  await expect(answer).toBeHidden()
  await button(page, action).click()
  await expect(answer).toContainText(expected)
}

async function seedDraft(page: Page, document: LessonDocument) {
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value))
  }, { key: DRAFT_STORAGE_KEY, value: document })
}

async function draft(page: Page): Promise<LessonDocument> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), DRAFT_STORAGE_KEY)
}

function markInDraft(value: LessonDocument) {
  return value.lesson.parameters.find(parameter => parameter.id === 'marker-m')
}

test.use({ viewport: { width: 1440, height: 900 } })

test('exact landmark editing with the keyboard preserves units, notes and time through undo', async ({ page }) => {
  const lesson = structuredClone(catalog[0])
  const mark = lesson.parameters.find(parameter => parameter.id === 'marker-m')
  if (!mark) throw new Error('The pursuit has no landmark parameter')
  mark.unit = 'm'
  mark.value = '6000'
  await seedDraft(page, { version: 2, lesson, notes: [{ id: 'landmark-note', text: note, at: '60' }] })
  await page.goto('/motion/')
  await seek(page, '60')
  await expect(actor(page, 'second')).toHaveAttribute('data-position', '9')
  await startSolver(page, /90\s*мин/, 'Показать ответ')
  const step = page.getByRole('textbox', { name: 'Шаг 1', exact: true })
  await expect(step).toHaveValue(note)

  const edit = button(page, 'Редактировать отметки')
  await edit.click()
  await expect(edit).toHaveAttribute('aria-pressed', 'true')
  const marker = scene(page).getByRole('button', { name: 'Отметка М', exact: true })
  await marker.press('Enter')
  const coordinate = page.getByRole('textbox', { name: 'Координата, м', exact: true })
  await expect(coordinate).toHaveValue('6000')
  await coordinate.fill('wrong')
  await coordinate.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(actor(page, 'second')).toHaveAttribute('data-position', '9')
  await coordinate.fill('9000')
  await shot(page, 'road-exact-landmark-edit')
  await coordinate.press('Enter')
  await expect(actor(page, 'first')).toHaveAttribute('data-position', '12')
  await expect(actor(page, 'second')).toHaveAttribute('data-position', '9/2')
  expect(markInDraft(await draft(page))).toMatchObject({ id: 'marker-m', unit: 'm', value: '9000', given: true })
  await expect(step).toHaveValue(note)
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  await expect(transport(page).locator('summary')).toContainText('45 мин')
  await button(page, 'График').click()
  await expect(page.getByRole('slider', { name: 'График движения' })).toHaveAttribute('aria-valuenow', '60')
  await expect(page.getByRole('region', { name: 'График', exact: true }).locator('[data-series="second"][data-quantity="position"]')).toContainText(/4,5\s*км/)
  await startSolver(page, /135\s*мин/, 'Показать ответ')

  await button(page, undoLabel).click()
  await expect(actor(page, 'second')).toHaveAttribute('data-position', '9')
  expect(markInDraft(await draft(page))).toMatchObject({ id: 'marker-m', unit: 'm', value: '6000', given: true })
  await expect(step).toHaveValue(note)
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  await page.reload()
  await button(page, 'Решение').click()
  await expect(step).toHaveValue(note)
  expect((await draft(page)).notes[0].at).toBe('60')
})

test.describe('whiteboard landmark drag', () => {
  test.use({ hasTouch: true })

  test('route signs keep their names and open complete symbolic coordinates by touch or keyboard', async ({ page }) => {
    await page.goto('/motion/?lesson=road-training-two-meetings')
    await button(page, 'Открыть урок').click()
    const landmark = (id: string) => scene(page).locator('[data-landmark-id="' + id + '"]')
    const plans = page.getByRole('group', { name: 'Отдельные заезды' })
    await plans.getByRole('button', { name: 'План', exact: true }).tap()
    await expect(landmark('alternate-meeting').locator('text')).toHaveText('План · встреча')
    await plans.getByRole('button', { name: 'Тренировка', exact: true }).tap()
    await expect(landmark('actual-meeting').locator('text')).toHaveText('Тренировка · встреча')
    await expect(landmark('quay').locator('text')).toHaveText('Причал · 90 км')

    const edit = button(page, 'Редактировать отметки')
    const tools = page.getByRole('form', { name: 'Перемещение отметки' })
    const reading = tools.locator('.mp-landmark-reading')
    await edit.tap()
    await scene(page).getByRole('button', { name: 'Отметка План · встреча', exact: true }).press('Enter')
    await expect(reading).toHaveText('План · встреча · (2 · («Скорость Оли на тренировке» + 1)) км')
    await scene(page).getByRole('button', { name: 'Отметка Тренировка · встреча', exact: true }).tap()
    await expect(reading).toHaveText('Тренировка · встреча · (3 · «Скорость Оли на тренировке») км')
    await tools.getByRole('button', { name: 'Отмена', exact: true }).tap()
    const disclose = page.getByRole('checkbox', { name: 'Показать вычисленные значения' })
    await disclose.check()
    await expect(landmark('alternate-meeting').locator('text')).toHaveText('План · встреча · 34 км')
    await expect(landmark('actual-meeting').locator('text')).toHaveText('Тренировка · встреча · 48 км')
    await disclose.uncheck()

    const name = 'Встреча велогруппы на длинной лесной дороге у старого причала'
    await button(page, 'Настроить сцену').click()
    const settings = settingDialog(page)
    await settings.getByRole('button', { name: 'Отметки', exact: true }).click()
    await settings.getByRole('group', { name: 'Тренировка · встреча', exact: true })
      .getByRole('textbox', { name: 'Название отметки', exact: true }).fill(name)
    await settings.getByRole('button', { name: 'Применить', exact: true }).click()
    await button(page, 'Вид').click()
    await page.getByRole('radio', { name: 'Тёмная', exact: true }).check()
    await page.keyboard.press('Escape')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(landmark('actual-meeting').locator('text')).toHaveText('Встреча велогруппы на…')
    await edit.click()
    await scene(page).getByRole('button', { name: 'Отметка ' + name, exact: true }).click()
    await expect(reading).toHaveText(name + ' · (3 · «Скорость Оли на тренировке») км')
    await shot(page, 'dark-long-landmark-coordinate')
  })

  for (const [device, width, height] of [['board', 1024, 768], ['phone', 390, 844]] as const) {
    test(`touch drag commits once and cancellation preserves the ${device}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      const client = await page.context().newCDPSession(page)
      await client.send('Emulation.setEmulatedMedia', { features: [
        { name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' },
        { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' },
      ] })
      await page.goto('/motion/')
      await seek(page, '60')
      const toggle = button(page, 'Редактировать отметки')
      await toggle.tap()
      const marker = scene(page).getByRole('button', { name: 'Отметка М', exact: true })
      const hit = marker.locator('[data-mark-handle]')
      await hit.scrollIntoViewIfNeeded()
      await expect(hit).toHaveAttribute('data-mark-coordinate', '6')
      const box = await hit.boundingBox()
      if (!box) throw new Error('The landmark has no touch target')
      expect(box.width).toBeGreaterThanOrEqual(48)
      expect(box.height).toBeGreaterThanOrEqual(48)

      async function drag(end: 'touchCancel' | 'touchEnd') {
        const bounds = await hit.boundingBox()
        if (!bounds) throw new Error('The landmark is outside the visible board')
        const scaleAttr = await hit.getAttribute('data-units-per-pixel')
        if (!scaleAttr) throw new Error('The landmark has no projection scale')
        const [numerator, denominator = '1'] = scaleAttr.split('/')
        const scale = Number(numerator) / Number(denominator)
        expect(scale).toBeGreaterThan(0)
        const x = bounds.x + bounds.width / 2
        const y = bounds.y + bounds.height / 2
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        for (const part of [0.25, 0.55, 1]) {
          await client.send('Input.dispatchTouchEvent', {
            type: 'touchMove', touchPoints: [{ x: x + 3 * part / scale, y }],
          })
        }
        await expect(page.getByRole('textbox', { name: 'Координата, км' })).toHaveValue('9')
        if (end === 'touchEnd' && qaDir) await page.screenshot({
          path: join(qaDir, 'road-landmark-drag-preview-' + device + '.png'), animations: 'disabled',
        })
        await client.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] })
      }

      await drag('touchCancel')
      await expect(actor(page, 'second')).toHaveAttribute('data-position', '9')
      await expect(button(page, undoLabel)).toBeHidden()
      await drag('touchEnd')
      await expect(actor(page, 'second')).toHaveAttribute('data-position', '9/2')
      expect(markInDraft(await draft(page))?.value).toBe('9')
      await shot(page, 'road-landmark-drag-' + device)
      await button(page, undoLabel).tap()
      await expect(actor(page, 'second')).toHaveAttribute('data-position', '9')
      await expect(button(page, undoLabel)).toBeHidden()
    })
  }
})

test('the clock shows the live smaller angle and solves the second strict event', async ({ page }) => {
  await page.goto('/motion/')
  await showLesson(page, 'Прямой угол между стрелками часов')
  await expect(actor(page, 'hour-hand')).toHaveAttribute('data-position', '90')
  await expect(actor(page, 'minute-hand')).toHaveAttribute('data-position', '0')
  const ruler = transport(page)
  await expect(ruler).not.toContainText(/720\/11/)
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  const angle = button(page, 'Измерить угол')
  await angle.click()
  await expect(angle).toHaveAttribute('aria-pressed', 'true')
  const measured = page.getByTestId('clock-angle')
  await expect(measured).toHaveAttribute('data-degrees', '90')
  await seek(page, '25')
  await expect(measured).toHaveAttribute('data-degrees', '95/2')
  await shot(page, 'clock-live-smaller-angle')
  await startSolver(page, /720\/11\s*мин/)
  await shot(page, 'clock-second-right-angle-proof')

  await button(page, 'Настроить сцену').click()
  const editor = settingDialog(page)
  const field = editor.getByRole('textbox', { name: 'Начальное время на часах' })
  await field.fill('02:00')
  await editor.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(editor).toBeHidden()
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  await seek(page, '0')
  await expect(actor(page, 'hour-hand')).toHaveAttribute('data-position', '60')
  await expect(actor(page, 'minute-hand')).toHaveAttribute('data-position', '0')
  await button(page, 'Условие').click()
  await expect(page.getByTestId('statement')).toContainText(/0?2:00/)
  await startSolver(page, /60\s*мин/)
  await shot(page, 'clock-edited-start-proof')

  await button(page, 'Настроить сцену').click()
  await field.fill('01:35')
  await editor.getByRole('textbox', { name: 'Название урока', exact: true }).fill('Десятое совпадение после 1:35')
  await editor.getByRole('button', { name: 'Вопрос', exact: true }).click()
  await editor.getByRole('spinbutton', { name: 'Номер события' }).fill('10')
  await editor.getByRole('textbox', { name: 'Меньший угол, °', exact: true }).fill('0')
  await editor.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(editor).toBeHidden()
  await startSolver(page, /625\s*мин/)
  await expect(page.getByRole('heading', { name: 'Десятое совпадение после 1:35', exact: true })).toBeVisible()
  await expect(transport(page).getByRole('slider', { name: 'Шкала времени' })).toBeVisible()
  await shot(page, 'clock-tenth-overlap-proof')
  const authoredDuration = (await draft(page)).lesson.scene.duration
  await page.getByRole('button', {name:/Показать на сцене · 625 мин/u}).click()
  await expect(transport(page).getByRole('slider', { name: 'Шкала времени' })).toHaveAttribute('aria-valuetext', '625 мин')
  await expect(actor(page, 'hour-hand')).toHaveAttribute('data-position', '360')
  await expect(actor(page, 'minute-hand')).toHaveAttribute('data-position', '3960')
  expect((await draft(page)).lesson.scene.duration).toBe(authoredDuration)
  await shot(page, 'after-clock-tenth-overlap-625')
})

test('the third meeting follows known relative speed while individual speeds remain unknown', async ({ page }) => {
  await page.goto('/motion/')
  await showLesson(page, 'Гонщики на кольцевой трассе')
  await expect(page.locator('[data-scene-basis="relative"]')).toBeVisible()
  await expect(scene(page)).toBeVisible()
  await expect(scene(page).locator('[data-landmark-id]')).toHaveCount(0)
  await expect(scene(page)).not.toContainText(/(?:42|63)\s*км\/ч/u)
  await startSolver(page, /20\s*мин/)

  await button(page, 'Настроить сцену').click()
  const settings = settingDialog(page)
  await settings.getByRole('button', { name: 'Вопрос', exact: true }).click()
  await settings.getByRole('spinbutton', { name: 'Номер события' }).fill('3')
  await settings.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(settings).toBeHidden()
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  await expect(scene(page)).toBeVisible()
  await startSolver(page, /100\s*мин/)
  await page.getByRole('button', {name:/Показать на сцене · 100 мин/u}).click()
  await expect(transport(page).getByRole('slider', { name: 'Шкала времени' })).toHaveAttribute('aria-valuetext', '100 мин')
  await expect(actor(page, 'first')).toHaveAttribute('data-position', '0')
  await expect(actor(page, 'second')).toHaveAttribute('data-position', '42')
  await shot(page, 'after-ring-relative-third-meeting')
})

test('train evidence measures the rear boundary and the same mark represents a pole', async ({ page }) => {
  await page.goto('/motion/')
  await showLesson(page, 'Поезд проезжает мост')
  const analysis = page.getByRole('group', { name: 'Вид разбора', exact: true })
  const table = page.getByRole('table', { name: 'Прохождение поезда' })
  await expect(table).toBeHidden()
  await startSolver(page, /72\s*с.*1,2\s*мин/)
  await analysis.getByRole('button', { name: 'По моментам', exact: true }).click()
  await expect(table.locator('[data-time="6/5"]')).toBeVisible()
  await page.getByRole('button', { name: 'Показать конец прохода', exact: true }).click()
  await expect(actor(page, 'train')).toHaveAttribute('data-position', '720')
  await shot(page, 'train-bridge-exit-evidence')

  await button(page, 'Настроить сцену').click()
  const settings = settingDialog(page)
  await settings.getByRole('textbox', { name: 'Название урока', exact: true }).fill('Поезд мимо столба')
  await settings.getByRole('button', { name: 'Отметки', exact: true }).click()
  const entry = settings.getByRole('group', { name: 'Начало моста', exact: true })
  await entry.getByRole('combobox', { name: 'Назначение отметки', exact: true }).selectOption('')
  await entry.getByRole('textbox', { name: 'Название отметки', exact: true }).fill('Столб')
  await settings.getByRole('button', { name: 'Вопрос', exact: true }).click()
  await settings.getByRole('combobox', { name: 'Отметка выезда', exact: true }).selectOption('entry')
  await settings.getByRole('button', { name: 'Отметки', exact: true }).click()
  await settings.getByRole('group', { name: 'Конец моста', exact: true })
    .getByRole('button', { name: 'Удалить отметку', exact: true }).click()
  await settings.getByRole('button', { name: 'Величины', exact: true }).click()
  await settings.getByRole('combobox', { name: 'Выбранная величина' }).selectOption('bridge-end')
  await settings.getByTestId('parameter-bridge-end').getByRole('button', { name: 'Удалить величину', exact: true }).click()
  await settings.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(settings).toBeHidden()
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  await startSolver(page, /18\s*с.*0,3\s*мин/)
  await analysis.getByRole('button', { name: 'По моментам', exact: true }).click()
  await expect(table.locator('[data-time="3/10"]')).toBeVisible()
  await page.getByRole('button', { name: 'Показать конец прохода', exact: true }).click()
  await expect(actor(page, 'train')).toHaveAttribute('data-position', '180')
  await expect(page.getByRole('heading', { name: 'Поезд мимо столба', exact: true })).toBeVisible()
  await expect(scene(page).getByTestId('rail-bridge')).toBeHidden()
  await expect(scene(page).locator('[data-proof-landmark="entry"]')).toBeVisible()
  await shot(page, 'after-train-pole-exit-cue')
})

test('a left-end observation determines the length independently of the trial train', async ({ page }) => {
  await page.goto('/motion/')
  await showLesson(page, 'Длина поезда по положению последнего вагона')
  await expect(page.locator('[data-scene-basis="absolute"]')).toBeVisible()
  await expect(scene(page)).toBeVisible()
  await startSolver(page, /225\s*м/)
  await seek(page, '3/4')
  await expect(actor(page, 'train')).toHaveAttribute('data-position', '675')
  await shot(page, 'after-train-inferred-225')
  await button(page, 'Вернуться к своему решению').click()

  await button(page, 'График').click()
  const chart = page.getByRole('region', { name: 'График', exact: true })
  await expect(chart.getByRole('combobox', { name: 'Измеряемая величина' })).toHaveValue('leftEnd')
  await expect(chart.locator('[data-given]')).toHaveCount(1)
  await page.getByRole('checkbox', {name:'Показать вычисленные значения'}).check()
  const leftEnd = chart.locator('.mv-reading[data-series="train"][data-quantity="leftEnd"]')
  await expect(leftEnd).toContainText(/450\s*м/)
  await shot(page, 'after-train-inferred-left-end-given')
  await button(page, 'Таблица').click()
  const givens = page.getByRole('region', { name: 'Измерения в условии' })
  await givens.getByRole('button', { name: /Изменить измерение .*0,75 мин/ }).click()
  await givens.getByRole('textbox', { name: 'Время, мин', exact: true }).fill('2/3')
  await givens.getByRole('button', { name: 'Сохранить измерение', exact: true }).click()
  await expect(givens.getByRole('button', { name: /Изменить измерение .*2\/3 мин/ })).toBeVisible()
  const edited = (await draft(page)).lesson
  expect(edited.parameters.find(parameter => parameter.id === 'train-length')).toMatchObject({ value: '180', given: false })
  expect(edited.observations?.[0]).toMatchObject({ quantity: { kind: 'leftEnd', actorId: 'train' }, minutes: '2/3', value: '450' })
  await expect(page.locator('[data-scene-basis="absolute"]')).toBeVisible()
  await startSolver(page, /150\s*м/)
  await seek(page, '2/3')
  await expect(actor(page, 'train')).toHaveAttribute('data-position', '600')
  await shot(page, 'after-train-inferred-150')
  await button(page, 'Вернуться к своему решению').click()
  await button(page, 'График').click()
  await page.getByRole('checkbox', {name:'Показать вычисленные значения'}).check()
  await expect(leftEnd).toContainText(/450\s*м/)
})

test('a built-in link previews the lesson and keeps the current work until the guest opens it', async ({ page }) => {
  await seedDraft(page, {
    version: 1,
    lesson: { ...catalog[0], title: 'Мой черновик перед просмотром' },
    notes: [{ id: 'older-note', text: note }],
  })
  await page.goto('/motion/?lesson=clock-right-angle')
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true })
  const handout = page.getByRole('dialog', { name: 'Предпросмотр урока', exact: true })
  await expect(handout.getByRole('heading', { name: 'Прямой угол между стрелками часов', exact: true })).toBeVisible()
  expect((await draft(page)).lesson.title).toBe('Мой черновик перед просмотром')
  await shot(page, 'built-in-link-guest-preview')
  if (qaDir) {
    await page.setViewportSize({ width: 390, height: 844 })
    await shot(page, 'built-in-link-guest-preview-phone')
    await page.setViewportSize({ width: 1440, height: 900 })
  }
  await handout.getByRole('button', { name: 'К моему уроку', exact: true }).click()
  await expect(handout).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Мой черновик перед просмотром', exact: true })).toBeVisible()

  await page.goto('/motion/?lesson=clock-right-angle')
  await expect(handout).toBeVisible()
  await handout.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Прямой угол между стрелками часов', exact: true })).toBeVisible()
  await page.reload()
  await expect(handout).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Прямой угол между стрелками часов', exact: true })).toBeVisible()
  await button(page, 'Библиотека').click()
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).click()
  await library.getByRole('button', { name: 'На устройстве', exact: true }).click()
  await library.getByRole('button', { name: 'Мой черновик перед просмотром', exact: true }).click()
  await library.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await button(page, 'Решение').click()
  await expect(page.getByRole('textbox', { name: 'Шаг 1', exact: true })).toHaveValue(note)
})

test('the old clock wire and new train questions survive real guest links', async ({ page, browser }) => {
  test.skip(process.env.MOTION_E2E_PUBLISHING !== '1', 'Guest links require the opt-in production build')
  test.setTimeout(45_000)
  const host = await startPublishingHost()
  const guest = await browser.newPage({ locale: 'ru-RU', viewport: { width: 1440, height: 900 } })
  try {
    const login = await page.request.post(host.origin + '/api/auth/login', {
      data: { email: teacher.email, password: demoPassword },
    })
    expect(login.ok()).toBe(true)
    const train = catalog.find(item => item.id === 'train-bridge')
    const angle = catalog.find(item => item.id === 'clock-right-angle')
    const inverse = catalog.find(item => item.id === 'train-length-observation')
    if (!train || !angle || !inverse) throw new Error('Missing runnable transport lessons')
    const oldClock = catalog.find(item => item.id === 'clock-hands')
    if (!oldClock) throw new Error('Missing old clock lesson')
    const oldSnapshot = {
      format: 'motion-task-snapshot', version: 1,
      lesson: {
        ...oldClock, id: 'shared-task',
        question: { kind: 'firstCoincidence', firstId: 'hour-hand', secondId: 'minute-hand', afterMinutes: '0' },
      },
    }
    const cases = [
      { snapshot: oldSnapshot, answer: /180\/11\s*мин/ },
      { snapshot: {
        format: 'motion-task-snapshot', version: 1,
        lesson: {
          ...train, id: 'shared-task', title: 'Прежний вопрос о поезде',
          question: { kind: 'position', actorId: 'train', minutes: '1' },
        },
      }, answer: /600\s*м/ },
      { snapshot: createTaskSnapshot({ version: 2, lesson: angle, notes: [] }), answer: /720\/11\s*мин/ },
      { snapshot: createTaskSnapshot({ version: 2, lesson: train, notes: [] }), answer: /72\s*с/ },
      {
        snapshot: createTaskSnapshot({ version: 2, lesson: inverse, notes: [] }, { publicIllustrations: { 'train-length': '200' } }),
        answer: /225\s*м/,
      },
    ]

    for (const { snapshot, answer } of cases) {
      const response = await page.request.post(host.origin + '/motion/api/shares', {
        headers: { origin: host.origin, 'x-expected-account': teacher.uid },
        data: { requestId: crypto.randomUUID(), snapshot },
      })
      expect(response.ok(), await response.text()).toBe(true)
      const { token } = await response.json()
      if (snapshot === oldSnapshot) {
        await guest.goto(host.address + '?copy=' + token + '&lesson=clock-right-angle')
        const unavailable = guest.getByRole('dialog', { name: 'Предпросмотр урока', exact: true })
        await expect(unavailable.getByRole('alert')).toContainText('Эта ссылка на готовый урок недействительна.')
        await expect(unavailable.getByRole('button', { name: 'Открыть копию', exact: true })).toBeHidden()
        await unavailable.getByRole('button', { name: 'К редактору', exact: true }).click()
      }
      await guest.goto(host.address + '?copy=' + token)
      const preview = guest.getByRole('dialog', { name: 'Предпросмотр задачи', exact: true })
      await expect(preview.getByRole('heading', { name: snapshot.lesson.title, exact: true })).toBeVisible()
      await preview.getByRole('button', { name: 'Открыть копию', exact: true }).click()
      await expect(preview).toBeHidden()
      await expect(guest.getByRole('heading', { name: snapshot.lesson.title, exact: true })).toBeVisible()
      await startSolver(guest, answer)
      expect((await draft(guest)).lesson.question).toEqual(snapshot.lesson.question)
    }
  } finally {
    await guest.close()
    await host.close()
  }
})

test('direct landmark editing leaves derived and hidden parameter values intact', async ({ page }) => {
  const lesson = structuredClone(catalog[0])
  const mark = lesson.parameters.find(parameter => parameter.id === 'marker-m')
  if (!mark) throw new Error('The pursuit has no landmark parameter')
  mark.given = false
  const formula = { op: 'add', left: { param: mark.id }, right: '3' } as const
  lesson.scene.landmarks.push({ id: 'derived-landmark', label: 'Расчётная', at: formula })
  await seedDraft(page, { version: 2, lesson, notes: [] })
  await page.goto('/motion/')
  await expect(scene(page)).toBeHidden()
  await button(page, 'Показать пробную сцену').click()
  await button(page, 'Редактировать отметки').click()
  const selected = page.getByRole('combobox', { name: 'Выбранная отметка' })
  await selected.selectOption('m')
  await expect(page.getByRole('textbox', { name: /Координата,/ })).toBeHidden()
  const hiddenHandle = scene(page).getByRole('button', { name: 'Отметка М', exact: true }).locator('[data-mark-handle]')
  await expect(hiddenHandle).toBeVisible()
  await expect(hiddenHandle).not.toHaveAttribute('data-mark-coordinate', '6')
  await selected.selectOption('derived-landmark')
  await expect(page.getByRole('textbox', { name: /Координата,/ })).toBeHidden()
  const persisted = await draft(page)
  expect(persisted.lesson.scene.landmarks.find(item => item.id === 'derived-landmark')?.at).toEqual(formula)
  expect(markInDraft(persisted)).toMatchObject({ value: '6', given: false })
  await expect(button(page, undoLabel)).toBeHidden()
})
