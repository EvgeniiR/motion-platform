import { expect, test, type Locator, type Page } from '@playwright/test'

async function openSchematic(page: Page, lesson: string) {
  await page.goto('/motion/?lesson=' + lesson)
  await page.getByRole('dialog').getByRole('button', {name: 'Открыть урок', exact: true}).click()
  await page.getByRole('button', {name: 'Схема', exact: true}).click()
  return page.locator('.mp-scene[data-mode="schematic"] .mp-scene-plate')
}

// Resolve the SVG paint including stroke opacity and the author's CSS color space.
async function strokeContrast(stroke: Locator, field: Locator) {
  const background = await field.evaluate(node => getComputedStyle(node).fill)
  return stroke.evaluate((node, background) => {
    const style = getComputedStyle(node)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', {willReadFrequently:true})!
    const luminance = () => {
      const rgb = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).map(value => {
        const channel = value / 255
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
      })
      return .2126*rgb[0] + .7152*rgb[1] + .0722*rgb[2]
    }
    ctx.fillStyle = background
    ctx.fillRect(0, 0, 1, 1)
    const fieldLight = luminance()
    ctx.fillStyle = style.stroke
    ctx.globalAlpha = Number(style.strokeOpacity)
    ctx.fillRect(0, 0, 1, 1)
    const markLight = luminance()
    return (Math.max(fieldLight, markLight) + .05) / (Math.min(fieldLight, markLight) + .05)
  }, background)
}

for (const theme of ['light', 'dark']) {
  test('essential schematic marks contrast with their local field in ' + theme, async ({page}) => {
    await page.addInitScript(theme => localStorage.setItem('mathplatform.motion.display',
      JSON.stringify({version: 1, theme, size: 'normal'})), theme)
    const road = await openSchematic(page, 'cyclist-pursuit')
    const paper = road.locator('g[aria-hidden=true] > rect').first()
    const axis = road.locator('.mp-plate-axis > path')
    const guide = road.locator('[data-landmark-id] > path').first()
    for (const mark of [axis, guide]) {
      expect(await strokeContrast(mark, paper)).toBeGreaterThan(4.5)
      expect(parseFloat(await mark.evaluate(el => getComputedStyle(el).strokeWidth))).toBeGreaterThanOrEqual(1.8)
    }

    const ring = await openSchematic(page, 'ring-repeated-meetings')
    const course = ring.locator('.mp-ring-course')
    expect(await strokeContrast(course, course.locator('..').locator('circle').first())).toBeGreaterThan(4.5)

    const tank = await openSchematic(page, 'tank-fill-and-drain')
    const ruler = page.getByRole('region', {name:'Управление временем'})
    await ruler.getByRole('button', {name:'Настройки времени'}).click()
    await ruler.getByRole('textbox', {name:'Точное время, мин'}).fill('4')
    await ruler.getByRole('button', {name:'Перейти', exact:true}).click()
    const field = tank.locator('.mp-flow-arrow-field').first()
    const arrow = field.locator('..').locator('path')
    expect(await strokeContrast(arrow, field)).toBeGreaterThan(4.5)
    expect(await strokeContrast(tank.locator('.mp-waterline'), tank.locator('pattern > rect'))).toBeGreaterThan(4.5)
  })
}
