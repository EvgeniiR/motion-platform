import { expect, test, type Page } from '@playwright/test'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

async function draft(page: Page): Promise<LessonDocument> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY)
}

test('an English scene editor keeps the canonical built-in wording when a number changes', async ({page}) => {
  await page.goto('/motion/?lesson=track-lap&lang=en')
  await page.getByRole('button', {name:'Open lesson', exact:true}).click()
  await expect.poll(async () => (await draft(page)).lesson.id).toBe('track-lap')
  const before = (await draft(page)).lesson

  await page.getByRole('button', {name:'Edit scene', exact:true}).click()
  const editor = page.getByRole('dialog', {name:'Scene settings'})
  await expect(editor.getByRole('textbox', {name:'Lesson title'})).toHaveValue('Meeting on a circular track')
  await editor.getByRole('textbox', {name:'Lap length, km', exact:true}).fill('18')
  await editor.getByRole('button', {name:'Apply', exact:true}).click()
  await expect(editor).toBeHidden()

  const updated = structuredClone(before)
  updated.parameters.find(p => p.id === 'lap-length')!.value = '18'
  await expect.poll(async () => (await draft(page)).lesson).toEqual(updated)
})

test('changing a linked source from the English statement editor keeps the original statement nodes', async ({page}) => {
  await page.goto('/motion/?lesson=ege-road-average-time-01&lang=en')
  await page.getByRole('button', {name:'Open lesson', exact:true}).click()
  await expect.poll(async () => (await draft(page)).lesson.id).toBe('ege-road-average-time-01')
  const before = await draft(page)
  expect(before.statement?.nodes[0]).toMatchObject({kind:'text', text:expect.stringMatching(/[а-я]/i)})

  await page.getByRole('button', {name:'Edit statement', exact:true}).click()
  const editor = page.getByRole('dialog', {name:'Edit statement'})
  const text = editor.getByRole('textbox', {name:'Statement text'})
  await expect(text).toContainText('A mobile library drives')
  await text.locator('[data-reference-id]').nth(1).click()
  await editor.getByRole('button', {name:'Edit value', exact:true}).click()
  const settings = page.getByRole('dialog', {name:'Scene settings'})
  await settings.getByRole('textbox', {name:'Value', exact:true}).fill('41')
  await settings.getByRole('button', {name:'Apply', exact:true}).click()
  await expect(settings).toBeHidden()
  await expect(text.locator('[data-reference-id]').nth(1)).toContainText('41')
  await editor.getByRole('button', {name:'Apply', exact:true}).click()
  await expect(editor).toBeHidden()
  await expect.poll(async () => (await draft(page)).statement).toEqual(before.statement)
  expect((await draft(page)).lesson.parameters.find(p => p.id === 'speeds0')?.value).toBe('41')
})

test('an English trial caption stays distinct from a teacher-entered name and joins the selected group by identity', async ({page}) => {
  const lessonId = 'ege-road-recover-delay-01'
  await page.goto('/motion/?lesson=' + lessonId + '&lang=en')
  await page.getByRole('button', {name:'Open lesson', exact:true}).click()
  await expect.poll(async () => (await draft(page)).lesson.id).toBe(lessonId)
  const editor = page.getByRole('dialog', {name:'Scene settings'})
  const trial = editor.getByRole('textbox', {name:'Participant trial', exact:true})
  const existing = editor.getByRole('combobox', {name:'Existing trial', exact:true})
  async function editTrial(actor: string) {
    await page.getByRole('button', {name:'Edit scene', exact:true}).click()
    await editor.getByRole('button', {name:'Participants', exact:true}).click()
    await editor.getByRole('combobox', {name:'Selected participant', exact:true}).selectOption(actor)
    await editor.getByText('Appearance and removal', {exact:true}).click()
  }
  async function apply() {
    await editor.getByRole('button', {name:'Apply', exact:true}).click()
    await expect(editor).toBeHidden()
  }
  const trialIds = async () => (await draft(page)).lesson.scene.actors.map(actor => actor.trialId)
  const original = await trialIds()

  await editTrial('plan')
  await expect(trial).toHaveValue('On schedule')
  await expect(existing.locator('option')).toContainText(['On schedule', 'Actual journey'])
  await trial.focus()
  await apply()
  await expect.poll(trialIds).toEqual(original)

  await editTrial('actual')
  await trial.fill('On schedule')
  await expect(trial).toHaveValue('On schedule')
  await expect(existing.locator('option')).toContainText(['On schedule (2)', 'On schedule'])
  await apply()
  await expect.poll(trialIds).toEqual([original[0], 'On schedule'])

  await editTrial('actual')
  await existing.focus()
  await existing.selectOption({label:'On schedule (2)'})
  await expect(existing).toBeFocused()
  await expect(trial).toHaveValue('On schedule')
  await apply()
  await expect.poll(trialIds).toEqual([original[0], original[0]])
})
