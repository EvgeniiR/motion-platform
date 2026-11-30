import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'

async function openSolution(page: Page, lesson: string, lang: 'ru'|'en') {
  await page.goto('/motion/?lesson='+lesson+'&lang='+lang)
  await page.getByRole('dialog').getByRole('button',{name:lang==='ru' ? 'Открыть урок' : 'Open lesson',exact:true}).click()
  await page.locator('[data-open-proof]:visible').first().click()
  return page.locator('.wb-proof-classroom')
}

for (const lang of ['ru','en'] as const) {
  test('the raft and motorboat meet at the point read from both axes ('+lang+')', async ({page}) => {
    const russian = lang === 'ru'
    await page.setViewportSize(russian ? {width:1366,height:900} : {width:390,height:844})
    const reader = await openSolution(page,'river-raft-meeting',lang)
    await reader.getByRole('button',{name:russian ? 'График' : 'Graph',exact:true}).click()
    const plot = reader.getByRole('img',{name:russian ? 'Графическое решение' : 'Solution graph'})
    await expect(plot).toBeVisible()
    const raft = plot.locator('polyline').first(), boat = plot.locator('polyline').nth(1)
    await expect(raft).toHaveAttribute('aria-label',russian ? 'Плот' : 'Raft')
    await expect(boat).toHaveAttribute('aria-label',russian ? 'Катер' : 'Motorboat')
    await expect(boat).not.toHaveCSS('stroke-dasharray','none')
    await expect(raft).toHaveCSS('stroke-dasharray','none')
    const traces = await plot.locator('polyline').evaluateAll(lines => lines.map(line =>
      Array.from((line as SVGPolylineElement).points,point => ({x:point.x,y:point.y}))))
    const [drift,motor] = traces
    expect(motor[0].y).toBe(motor[1].y)
    expect(drift[0].y).toBeGreaterThan(drift[1].y)
    expect(motor[2]).toEqual(drift[2])
    expect(motor[3].y).toBeGreaterThan(drift[3].y)
    await expect(plot.locator('[data-knot-time="20"] circle')).toHaveCount(2)
    await expect(plot.locator('[data-knot-time="75"][data-position="15/4"]')).toBeVisible()
    await expect(reader.getByText(russian ? 't = 75 мин' : 't = 75 min',{exact:true})).toBeVisible()
    await expect(reader.getByText(russian ? 'x = 3,75 км' : 'x = 3.75 km',{exact:true})).toBeVisible()
    await expect(reader.locator('.mf-construction')).toContainText(russian ? '12 км' : '12 km')
    await expect(reader.locator('.mf-construction')).toContainText(russian ? '1 км' : '1 km')
    await expect(reader.locator('.mf-construction')).toContainText(russian ? '12 − 3 = 9 км/ч' : '12 − 3 = 9 km/h')
    await expect(reader.locator('.mf-construction')).toContainText(russian ? 't = 40 мин' : 't = 40 min')
    await expect(reader.locator('.mf-construction')).toContainText(russian ? 'до пересечения с другой линией' : 'extend it to the intersection')
    await expect(reader.locator('.mf-construction')).toContainText(russian ? 'С 0 до 20 мин координата остаётся' : 'From 0 to 20 min the position stays')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
    if (process.env.MOTION_QA_DIR) {
      await reader.screenshot({path:join(process.env.MOTION_QA_DIR,'raft-'+lang+'-reader.png'),animations:'disabled'})
    }
    await reader.getByRole('button',{name:russian ? 'Показать встречу на сцене' : 'Show the meeting in the scene'}).click()
    await expect(page.locator('input[type="range"][aria-valuetext]').first()).toHaveAttribute('aria-valuetext',russian ? '75 мин' : '75 min')
    const scene = page.getByTestId('scene-view')
    for (const id of ['boat','raft']) await expect(scene.locator('[data-actor-id="'+id+'"]').first()).toHaveAttribute('data-position','15/4')
    if (process.env.MOTION_QA_DIR) {
      await scene.screenshot({path:join(process.env.MOTION_QA_DIR,'raft-'+lang+'-scene.png'),animations:'disabled'})
    }
  })
}

test('the lake position graph starts from the given sightings and reads the later position', async ({page}) => {
  const reader = await openSolution(page,'lake-crossing','en')
  await reader.getByRole('button',{name:'Graph',exact:true}).click()
  await expect(reader.locator('.mf-construction')).toContainText('(10, 3) and (30, 7)')
  await expect(reader.locator('.mf-construction')).toContainText('extend it to t = 50 min')
  await expect(reader.locator('[data-proof-knot="0"]')).toContainText('Calculated starting position')
  await expect(reader.locator('.mf-construction')).toContainText('3 − 0.2 × 10 = 1 km')
  await reader.locator('[data-proof-knot="50"]').click()
  await expect(page.getByTestId('scene-view').locator('[data-actor-id="boat"]').first()).toHaveAttribute('data-position','11')
  await reader.getByRole('button',{name:'By time',exact:true}).click()
  const reading = reader.locator('.cp-evidence-reading')
  await expect(reading).toContainText('The velocity is constant, so every minute')
  await expect(reading).toContainText('4 ÷ 20 = 0.2 km')
  await expect(reading).toContainText('7 + 0.2 × 20 = 11 km')
  await expect(reading).toContainText('3 − 0.2 × 10 = 1 km')
  if (process.env.MOTION_QA_DIR) await reader.screenshot({path:join(process.env.MOTION_QA_DIR,'observed-table-en.png')})
})

test('a shared start on the walking graph is excluded when reading the meeting position', async ({page}) => {
  const reader = await openSolution(page,'practice-encounter-ridge','en')
  await reader.getByRole('button',{name:'Graph',exact:true}).click()
  await expect(reader.getByText(/To find where they meet/)).toContainText('8 km')
  await expect(reader).toContainText('Look for an intersection at t > 0.')
  await reader.getByRole('button',{name:'By time',exact:true}).click()
  await expect(reader.locator('tbody tr').first()).toContainText('At the same point')
})

test('the cyclist graph marks the calculated point used to draw the second line', async ({page}) => {
  await page.setViewportSize({width:1440,height:1080})
  const reader = await openSolution(page,'cyclist-pursuit','ru')
  await reader.getByRole('button',{name:'Развернуть разбор',exact:true}).click()
  await reader.getByRole('button',{name:'График',exact:true}).click()
  const plot = reader.getByRole('img',{name:'Графическое решение'})
  const point = plot.locator('[data-construction-point="50,6"]')
  await expect(point.locator('circle')).toBeVisible()
  await expect(point.locator('text')).toHaveText('(50; 6)')
  await expect(plot.locator('[data-construction-point="30,6"]')).toHaveCount(0)
  await expect(reader.locator('.mf-construction')).toContainText('При t = 50 мин получаем x = 0 + 18 × 1/3 = 6 км.')
  if (process.env.MOTION_QA_DIR) await reader.screenshot({path:join(process.env.MOTION_QA_DIR,'cyclist-ru-1440-construction.png'),animations:'disabled'})
})
