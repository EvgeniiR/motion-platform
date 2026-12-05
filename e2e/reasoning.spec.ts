import { expect, test, type Locator, type Page } from '@playwright/test'
import { join } from 'node:path'

async function openBuiltIn(page: Page, title: string) {
  await page.goto('/motion/')
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click()
  const library = page.getByRole('dialog', { name: 'Библиотека' })
  await library.getByRole('button', { name: title, exact: true }).click()
  await library.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

async function capture(page: Page, subject: Locator, name: string) {
  const directory = process.env.MOTION_QA_DIR
  if (directory) {
    await subject.evaluate(element => element.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: join(directory, name + '.png'), animations: 'disabled' })
  }
}

test.use({ viewport: { width: 1440, height: 900 } })

test('an edited work equality changes the positive solution independently of the illustration', async ({ page }) => {
  await openBuiltIn(page, 'За сколько времени Алексей выполнит заказ один?')
  const scene = page.getByTestId('scene-view')
  const answer = page.getByTestId('solver-answer')
  const namedDuration = page.getByRole('region', { name: 'Величины задачи' })
    .getByRole('button', { name: /t — Алексей · время на весь заказ/u })
  await expect(namedDuration).toContainText('Неизвестно')
  await capture(page, namedDuration, 'w6-inverse-quantity-projection')
  await expect(page.locator('[data-scene-basis="absolute"]')).toBeVisible()
  await expect(scene.locator('[data-actor-id="alex"]')).toHaveAttribute('data-rate', '1/10')
  await expect(scene.locator('[data-actor-id="nina"]')).toHaveAttribute('data-rate', '1/15')
  await page.getByRole('button', { name: 'Решение', exact: true }).click()
  const analysis = page.locator('section.wb-analysis')
  await expect(answer).toBeHidden()
  await analysis.getByRole('button', { name: 'Показать разбор', exact: true }).click()
  await expect(answer).toContainText(/\b10\s*ч/u)
  await expect(analysis).toContainText('6/t + 6/(t + 5) = 1')
  await expect(analysis).toContainText('t² − 7t − 30 = 0')
  await expect(analysis).toContainText('Дискриминант')
  const rejectedRoot = analysis.getByText(/поэтому [-−]3 ч не подходит/u)
  await expect(rejectedRoot).toBeVisible()
  await capture(page, rejectedRoot, 'inverse-work-proof')

  await page.getByRole('button', { name: 'Настроить сцену', exact: true }).click()
  const editor = page.getByRole('dialog')
  await editor.getByRole('button', { name: 'Равенства', exact: true }).click()
  const right = editor.getByRole('group', { name: 'Правая часть', exact: true })
  await right.getByRole('button', { name: 'Как задано поле «Правая часть»', exact: true }).click()
  await right.getByRole('combobox', { name: 'Как задано поле «Правая часть»', exact: true }).selectOption('formula')
  await expect(right.getByRole('group', { name: 'Первое значение', exact: true }).getByRole('textbox')).toBeFocused()
  await right.getByRole('combobox', { name: 'Действие', exact: true }).selectOption('mul')
  await right.getByRole('textbox', { name: 'Второе значение', exact: true }).fill('7/10')
  await capture(page, right, 'inverse-edited-equality')
  await editor.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(editor).toBeHidden()
  await expect(answer).toBeHidden()
  await expect(page.locator('[data-scene-basis="absolute"]')).toBeVisible()
  await expect(scene.locator('[data-actor-id="alex"]')).toHaveAttribute('data-rate', '1/15')
  await expect(scene.locator('[data-actor-id="nina"]')).toHaveAttribute('data-rate', '1/20')

  // In six hours the two workers now complete 7/10 of the order.
  // 6 × (1/15 + 1/20) = 7/10.
  await analysis.getByRole('button', { name: 'Показать ответ', exact: true }).click()
  await expect(answer).toContainText(/\b15\s*ч/u)
  await capture(page, answer, 'after-inferred-work-updated-answer')
  await page.getByRole('button', { name: 'Настроить сцену', exact: true }).click()
  await editor.getByRole('button', { name: 'Величины', exact: true }).click()
  await editor.getByRole('combobox', { name: 'Выбранная величина' }).selectOption('solo-time')
  await expect(editor.getByTestId('parameter-solo-time').getByRole('textbox', { name: 'Пробное значение' })).toHaveValue('10')
})

test.describe('touch proof controls', () => {
  test.use({ hasTouch: true })

  test('the tank derivation exposes table and graph only on request', async ({ page }) => {
    await openBuiltIn(page, 'Наполнение бака с открытым сливом')
    await page.getByRole('button', { name: 'Решение', exact: true }).click()
    const analysis = page.locator('section.wb-analysis')
    const table = page.getByRole('table', { name: 'Табличное решение' })
    const graph = page.getByRole('img', { name: 'Графическое решение' })
    const answer = page.getByTestId('solver-answer')
    await expect(answer).toBeHidden()
    await expect(table).toBeHidden()
    await expect(graph).toBeHidden()
    await analysis.getByRole('button', { name: 'Показать разбор', exact: true }).click()
    const methods = analysis.getByRole('group', { name: 'Вид разбора' })
    await methods.getByRole('button', { name: 'По моментам', exact: true }).click()
    await expect(table.getByRole('row').last()).toHaveAttribute('data-time', '15/2')
    await expect(table.getByRole('row').last().getByRole('cell').first()).toHaveText('60')
    await expect(graph).toBeHidden()
    await capture(page, table, 'tank-table-proof')

    await methods.getByRole('button', { name: 'График', exact: true }).click()
    await expect(table).toBeHidden()
    await expect(graph).toBeVisible()
    await expect(graph.getByText('12 л', {exact:true})).toBeVisible()
    await expect(graph.locator('[data-axis-knot="4"]')).toHaveText('4')
    const stageKnot = analysis.locator('[data-proof-knot="4"]')
    await expect(stageKnot).toContainText('4 мин · 32 л')
    await capture(page, stageKnot, 'tank-graphic-proof')
    const timeline = page.getByRole('region', { name: 'Управление временем' })
      .getByRole('slider', { name: 'Шкала времени', exact: true })
    await stageKnot.tap()
    await expect(timeline).toHaveAttribute('aria-valuetext', '4 мин')
    await analysis.getByRole('button', { name: 'Перейти к ответу на шкале', exact: true }).tap()
    await expect(timeline).toHaveAttribute('aria-valuetext', '7,5 мин')

    await analysis.getByRole('button', { name: 'Вернуться к своему решению', exact: true }).click()
    await expect(answer).toBeHidden()
    await expect(table).toBeHidden()
    await expect(graph).toBeHidden()
  })
})
