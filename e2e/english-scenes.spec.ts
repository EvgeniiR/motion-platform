import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

async function photograph(view: Locator, name: string) {
  if (process.env.MOTION_QA_DIR) {
    await view.screenshot({path:join(process.env.MOTION_QA_DIR, 'english-'+name+'.png'), animations:'disabled'})
  }
}

async function openLesson(page: Page, id: string) {
  await page.goto('/motion/?lang=en&lesson='+id)
  await page.getByRole('dialog').getByRole('button', {name:'Open lesson', exact:true}).click()
  const scene = page.getByTestId('scene-view')
  await expect(scene).toBeVisible()
  return scene
}

test('the English scene and graph show the same two cyclists at an exact time', async ({page}) => {
  const scene = await openLesson(page, 'cyclist-pursuit')
  const transport = page.getByRole('region', {name:'Playback controls'})
  await transport.getByRole('button', {name:'Enter exact time'}).click()
  await transport.getByRole('textbox', {name:'Exact time, min'}).fill('60')
  await transport.getByRole('button', {name:'Go', exact:true}).click()
  await expect(transport.getByRole('slider', {name:'Timeline'})).toHaveAttribute('aria-valuetext', '60 min')
  const actors = scene.getByRole('group', {name:'Participants · Road'})
  await expect(actors.locator('[data-actor-id="first"]')).toContainText('12 km')
  await expect(actors.locator('[data-actor-id="second"]')).toContainText('9 km')
  await expect(scene).not.toContainText(/[А-Яа-яЁё]/)
  await photograph(scene, 'cyclist-pursuit')

  await page.getByRole('button', {name:'Graph', exact:true}).click()
  const graph = page.getByRole('region', {name:'Graph', exact:true})
  await expect(graph.getByRole('slider', {name:'Motion graph'})).toBeVisible()
  await expect(graph.locator('.mv-reading[data-series="first"]')).toContainText('12 km')
  await expect(graph.locator('.mv-reading[data-series="second"]')).toContainText('9 km')
  await expect(graph).not.toContainText(/[А-Яа-яЁё]/)
  await photograph(graph, 'cyclist-graph')
})

test('English clock hands and workshop progress identify their measurements', async ({page}) => {
  const clock = await openLesson(page, 'clock-hands')
  await clock.getByRole('button', {name:'Measure angle'}).click()
  await expect(clock.getByTestId('clock-angle')).toContainText('90°')
  await expect(clock.getByRole('table', {name:'Clock hand readings'})).toContainText('Hand position')
  await expect(clock).not.toContainText(/[А-Яа-яЁё]/)
  await photograph(clock, 'clock-hands')

  const work = await openLesson(page, 'shared-order')
  await expect(work.getByText('Work completed')).toBeVisible()
  await expect(work.locator('[data-work-activity="adding"]')).toContainText('Working')
  await expect(work.locator('[data-work-activity="waiting"]')).toContainText('Waiting to start · 0 items')
  await expect(work.getByRole('group', {name:'Participants · Workshop'})).toContainText('6 items/h')
  await expect(work).not.toContainText(/[А-Яа-яЁё]/)
  await photograph(work, 'workshop')
})

test('changing language preserves a pending landmark edit and its original lesson wording', async ({page}) => {
  const scene = await openLesson(page, 'cyclist-pursuit')
  await page.getByRole('button', {name:'Edit landmarks'}).click()
  await scene.getByRole('combobox', {name:'Selected landmark'}).selectOption('m')
  const entry = scene.getByRole('textbox', {name:'Position, km'})
  await entry.fill('7.5')
  await page.getByRole('button', {name:'View', exact:true}).click()
  const preferences = page.getByRole('dialog')
  await preferences.getByText('Русский', {exact:true}).click()
  await expect(preferences.getByRole('alert')).toContainText('Apply or discard the current edits')
  await preferences.press('Escape')
  await expect(entry).toHaveValue('7.5')
  await scene.getByRole('button', {name:'Apply', exact:true}).click()
  await expect(scene.getByRole('textbox', {name:'Position, km'})).toBeHidden()
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY)
  expect(stored.lesson.title).toBe('Погоня велосипедистов')
  expect(stored.lesson.scene.landmarks.find((mark: {id:string}) => mark.id === 'm').label).toBe('М')
  expect(stored.lesson.parameters.find((parameter: {id:string}) => parameter.id === 'marker-m').value).toBe('15/2')
})
