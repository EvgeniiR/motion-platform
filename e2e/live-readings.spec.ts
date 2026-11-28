import { expect, test } from '@playwright/test'
import { q } from '../src/domain/rational'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

test('playing keeps one selected live reading and a recorded observation uses the exact frame', async ({ page }) => {
  await page.goto('/motion/')
  await page.getByRole('button', { name: 'График', exact: true }).click()
  const graph = page.getByRole('region', { name: 'График', exact: true })
  const current = graph.locator('.mv-reading strong')
  const ruler = page.getByRole('region', { name: 'Управление временем' })
  const scene = page.getByTestId('scene-view')
  await expect(current).toHaveCount(2)
  const exactTime = ruler.getByRole('button', { name: 'Открыть точное время' })
  await exactTime.click()
  const timeField = ruler.getByRole('textbox', { name: 'Точное время, мин' })
  await expect(timeField).toBeFocused()
  await timeField.fill('60')
  await ruler.getByRole('button', { name: 'Перейти', exact: true }).click()
  await ruler.getByRole('button', { name: 'Настройки времени' }).click()

  const second = graph.locator('.mv-reading[data-series="second"]')
  await second.click()
  await ruler.getByRole('combobox', { name: 'Темп показа, минут за секунду' }).selectOption('30')
  await ruler.getByRole('button', { name: 'Воспроизвести', exact: true }).click()
  await expect(scene).toHaveAttribute('data-playing', 'true')
  await expect(current).toHaveCount(1)
  await expect(second.getByText(/≈/)).toBeVisible()
  await expect(scene.locator('[data-actor-id=second]')).not.toHaveAttribute('data-position', '9')
  await graph.getByRole('button', { name: 'Записать наблюдение' }).click()
  await ruler.getByRole('button', { name: 'Пауза', exact: true }).click()
  await expect(scene).not.toHaveAttribute('data-playing', 'true')
  await expect(current).toHaveCount(2)
  await expect(second).toHaveAttribute('title', /км$/)

  const document: LessonDocument = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY)
  const [recorded] = document.notes
  expect(recorded.at).toBeDefined()
  const position = q(recorded.at!).sub(30).mul(18).div(60)
  expect(recorded.text).toContain('в ' + recorded.at + ' мин — ' + position + ' км')
})
