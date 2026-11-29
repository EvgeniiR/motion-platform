import {expect, test, type Page} from '@playwright/test'
import {mkdir} from 'node:fs/promises'
import type {Lesson, Scalar} from '../src/domain/model'
import {DRAFT_STORAGE_KEY} from '../src/library/storage'

function workshop(): Lesson {
  const x = {param:'x'}
  const remaining: Scalar = {op:'sub', left:{param:'total'}, right:x}
  const duration = (rate:Scalar): Scalar => ({op:'div', left:{param:'batch'}, right:rate})
  const worker = (id:string, name:string, rate:Scalar, color:string) => ({
    id, name, glyph:'worker' as const, initial:'0', color, stages:[{
      id:id + '-start', rate, start:{kind:'time' as const, minutes:'0'},
    }],
  })
  return {id:'two-batches', title:'Мастерские и две партии',
    parameters:[
      {id:'x', label:'x', given:false, value:'5', unit:'item/h', domain:{min:'0', minExclusive:true, max:'10', maxExclusive:true}},
      {id:'total', label:'Суммарная производительность', given:true, value:'10', unit:'item/h'},
      {id:'batch', label:'Размер одной партии', given:true, value:'12', unit:'item'},
      {id:'sum', label:'Сумма двух времён', given:true, value:'5', unit:'h'},
    ],
    scene:{environment:'work', unit:'item', period:'hour', extent:'100', duration:'180', initialStock:'0', landmarks:[],
      actors:[worker('one','Лена',x,'#316c8f'),worker('two','Дина',remaining,'#b33f28')]},
    relations:[{id:'times', unit:'h', left:{op:'add', left:duration(x), right:duration(remaining)}, right:{param:'sum'}}],
    question:{kind:'parameter', paramId:'x'},
  }
}

async function open(page:Page, lesson = workshop()) {
  await page.addInitScript(({key, value}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,value)
  },{key:DRAFT_STORAGE_KEY, value:JSON.stringify({version:2, lesson, notes:[]})})
  await page.goto('/motion/')
  await expect(page.getByRole('heading',{name:lesson.title})).toBeVisible()
}

const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true})
const caseArticle = (page:Page, number:number) => page.getByRole('article').filter({
  has:page.getByRole('heading',{name:'Допустимый вариант ' + number}),
})
const picker = (page:Page) => page.getByRole('combobox',{name:'Вариант на сцене'})
const draft = (page:Page) => page.evaluate(key => localStorage.getItem(key),DRAFT_STORAGE_KEY)

async function capture(page:Page, file:string) {
  const directory = process.env.MOTION_QA_DIR
  if (!directory) return
  await mkdir(directory,{recursive:true})
  await page.screenshot({path:directory + '/' + file + '.png'})
}

test('both exact roots replay with swapped physical rates and times and keep the private document', async ({page}) => {
  await open(page)
  const original = await draft(page)
  await button(page,'Разобрать задачу').click()
  const first = caseArticle(page,1)
  const second = caseArticle(page,2)
  await expect(first).toContainText('Лена2 ч')
  await expect(first).toContainText('Дина3 ч')
  await expect(second).toContainText('Лена3 ч')
  await expect(second).toContainText('Дина2 ч')
  await capture(page,'proof')
  await first.getByRole('button',{name:'Проверить на сцене'}).click()
  const scene = page.locator('[data-scene-basis="case"]')
  const lena = scene.locator('[data-actor-id="one"]').first()
  const dina = scene.locator('[data-actor-id="two"]').first()
  await expect(lena).toHaveAttribute('data-rate','6')
  await expect(dina).toHaveAttribute('data-rate','4')
  const ruler = page.getByRole('region',{name:'Управление временем'})
  await ruler.getByRole('button',{name:'Настройки времени'}).click()
  await ruler.getByRole('textbox',{name:'Точное время, мин'}).fill('60')
  await ruler.getByRole('button',{name:'Перейти',exact:true}).click()
  await expect(lena).toHaveAttribute('data-position','6')
  await expect(dina).toHaveAttribute('data-position','4')
  await capture(page,'root-6')
  await picker(page).selectOption({label:'x = 4 шт./ч'})
  await expect(lena).toHaveAttribute('data-position','4')
  await expect(dina).toHaveAttribute('data-position','6')
  await capture(page,'root-4')
  await scene.getByRole('button',{name:'Лена · 3 ч'}).click()
  await expect(lena).toHaveAttribute('data-position','12')
  await scene.getByRole('button',{name:'Дина · 2 ч'}).click()
  await expect(dina).toHaveAttribute('data-position','12')
  expect(await draft(page)).toBe(original)
  await button(page,'К условию').click()
  await expect(page.locator('[data-scene-basis="underdetermined"]')).toBeVisible()
  await button(page,'Показать пробную сцену').click()
  await expect(page.locator('[data-scene-basis="trial"] [data-actor-id="one"]').first()).toHaveAttribute('data-rate','5')
  expect(await draft(page)).toBe(original)
})

test('a genuine root can establish solo times while leaving the scale of the scene open', async ({page}) => {
  const lesson = workshop()
  lesson.parameters.push({id:'capacity', label:'Предел шкалы', unit:'item', given:false, value:'100', domain:{min:'40',max:'120'}})
  lesson.scene.extent = {param:'capacity'}
  await open(page, lesson)
  await button(page,'Разобрать задачу').click()
  await expect(caseArticle(page,2)).toContainText('Лена3 ч')
  await expect(caseArticle(page,1)).toContainText('Этой подстановки недостаточно')
  await expect(button(page,'Проверить на сцене')).toHaveCount(0)
  await capture(page,'partial')
})

test('sample witnesses never become selectable cases', async ({page}) => {
  const lesson = workshop()
  lesson.relations = []
  await open(page,lesson)
  await button(page,'Разобрать задачу').click()
  await expect(page.getByRole('heading',{name:'Пример подстановки 1'})).toBeVisible()
  await expect(button(page,'Проверить на сцене')).toHaveCount(0)
  await expect(picker(page)).toHaveCount(0)
})

test('guided reading keeps the answer folded and shows only the chosen step on a small screen', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await open(page)
  await button(page,'Разобрать задачу').click()
  await button(page,'По шагам').click()
  await expect(page.getByTestId('solver-answer')).toHaveCount(0)
  await page.getByRole('combobox',{name:'Перейти к шагу'}).selectOption('2')
  await button(page,'Проверить на сцене').click()
  await expect(picker(page)).toHaveValue('2')
  await expect(picker(page).getByRole('option')).toHaveCount(1)
  await button(page,'Лена · 2 ч').click()
  await capture(page,'guided-phone')
  await button(page,'К разбору').click()
  await button(page,'Следующий шаг').click()
  await expect(picker(page)).toHaveCount(0)
  await expect(page.getByTestId('solver-answer')).toHaveCount(0)
  await button(page,'Показать ответ').click()
  await expect(page.getByTestId('solver-answer')).toContainText('4 шт./ч')
})

test('editing a given discards the chosen case and resolves the corrected problem', async ({page}) => {
  await open(page)
  await button(page,'Разобрать задачу').click()
  await caseArticle(page,1).getByRole('button',{name:'Проверить на сцене'}).click()
  await expect(picker(page)).toBeVisible()
  await page.getByRole('button',{name:/Сумма двух времён/}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox',{name:'Значение',exact:true}).fill('4,8')
  await dialog.getByRole('button',{name:'Применить'}).click()
  await expect(picker(page)).toHaveCount(0)
  await expect(page.getByRole('region',{name:'Автоматический разбор'})).toHaveCount(0)
  await button(page,'Разобрать задачу').click()
  await expect(page.getByTestId('solver-answer')).toHaveText('5 шт./ч')
  await expect(button(page,'Проверить на сцене')).toHaveCount(0)
})
