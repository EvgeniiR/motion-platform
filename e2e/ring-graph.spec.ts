import { expect, test, type Locator } from '@playwright/test'
import { join } from 'node:path'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'
import { DISPLAY_KEY } from '../src/display/preferences'

async function tapCrossing(plot:Locator, level:string) {
  // Locate the intersection using only the two visible strokes in the SVG.
  const crossing = await plot.evaluate((svg, level) => {
    const path = svg.querySelector<SVGPathElement>('[data-series="second"] path')!
    const line = svg.querySelector<SVGLineElement>('[data-ring-level="'+level+'"] line')!
    const a = path.getPointAtLength(0), b = path.getPointAtLength(path.getTotalLength())
    const targetY = line.y1.baseVal.value
    const targetX = a.x + (targetY-a.y)/(b.y-a.y)*(b.x-a.x)
    const box = svg.getBoundingClientRect()
    const point = new DOMPoint(targetX,targetY).matrixTransform(path.getScreenCTM()!)
    return {x:point.x-box.left+3, y:point.y-box.top+2}
  }, level)
  await plot.tap({position:crossing})
}

test.use({hasTouch:true})

for (const width of [1366,390]) {
  test(`a touch on a repeated ring level selects the exact meeting at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:width === 390 ? 844 : 768})
    if (width === 390) await page.addInitScript(key => {
      localStorage.setItem(key,JSON.stringify({version:1,theme:'dark',size:'larger'}))
    }, DISPLAY_KEY)
    await page.goto('/motion/?lesson=track-lap')
    await page.getByRole('dialog').getByRole('button',{name:'Открыть урок',exact:true}).click()
    await page.getByRole('button',{name:'График',exact:true}).click()
    const graph = page.getByRole('region',{name:'График',exact:true})
    const plot = graph.getByRole('slider',{name:'График движения'})
    await expect(plot).toHaveAttribute('aria-valuetext','0 мин')
    await expect(graph).toContainText('Точка участника «Первый гонщик» повторяется через 14 км')
    await expect(graph.locator('[data-ring-level="14"] > text')).toHaveText('14')
    await expect(page.getByTestId('solver-answer')).toHaveCount(0)
    if (process.env.MOTION_QA_DIR) await graph.screenshot({path:join(process.env.MOTION_QA_DIR,`ring-graph-opening-${width}.png`)})
    await tapCrossing(plot,'14')
    await expect(plot).toHaveAttribute('aria-valuetext','20 мин')
    const selected = graph.getByRole('button',{name:/Второй гонщик/})
    await expect(selected).toHaveAttribute('aria-pressed','true')
    await expect(selected).toContainText('14 км')
    await expect(selected).toContainText('На круге 0 км')
    await expect(page.getByTestId('scene-plate').locator('[data-ring-meeting="0"]')).toHaveCount(1)
    if (process.env.MOTION_QA_DIR) await graph.screenshot({path:join(process.env.MOTION_QA_DIR,`ring-graph-meeting-${width}.png`)})
    await page.getByRole('button',{name:'Таблица',exact:true}).click()
    const row = page.getByRole('region',{name:'Таблица',exact:true}).locator('tr[data-time="20"]')
    await expect(row.locator('[data-series="first"]')).toHaveText('0')
    await expect(row.locator('[data-series="second"]')).toHaveText('14На круге 0')
    await page.getByRole('button',{name:'Показать пробную сцену',exact:true}).click()
    await page.getByRole('button',{name:'График',exact:true}).click()
    await expect(graph).toBeVisible()
    await expect(graph.locator('[data-ring-level]')).toHaveCount(0)
    await expect(page.getByText('Измерения при пробной подстановке',{exact:true})).toBeVisible()
  })
}

test('a reversed relative trajectory meets the origin at a negative lap after a shifted start', async ({page}) => {
  const lesson = structuredClone(catalog.find(item => item.id === 'track-lap')!)
  for (const p of lesson.parameters) {
    if (p.id === 'lap-length') p.value = '10'
    if (p.id === 'half-lap') p.value = '3'
    if (p.id === 'advantage') p.value = '18'
  }
  lesson.scene.actors[1].stages[0].rate = {op:'sub',left:{param:'pace'},right:{param:'advantage'}}
  await page.addInitScript(({lesson, key}) => {
    localStorage.setItem(key,JSON.stringify({version:2,lesson,notes:[]}))
  }, {lesson, key:DRAFT_STORAGE_KEY})
  await page.goto('/motion/')
  await page.getByRole('button',{name:'График',exact:true}).click()
  const graph = page.getByRole('region',{name:'График',exact:true})
  const plot = graph.getByRole('slider',{name:'График движения'})
  await expect(graph).toContainText('повторяется через 10 км')
  await expect(graph.locator('[data-ring-level="-10"] text')).toHaveText('-10')
  await tapCrossing(plot,'-10')
  await expect(plot).toHaveAttribute('aria-valuetext','130/3 мин')
  const reading = graph.getByRole('button',{name:/Второй гонщик/})
  await expect(reading).toContainText('На круге 0 км')
  await expect(page.getByTestId('scene-plate').locator('[data-ring-meeting="0"]')).toHaveCount(1)
  await graph.getByRole('combobox').selectOption('rate')
  await expect(graph.locator('[data-ring-level]')).toHaveCount(0)
})
