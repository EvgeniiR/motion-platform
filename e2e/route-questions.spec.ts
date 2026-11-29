import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'

async function openReadyTask(page: Page, id: string, title: string) {
  await page.goto('/motion/?lesson=' + id)
  const handout = page.getByRole('dialog', { name: 'Предпросмотр урока' })
  await expect(handout.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await handout.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await expect(handout).toBeHidden()
}

async function editQuestion(page: Page) {
  await page.getByRole('button', { name: 'Настроить сцену', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Настроить сцену' })
  await dialog.getByRole('button', { name: 'Вопрос', exact: true }).click()
  return dialog
}

async function showAnswer(page: Page, answer: string) {
  await page.getByRole('button', { name: 'Решение', exact: true }).click()
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click()
  await expect(page.getByTestId('solver-answer')).toContainText(answer)
}

async function screenshot(page: Page, name: string) {
  if (process.env.MOTION_QA_DIR) {
    await page.screenshot({ path: join(process.env.MOTION_QA_DIR, name + '.png'), animations: 'disabled' })
  }
}

test.use({ viewport: { width: 1440, height: 900 } })

test('a teacher can change a bound arrival into a return or cumulative path', async ({page}) => {
  await openReadyTask(page, 'road-second-checkpoint', 'Второй проезд у контрольного пункта')
  const statement = page.getByTestId('statement')
  await expect(statement).toContainText('во второй раз достигнет отметки «Контрольный пункт»')
  await showAnswer(page, '48 мин от начала')
  await page.getByRole('button', {name: 'Условие', exact: true}).click()
  await page.getByRole('button', {name: 'Редактировать условие', exact: true}).click()
  const author = page.getByRole('dialog', {name: 'Редактировать условие'})
  const prose = author.getByRole('textbox', {name: 'Текст условия'})
  await prose.focus()
  await prose.press('Control+Home')
  await page.keyboard.insertText('Начертите прямую. ')
  await author.getByRole('button', {name: 'Применить', exact: true}).click()
  const dialog = await editQuestion(page)
  const kind = dialog.getByRole('combobox', {name: 'Что найти'})
  await dialog.getByRole('combobox', {name: 'Отметка прибытия'}).selectOption('camp')
  await dialog.getByRole('spinbutton', {name: 'Номер события'}).fill('1')
  await dialog.getByRole('textbox', {name: 'Искать строго после момента, мин'}).fill('15')
  await screenshot(page, 'route-arrival-authoring')
  const apply = dialog.getByRole('button', {name: 'Применить', exact: true})
  await apply.click()
  await expect(statement).toContainText('впервые вернётся к отметке «Лагерь»')
  await expect(statement).toContainText('строго после момента 15 мин')
  await expect(statement).toContainText('Начертите прямую.')
  await page.reload()
  await expect(statement).toContainText('вернётся к отметке «Лагерь»')
  await showAnswer(page, '60 мин от начала')
  await editQuestion(page)
  await kind.selectOption('distance')
  await dialog.getByRole('textbox', {name: 'Момент, мин', exact: true}).fill('60')
  await apply.click()
  await page.getByRole('button', {name: 'Условие', exact: true}).click()
  await expect(statement).toContainText('Какой путь пройдёт')
  await expect(statement).toContainText('Начертите прямую.')
  await showAnswer(page, '10000 м')
})

test('an average-speed interval can end at an editable stage and include the rest', async ({page}) => {
  await openReadyTask(page, 'road-second-checkpoint', 'Второй проезд у контрольного пункта')
  const dialog = await editQuestion(page)
  await dialog.getByRole('combobox', {name:'Что найти'}).selectOption('averageSpeed')
  await dialog.getByRole('textbox', {name:'Начало промежутка, мин'}).fill('15')
  await dialog.getByRole('combobox', {name:'Считать до'}).selectOption('return')
  await dialog.getByRole('button', {name:'Применить', exact:true}).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  const statement = page.getByTestId('statement')
  await expect(statement).toContainText('среднюю скорость')
  await expect(statement).toContainText('с момента 15 мин до начала этапа 3')
  await showAnswer(page, '80 м/мин')
  await page.getByRole('button', {name:'Показать разбор', exact:true}).click()
  const reader = page.getByRole('region', {name:'Автоматический разбор'})
  await reader.getByRole('button', {name:'График', exact:true}).click()
  const plot = reader.getByRole('img', {name:'Графическое решение'})
  await expect(plot.getByLabel('Средняя скорость за промежуток')).toBeVisible()
  await expect(plot.locator('[data-knot-time="15"]')).toHaveCount(1)
  await expect(plot.locator('[data-knot-time="40"]')).toHaveCount(1)
})

test('a positive gap and separation at an instant are editable with an unknown walking speed', async ({page}) => {
  await openReadyTask(page, 'road-walking-gap', 'Разрыв между пешеходами')
  await expect(page.getByTestId('statement')).toContainText('будет равно 450 м')
  await showAnswer(page, '12 мин от начала')
  await page.getByRole('banner').getByRole('button', {name: 'Вид', exact: true}).click()
  const preferences = page.getByRole('dialog', {name: 'Вид', exact: true})
  await preferences.getByRole('radio', {name: 'Тёмная'}).check()
  await page.keyboard.press('Escape')
  const dialog = await editQuestion(page)
  const gap = dialog.getByRole('textbox', {name: 'Заданное расстояние, м'})
  await gap.fill('750')
  await screenshot(page, 'route-separation-target-dark')
  const apply = dialog.getByRole('button', { name: 'Применить', exact: true })
  await apply.click()
  await showAnswer(page, '20 мин от начала')
  await editQuestion(page)
  await dialog.getByRole('combobox', { name: 'Что найти' }).selectOption('separation')
  await dialog.getByRole('textbox', {name: 'Момент, мин', exact: true}).fill('8')
  await apply.click()
  await page.getByRole('button', {name: 'Условие', exact: true}).click()
  await expect(page.getByTestId('statement')).toContainText('через 8 мин')
  await showAnswer(page, '0,3 км')
})

test('a staged pursuit can be given an arrival or a separation target from the ordinary question choices', async ({page}) => {
  await page.goto('/motion/')
  const dialog = await editQuestion(page)
  const kind = dialog.getByRole('combobox', {name: 'Что найти'})
  await kind.selectOption('arrival')
  await expect(dialog.getByRole('combobox', {name: 'Участник', exact: true})).toHaveValue('first')
  await expect(dialog.getByRole('combobox', {name: 'Отметка прибытия'})).toHaveValue('m')
  const apply = dialog.getByRole('button', {name: 'Применить', exact: true})
  await apply.click()
  await showAnswer(page, '30 мин от начала')
  await editQuestion(page)
  await kind.selectOption('firstCoincidence')
  await dialog.getByRole('textbox', {name: 'Расстояние между участниками, км'}).fill('3')
  await dialog.getByRole('textbox', {name: 'Искать строго после момента, мин'}).fill('15')
  await apply.click()
  await showAnswer(page, '60 мин от начала')
})

test.describe('route questions on a touch screen', () => {
  test.use({viewport: {width: 390, height: 844}, hasTouch: true})

  test('a teacher can select a distance question and apply it', async ({page}) => {
    await openReadyTask(page, 'lake-paddling-distance', 'Путь байдарки с остановкой у буя')
    await page.getByRole('button', { name: 'Настроить сцену', exact: true }).tap()
    const dialog = page.getByRole('dialog', {name: 'Настроить сцену'})
    await dialog.getByRole('combobox', {name: 'Раздел настройки'}).selectOption('Вопрос')
    await expect(dialog.getByRole('combobox', {name: 'Что найти'})).toHaveValue('distance')
    await dialog.getByRole('textbox', {name: 'Время измерения пути, мин'}).fill('90')
    await screenshot(page, 'route-distance-authoring-phone')
    await dialog.getByRole('button', {name: 'Применить', exact: true}).tap()
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('statement')).toContainText('до момента 90 мин')
    await showAnswer(page, '12 км')
  })
})
