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
    await expect(graph).toContainText('положение участника «Первый гонщик» через каждый полный круг длиной 14 км')
    await expect(graph.locator('[data-ring-level="14"] > text')).toHaveText('14')
    await expect(page.getByTestId('solver-answer')).toHaveCount(0)
    if (process.env.MOTION_QA_DIR) await graph.screenshot({path:join(process.env.MOTION_QA_DIR,`ring-graph-opening-${width}.png`)})
    await tapCrossing(plot,'14')
    await expect(plot).toHaveAttribute('aria-valuetext','20 мин')
    await expect(plot.locator('.mv-cursor-tag text')).toHaveText('20 мин')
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
  await expect(graph).toContainText('через каждый полный круг длиной 10 км')
  await expect(graph.locator('[data-ring-level="-10"] text')).toHaveText('-10')
  await tapCrossing(plot,'-10')
  await expect(plot).toHaveAttribute('aria-valuetext','130/3 мин')
  await expect(plot.locator('.mv-cursor-tag text')).toHaveText('130/3 мин')
  const reading = graph.getByRole('button',{name:/Второй гонщик/})
  await expect(reading).toContainText('На круге 0 км')
  await expect(page.getByTestId('scene-plate').locator('[data-ring-meeting="0"]')).toHaveCount(1)
  await graph.getByRole('combobox').selectOption('rate')
  await expect(graph.locator('[data-ring-level]')).toHaveCount(0)
})

test('the ordinary graph labels a mouse selection and both endpoints without covering chart data', async ({page}) => {
  await page.setViewportSize({width:390, height:844})
  await page.goto('/motion/?lesson=cyclist-pursuit')
  await page.getByRole('dialog').getByRole('button',{name:'Открыть урок',exact:true}).click()
  await page.getByRole('button',{name:'График',exact:true}).click()
  const plot = page.getByRole('slider',{name:'График движения'})
  const caption = plot.locator('.mv-cursor-tag text')
  // The ordinary graph spans 150 minutes. Seek halfway across its field.
  const point = await plot.evaluate(svg => {
    const ticks = [...svg.querySelectorAll<SVGLineElement>('.mv-grid line')].filter(l => l.x1.baseVal.value === l.x2.baseVal.value)
    const start = ticks[0].x1.baseVal.value, end = ticks.at(-1)!.x1.baseVal.value
    const screen = new DOMPoint(start+(end-start)*.5, ticks[0].y1.baseVal.value+4).matrixTransform(ticks[0].getScreenCTM()!)
    const box = svg.getBoundingClientRect()
    return {x:screen.x-box.left,y:screen.y-box.top}
  })
  await plot.click({position:point})
  // Pixel quantization may put the click within a fraction of one minute.
  expect(Math.abs(Number(await plot.getAttribute('aria-valuenow'))-75)).toBeLessThan(.5)
  await expect(caption).toHaveText((await plot.getAttribute('aria-valuetext'))!)
  await page.getByRole('button',{name:'Таблица',exact:true}).click()
  await page.getByRole('button',{name:'Перейти к моменту 75 мин',exact:true}).click()
  await page.getByRole('button',{name:'График',exact:true}).click()
  await expect(caption).toHaveText('75 мин')
  for (const [key, label] of [['Home','0 мин'],['End','150 мин']]) {
    await plot.press(key)
    await expect(caption).toHaveText(label)
    const clear = await plot.evaluate(svg => {
      const tag = svg.querySelector('.mv-cursor-tag rect')!.getBoundingClientRect()
      const text = svg.querySelector('.mv-cursor-tag text')!.getBoundingClientRect()
      const unit = svg.querySelector('.mv-axis-title text')!.getBoundingClientRect()
      const field = svg.querySelector('.mv-cursor')!.getBoundingClientRect()
      const view = svg.getBoundingClientRect()
      return tag.left >= view.left && tag.right <= view.right && text.left > tag.left && text.right < tag.right &&
        tag.top > unit.bottom && tag.bottom < field.top && field.x >= tag.left && field.x <= tag.right
    })
    expect(clear).toBe(true)
  }
})

test('the relative quantity remains legible on the largest phone setting in both views', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await page.addInitScript(key => localStorage.setItem(key,JSON.stringify({version:1,theme:'dark',size:'large'})),DISPLAY_KEY)
  await page.goto('/motion/?lesson=track-lap')
  await page.getByRole('dialog').getByRole('button',{name:'Открыть урок',exact:true}).click()
  const metric = page.getByRole('combobox',{name:'Измеряемая величина'})
  for (const pane of ['График','Таблица']) {
    await page.getByRole('button',{name:pane,exact:true}).click()
    await expect(page.getByText('В системе отсчёта участника «Первый гонщик»',{exact:true})).toBeVisible()
    const selected = metric.locator('option:checked')
    await expect(selected).toHaveText('Развёрнутая координата')
    await expect(selected).toHaveAccessibleName('Относительная развёрнутая координата')
    const fits = await metric.evaluate(node => {
      const select = node as HTMLSelectElement
      const ctx = document.createElement('canvas').getContext('2d')!
      const style = getComputedStyle(select)
      ctx.font = style.font
      const text = ctx.measureText(select.selectedOptions[0].text).width
      return text + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 20 <= select.clientWidth
    })
    expect(fits).toBe(true)
    if (process.env.MOTION_QA_DIR) await metric.screenshot({path:join(process.env.MOTION_QA_DIR,'metric-'+(pane === 'График' ? 'graph' : 'table')+'-390.png')})
  }
  await page.setViewportSize({width:1500,height:900})
  await expect(metric.locator('option:checked')).toHaveText('Относительная развёрнутая координата')
})
