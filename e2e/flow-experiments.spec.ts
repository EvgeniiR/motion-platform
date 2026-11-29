import { expect, test } from '@playwright/test'
import { linearRelationsCases } from '../src/content/taskbook/linearRelations'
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
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof.getByRole('list',{name:'Все шаги решения'}).getByRole('listitem')).toHaveCount(3)
  await expect(page.getByText(/В трёх парах каждая труба учтена дважды/u)).toBeVisible()
  await expect(page.getByTestId('solver-answer')).toContainText('10 мин')
})

test('the two training plans lead with their closing speeds and keep their equation check on request', async ({page}) => {
  const lesson = linearRelationsCases.find(item => item.id === 'road-training-two-meetings')!.build()
  const doc = {lesson,notes:[],version:requiredLessonDocumentVersion({lesson,notes:[]})}
  await page.addInitScript(({key,doc}) => localStorage.setItem(key,JSON.stringify(doc)), {key:DRAFT_STORAGE_KEY,doc})
  await page.goto('/motion/')
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  const steps = proof.getByRole('list',{name:'Все шаги решения'}).getByRole('listitem')
  await expect(steps).toHaveCount(3)
  await expect(steps.nth(0)).toContainText('90 ÷ 3 = 30 км/ч')
  await expect(steps.nth(1)).toContainText('90 ÷ 2 = 45 км/ч')
  await expect(steps.nth(2)).toContainText('15 − 1 = 14 км/ч')
  const equations = proof.locator('details').filter({hasText:'Решение уравнениями'})
  await expect(equations.locator('ol')).toBeHidden()
  await equations.locator('summary').click()
  await expect(equations.locator('ol')).toContainText('Проверка в исходном равенстве')
  await proof.getByRole('button',{name:'По шагам',exact:true}).click()
  await expect(proof.getByRole('article',{name:'Шаг 1'})).toContainText('Скорость сближения в первом заезде')
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  await expect(page.getByRole('region',{name:'Управление временем'}).getByRole('slider')).toHaveAttribute('aria-valuetext','180 мин')
})
