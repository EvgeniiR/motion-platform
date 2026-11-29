import { expect, test } from '@playwright/test'

const problemLink = '/motion/?lesson=exercise-speed-chart'

test('prints checked speed-chart variants with the original question and separate answers', async ({page}) => {
  await page.goto(problemLink)
  const handout = page.getByRole('dialog', {name:'Предпросмотр урока'})
  const statement = await handout.locator('.lesson-handout__statement').innerText()
  await handout.getByRole('button', {name:'Открыть урок', exact:true}).click()
  await page.getByRole('button', {name:'Варианты задачи', exact:true}).click()
  const variants = page.getByRole('dialog', {name:'Варианты задачи'})
  const setUp = variants.getByRole('button', {name:'Настроить печать'})
  await expect(setUp).toBeEnabled({timeout:20000})
  await expect(variants.locator('[data-variant-number]')).toHaveCount(4)
  await setUp.click()
  const mode = variants.getByLabel('Печатать')
  if (!await mode.isVisible()) await variants.getByRole('button', {name:'Параметры печати'}).click()
  await mode.selectOption('both')
  const preview = variants.getByRole('region', {name:'Предпросмотр печати на A4'})
  const cards = preview.locator('.variant-card')
  await expect(cards).toHaveCount(4)
  await expect(cards.locator('.variant-statement')).toHaveText(Array(4).fill(statement))
  const plots = cards.getByRole('img', {name:/Скорость v, км\/ч/})
  await expect(plots).toHaveCount(4)
  for (const plot of await plots.all()) {
    for (const time of ['0', '60', '120', '180', '240', '300']) {
      await expect(plot.getByText(time, {exact:true}).last()).toBeVisible()
    }
  }
  const readings = await cards.locator('.paper-graph-vertices').allTextContents()
  expect(new Set(readings).size).toBe(4)
  const answerKey = preview.locator('.variant-answer-key')
  await expect(answerKey.getByRole('heading', {name:'Ответы для учителя'})).toBeVisible()
  const answers = await answerKey.locator('tbody td').allTextContents()
  expect(answers).toHaveLength(4)
  expect(new Set(answers).size).toBe(4)
  expect(answers).not.toContain('1342')
  for (const answer of answers) expect([...answer].sort().join('')).toBe('1234')
  await page.emulateMedia({media:'print'})
  const paper = page.locator('body > .variant-print-root')
  await expect(paper.locator('.paper-graph')).toHaveCount(4)
  await expect(paper.locator('.variant-page').last().locator('.variant-answer-key')).toBeVisible()
  const pdf = await page.pdf({preferCSSPageSize:true})
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu)).toHaveLength(await paper.locator('.variant-page').count())
})
