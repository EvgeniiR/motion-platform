import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'

const button = (page: Page, name: string) => page.getByRole('button', {name, exact:true})
const proof = (page: Page) => page.getByRole('region', {name:'Автоматический разбор'})
const qaDir = process.env.MOTION_QA_DIR

async function open(page: Page, lesson: string) {
  await page.goto('/motion/?lesson=' + lesson)
  await button(page, 'Открыть урок').click()
}

async function shot(page: Page, name: string) {
  if (!qaDir) return
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({path:join(qaDir, name + '.png'), animations:'disabled'})
}

test.use({viewport:{width:1440, height:900}})

test('the plotted rides end at their own meetings on the shared time axis', async ({page}) => {
  await open(page, 'road-training-two-meetings')
  await button(page, 'График').click()
  const graph = page.getByRole('region', {name:'График', exact:true})
  const plot = graph.getByRole('slider', {name:'График движения'})
  const planned = plot.locator('g[data-series="alternate-olya"] > path[stroke-linecap="round"]')
  const practice = plot.locator('g[data-series="actual-olya"] > path[stroke-linecap="round"]')
  await expect(planned).toHaveCount(0)
  await page.getByRole('checkbox', {name:'Показать вычисленные значения'}).check()
  await expect(graph).toContainText('План · встреча — 120 мин')
  await expect(graph).toContainText('Тренировка · встреча — 180 мин')

  const bounds = (path: SVGPathElement) => [path.getPointAtLength(0).x, path.getPointAtLength(path.getTotalLength()).x]
  const [start, end] = await practice.evaluate(bounds)
  const [, plannedEnd] = await planned.evaluate(bounds)
  expect((plannedEnd - start) / (end - start)).toBeCloseTo(2/3, 5)

  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '180')
  await expect(graph.getByRole('button', {name:/План · Оля/})).toContainText('Заезд завершён')
  await expect(graph.getByRole('button', {name:/Тренировка · Оля/})).toContainText('48 км')
  await shot(page, 'meeting-graph-ends')

  await button(page, 'Таблица').click()
  const table = page.getByRole('region', {name:'Таблица', exact:true})
  await expect(table.locator('tr[data-time="120"] [data-series="alternate-olya"]')).toHaveText('34')
  await expect(table.locator('tr[data-time="180"] [data-series="alternate-olya"]')).toHaveText('Заезд завершён')
  await expect(table.locator('tr[data-time="180"] [data-series="actual-olya"]')).toHaveText('48')
})

test('the rollers’ head start and first overtake seek distinct exact frames', async ({page}) => {
  await open(page, 'ege-ring-observed-overtakes-01')
  await button(page, 'Настроить сцену').click()
  const editor = page.getByRole('dialog', {name:'Настроить сцену'})
  await editor.getByRole('button', {name:'Сравнить с условием по данным сцены'}).click()
  const generated = editor.getByRole('region', {name:'Предпросмотр условия'})
  await expect(generated).toContainText('через 4 мин после своего старта')
  await expect(generated).toContainText('Следующий обгон происходит ещё через 6 мин')
  await expect(generated).not.toContainText(/По условию|160\s*м\/мин/u)
  await editor.getByRole('button', {name:'Отмена',exact:true}).click()
  await button(page, 'Разобрать задачу').click()
  const readings = page.getByRole('table', {name:'Координаты и скорости участников'})
  const positions = readings.locator('tr[data-position]')
  const expectPositions = async (values: string[]) => expect.poll(() => positions.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-position')))).toEqual(values)

  await proof(page).getByRole('article', {name:'Шаг 2', exact:true}).getByRole('button', {
    name:'Показать на сцене · 4 мин · Старт второго участника',
  }).click()
  await expectPositions(['320','0'])
  await shot(page, 'rollers-head-start')

  await proof(page).getByRole('article', {name:'Шаг 1', exact:true}).getByRole('button', {
    name:'Показать на сцене · 8 мин · Первый обгон',
  }).click()
  await expectPositions(['640','640'])
  await shot(page, 'rollers-first-overtake')
})

test('playback identifies the real second and clock views identify angular quantities', async ({page}) => {
  await open(page, 'train-bridge')
  await expect(page.locator('.mt-speed span')).toHaveText('За 1 с показа')
  const playback = page.getByRole('combobox', {name:'Секунд сцены за секунду показа'})
  await expect(playback.locator('option:checked')).toHaveText('3 с')
  await shot(page, 'train-playback-pace')

  await open(page, 'clock-hands')
  await expect(page.getByRole('table', {name:'Показания стрелок'}))
    .toHaveAccessibleDescription('Ноль у отметки 12. Положительное направление — по часовой стрелке.')
  await button(page, 'Измерить угол').click()
  await expect(page.getByTestId('clock-angle')).toHaveText('Меньший угол90°')
  await shot(page, 'clock-origin-angle')
  await button(page, 'График').click()
  const graph = page.getByRole('region', {name:'График', exact:true})
  const metric = graph.getByRole('combobox', {name:'Измеряемая величина'})
  await expect(graph).toContainText('От отметки 12 по часовой стрелке, с учётом полных оборотов.')
  await shot(page, 'clock-position')
  await metric.selectOption('distance')
  await expect(graph).toContainText('Суммарный угол, пройденный стрелкой с начала отсчёта.')
  await shot(page, 'clock-distance')
  await metric.selectOption('rate')
  await expect(graph).toContainText('По часовой стрелке — плюс.')
})
