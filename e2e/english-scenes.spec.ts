import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'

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
  await expect(work.locator('[data-work-activity="waiting"]')).toContainText('Waiting to start')
  await expect(work).not.toContainText(/[А-Яа-яЁё]/)
  await photograph(work, 'workshop')
})
