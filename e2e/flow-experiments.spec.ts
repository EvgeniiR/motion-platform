import { expect, test } from '@playwright/test'
import { flowCases } from '../src/content/taskbook/flowCases'
import { DRAFT_STORAGE_KEY, requiredLessonDocumentVersion } from '../src/library/storage'

test('two measured vessels retain different amounts on the same clock', async ({page}) => {
  const lesson = flowCases.find(item => item.id === 'practice-flow-greenhouse-lines')!.build()
  const doc = {lesson, notes:[],version:requiredLessonDocumentVersion({lesson,notes:[]})}
  await page.addInitScript(({key,doc}) => localStorage.setItem(key,JSON.stringify(doc)), {key:DRAFT_STORAGE_KEY,doc})
  await page.goto('/motion/')
  const experiments = page.getByRole('group',{name:'Независимые наполнения'})
  await expect(experiments.getByRole('heading')).toHaveText(['Первая труба','Вторая труба'])
  const ruler = page.getByRole('region',{name:'Управление временем'})
  const field = ruler.getByRole('textbox',{name:'Точное время, мин'})
  if (!await field.isVisible()) await ruler.getByRole('button',{name:'Настройки времени'}).click()
  await field.fill('8')
  await ruler.getByRole('button',{name:'Перейти',exact:true}).click()
  const scene = page.getByTestId('scene-view')
  await expect(scene.locator('[data-actor-id="pipe-1"]')).toHaveAttribute('data-position','96')
  await expect(scene.locator('[data-actor-id="pipe-2"]')).toHaveAttribute('data-position','120')
  await expect(scene.locator('[data-actor-id="pipe-2"]')).toHaveAttribute('data-rate','0')
  await expect(scene).not.toHaveAttribute('data-stock',/.+/)
  await page.getByRole('button',{name:'Таблица',exact:true}).click()
  await expect(page.getByRole('combobox',{name:'Измеряемая величина'})).toHaveValue('position')
  await expect(page.getByRole('columnheader',{name:'Вторая труба, л'})).toBeVisible()
})

test('three pair measurements lead to the combined rate in the full classroom proof', async ({page}) => {
  const lesson = flowCases.find(item => item.id === 'practice-flow-paired-pump-tests')!.build()
  const doc = {lesson,notes:[],version:requiredLessonDocumentVersion({lesson,notes:[]})}
  await page.addInitScript(({key,doc}) => localStorage.setItem(key,JSON.stringify(doc)), {key:DRAFT_STORAGE_KEY,doc})
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  await expect(page.getByText(/В трёх парах каждая труба учтена дважды/u)).toBeVisible()
  await expect(page.getByTestId('solver-answer')).toContainText('10 мин')
})
