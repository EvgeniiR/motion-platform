import { expect, test, type Page } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

const controls = (page:Page) => page.getByRole('region', {name:'Управление временем'})
async function openList(page:Page) {
  const menu = controls(page).locator('details.mt-event-labels')
  if (await menu.getAttribute('open') === null) await menu.locator('summary').click()
  return menu
}
async function selectLesson(page:Page, id:string) {
  await page.goto('/motion/?lesson=' + id)
  await page.getByRole('button', {name:'Открыть урок', exact:true}).click()
}
async function capture(page:Page, name:string) {
  if (process.env.MOTION_QA_DIR) await controls(page).screenshot({path:process.env.MOTION_QA_DIR + '/' + name + '.png'})
}

test('train entry and clearance come from the current solution and stop playback at the exact frame', async ({page}) => {
  await selectLesson(page,'train-pole-slowdown')
  const time = controls(page)
  const menu = await openList(page)
  await expect(menu.getByRole('button', {name:/Поезд достиг/})).toHaveCount(0)
  await menu.getByRole('checkbox', {name:'События из разбора'}).check()
  const entry = menu.getByRole('button',{name:'0,45 мин · Поезд достиг отметки «Столб»'})
  const clearance = menu.getByRole('button',{name:'1 мин · Поезд освободил отметку «Столб»'})
  await expect(entry).toHaveAccessibleDescription(/По разбору/)
  await expect(menu.getByRole('button',{name:/^0,5 мин/})).toHaveAccessibleDescription(/Из условия/)
  await expect(clearance).toHaveCount(1)
  await capture(page,'train-passage-cues')
  await time.getByRole('button',{name:'Воспроизвести',exact:true}).click()
  await entry.click()
  await expect(time.getByRole('slider')).toHaveAttribute('aria-valuetext','0,45 мин')
  await expect(time.getByRole('button',{name:'Воспроизвести',exact:true})).toBeVisible()
  await time.getByRole('button',{name:'Настройки времени'}).click()
  await openList(page)
  await clearance.click()
  await expect(time.getByRole('textbox',{name:'Точное время, мин'})).toHaveValue('1')
  await expect(time.getByRole('slider')).toHaveAttribute('aria-valuetext','1 мин')
  await expect(page.getByTestId('scene-view').locator('[data-proof-landmark]')).toHaveCount(1)
  await expect(page.getByTestId('scene-view').locator('[data-actor-id="train"]')).toHaveAttribute('data-position','300')

  await page.getByRole('button',{name:'Настроить сцену',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Настроить сцену'})
  await dialog.getByRole('button',{name:'Величины',exact:true}).click()
  await dialog.getByRole('combobox',{name:'Выбранная величина'}).selectOption('train-length')
  await dialog.getByTestId('parameter-train-length').getByRole('textbox',{name:'Значение',exact:true}).fill('240')
  await dialog.getByRole('button',{name:'Применить',exact:true}).click()
  await expect(dialog).toBeHidden()
  await openList(page)
  await menu.getByRole('checkbox',{name:'События из разбора'}).check()
  await expect(clearance).toHaveCount(0)
  await menu.getByRole('button',{name:'1,6 мин · Поезд освободил отметку «Столб»'}).click()
  await expect(time.getByRole('slider')).toHaveAttribute('aria-valuetext','1,6 мин')
})

test('the river return extends a shortened presentation to the proved arrival, leaving the authored duration intact', async ({page}) => {
  const lesson = structuredClone(catalog.find(item => item.id === 'river-pier-return')!)
  lesson.scene.duration = '100'
  await page.addInitScript(({key,lesson}) => localStorage.setItem(key, JSON.stringify({version:2,lesson,notes:[]})), {key:DRAFT_STORAGE_KEY,lesson})
  await page.goto('/motion/')
  const menu = await openList(page)
  await menu.getByRole('checkbox', {name:'События из разбора'}).check()
  const arrival = menu.getByRole('button',{name:'195 мин · Первое возвращение · Причал', exact:true})
  await expect(arrival).toHaveAccessibleDescription(/По разбору/)
  await expect(menu.getByText(/событие за пределами шкалы/)).toBeVisible()
  await capture(page,'river-return-cues')
  await arrival.click()
  const time = controls(page)
  await expect(time.getByRole('slider')).toHaveAttribute('aria-valuetext','195 мин')
  await expect(page.getByTestId('scene-view').locator('[data-actor-id="boat"]')).toHaveAttribute('data-position','0')
  await expect(time.locator('.mt-markers i[data-proof][style="left: 100%;"]')).toHaveCount(1)
  const {lesson:stored} = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!),DRAFT_STORAGE_KEY)
  expect(stored.scene.duration).toBe('100')
})

test('a givens-only lake lesson excludes solver cues until measured readings are revealed', async ({page}) => {
  await selectLesson(page,'lake-crossing')
  const menu = await openList(page)
  const reveal = page.getByRole('checkbox',{name:'Показать вычисленные значения',exact:true})
  await expect(reveal).not.toBeChecked()
  await expect(menu.getByRole('checkbox')).toHaveCount(0)
  await expect(menu.getByRole('button',{name:/^50 мин/})).toHaveCount(0)
  await reveal.check()
  const computed = menu.getByRole('button',{name:/^50 мин/})
  await expect(computed).toHaveAccessibleDescription(/По разбору/)
  await computed.click()
  await expect(page.locator('[data-proof-time]')).toContainText('50 мин')
  await reveal.uncheck()
  await openList(page)
  await expect(page.locator('[data-proof-time]')).toHaveCount(0)
  await expect(menu.getByRole('button',{name:/^50 мин/})).toHaveCount(0)
  await expect(controls(page).locator('.mt-markers i[data-proof]')).toHaveCount(0)
})

test('the millionth meeting remains an exact selectable time beyond the original fifteen minutes', async ({page}) => {
  const lesson = structuredClone(catalog.find(item => item.id === 'ring-repeated-meetings')!)
  if (lesson.question.kind !== 'firstCoincidence') throw Error('Expected a meeting lesson')
  lesson.question.ordinal = 1_000_000
  await page.addInitScript(({key,lesson}) => localStorage.setItem(key, JSON.stringify({version:2,lesson,notes:[]})), {key:DRAFT_STORAGE_KEY,lesson})
  await page.goto('/motion/')
  const menu = await openList(page)
  await menu.getByRole('checkbox',{name:'События из разбора'}).check()
  await menu.getByRole('button',{name:/^3\s000\s003 мин/}).click()
  await expect(controls(page).getByRole('slider')).toHaveAttribute('aria-valuetext', /3\s000\s003 мин/)
  await controls(page).getByRole('button',{name:'Ввести точное время'}).click()
  await expect(controls(page).getByRole('textbox',{name:'Точное время, мин'})).toHaveValue('3000003')
})
