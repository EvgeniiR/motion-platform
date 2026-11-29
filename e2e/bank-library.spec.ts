import {expect, test} from '@playwright/test'

for (const [lang,library,search,open,title] of [
  ['ru','Библиотека','Поиск готовых задач','Открыть урок','Две машины прибывают одновременно'],
  ['en','Library','Search ready-to-use problems','Open lesson','Two cars split the route differently'],
] as const) {
  test('opens a former bank exercise from the ready collection in '+lang,async ({page,context}) => {
    await page.goto('/motion/?lang='+lang)
    await page.getByRole('button',{name:library,exact:true}).click()
    const dialog = page.getByRole('dialog',{name:library})
    await expect(dialog.getByText(/ФИПИ|Решу ЕГЭ|FIPI|Reshu EGE/u)).toHaveCount(0)
    await dialog.getByRole('searchbox',{name:search}).fill(title)
    await dialog.getByRole('button',{name:title,exact:true}).click()
    await expect(dialog.getByRole('heading',{name:title,exact:true})).toBeVisible()
    await expect(dialog.getByRole('link')).toHaveAttribute('href',/\/motion\/\?lesson=exercise-split-speed$/)
    await expect(dialog.locator('.lesson-library__statement')).toContainText('24')
    await dialog.getByRole('button',{name:open,exact:true}).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible()
    expect(context.pages()).toHaveLength(1)
  })
}

test('opens the speed graph inside a lesson',async ({page}) => {
  await page.goto('/motion/?lesson=exercise-speed-chart&lang=ru')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading',{name:'Движение автомобиля по графику скорости'})).toBeVisible()
  await expect(dialog.getByRole('img').first()).toBeVisible()
  await dialog.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  await expect(page.getByTestId('solver-answer')).toContainText('1342')
})
