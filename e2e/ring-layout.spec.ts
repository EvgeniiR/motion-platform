import { expect, test } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DISPLAY_KEY } from '../src/display/preferences'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

test('largest tablet view keeps the starting riders, plaque and readings visible in both modes', async ({ page }) => {
  await page.setViewportSize({width:1024, height:768})
  const example = catalog.find(lesson => lesson.id === 'track-lap')!
  const lesson = {...example, parameters:example.parameters.map(p => ({...p, given:true}))}
  await page.addInitScript(({lesson, draft, display}) => {
    localStorage.setItem(draft, JSON.stringify({version:2, lesson, notes:[]}))
    localStorage.setItem(display, JSON.stringify({version:1, theme:'dark', size:'large'}))
  }, {lesson, draft:DRAFT_STORAGE_KEY, display:DISPLAY_KEY})
  await page.goto('/motion/')
  const scene = page.getByTestId('scene-view')
  for (const [label, mode] of [['Иллюстрация','illustrated'], ['Схема','schematic']]) {
    await page.getByRole('button', {name:label, exact:true}).click()
    await expect(scene).toHaveAttribute('data-mode', mode)
    const table = scene.getByRole('table', {name:'Показания участников'})
    for (const actor of lesson.scene.actors) {
      await expect(table.getByRole('rowheader', {name:'Выбрать: ' + actor.name})).toBeVisible()
      await expect(scene.locator('[data-scene-actor="' + actor.id + '"]')).toBeInViewport()
    }
    await expect.poll(async () => scene.evaluate(el => {
      const svg = el.querySelector('svg.mp-scene-plate')!
      const picture = svg.getBoundingClientRect()
      const plaque = [...svg.querySelectorAll('.mp-plate-mark')].find(g => g.textContent?.includes('А · 0 км'))!
      const stripe = svg.querySelector('[data-track-start]')!.getBoundingClientRect()
      const box = plaque.getBoundingClientRect()
      const rim = svg.querySelector('circle[r="117"]')!.getBoundingClientRect()
      const localNames = [...el.querySelectorAll('[data-local-label]')]
      const hitNamesFit = localNames.every(label => {
        const name = label.querySelector('.mp-racer-name')!
        return name.clientWidth >= name.scrollWidth
      })
      return picture.width >= innerWidth / 2 && rim.width >= 325 && localNames.length === 2 && hitNamesFit
        && (stripe.left - box.right > 5 || box.left - stripe.right > 5 || stripe.top - box.bottom > 5)
    })).toBe(true)
  }
})

test('at a relative encounter both lane glyphs point to the same measured track position', async ({page}) => {
  await page.setViewportSize({width:1366, height:768})
  await page.goto('/motion/?lesson=track-lap')
  await page.getByRole('dialog').getByRole('button', {name:'Открыть урок', exact:true}).click()
  const plate = page.getByTestId('scene-plate')
  await expect(plate.locator('[data-ring-surface]')).toHaveAttribute('data-ring-surface','asphalt')
  await expect(plate.locator('[data-local-label="first"]')).toContainText('0 км/ч')
  await expect(plate.locator('[data-local-label="second"]')).toContainText('+21 км/ч')
  for (const [id, actor, name] of [['a','first','А · 0 км'], ['b','second','Б · 7 км']]) {
    const mark = plate.locator('[data-ring-mark="departure-'+id+'"]')
    await expect(mark).toContainText(name)
    const gap = await mark.evaluate((node, actor) => {
      const actorPin = document.querySelector<SVGGElement>('[data-scene-actor="'+actor+'"] [data-ring-position]')!
      const path = node.querySelector('path')!
      const a = new DOMPoint().matrixTransform(actorPin.getScreenCTM()!)
      const b = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!)
      return Math.hypot(a.x-b.x, a.y-b.y)
    }, actor)
    expect(gap).toBeLessThan(.1)
  }
  const transport = page.getByRole('region',{name:'Управление временем'})
  await transport.getByRole('button',{name:'Настройки времени'}).click()
  const seek = async (time: string) => {
    await transport.getByRole('textbox',{name:'Точное время, мин'}).fill(time)
    await transport.getByRole('button',{name:'Перейти',exact:true}).click()
  }
  await seek('19,99')
  await expect(plate.locator('[data-ring-mark^="departure-"]')).toHaveCount(0)
  await expect(plate.locator('[data-ring-meeting]')).toHaveCount(0)
  await seek('20')
  await expect(plate.locator('[data-ring-meeting="0"]')).toHaveCount(1)
  await expect(plate.locator('.mp-track-length')).toHaveText('0 км')
  for (const mode of ['Иллюстрация','Схема']) {
    await page.getByRole('button', {name:mode, exact:true}).click()
    const pinDistance = await plate.evaluate(svg => {
      const centers = [...svg.querySelectorAll<SVGGElement>('[data-ring-position], [data-ring-meeting]')]
        .map(el => new DOMPoint().matrixTransform(el.getScreenCTM()!))
      return centers.map(p => Math.hypot(p.x-centers[0].x,p.y-centers[0].y))
    })
    expect(pinDistance).toHaveLength(3)
    for (const distance of pinDistance) expect(distance).toBeLessThan(.1)
    await expect(plate.locator('[data-ring-direction]')).toHaveCount(1)
  }
})

test('compact ring separates runners and their speeds at encounters around the circuit', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await page.goto('/motion/?lesson=ring-repeated-meetings')
  await page.getByRole('dialog').getByRole('button', {name:'Открыть урок',exact:true}).click()
  const scene = page.getByTestId('scene-view')
  const plate = scene.getByTestId('scene-plate')
  const transport = page.getByRole('region',{name:'Управление временем'})
  await transport.getByRole('button',{name:'Настройки времени'}).click()
  for (const [time, coordinate] of [['0','0'], ['3','450'], ['6','150']]) {
    await transport.getByRole('textbox',{name:'Точное время, мин'}).fill(time)
    await transport.getByRole('button',{name:'Перейти',exact:true}).click()
    await expect(plate.locator('[data-ring-meeting]')).toHaveAttribute('data-ring-meeting',coordinate)
    for (const mode of ['Иллюстрация','Схема']) {
      await page.getByRole('button',{name:mode,exact:true}).click()
      await expect(scene.locator('[data-local-label="first"]')).toContainText('+150 м/мин')
      await expect(scene.locator('[data-local-label="second"]')).toContainText('100 м/мин')
      const geometry = await scene.evaluate(root => {
        const svg = root.querySelector('svg.mp-scene-plate')!
        const actorBoxes = [...svg.querySelectorAll('[data-ring-body]')].map(node => node.getBoundingClientRect())
        const [a,b] = actorBoxes
        const gap = Math.max(b.left-a.right, a.left-b.right, b.top-a.bottom, a.top-b.bottom)
        const labels = root.querySelector('.mp-ring-roster')!.getBoundingClientRect()
        const heading = svg.querySelector('.mp-track-caption')!.getBoundingClientRect()
        return {gap, labelClearance:heading.top-labels.bottom}
      })
      expect(geometry.gap).toBeGreaterThan(4)
      expect(geometry.labelClearance).toBeGreaterThan(15)
    }
  }
})
