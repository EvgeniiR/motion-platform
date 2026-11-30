import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'
import { DISPLAY_KEY } from '../src/display/preferences'

async function openVariant(page: Page, id: string, values: Record<string,string>, large = false) {
  const lesson = structuredClone(catalog.find(row => row.id === id)!)
  for (const parameter of lesson.parameters) {
    if (parameter.id in values) parameter.value = values[parameter.id]
  }
  if (large) lesson.scene.actors[0].name = 'Cyclist riding from the old railway station'
  await page.addInitScript(({key, doc, displayKey, large}) => {
    localStorage.setItem(key, JSON.stringify(doc))
    if (large) localStorage.setItem(displayKey, JSON.stringify({version:1, theme:'dark', size:'large'}))
  }, {key:DRAFT_STORAGE_KEY, doc:{version:2, lesson, notes:[]}, displayKey:DISPLAY_KEY, large})
  await page.goto(large ? '/motion/?lang=en' : '/motion/')
}

const qaDir = process.env.MOTION_QA_DIR

test('the raft diagram separates the head start from the remaining gap and replays its stated instant', async ({page}) => {
  await page.setViewportSize({width:1024,height:768})
  await openVariant(page, 'river-raft-meeting', {flow:'4', 'boat-start':'30'})
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  const method = proof.getByRole('button',{name:'По схеме',exact:true})
  await method.focus()
  await page.keyboard.press('Enter')
  const diagram = proof.getByRole('region',{name:'Решение по схеме'})
  const panels = diagram.getByRole('figure')
  await expect(panels).toHaveCount(2)
  await expect(panels.first()).toContainText('Плот · путь 4 × 0,5 = 2 км')
  await expect(panels.nth(1)).toContainText('Через 30 мин между ними 10 км')
  await expect(panels.nth(1).getByRole('img',{name:/Вправо/u})).toHaveCount(1)
  await expect(panels.nth(1).getByRole('img',{name:/Влево/u})).toHaveCount(1)
  await expect(proof.getByTestId('solver-answer')).toContainText(/80\s*мин/u)
  const timeline = page.getByRole('slider',{name:'Шкала времени'})
  await expect(timeline).toHaveAttribute('aria-valuetext','0 мин')
  if (qaDir) await diagram.screenshot({path:join(qaDir,'school-diagram-raft-board.png')})
  await expect(panels.first().getByRole('button',{name:/К началу этапа на сцене · 0\sмин/u})).toBeVisible()
  await panels.nth(1).getByRole('button',{name:/К началу этапа на сцене · 30\sмин/u}).click()
  await expect(timeline).toHaveAttribute('aria-valuetext','30 мин')
  await expect(page.locator('[data-proof-time="30"]')).toHaveText('Начало этапа · 30 мин')
  if (qaDir) await page.screenshot({path:join(qaDir,'school-diagram-scene-stage-start.png')})
  await proof.getByRole('button',{name:'По моментам',exact:true}).click()
  await method.click()
  await expect(timeline).toHaveAttribute('aria-valuetext','30 мин')
  await expect(method).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('button',{name:'Схема',exact:true})).toBeVisible()
  const expand = proof.getByRole('button',{name:'Развернуть разбор',exact:true})
  await expand.click()
  await expect(method).toHaveAttribute('aria-pressed','true')
  await expect(proof.getByRole('button',{name:'Вернуть обычный вид разбора',exact:true})).toBeVisible()
  const expanded = await panels.evaluateAll(figures => figures.map(figure => figure.getBoundingClientRect().top))
  expect(expanded[0]).toBe(expanded[1])
  if (qaDir) await page.screenshot({path:join(qaDir,'school-diagram-raft-expanded-board.png')})
})

test('a changed pursuit keeps its two forward arrows, exact result and long English labels on the phone', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await openVariant(page, 'cyclist-pursuit', {'marker-m':'4','second-speed':'24'}, true)
  await page.getByRole('button',{name:'Show solution',exact:true}).click()
  const proof = page.getByRole('region',{name:'Automatic solution'})
  await proof.getByRole('button',{name:'Diagram',exact:true}).click()
  const diagram = proof.getByRole('region',{name:'Diagram solution'})
  const pursuit = diagram.getByRole('figure').last()
  await expect(pursuit.getByRole('img',{name:/Rightward/u})).toHaveCount(2)
  await expect(pursuit.getByRole('button',{name:/Show scene at stage start · 20\smin/u})).toBeVisible()
  await expect(pursuit).toContainText('Cyclist riding from the old railway station')
  await expect(pursuit).toContainText('Lead at 20 min · 4 km')
  await expect(proof.getByTestId('solver-answer')).toContainText(/40\s*min/u)
  await expect(proof.getByTestId('solver-answer')).toContainText(/8\s*km/u)
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  const width = await diagram.evaluate(el => ({body:document.documentElement.scrollWidth, diagram:el.scrollWidth, client:el.clientWidth}))
  expect(width.body).toBeLessThanOrEqual(390)
  expect(width.diagram).toBeLessThanOrEqual(width.client + 1)
  if (qaDir) await diagram.screenshot({path:join(qaDir,'school-diagram-pursuit-phone.png')})
  await page.emulateMedia({forcedColors:'active'})
  const arrows = pursuit.locator('.rs-arrow svg line')
  await expect(arrows).toHaveCount(2)
  expect(await arrows.evaluateAll(lines => lines.map(line => getComputedStyle(line).strokeDasharray))).toEqual(['none','7px, 3px'])
})

test('a tank proof offers its own methods and omits the route diagram', async ({page}) => {
  await page.goto('/motion/?lesson=tank-valves')
  await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const methods = page.getByRole('group',{name:'Вид разбора',exact:true})
  await expect(methods.getByRole('button',{name:'По моментам',exact:true})).toBeVisible()
  await expect(methods.getByRole('button',{name:'По схеме',exact:true})).toHaveCount(0)
})

test('the road stages share their coordinate origin and readings with the table and graph', async ({page}) => {
  await page.setViewportSize({width:1440,height:1080})
  await openVariant(page,'road-meeting-stop',{})
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await proof.getByRole('button',{name:'Развернуть разбор',exact:true}).click()
  await proof.getByRole('button',{name:'По схеме',exact:true}).click()
  const diagram = proof.getByRole('region',{name:'Решение по схеме'})
  const origin = 'Координата x от «А», км'
  await expect(diagram.getByText(origin,{exact:true})).toBeVisible()
  const panels = diagram.getByRole('figure')
  await expect(panels.nth(1).locator('.rs-coordinate')).toHaveText(['2','4','7','10'])
  await expect(panels.nth(2).locator('.rs-coordinate')).toHaveText(['4','7'])
  await proof.getByRole('button',{name:'По моментам',exact:true}).click()
  const table = proof.getByRole('table')
  await expect(table.getByRole('columnheader',{name:origin,exact:true})).toHaveAttribute('scope','colgroup')
  await expect(table.getByRole('columnheader',{name:'Расстояние между ними, км',exact:true})).toBeVisible()
  await expect(table.locator('tr[data-time="20"] td')).toHaveText(['4','7','3'])
  await proof.getByRole('button',{name:'График',exact:true}).click()
  await expect(proof.getByText(origin,{exact:true})).toBeVisible()
  await expect(proof.locator('[data-knot-time="30"][data-position="4"]')).toBeVisible()
})


test('the paddling distance solution opens and shows its route diagram through the stop and return', async ({page}) => {
  await page.goto('/motion/?lesson=lake-paddling-distance')
  await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof.getByTestId('solver-answer')).toHaveText('13 км')
  await proof.getByRole('button',{name:'По схеме',exact:true}).click()
  const diagram = proof.getByRole('region',{name:'Решение по схеме'})
  await expect(diagram.getByRole('figure')).toHaveCount(3)
  await expect(diagram.getByRole('figure').first()).toContainText('Буй · 11 км')
  await expect(diagram.getByRole('figure').nth(1)).toContainText('Стоянка · путь 0 км')
  await expect(diagram.getByRole('figure').last()).toContainText('12 × (20 ÷ 60) = 4 км')
  await expect(diagram).toContainText('9 + 0 + 4 = 13 км')
  await expect(proof.getByTestId('solver-answer')).toHaveText('13 км')
})

test('the close meeting and turnaround marks each have a readable name in large print', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({version:1,theme:'dark',size:'large'})),DISPLAY_KEY)
  await page.goto('/motion/?lesson=practice-encounter-lookout-stop&lang=en')
  await page.getByRole('button',{name:'Open lesson',exact:true}).click()
  await page.getByRole('button',{name:'Show solution',exact:true}).click()
  const proof = page.getByRole('region',{name:'Automatic solution'})
  await proof.getByRole('button',{name:'Diagram',exact:true}).click()
  const last = proof.getByRole('figure').last()
  await expect(last).toContainText('Walker 1 at 105 min · 6 + 1 = 7 km from the start')
  await expect(last).toContainText('Start to meeting · ? km')
  const turnaround = last.getByText('Turnaround',{exact:true})
  await expect(turnaround).toBeVisible()
  const bounds = await turnaround.evaluate(label => ({
    height:label.getBoundingClientRect().height, line:parseFloat(getComputedStyle(label).lineHeight),
  }))
  expect(bounds.height).toBeLessThanOrEqual(bounds.line + 1)
  const meeting = last.getByText('x = ?', {exact:true})
  await expect(meeting).toBeVisible()
  const meetingBox = (await meeting.boundingBox())!, turnaroundBox = (await turnaround.boundingBox())!
  expect(meetingBox.y + meetingBox.height).toBeLessThanOrEqual(turnaroundBox.y)
  await expect(last.locator('.rs-coordinate')).toHaveText(['7','9'])
})

test('the two distance bands divide the route at the meeting mark in the inverse speed lesson', async ({page}) => {
  await page.goto('/motion/?lesson=fipi-mr2026-basic-20.3')
  await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  await page.getByRole('button',{name:'По схеме',exact:true}).click()
  const diagram = page.getByRole('region',{name:'Решение по схеме'})
  await expect(diagram.locator('.rs-part-key').first()).toContainText('320 − 170 = 150 км')
  await expect(diagram.locator('.rs-part-key').last()).toContainText('170 км')
  await expect(diagram).toContainText('150 ÷ 2 = 75 км/ч')
  const boundary = await diagram.locator('.rs-partition-bar i').first().evaluate(el=>el.getBoundingClientRect().right)
  const meeting = await diagram.locator('.rs-mark').filter({hasText:'Встреча'}).locator('line')
    .evaluate(el=>el.getBoundingClientRect().x)
  expect(Math.abs(meeting-boundary)).toBeLessThan(3)
})
