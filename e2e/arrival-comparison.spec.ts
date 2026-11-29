import {expect,test} from '@playwright/test'
import {routeCases} from '../src/content/taskbook/arrivalCases'

test('a saved arrival comparison replays both arrivals and follows edits to the second road', async ({page}) => {
  const lesson = routeCases.find(c => c.id === 'practice-route-road-transfer')!.build()
  const document = {version:4,lesson,notes:[]}
  await page.addInitScript(doc => {
    if (!localStorage.getItem('mathplatform.motion.draft')) localStorage.setItem('mathplatform.motion.draft', JSON.stringify(doc))
  },document)
  await page.goto('/motion/')
  const button = (name: string) => page.getByRole('button',{name,exact:true})
  await button('Разобрать задачу').click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof.getByTestId('solver-answer')).toHaveText('48 км/ч')
  await proof.getByRole('button',{name:/Показать на сцене · 180 мин/}).click()
  await expect(page.getByRole('slider',{name:'Шкала времени'})).toHaveAttribute('aria-valuetext','180 мин')
  await button('Настроить сцену').click()
  const editor = page.getByRole('dialog',{name:'Настроить сцену'})
  await editor.getByRole('button',{name:'Величины',exact:true}).click()
  await editor.getByRole('combobox',{name:'Выбранная величина'}).selectOption('eastRoad')
  await editor.getByRole('textbox',{name:'Значение',exact:true}).fill('135')
  await editor.getByRole('button',{name:'Применить',exact:true}).click()
  await expect(editor).toBeHidden()
  await page.reload()
  await button('Разобрать задачу').click()
  await expect(proof.getByTestId('solver-answer')).toHaveText('54 км/ч')
})
