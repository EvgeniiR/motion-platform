import { expect, test, type Page } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import type { Lesson } from '../src/domain/model'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

function lesson(id: string) {
  return structuredClone(catalog.find(item => item.id === id)!)
}

async function open(page: Page, source: Lesson) {
  await page.addInitScript(({key, lesson}) => {
    localStorage.setItem(key, JSON.stringify({version: 2, lesson, notes: []}))
  }, {key: DRAFT_STORAGE_KEY, lesson: source})
  await page.goto('/motion/')
}

async function seek(page: Page, time: string) {
  const ruler = page.getByRole('region', {name:'Управление временем'})
  const toggle = ruler.getByRole('button', {name:'Настройки времени'})
  const input = ruler.getByRole('textbox', {name:'Точное время, мин'})
  if (!await input.isVisible()) await toggle.click()
  await input.fill(time)
  await ruler.getByRole('button', {name:'Перейти',exact:true}).click()
  await toggle.click()
}

test('boat and raft compare both frames before departure, in motion and at a shared coordinate', async ({page}) => {
  await open(page, lesson('river-raft-meeting'))
  await page.getByRole('button',{name:'Скорости',exact:true}).click()
  const scene = page.getByTestId('scene-view')
  const boat = scene.locator('[data-actor-id="boat"]')
  const raft = scene.locator('[data-actor-id="raft"]')
  await expect(boat).toContainText('Ждёт старта')
  await expect(scene.locator('[data-scene-actor="boat"] [data-shore-direction]')).toHaveCount(0)
  await expect(scene.locator('[data-scene-actor="raft"] [data-shore-direction]')).toHaveAttribute('data-shore-direction','1')
  await expect(boat.locator('.mp-water-cell strong')).toHaveText(['—','+3','0'])
  await expect(raft).toContainText('Дрейфует')
  await expect(raft.locator('.mp-water-cell strong')).toHaveText(['0','+3','+3'])
  await seek(page, '20')
  await expect(boat.locator('.mp-water-cell strong')).toHaveText(['−12','+3','−9'])
  await seek(page, '75')
  await expect(boat).toHaveAttribute('data-position','15/4')
  await expect(raft).toHaveAttribute('data-position','15/4')
  await boat.getByRole('button',{name:'Настройки · Катер'}).click()
  await expect(page.getByRole('dialog', {name:'Настроить сцену'})).toBeVisible()
})

test('the raft proof uses closing speeds while scene, graph and table show signed shore velocities', async ({page}) => {
  await open(page, lesson('river-raft-meeting'))
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof.getByText(/сближаются со скоростью 3 км\/ч/)).toBeVisible()
  await expect(proof.getByText(/сближаются со скоростью 9 \+ 3 = 12 км\/ч/)).toBeVisible()
  await seek(page, '20')
  await expect(page.getByTestId('scene-view').locator('[data-actor-id="boat"]')).toContainText('← 9 км/ч')
  await proof.getByRole('button',{name:'Скрыть',exact:true}).click()
  for (const tab of ['График', 'Таблица']) {
    await page.getByRole('button',{name:tab,exact:true}).click()
    const view = page.getByRole('region',{name:tab,exact:true})
    await view.getByRole('combobox',{name:'Измеряемая величина'}).selectOption({label:'Скорость со знаком'})
    await expect(view.locator('.mv-reading[data-series="boat"]')).toContainText(/[−-]9 км\/ч/)
    if (tab === 'Таблица') await expect(view.locator('tr[data-time="20"] td[data-series="boat"]')).toHaveAttribute('title','-9')
  }
})

test('adverse current, mooring and reversal keep the hull and velocities in the same frame', async ({page}) => {
  const source = lesson('river-raft-meeting')
  source.scene.current = '-7'
  source.scene.actors[1].stages = [
    {id:'tied',start:{kind:'time',minutes:'0'},rate:'0',docked:true},
    {id:'push',start:{kind:'time',minutes:'2'},rate:'5'},
    {id:'turn',start:{kind:'time',minutes:'3'},rate:'-2'},
    {id:'hold',start:{kind:'time',minutes:'4'},rate:'7'},
  ]
  await open(page, source)
  await page.getByRole('button',{name:'Скорости',exact:true}).click()
  const scene = page.getByTestId('scene-view')
  const boat = scene.locator('[data-actor-id="boat"]')
  const hull = scene.locator('[data-scene-actor="boat"]')
  await expect(scene.locator('[data-current]')).toHaveText('← Течение')
  await expect(boat).toContainText('У причала')
  await expect(boat.locator('.mp-water-cell strong')).toHaveText(['+7','−7','0'])
  await expect(hull.locator('[data-mooring]')).toBeVisible()
  await expect(hull.locator('[data-shore-direction]')).toHaveCount(0)
  await seek(page,'2')
  await expect(hull.locator('[data-mooring]')).toHaveCount(0)
  await expect(boat.locator('.mp-water-cell strong')).toHaveText(['+5','−7','−2'])
  await expect(hull.locator('g[transform="scale(0.87 .87)"]')).toBeVisible()
  await expect(hull.locator('[data-shore-direction]')).toHaveAttribute('data-shore-direction','-1')
  await expect(hull.locator('[data-water-motion]')).toHaveText('Курс → · ход ←')
  await seek(page,'3')
  await expect(boat.locator('.mp-water-cell strong')).toHaveText(['−2','−7','−9'])
  await expect(hull.locator('g[transform="scale(-0.87 .87)"]')).toBeVisible()
  await seek(page,'4')
  await expect(hull.locator('[data-water-motion]')).toHaveText('Курс → · на месте')
  await expect(hull.locator('[data-shore-direction]')).toHaveCount(0)
})

test('the tank spills exactly at capacity, spills again during reverse playback and has no dry discharge', async ({page}) => {
  await open(page, lesson('tank-fill-and-drain'))
  const scene = page.getByTestId('scene-view')
  const balance = scene.getByRole('group',{name:'Расход воды в баке'})
  const spill = scene.locator('[data-overflow]')
  await seek(page,'2')
  await expect(scene).toHaveAttribute('data-stock','32')
  await expect(balance).toHaveText('Скорость изменения объёма +8 л/мин')
  await expect(spill).toHaveCount(0)
  await seek(page,'3')
  await expect(scene).toHaveAttribute('data-stock','40')
  await expect(balance).toHaveText('Скорость изменения объёма 0 л/минПерелив 8 л/мин')
  await expect(spill).toBeVisible()
  await seek(page,'5')
  await expect(scene).toHaveAttribute('data-stock','40')
  await expect(balance).toHaveText('Скорость изменения объёма −5 л/мин')
  await expect(spill).toHaveCount(0)
  await page.getByRole('button',{name:'Показать в обратном порядке'}).click()
  await expect(spill).toBeVisible()
  await page.getByRole('button',{name:'Пауза',exact:true}).click()
  await seek(page,'13')
  await expect(scene).toHaveAttribute('data-stock','0')
  await expect(balance).toHaveText('Скорость изменения объёма 0 л/минБак пуст')
  await expect(scene.locator('[data-actor-id="outlet"]')).toContainText('кран открыт')
  await expect(scene.locator('[data-flow-direction]')).toHaveCount(0)
  await expect(scene.locator('[data-tank-water], .mp-waterline')).toHaveCount(0)
})

test('a hidden current needs an explicit trial or a scene proved from observations', async ({page}) => {
  const source = lesson('river-raft-meeting')
  source.parameters[0].given = false
  source.parameters[0].value = '8'
  await open(page, source)
  const toggle = page.getByRole('button',{name:'Скорости',exact:true})
  await expect(toggle).toHaveCount(0)
  await page.getByRole('button',{name:'Показать пробную сцену'}).click()
  await toggle.click()
  await expect(page.locator('[data-scene-basis="trial"] [data-current]')).toHaveAttribute('data-current','8')
  source.observations = [{id:'drift',quantity:{kind:'position',actorId:'raft'},minutes:'60',value:'3'}]
  await open(page, source)
  await page.getByRole('button',{name:'Скорости',exact:true}).click()
  await expect(page.locator('[data-scene-basis="absolute"] [data-current]')).toHaveAttribute('data-current','3')
})
