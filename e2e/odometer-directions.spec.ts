import {expect,test} from '@playwright/test'
import type {Lesson} from '../src/domain/model'
import {DRAFT_STORAGE_KEY} from '../src/library/storage'

test('the lesson reader distinguishes two eligible currents and a coordinate that selects one', async ({page}) => {
  const lesson: Lesson = {id:'two-currents',title:'Одометр и течение',parameters:[
    {id:'flow',label:'c',unit:'km/h',given:false,value:'4',domain:{min:'0',max:'10'}},
  ],scene:{environment:'river',unit:'km',period:'hour',duration:'60',extent:'12',current:{param:'flow'},landmarks:[],
    actors:[{id:'v',name:'Лодка',initial:'4',color:'#316c8f',glyph:'boat',stages:[
      {id:'rowing',start:{kind:'time',minutes:'0'},rate:'-5'},
    ]}]},question:{kind:'parameter',paramId:'flow'},
    observations:[{id:'odometer',quantity:{kind:'distance',actorId:'v'},value:'2',minutes:'60'}]}
  await page.addInitScript(({key,lesson}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({version:2,lesson,notes:[]}))
  },{key:DRAFT_STORAGE_KEY,lesson})
  await page.goto('/motion/')
  const show = page.getByRole('button',{name:'Разобрать задачу',exact:true})
  await show.click()
  const result = page.getByTestId('solver-answer')
  await expect(result).toContainText('неоднозначен')
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof).toContainText('|c − 5| = 2')
  await expect(proof).toContainText('7 км/ч')
  await expect(proof).toContainText('3 км/ч')
  await page.getByRole('button',{name:'Вернуться к условию',exact:true}).click()
  await page.getByRole('button',{name:'Таблица',exact:true}).click()
  const givens = page.getByRole('region',{name:'Измерения в условии'})
  await givens.getByRole('button',{name:'Добавить значение из таблицы в условие'}).click()
  await givens.getByRole('combobox',{name:'Величина'}).selectOption({label:'Координата · Лодка'})
  await givens.getByRole('textbox',{name:'Время, мин'}).fill('60')
  await givens.getByRole('textbox',{name:'Значение, км'}).fill('6')
  await givens.getByRole('button',{name:'Добавить в условие'}).click()
  await expect(givens).toContainText('Координата · Лодка, 60 мин')
  await page.getByRole('button',{name:'Условие',exact:true}).click()
  await show.click()
  await expect(result).toHaveText('7 км/ч')
})
