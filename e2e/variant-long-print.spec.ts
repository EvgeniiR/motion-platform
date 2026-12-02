import { expect, test } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

test('a long generated condition keeps its text, variant number and paper order on every continuation', async ({page}) => {
  const lesson = structuredClone(catalog.find(lesson => lesson.id === 'cyclist-pursuit')!)
  lesson.title = 'Встреча у перекрёстка. ' + 'Маршрут школьной экскурсии. '.repeat(7) + 'Обратный путь'
  const landmarkName = (i:number) => 'Контрольный пункт ' + (i+1) +
    ' экскурсионного маршрута у старой пристани, рядом с пешеходным переходом и остановкой школьного автобуса'
  const checkpoints = Array.from({length:46},(_,i) => ({
    id:'excursion-' + i, label:landmarkName(i), at:String(i+30),
  }))
  lesson.scene.landmarks.push(...checkpoints)
  // Use the checkpoints in the schedule so they belong to the generated condition.
  const first = lesson.scene.actors[0]
  first.stages.push(...checkpoints.map(mark => ({
    id:mark.id + '-stage',
    start:{kind:'reaches' as const, actorId:first.id, markId:mark.id},
    rate:first.stages[0].rate,
  })))
  const document:LessonDocument = {version:2,lesson,notes:[]}
  await page.addInitScript(({key,document}) => localStorage.setItem(key,JSON.stringify(document)), {key:DRAFT_STORAGE_KEY,document})
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Варианты задачи',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Варианты задачи'})
  const previewButton = dialog.getByRole('button',{name:'Настроить печать'})
  await expect(previewButton).toBeEnabled({timeout:20_000})
  const instruction = Array.from({length:64}, (_, i) => `Проверьте отметку № ${i+1}.`).join('\n')
  await dialog.getByRole('textbox',{name:'Указание для всех вариантов'}).fill(instruction)
  await previewButton.click()
  const preview = dialog.getByRole('region',{name:'Предпросмотр печати на A4'})
  const print = page.locator('body > .variant-print-root')
  const source = page.locator('body > .variant-sheet-source')
  const full = await source.locator('.variant-statement').allTextContents()
  expect(full).toHaveLength(4)
  for (const density of ['2','4']) {
    await dialog.getByLabel('На листе A4').selectOption(density)
    for (const [i,statement] of full.entries()) {
      const cards = preview.locator(`[data-variant="${i+1}"]`)
      const instructions = await cards.locator('.variant-instruction').allTextContents()
      expect(instructions.length).toBeGreaterThan(1)
      expect(instructions.join('')).toBe(instruction)
      const fragments = await cards.locator('.variant-statement').allTextContents()
      expect(fragments.length).toBeGreaterThan(1)
      expect(fragments.join('')).toBe(statement)
      expect(statement).toContain(landmarkName(0))
      expect(statement).toContain(landmarkName(45))
      await expect(cards.last().locator('.variant-card-title')).toContainText('Обратный путь')
      await expect(cards.nth(1).locator('h3')).toHaveText('Вариант ' + (i+1) + ' · продолжение 2')
      await expect(cards.locator('.paper-answer-line')).toHaveCount(1)
      await expect(cards.last().locator('.paper-answer-line')).toBeVisible()
      expect(await cards.evaluateAll(items => items.every(card => card.children.length > 1))).toBe(true)
    }
  }
  const onScreen = await preview.locator('.variant-page').allTextContents()
  const firstFits = () => preview.locator('.variant-page').first().evaluate(first => {
    const sheet = first.getBoundingClientRect()
    const pane = first.closest('.variant-sheet-preview')!.getBoundingClientRect()
    const body = first.closest('.cv-body')!.getBoundingClientRect()
    return sheet.top >= Math.max(pane.top,body.top) && sheet.bottom <= Math.min(pane.bottom,body.bottom)-3
  })
  await expect.poll(firstFits).toBe(true)
  await page.setViewportSize({width:390,height:844})
  const zoom = preview.getByRole('combobox',{name:'Масштаб просмотра'})
  await zoom.selectOption('actual')
  const viewport = preview.locator('.variant-sheet-preview')
  await expect.poll(() => viewport.evaluate(el => el.scrollWidth > el.clientWidth + 300)).toBe(true)
  await zoom.selectOption('page')
  await expect.poll(firstFits).toBe(true)
  await expect.poll(() => viewport.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.emulateMedia({media:'print'})
  await expect(dialog).toBeHidden()
  await expect(print).toBeVisible()
  expect(await print.locator('.variant-page').allTextContents()).toEqual(onScreen)
  expect(await print.locator('.variant-card').evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight+1))).toBe(true)
  const pdf = await page.pdf({preferCSSPageSize:true})
  // Chromium writes one PDF page dictionary per physical page.
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu)).toHaveLength(onScreen.length)
})

test('promotes only the compact card that cannot fit its answer line', async ({page}) => {
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Варианты задачи',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Варианты задачи'})
  const setup = dialog.getByRole('button',{name:'Настроить печать'})
  await expect(setup).toBeEnabled({timeout:20_000})
  await setup.click()
  const preview = dialog.getByRole('region',{name:'Предпросмотр печати на A4'})
  const print = page.locator('body > .variant-print-root')
  await expect(preview.locator('.variant-page-2')).toHaveCount(2)
  await expect(preview.locator('.paper-answer-line')).toHaveCount(4)

  // Create a card whose remaining space is insufficient for its response
  // area at half width while the full-width row can fit it comfortably.
  await page.addStyleTag({content:`
    .variant-page-4 .variant-card[data-variant="1"]:not(.variant-card-wide) > .paper-answer-line {
      margin-top: 110mm;
    }
  `})
  await dialog.getByLabel('На листе A4').selectOption('4')
  await expect(preview.locator('.variant-card-wide')).toHaveCount(1)
  await expect(preview.locator('.variant-card-wide')).toHaveAttribute('data-variant','1')
  await expect(preview.locator('.paper-answer-line')).toHaveCount(4)
  await page.emulateMedia({media:'print'})
  await expect(print.locator('.paper-answer-line')).toHaveCount(4)
  expect(await print.locator('.variant-card').evaluateAll(items =>
    items.every(card => card.scrollHeight <= card.clientHeight + 1))).toBe(true)
  const pdf = await page.pdf({preferCSSPageSize:true})
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu)).toHaveLength(await print.locator('.variant-page').count())
})

test('continues the response fields when the complete card needs more than a page', async ({page}) => {
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Варианты задачи',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Варианты задачи'})
  const setup = dialog.getByRole('button',{name:'Настроить печать'})
  await expect(setup).toBeEnabled({timeout:20_000})

  // Leave the selected response block room on a fresh page, but not below
  // the figure on its initial page, regardless of the chosen grid.
  await page.addStyleTag({content:`
    .variant-page .variant-card[data-variant="1"] > .paper-answer-line { margin-top: 230mm; }
  `})
  await setup.click()
  const preview = dialog.getByRole('region',{name:'Предпросмотр печати на A4'})
  const print = page.locator('body > .variant-print-root')
  for (const density of ['2','4']) {
    await dialog.getByLabel('На листе A4').selectOption(density)
    const cards = preview.locator('.variant-card[data-variant="1"]')
    await expect(cards).toHaveCount(2)
    await expect(cards.first().locator('.variant-statement')).toBeVisible()
    await expect(cards.first().locator('.paper-answer-line')).toHaveCount(0)
    await expect(cards.last().getByRole('heading',{name:'Вариант 1 · продолжение 2'})).toBeVisible()
    await expect(cards.last().locator('.paper-answer-line span')).toHaveCount(2)
    await expect(preview.locator('.paper-answer-line')).toHaveCount(4)
    expect(await cards.evaluateAll(items => items.every(card =>
      card.children.length > 1 && card.scrollHeight <= card.clientHeight + 1))).toBe(true)
  }
  await page.emulateMedia({media:'print'})
  await expect(print.locator('.variant-page-full .paper-answer-line span')).toHaveCount(2)
  const pdf = await page.pdf({preferCSSPageSize:true})
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu)).toHaveLength(await print.locator('.variant-page').count())
})

test('a verified schematic with many schedule rows retains all of its givens across A4 continuations', async ({page}) => {
  const lesson = structuredClone(catalog.find(lesson => lesson.id === 'tank-valves')!)
  const outlet = lesson.scene.actors[1]
  lesson.scene.duration = '90'
  outlet.stages.push(...Array.from({length:65}, (_, index) => ({
    id: 'scheduled-drain-' + index, start: {kind:'time' as const, minutes:String(12 + index)},
    rate: index % 2 === 0 ? '-3' : '0',
  })))
  const document: LessonDocument = {version:2,lesson,notes:[]}
  await page.addInitScript(({key,document}) => localStorage.setItem(key,JSON.stringify(document)), {key:DRAFT_STORAGE_KEY,document})
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Варианты задачи',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Варианты задачи'})
  const previewButton = dialog.getByRole('button',{name:'Настроить печать'})
  await expect(previewButton).toBeEnabled({timeout:20_000})
  await previewButton.click()
  const preview = dialog.getByRole('region',{name:'Предпросмотр печати на A4'})
  const source = page.locator('body > .variant-sheet-source .variant-card[data-variant="1"]')
  const rows = '.problem-schematic dl > div'
  const expected = await source.locator(rows).allTextContents()
  expect(expected.length).toBeGreaterThan(60)
  const fragments = preview.locator('.variant-card[data-variant="1"]')
  expect(await fragments.locator('.problem-schematic dl').count()).toBeGreaterThan(1)
  expect(await fragments.locator(rows).allTextContents()).toEqual(expected)
  await expect(fragments.locator('.paper-answer-line')).toHaveCount(1)
  await expect(fragments.last().locator('.paper-answer-line')).toBeVisible()
  await page.emulateMedia({media:'print'})
  const print = page.locator('body > .variant-print-root')
  const pdf = await page.pdf({preferCSSPageSize:true})
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu)).toHaveLength(await print.locator('.variant-page').count())
})

test('a graphical condition with a very long actor name keeps every required plot', async ({page}) => {
  const lesson = structuredClone(catalog.find(lesson => lesson.id === 'road-graph-cyclist')!)
  lesson.title = 'График с длинной авторской подписью'
  lesson.scene.actors[0].name = 'Гонщик ' + 'из школьной команды в жёлтой форме '.repeat(240)
  const document: LessonDocument = {version:5,lesson,notes:[]}
  await page.addInitScript(({key,document}) => localStorage.setItem(key,JSON.stringify(document)), {key:DRAFT_STORAGE_KEY,document})
  await page.goto('/motion/')
  await expect(page.getByRole('heading',{name:lesson.title,exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Варианты задачи',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Варианты задачи'})
  const previewButton = dialog.getByRole('button',{name:'Настроить печать'})
  await expect(previewButton).toBeEnabled({timeout:20_000})
  await previewButton.click()
  const preview = dialog.getByRole('region',{name:'Предпросмотр печати на A4'})
  await expect(preview.locator('.paper-graph-plot')).toHaveCount(4)
  await page.emulateMedia({media:'print'})
  const printedCards = page.locator('body > .variant-print-root .variant-card')
  const overflow = await printedCards.evaluateAll(cards => cards.filter(card => card.scrollHeight > card.clientHeight + 1).map(card => [card.clientHeight,card.scrollHeight,card.className]))
  expect(overflow).toEqual([])
})
