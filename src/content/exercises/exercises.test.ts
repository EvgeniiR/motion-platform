import {describe,expect,it} from 'vitest'
import {exerciseById,exercises} from './index'
import {createTaskSnapshot,openTaskCopy} from '../../sharing/snapshot'
import {illustrationIssues} from '../../domain/illustration'
import {compileScene} from '../../domain/simulation'
import {solve} from '../../solver/solve'
import {q} from '../../domain/rational'
import {builtinDocument} from '../taskbookMetadata'
import {displayDocument,documentForIndependentCopy} from '../builtinLocale'
import {withAppLocale} from '../../i18n/locale'
import {varyLesson} from '../../variants/sources'
import {resolveStatement} from '../statementBindings'
import {decodeLessonDocument} from '../../library/storage'

describe('local exercise collection', () => {
  it('contains every additional exercise once', () => {
    expect(new Set(exercises.map(e => e.id)).size).toBe(109)
  })

  it('requires the declared speed graph to identify a unique match', () => {
    const doc = builtinDocument(exercises.find(e => e.id === 'exercise-speed-chart')!.lesson)
    const snapshot = createTaskSnapshot(doc)
    expect(doc.version).toBe(12)
    expect(snapshot.version).toBe(9)
    expect(() => decodeLessonDocument({...doc,version:11})).toThrow()
    const lesson = structuredClone(doc.lesson)
    for (const stage of lesson.scene.actors[0].stages) {
      stage.rate = '0'
      if (stage.graph) {
        stage.graph.from = '0'
        stage.graph.to = '0'
      }
    }
    expect(solve(lesson).status).toBe('unsupported')
  })

  it.each(exercises)('$id opens with its own editable condition and solution', exercise => {
    const doc = decodeLessonDocument(JSON.parse(JSON.stringify(builtinDocument(exercise.lesson))))
    expect(illustrationIssues(doc.lesson,compileScene(doc.lesson))).toEqual([])
    expect(resolveStatement(doc)).toMatchObject({missing:0,unknown:0})
    if (exercise.id === 'exercise-speed-chart') {
      expect(doc.lesson.scene.actors[0].stages.filter(s => s.graph)).toHaveLength(11)
    }
    const publicIllustrations = Object.fromEntries(doc.lesson.parameters.filter(p => !p.given).map(p => [p.id,p.value]))
    const copy = openTaskCopy(createTaskSnapshot(documentForIndependentCopy(doc),{publicIllustrations}))
    expect(resolveStatement(copy).text).toBe(resolveStatement(doc).text)
    for (const p of copy.lesson.parameters) if (!p.given) p.value = '413'
    const result = solve(copy.lesson)
    expect(result.status,result.answer).toBe('solved')
    expect(q(result.answer.match(/-?\d+(?:[.,/]\d+)?/u)![0]).cmp(exercise.answer),result.answer).toBe(0)
  })
  it.each(exercises.filter(exercise => exercise.derivation))('$id explains its givens in both languages and independent copies', exercise => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const visible = documentForIndependentCopy(builtinDocument(exercise.lesson))
      const publicIllustrations = Object.fromEntries(visible.lesson.parameters.filter(p => !p.given).map(p => [p.id,p.value]))
      const copy = openTaskCopy(createTaskSnapshot(visible,{publicIllustrations}))
      for (const p of copy.lesson.parameters) if (!p.given) p.value = '413'
      const result = solve(copy.lesson)
      expect(result).toMatchObject({status:'solved',answerKey:q(exercise.answer).toString()})
      expect(result.steps.map(step => step.title)).toEqual(exercise.derivation!.steps.map(([titles]) =>
        titles[locale === 'ru' ? 0 : 1]))
      expect(result.steps.some(step => /\{\w+!?\}/u.test(step.body))).toBe(false)
    })
  })

  it('explains a numeric apprentice variant from its current shares and times', () => {
    const original = builtinDocument(exerciseById.get('exercise-apprentice')!.lesson)
    withAppLocale('en', () => {
      const visible = displayDocument(original)
      expect(resolveStatement(visible).text).toContain('complete an order of that same size together')
      const lesson = varyLesson(visible.lesson, {'parameter:ratio':'3'})
      lesson.id = 'a-teachers-own-variant'
      const result = solve(lesson)
      expect(result).toMatchObject({status:'solved',answerKey:'21/2'})
      expect(result.steps[0].body).toContain('3 ÷ 4 = 0.75')
      expect(result.steps[1].body).toContain('13.5 h')
      expect(result.steps[2].body).toContain('13.5 − 3 = 10.5 h')
    })
  })

  it.each([
    ['exercise-split-speed', '2S / x = S / 24 + S / (x + 16)', '2 / x = 1 / 24 + 1 / (x + 16)', '32'],
    ['exercise-split-speed-threshold', '2S / x = S / (x − 13) + S / 78', '2 / x = 1 / (x − 13) + 1 / 78', '52'],
  ])('%s cancels the length of one half from equal travel times', (id, times, normalized, answer) => {
    const lesson = exerciseById.get(id)!.lesson
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const result = solve(lesson)
      expect(result).toMatchObject({status:'solved',answerKey:answer})
      const body = result.steps[0].body
      expect(body).toContain(locale === 'ru' ? 'S — длина одной половины пути' : 'S be the length of either half of the route')
      expect(body).toContain(times + '.')
      expect(body).toContain(normalized + '.')
    })
  })

  it('keeps the ordinary proof after an equation edit even if the number stays the same', () => {
    const lesson = structuredClone(exerciseById.get('exercise-cars-after-passing')!.lesson)
    lesson.relations![0].right = '7.5'
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answerKey:'15/2'})
    expect(result.steps.every(step => !step.methodKey?.startsWith('exercise-derivation'))).toBe(true)
  })

})
