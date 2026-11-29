import { expect, test } from '@playwright/test'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

test('a device language change preserves the lesson, authored notebook text and URL', async ({page}) => {
  await page.goto('/motion/?lang=ru&class=9#lesson')
  const note = 'Наша запись: A → B'
  await page.getByRole('button', {name:'Решение', exact:true}).click()
  await page.getByRole('button', {name:'Добавить шаг', exact:true}).click()
  await page.getByRole('textbox', {name:'Шаг 1', exact:true}).fill(note)
  const saved = await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)
  expect(saved).toContain(note)
  const heading = await page.getByRole('heading', {level:1}).innerText()

  await page.getByRole('banner').getByRole('button', {name:'Вид', exact:true}).click()
  await page.getByRole('radio', {name:'English', exact:true}).click()
  await expect(page.locator('html')).toHaveAttribute('lang','en')
  await expect(page.getByRole('banner').getByRole('button', {name:'View', exact:true})).toBeVisible()
  await expect(page).toHaveTitle(/Motion and Work/)
  await expect(page).toHaveURL(/\?lang=en&class=9#lesson$/)
  expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBe(saved)

  await page.goto('/motion/')
  await expect(page.locator('html')).toHaveAttribute('lang','en')
  await page.getByRole('banner').getByRole('button', {name:'View', exact:true}).click()
  await page.getByRole('radio', {name:'Русский', exact:true}).click()
  await expect(page.locator('html')).toHaveAttribute('lang','ru')
  await expect(page.getByRole('heading', {level:1})).toHaveText(heading)
  await page.getByRole('button', {name:'Решение', exact:true}).click()
  await expect(page.getByRole('textbox', {name:'Шаг 1', exact:true})).toHaveValue(note)
})
