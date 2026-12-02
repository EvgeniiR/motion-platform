import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { displayBuiltinTitle } from '../src/content/builtinLocale'
import { defaultVariantSettings, newVariantSet, variantBasis } from '../src/variants/model'
import { catalog } from '../src/content/catalog'
import { generatedStatementNodes } from '../src/content/statement'
import { q } from '../src/domain/rational'
import { DRAFT_STORAGE_KEY, SAVED_LESSON_PREFIX, serializeLessonDocument, type LessonDocument } from '../src/library/storage'
import { startPublishingHost, teacher, demoPassword } from './support/publishing-host'

const qa = process.env.MOTION_QA_DIR
const notebook = 'На доске сравним два способа.'
const lessonNamed = (id: string, title?: string) => {
  const lesson = structuredClone(catalog.find(entry => entry.id === id)!)
  if (title) Object.assign(lesson, { id: 'teacher-' + id, title })
  return lesson
}
const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const rows = (dialog: Locator) => dialog.locator('[data-variant-number]')
const printRoot = (page: Page) => page.locator('body > .variant-print-root')

async function seed(page: Page, document: LessonDocument, path = '/motion/') {
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(document))
  }, { key: DRAFT_STORAGE_KEY, document })
  await page.goto(path)
  await expect(page.getByRole('heading', { name: displayBuiltinTitle(document.lesson.id, document.lesson.title), exact: true })).toBeVisible()
}

function draft(page: Page): Promise<LessonDocument> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY)
}

function deviceSaves(page: Page): Promise<LessonDocument[]> {
  return page.evaluate(prefix => Object.keys(localStorage).filter(key => key.startsWith(prefix))
    .map(key => JSON.parse(localStorage.getItem(key)!).doc), SAVED_LESSON_PREFIX)
}

async function variants(page: Page, count?: number) {
  await button(page, 'Варианты задачи').click()
  const dialog = page.getByRole('dialog', { name: 'Варианты задачи', exact: true })
  await expect(dialog).toBeVisible()
  if (count !== undefined) await expect(rows(dialog)).toHaveCount(count, { timeout: 20_000 })
  return dialog
}

async function requestPrint(page: Page, dialog: Locator) {
  await page.evaluate(() => {
    window.print = () => document.documentElement.setAttribute('data-native-print-request', 'true')
  })
  await button(dialog, 'Печать').click()
  await expect(page.locator('html')).toHaveAttribute('data-native-print-request', 'true')
}

async function closeVariants(dialog: Locator) {
  await dialog.press('Escape')
  await expect(dialog).toBeHidden()
}

async function deviceLibrary(page: Page) {
  await button(page, 'Библиотека').click()
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true })
  await button(library, 'Мои задачи').click()
  return library
}

async function capture(page: Page, name: string) {
  if (qa) await page.screenshot({ path: join(qa, name + '.png'), animations: 'disabled' })
}

async function expectWholePaper(preview: Locator) {
  const paper = preview.locator('.variant-page').first()
  await expect.poll(() => paper.evaluate(element => {
    const sheet = element.getBoundingClientRect()
    const frame = element.closest('.variant-sheet-preview')!.getBoundingClientRect()
    const footer = element.closest('.cv-dialog')!.querySelector('.cv-footer')!.getBoundingClientRect()
    return sheet.height > 0 && sheet.top >= frame.top - 1
      && sheet.bottom <= Math.min(frame.bottom, footer.top, window.innerHeight) + 1
      && sheet.left >= frame.left - 1 && sheet.right <= frame.right + 1
  })).toBe(true)
}

async function addTeacherNumbers(dialog: Locator, label: RegExp, value: string) {
  await button(dialog, 'Добавить свой вариант').click()
  await dialog.getByRole('textbox', { name: label }).fill(value)
  await button(dialog, 'Проверить вариант').click()
}

test.use({ viewport: { width: 1440, height: 900 } })

test('a linked condition yields an exact fresh answer and the previous lesson can be recovered after opening a variant', async ({ page }) => {
  const source = lessonNamed('cyclist-pursuit', 'Два велосипедиста у отметки М')
  await seed(page, { version: 2, lesson: source, notes: [{ id: 'teacher-method', text: notebook }] })
  await button(page, 'Редактировать условие').click()
  const editor = page.getByRole('dialog', { name: 'Редактировать условие' })
  const input = editor.getByRole('textbox', { name: 'Текст условия', exact: true })
  await expect(input.locator('[data-reference-id]').filter({ hasText: /^6\s*км$/ }).first()).toBeVisible()
  await input.press('Control+End')
  await input.press('Enter')
  await button(editor, 'Применить').click()

  const statement = page.getByTestId('statement')
  await expect(page.getByTestId('statement-origin')).toContainText('Авторское условие')
  await expect(statement.locator('[data-reference-id]').filter({ hasText: /^6\s*км$/ }).first()).toBeVisible()
  const dialog = await variants(page, 4)
  await expect(dialog).not.toContainText('90 мин от начала, на отметке 18 км')
  await expect(dialog.getByText('Жирным выделены отличия от исходных данных.', { exact: true })).toBeVisible()
  await expect(rows(dialog).first().getByRole('button', { name: 'Вариант № 1', exact: true }))
    .toHaveAccessibleDescription(/Координата отметки М 3 км \(изменено\)/)
  await expect(rows(dialog).nth(1).getByRole('button', { name: 'Вариант № 2', exact: true }))
    .toHaveAccessibleDescription(/Координата отметки М 6 км \(исходное значение\)/)
  await requestPrint(page, dialog)
  expect((await draft(page)).classVariants?.variants).toHaveLength(4)
  await capture(page, 'workbench-cyclists-1440')
  if (qa) {
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await capture(page, 'workbench-cyclists-' + width)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  }

  await addTeacherNumbers(dialog, /Координата отметки М/, '25/7')
  await expect(button(dialog, 'Добавить в набор')).toBeEnabled()
  await expect(dialog.getByText(/Точный ответ отличается от исходного по форме записи или сложности/)).toBeVisible()
  await capture(page, 'teacher-numbers-exact-1440')
  await button(dialog, 'Добавить в набор').click()
  await expect(rows(dialog)).toHaveCount(5)
  const teacherRow = rows(dialog).last()
  await teacherRow.getByText('Показать условие', { exact: true }).click()
  await expect(teacherRow.getByText('Скрыть условие', { exact: true })).toBeVisible()
  await expect(teacherRow.getByRole('button', { name: 'Вариант № 5', exact: true }))
    .toHaveAccessibleDescription(/Координата отметки М 25\/7 км \(изменено\)/)
  await expect(teacherRow.locator('.variant-statement')).toContainText(/Пункт М находится на отметке 25\s*\/\s*7\s*км/)
  const teacherAnswer = teacherRow.getByText(/375\s*\/\s*7\s*мин/)
  await expect(teacherAnswer).toBeHidden()
  await teacherRow.getByText('Показать ответ', { exact: true }).click()
  // The first cyclist reaches M after 125/7 minutes. At 18−12 km/h,
  // the pursuer covers the 25/7 km lead in another 250/7 minutes.
  await expect(teacherAnswer).toBeVisible()
  await expect(teacherRow.getByText('Скрыть ответ', { exact: true })).toBeVisible()
  await teacherRow.locator('summary').filter({ hasText: 'Скрыть ответ' }).press('Enter')
  await expect(teacherAnswer).toBeHidden()
  await expect(teacherRow.getByText('Показать ответ', { exact: true })).toBeVisible()
  const checked = (await draft(page)).classVariants!
  expect(checked.variants.at(-1)).toMatchObject({ source: 'teacher', values: { 'parameter:marker-m': '25/7' } })
  expect(JSON.stringify(checked.variants)).not.toMatch(/ответ|375\/7|Координата отметки/)
  await page.evaluate(prefix => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith(prefix)) throw new DOMException('Quota reached', 'QuotaExceededError')
      return write.call(this, key, value)
    }
    window.addEventListener('restore-variant-storage', () => {
      Storage.prototype.setItem = write
    }, { once: true })
  }, SAVED_LESSON_PREFIX)
  await button(teacherRow, 'Открыть в песочнице').click()
  await expect(dialog.getByRole('alert').filter({ hasText: /закончилось место/ })).toBeVisible()
  const preserved = await draft(page)
  expect(preserved.lesson.id).toBe(source.id)
  expect(preserved.classVariants).toEqual(checked)
  expect(await deviceSaves(page)).toEqual([])
  await page.evaluate(() => window.dispatchEvent(new Event('restore-variant-storage')))
  await button(teacherRow, 'Открыть в песочнице').click()
  await expect(dialog).toBeHidden({ timeout: 20_000 })
  const child = await draft(page)
  expect(child.lesson.id).not.toBe(source.id)
  expect(child.lesson.parameters.find(parameter => parameter.id === 'marker-m')?.value).toBe('25/7')
  expect(child.classVariants).toBeUndefined()
  expect(child.notes).toEqual([])
  await expect(statement).toContainText(/25\s*\/\s*7\s*км/)
  await expect(page.getByTestId('solver-answer')).toBeHidden()

  const library = await deviceLibrary(page)
  await button(library, source.title).click()
  const preview = library.getByRole('region', { name: 'Предпросмотр урока' })
  await button(preview, 'Открыть урок').click()
  await expect(library).toBeHidden()
  await expect(page.getByRole('heading', { name: source.title, exact: true })).toBeVisible()
  expect((await draft(page)).classVariants).toEqual(checked)
  expect((await draft(page)).notes).toMatchObject([{ text: notebook }])
  const restored = await variants(page, 5)
  await expect(restored).not.toContainText(/375\s*\/\s*7/)

  await button(restored, 'Изменить данные исходной задачи').click()
  const settings = page.getByRole('dialog', { name: 'Настроить сцену' })
  await button(settings, 'Величины').click()
  await settings.getByRole('combobox', { name: 'Выбранная величина' }).selectOption('marker-m')
  await settings.getByTestId('parameter-marker-m').getByLabel('Значение', { exact: true }).fill('9')
  await button(settings, 'Применить').click()
  await expect(statement).toContainText(/9\s*км/)
  const stale = page.getByRole('dialog', { name: 'Варианты задачи', exact: true })
  await expect(button(stale, 'Пересчитать набор')).toBeEnabled()
  await expect(button(stale, 'Печать')).toBeDisabled()
  expect((await draft(page)).classVariants).toEqual(checked)
  await capture(page, 'source-changed-1440')
  await button(stale, 'Пересчитать набор').click()
  await expect(rows(stale)).toHaveCount(5, { timeout: 20_000 })
  await expect(button(stale, 'Печать')).toBeEnabled()
  expect((await draft(page)).classVariants?.basis).not.toBe(checked.basis)
})

test('phone custom numbers can be checked, revised and added from the visible action bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const lesson = lessonNamed('cyclist-pursuit')
  await seed(page, { version: 2, lesson, notes: [] })
  await button(page.getByRole('banner'), 'Вид').click()
  const preferences = page.getByRole('dialog', { name: 'Вид', exact: true })
  await preferences.getByRole('radio', { name: 'Тёмная', exact: true }).check()
  await page.keyboard.press('Escape')
  await expect(preferences).toBeHidden()

  const dialog = await variants(page, 4)
  const start = button(dialog, 'Добавить свой вариант')
  await start.click()
  await expect(button(dialog, 'Проверить вариант')).toBeInViewport({ ratio: 1 })
  await expect(button(dialog, 'Печать')).toHaveCount(0)
  await button(dialog, 'Отмена').click()
  await expect(start).toBeFocused()
  await start.click()
  await capture(page, 'teacher-entry-dark-390')

  const landmark = dialog.getByRole('textbox', { name: /Координата отметки М/ })
  await landmark.fill('25/7')
  await landmark.press('Enter')
  const add = button(dialog, 'Добавить в набор')
  const confirmation = dialog.getByRole('status').filter({ hasText: 'Вариант проверен' })
  await expect(confirmation).toBeFocused()
  await expect(add).toBeInViewport({ ratio: 1 })
  await dialog.getByText('Показать условие', { exact: true }).click()
  await expect(add).toBeInViewport({ ratio: 1 })
  await capture(page, 'teacher-checked-dark-390')

  await landmark.fill('29/7')
  await expect(add).toHaveCount(0)
  await expect(button(dialog, 'Проверить вариант')).toBeInViewport({ ratio: 1 })
  await landmark.press('Enter')
  await add.click()
  const teacher = rows(dialog).last()
  await expect(teacher.getByRole('button', { name: 'Вариант № 5', exact: true })).toBeFocused()
  await expect(teacher).toContainText('29/7')
  await expect(button(dialog, 'Печать')).toBeEnabled()
})

test('replacement remembers excluded values and a private set round-trips through saved and imported lessons', async ({ page, browser }, testInfo) => {
  // Independent solo/joint durations model the same rate relation as Reshu EGE exercise 513622.
  const source = lessonNamed('tank-compared-inlets', 'Две трубы заполняют школьный бак')
  await seed(page, { version: 5, lesson: source, notes: [] })
  const dialog = await variants(page, 4)
  const instruction = 'Сначала сделайте рисунок.\nЗапишите единицы измерения.'
  await dialog.getByLabel('Указание для всех вариантов').fill(instruction)
  expect((await draft(page)).classVariants?.instruction).toBe(instruction)
  await requestPrint(page, dialog)
  const original = (await draft(page)).classVariants!
  const count = dialog.getByRole('spinbutton', { name: 'Число вариантов' })
  await count.fill('6')
  await expect(button(dialog, 'Печать')).toBeDisabled()
  await button(dialog, 'Вернуть прежнее число').click()
  await expect(count).toHaveValue('4')
  await expect(count).toBeFocused()
  await expect(button(dialog, 'Печать')).toBeEnabled()
  const first = rows(dialog).first()
  await first.getByRole('button', { name: /Вариант № 1/ }).click()
  await first.getByText('Показать условие', { exact: true }).click()
  await expect(first.locator('.variant-card')).toContainText(instruction)
  const values = original.variants[0].values
  const north = q(values['work:north-alone:value'] ?? '4/5').mul(60)
  const together = q(values['work:both-inlets:value'] ?? '30')
  const expected = north.mul(together).div(north.sub(together)).toString()
  expect(expected).not.toBe('80')
  await first.getByText('Показать ответ', { exact: true }).click()
  await expect(first.getByText(expected + ' мин', { exact: true })).toBeVisible()
  await capture(page, 'workbench-inlets-1440')
  await button(first, 'Заменить').click()
  await expect.poll(async () => (await draft(page)).classVariants!.excluded).toContainEqual(original.variants[0].values)
  const replacement = (await draft(page)).classVariants!
  expect(replacement.variants[0].values).not.toEqual(original.variants[0].values)
  expect(replacement.variants).toHaveLength(4)
  const second = rows(dialog).nth(1)
  await second.getByRole('button', { name: /Вариант № 2/ }).click()
  await button(second, 'Убрать').click()
  await expect(rows(dialog)).toHaveCount(3)
  expect((await draft(page)).classVariants!.excluded).toContainEqual(replacement.variants[1].values)
  await button(dialog, 'Отменить изменение набора').click()
  await expect(rows(dialog)).toHaveCount(4)
  expect((await draft(page)).classVariants).toEqual(replacement)
  await dialog.getByText('Убранные варианты (1)', { exact: true }).click()
  await button(dialog, 'Вернуть в подбор').click()
  await expect.poll(async () => (await draft(page)).classVariants!.excluded).toEqual([])
  await expect(dialog.getByText('Эти числа снова можно использовать при подборе вариантов.')).toBeVisible()
  await button(dialog, 'Отменить изменение набора').click()
  expect((await draft(page)).classVariants).toEqual(replacement)
  await closeVariants(dialog)

  await button(page, 'Сохранить').click()
  const save = page.getByRole('dialog', { name: 'Сохранить урок' })
  const downloadEvent = page.waitForEvent('download')
  await button(save, 'Скачать файл урока').click()
  const download = await downloadEvent
  const path = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(path)
  const file = JSON.parse(await readFile(path, 'utf8')) as { document: LessonDocument }
  expect(file.document.classVariants).toEqual(replacement)
  await button(save, 'Сохранить версию').click()
  expect(await deviceSaves(page)).toContainEqual(file.document)

  const boardContext = await browser.newContext({ baseURL: new URL(page.url()).origin })
  try {
    const board = await boardContext.newPage()
    await board.goto('/motion/')
    await expect(button(board, 'Библиотека')).toBeVisible()
    await boardContext.setOffline(true)
    const library = await deviceLibrary(board)
    await library.locator('input[type=file]').setInputFiles(path)
    await button(library, 'Добавить на устройство').click()
    await expect(library.getByText('Урок добавлен на это устройство.')).toBeVisible()
    expect(await deviceSaves(board)).toContainEqual(file.document)
    await button(library, 'К списку').click()
    await button(library, source.title).click()
    await button(library.getByRole('region', { name: 'Предпросмотр урока' }), 'Открыть урок').click()
    expect((await draft(board)).classVariants).toEqual(replacement)
    await boardContext.setOffline(false)
    const restored = await variants(board, 4)
    const field = restored.getByLabel('Указание для всех вариантов')
    await expect(field).toHaveValue(instruction)
    await field.fill('')
    expect((await draft(board)).classVariants).not.toHaveProperty('instruction')
  } finally {
    await boardContext.close()
  }
})

for (const [language, variantsLabel, printLabel, densityLabel, timeLabel] of [
  ['ru', 'Варианты задачи', 'Настроить печать', 'На листе A4', 'От старта первого до встречи'],
  ['en', 'Problem variants', 'Set up printing', 'Per A4 sheet', 'Time from the first start to the meeting'],
] as const) {
  test(`pursuit cards reserve writing space for both answers in ${language} at both A4 densities`, async ({page}) => {
    await page.goto('/motion/?lang=' + language)
    await button(page,variantsLabel).click()
    const dialog = page.getByRole('dialog',{name:variantsLabel,exact:true})
    await expect(rows(dialog)).toHaveCount(4,{timeout:20_000})
    await button(dialog,printLabel).click()
    for (const density of ['2','4']) {
      await dialog.getByLabel(densityLabel).selectOption(density)
      await page.emulateMedia({media:'print'})
      const printed = printRoot(page).locator('.variant-page-' + density)
      const cards = printed.locator('.variant-card')
      const lines = cards.locator('.paper-answer-line--compound')
      await expect(lines).toHaveCount(4)
      await expect(lines.first()).toContainText(timeLabel)
      const widths = await lines.locator('span').evaluateAll(fields =>
        fields.map(field => field.getBoundingClientRect().width))
      expect(widths).toHaveLength(8)
      // CSS physical units use the 96 dpi reference pixel in print layout.
      expect(Math.min(...widths)).toBeGreaterThanOrEqual(18 * 96 / 25.4 - .5)
      expect(await cards.evaluateAll(items => items.every(card =>
        card.scrollHeight <= card.clientHeight + 1 && card.scrollWidth <= card.clientWidth + 1))).toBe(true)
      const pdf = await page.pdf({preferCSSPageSize:true,
        path:qa ? join(qa,`pursuit-answers-${language}-${density}.pdf`) : undefined})
      expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu)).toHaveLength(Number(density) === 2 ? 2 : 1)
      await page.emulateMedia({media:'screen'})
    }
  })
}

test('student and teacher print modes share checked graph material and keep answers private by default', async ({ page }) => {
  const lesson = lessonNamed('road-graph-cyclist', 'Велосипедист между тремя отметками')
  lesson.scene.landmarks = [
    { id: 'home', label: 'Школа', at: '-1', appearance: 'station' },
    { id: 'bridge', label: 'Мост', at: '2' },
    { id: 'park', label: 'Парк', at: '5' },
  ]
  await seed(page, { version: 5, lesson, notes: [] })
  const dialog = await variants(page, 4)
  await addTeacherNumbers(dialog, /вершина 2, координата/i, '25/7')
  await expect(button(dialog, 'Добавить в набор')).toBeEnabled()
  await button(dialog, 'Добавить в набор').click()
  await expect(rows(dialog)).toHaveCount(5)
  await button(dialog, 'Настроить печать').click()
  const preview = dialog.getByRole('region', { name: 'Предпросмотр печати на A4' })
  await expect(preview).toBeVisible()
  const ink = await preview.locator('.variant-page').first().evaluate(page => getComputedStyle(page).color)
  const cards = preview.locator('.variant-card')
  const answer = /66\s*\/\s*7\s*км/
  await expect(cards).toHaveCount(5)
  await expect(preview.locator('.variant-page')).toHaveCount(3)
  await expect(dialog.getByLabel('На листе A4')).toHaveValue('2')
  await expect(dialog.getByLabel('Печатать')).toHaveValue('cards')
  await expect(dialog.getByLabel('Строка для имени')).toBeChecked()
  const teacherCard = cards.last()
  await expect(teacherCard.locator('.variant-statement')).toContainText(/25\s*\/\s*7\s*км/)
  await expect(teacherCard.locator('figure.paper-graph')).toBeVisible()
  await expect(teacherCard.locator('figure.paper-graph svg circle')).toHaveCount(4)
  for (const landmark of ['Школа', 'Мост', 'Парк']) await expect(teacherCard).toContainText(landmark)
  await expect(preview).not.toContainText('Ответы для учителя')
  await expect(preview).not.toContainText(answer)
  const drawing = dialog.getByLabel('Схема в карточке')
  await expect(drawing).toBeChecked()
  await drawing.uncheck()
  await expect(teacherCard.locator('figure.paper-graph')).toBeVisible()
  await expect(teacherCard.locator('figure.problem-schematic')).toHaveCount(0)
  await drawing.check()
  await expect(teacherCard.locator('figure.problem-schematic')).toBeVisible()
  await expectWholePaper(preview)
  await capture(page, 'print-two-cards-1440')

  // PDF uses Chromium's native print pipeline and the same printable DOM as window.print.
  if (qa) await page.pdf({ path: join(qa, 'student-two-a4.pdf'), preferCSSPageSize: true })

  await dialog.getByLabel('На листе A4').selectOption('4')
  await dialog.getByLabel('Печатать').selectOption('both')
  await expect(cards).toHaveCount(5)
  // The full condition, plot and route markings need the full available width.
  await expect(preview.locator('.variant-card-wide')).not.toHaveCount(0)
  await expect(preview.getByRole('heading', { name: 'Ответы для учителя' })).toBeVisible()
  await expect(preview.locator('.variant-answer-key')).toContainText(answer)
  expect(await cards.evaluateAll(items => items.every(card => card.scrollHeight <= card.clientHeight + 1))).toBe(true)
  if (qa) await page.pdf({ path: join(qa, 'student-wide-plus-key-a4.pdf'), preferCSSPageSize: true })

  await drawing.uncheck()
  await expect(preview.locator('.variant-page')).toHaveCount(4)
  await expect(preview.locator('.variant-card-wide')).toHaveCount(5)
  await expect(cards.locator('figure.paper-graph')).toHaveCount(5)
  await expect(cards.locator('figure.problem-schematic')).toHaveCount(0)
  await expect(cards.locator('.paper-answer-line')).toHaveCount(5)
  await expect(preview.locator('.variant-answer-key')).toContainText(answer)
  expect(await cards.evaluateAll(items => items.every(card => card.scrollHeight <= card.clientHeight + 1))).toBe(true)
  if (qa) await page.pdf({ path: join(qa, 'student-wide-graph-only-plus-key-a4.pdf'), preferCSSPageSize: true })
  await drawing.check()
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await expectWholePaper(preview)
    await capture(page, 'print-four-plus-key-' + width)
  }
  await preview.getByLabel('Масштаб просмотра').selectOption('width')
  await expect(preview.locator('.variant-page').first()).toBeVisible()
  await capture(page, 'print-fit-width-390')
  await preview.getByLabel('Масштаб просмотра').selectOption('page')

  const firstPage = preview.locator('.variant-page').first()
  const fittedWidth = (await firstPage.boundingBox())!.width
  const controls = button(dialog, 'Параметры печати')
  await controls.click()
  await expect.poll(async () => (await firstPage.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(fittedWidth - 2)
  await capture(page, 'print-expanded-settings-390')
  await controls.click()
  await preview.getByLabel('Масштаб просмотра').selectOption('actual')
  const paperViewport = preview.getByRole('group', { name: 'Листы A4' })
  await expect(paperViewport).toHaveAccessibleDescription('Прокрутите влево или вправо, чтобы увидеть лист целиком.')
  await capture(page, 'print-actual-size-390')
  await paperViewport.focus()
  await paperViewport.press('ArrowRight')
  await expect.poll(() => paperViewport.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  await preview.getByLabel('Масштаб просмотра').selectOption('page')
  await expectWholePaper(preview)
  await controls.click()
  await dialog.getByLabel('Печатать').selectOption('answers')
  await expect(cards).toHaveCount(0)
  await expect(preview.locator('.variant-page')).toHaveCount(1)
  await expect(preview.locator('.variant-answer-key')).toContainText(answer)
  await expect(preview.locator('.variant-answer-key')).not.toContainText('≈')
  await dialog.getByLabel('Приближённые значения в ответах').check()
  await expect(preview.locator('.variant-answer-key')).toContainText(answer)
  await expect(preview.locator('.variant-answer-key')).toContainText(/≈\s*9,429\s*км/)
  await controls.click()
  await expectWholePaper(preview)
  if (qa) await page.pdf({ path: join(qa, 'teacher-key-a4.pdf'), preferCSSPageSize: true })
  await capture(page, 'print-key-only-390')
  await closeVariants(dialog)
  await expect(printRoot(page)).toHaveCount(0)
  await button(page.getByRole('banner'), 'Вид').click()
  const preferences = page.getByRole('dialog', { name: 'Вид', exact: true })
  await preferences.getByRole('radio', { name: 'Тёмная', exact: true }).check()
  await page.keyboard.press('Escape')
  await expect(preferences).toBeHidden()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await variants(page, 5)
  await page.emulateMedia({ media: 'print' })
  const paper = printRoot(page).locator('.variant-page')
  await expect(paper).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(paper).toHaveCSS('color', ink)
  await expect(page.locator('.wb-app')).toBeHidden()
})

test('a bounded set reports a shortfall and repeats only its checked cards when asked', async ({ page }) => {
  const lesson = lessonNamed('cyclist-pursuit', 'Догоняем между двумя разрешёнными отметками')
  for (const value of lesson.parameters) {
    value.domain = value.id === 'marker-m' ? { min: '5', max: '7' } : { min: value.value, max: value.value }
  }
  await seed(page, { version: 2, lesson, notes: [] })
  const dialog = await variants(page, 2)
  await expect(dialog.getByRole('status').filter({ hasText: /найдено меньше/i })).toBeVisible({ timeout: 20_000 })
  await requestPrint(page, dialog)
  const set = (await draft(page)).classVariants!
  expect(set.variants.map(row => row.values['parameter:marker-m']).sort()).toEqual(['5', '7'])
  expect(set.repeat).toBe(false)
  await button(dialog, 'Настроить печать').click()
  const preview = dialog.getByRole('region', { name: 'Предпросмотр печати на A4' })
  await expect(preview.locator('.variant-card')).toHaveCount(2)
  await dialog.getByLabel(/Добавить копии карточек/).check()
  await expect(preview.locator('.variant-card')).toHaveCount(4)
  expect(await preview.locator('.variant-card').evaluateAll(cards => cards.map(card => card.getAttribute('data-variant'))))
    .toEqual(['1', '2', '1', '2'])
  await dialog.getByLabel('Печатать').selectOption('answers')
  await expect(preview.locator('.variant-answer-key tbody tr')).toHaveCount(2)
  await button(dialog, 'К вариантам').click()
  const second = rows(dialog).nth(1)
  await second.getByRole('button', { name: /Вариант № 2/ }).click()
  await button(second, 'Убрать').click()
  await expect(rows(dialog)).toHaveCount(1)
  await expect(button(dialog, 'Печать')).toBeDisabled()
  await expect(dialog.getByText('Для печати нужны хотя бы два разных проверенных варианта.')).toBeVisible()
})

test('an authored lesson with disconnected wording explains why it cannot generate a set', async ({ page }) => {
  const lesson = lessonNamed('river-turn', 'Катер возвращается из похода')
  await seed(page, {
    version: 2, lesson, notes: [],
    statementOverride: 'Катер проходит 9 км до пристани, разворачивается и плывёт обратно. Где катер через 55 минут?',
  })
  const dialog = await variants(page)
  await expect(dialog.getByRole('status').filter({ hasText: /Числа в вашем условии не связаны/ })).toBeVisible({ timeout: 20_000 })
  await expect(button(dialog, 'Печать')).toBeDisabled()
  expect((await draft(page)).classVariants).toBeUndefined()
  await capture(page, 'unsupported-authored-condition-1440')
})

test('contradictory linked wording requires an explicit switch to scene cards and survives source recovery', async ({ page }) => {
  const lesson = lessonNamed('cyclist-pursuit', 'Велосипедисты с перепутанными скоростями')
  const nodes = generatedStatementNodes(lesson)
  const speeds = nodes.flatMap(node => node.kind === 'reference' && node.reference.kind === 'stage'
    && node.reference.field === 'rate' ? [node] : [])
  expect(speeds).toHaveLength(2)
  const [firstLink, secondLink] = speeds
  const originalFirst = firstLink.reference
  firstLink.reference = secondLink.reference
  secondLink.reference = originalFirst
  const introduction = 'Первый велосипедист стоит. Обсудите, что изменилось.'
  nodes.unshift({ id: 'author-introduction', kind: 'text', text: introduction + '\n\n' })
  await seed(page, serializeLessonDocument({ version: 3, lesson, notes: [], statement: { version: 1, nodes } }))
  const statement = page.getByTestId('statement')
  await expect(statement).toContainText(/Первый велосипедист[^.]+18\s*км\/ч/)
  await expect(statement).toContainText(/Второй велосипедист[^.]+12\s*км\/ч/)
  const dialog = await variants(page)
  await expect(dialog.getByText('Не удалось подобрать варианты', { exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(button(dialog, 'Печать')).toBeDisabled()
  await expect(rows(dialog)).toHaveCount(0)
  expect((await draft(page)).classVariants).toBeUndefined()

  await button(dialog, 'Подготовить по сцене').click()
  await expect(rows(dialog)).toHaveCount(4, { timeout: 20_000 })
  const first = rows(dialog).first()
  await first.getByRole('button', { name: /Вариант № 1/ }).click()
  await first.getByText('Показать условие', { exact: true }).click()
  await expect(first.locator('.variant-statement')).not.toContainText(introduction)
  await expect(first.locator('.variant-statement')).toContainText('выезжает из пункта')
  await expect(first.getByText('Показать ответ', { exact: true })).toBeVisible()
  await button(first, 'Открыть в песочнице').click()
  await expect(dialog).toBeHidden()
  const child = await draft(page)
  expect(child.statement).toBeUndefined()
  expect(child.classVariants).toBeUndefined()
  await expect(statement).not.toContainText(introduction)
  await expect(page.getByTestId('solver-answer')).toBeHidden()

  const library = await deviceLibrary(page)
  await button(library, lesson.title).click()
  await button(library.getByRole('region', { name: 'Предпросмотр урока' }), 'Открыть урок').click()
  const restored = await draft(page)
  expect(restored.statement).toEqual({ version: 1, nodes })
  expect(restored.classVariants?.variants).toHaveLength(4)
  await expect(statement).toContainText(introduction)
  const reopened = await variants(page, 4)
  await expect(button(reopened, 'Печать')).toBeEnabled()
})

test('zero eligible cards stay unavailable for print and invalid teacher numbers are rejected', async ({ page }) => {
  const lesson = lessonNamed('cyclist-pursuit', 'Догоняем на размеченном учебном маршруте')
  for (const value of lesson.parameters) {
    value.domain = value.id === 'marker-m' ? { min: '5999/1000', max: '6001/1000' } : { min: value.value, max: value.value }
  }
  await seed(page, { version: 2, lesson, notes: [] })
  const dialog = await variants(page)
  await expect(dialog.getByRole('status').filter({ hasText: /с другим ответом/i })).toBeVisible({ timeout: 20_000 })
  await expect(button(dialog, 'Печать')).toBeDisabled()
  await expect(rows(dialog)).toHaveCount(0)
  await addTeacherNumbers(dialog, /Координата отметки М/, '-1')
  await expect(dialog.getByRole('alert').filter({ hasText: /Недопустимое значение/ })).toBeVisible()
  await expect(button(dialog, 'Добавить в набор')).toHaveCount(0)
  await button(dialog, 'Отмена').click()
  await expect(button(dialog, 'Печать')).toBeDisabled()
  expect((await draft(page)).classVariants).toBeUndefined()
})

test('a production account keeps the private set while both kinds of public copy omit it', async ({ page, browser }) => {
  test.skip(process.env.MOTION_E2E_PUBLISHING !== '1', 'Requires the opt-in production build')
  test.setTimeout(75_000)
  const site = await startPublishingHost()
  const reader = await browser.newPage({ locale: 'ru-RU' })
  const guest = await browser.newPage({ locale: 'ru-RU' })
  const lesson = lessonNamed('track-lap', 'Первые встречи на круговой трассе')
  const signIn = async (target: Page) => {
    const response = await target.request.post(site.origin + '/api/auth/login', {
      data: { email: teacher.email, password: demoPassword },
    })
    expect(response.status()).toBe(204)
  }
  const responseFor = (target: Page, method: string, path: RegExp) => target.waitForResponse(response =>
    response.request().method() === method && path.test(new URL(response.url()).pathname))
  async function accountLibrary(target: Page) {
    const library = await deviceLibrary(target)
    await button(library, 'В аккаунте').click()
    await expect(library.getByText(teacher.email, { exact: true })).toBeVisible()
    return library
  }

  try {
    // This is the same 14 km, 21 km/h ring-motion setup as Reshu EGE exercise 99596.
    await signIn(page)
    await seed(page, { version: 2, lesson, notes: [{ id: 'private-method', text: notebook }] }, site.address)
    const dialog = await variants(page, 4)
    await requestPrint(page, dialog)
    const set = (await draft(page)).classVariants!
    await closeVariants(dialog)

    const library = await accountLibrary(page)
    const saveDraft = responseFor(page, 'PUT', /\/motion\/api\/draft$/)
    await button(library, 'Сохранить текущий урок как черновик в аккаунте').click()
    expect((await saveDraft).ok()).toBe(true)
    await expect(button(library, 'Просмотреть черновик')).toBeVisible()
    const title = 'Подготовка к уроку на круге'
    await library.getByRole('textbox', { name: 'Название нового урока' }).fill(title)
    const saveNamed = responseFor(page, 'PUT', /\/motion\/api\/lessons\/[^/]+$/)
    await button(library, 'Сохранить текущий урок в аккаунте').click()
    expect((await saveNamed).ok()).toBe(true)
    await expect(button(library, 'Просмотреть урок «' + title + '»')).toBeVisible()

    await signIn(reader)
    await reader.goto(site.address)
    const remote = await accountLibrary(reader)
    const draftResponse = responseFor(reader, 'GET', /\/motion\/api\/draft$/)
    await button(remote, 'Просмотреть черновик').click()
    expect((await (await draftResponse).json()).document.classVariants).toEqual(set)
    await button(remote, 'К списку уроков').click()
    const savedResponse = responseFor(reader, 'GET', /\/motion\/api\/lessons\/[^/]+$/)
    await button(remote, 'Просмотреть урок «' + title + '»').click()
    expect((await (await savedResponse).json()).document.classVariants).toEqual(set)
    await button(remote, 'Открыть на этом устройстве').click()
    await expect(reader.getByRole('heading', { name: title, exact: true })).toBeVisible()
    const accountCopies = await reader.evaluate(({uid, key}) => {
      const prefix = 'mathplatform.motion.account-device.' + uid + '.'
      return Object.keys(localStorage).filter(name => name.startsWith(prefix) && name.endsWith('.' + key))
        .map(name => JSON.parse(localStorage.getItem(name)!) as LessonDocument)
    }, {uid:teacher.uid, key:DRAFT_STORAGE_KEY})
    expect(accountCopies.map(copy => copy.classVariants)).toEqual([set])
    expect(await reader.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBeNull()
    await variants(reader, 4)

    await button(library, 'Мои публикации').click()
    for (const mode of [
      { action: 'Создать ссылку на копию', region: 'Поделиться копией', submit: 'Создать ссылку', param: 'copy', collection: 'shares' },
      { action: 'Опубликовать задачу', region: 'Опубликовать в задачнике', submit: 'Опубликовать', param: 'task', collection: 'publications' },
    ]) {
      await button(library, mode.action).click()
      const publish = library.getByRole('region', { name: mode.region })
      // The source deliberately leaves absolute rider speed unknown. Sharing still requires a public illustration value.
      await publish.getByRole('textbox', { name: /Пробное значение для/ }).fill('42')
      await publish.getByRole('checkbox', { name: 'Подтверждаю, что эти материалы можно включить в копию' }).check()
      const post = responseFor(page, 'POST', new RegExp('/motion/api/' + mode.collection + '$'))
      await button(publish, mode.submit).click()
      const posted = await post
      expect(posted.ok()).toBe(true)
      const payload = posted.request().postDataJSON()
      expect(payload.snapshot.classVariants).toBeUndefined()
      expect(JSON.stringify(payload)).not.toMatch(/classVariants|variants|answer|Ответы для учителя|На доске сравним/)
      const link = library.getByRole('textbox', { name: 'Ссылка на задачу', exact: true }).first()
      await expect(link).toHaveValue(new RegExp('\\?' + mode.param + '='))
      const url = await link.inputValue()
      const read = responseFor(guest, 'GET', new RegExp('/motion/api/' + mode.collection + '/[^/]+$'))
      await guest.goto(url)
      const handout = guest.getByRole('region', { name: 'Предпросмотр задачи' })
      await expect(handout.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible()
      const snapshot = (await (await read).json()).snapshot
      expect(snapshot.classVariants).toBeUndefined()
      expect(snapshot.notes).toBeUndefined()
      expect(JSON.stringify(snapshot)).not.toMatch(/classVariants|variants|answer|Ответы для учителя/)
      await expect(button(handout, 'Варианты задачи')).toHaveCount(0)
      await button(handout, 'Открыть копию').click()
      expect((await draft(guest)).classVariants).toBeUndefined()
    }
    expect((await draft(page)).classVariants).toEqual(set)
  } finally {
    await reader.close()
    await guest.close()
    await site.close()
  }
})


test('a Russian set opens in English with a separate teacher key and the original notebook', async ({page}) => {
  const lesson = lessonNamed('cyclist-pursuit')
  lesson.title = 'Разбор в 7Б'
  await seed(page, {version:2, lesson, notes:[{id:'teacher',text:notebook}]}, '/motion/?lang=ru')
  const ru = await variants(page, 4)
  await addTeacherNumbers(ru, /Координата отметки М/, '25/7')
  await button(ru, 'Добавить в набор').click()
  await expect(rows(ru)).toHaveCount(5)
  const saved = await draft(page)

  await page.goto('/motion/?lang=en')
  await expect(page.getByRole('heading', {name:lesson.title, exact:true})).toBeVisible()
  const working = page.waitForEvent('worker')
  await page.locator('.wb-statement-variants').click()
  await working
  const en = page.getByRole('dialog', {name:'Problem variants'})
  await expect(rows(en)).toHaveCount(5)
  await button(en, 'Set up printing').click()
  await en.getByRole('combobox', {name:'Print', exact:true}).selectOption('both')
  await en.getByLabel('Include approximate answers').check()
  const paper = printRoot(page)
  const cards = paper.locator('.variant-page-cards')
  await expect(cards.first()).toContainText(lesson.title)
  await expect(cards.first().locator('.variant-statement').first()).not.toContainText(/[А-Яа-яЁё]/u)
  await expect(cards.filter({hasText:'375/7'})).toHaveCount(0)
  const key = paper.locator('.variant-page-answers')
  await expect(key).toContainText('Teacher answer key')
  await expect(key).toContainText('375/7 min')
  await expect(key).toContainText('53.571 min')
  await expect(key).toContainText('10.714 km')
  const english = await draft(page)
  expect(english.classVariants?.basis).toBe(saved.classVariants?.basis)
  expect(english.classVariants?.variants).toEqual(saved.classVariants?.variants)
  expect(english.lesson).toEqual(saved.lesson)
  expect(english.notes).toEqual(saved.notes)

  await button(en, 'Back to variants').click()
  await button(rows(en).first(), 'Variant 1').click()
  await button(rows(en).first(), 'Open in sandbox').click()
  await expect(en).toBeHidden()
  const opened = await draft(page)
  expect(opened.lesson.title).toBe(lesson.title + ' — Variant 1')
  expect(opened.lesson.scene.actors[0].name).not.toBe(lesson.scene.actors[0].name)
  expect(opened.lesson.scene.actors[0].name).not.toMatch(/[А-Яа-яЁё]/u)
  const archived = (await deviceSaves(page)).find(doc => doc.lesson.id === lesson.id)
  expect(archived?.lesson).toEqual(saved.lesson)
  expect(archived?.notes).toEqual(saved.notes)
  await page.goto('/motion/?lang=ru')
  await expect(page.getByRole('heading', {name:opened.lesson.title, exact:true})).toBeVisible()
  expect((await draft(page)).lesson).toEqual(opened.lesson)
})

test('opening a FIPI variant keeps both named trials visible in the independent lesson', async ({page}) => {
  const id = 'fipi-mr2026-profile-10.3'
  await page.goto('/motion/?lesson=' + id + '&lang=en')
  await button(page.getByRole('dialog'), 'Open lesson').click()
  await button(page, 'Show trial scene').click()
  const trials = page.getByRole('group', {name:'Separate runs'})
  const days = ['Day one', 'Day two']
  await expect(trials.getByRole('button')).toHaveText(days)
  const source = await draft(page)
  await page.locator('.wb-statement-variants').click()
  const dialog = page.getByRole('dialog', {name:'Problem variants'})
  await expect(rows(dialog)).toHaveCount(4)
  await expect(button(dialog, 'Use scene data')).toHaveCount(0)
  const first = rows(dialog).first()
  await button(first, 'Variant 1').click()
  await first.getByText('Show problem statement',{exact:true}).click()
  const wording = await first.locator('.variant-statement').innerText()
  expect(wording).toMatch(/On the first day, a cyclist/u)
  await button(first, 'Open in sandbox').click()
  await expect(dialog).toBeHidden()

  const copy = await draft(page)
  expect(copy.lesson.id).not.toBe(id)
  expect(copy.statement).toBeDefined()
  await expect(page.getByTestId('statement')).toHaveText(wording)
  await expect(page.getByTestId('statement-origin')).toHaveCount(0)
  await button(page, 'Show trial scene').click()
  await expect(trials.getByRole('button')).toHaveText(days)
  await button(trials, days[1]).click()
  await expect(button(trials, days[1])).toHaveAttribute('aria-pressed', 'true')
  await expect(button(trials, days[0])).toHaveAttribute('aria-pressed', 'false')
  await page.goto('/motion/?lang=ru')
  await button(page, 'Показать пробную сцену').click()
  await expect(page.getByRole('group', {name:'Отдельные заезды'}).getByRole('button')).toHaveText(days)
  expect((await draft(page)).lesson).toEqual(copy.lesson)
  const archived = (await deviceSaves(page)).find(doc => doc.lesson.id === id)
  expect(archived?.lesson).toEqual(source.lesson)
  expect(archived?.classVariants?.variants).toHaveLength(4)
})


test('a compatible saved scene set picks up the edited Russian condition with the same choices', async ({page}) => {
  await page.goto('/motion/?lesson=ege-river-return-dwell-01')
  await button(page.getByRole('dialog'),'Открыть урок').click()
  const source = await draft(page)
  const rowsFromScene = [
    {source:'generated' as const,values:{'parameter:distance':'12','parameter:current':'1'}},
    {source:'generated' as const,values:{'parameter:distance':'48','parameter:current':'4'}},
  ]
  const legacy = newVariantSet(variantBasis({lesson:source.lesson},'scene'),
    {...defaultVariantSettings,count:2,perPage:4,nameLine:false}, rowsFromScene)
  await page.evaluate(({key,doc}) => localStorage.setItem(key,JSON.stringify(doc)),
    {key:DRAFT_STORAGE_KEY,doc:{...source,version:7,classVariants:legacy}})
  await page.goto('/motion/')
  const dialog = await variants(page, 2)
  await expect(dialog.getByText('Формулировки обновлены. Числа и настройки печати сохранены.')).toBeVisible()
  const first = rows(dialog).first()
  await button(first,'Вариант № 1').click()
  await first.getByText('Показать условие',{exact:true}).click()
  const wording = await first.locator('.variant-statement').innerText()
  expect(wording).toContain('Пассажирский катер')
  await closeVariants(dialog)
  const updated = (await draft(page)).classVariants!
  expect(updated.basis).toBe(variantBasis(source))
  expect(updated.variants).toEqual(legacy.variants)
  expect(updated.perPage).toBe(4)
  expect(updated.nameLine).toBe(false)
  const reopened = await variants(page, 2)
  await button(rows(reopened).first(),'Вариант № 1').click()
  await button(rows(reopened).first(),'Открыть в песочнице').click()
  await expect(page.getByTestId('statement')).toHaveText(wording)
  await expect(page.getByTestId('statement-origin')).toHaveCount(0)
})
