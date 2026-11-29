import { expect, test } from '@playwright/test'
import { SAVED_LESSON_PREFIX } from '../src/library/storage'

test('save feedback leaves the lesson title and the workspace in place', async ({ page }) => {
  await page.goto('./')
  const header = page.locator('.wb-lesson-header')
  const title = header.getByRole('heading', { level: 1 })
  const feedback = page.locator('.wb-message')
  const scene = page.locator('.wb-stage')
  await expect(title).toHaveText('Велосипедисты едут вдогонку')
  await expect(header.getByText('Математическая модель')).toHaveCount(0)
  await expect(feedback).toHaveRole('status')
  await expect(feedback).toBeEmpty()
  const titleTop = (await title.boundingBox())?.y
  const sceneTop = (await scene.boundingBox())?.y

  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const save = page.getByRole('dialog', { name: 'Сохранить урок' })
  await save.getByRole('button', { name: 'Сохранить версию', exact: true }).click()
  await expect(save).toBeHidden()
  await expect(feedback).toHaveText('Версия сохранена на устройстве')
  await expect(title).toHaveText('Велосипедисты едут вдогонку')
  expect((await title.boundingBox())?.y).toBe(titleTop)
  expect((await scene.boundingBox())?.y).toBe(sceneTop)
})

test('the default English version name preserves built-in wording in storage', async ({ page }) => {
  await page.goto('./?lang=en')
  const openSave = page.getByRole('button', { name: 'Save', exact: true })
  const save = page.getByRole('dialog', { name: 'Save lesson' })
  const name = save.getByRole('textbox', { name: 'Version name' })
  const confirm = save.getByRole('button', { name: 'Save version' })

  await openSave.click()
  await expect(name).toHaveValue('When does the second cyclist catch up?')
  await confirm.click()
  await expect(save).toBeHidden()

  await openSave.click()
  await name.fill('Разбор для 7-Б')
  await confirm.click()
  await expect(save).toBeHidden()

  const titles = await page.evaluate(prefix => Object.keys(localStorage)
    .filter(key => key.startsWith(prefix))
    .map(key => JSON.parse(localStorage.getItem(key)!).doc.lesson.title), SAVED_LESSON_PREFIX)
  expect(titles.sort()).toEqual(['Погоня велосипедистов', 'Разбор для 7-Б'])
})
