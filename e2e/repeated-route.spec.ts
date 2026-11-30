import {expect, test} from '@playwright/test'
import {authoredLoopScenarios} from '../src/content/taskbook/loopScenarios'
import {DRAFT_STORAGE_KEY, serializeLessonDocument} from '../src/library/storage'

test('the repeated route replays its first contact and a changed target ends in the first cycle', async ({page}) => {
  const example = authoredLoopScenarios.find(c => c.id === 'road-repeated-inspection')!
  const doc = serializeLessonDocument({version:2,notes:[],lesson:example.build()})
  await page.addInitScript(({key,doc}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(doc))
  },{key:DRAFT_STORAGE_KEY,doc})
  await page.goto('/motion/')
  await expect(page.getByTestId('statement')).toContainText('В каком по счёту цикле')
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof).toContainText('Без остановки у метки ходы заканчивались бы на отметках 12, 18, 24, 30 м')
  await expect(proof.getByRole('columnheader',{name:'Смещение, м'})).toBeVisible()
  await expect(proof).toContainText('в цикле номер 1 + 3 = 4')
  await proof.getByRole('button',{name:/Показать на сцене .*Первое прибытие к отметке/}).last().click()
  await expect(page.getByTestId('scene-view').locator('[data-proof-landmark]')).toHaveCount(1)
  await expect(page.getByRole('slider',{name:'Шкала времени'})).toHaveAttribute('aria-valuetext',/65\/3/)
  await page.getByRole('button',{name:'Настроить сцену',exact:true}).click()
  const settings = page.getByRole('dialog',{name:'Настроить сцену'})
  await settings.getByRole('button',{name:'Величины',exact:true}).click()
  await settings.getByRole('combobox',{name:'Выбранная величина'}).selectOption('target')
  await settings.locator('[data-field="target.value"] input').fill('9')
  await settings.getByRole('button',{name:'Применить',exact:true}).click()
  await expect(settings).toBeHidden()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  await expect(proof.getByTestId('solver-answer')).toHaveText('1')
  await proof.getByRole('button',{name:/Показать на сцене .*Первое прибытие к отметке/}).last().click()
  await expect(page.getByTestId('scene-view').locator('[data-proof-landmark]')).toHaveCount(1)
  await expect(page.getByRole('slider',{name:'Шкала времени'})).toHaveAttribute('aria-valuetext','3 мин')
})
