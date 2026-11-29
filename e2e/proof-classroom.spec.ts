import { expect, test } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

test('numbered steps and editable work survive a round trip to the notebook', async ({page}) => {
  await page.goto('/motion/')
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await button('Разобрать задачу').click()
  const reader = page.getByRole('region',{name:'Автоматический разбор'})
  const steps = reader.getByRole('article')
  const answer = reader.getByTestId('solver-answer')
  await expect(steps).toHaveCount(4)
  await expect(answer).toContainText('18 км')
  const timeline = page.getByRole('slider',{name:'Шкала времени'})
  await expect(timeline).toHaveAttribute('aria-valuetext','0 мин')
  for (const [index,time] of [[0,30],[3,90]]) {
    await steps.nth(index).getByRole('button',{name:new RegExp('Показать на сцене · ' + time + ' мин')}).click()
    await expect(timeline).toHaveAttribute('aria-valuetext',time + ' мин')
    await expect(page.locator('[data-proof-time="' + time + '"]')).toBeVisible()
  }
  await reader.getByRole('button',{name:'График',exact:true}).click()
  await reader.getByRole('button',{name:'Решение',exact:true}).click()
  await expect(steps).toHaveCount(4)
  await button('Своё решение').click()
  await expect(page.getByTestId('solver-answer')).toBeHidden()
  const add = button('Добавить шаг')
  await expect(add).toBeFocused()
  await add.click()
  const note = page.getByRole('textbox',{name:'Шаг 1',exact:true})
  await note.fill('Сначала определим время старта.')
  await button('Показать разбор').click()
  await expect(steps).toHaveCount(4)
  await expect(answer).toContainText('18 км')
  await reader.getByRole('heading',{name:'Разбор задачи'}).press('Escape')
  await expect(button('Показать разбор')).toBeFocused()
  await expect(note).toHaveValue('Сначала определим время старта.')
})

test('all four steps and the answer fit on a classroom screen', async ({page}) => {
  await page.setViewportSize({width:1024,height:768})
  await page.goto('/motion/')
  const primary = page.getByRole('button',{name:'Разобрать задачу',exact:true})
  await expect(primary).toBeInViewport({ratio:1})
  await expect(page.locator('.wb-question')).toBeInViewport({ratio:1})
  await primary.click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  const steps = proof.getByRole('list',{name:'Все шаги решения'})
  await expect(steps.getByRole('listitem')).toHaveCount(4)
  await expect(steps.getByRole('heading').first()).toBeInViewport({ratio:1})
  await expect(proof.getByTestId('solver-answer')).toBeInViewport({ratio:1})
  await expect(page.getByRole('slider',{name:'Шкала времени'})).toHaveAttribute('aria-valuetext','0 мин')
})

test('undoing an edit leaves the classroom solution closed', async ({page}) => {
  await page.goto('/motion/')
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await button('Разобрать задачу').click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof.getByTestId('solver-answer')).toContainText('18 км')
  await button('Настроить сцену').click()
  const settings = page.getByRole('dialog',{name:'Настроить сцену'})
  await settings.getByRole('textbox',{name:'Название урока'}).fill('Проверка отмены')
  await settings.getByRole('button',{name:'Применить',exact:true}).click()
  await expect(proof).toBeHidden()
  await button('Отменить изменение сцены').click()
  await expect(proof).toBeHidden()
  await button('Разобрать задачу').click()
  await expect(proof.getByRole('article')).toHaveCount(4)
  await expect(proof.getByTestId('solver-answer')).toContainText('18 км')
})

test('the phone opens the complete solution with one keyboard action', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await page.goto('/motion/')
  const primary = page.getByRole('button',{name:'Разобрать задачу',exact:true})
  await expect(primary).toBeInViewport({ratio:1})
  await expect(page.getByRole('button',{name:'По шагам',exact:true})).toHaveCount(0)
  await primary.press('Enter')
  await expect(page.getByRole('article')).toHaveCount(4)
  await expect(page.getByTestId('solver-answer')).toContainText('18 км')
})

test('the clock and its four ordered arguments share the board, including steps without a moment', async ({page}) => {
  await page.setViewportSize({width:1024,height:768})
  await page.goto('/motion/?lesson=clock-hands')
  await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()
  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  const clock = page.getByTestId('scene-plate')
  const steps = proof.getByRole('listitem')
  const positions = await steps.evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top))
  expect(positions).toHaveLength(4)
  expect(positions).toEqual([...positions].sort((a,b) => a-b))
  expect((await clock.boundingBox())!.x).toBeLessThan((await proof.boundingBox())!.x)
  await expect(clock).toBeInViewport({ratio:1})
  await expect(proof.getByTestId('solver-answer')).toBeInViewport({ratio:1})
  await steps.nth(0).getByRole('button').click()
  await expect(page.locator('[data-proof-time="0"]')).toBeVisible()
  await steps.nth(3).getByRole('button').click()
  const timeline = page.getByRole('slider',{name:'Шкала времени'})
  await expect(timeline).toHaveAttribute('aria-valuetext','180/11 мин')
  await expect(steps.nth(1).getByRole('button')).toHaveCount(0)
})

test('the compact desktop keeps ring playback with the question and all tools clear of the sticky scene', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/motion/?lesson=track-lap')
  await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await expect(page.getByRole('button',{name:'Воспроизвести',exact:true})).toBeInViewport({ratio:1})
  await expect(page.locator('.wb-question')).toBeInViewport({ratio:1})
  await expect(page.getByTestId('scene-plate')).toBeInViewport({ratio:1})
  for (const tool of ['График','Таблица']) {
    await page.getByRole('button',{name:tool,exact:true}).click()
    const quantities = page.getByRole('region',{name:'Величины задачи'})
    await quantities.scrollIntoViewIfNeeded()
    const stage = await page.getByRole('region',{name:'Сцена и шкала времени'}).boundingBox()
    const givens = await quantities.boundingBox()
    expect(stage!.x + stage!.width).toBeLessThan(givens!.x)
  }
})

for (const wording of ['generated','linked','plain']) {
  test('a custom question opens its own work and projects the ' + wording + ' wording', async ({page}) => {
    const question = 'Как изменится картина при другом порядке старта?'
    const intro = 'Сравните оба старта. '
    const note = 'Проверим, где окажется первый велосипедист.'
    const lesson = {...catalog[0],question:{kind:'custom',text:question}}
    const authored = wording === 'linked' ? {statement:{version:1,nodes:[
      {id:'intro',kind:'text',text:intro},{id:'q',kind:'reference',reference:{kind:'question'}},
    ]}} : wording === 'plain' ? {statementOverride:'Сравните, как движутся участники.'} : {}
    await page.addInitScript(({key,doc}) => localStorage.setItem(key,JSON.stringify(doc)),
      {key:DRAFT_STORAGE_KEY,doc:{version:wording === 'linked' ? 3 : 2,lesson,notes:wording === 'generated' ? [] : [{id:'step',text:note}],...authored}})
    await page.goto('/motion/')
    const button = (name:string) => page.getByRole('button',{name,exact:true})
    await expect(button('Разобрать задачу')).toBeHidden()
    await expect(button('По шагам')).toBeHidden()
    if (wording === 'generated') {
      await expect(button('Показать классу')).toBeHidden()
      await button('Открыть своё решение').click()
      await button('Добавить шаг').click()
      await page.getByRole('textbox',{name:'Шаг 1',exact:true}).fill(note)
      await button('Условие').click()
    }
    await button('Показать классу').click()
    const prompt = page.getByRole('region',{name:'Задание для решения'})
    await expect(prompt).toBeFocused()
    await expect(prompt).toContainText(question)
    if (wording === 'linked') await expect(prompt.getByRole('paragraph')).toHaveText(intro + question)
    if (wording === 'plain') await expect(prompt).toContainText('Сравните, как движутся участники.')
    await expect(page.locator('.notebook-reading-step').getByText(note,{exact:true})).toBeVisible()
    await expect(page.getByRole('region',{name:'Автоматический разбор'})).toBeHidden()
    await button('Условие').click()
    await button('Открыть своё решение').click()
    await expect(prompt).toBeVisible()
    await expect(page.getByRole('textbox',{name:'Шаг 1',exact:true})).toHaveValue(note)
    await button('Условие').click()
    await button('Показать своё решение по шагам').click()
    await expect(page.getByRole('combobox',{name:'Перейти к шагу своего решения'})).toHaveValue('0')
    await expect(page.locator('.notebook-reading-step').getByText(note,{exact:true})).toBeVisible()
    await button('Условие').click()
    await button('Решение').click()
    await expect(prompt).toContainText(question)
  })
}
