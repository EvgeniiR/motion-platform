import {expect, test, type Page} from '@playwright/test'
import {workRelationCases} from '../src/content/taskbook/workRelations'
import type {LinkedStatement} from '../src/content/statementNodes'
import {DRAFT_STORAGE_KEY} from '../src/library/storage'

async function openDraft(page: Page, id: string, statement?: LinkedStatement) {
  const lesson = workRelationCases.find(item => item.id === id)!.build()
  await page.addInitScript(({key,doc}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(doc))
  },{key:DRAFT_STORAGE_KEY,doc:{version:9,lesson,notes:[],statement}})
  await page.goto('/motion/')
}

const button = (page: Page, name: string) => page.getByRole('button',{name,exact:true})

test('an editable integer premise rules out a second positive rate', async ({page}) => {
  await openDraft(page,'work-solo-joint-time-gap',{version:1,nodes:[
    {id:'whole',kind:'reference',reference:{kind:'parameter',paramId:'slow',field:'integer'}},
    {id:'question',kind:'reference',reference:{kind:'question'}},
  ]})
  await expect(page.getByText(/Производительность Лады.*целое число/).first()).toBeVisible()
  await button(page,'Разобрать задачу').click()
  await expect(page.getByTestId('solver-answer')).toHaveText('2,5 ч от начала')
  await expect(page.getByText(/должно быть целым/)).toBeVisible()
  await button(page,'Вернуться к условию').click()
  await button(page,'Настроить сцену').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button',{name:'Величины',exact:true}).click()
  await dialog.getByRole('combobox',{name:'Выбранная величина'}).selectOption('slow')
  await dialog.getByRole('checkbox',{name:'Только целые значения'}).uncheck()
  await button(page,'Применить').click()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(/Производительность Лады.*целое число/)).toHaveCount(0)
  await button(page,'Разобрать задачу').click()
  await expect(page.getByTestId('solver-answer')).toContainText('неоднозначен')
})

test('each team keeps its own work at the instant workers move', async ({page}) => {
  await openDraft(page,'work-transfer-between-teams')
  const view = page.getByTestId('scene-view')
  await expect(view.locator('[data-work-progress]')).toHaveCount(2)
  await expect(view.getByText('Выполнено',{exact:true})).toHaveCount(0)
  const ruler = page.getByRole('region',{name:'Управление временем'})
  await ruler.getByRole('button',{name:'Настройки времени'}).click()
  await ruler.getByRole('textbox',{name:'Точное время, мин'}).fill('240')
  await ruler.getByRole('button',{name:'Перейти',exact:true}).click()
  const first = view.locator('[data-actor-id="first"]')
  const second = view.locator('[data-actor-id="second"]')
  await expect(first).toHaveAttribute('data-position','32')
  await expect(second).toHaveAttribute('data-position','56')
  await expect(first).toHaveAttribute('data-rate','13')
  await expect(second).toHaveAttribute('data-rate','9')
  await expect(view).not.toHaveAttribute('data-stock',/.+/)
  await page.getByRole('checkbox',{name:'Показать вычисленные значения'}).check()
  await button(page,'Таблица').click()
  const current = page.locator('tr[aria-current="time"][data-time="240"]')
  await expect(current).toContainText('32')
  await expect(current).toContainText('56')
})
