import { expect, test } from '@playwright/test'
import { linearRelationsCases } from '../src/content/taskbook/linearRelations'
import { flowCases } from '../src/content/taskbook/flowCases'
import { DRAFT_STORAGE_KEY, requiredLessonDocumentVersion } from '../src/library/storage'

test('two measured vessels retain different amounts on the same clock', async ({page}) => {
  const lesson = flowCases.find(item => item.id === 'practice-flow-greenhouse-lines')!.build()
  const doc = {lesson, notes:[],version:requiredLessonDocumentVersion({lesson,notes:[]})}
  await page.addInitScript(({key,doc}) => localStorage.setItem(key,JSON.stringify(doc)), {key:DRAFT_STORAGE_KEY,doc})
  await page.goto('/motion/')
  const experiments = page.getByRole('group',{name:'Наполнение отдельных ёмкостей'})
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

for (const {width,height,size} of [{width:1024,height:768,size:'large'}, {width:390,height:844,size:'normal'}]) {
  test('keeps the double-count explanation, equation and step navigation together at '+width, async ({page}) => {
    await page.setViewportSize({width,height})
    await page.addInitScript(size => localStorage.setItem('mathplatform.motion.display',JSON.stringify({version:1,theme:'dark',size})),size)
    await page.goto('/motion/?lesson=practice-flow-paired-pump-tests')
    await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
    await page.getByRole('button',{name:'По шагам',exact:true}).click()
    const proof = page.getByRole('region',{name:'Автоматический разбор'})
    const source = proof.locator('details.cp-source')
    await source.locator('summary').click()
    await expect(source).toContainText('Сверьте их с авторским условием')
    await expect(source.locator('p')).toBeVisible()
    await source.locator('summary').click()
    await proof.getByRole('button',{name:'Следующий шаг'}).click()
    await proof.evaluate(node => node.scrollIntoView({block:'start',behavior:'instant'}))
    await expect(proof.getByRole('combobox',{name:'Перейти к шагу'})).toBeInViewport({ratio:1})
    const body = proof.getByRole('article',{name:'Шаг 2'}).locator('.cp-step-body')
    await expect(body.getByText(/каждая труба учтена дважды/)).toBeInViewport({ratio:1})
    await expect(body.getByText(/÷ 2 = 36 л\/мин/)).toBeInViewport({ratio:1})
    await expect(proof.getByTestId('solver-answer')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (process.env.MOTION_QA_DIR) await page.screenshot({path:process.env.MOTION_QA_DIR+'/pump-step-'+width+'.png'})
    await proof.getByRole('combobox',{name:'Перейти к шагу'}).selectOption('0')
    await expect(proof.getByRole('heading',{name:'Расход воды для каждой пары труб'})).toBeVisible()
  })
}
