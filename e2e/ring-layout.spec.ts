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
    const table = scene.getByRole('table', {name:'Координаты и скорости участников'})
    for (const actor of lesson.scene.actors) {
      await expect(table.getByRole('rowheader', {name:'Настройки · ' + actor.name})).toBeVisible()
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
  const scene = page.getByTestId('scene-view')
  for (const [actor, rate] of [['first', '0 км/ч'], ['second', '+21 км/ч']]) {
    const label = scene.locator('[data-local-label="' + actor + '"]')
    await expect(label).toContainText(rate)
    await expect(label).toBeInViewport({ratio:1})
  }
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
    if (mode === 'Иллюстрация') {
      const cars = await plate.locator('[data-figure="car"]').evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect()
        return {x:rect.left + rect.width/2, y:rect.top + rect.height/2, height:rect.height}
      }))
      expect(cars).toHaveLength(2)
      expect(Math.abs(cars[0].x-cars[1].x)).toBeLessThan(1)
      expect(cars[0].y-cars[1].y).toBeGreaterThan(cars[0].height)
    } else {
      await expect(plate.locator('[data-ring-body]')).toHaveCount(0)
      await expect(plate.locator('[data-joint-actor="first"] circle')).toBeVisible()
      await expect(plate.locator('[data-joint-actor="second"] path')).toBeVisible()
    }
  }
})

test('on a dark phone each exact encounter reads at one angle around the circuit', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  const source = catalog.find(lesson => lesson.id === 'ring-repeated-meetings')!
  const lesson = {...source, scene:{...source.scene, extent:'600',
    actors:source.scene.actors.map((actor,i) => ({...actor,
      stages:actor.stages.map(stage => ({...stage, rate:i === 0 ? '150' : '-450'}))}))}}
  await page.addInitScript(({lesson, draft, display}) => {
    localStorage.setItem(draft, JSON.stringify({version:2, lesson, notes:[]}))
    localStorage.setItem(display, JSON.stringify({version:1, theme:'dark', size:'normal'}))
  }, {lesson, draft:DRAFT_STORAGE_KEY, display:DISPLAY_KEY})
  await page.goto('/motion/')
  const scene = page.getByTestId('scene-view')
  const plate = scene.getByTestId('scene-plate')
  const transport = page.getByRole('region',{name:'Управление временем'})
  await transport.getByRole('button',{name:'Настройки времени'}).click()
  const seek = async (time:string) => {
    await transport.getByRole('textbox',{name:'Точное время, мин'}).fill(time)
    await transport.getByRole('button',{name:'Перейти',exact:true}).click()
  }
  for (const [time, coordinate] of [['0','0'], ['1','150'], ['2','300'], ['3','450']]) {
    await seek(time)
    const marker = plate.locator('[data-ring-meeting]')
    await expect(marker).toHaveAttribute('data-ring-meeting',coordinate)
    for (const mode of ['Иллюстрация','Схема']) {
      await page.getByRole('button',{name:mode,exact:true}).click()
      await expect(scene.locator('[data-local-label="first"]')).toContainText('+150 м/мин')
      await expect(scene.locator('[data-local-label="second"]')).toContainText('450 м/мин')
      const labelClearance = await scene.evaluate(node => {
        const roster = node.querySelector('.mp-ring-roster')!.getBoundingClientRect()
        const heading = node.querySelector('.mp-track-caption')!.getBoundingClientRect()
        return heading.top-roster.bottom
      })
      expect(labelClearance).toBeGreaterThan(15)
      const illustrated = mode === 'Иллюстрация'
      const glyphs = illustrated ? plate.locator('[data-ring-body] [data-figure]') : marker.locator('[data-joint-actor] > :is(circle,path)')
      const boxes = await glyphs.evaluateAll(nodes => nodes.map(node => {
        const r = node.getBoundingClientRect()
        return {x:r.left+r.width/2, y:r.top+r.height/2, width:r.width, height:r.height}
      }))
      expect(boxes).toHaveLength(2)
      const pin = await marker.evaluate(node => {
        const point = new DOMPoint().matrixTransform((node as SVGGElement).getScreenCTM()!)
        return {x:point.x, y:point.y}
      })
      const onVertical = coordinate === '0' || coordinate === '300'
      const along = onVertical ? 'x' : 'y'
      const across = onVertical ? 'y' : 'x'
      for (const box of boxes) {
        expect(Math.abs(box[along]-pin[along])).toBeLessThan(2)
        expect(Math.min(box.width,box.height)).toBeGreaterThan(8)
      }
      if (illustrated) {
        const span = onVertical ? 'height' : 'width'
        const distance = Math.abs(boxes[0][across]-boxes[1][across])
        expect(distance - (boxes[0][span]+boxes[1][span])/2).toBeGreaterThan(3)
      } else {
        for (const box of boxes) expect(Math.abs(box[across]-pin[across])).toBeLessThan(.2)
        expect(boxes[0].width).toBeGreaterThan(2*boxes[1].width)
        await expect(plate.locator('[data-ring-body]')).toHaveCount(0)
      }
    }
  }
  for (const time of ['0,99','1,01']) {
    await seek(time)
    await expect(plate.locator('[data-ring-meeting]')).toHaveCount(0)
    await expect(plate.locator('[data-ring-body]')).toHaveCount(2)
    await expect(plate.locator('[data-ring-position] > :is(circle,path)')).toHaveCount(2)
  }
})
