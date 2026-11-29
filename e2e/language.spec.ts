import { expect, test, type Page } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

const preference = 'mathplatform.motion.locale'
const detection = preference + '.detected'
const title = 'Урок 7 — Anna’s route'
const wording = '  Старт у реки.\n\n  Find the speed of Саша.  '
const viewButton = (page: Page, locale: 'ru' | 'en') =>
  page.getByRole('button', {name: locale === 'en' ? 'View' : 'Вид', exact: true})

function teacherDocument(): LessonDocument {
  const lesson = structuredClone(catalog[0])
  lesson.id = 'teacher-route-seven'
  lesson.title = title
  lesson.scene.actors[0].name = 'Лодка'
  lesson.scene.landmarks[0].label = 'Старт'
  lesson.parameters[0].label = 'Скорость'
  lesson.question = {kind:'custom', text:'Почему? Explain in English.'}
  return {version:2, lesson, statementOverride:wording, notes:[{id:'teacher-step', text:'Мой шаг — subtract.'}]}
}

test.describe('the English workbench', () => {
  test.use({locale:'en-GB'})

  test('a fresh browser opens English and follows an explicit lesson language ahead of saved preferences', async ({page}) => {
    await page.route('**/api/locale', route => route.fulfill({json:{country:'GB'}}))
    await page.goto('/motion/')
    await expect(viewButton(page, 'en')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang','en')
    await expect(page).toHaveTitle(/Motion and Work/)
    await page.evaluate(key => localStorage.setItem(key, 'ru'), preference)
    await page.goto('/motion/?lesson=cyclist-pursuit&lang=en')
    const handout = page.getByRole('dialog', {name:'Lesson preview', exact:true})
    await expect(handout.getByRole('button', {name:'Open lesson', exact:true})).toBeVisible()
    await expect(handout.locator('.lesson-handout__statement')).not.toContainText(/[А-Яа-яЁё]/u)
    await page.goto('/motion/')
    await expect(viewButton(page, 'ru')).toBeVisible()
    expect(await page.evaluate(key => sessionStorage.getItem(key), preference)).toBeNull()
  })

  test('switching a saved bilingual teacher lesson preserves its wording, names and private draft', async ({page}) => {
    const doc = teacherDocument()
    await page.addInitScript(({key, doc}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
    }, {key:DRAFT_STORAGE_KEY, doc})
    await page.goto('/motion/?lang=en&group=seven#classroom')
    await expect(page.getByRole('heading', {name:title, exact:true})).toBeVisible()
    await expect(page.getByTestId('statement')).toHaveText(wording, {useInnerText:false})
    const raw = () => page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)
    const saved = await raw()
    for (const [from, to, label] of [['en','ru','Русский'], ['ru','en','English']] as const) {
      await viewButton(page, from).click()
      await page.getByRole('radio', {name:label, exact:true}).click()
      await expect(viewButton(page, to)).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', to)
      const url = new URL(page.url())
      expect(Object.fromEntries(url.searchParams)).toEqual({lang:to, group:'seven'})
      expect(url.hash).toBe('#classroom')
      expect(await raw()).toBe(saved)
      expect(await page.getByTestId('statement').textContent()).toBe(wording)
      expect(await page.evaluate(key => [localStorage.getItem(key), sessionStorage.getItem(key)], preference)).toEqual([to,to])
    }
  })
})

test.describe('the Russian workbench', () => {
  test.use({locale:'ru-RU'})

  test('a Russian-speaking browser stays Russian and can switch when preference storage is unavailable', async ({page}) => {
    let lookups = 0
    await page.route('**/api/locale', route => { lookups++; return route.fulfill({json:{country:'GB'}}) })
    await page.addInitScript(({key, cache}) => {
      localStorage.setItem(cache, 'en')
      const set = Storage.prototype.setItem
      Storage.prototype.setItem = function(k, v) {
        if (k === key) throw new DOMException('Blocked', 'SecurityError')
        return set.call(this, k, v)
      }
    }, {key:preference, cache:detection})
    await page.goto('/motion/?group=seven#classroom')
    await expect(viewButton(page, 'ru')).toBeVisible()
    await viewButton(page, 'ru').click()
    await page.getByRole('radio', {name:'English', exact:true}).click()
    await expect(viewButton(page, 'en')).toBeVisible()
    expect(new URL(page.url()).search).toBe('?group=seven&lang=en')
    expect(new URL(page.url()).hash).toBe('#classroom')
    await page.reload()
    await expect(viewButton(page, 'en')).toBeVisible()
    expect(lookups).toBe(0)
  })

  test('a failed draft write keeps the current language and the unsaved authored edit', async ({page}) => {
    await page.goto('/motion/')
    await expect(viewButton(page, 'ru')).toBeVisible()
    await page.evaluate(key => {
      const set = Storage.prototype.setItem
      Storage.prototype.setItem = function(k, v) {
        if (k === key) throw new DOMException('No free space', 'QuotaExceededError')
        return set.call(this, k, v)
      }
    }, DRAFT_STORAGE_KEY)
    await page.getByRole('button',{name:'Редактировать условие',exact:true}).click()
    const editor = page.getByRole('dialog', {name:'Редактировать условие',exact:true})
    await editor.getByRole('textbox', {name:'Текст условия',exact:true}).fill(wording)
    await editor.getByRole('button',{name:'Применить',exact:true}).click()
    await expect(page.getByTestId('statement')).toContainText('Find the speed')
    await viewButton(page, 'ru').click()
    await page.getByRole('radio', {name:'English', exact:true}).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/сохран/i)
    await expect(page.locator('html')).toHaveAttribute('lang','ru')
    expect(await page.evaluate(key => [localStorage.getItem(key),sessionStorage.getItem(key)], preference)).toEqual([null,null])
    await page.getByRole('dialog').press('Escape')
    await expect(page.getByTestId('statement')).toContainText('Find the speed')
  })
})
