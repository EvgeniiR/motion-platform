import { describe, expect, it } from 'vitest'
import { generateStatementQuestion } from '../statement'
import { requiredLessonDocumentVersion, decodeLessonDocument } from '../../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot } from '../../sharing/snapshot'
import { solve } from '../../solver/solve'
import { resolveScene } from '../../solver/sceneInference'
import { validateLesson } from '../../domain/validation'
import { workRing } from './workRing'
import type { TaskRow } from './builder'

function row(family: string, question: string, givens: TaskRow['givens'], answer: TaskRow['answer']): TaskRow {
  return {id:family, title:family, family, question, givens, answer}
}

describe('editable work and circular taskbook scenes', () => {
  it('recalculates completion when the first worker finishes before the second can join', () => {
    const lesson = workRing(row('work-stagger', 'completionHours', {
      target:130, firstRate:20, secondRate:10, delayHours:2,
    }, {value:'5', unit:'h'}))
    const delayed = solve(lesson)
    expect(delayed.answer).toBe('5 ч от начала')
    expect(delayed.steps.some(step => step.methodKey?.startsWith('simultaneous-work:'))).toBe(false)
    lesson.parameters.find(p => p.id === 'target')!.value = '30'
    const result = solve(lesson)
    expect(result.answer).toBe('1,5 ч от начала')
    expect(result.evidence?.kind === 'stock' && result.evidence.rows.at(-1)?.minutes).toBe('90')
    expect(generateStatementQuestion(lesson)).toContain('Через сколько часов будет готова партия из 30 шт., если считать с момента, когда')
    expect(result.steps.at(-1)?.body).toContain('30 ÷ 20 = 1,5 ч')
    lesson.scene.initialStock = '30'
    expect(solve(lesson).answer).toBe('0 ч от начала')
  })

  it('keeps the requested time unit on private and public round trips and checks its wire version', () => {
    const lesson = workRing(row('work-solo-to-together', 'togetherHours', {soloHours:[4,12]}, {value:'3',unit:'h'}))
    const solution = solve(lesson)
    expect(solution.steps.slice(-2).map(s => s.title)).toEqual(['Складываем производительности','Находим время совместной работы'])
    expect(solution.steps.map(s => s.body).join(' ')).toContain('1/4 + 1/12 = 1/3')
    const doc = {version:8 as const, lesson, notes:[]}
    expect(requiredLessonDocumentVersion(doc)).toBe(8)
    expect(decodeLessonDocument(doc).lesson.question).toEqual(lesson.question)
    expect(() => decodeLessonDocument({...doc, version:7})).toThrow()
    const snapshot = createTaskSnapshot(doc)
    expect(snapshot.version).toBe(6)
    expect(decodeTaskSnapshot(snapshot).lesson.question).toEqual(lesson.question)
    expect(() => decodeTaskSnapshot({...snapshot, version:5})).toThrow()
    expect(() => validateLesson({...lesson, question:{...lesson.question, answerUnit:'day'}})).toThrow()
    lesson.question = {kind:'stockTarget', target:{param:'order'}}
    expect(solve(lesson).answer).toBe('180 мин от начала')
  })

  it('preserves finite-work completion in the private and public formats', () => {
    const lesson = workRing(row('work-stagger', 'completionHours', {
      target:130, firstRate:20, secondRate:10, delayHours:2,
    }, {value:'5', unit:'h'}))
    const doc = {version:13 as const, lesson, notes:[]}
    expect(requiredLessonDocumentVersion(doc)).toBe(13)
    expect(decodeLessonDocument(doc).lesson.scene.finiteWork).toBe(true)
    expect(() => decodeLessonDocument({...doc,version:12})).toThrow('requires document version 13')
    const snapshot = createTaskSnapshot(doc)
    expect(snapshot.version).toBe(10)
    expect(decodeTaskSnapshot(snapshot).lesson.scene.finiteWork).toBe(true)
    expect(() => decodeTaskSnapshot({...snapshot,version:9})).toThrow()
  })

  it('changes rate after either observed ring overtake is moved', () => {
    const lesson = workRing(row('ring-observed-overtakes', 'secondSpeed', {
      lapLength:480, delayMinutes:4, firstOvertakeMinutes:4, nextOvertakeMinutes:6,
    }, {value:'160',unit:'m/min'}))
    lesson.parameters.find(p => p.id === 'secondSpeed')!.value = '400'
    const original = solve(lesson)
    expect(original.answer).toBe('160 м/мин')
    expect(original.steps[0].moment).toEqual({minutes:'8',caption:'Первый обгон'})
    expect(original.steps[1].body).toContain('первый ещё не прошёл целый круг')
    expect(original.steps[1].moment).toEqual({minutes:'4',caption:'Старт второго участника'})
    const edited = structuredClone(lesson)
    delete edited.parameters.find(p => p.id === 'leadFraction')!.domain
    const withoutBound = solve(edited)
    expect(withoutBound.answerKey).toBe('160')
    expect(withoutBound.steps.map(s => s.body).join(' ')).not.toContain('ещё не прошёл целый круг')
    lesson.parameters.find(p => p.id === 'firstOvertakeMinutes')!.value = '2'
    const moved = solve(lesson)
    expect(moved.answer).toBe('120 м/мин')
    expect(moved.steps[0].moment?.minutes).toBe('6')
    expect(moved.steps[1].moment?.minutes).toBe('4')
    const view = resolveScene(lesson)
    expect(view.kind).toBe('absolute')
    if (view.kind === 'absolute') {
      const [first, second] = view.simulation.stateAt('6').actors
      expect(first.position.mod(480).toString()).toBe(second.position.mod(480).toString())
    }
    lesson.parameters.find(p => p.id === 'firstOvertakeMinutes')!.value = '7'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('uses the entire directed lead and only counts passes strictly after the cutoff', () => {
    const lesson = workRing(row('ring-pursuit', 'meeting', {
      lapLength:400, firstSpeed:130, secondSpeed:110, gap:350, ordinal:2,
    }, {value:'37.5',unit:'min'}))
    if (lesson.question.kind !== 'firstCoincidence') throw Error('Expected a circular meeting')
    lesson.question.afterMinutes = '35/2'
    const result = solve(lesson)
    expect(result.answerKey).toBe('115/2')
    const text = result.steps.map(s => s.body).join(' ')
    expect(text).toContain('350 ÷ 20 = 17,5 мин')
    expect(text).toContain('17,5 + 40 = 57,5 мин')
    expect(text).not.toContain('в долях круга')
  })

  it('checks that the three observed pairs imply three positive individual contributions', () => {
    const lesson = workRing(row('work-pairs', 'togetherHours', {
      firstSecondHours:9, firstThirdHours:12, secondThirdHours:18,
    }, {value:'8',unit:'h'}))
    expect(solve(lesson).answer).toBe('8 ч от начала')
    lesson.parameters.find(p => p.id === 'firstSecondHours')!.value = '1'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('honors a changed answer unit independently of the comparison rate period', () => {
    const lesson = workRing(row('work-together-difference', 'slowerHours', {
      togetherHours:2, timeDifferenceHours:3,
    }, {value:'6',unit:'h'}))
    expect(solve(lesson).answer).toBe('6 ч')
    lesson.question = {kind:'stockTarget', target:'1', answerUnit:'min'}
    expect(solve(lesson).answer).toBe('360 мин')
    expect(solve(lesson).steps.at(-1)?.body).toContain('6 ч = 360 мин')
    expect(generateStatementQuestion(lesson)).toContain('За сколько минут')
  })
})
