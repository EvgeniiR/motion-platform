import { expect, test } from '@playwright/test'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'
import { join } from 'node:path'

const qa = process.env.MOTION_QA_DIR

test.describe('classroom view on a touch viewport', () => {
  test.use({viewport: {width: 1024, height: 768}, hasTouch: true})

  test('appearance stays on the device while opening and reading lessons', async ({ page, browser }) => {
    await page.goto('/motion/')
    const root = page.locator('html')
    const originalDraft = await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)
    await expect(root).toHaveAttribute('data-theme', 'light')
    await expect(root).toHaveAttribute('data-display-size', 'normal')
    const view = page.getByRole('banner').getByRole('button', {name: 'Вид', exact: true})
    await view.tap()
    const preferences = page.getByRole('dialog', {name: 'Вид', exact: true})
    await preferences.getByRole('radio', {name: 'Тёмная', exact: true}).check()
    await preferences.getByRole('radio', {name: 'Крупный', exact: true}).check()
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expect(root).toHaveAttribute('data-display-size', 'large')
    if (qa) await page.screenshot({path: join(qa, 'dark-largest-view-board.png')})
    await page.keyboard.press('Escape')
    await expect(preferences).toBeHidden()
    await expect(view).toBeFocused()
    expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBe(originalDraft)

    await page.goto('/motion/?lesson=track-lap')
    const library = page.getByRole('dialog', {name: 'Предпросмотр урока', exact: true})
    await expect(library).toBeVisible()
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expect(root).toHaveAttribute('data-display-size', 'large')
    await library.getByRole('button', {name: 'Открыть урок', exact: true}).tap()
    await expect(library).toBeHidden()
    await expect(page.getByTestId('scene-view')).toHaveAttribute('data-relative', 'true')

    await page.getByRole('button', {name: 'Разобрать задачу', exact: true}).tap()
    const proof = page.getByRole('region', {name: 'Автоматический разбор'})
    await expect(proof.getByTestId('solver-answer')).toContainText(/20\s*мин/)
    await expect(proof.getByRole('button', {name: 'Вид', exact: true})).toBeVisible()
    await expect(proof.getByRole('article', {name: 'Шаг 1', exact: true})).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024)
    if (qa) await page.screenshot({path: join(qa, 'dark-largest-ring-proof-board.png')})

    const independent = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true})
    try {
      const guest = await independent.newPage()
      await guest.goto(new URL('?lesson=track-lap', page.url()).href)
      await expect(guest.locator('html')).toHaveAttribute('data-theme', 'light')
      await expect(guest.locator('html')).toHaveAttribute('data-display-size', 'normal')
    } finally {
      await independent.close()
    }
  })
})
