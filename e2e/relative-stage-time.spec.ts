import { expect, test } from '@playwright/test'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

test('a teacher moves the turnaround and adds a timed mooring on the return leg', async ({page}) => {
  await page.setViewportSize({width:1440, height:900})
  await page.goto('/motion/?lesson=river-pier-return')
  await page.getByRole('button', {name:'Открыть урок', exact:true}).click()
  await page.getByRole('button', {name:'Настроить сцену', exact:true}).click()
  const editor = page.getByRole('dialog', {name:'Настроить сцену'})
  await editor.getByRole('button', {name:'Отметки', exact:true}).click()
  await editor.getByRole('group', {name:'Остров', exact:true}).getByRole('textbox', {name:'Координата отметки, км'}).fill('6')
  await editor.getByRole('button', {name:'Участники', exact:true}).click()
  await editor.getByRole('button', {name:'Остановка на время', exact:true}).click()
  const stop = editor.getByRole('group', {name:/^Этап 4(?:$| ·)/})
  const resume = editor.getByRole('group', {name:/^Этап 5(?:$| ·)/})
  await expect(stop.getByRole('combobox', {name:'Начало этапа'})).toHaveValue('afterPrevious')
  await expect(stop.getByRole('textbox', {name:'Длительность предыдущего этапа, мин'})).toHaveValue('10')
  await resume.getByRole('textbox', {name:'Длительность стоянки, мин'}).fill('7')
  await editor.getByRole('button', {name:'Применить', exact:true}).click()
  await expect(editor).toBeHidden()
  await page.reload()
  await expect(page.getByTestId('statement')).toContainText('через 7 мин после начала стоянки у берега')
  await page.locator('.mt-event-labels summary').click()
  const events = page.locator('.mt-event-list')
  for (const [index, time] of [[2,30],[3,45],[4,55],[5,62]]) {
    await expect(events.getByRole('button', {name:time + ' мин · Этап ' + index + ' · Катер', exact:true})).toBeVisible()
  }
  await events.getByRole('button', {name:'62 мин · Этап 5 · Катер', exact:true}).click()
  await expect(page.getByRole('slider', {name:'Шкала времени'})).toHaveAttribute('aria-valuetext','62 мин')
  await page.getByRole('button', {name:'Решение', exact:true}).click()
  await page.getByRole('button', {name:'Показать ответ', exact:true}).click()
  await expect(page.getByTestId('solver-answer')).toContainText('112 мин от начала')
})

test('inserting a five-minute stop preserves Nadia’s existing stop at twenty minutes', async ({page}) => {
  await page.setViewportSize({width:1440, height:900})
  await page.goto('/motion/?lesson=road-meeting-stop')
  await page.getByRole('button', {name:'Открыть урок', exact:true}).click()
  await page.getByRole('button', {name:'Настроить сцену', exact:true}).click()
  const editor = page.getByRole('dialog', {name:'Настроить сцену'})
  await editor.getByRole('button', {name:'Участники', exact:true}).click()
  const departure = editor.getByRole('group', {name:/^Этап 1(?:$| ·)/})
  const insert = departure.getByRole('button', {name:'Вставить остановку на время', exact:true})
  if (!await insert.isVisible()) await departure.getByText('С начала отсчёта · изменить', {exact:true}).click()
  await insert.click()
  await expect(editor.getByRole('group', {name:/^Этап 3(?:$| ·)/}).getByRole('textbox', {name:'Длительность остановки, мин'})).toHaveValue('5')
  await editor.getByRole('button', {name:'Применить', exact:true}).click()
  await expect(editor).toBeHidden()
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as LessonDocument, DRAFT_STORAGE_KEY)
  expect(stored.lesson.scene.actors[0].stages).toMatchObject([
    {id:'nadya-departure', rate:{param:'first-speed'}}, {rate:'0', start:{kind:'afterPrevious', minutes:'10'}},
    {rate:{param:'first-speed'}, start:{kind:'afterPrevious', minutes:'5'}}, {id:'nadya-stop', start:{kind:'time', minutes:{param:'stop-time'}}},
  ])
  await page.locator('.mt-event-labels summary').click()
  const events = page.locator('.mt-event-list')
  for (const [index, time] of [[2,10],[3,15],[4,20]]) {
    await expect(events.getByRole('button', {name:new RegExp('^' + time + ' мин · .*Этап ' + index + ' · Надя')})).toBeVisible()
  }
})
