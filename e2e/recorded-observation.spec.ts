import { expect, test, type Page } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY, requiredLessonDocumentVersion, type LessonDocument } from '../src/library/storage'
import type { NotebookObservation } from '../src/notebook/model'

const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true})
const graph = (page:Page) => page.getByRole('region',{name:'График',exact:true})
const review = (page:Page) => page.getByRole('region',{name:'Сверка наблюдения'})
const saved = (page:Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as LessonDocument,DRAFT_STORAGE_KEY)

function trip():LessonDocument {
  const lesson = structuredClone(catalog.find(lesson => lesson.id === 'road-graph-cyclist')!)
  const rider = lesson.scene.actors[0]
  rider.name = 'Ира'
  lesson.title = 'Велоэкскурсия с привалом'
  lesson.scene.duration = '60'
  lesson.scene.extent = '8'
  lesson.question = {kind:'distance',actorId:rider.id,minutes:'60'}
  const vertices = [[0,0],[20,6],[30,6],[60,0]]
  rider.initial = '0'
  rider.stages = vertices.map(([time,value],i) => {
    const next = vertices[i+1]
    return {id:'leg-'+i,start:{kind:'time',minutes:String(time)},rate:next ? String((next[1]-value)*60/(next[0]-time)) : '0',
      ...(next && {graph:{quantity:'position',from:String(value),to:String(next[1]),endMinutes:String(next[0])}})}
  })
  return {version:5,lesson,notes:[{id:'old',text:'Проверим путь Иры.',at:'0'}]}
}
async function open(page:Page, doc:LessonDocument) {
  doc.version = requiredLessonDocumentVersion(doc)
  await page.goto('/motion/')
  await page.evaluate(({key,doc}) => localStorage.setItem(key,JSON.stringify(doc)),{key:DRAFT_STORAGE_KEY,doc})
  await page.reload()
}
test('a pupil returns from Ira’s recorded path to the edited graph and back to the same step', async ({page}) => {
  await page.setViewportSize({width:1440,height:900})
  await open(page,trip())
  await button(page,'График').click()
  await page.getByRole('checkbox',{name:'Показать вычисленные значения'}).check()
  await graph(page).getByRole('combobox',{name:'Измеряемая величина'}).selectOption('distance')
  const ruler = page.getByRole('slider',{name:'Шкала времени'})
  await ruler.press('End')
  await button(page,'Записать наблюдение').click()
  await expect.poll(async () => (await saved(page)).notes[1]?.observation?.value).toBe('12')
  await ruler.press('Home')
  await graph(page).getByRole('combobox',{name:'Измеряемая величина'}).selectOption('position')
  await button(page,'Задать ломаной').click()
  const editor = page.getByRole('dialog',{name:'Задать ломаной'})
  await editor.getByRole('textbox',{name:'Координата вершины 2, км'}).fill('8')
  await editor.getByRole('textbox',{name:'Координата вершины 3, км'}).fill('8')
  await button(page,'Применить график').click()
  await expect(editor).toBeHidden()
  await button(page,'Решение').click()
  await button(page,'Показать классу').click()
  await button(page,'Сверить с графиком · 60 мин').click()
  await expect(review(page)).toContainText('Ира · Путь · 60 мин')
  await expect(review(page)).toContainText('Записанное значение12 км')
  await expect(review(page)).toContainText('Значение на сцене16 км')
  await expect(review(page)).toContainText('Значение изменилось')
  await expect(graph(page).getByRole('combobox',{name:'Измеряемая величина'})).toHaveValue('distance')
  await expect(ruler).toHaveAttribute('aria-valuetext','60 мин')
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  if (process.env.MOTION_QA_DIR) await page.screenshot({path:process.env.MOTION_QA_DIR+'/ira-path-observation.png'})
  await button(page,'К шагу 2').click()
  await expect(button(page,'Сверить с графиком · 60 мин')).toBeFocused()
  const step = (await saved(page)).notes[1]
  expect(step.text).toContain('путь в 60 мин — 12 км')
  expect(step.observation).toMatchObject({view:'graph',actorName:'Ира',metric:'distance',value:'12',time:'60',unit:'km'})
  await page.reload()
  await button(page,'Решение').click()
  const notebook = page.getByRole('region',{name:'Своё решение'})
  await notebook.getByRole('button',{name:'По шагам',exact:true}).click()
  const stepPicker = notebook.getByRole('combobox',{name:'Перейти к шагу своего решения'})
  await stepPicker.selectOption('1')
  await button(page,'Сверить с графиком · 60 мин').click()
  await expect(review(page)).toContainText('16 км')
  await button(page,'К шагу 2').click()
  await expect(stepPicker).toHaveValue('1')
  await expect(button(page,'Сверить с графиком · 60 мин')).toBeFocused()
})

test('an unavailable table reading keeps the recorded participant and value without substituting another actor', async ({page}) => {
  const doc = trip()
  const snapshot:NotebookObservation = {view:'table',metric:'distance',actorId:'removed',actorName:'Саша',
    basis:'absolute',environment:'road',time:'1/3',value:'5/6',unit:'km'}
  doc.notes.push({id:'removed-note',text:'Измерение Саши.',observation:snapshot})
  await open(page,doc)
  await button(page,'Решение').click()
  await button(page,'Сверить с таблицей · 1/3 мин').click()
  await expect(review(page)).toContainText('Саша · Путь · 1/3 мин')
  await expect(review(page)).toContainText('5/6 км')
  await expect(review(page)).toContainText('Участника больше нет')
  await expect(page.getByRole('table',{name:'Таблица измерений'})).toHaveCount(0)
  await expect(page.getByTestId('solver-answer')).toBeHidden()
})

test('a partially known scene compares a stated coordinate and leaves an undetermined path open', async ({page}) => {
  const lesson = structuredClone(catalog.find(lesson => lesson.id === 'lake-crossing')!)
  lesson.observations = lesson.observations!.slice(0,1)
  const base:NotebookObservation = {view:'table',metric:'distance',actorId:'boat',actorName:'Лодка',
    basis:'absolute',environment:'lake',time:'15',value:'4',unit:'km'}
  await open(page,{version:5,lesson,notes:[
    {id:'path',text:'Раньше путь был 4 км.',observation:base},
    {id:'position',text:'Координата в первой точке.',observation:{...base,metric:'position',time:'10',value:'3'}},
  ]})
  await button(page,'Решение').click()
  await button(page,'Сверить с таблицей · 15 мин').click()
  await expect(review(page)).toContainText('По текущему условию значение не определено.')
  await expect(review(page)).toContainText('Записанное значение4 км')
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  await button(page,'К шагу 1').click()
  await button(page,'Сверить с таблицей · 10 мин').click()
  await expect(review(page)).toContainText('Дано в текущем условии3 км')
  await expect(review(page)).toContainText('Значение совпадает.')
  await expect(review(page).getByRole('region',{name:'Таблица',exact:true})).toBeVisible()
})

test('a table observation retains the second participant after the scene actors change order', async ({page}) => {
  const doc = trip()
  const original = doc.lesson.scene.actors[0]
  doc.lesson.scene.actors.push({...structuredClone(original),id:'second',name:'Лена',
    stages:original.stages.map(stage => ({...stage,id:'second-'+stage.id}))})
  await open(page, doc)
  await button(page,'Таблица').click()
  await page.getByRole('checkbox',{name:'Показать вычисленные значения'}).check()
  await page.locator('.mv-reading[data-series="second"]').click()
  await button(page,'Записать наблюдение').click()
  const updated = await saved(page)
  expect(updated.notes[1].observation).toMatchObject({view:'table',actorId:'second',metric:'position'})
  updated.lesson.scene.actors.reverse()
  await open(page, updated)
  await button(page,'Решение').click()
  await button(page,'Сверить с таблицей · 0 мин').click()
  await expect(review(page)).toContainText('Лена · Координата · 0 мин')
  await expect(review(page).locator('.mv-reading')).toHaveCount(1)
  await expect(review(page).locator('.mv-reading')).toHaveAttribute('data-series','second')
})

test('a day-based lesson records and edits measurements in days while preserving the exact scene time', async ({page}) => {
  const lesson = catalog.find(item => item.id === 'exercise-team-transfer')!
  await open(page,{version:2,lesson,notes:[]})
  await button(page,'Таблица').click()
  await page.getByRole('checkbox',{name:'Показать вычисленные значения'}).check()
  const time = page.getByRole('region',{name:'Управление временем'})
  await time.getByRole('button',{name:'Ввести точное время'}).click()
  await time.getByRole('textbox',{name:'Точное время, сут'}).fill('7')
  await time.getByRole('button',{name:'Перейти',exact:true}).click()
  await button(page,'Записать наблюдение').click()
  const note = (await saved(page)).notes[0]
  expect(note.text).toContain('в 7 сут')
  expect(note.observation?.time).toBe('10080')
  const givens = page.getByRole('region',{name:'Измерения в условии'})
  await givens.getByRole('button',{name:'Добавить значение из таблицы в условие'}).click()
  const at = givens.getByRole('textbox',{name:'Время, сут'})
  await expect(at).toHaveValue('7')
  await at.fill('17')
  await button(page,'Добавить в условие').click()
  await expect(givens.getByRole('alert')).toContainText('16 сут')
  await at.fill('7')
  await button(page,'Добавить в условие').click()
  await expect.poll(async () => (await saved(page)).lesson.observations?.at(-1)?.minutes).toBe('10080')
  await button(page,'Решение').click()
  await button(page,'Сверить с таблицей · 7 сут').click()
  await expect(review(page)).toContainText('7 сут')
})
