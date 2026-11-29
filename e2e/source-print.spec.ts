import { expect, test, type Locator, type Page } from '@playwright/test'
import { join } from 'node:path'
import { catalog } from '../src/content/catalog'
import { resolveStatement } from '../src/content/statementBindings'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

const printButton = (root: Page | Locator) => root.getByRole('button', { name: 'Печать условия', exact: true })
const printSheet = (page: Page) => page.locator('body > .source-lesson-print')

function builtin(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

async function beginPrint(page: Page, button: Locator) {
  // Headless Chromium can make a real PDF below but does not show its native print dialog.
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.sourcePrint = document.querySelector('body > .source-lesson-print') ? 'ready' : 'missing'
    }
  })
  await button.click()
  await expect(page.locator('body')).toHaveAttribute('data-source-print', 'ready')
  await expect(printSheet(page)).toBeHidden()
  await page.emulateMedia({ media: 'print' })
  await expect(printSheet(page)).toBeVisible()
  await expect(page.locator('.wb-app')).toBeHidden()
}

async function makePdf(page: Page, name: string) {
  const captures = process.env.MOTION_QA_DIR
  const pdf = await page.pdf({ preferCSSPageSize: true, path: captures ? join(captures, name + '.pdf') : undefined })
  return pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu)?.length
}

async function finishPrint(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await page.emulateMedia({ media: 'screen' })
  await expect(printSheet(page)).toHaveCount(0)
}

async function openDraft(page: Page, doc: LessonDocument) {
  await page.addInitScript(({ key, doc }) => localStorage.setItem(key, JSON.stringify(doc)), { key: DRAFT_STORAGE_KEY, doc })
  await page.goto('/motion/')
}

test('a long custom authored source prints over multiple A4 pages with its declared diagram', async ({ page }) => {
  const lesson = builtin('road-graph-cyclist')
  lesson.title = 'Поездка по старой дороге'
  lesson.question = { kind: 'custom', text: 'Другой вопрос модели.' }
  const chapter = (i: number) => 'Этап ' + (i + 1) + '. ' +
    'Обсудите с одноклассником, как описать поездку участника. Объясните выбор по рисунку условия.'
  const statement = 'В начале поездки.\n  Первая остановка.\n\n' +
    Array.from({ length: 56 }, (_, index) => chapter(index)).join('\n\n') + '\n\nГде на рисунке велосипедист стоял?'
  await openDraft(page, { version: 5, lesson, statementOverride: statement, notes: [{ id: 'one', text: 'Запись только для учителя' }] })

  expect(await page.getByTestId('statement').locator('p').first().textContent()).toBe(statement)
  await beginPrint(page, printButton(page))
  const sheet = printSheet(page)
  await expect(sheet.getByRole('heading')).toHaveText(lesson.title)
  expect((await sheet.locator('.source-lesson-print__paragraph').allTextContents()).join('')).toBe(statement)
  const ending = sheet.locator('.paper-graph-with-lead')
  await expect(ending.locator('.source-lesson-print__paragraph')).toHaveText('Где на рисунке велосипедист стоял?')
  await expect(ending.locator('.paper-graph-segment')).toHaveCount(3)
  await expect(sheet).not.toContainText(/Другой вопрос модели|Запись только для учителя|18\s*км\/ч|Ответы для учителя/)
  expect(await makePdf(page, 'source-print-long-authored')).toBeGreaterThan(1)
  await finishPrint(page)
  await expect(printButton(page)).toBeVisible()
})

test('the workbench prints the linked wording without an unknown parameter sample', async ({ page }) => {
  const lesson = builtin('cyclist-pursuit')
  lesson.parameters.find(parameter => parameter.id === 'second-speed')!.given = false
  lesson.parameters.find(parameter => parameter.id === 'second-speed')!.value = '12345'
  const doc: LessonDocument = { version: 3, lesson, notes: [], statement: { version: 1, nodes: [
    { id: 'before', kind: 'text', text: 'Первое предложение.\n\nОтметка М: ' },
    { id: 'mark', kind: 'reference', reference: { kind: 'parameter', paramId: 'marker-m', field: 'value' } },
    { id: 'middle', kind: 'text', text: '.\nСкорость: ' },
    { id: 'speed', kind: 'reference', reference: { kind: 'parameter', paramId: 'second-speed', field: 'value' } },
    { id: 'after', kind: 'text', text: '.\n' },
  ] } }
  await openDraft(page, doc)
  const visible = await page.getByTestId('statement').textContent()
  expect(visible).toMatch(/Отметка М: 6\s*км/)
  expect(visible).not.toContain('12345')
  await beginPrint(page, printButton(page))
  expect((await printSheet(page).locator('.source-lesson-print__paragraph').allTextContents()).join('')).toBe(visible)
  await expect(printSheet(page).getByRole('img')).toHaveCount(0)
  const givens = printSheet(page).locator('[data-schematic="givens"]')
  await expect(givens).toContainText('6 км')
  await expect(givens).not.toContainText('12345')
  expect(await makePdf(page, 'source-print-linked')).toBe(1)
  await finishPrint(page)
})

test('the direct print locates the observed train rear without inventing a bridge end', async ({page}) => {
  await page.goto('/motion/?lesson=train-length-observation')
  const preview = page.getByRole('dialog',{name:'Предпросмотр урока'})
  await beginPrint(page,printButton(preview))
  const figure = printSheet(page).locator('[data-rail-diagram="rear-observation"]')
  await expect(figure.getByRole('img')).toHaveAccessibleName(/45 с · 450 м/u)
  await expect(figure.locator('[data-contact="observed-rear"]')).toHaveCount(1)
  await expect(figure).not.toContainText(/Длина моста|Конец моста/u)
  expect(await makePdf(page,'source-print-train-rear')).toBe(1)
  await finishPrint(page)
})

test('a ready direct link prints its generated condition and exact graph before opening the lesson', async ({ page }) => {
  await page.goto('/motion/?lesson=road-graph-cyclist')
  const preview = page.getByRole('dialog', { name: 'Предпросмотр урока' })
  const button = printButton(preview)
  await expect(button).toBeVisible()
  if (process.env.MOTION_QA_DIR) await page.screenshot({ path: join(process.env.MOTION_QA_DIR, 'source-print-direct-link.png') })
  await beginPrint(page, button)
  await expect(preview).toBeHidden()
  const sheet = printSheet(page)
  const condition = resolveStatement({ lesson: builtin('road-graph-cyclist') }).text.split('\n\n')
  expect((await sheet.locator('.source-lesson-print__paragraph').allTextContents()).join('')).toBe([condition[0],condition[2]].join('\n\n'))
  await expect(sheet.getByRole('img', { name: /Велосипедист/ })).toHaveAccessibleDescription(/\(30; -1\)/u)
  await expect(sheet.locator('.paper-graph-plot .paper-graph-zero')).toHaveCount(2)
  await expect(sheet.locator('.paper-graph-plot text')).toContainText(['0', '30'])
  await expect(sheet.locator('.paper-graph-vertices')).toHaveCount(0)
  await expect(sheet).not.toContainText(/18\s*км\/ч|Ответы для учителя|Открыть урок/)
  expect(await makePdf(page, 'source-print-graph')).toBe(1)
  await finishPrint(page)
  await expect(preview).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBeNull()
})

test.describe('direct handout at classroom and phone sizes', () => {
  test.use({ hasTouch: true })

  test('the question and the graph axes are visible above the actions', async ({ page }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 390, height: 740 },
      { width: 1280, height: 720 },
      { width: 1440, height: 900 },
    ]) {
      await test.step(`${viewport.width}×${viewport.height}`, async () => {
        await page.setViewportSize(viewport)
        await page.goto('/motion/?lesson=road-graph-cyclist')
        const preview = page.getByRole('dialog', { name: 'Предпросмотр урока' })
        await expect(preview.locator('.lesson-handout__statement')).toBeInViewport({ ratio: 1 })
        await expect(preview.getByRole('img', { name: /Велосипедист/ })).toBeInViewport({ ratio: 1 })
        await expect(printButton(preview)).toBeInViewport({ ratio: 1 })
        await expect(preview.getByRole('button', { name: 'Открыть урок', exact: true })).toBeInViewport({ ratio: 1 })
      })
    }
  })
})

test('the English handout prints translated givens and exact graph coordinates', async ({ page }) => {
  await page.goto('/motion/?lesson=road-graph-cyclist&lang=en')
  const preview = page.getByRole('dialog')
  await beginPrint(page, preview.getByRole('button', {name:'Print problem statement', exact:true}))
  const sheet = printSheet(page)
  await expect(sheet).not.toContainText(/[А-Яа-яЁё]/u)
  await expect(sheet.locator('.paper-graph-plot .paper-graph-zero')).toHaveCount(2)
  await expect(sheet.locator('.paper-graph-plot text')).toContainText(['0', '30'])
  await expect(sheet.getByRole('img', { name: /Cyclist/ })).toHaveAccessibleDescription(/\(30; -1\)/u)
  await expect(sheet.locator('.paper-graph figcaption')).toContainText('Position x, km')
  await expect(sheet.locator('.paper-graph-axis')).toHaveText('Time t, min')
  await expect(sheet).not.toContainText('18 km/h')
  expect(await makePdf(page, 'source-print-graph-en')).toBe(1)
  await finishPrint(page)
  await expect(preview).toBeVisible()
})
