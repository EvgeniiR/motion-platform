import { expect, test } from '@playwright/test'

test('save feedback leaves the lesson title and the workspace in place', async ({ page }) => {
  await page.goto('./')
  const header = page.locator('.wb-lesson-header')
  const title = header.getByRole('heading', { level: 1 })
  const feedback = page.locator('.wb-message')
  const scene = page.locator('.wb-stage')
  await expect(title).toHaveText('Погоня велосипедистов')
  await expect(header.getByText('Математическая модель')).toHaveCount(0)
  await expect(feedback).toHaveRole('status')
  await expect(feedback).toBeEmpty()
  const titleTop = (await title.boundingBox())?.y
  const sceneTop = (await scene.boundingBox())?.y

  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const save = page.getByRole('dialog', { name: 'Сохранить урок' })
  await save.getByRole('button', { name: 'Сохранить версию', exact: true }).click()
  await expect(save).toBeHidden()
  await expect(feedback).toHaveText('Версия добавлена в библиотеку на устройстве')
  await expect(title).toHaveText('Погоня велосипедистов')
  expect((await title.boundingBox())?.y).toBe(titleTop)
  expect((await scene.boundingBox())?.y).toBe(sceneTop)
})
