import { expect, test, type Locator, type Page } from '@playwright/test'
import { join } from 'node:path'

async function openBuiltIn(page: Page, title: string) {
  await page.goto('/motion/')
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click()
  const library = page.getByRole('dialog', { name: 'Библиотека уроков' })
  await library.getByRole('button', { name: title, exact: true }).click()
  await library.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

async function capture(page: Page, subject: Locator, name: string) {
  const directory = process.env.MOTION_QA_DIR
  if (directory) {
    await subject.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(directory, name + '.png'), animations: 'disabled' })
  }
}

test.use({ viewport: { width: 1440, height: 900 } })

test('an edited work equality changes the positive solution independently of the illustration', async ({ page }) => {
  await openBuiltIn(page, 'Время самостоятельной работы')
  const scene = page.getByTestId('scene-view')
  const answer = page.getByTestId('solver-answer')
  await expect(scene).toBeHidden()
  await page.getByRole('button', { name: 'Решение', exact: true }).click()
  const analysis = page.locator('section.wb-analysis')
  await expect(answer).toBeHidden()
  await analysis.getByRole('button', { name: 'Показать разбор', exact: true }).click()
  await expect(answer).toContainText(/\b10\s*ч/u)
  await expect(analysis).toContainText('Дискриминант')
  await expect(analysis).toContainText(/[-−]3/u)
  await capture(page, answer, 'inverse-work-proof')

  await page.getByRole('button', { name: 'Настроить сцену', exact: true }).click()
  const editor = page.getByRole('dialog')
  await editor.getByRole('button', { name: 'Равенства', exact: true }).click()
  const right = editor.getByRole('group', { name: 'Правая часть', exact: true })
  await right.getByRole('combobox', { name: 'Источник · Правая часть', exact: true }).selectOption('formula')
  await right.getByRole('combobox', { name: 'Действие', exact: true }).selectOption('mul')
  await right.getByRole('textbox', { name: 'Второе значение', exact: true }).fill('7/10')
  await capture(page, right, 'inverse-edited-equality')
  await editor.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(editor).toBeHidden()
  await expect(answer).toBeHidden()
  await page.getByRole('button', { name: 'Показать пробную сцену', exact: true }).click()
  await expect(page.getByTestId('illustration-mismatch')).toBeVisible()

  // In six hours the two workers now complete 7/10 of the order.
  // 6 × (1/15 + 1/20) = 7/10, while the scene still samples 10 hours.
  await analysis.getByRole('button', { name: 'Показать ответ', exact: true }).click()
  await expect(answer).toContainText(/\b15\s*ч/u)
})

test('the tank derivation exposes table and graph only on request', async ({ page }) => {
  await openBuiltIn(page, 'Наполнение бака')
  await page.getByRole('button', { name: 'Решение', exact: true }).click()
  const analysis = page.locator('section.wb-analysis')
  const table = page.getByRole('table', { name: 'Табличное решение' })
  const graph = page.getByRole('img', { name: 'Графическое решение' })
  const answer = page.getByTestId('solver-answer')
  await expect(answer).toBeHidden()
  await expect(table).toBeHidden()
  await expect(graph).toBeHidden()
  await analysis.getByRole('button', { name: 'Показать разбор', exact: true }).click()
  const methods = analysis.getByRole('group', { name: 'Способ решения' })
  await methods.getByRole('button', { name: 'Таблица', exact: true }).click()
  await expect(table.getByRole('row').last()).toHaveAttribute('data-time', '15/2')
  await expect(table.getByRole('row').last().getByRole('cell').first()).toHaveText('60')
  await expect(graph).toBeHidden()
  await capture(page, table, 'tank-table-proof')

  await methods.getByRole('button', { name: 'График', exact: true }).click()
  await expect(table).toBeHidden()
  await expect(graph).toBeVisible()
  await capture(page, graph, 'tank-graphic-proof')
  await analysis.getByRole('button', { name: 'Перейти к ответу на шкале', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Управление временем' }).getByRole('slider', { name: 'Шкала времени', exact: true }))
    .toHaveAttribute('aria-valuetext', '7,5 мин')

  await analysis.getByRole('button', { name: 'Скрыть', exact: true }).click()
  await expect(answer).toBeHidden()
  await expect(table).toBeHidden()
  await expect(graph).toBeHidden()
})
