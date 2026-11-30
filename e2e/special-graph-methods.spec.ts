import { expect, test, type Page } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY, requiredLessonDocumentVersion } from '../src/library/storage'
import { DISPLAY_KEY, encodeDisplayPreferences } from '../src/display/preferences'
import type { Lesson } from '../src/domain/model'

async function openProof(page:Page, lesson:Lesson) {
  await page.addInitScript(({key,document}) => localStorage.setItem(key,JSON.stringify(document)),
    {key:DRAFT_STORAGE_KEY,document:{version:requiredLessonDocumentVersion({lesson,notes:[]}),lesson,notes:[]}})
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const reader = page.getByRole('region',{name:'Автоматический разбор'})
  await reader.getByRole('button',{name:'График',exact:true}).click()
  return reader
}

function sample(id:string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

test('the bridge graph times the leading and trailing ends; reversing changes which end leads', async ({page}) => {
  const lesson = sample('train-bridge')
  const train = lesson.scene.actors[0]
  train.initial = '780'
  train.stages[0].rate = '-600'
  lesson.question = {kind:'trainPassage',actorId:train.id,entryMarkId:'exit',exitMarkId:'entry'}
  const reader = await openProof(page,lesson)
  const graph = reader.getByRole('img',{name:'Графическое решение'})
  await expect(graph.locator('polyline')).toHaveCount(2)
  await expect(graph.locator('[data-level]')).toHaveCount(2)
  await expect(graph.locator('[data-coordinate="1/10,540"]')).toHaveCount(1)
  await expect(graph.locator('[data-coordinate="13/10,0"]')).toHaveCount(1)
  await expect(reader).toContainText('Левый конец доходит до отметки «Конец моста»')
  await expect(reader).toContainText('Правый конец доходит до отметки «Начало моста»')
  await expect(reader).toContainText('78 − 6 = 72 с')
  await expect(reader.locator('[data-proof-knot="1/10"]')).toContainText('Передний (левый) конец')
  await expect(reader.locator('[data-proof-knot="13/10"]')).toContainText('Задний (правый) конец')
  if (process.env.MOTION_QA_DIR) await reader.screenshot({path:process.env.MOTION_QA_DIR+'/bridge-graph.png'})
  await reader.getByRole('button',{name:/Перейти к моменту.*B · 78 с/}).click()
  await expect(page.getByRole('slider',{name:'Шкала времени'})).toHaveAttribute('aria-valuetext','78 с')
  const trainReading = page.getByRole('group',{name:'Участники · Железная дорога'}).locator('[data-actor-id="train"]')
  await expect(trainReading).toContainText('10 м/с')
  await expect(trainReading).toHaveAttribute('data-rate','-600')
  await reader.getByRole('button',{name:'По моментам',exact:true}).click()
  await expect(reader.getByRole('table',{name:'Прохождение поезда'})).toBeVisible()
  await expect(reader.getByRole('columnheader',{name:'Время, с',exact:true})).toBeVisible()
  await expect(reader.getByRole('columnheader',{name:'Координата x от «Начало моста», м',exact:true})).toBeVisible()
  await expect(reader.locator('tr[data-time="1/10"] td')).toHaveText(['540','720'])
  await expect(reader.locator('.cp-evidence-reading')).toContainText('780 − 180 = 600 м')
  await expect(reader.locator('.cp-evidence-reading')).toContainText('78 − 6 = 72 с')
})

test('the post graph includes the approach and slowdown and subtracts the entry time on a phone', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  const reader = await openProof(page,sample('train-pole-slowdown'))
  const graph = reader.getByRole('img',{name:'Графическое решение'})
  await expect(graph.locator('[data-level="180"]')).toHaveCount(1)
  await expect(graph.locator('[data-coordinate="9/20,180"]')).toHaveCount(1)
  await expect(graph.locator('[data-coordinate="1,180"]')).toHaveCount(1)
  await expect(reader).toContainText('30 + (180 − 80) ÷ (10/3) = 60 с')
  await expect(reader).toContainText('60 − 27 = 33 с')
  const figure = reader.locator('.cp-evidence-figure')
  expect(await figure.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  if (process.env.MOTION_QA_DIR) await figure.screenshot({path:process.env.MOTION_QA_DIR+'/post-graph-phone.png'})
  await reader.getByRole('button',{name:'По моментам',exact:true}).click()
  const calculation = reader.locator('.cp-evidence-reading')
  await expect(calculation).toContainText('24 км/ч = 20/3 м/с')
  await expect(calculation).toContainText('200 − 120 = 80 м')
  await expect(calculation).toContainText('30 + (180 − 80) ÷ (10/3) = 60 с')
  await expect(calculation).toContainText('60 − 27 = 33 с')
})

test('a given graph supplies the signed slope, and speed is its magnitude in the requested unit', async ({page}) => {
  const lesson = sample('road-graph-cyclist')
  lesson.question = {kind:'graphSpeed',actorId:'rider',stageId:'back'}
  const reader = await openProof(page,lesson)
  const graph = reader.getByRole('img',{name:'Графическое решение'})
  await expect(graph.locator('[data-coordinate="20,5"]')).toHaveCount(1)
  await expect(graph.locator('[data-coordinate="30,-1"]')).toHaveCount(1)
  await expect(reader).toContainText('Δx/Δt = -6 ÷ 10 = -0,6 км/мин')
  await expect(reader).toContainText('0,6 × 60 = 36 км/ч')
  await expect(reader.getByRole('button',{name:'По моментам',exact:true})).toHaveCount(0)
  if (process.env.MOTION_QA_DIR) await reader.screenshot({path:process.env.MOTION_QA_DIR+'/graph-slope.png'})
  await reader.getByRole('button',{name:/Начало участка · A/}).click()
  await expect(page.getByRole('slider',{name:/Время на графике/})).toHaveAttribute('aria-valuetext','20 мин')
})

test('a given approach distance has a separate graph dimension after a unit edit on a large-text phone', async ({page}) => {
  const lesson = sample('fipi-mr2026-basic-20.3')
  Object.assign(lesson.parameters.find(p => p.id === 'fromB')!,{unit:'m',value:'165000'})
  await page.addInitScript(({key,value}) => localStorage.setItem(key,value),{key:DISPLAY_KEY,value:encodeDisplayPreferences({theme:'light',size:'large'})})
  await page.setViewportSize({width:390,height:844})
  const reader = await openProof(page,lesson)
  const plot = reader.getByRole('img',{name:'Графическое решение'})
  const label = plot.locator('.ms-given-span text')
  await expect(label).toHaveText('165 км')
  const layout = await label.evaluate(text => {
    const svg = text.closest('svg')!
    const box = text.getBoundingClientRect()
    const plotRight = svg.querySelector('polyline')!.getBoundingClientRect().right
    return {clear:box.left>plotRight, fits:box.right<=svg.getBoundingClientRect().right}
  })
  expect(layout).toEqual({clear:true,fits:true})
  await expect(reader.locator('.cp-evidence-reading')).toContainText('320 − 165 = 155 км')
  if (process.env.MOTION_QA_DIR) await reader.locator('.cp-evidence-figure').screenshot({path:process.env.MOTION_QA_DIR+'/changed-given-graph.png'})
})
