import { describe, expect, it } from 'vitest'
import { illustrationIssues } from '../../domain/illustration'
import { q } from '../../domain/rational'
import { compileScene } from '../../domain/simulation'
import { displayUnit } from '../../domain/units'
import { isOriginalBuiltin } from '../../library/builtinLinks'
import { serializeLessonDocument } from '../../library/storage'
import { solve } from '../../solver/solve'
import { catalog } from '../catalog'
import { mathTopicsFor } from '../catalogTopics'
import { resolveStatement } from '../statementBindings'
import { bankProblems, builtinDocument, taskbookMetadataFor } from '../taskbookMetadata'
import { practiceProblems } from './rows'

describe('the authored exam practice collection', () => {
  it.each(practiceProblems)('$id runs, solves from its premises in the requested unit and keeps its question editable', row => {
    const lesson = catalog.find(item => item.id === row.id)!
    const doc = builtinDocument(lesson)
    expect(illustrationIssues(lesson, compileScene(lesson))).toEqual([])
    expect(isOriginalBuiltin(doc, catalog)).toBe(true)
    expect(mathTopicsFor(row.id).length).toBeGreaterThan(0)
    expect(taskbookMetadataFor(row.id)?.source.url).toMatch(/^https:\/\//u)

    const solution = solve(lesson)
    expect(solution.status).toBe('solved')
    const [answer, unit] = solution.answer.split(' ')
    expect(q(answer.replace('−','-')).toString()).toBe(q(row.answer.value).toString())
    expect(unit).toBe(displayUnit(row.answer.unit))
    expect(solution.steps.length).toBeGreaterThan(0)
    expect(solution.steps.map(step => step.body).join(' ')).not.toContain('+ −')

    const editable = serializeLessonDocument(structuredClone(doc))
    const original = resolveStatement(editable)
    expect(original).toMatchObject({mode:'linked', missing:0, unknown:0})
    for (const parameter of editable.lesson.parameters.filter(p => !p.given)) parameter.value = '123'
    expect(resolveStatement(editable)).toEqual(original)
    expect(solve(editable.lesson).answer).toBe(solution.answer)
    if (editable.lesson.workComparison) {
      editable.lesson.workComparison.questionRun = 'together'
      expect(resolveStatement(editable).text).not.toBe(original.text)
    } else {
      editable.lesson.question = {kind:'custom', text:'Объясните свой способ.'}
      expect(resolveStatement(editable).text).toContain('Объясните свой способ.')
    }
  })

  it('keeps source links disambiguated and every related practice link usable', () => {
    expect(bankProblems.length).toBeGreaterThanOrEqual(100)
    expect(new Set(bankProblems.map(row => row.id)).size).toBe(bankProblems.length)
    for (const row of bankProblems) {
      expect(new URL(row.url).protocol).toBe('https:')
      if (row.relatedLessonId) expect(catalog.some(item => item.id === row.relatedLessonId)).toBe(true)
      if (row.official) expect(row.publisher).toBe('ФИПИ')
    }
  })

  it.each([
    ['ege-road-delayed-catch-01', 'delayMinutes', '15', '30 мин', '45'],
    ['ege-road-opposite-delay-01', 'distance', '30', '52 мин', '72'],
  ])('replays an encounter beyond the original window after editing %s', (id, given, value, answer, minutes) => {
    const lesson = structuredClone(catalog.find(item => item.id === id)!)
    lesson.parameters.find(p => p.id === given)!.value = value
    const result = solve(lesson)
    expect(result.answer).toBe(answer)
    expect(result.steps.some(step => step.moment?.minutes === minutes && step.moment?.markId === 'meeting-point')).toBe(true)
  })
})
