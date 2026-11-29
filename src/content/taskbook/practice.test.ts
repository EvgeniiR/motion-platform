import { describe, expect, it } from 'vitest'
import { illustrationIssues } from '../../domain/illustration'
import { q } from '../../domain/rational'
import { compileScene } from '../../domain/simulation'
import { displayUnit } from '../../domain/units'
import { decodeLessonFile, encodeLessonFile } from '../../library/lessonFile'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../../sharing/snapshot'
import { isOriginalBuiltin } from '../../library/builtinLinks'
import { serializeLessonDocument } from '../../library/storage'
import { variantBasis } from '../../variants/model'
import { solve } from '../../solver/solve'
import { catalog } from '../catalog'
import { documentForIndependentCopy } from '../builtinLocale'
import { mathTopicsFor } from '../catalogTopics'
import { resolveStatement } from '../statementBindings'
import { bankProblems, builtinDocument, taskbookMetadataFor } from '../taskbookMetadata'
import { practiceProblems } from './rows'
import { additionalCases } from './additionalCases'

describe('the authored exam practice collection', () => {
  const keyed = [...practiceProblems, ...additionalCases.map(item => ({id:item.id, answer:item.expected}))]
  it.each(keyed)('$id runs, solves from its premises in the requested unit and keeps its question editable', row => {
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
    expect(unit ?? '').toBe(displayUnit(row.answer.unit))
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

  it.each(additionalCases)('$id keeps its stated problem and solver result when carried to another classroom', async row => {
    const doc = builtinDocument(catalog.find(lesson => lesson.id === row.id)!)
    const original = resolveStatement(doc).text
    const expected = solve(doc.lesson).answer
    const publicIllustrations = Object.fromEntries(doc.lesson.parameters.filter(p => !p.given).map(p => [p.id, p.value]))
    const file = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text()))
    const snapshot = createTaskSnapshot(documentForIndependentCopy(doc), {publicIllustrations})
    const publicCopy = openTaskCopy(decodeTaskSnapshot(JSON.parse(JSON.stringify(snapshot))))
    for (const other of [file, publicCopy]) {
      expect(resolveStatement(other).text).toBe(original)
      expect(solve(other.lesson).answer).toBe(expected)
    }
  })

  it('invalidates variant cards when a season changes current or two accumulation experiments are combined', () => {
    const river = structuredClone(catalog.find(lesson => lesson.id === 'river-seasonal-speed-ratios')!)
    const before = variantBasis({lesson:river})
    river.scene.actors[0].current = '7'
    expect(variantBasis({lesson:river})).not.toBe(before)
    const tank = structuredClone(catalog.find(lesson => lesson.scene.environment === 'tank' && lesson.scene.independentStocks)!)
    const independent = variantBasis({lesson:tank})
    delete tank.scene.independentStocks
    expect(variantBasis({lesson:tank})).not.toBe(independent)
  })

  it('keeps source links disambiguated and every related practice link usable', () => {
    expect(bankProblems.length).toBeGreaterThanOrEqual(100)
    expect(new Set(bankProblems.map(row => row.id)).size).toBe(bankProblems.length)
    for (const extra of additionalCases) {
      expect(extra.sourceIds.length).toBeGreaterThan(0)
      for (const id of extra.sourceIds) {
        const row = bankProblems.find(item => item.id === id)
        expect(row?.relatedLessonId).toBe(extra.id)
        expect(row?.exactLessonId).not.toBe(extra.id)
      }
    }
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
