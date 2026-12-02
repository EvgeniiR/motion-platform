import { expect, test, type Page } from '@playwright/test'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

const button = (page: Page, name: string) => page.getByRole('button', {name, exact: true})

async function newBookmark(page: Page, lessonId: string) {
  await page.goto('/motion/?lesson=' + lessonId)
  await button(page, 'Открыть урок').click()
  await button(page, 'Решение').click()
  await button(page, 'Добавить шаг').click()
  const editor = page.locator('.notebook-bookmark')
  await editor.locator('summary').click()
  return editor
}

test('manual bookmarks respect the timeline and a shorter lesson keeps its original note', async ({page}) => {
  const bookmark = await newBookmark(page, 'road-meeting-stop')
  const time = bookmark.getByRole('textbox', {name: 'Время, мин'})
  const save = button(page, 'Записать время')
  await time.fill('41')
  await expect(save).toBeDisabled()
  await expect(time).toHaveAccessibleDescription(/от 0 до 40 мин/)
  await time.press('Enter')
  await expect(bookmark.locator('summary')).toHaveText('Привязка ко времени')
  await time.fill('40')
  await save.click()
  await expect(bookmark.locator('summary')).toContainText('40 мин')

  await button(page, 'Настроить сцену').click()
  const dialog = page.getByRole('dialog', {name: 'Настроить сцену'})
  await dialog.getByText('Место действия, единицы и время показа', {exact: true}).click()
  await dialog.getByRole('textbox', {name: 'Длительность показа, мин'}).fill('35')
  await dialog.getByRole('button', {name: 'Применить', exact: true}).click()
  await expect(dialog).toBeHidden()
  await expect(bookmark.locator('summary')).toContainText('40 мин · За пределами шкалы 0–35 мин')
  await expect(button(page, 'Перейти к моменту')).toBeDisabled()
  await button(page, 'По шагам').click()
  await expect(button(page, 'К моменту 40 мин')).toBeDisabled()
  await expect(page.getByRole('list', {name: 'Текущий шаг'})).toContainText('За пределами шкалы 0–35 мин')
  await button(page, 'Редактировать').click()
  await time.fill('69/2')
  await time.press('Enter')
  await button(page, 'Перейти к моменту').click()
  await expect(page.getByRole('slider', {name: 'Шкала времени'})).toHaveAttribute('aria-valuetext', '34,5 мин')
})

test('a daily bookmark stores exact minutes and shows days in the editor and classroom', async ({page}) => {
  const bookmark = await newBookmark(page, 'exercise-equal-contributions-1')
  const time = bookmark.getByRole('textbox', {name: 'Время, сут'})
  await time.fill('1000')
  await expect(button(page, 'Записать время')).toBeDisabled()
  await expect(time).toHaveAccessibleDescription(/сут/)
  await time.fill('1/7')
  await time.press('Enter')
  await expect(bookmark.locator('summary')).toContainText('1/7 сут')
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).notes[0].at, DRAFT_STORAGE_KEY)).toBe('1440/7')
  await button(page, 'Показать классу').click()
  await button(page, 'К моменту 1/7 сут').click()
  await expect(page.getByRole('slider', {name: 'Шкала времени'})).toHaveAttribute('aria-valuetext', '1/7 сут')
})

test('a bookmark uses the timeline of its own work experiment', async ({page}) => {
  const bookmark = await newBookmark(page, 'tank-compared-inlets')
  await button(page, 'Северная').click()
  await bookmark.getByRole('textbox', {name: 'Время, мин'}).fill('48')
  await button(page, 'Записать время').click()
  await button(page, 'Вместе').click()
  await expect(bookmark.locator('input')).toHaveAttribute('aria-invalid', 'false')
  await expect(button(page, 'Перейти к моменту')).toBeEnabled()
  await button(page, 'По шагам').click()
  await button(page, 'К моменту 48 мин · Северная').click()
  await expect(button(page, 'Северная')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('slider', {name: 'Шкала времени'})).toHaveAttribute('aria-valuetext', '48 мин')
})
