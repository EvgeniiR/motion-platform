import { expect, test } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

test('a long generated condition keeps its text, variant number and paper order on every continuation', async ({page}) => {
  const lesson = structuredClone(catalog.find(lesson => lesson.id === 'cyclist-pursuit')!)
  lesson.title = 'Встреча у перекрёстка. ' + 'Маршрут школьной экскурсии. '.repeat(7) + 'Обратный путь'
  const landmarkName = (i:number) => 'Контрольный пункт ' + (i+1) +
    ' экскурсионного маршрута у старой пристани, рядом с пешеходным переходом и остановкой школьного автобуса'
  lesson.scene.landmarks.push(...Array.from({length:46},(_,i) => ({
    id:'excursion-' + i, label:landmarkName(i), at:String(i+30),
  })))
  const document:LessonDocument = {version:2,lesson,notes:[]}
  await page.addInitScript(({key,document}) => localStorage.setItem(key,JSON.stringify(document)), {key:DRAFT_STORAGE_KEY,document})
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Варианты задачи',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Варианты задачи'})
  const previewButton = dialog.getByRole('button',{name:'Настроить печать'})
  await expect(previewButton).toBeEnabled({timeout:20_000})
  await previewButton.click()
  const preview = dialog.getByRole('region',{name:'Предпросмотр печати на A4'})
  const print = page.locator('body > .variant-print-root')
  const source = page.locator('body > .variant-sheet-source')
  const full = await source.locator('.variant-statement').allTextContents()
  expect(full).toHaveLength(4)
  for (const [i,statement] of full.entries()) {
    const cards = preview.locator(`[data-variant="${i+1}"]`)
    const fragments = await cards.locator('.variant-statement').allTextContents()
    expect(fragments.length).toBeGreaterThan(1)
    expect(fragments.join('')).toBe(statement)
    expect(statement).toContain(landmarkName(0))
    expect(statement).toContain(landmarkName(45))
    await expect(cards.last().locator('.variant-card-title')).toContainText('Обратный путь')
    await expect(cards.nth(1).locator('h3')).toHaveText('Вариант ' + (i+1) + ' · продолжение 2')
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
