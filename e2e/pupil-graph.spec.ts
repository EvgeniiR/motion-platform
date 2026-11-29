import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Lesson } from '../src/domain/model'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

const lesson: Lesson = {
  id:'pupil-bicycle-tour', title:'Велоэкскурсия с привалом', parameters:[],
  question:{kind:'distance',actorId:'ira',minutes:'60'},
  scene:{environment:'road',unit:'km',period:'hour',extent:'8',duration:'60',landmarks:[],actors:[{
    id:'ira', name:'Ира', glyph:'cyclist', color:'#18786e', initial:'0',
    stages:[
      {id:'leave',start:{kind:'time',minutes:'0'},rate:'18',graph:{quantity:'position',from:'0',to:'6',endMinutes:'20'}},
      {id:'rest',start:{kind:'time',minutes:'20'},rate:'0',graph:{quantity:'position',from:'6',to:'6',endMinutes:'30'}},
      {id:'return',start:{kind:'time',minutes:'30'},rate:'-12',graph:{quantity:'position',from:'6',to:'0',endMinutes:'60'}},
      {id:'finish',start:{kind:'time',minutes:'60'},rate:'1'},
    ],
  }]},
}

const button = (page: Page, name: string) => page.getByRole('button',{name,exact:true})
const coordinate = (graph: Locator, name: string) => graph.getByRole('textbox',{name,exact:true})

async function openForecast(page: Page) {
  await page.addInitScript(({key,document}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(document))
  }, {key:DRAFT_STORAGE_KEY,document:{version:5,lesson,notes:[]} satisfies LessonDocument})
  await page.goto('/motion/')
  await button(page,'График').click()
  await page.getByRole('combobox',{name:'Измеряемая величина'}).selectOption('distance')
  await button(page,'Нарисовать прогноз').click()
  const editor = page.getByRole('group',{name:'Прогноз пути · Ира',exact:true})
  await expect(editor.getByRole('img',{name:'Прогноз пути · Ира'})).toBeVisible()
  return editor
}

async function plotPoint(editor: Locator, x: number, y: number, yMax = 10) {
  const paper = editor.locator('.notebook-plot-paper')
  await paper.scrollIntoViewIfNeeded()
  const area = (await paper.boundingBox())!
  return {x:area.x+1+(area.width-2)*x/60, y:area.y+1+(area.height-2)*(1-y/yMax)}
}

test('a learner plots a path, moves it once, and reveals the proven path only on request', async ({page}) => {
  await page.setViewportSize({width:1280,height:800})
  const editor = await openForecast(page)
  const graph = editor.getByRole('img',{name:'Прогноз пути · Ира'})
  await expect(page.getByRole('region',{name:'Сцена и шкала времени'}).getByRole('heading',{name:'График условия',exact:true})).toBeVisible()
  await expect(editor.getByText('x — Время, мин')).toBeVisible()
  await expect(editor.getByText('y — Путь, км')).toBeVisible()
  await expect(graph.locator('[data-y-tick="10"]')).toHaveCount(1)
  await expect(graph.locator('[data-y-tick="12"], .notebook-comparison-line')).toHaveCount(0)
  const compare = button(page,'Сравнить с моделью')
  await expect(compare).toBeDisabled()

  for (const [time,value] of [[0,0],[20,6],[30,6],[60,0]]) {
    const point = await plotPoint(editor,time,value)
    await page.mouse.click(point.x,point.y)
  }
  const points = graph.locator('.notebook-plot-point title')
  await expect(points).toHaveText(['(0; 0)','(20; 6)','(30; 6)','(60; 0)'])
  const start = await plotPoint(editor,60,0)
  const end = await plotPoint(editor,60,4)
  await page.mouse.move(start.x,start.y)
  await page.mouse.down()
  await page.mouse.move(end.x,end.y,{steps:5})
  await page.mouse.up()
  await expect(points.last()).toHaveText('(60; 4)')
  await button(page,'Отменить изменение графика').click()
  await expect(points.last()).toHaveText('(60; 0)')
  await expect(graph.locator('.notebook-comparison-line')).toHaveCount(0)

  await compare.click()
  await expect(graph.locator('.notebook-comparison-line title').last()).toHaveText('Модель: (60; 12)')
  await expect(points.last()).toHaveText('(60; 0)')
  await button(page,'Показать классу').click()
  const projected = page.getByRole('img',{name:'Прогноз пути · Ира'})
  await expect(projected.locator('.notebook-comparison-line title').last()).toHaveText('Модель: (60; 12)')
  await button(page,'Скрыть модель').click()
  await expect(projected.locator('.notebook-comparison-line')).toHaveCount(0)
  await button(page,'Сравнить с моделью').click()
  await expect(projected.locator('.notebook-comparison-line')).toHaveCount(1)
  await button(page,'Редактировать').click()
  await expect(graph.locator('.notebook-comparison-line')).toHaveCount(1)
  await button(page,'Скрыть модель').click()
  await expect(graph.locator('.notebook-comparison-line')).toHaveCount(0)
  await editor.getByText('Координаты точек',{exact:true}).press('Enter')
  await coordinate(editor,'y · точка 4').fill('12')
  await expect(points.last()).toHaveText('(60; 12)')
  await editor.getByText('Масштаб и название',{exact:true}).click()
  await coordinate(editor,'Название графика').fill('Гипотеза Иры')
  await expect(editor.getByText('Гипотеза Иры',{exact:true})).toBeVisible()
  await coordinate(editor,'Верхняя граница оси y').fill('15')
  await button(page,'Применить масштаб').click()
  await expect(graph.locator('[data-y-tick="15"]')).toHaveCount(1)
  await page.reload()
  await button(page,'Решение').click()
  await expect(points.last()).toHaveText('(60; 12)')
  await expect(graph.locator('[data-y-tick="15"]')).toHaveCount(1)
  await expect(graph.locator('.notebook-comparison-line')).toHaveCount(0)
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!),DRAFT_STORAGE_KEY) as LessonDocument
  expect(saved.version).toBe(10)
  expect(saved.notes).toHaveLength(1)
  await expect(editor.getByText('Гипотеза Иры',{exact:true})).toBeVisible()
  await button(page,'Показать классу').click()
  const caption = page.locator('.notebook-prediction-caption')
  await expect(caption).toContainText('Прогноз пути · Ира')
  await expect(caption).toContainText('Гипотеза Иры')
  await button(page,'График').click()
  await page.getByRole('combobox',{name:'Измеряемая величина'}).selectOption('distance')
  await button(page,'Нарисовать прогноз').click()
  await expect(editor).toHaveCount(1)
  await expect(points.last()).toHaveText('(60; 12)')
})

test.describe('pupil touch drawing', () => {
  test.use({hasTouch:true,viewport:{width:390,height:844}})
  test('a board tap expands the neutral scale and allows forecasts above its original range', async ({page}) => {
    await page.setViewportSize({width:1280,height:800})
    const editor = await openForecast(page)
    const plot = editor.getByRole('img',{name:'Прогноз пути · Ира'})
    await expect(plot.locator('[data-y-tick="10"]')).toHaveCount(1)
    await button(page,'Расширить шкалу y').tap()
    await expect(plot.locator('[data-y-tick="20"]')).toHaveCount(1)
    await expect(plot.locator('.notebook-comparison-line')).toHaveCount(0)
    for (const [time,height] of [[20,12],[40,13],[60,15]]) {
      const point = await plotPoint(editor,time,height,20)
      await page.touchscreen.tap(point.x,point.y)
    }
    await expect(plot.locator('.notebook-plot-point title')).toHaveText(['(20; 12)','(40; 13)','(60; 15)'])
  })
  test('tapping and sliding draw into the same exact editable coordinates', async ({page}) => {
    const editor = await openForecast(page)
    const first = await plotPoint(editor,20,6)
    await page.touchscreen.tap(first.x,first.y)
    const point = editor.locator('.notebook-plot-point title')
    await expect(point).toHaveText('(20; 6)')
    const start = await plotPoint(editor,20,6)
    const next = await plotPoint(editor,30,8)
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]})
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[next]})
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect(point).toHaveText('(30; 8)')
    await editor.getByRole('button',{name:'Координаты точек'}).tap()
    await expect(coordinate(editor,'y · точка 1')).toHaveValue('8')
    await button(page,'Отменить изменение графика').tap()
    await expect(point).toHaveText('(20; 6)')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})
