import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import type { Lesson } from '../src/domain/model'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

function workshops(): Lesson {
  return {
    id:'split-aggregate', title:'За сколько вместе изготовят заказ',
    parameters:[
      {id:'x', label:'x', value:'7', unit:'item/h', given:false, domain:{min:'0', minExclusive:true, max:'10', maxExclusive:true}},
      {id:'total', label:'Суммарная производительность', value:'10', unit:'item/h', given:true},
    ],
    scene:{environment:'work', unit:'item', period:'hour', extent:'100', duration:'180', initialStock:'0', landmarks:[],
      actors:[
        {id:'one', name:'Лена', glyph:'worker', color:'#316c8f', initial:'0',
          stages:[{id:'one-start', rate:{param:'x'}, start:{kind:'time', minutes:'0'}}]},
        {id:'two', name:'Дина', glyph:'worker', color:'#b33f28', initial:'0',
          stages:[{id:'two-start', rate:{op:'sub', left:{param:'total'}, right:{param:'x'}}, start:{kind:'time', minutes:'0'}}]},
      ]},
    question:{kind:'stockTarget',target:'25'},
  }
}
const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
async function start(page:Page, stop = false) {
  const lesson = workshops()
  if (stop) lesson.scene.actors[1].stages.push({id:'stop',rate:'0',start:{kind:'time',minutes:'60'}})
  await page.addInitScript(({key,lesson}) => localStorage.setItem(key, JSON.stringify({version:2, lesson, notes:[]})), {key:DRAFT_STORAGE_KEY,lesson})
  await page.goto('/motion/')
  await expect(page.getByRole('heading',{name:lesson.title, exact:true})).toBeVisible()
}
async function seek(page:Page, minute:string) {
  await button(page,'Ввести точное время').click()
  await page.getByLabel('Точное время, мин').fill(minute)
  await button(page,'Перейти').click()
  await button(page,'Настройки времени').click()
}
async function shot(page:Page, filename:string) {
  if (process.env.MOTION_QA_DIR) await page.screenshot({path:join(process.env.MOTION_QA_DIR, filename + '.png'), animations:'disabled'})
}
test.use({viewport:{width:1440,height:900}})
test('explore the proved joint output without revealing the answer or the example rates', async ({page}) => {
  await start(page)
  await button(page,'График').click()
  const reveal = page.getByRole('checkbox',{name:'Показать вычисленные значения'})
  await expect(reveal).not.toBeChecked()
  await expect(page.locator('.mv-reading')).toHaveCount(0)
  await reveal.check()
  await expect(page.locator('.mv-reading')).toHaveCount(1)
  await expect(page.getByRole('combobox',{name:'Измеряемая величина'}).locator('option')).toHaveCount(1)
  await seek(page,'30')
  await expect(page.locator('.mv-reading')).toContainText('5 шт.')
  await expect(page.getByLabel('Объём общей работы к выбранному моменту')).toHaveText('Выполнено вместе5 шт.')
  await expect(page.locator('[data-scene-basis="trial"]')).toHaveCount(0)
  await expect(page.getByTestId('solver-answer')).toHaveCount(0)
  await page.getByRole('region',{name:'График',exact:true}).scrollIntoViewIfNeeded()
  await shot(page,'split-aggregate-30-graph')
  await button(page,'Таблица').click()
  await seek(page,'60')
  await expect(page.locator('tr[data-time="60"] td')).toContainText('10')
  await expect(page.locator('tr[data-time="180"] td')).toContainText('30')
  await page.getByRole('region',{name:'Таблица',exact:true}).scrollIntoViewIfNeeded()
  await shot(page,'split-aggregate-60-table')
  await reveal.uncheck()
  await expect(page.getByRole('table',{name:'Данные из условия'})).toBeVisible()
  await expect(page.locator('.mv-reading')).toHaveCount(0)
  await button(page,'Показать пробную сцену').click()
  await expect(page.locator('[data-scene-basis="trial"]')).toBeVisible()
  await expect(page.getByRole('combobox',{name:'Измеряемая величина'}).locator('option')).toHaveCount(2)
  await button(page,'Скрыть пробную сцену').click()
  await expect(reveal).not.toBeChecked()
})

test('the class can scrub beyond a proved work interval without extrapolating it', async ({page}) => {
  await start(page,true)
  await expect(page.locator('.wb-disclosure strong')).toHaveText('Общий результат определён до 60 мин включительно')
  await button(page,'График').click()
  await page.getByRole('checkbox',{name:'Показать вычисленные значения'}).check()
  const graph = page.getByRole('slider',{name:'График количества'})
  await expect(graph).toHaveAttribute('aria-valuemax','180')
  await graph.press('End')
  await expect(page.getByText('Для этого момента нет расчёта общей работы.')).toBeVisible()
  await expect(graph.locator('circle[pointer-events="none"]')).toHaveCount(0)
  await expect(page.locator('.mv-record')).toHaveCount(0)
  await button(page,'Таблица').click()
  await expect(page.locator('tr[data-time="60"] td')).toContainText('10')
  await expect(page.locator('tr[data-time="180"] td')).toHaveText('Недостаточно данных')
  await button(page,'Перейти к моменту 60 мин').click()
  await expect(page.locator('.mv-reading')).toContainText('10 шт.')
  await page.getByRole('region',{name:'Таблица',exact:true}).scrollIntoViewIfNeeded()
  await shot(page,'split-aggregate-stop-table')
  await button(page,'Записать наблюдение').click()
  await button(page,'Решение').click()
  await button(page,'Сверить с таблицей · 60 мин').click()
  const review = page.getByRole('region',{name:'Сверка наблюдения'})
  await expect(review).toContainText('Записанное значение10 шт.')
  await expect(review).toContainText('Значение на сцене10 шт.')
  await expect(review).toContainText('Значение совпадает.')
})
