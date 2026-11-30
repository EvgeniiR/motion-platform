import { expect, test } from '@playwright/test'
import { road } from '../src/content/taskbook/road'
import { DRAFT_STORAGE_KEY, requiredLessonDocumentVersion } from '../src/library/storage'

test('the three-leg trip explains durations and preserves the readings by time', async ({page}) => {
  const lesson = road({
    id:'three-leg-model-table', title:'Три участка пути', family:'road-average-distance', question:'averageSpeed',
    givens:{speeds:[60,100,120], distances:[120,200,160]}, answer:{value:'90',unit:'km/h'},
  })
  await page.setViewportSize({width:1024,height:768})
  const document = {lesson,notes:[]}
  const draft = {...document,version:requiredLessonDocumentVersion(document)}
  await page.addInitScript(({key, draft}) => {
    localStorage.setItem(key, JSON.stringify(draft))
  }, {key:DRAFT_STORAGE_KEY,draft})
  await page.goto('/motion/')
  await expect(page.getByRole('heading',{name:'Три участка пути',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()

  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  const model = proof.getByRole('table',{name:'Величины движения',exact:true})
  await expect(model.getByRole('row')).toHaveCount(5)
  const thirdLeg = model.getByRole('row',{name:/Участок 3/u})
  await expect(thirdLeg.getByRole('cell',{name:'160',exact:true})).toBeVisible()
  await expect(thirdLeg).toContainText('4/3')
  const total = model.getByRole('row',{name:/Итого/u})
  await expect(total.getByRole('cell',{name:'480',exact:true})).toBeVisible()
  await expect(total).toContainText('16/3')
  await expect(proof.getByTestId('solver-answer')).toHaveText('90 км/ч')

  await proof.getByRole('button',{name:'По моментам',exact:true}).click()
  const readings = proof.getByRole('table')
  const minute240 = readings.getByRole('button',{name:/240 мин/u})
  const reading240 = readings.getByRole('row').filter({has:page.getByRole('button',{name:/240 мин/u})})
  await expect(reading240.getByRole('cell',{name:'320',exact:true})).toBeVisible()
  await minute240.click()
  await expect(page.getByRole('slider',{name:'Шкала времени'})).toHaveAttribute('aria-valuetext','240 мин')
  await proof.getByRole('button',{name:'Решение',exact:true}).click()
  await expect(model).toBeVisible()
})

test('a symbolic average keeps the unknown route length and has no playback in the proof', async ({page}) => {
  await page.goto('/motion/?lesson=fipi-mr2026-basic-20.2')
  await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
  await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()

  const proof = page.getByRole('region',{name:'Автоматический разбор'})
  await expect(proof.getByRole('table')).toContainText('d/30')
  await expect(proof.getByRole('table').getByRole('button')).toHaveCount(0)
  await expect(proof.getByTestId('solver-answer')).toHaveText('60 км/ч')
  const stage = page.getByRole('region',{name:'Сцена и шкала времени'})
  await expect(stage.getByText('Условие определяет ответ задачи')).toBeVisible()
  await expect(stage.getByText(/Пробные сцены могут отличаться.*длина одного участка/iu)).toBeVisible()
  await expect(page.getByRole('slider',{name:'Шкала времени'})).toBeHidden()
  await stage.getByRole('button',{name:'Показать пробную сцену'}).click()
  await expect(stage.getByRole('button',{name:'Скрыть пробную сцену'})).toHaveAttribute('aria-pressed','true')
  await expect(proof.getByTestId('solver-answer')).toHaveText('60 км/ч')
})

for (const [lesson, table] of [['shared-order', 'Работа по этапам'], ['tank-fill-and-drain', 'Объём воды по этапам']]) {
  test('all five columns of ' + lesson + ' fit on the board', async ({page}) => {
    await page.setViewportSize({width:1440,height:900})
    await page.goto('/motion/?lesson=' + lesson)
    await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
    await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()

    const scroller = page.getByRole('region',{name:table,exact:true})
    await expect(scroller.getByRole('columnheader')).toHaveCount(5)
    await expect.poll(() => scroller.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
    await expect(scroller).not.toHaveAttribute('tabindex')
    if (lesson === 'shared-order') {
      await page.getByRole('article',{name:'Шаг 1'}).getByRole('button',{name:/120 мин.*Конец этапа/u}).click()
      await expect(page.getByTestId('scene-view')).toHaveAttribute('data-stock','12')
    }
  })
}

test.describe('a worked model table on a phone', () => {
  test.use({viewport:{width:390,height:844},hasTouch:true})

  test('the duration column fits and the stop row seeks the scene', async ({page}) => {
    await page.goto('/motion/?lesson=ege-road-average-distance-03')
    await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
    await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()

    const scroller = page.getByRole('region',{name:'Величины движения',exact:true})
    const durations = scroller.getByRole('columnheader',{name:'Время, ч',exact:true})
    await expect(durations).toBeVisible()
    await expect.poll(() => scroller.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
    await expect(scroller.getByRole('cell',{name:'20 мин = 1/3 ч',exact:true})).toBeVisible()
    await scroller.getByRole('button',{name:/Остановка.*55 мин/u}).tap()
    await expect(page.getByRole('slider',{name:'Шкала времени'})).toHaveAttribute('aria-valuetext','55 мин')
  })

  test('symbolic durations each stay on one line', async ({page}) => {
    await page.goto('/motion/?lesson=fipi-mr2026-profile-10.2')
    await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
    await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()

    const model = page.getByRole('table',{name:'Величины движения',exact:true})
    for (const duration of ['S / x', '0,5S / (x − 7)', '0,5S / 72']) {
      const cell = model.getByRole('cell',{name:duration,exact:true})
      await expect(cell).toBeInViewport({ratio:1})
      const lines = await cell.evaluate(element => {
        const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
        const range = document.createRange()
        const tops = new Set<number>()
        while (texts.nextNode()) {
          range.selectNodeContents(texts.currentNode)
          for (const bounds of range.getClientRects()) tops.add(bounds.top)
        }
        return tops.size
      })
      expect(lines).toBe(1)
    }
  })

  test('wider stock tables keep the last column reachable by scrolling', async ({page}) => {
    await page.goto('/motion/?lesson=tank-fill-and-drain')
    await page.getByRole('button',{name:'Открыть урок',exact:true}).click()
    await page.getByRole('button',{name:'Разобрать задачу',exact:true}).click()

    const scroller = page.getByRole('region',{name:'Объём воды по этапам',exact:true})
    await expect(scroller).toHaveAttribute('tabindex','0')
    await scroller.focus()
    await scroller.press('ArrowRight')
    await expect.poll(() => scroller.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
  })
})
