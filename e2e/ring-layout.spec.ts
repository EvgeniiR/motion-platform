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
      const localNames = [...svg.querySelectorAll('[data-local-label]')]
      const hitNamesFit = localNames.every(label => {
        const name = label.querySelector('.mp-racer-name')!
        return name.clientWidth >= name.scrollWidth
      })
      return picture.width >= innerWidth / 2 && rim.width >= 325 && localNames.length === 2 && hitNamesFit
        && (stripe.left - box.right > 5 || box.left - stripe.right > 5 || stripe.top - box.bottom > 5)
    })).toBe(true)
  }
})
