import { expect, test } from '@playwright/test'

for (const lang of ['ru','en']) {
  const ru = lang === 'ru'
  for (const [lesson, end, position, title] of [
    ['ege-road-delayed-catch-01','30','6',ru ? 'Читаем промежуток на оси времени' : 'Read the interval on the time axis'],
    ['ege-road-opposite-delay-02','45','18',ru ? 'Читаем скорость по наклону' : 'Read the speed from the slope'],
    ['fipi-mr2026-basic-20.3','120','150',ru ? 'Читаем скорость по наклону' : 'Read the speed from the slope'],
    ['fipi-mr2026-basic-20.4','300','250',ru ? 'Читаем координату встречи' : 'Read the meeting position'],
  ]) {
    test(lesson + ' reads the requested graph quantity in ' + lang, async ({page}) => {
      await page.setViewportSize(ru ? {width:1366,height:800} : {width:390,height:844})
      await page.goto('/motion/?lesson=' + lesson + '&lang=' + lang)
      await page.getByRole('dialog').getByRole('button',{name:ru ? 'Открыть урок' : 'Open lesson',exact:true}).click()
      await page.locator('[data-open-proof]:visible').first().click()
      const proof = page.locator('.wb-proof-classroom')
      if (lesson === 'ege-road-delayed-catch-01') {
        await expect(proof.getByRole('list',{name:ru ? 'Все шаги решения' : 'All solution steps'}))
          .toContainText(ru ? 'от первого выезда прошло 10 + 20 = 30 мин' : 'the meeting is marked at 10 + 20 = 30 min')
      }
      await proof.getByRole('button',{name:ru ? 'График' : 'Graph',exact:true}).click()
      await expect(proof.getByRole('button',{name:ru ? 'По моментам' : 'By time',exact:true})).toHaveCount(0)
      const plot = proof.getByRole('img',{name:ru ? 'Графическое решение' : 'Solution graph'})
      await expect(plot).toBeVisible()
      await expect(plot.locator('[data-knot-time="' + end + '"] circle')).toHaveCount(1)
      await expect(proof.locator('.cp-evidence-reading')).toContainText(title)
      if (lesson === 'fipi-mr2026-basic-20.3') {
        await expect(proof.locator('.cp-evidence-reading')).toContainText('320 − 170 = 150')
        await expect(proof.locator('.cp-evidence-reading')).toContainText('150 ÷ 2 = 75')
        await expect(plot.getByLabel(ru ? 'Заданный путь до встречи · 170 км' : 'Given distance to the meeting · 170 km')).toHaveText(ru ? '170 км' : '170 km')
      }
      if (lesson === 'fipi-mr2026-basic-20.4') {
        await expect(proof.locator('.cp-evidence-reading')).toContainText('610 − 50 = 560')
        await expect(proof.locator('.cp-evidence-reading')).toContainText('560 ÷ (7/3) = 240')
      }
      const lines = await plot.locator('polyline').evaluateAll(series => series.map(line => {
        const points = (line as SVGPolylineElement).points
        const last = points.getItem(points.length - 1)
        return [last.x,last.y]
      }))
      expect(lines).toHaveLength(2)
      expect(lines[0]).toEqual(lines[1])
      if (lesson.endsWith('-02')) await expect(plot.getByLabel(ru ? 'Изменение времени и координаты' : 'Change in time and position')).toBeVisible()
      if (process.env.MOTION_QA_DIR) await proof.screenshot({path:process.env.MOTION_QA_DIR + '/' + lesson + '-' + lang + '.png'})
      const replay = proof.getByRole('button',{name:ru ? 'Показать встречу на сцене' : 'Show the meeting in the scene',exact:true})
      await expect(replay.locator('svg')).toHaveCSS('width','18px')
      await replay.click()
      await expect(page.getByRole('slider',{name:ru ? 'Шкала времени' : 'Timeline',exact:true})).toHaveAttribute('aria-valuetext',end + (ru ? ' мин' : ' min'))
      const scene = page.getByTestId('scene-view')
      const fipi = lesson.startsWith('fipi-')
      for (const actor of fipi ? ['a-car','b-car'] : ['first','second'])
        await expect(scene.locator('[data-actor-id="' + actor + '"]').first()).toHaveAttribute('data-position',position)
      await expect(scene.locator('[data-proof-landmark="' + (fipi ? 'meet' : 'meeting-point') + '"]')).toBeVisible()
    })
  }
}
