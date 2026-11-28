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
  const preview = dialog.getByRole('region',{name:'Предварительный просмотр листов A4'})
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
