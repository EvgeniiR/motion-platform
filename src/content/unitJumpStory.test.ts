import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const sample = () => structuredClone(catalog.find(lesson => lesson.id === 'exercise-grasshopper')!)

it.each(['ru','en'] as const)('states only jump rules and preserves the edited condition in %s', language => withAppLocale(language, () => {
  const lesson = sample()
  const prose = generateStatement(lesson)
  expect(prose).toContain(language === 'ru' ? 'ровно на единицу влево или вправо. Всего прыжков — 6.' : 'exactly one unit left or right. It makes exactly 6 jumps.')
  expect(prose).not.toMatch(/Испытание|Прыжки влево|Leftward jumps|6\s*\+\s*1/u)
  const displayed = () => resolveStatement(builtinDocument(lesson)).text
  expect(displayed()).toBe(withStatementEdition('sceneComparisons', displayed))
}))

it('uses the same rule in a detached copy and keeps the jump count editable', () => {
  const lesson = sample()
  lesson.id = 'teacher-copy-of-a-jump-problem'
  const answer = lesson.parameters.find(parameter => !parameter.given)!
  answer.value = '437'
  const count = lesson.parameters.find(parameter => parameter.id === 'n')!
  const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
  expect(statement.nodes).toContainEqual(expect.objectContaining({kind:'reference', reference:{kind:'parameter', paramId:count.id, field:'value'}}))
  expect(resolveStatement({lesson, statement}).text).toBe(generateStatement(lesson))
  expect(generateStatement(lesson)).not.toContain(answer.value)
  count.value = '8'
  expect(resolveStatement({lesson, statement}).text).toContain('Всего прыжков — 8.')
  expect(resolveStatement({lesson, statement}).text).not.toMatch(/8\s*\+\s*1/u)
  expect(solve(lesson)).toMatchObject({status:'solved', answerKey:'9'})
})

it('does not claim a jump rule for a changed trial geometry', () => {
  const lesson = sample()
  lesson.scene.actors[0].initial = '2'
  expect(generateStatement(lesson)).not.toContain('Кузнечик начинает в точке 0')
})
