import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'

async function openTask(page: Page, id: string) {
  await page.goto('/motion/?lesson=' + id)
  const handout = page.getByRole('dialog', {name: 'Предпросмотр урока'})
  await handout.getByRole('button', {name: 'Открыть урок', exact: true}).click()
  await expect(handout).toBeHidden()
}

async function settings(page: Page) {
  await page.getByRole('button', {name: 'Настроить сцену', exact: true}).click()
  const dialog = page.getByRole('dialog', {name: 'Настроить сцену'})
  await dialog.getByRole('button', {name: /^Равенства/}).click()
  return dialog
}

async function answer(page: Page, value: string) {
  await page.getByRole('button', {name:'Решение', exact:true}).click()
  await page.getByRole('button', {name:'Показать ответ', exact:true}).click()
  await expect(page.getByTestId('solver-answer')).toContainText(value)
}

async function shot(page: Page, name: string) {
  if (process.env.MOTION_QA_DIR) await page.screenshot({path: join(process.env.MOTION_QA_DIR, name + '.png'), animations: 'disabled'})
}

test.use({viewport:{width:1440, height:900}})

test('a teacher can replace a round-trip measurement, and the class can verify the inferred current', async ({page}) => {
  await openTask(page, 'river-current-from-return')
  const statement = page.getByTestId('statement')
  await expect(statement).toContainText('прошло 340 мин')
  await expect(statement).toContainText('Найдите скорость течения c')
  await page.getByRole('button', {name:'Разобрать задачу', exact:true}).click()
  const proof = page.getByRole('region', {name:'Автоматический разбор'})
  await expect(proof).toContainText('Время и путь по этапам')
  await expect(proof).toContainText('Стоянка у берега')
  await shot(page, 'river-return-worked-explanation')
  await proof.getByRole('button', {name:'Своё решение', exact:true}).click()
  const editor = await settings(page)
  const facts = editor.getByRole('region', {name:'Данные о событиях'})
  await facts.getByRole('button', {name: 'Удалить данное о событии'}).click()
  await facts.getByRole('button', {name: 'Добавить время между событиями'}).click()
  await expect(facts.getByRole('combobox', {name: 'Начальное событие'})).toHaveValue('depart')
  await expect(facts.getByRole('combobox', {name: 'Конечное событие'})).toHaveValue('arrive-home')
  await facts.getByRole('textbox', {name: 'Прошедшее время, мин'}).fill('364')
  await shot(page, 'river-authored-round-trip')
  await editor.getByRole('button', {name:'Применить', exact:true}).click()
  await page.getByRole('button', {name:'Условие', exact:true}).click()
  await expect(statement).toContainText('прошло 364 мин')
  await answer(page, '5 км/ч')
  await page.reload()
  await expect(statement).toContainText('прошло 364 мин')
})

test('a raft measurement remains linked after editing prose and updates the solved scene', async ({page}) => {
  await openTask(page, 'river-boat-from-raft')
  const statement = page.getByTestId('statement')
  await expect(statement).toContainText('путь плота составил 11 км')
  await answer(page, '10 км/ч')
  await page.getByRole('button', {name:'Условие', exact:true}).click()
  await page.getByRole('button', {name:'Редактировать условие', exact:true}).click()
  const author = page.getByRole('dialog', {name:'Редактировать условие'})
  const prose = author.getByRole('textbox', {name:'Текст условия'})
  await prose.focus()
  await prose.press('Control+Home')
  await page.keyboard.insertText('Обсудите движение плота. ')
  await author.getByRole('button', {name:'Применить', exact:true}).click()
  const editor = await settings(page)
  await editor.getByRole('textbox', {name:'Измеренный путь плота, км'}).fill('8')
  await editor.getByRole('button', {name:'Применить', exact:true}).click()
  await expect(statement).toContainText('Обсудите движение плота.')
  await expect(statement).toContainText('путь плота составил 8 км')
  await answer(page, '14 км/ч')
  await expect(page.locator('[data-scene-basis="absolute"]')).toBeVisible()
  await page.getByRole('button', {name:'График', exact:true}).click()
  await expect(page.getByRole('slider', {name:'График движения'})).toBeVisible()
  await shot(page, 'river-raft-inferred-motion')
})

test('the distance reading can be removed, then supplied again in a fresh event field', async ({page}) => {
  await openTask(page, 'river-boat-from-raft')
  const editor = await settings(page)
  const facts = editor.getByRole('region', {name:'Данные о событиях'})
  const apply = editor.getByRole('button', {name:'Применить', exact:true})
  await facts.getByRole('button', {name:'Удалить данное о событии'}).click()
  await apply.click()
  await expect(page.getByTestId('statement')).not.toContainText('путь плота составил')
  await page.getByRole('button', {name:'Решение', exact:true}).click()
  await page.getByRole('button', {name:'Показать ответ', exact:true}).click()
  await expect(page.getByTestId('solver-answer')).toContainText('неоднозначен')
  await settings(page)
  await facts.getByRole('button', {name:'Добавить путь к событию'}).click()
  await expect(facts.getByRole('combobox', {name:'Событие измерения'})).toHaveValue('arrive-home')
  await expect(facts.getByRole('combobox', {name:'Чей путь измерен'})).toHaveValue('raft')
  await facts.getByRole('textbox', {name:'Пройденный путь, км'}).fill('11')
  await shot(page, 'river-raft-distance-field')
  await apply.click()
  await page.getByRole('button', {name:'Условие', exact:true}).click()
  await expect(page.getByTestId('statement')).toContainText('путь плота составил 11 км')
})
