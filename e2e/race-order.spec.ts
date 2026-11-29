import {expect, test} from '@playwright/test'
import {authoredLoopScenarios} from '../src/content/taskbook/loopScenarios'
import {DRAFT_STORAGE_KEY, serializeLessonDocument} from '../src/library/storage'

test('the first overtake can be moved exactly to the finish but not beyond it', async ({page}) => {
  const example = authoredLoopScenarios.find(c => c.id === 'ring-finish-gap')!
  const doc = serializeLessonDocument({version:2,notes:[],lesson:example.build()})
  await page.addInitScript(({key,doc}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(doc))
  },{key:DRAFT_STORAGE_KEY,doc})
  await page.goto('/motion/')
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  for (const minutes of ['220','221']) {
    await page.getByRole('button',{name:'Настроить сцену',exact:true}).click()
    const settings = page.getByRole('dialog',{name:'Настроить сцену'})
    await settings.getByRole('button',{name:'Величины',exact:true}).click()
    await settings.getByRole('combobox',{name:'Выбранная величина'}).selectOption('overtake')
    await settings.locator('[data-field="overtake.value"] input').fill(minutes)
    await settings.getByRole('button',{name:'Применить',exact:true}).click()
    await expect(settings).toBeHidden()
    await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
    if (minutes === '220') {
      await expect(proof).toContainText('6 км/ч')
      await expect(proof).toContainText('220 + 20 = 240 мин')
    } else {
      await expect(proof).toContainText('допустимых корней нет')
    }
  }
})
