import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { catalog } from '../src/content/catalog'
import type { Lesson } from '../src/domain/model'
import { DRAFT_STORAGE_KEY, requiredLessonDocumentVersion } from '../src/library/storage'

const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true})
const editor = (page:Page) => page.getByRole('dialog',{name:'Задать ломаной'})
const coordinate = (page:Page,n:number) => editor(page).getByRole('textbox',{name:'Координата вершины '+n+', км'})
async function openLesson(page:Page,id:string) {
  await page.goto('/motion/?lesson='+id)
  const preview = page.getByRole('dialog',{name:'Предпросмотр урока'})
  await preview.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await expect(preview).toBeHidden()
}
async function readDraft(page:Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!).lesson, DRAFT_STORAGE_KEY)
}
async function capture(page:Page,name:string) {
  if (process.env.MOTION_QA_DIR) await page.screenshot({path:join(process.env.MOTION_QA_DIR,name+'.png')})
}

test('a graphical law updates its adjoining segments together, preserves notebook and restores the prior law through undo', async ({page}) => {
  await page.setViewportSize({width:1440,height:900})
  await openLesson(page,'road-graph-cyclist')
  const statement = page.getByTestId('statement')
  await expect(statement).toContainText('График координаты x(t) велосипедиста проходит через точки (0 мин, 2 км), (10 мин, 5 км), (20 мин, 5 км) и (30 мин, −1 км). Соседние точки соединены отрезками.')
  await expect(statement).not.toContainText('18 км/ч')
  await expect(page.getByTestId('scene-view')).not.toContainText('18 км/ч')
  await button(page,'Решение').click()
  await button(page,'Добавить шаг').click()
  await page.getByRole('textbox',{name:'Шаг 1'}).fill('Делим изменение координаты на время.')
  await button(page,'График').click()
  const graph = page.getByRole('region',{name:'График',exact:true})
  await expect(graph.locator('[data-graph-stage]')).toHaveCount(3)
  await expect(graph.getByRole('combobox', {name:'Измеряемая величина'}).getByRole('option', {name:'Скорость со знаком', exact:true})).toHaveCount(0)
  const vertex = graph.locator('[data-graph-vertex]').nth(1)
  await vertex.click()
  await expect(graph.getByRole('slider')).toHaveAttribute('aria-valuenow','10')
  await expect(graph).toContainText('Велосипедист · этап 2')
  await button(page,'Задать ломаной').click()
  await expect(coordinate(page,2)).toHaveValue('5')
  await coordinate(page,2).fill('4')
  await editor(page).getByRole('textbox',{name:'Время вершины 2, мин'}).fill('20')
  await expect(editor(page).getByRole('alert')).toBeVisible()
  await expect(button(page,'Применить график')).toBeDisabled()
  await editor(page).getByRole('textbox',{name:'Время вершины 2, мин'}).fill('10')
  await capture(page,'graph-source-board')
  await button(page,'Применить график').click()
  await expect(editor(page)).toBeHidden()
  await expect.poll(async () => (await readDraft(page)).scene.actors[0].stages.map((s:{rate:string}) => s.rate)).toEqual(['12','6','-36','0'])
  await expect(graph.getByRole('slider')).toHaveAttribute('aria-valuenow','10')
  await button(page,'Таблица').click()
  const measured = page.getByRole('table',{name:'Данные из условия'})
  await expect(measured.locator('tr[data-time="10"] td')).toContainText('4')
  await button(page,'Условие').click()
  await expect(statement).toContainText('(0 мин, 2 км), (10 мин, 4 км), (20 мин, 5 км) и (30 мин, −1 км)')
  await button(page,'Разобрать задачу').click()
  await expect(page.getByTestId('solver-answer')).toContainText('12 км/ч')
  await page.getByRole('button',{name:/Показать на сцене.*Движение на выбранном участке/}).first().click()
  await expect(page.locator('[data-proof-time="5"]')).toBeVisible()
  await capture(page,'graph-slope-solution')
  await button(page,'Своё решение').click()
  await expect(page.getByRole('textbox',{name:'Шаг 1'})).toHaveValue('Делим изменение координаты на время.')
  await button(page,'Отменить изменение сцены').click()
  await expect.poll(async () => (await readDraft(page)).scene.actors[0].stages.map((s:{rate:string}) => s.rate)).toEqual(['18','0','-36','0'])
  await button(page,'График').click()
  await button(page,'Задать ломаной').click()
  await coordinate(page,2).fill('7/2')
  await button(page,'Отмена').click()
  await expect(editor(page)).toBeHidden()
  await button(page,'Задать ломаной').click()
  await expect(coordinate(page,2)).toHaveValue('5')
  await editor(page).getByRole('button',{name:/^Вершина 2,/}).press('ArrowUp')
  await expect(coordinate(page,2)).not.toHaveValue('5')
  const handle = editor(page).getByRole('button',{name:/^Вершина 2,/})
  await handle.press('Enter')
  await expect(editor(page).getByRole('textbox',{name:'Время вершины 2, мин'})).toBeFocused()
  const box = (await handle.boundingBox())!
  const before = await coordinate(page,2).inputValue()
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2+30,{steps:4})
  await page.mouse.up()
  await expect(coordinate(page,2)).not.toHaveValue(before)
  await coordinate(page,2).fill('7/2')
  await button(page,'Применить график').click()
  await expect.poll(async () => (await readDraft(page)).scene.actors[0].stages[0].rate).toEqual('9')
  await page.reload()
  await button(page,'График').click()
  await button(page,'Задать ломаной').click()
  await expect(coordinate(page,2)).toHaveValue('7/2')
})

test('a linked stage opens its original event rule and a derived rate follows its period', async ({page}) => {
  await openLesson(page,'cyclist-pursuit')
  await button(page,'График').click()
  const second = page.locator('button.mv-reading[data-series="second"]')
  await second.click()
  await button(page,'Задать ломаной').click()
  await editor(page).getByRole('button',{name:'Начало этапа 1'}).click()
  const settings = page.getByRole('dialog',{name:'Настроить сцену'})
  const source = settings.getByRole('combobox',{name:'Когда начинается этап',exact:true})
  await expect(source).toHaveValue('reaches')
  await expect(source).toBeFocused()
  await settings.getByRole('button',{name:'Отмена'}).click()
  await openLesson(page,'road-graph-cyclist')
  await button(page,'Настроить сцену').click()
  await settings.getByText('Место действия, единицы и время показа',{exact:true}).click()
  await settings.getByRole('combobox',{name:'Единица времени для скорости на сцене',exact:true}).selectOption('minute')
  await settings.getByRole('button',{name:'Применить',exact:true}).click()
  await expect(settings).toBeHidden()
  await expect.poll(async () => (await readDraft(page)).scene.actors[0].stages[0].rate).toBe('3/10')
  await button(page,'Решение').click()
  await button(page,'Показать ответ').click()
  await expect(page.getByTestId('solver-answer')).toContainText('0,3 км/мин')
})

test('changing a graph segment starts with the question that still uses it', async ({page}) => {
  await openLesson(page,'road-graph-cyclist')
  await button(page,'Настроить сцену').click()
  const settings = page.getByRole('dialog',{name:'Настроить сцену'})
  await settings.getByRole('button',{name:'Участники',exact:true}).click()
  const first = settings.getByRole('group',{name:/^Этап 1 · /u})
  const convert = first.getByRole('button',{name:'Задать скорость',exact:true})
  await convert.click()
  const question = first.getByRole('button',{name:'К вопросу',exact:true})
  await expect(question).toBeFocused()
  await expect(first.getByRole('button',{name:'Изменить вершины',exact:true})).toBeVisible()
  await question.click()
  const segment = settings.getByRole('combobox',{name:'Участок ломаной'})
  await expect(segment).toBeFocused()
  await segment.selectOption({label:'Велосипедист · этап 2'})
  await settings.getByRole('button',{name:'Участники',exact:true}).click()
  await convert.click()
  await expect(first.getByRole('button',{name:'Изменить вершины',exact:true})).toBeHidden()
  await settings.getByRole('button',{name:'Применить',exact:true}).click()
  await expect(settings).toBeHidden()
  const lesson: Lesson = await readDraft(page)
  const stages = lesson.scene.actors[0].stages
  expect(stages[0].graph).toBeUndefined()
  expect(lesson.question).toMatchObject({kind:'graphSpeed',stageId:stages[1].id})
})

test('Escape closes just the vertex editor and keeps the scene draft', async ({page}) => {
  await openLesson(page,'road-graph-cyclist')
  await button(page,'Настроить сцену').click()
  const settings = page.getByRole('dialog',{name:'Настроить сцену'})
  const title = settings.getByRole('textbox',{name:'Название урока'})
  await title.fill('Черновик с графиком')
  await settings.getByRole('button',{name:'Участники',exact:true}).click()
  const edit = settings.getByRole('button',{name:'Изменить вершины',exact:true}).first()
  await edit.click()
  await coordinate(page,2).fill('7')
  await page.keyboard.press('Escape')
  await expect(editor(page)).toBeHidden()
  await expect(settings).toBeVisible()
  await expect(edit).toBeFocused()
  await edit.click()
  await expect(coordinate(page,2)).toHaveValue('5')
  await page.keyboard.press('Escape')
  await settings.getByRole('button',{name:'План урока',exact:true}).click()
  await expect(title).toHaveValue('Черновик с графиком')
  await settings.getByRole('button',{name:'Применить',exact:true}).click()
  await expect(settings).toBeHidden()
  expect((await readDraft(page)).title).toBe('Черновик с графиком')
})

async function openOwnLesson(page:Page, lesson:Lesson) {
  await page.goto('/motion/')
  const version = requiredLessonDocumentVersion({lesson,notes:[]})
  await page.evaluate(({key,lesson,version}) => localStorage.setItem(key,JSON.stringify({version,lesson,notes:[]})),
    {key:DRAFT_STORAGE_KEY,lesson,version})
  await page.reload()
  await expect(page.getByRole('heading',{name:lesson.title,exact:true})).toBeVisible()
}

test('new distance vertices need an explicit direction before a signed trajectory can be applied', async ({page}) => {
  await openOwnLesson(page,{id:'new-distance-law',title:'Путь к станции',parameters:[],scene:{
    environment:'road',unit:'km',period:'hour',duration:'30',extent:'8',landmarks:[],actors:[{
      id:'walker',name:'Пешеход',color:'#116b64',glyph:'runner',initial:'0',stages:[{id:'out',start:{kind:'time',minutes:'0'},rate:'0'}]}]},
    question:{kind:'distance',actorId:'walker',minutes:'30'}})
  await button(page,'Таблица').click()
  await page.getByRole('combobox',{name:'Измеряемая величина'}).selectOption('distance')
  await button(page,'Задать ломаной').click()
  await editor(page).getByRole('textbox',{name:'Пройденный путь в вершине 2, км'}).fill('-1')
  await expect(button(page,'Применить график')).toBeDisabled()
  await editor(page).getByRole('textbox',{name:'Пройденный путь в вершине 2, км'}).fill('2')
  await expect(editor(page).getByRole('alert')).toContainText('направление')
  await editor(page).getByRole('combobox',{name:'Направление после вершины 1'}).selectOption('-1')
  await editor(page).getByRole('button',{name:'Добавить вершину между 1 и 2'}).click()
  await expect(editor(page).getByRole('textbox',{name:'Время вершины 2, мин'})).toBeFocused()
  await button(page,'Применить график').click()
  await expect(editor(page)).toBeHidden()
  const result = await readDraft(page)
  expect(result.scene.actors[0].stages[0].rate).toBe('-4')
  expect(result.scene.actors[0].stages[1].graph.direction).toBe(-1)
  expect(result.scene.actors[0].stages[2].start.minutes).toBe('30')
  await button(page,'График').click()
  await expect(page.locator('[data-graph-stage]')).toHaveCount(2)
})

test('a teacher supplies an unknown incoming ordinate without copying the private trial',async({page}) => {
  await openOwnLesson(page,{id:'graph-new-fact',title:'Прибытие к началу участка',parameters:[
    {id:'pace',label:'Начальная скорость',given:false,value:'50',unit:'km/h'}],scene:{
    environment:'road',unit:'km',period:'hour',duration:'45',extent:'15',landmarks:[],actors:[
      {id:'walker',name:'Пешеход',glyph:'runner',color:'#116b64',initial:'0',stages:[
        {id:'initial',start:{kind:'time',minutes:'0'},rate:{param:'pace'}},
        {id:'change',start:{kind:'time',minutes:'30'},rate:'12'}]}]},
      question:{kind:'parameter',paramId:'pace'}})
  await button(page,'График').click()
  await button(page,'Задать ломаной').click()
  await expect(coordinate(page,1)).toHaveValue('')
  await expect(coordinate(page,2)).toHaveValue('')
  await expect(editor(page)).not.toContainText(/50\s*км/)
  await expect(editor(page).getByRole('textbox',{name:'Время вершины 1, мин'})).toHaveValue('30')
  await coordinate(page,1).fill('6')
  await coordinate(page,2).fill('9')
  await button(page,'Применить график').click()
  await expect(editor(page)).toBeHidden()
  const updated = await readDraft(page)
  expect(updated.scene.actors[0].stages[0].rate).toEqual({param:'pace'})
  expect(updated.parameters[0]).toMatchObject({given:false,value:'50'})
  await button(page,'Решение').click()
  await button(page,'Показать ответ').click()
  await expect(page.getByTestId('solver-answer')).toContainText('12 км/ч')
})

test('selecting a finite run keeps the adjoining ordinary commands',async({page}) => {
  const lesson:Lesson = {id:'graph-bounded-edit',title:'Между двумя остановками',parameters:[],scene:{environment:'road',unit:'km',period:'hour',duration:'30',extent:'10',landmarks:[],actors:[
    {id:'car',name:'Машина',glyph:'car',color:'#116b64',initial:'0',stages:['0','10','20'].map((minutes,i) => ({
      id:'stage-'+i,start:{kind:'time',minutes},rate:['6','12','-6'][i]}))}]},
    question:{kind:'distance',actorId:'car',minutes:'30'}}
  await openOwnLesson(page,lesson)
  await button(page,'График').click()
  await button(page,'Задать ломаной').click()
  await editor(page).getByText(/Границы участка/).click()
  await editor(page).getByRole('combobox',{name:'Начало участка'}).selectOption('1')
  await editor(page).getByRole('combobox',{name:'Конец участка'}).selectOption('1')
  await expect(coordinate(page,1)).toHaveValue('1')
  await coordinate(page,2).fill('4')
  await button(page,'Применить график').click()
  const result = await readDraft(page)
  expect(result.scene.actors[0].stages[0]).toEqual(lesson.scene.actors[0].stages[0])
  expect(result.scene.actors[0].stages[1].graph).toMatchObject({from:'1',to:'4',endMinutes:'20'})
  expect(result.scene.actors[0].stages[2]).toEqual(lesson.scene.actors[0].stages[2])
})

test.describe('touch graph authoring',() => {
  test.use({hasTouch:true, viewport:{width:390,height:844}})
  for (const [variant,theme,size] of [['light','light','normal'],['dark','dark','normal'],['dark-large','dark','large']]) {
    test('last vertex and actions remain reachable on a '+variant+' phone',async({page}) => {
      await page.addInitScript(({theme,size}) => localStorage.setItem('mathplatform.motion.display', JSON.stringify({version:1,theme,size})),{theme,size})
      await openLesson(page,'road-graph-cyclist')
      await button(page,'График').tap()
      await button(page,'Задать ломаной').tap()
      const form = editor(page)
      const insert = form.getByRole('button',{name:/Добавить вершину между/})
      await form.locator('.gm-scroll').evaluate(el => el.scrollTop = el.scrollHeight)
      for (const action of [coordinate(page,4),insert,button(page,'Отмена'),button(page,'Применить график')]) {
        expect(await action.evaluate(el => {
          const box = el.getBoundingClientRect()
          return box.top >= 0 && box.bottom <= window.innerHeight &&
            el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
        })).toBe(true)
      }
      expect(await form.evaluate(el => {
        const scroll = el.querySelector('.gm-scroll')!, actions = el.querySelector('.gm-actions')!
        return scroll.getBoundingClientRect().bottom <= actions.getBoundingClientRect().top + 1
      })).toBe(true)
      await capture(page,'graph-source-phone-end-'+variant)
      await insert.focus()
      await insert.press('Tab')
      await expect(button(page,'Отмена')).toBeFocused()
      await insert.tap()
      await expect(form.locator('tbody tr')).toHaveCount(5)
      await button(page,'Отмена').tap()
      await expect(form).toBeHidden()
    })
  }
  test('a phone shows accessible exact cells and touch handles without sideways page scroll',async({page}) => {
    await openLesson(page,'road-graph-cyclist')
    await button(page,'График').tap()
    await button(page,'Задать ломаной').tap()
    const handle = editor(page).getByRole('button',{name:/^Вершина 2,/})
    await handle.tap()
    await expect(handle).toHaveAttribute('aria-pressed','true')
    expect((await handle.boundingBox())!.width).toBeGreaterThanOrEqual(48)
    const point = (await handle.boundingBox())!
    const touch = await page.context().newCDPSession(page)
    const x = Math.round(point.x+point.width/2), y = Math.round(point.y+point.height/2)
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
    await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+35}]})
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect(coordinate(page,2)).not.toHaveValue('5')
    await coordinate(page,2).fill('9/2')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await capture(page,'graph-source-phone')
    await button(page,'Применить график').tap()
    await expect(editor(page)).toBeHidden()
    await expect.poll(async () => (await readDraft(page)).scene.actors[0].stages[0].rate).toBe('15')
  })
})

test('a teacher can project the given graph with its question and return to the statement', async ({page}) => {
  await openLesson(page,'road-graph-cyclist')
  const statement = page.getByTestId('statement')
  const question = await statement.locator('.wb-question p').innerText()
  const stage = page.getByRole('region',{name:'Сцена и шкала времени'})
  await stage.getByRole('button',{name:'Схема',exact:true}).click()
  await stage.getByRole('button',{name:'График условия',exact:true}).click()
  await expect(page.getByRole('img',{name:/Велосипедист.*Координата/})).toHaveCount(1)
  await expect(page.getByText(question,{exact:true})).toHaveCount(1)
  await expect(statement).toContainText('Соседние точки соединены отрезками.')
  await expect(stage.getByRole('button',{name:'К сцене',exact:true})).toBeFocused()
  await stage.getByRole('button',{name:'К сцене',exact:true}).click()
  await expect(stage.getByRole('button',{name:'График условия',exact:true})).toBeFocused()
  await expect(stage.getByRole('button',{name:'Схема',exact:true})).toHaveAttribute('aria-pressed','true')
  await expect(statement.getByRole('img')).toBeVisible()
  const expand = statement.getByRole('button',{name:'Развернуть график'})
  await expand.click()
  await expect(stage.getByText(question,{exact:true})).toBeInViewport()
  await expect(stage.getByRole('img',{name:/Велосипедист.*Координата/})).toBeInViewport({ratio:1})
  await expect(stage.getByRole('slider',{name:/Время на графике/})).toBeInViewport({ratio:1})
  await page.keyboard.press('Escape')
  await expect(expand).toBeFocused()
  await button(page,'Разобрать задачу').click()
  await expect(stage.getByRole('button',{name:'График условия',exact:true})).toHaveAttribute('aria-pressed','true')
  await stage.getByRole('button',{name:'Развернуть график условия'}).click()
  await expect(page.getByRole('region',{name:'Автоматический разбор'})).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('article',{name:'Шаг 1'})).toBeVisible()
})

test.describe('projected time coordinates', () => {
  test.use({hasTouch:true})
  for (const [width,height] of [[1440,1000],[1024,768],[390,844]]) {
    test('the drawn 0, 20 and 30 minute marks seek the shared frame at width '+width, async ({page}) => {
      await page.setViewportSize({width,height})
      await openLesson(page,'road-graph-cyclist')
      const stage = page.getByRole('region',{name:'Сцена и шкала времени'})
      await stage.getByRole('button',{name:'График условия',exact:true}).tap()
      if (width === 1024) await stage.getByRole('button',{name:'Развернуть график условия'}).tap()
      const slider = stage.getByRole('slider',{name:/Время на графике/})
      const ruler = stage.getByRole('slider',{name:'Шкала времени',exact:true})
      await expect(ruler).toBeHidden()
      const vertices = stage.locator('.gm-given svg circle')
      const readout = stage.locator('.mt-open-time output')
      async function touchPoint(index:number) {
        await slider.scrollIntoViewIfNeeded()
        const vertex = (await vertices.nth(index).boundingBox())!
        const plot = (await slider.boundingBox())!
        return {x:Math.round(vertex.x+vertex.width/2),y:Math.round(plot.y+plot.height/2)}
      }
      // Keep the pointer halfway up the plot, away from the actual vertices.
      for (const [index,time] of [[0,0],[2,20],[3,30]]) {
        const {x,y} = await touchPoint(index)
        await page.touchscreen.tap(x,y)
        await expect(slider).toHaveAttribute('aria-valuenow',String(time))
        await expect(readout).toHaveText(time+' мин')
        const cursor = (await slider.locator('.gm-frame').boundingBox())!
        expect(Math.abs(cursor.x+cursor.width/2-x)).toBeLessThan(1.5)
        if (time === 20) await capture(page,'projected-20-'+width)
      }
      const from = await touchPoint(3), to = await touchPoint(1)
      const touch = await page.context().newCDPSession(page)
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]})
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[to]})
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await expect(slider).toHaveAttribute('aria-valuenow','10')

      await stage.getByRole('button',{name:'Настройки времени'}).click()
      await expect(ruler).toBeVisible()
      await stage.getByRole('combobox',{name:'Масштаб шкалы урока'}).selectOption('4')
      await stage.getByRole('textbox',{name:'Шаг, мин',exact:true}).fill('2,5')
      await stage.getByRole('button',{name:'Задать шаг'}).click()
      await stage.getByRole('button',{name:'Настройки времени'}).click()
      const {x,y} = await touchPoint(2)
      await page.touchscreen.tap(x,y)
      await expect(slider).toHaveAttribute('aria-valuenow','20')
      await slider.press('ArrowRight')
      await expect(readout).toHaveText('22,5 мин')
      await slider.press('End')
      await expect(readout).toHaveText('30 мин')
      await slider.press('Home')
      await expect(readout).toHaveText('0 мин')
    })
  }
})

test('each projected graph identifies its gaps and bounds while the lesson can run beyond both',async({page}) => {
  const lesson = structuredClone(catalog.find(entry => entry.id === 'road-graph-cyclist')!)
  lesson.id = 'two-graph-ranges'
  lesson.title = 'Два интервала движения'
  lesson.scene.duration = '60'
  lesson.scene.actors.push({id:'peer',name:'Пешеход',color:'#116b64',glyph:'runner',initial:'0',stages:[
    {id:'peer-a',start:{kind:'time',minutes:'0'},rate:'12',graph:{quantity:'position',from:'0',to:'1',endMinutes:'5'}},
    {id:'peer-rest',start:{kind:'time',minutes:'5'},rate:'0'},
    {id:'peer-b',start:{kind:'time',minutes:'10'},rate:'12',graph:{quantity:'position',from:'1',to:'2',endMinutes:'15'}},
    {id:'peer-end',start:{kind:'time',minutes:'15'},rate:'0'}
  ]})
  await openOwnLesson(page,lesson)
  const stage = page.getByRole('region',{name:'Сцена и шкала времени'})
  await stage.getByRole('button',{name:'График условия',exact:true}).click()
  const cyclist = stage.getByRole('slider',{name:/Время на графике · Велосипедист/})
  const walker = stage.getByRole('slider',{name:/Время на графике · Пешеход/})
  await stage.getByRole('button',{name:'Ввести точное время'}).click()
  const input = stage.getByRole('textbox',{name:'Точное время, мин'})
  for (const [time,expected] of [['7','7 мин · на этот момент график не задан'],['20','Время вне графика · 20 мин'],['45','Время вне графика · 45 мин']]) {
    await input.fill(time)
    await stage.getByRole('button',{name:'Перейти',exact:true}).click()
    await expect(walker).toHaveAttribute('aria-valuetext',expected)
    await expect(cyclist).toHaveAttribute('aria-valuetext',time === '45' ? 'Время вне графика · 45 мин' : time+' мин')
    await expect(walker.locator('.gm-frame')).toHaveCount(time === '7' ? 1 : 0)
  }
  await stage.getByRole('button',{name:'Настройки времени'}).click()
  await walker.press('End')
  await expect(cyclist).toHaveAttribute('aria-valuenow','15')
  await expect(walker).toHaveAttribute('aria-valuenow','15')
  await stage.getByRole('button',{name:'Шаг вперёд'}).click()
  await expect(walker).toHaveAttribute('aria-valuetext',/Время вне графика/)
  await capture(page,'projected-two-intervals')
  const readout = await stage.locator('.mt-open-time output').textContent()
  await stage.getByRole('button',{name:'К сцене',exact:true}).click()
  await expect(stage.getByRole('slider',{name:'Шкала времени',exact:true})).toHaveAttribute('aria-valuetext',readout!)
})
