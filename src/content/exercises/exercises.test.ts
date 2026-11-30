import {describe,expect,it} from 'vitest'
import {exerciseById,exercises} from './index'
import {createTaskSnapshot,openTaskCopy} from '../../sharing/snapshot'
import {illustrationIssues} from '../../domain/illustration'
import {compileScene} from '../../domain/simulation'
import {solve} from '../../solver/solve'
import {q} from '../../domain/rational'
import {resolveQuantity} from '../../domain/units'
import {proofMoments} from '../../solver/evidence'
import {resolveScene} from '../../solver/sceneInference'
import {builtinDocument} from '../taskbookMetadata'
import {catalog} from '../catalog'
import {displayDocument,documentForIndependentCopy} from '../builtinLocale'
import {varyLesson} from '../../variants/sources'
import {resolveStatement} from '../statementBindings'
import {decodeLessonDocument} from '../../library/storage'
import {withAppLocale} from '../../i18n/locale'

describe('local exercise collection', () => {
  it('states the common departure in the meeting problem and the duration comparison in independent runs', () => {
    const statement = (id:string) => resolveStatement(builtinDocument(exercises.find(row => row.id === id)!.lesson)).text
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      expect(statement('exercise-sea-flight')).toContain(locale === 'ru'
        ? 'Найдите среднюю скорость за весь путь' : 'Find the average speed over the whole trip')
      const meeting = statement('exercise-cycle-duration')
      expect(meeting).toContain(locale === 'ru' ? 'одновременно выезжают' : 'set off at the same time')
      expect(meeting).toContain(locale === 'ru' ? 'постоянной скоростью' : 'constant speed')
      const work = statement('exercise-worker-different-slow')
      expect(work).toContain(locale === 'ru' ? 'на 2 ч меньше времени' : 'takes 2 h less time')
      expect(work).toMatch(locale === 'ru' ? /99 шт\..*110 шт\./u : /99 items.*110 items/u)
      const pipes = statement('exercise-pipe-equal-fast')
      expect(pipes).toContain(locale === 'ru' ? 'на 1 мин меньше времени' : 'takes 1 min less time')
      expect(pipes).toContain(locale === 'ru' ? 'двух независимых опытах' : 'separate trials')
    })
  })

  it('counts all possible unit-jump endpoints from the disclosed jump count', () => {
    const lesson = structuredClone(exercises.find(row => row.id === 'exercise-grasshopper')!.lesson)
    const count = lesson.parameters.find(parameter => parameter.id === 'n')!
    const unknown = lesson.parameters.find(parameter => !parameter.given)!
    unknown.value = '413'
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'7'})
    expect(solve(lesson).steps.map(step => step.body).join(' ')).toMatch(/2k − 6.*6 \+ 1 = 7\./u)
    count.value = '4'
    const english = withAppLocale('en', () => solve(lesson))
    expect(english).toMatchObject({status:'solved',answer:'5'})
    expect(english.steps.map(step => step.body).join(' ')).toMatch(/2k − 4.*4 \+ 1 = 5 endpoints/u)
    lesson.scene.actors[0].initial = '1'
    expect(solve(lesson).steps[0].body).not.toContain('2k − 4')
    expect(solve(lesson).steps[0].body).not.toContain('= 5 1')
  })

  it('contains every additional exercise once', () => {
    expect(new Set(exercises.map(e => e.id)).size).toBe(109)
  })

  it.each([
    ['exercise-train-overtake', '400', '1', 1],
    ['exercise-train-crossing', '300', '3/5', -1],
  ] as const)('%s shows the initial contact and complete clearance at the proved times', (id, answer, elapsed, heading) => {
    const {lesson} = exerciseById.get(id)!
    const result = solve(lesson)
    expect(result.answerKey).toBe(answer)
    expect(proofMoments(result).map(moment => moment.minutes)).toEqual(['0', elapsed])

    const view = resolveScene(lesson)
    if (view.kind !== 'absolute') throw new Error('Expected determined trains')
    const [firstOpening, secondOpening] = view.simulation.stateAt(0).actors
    const [firstClosing, secondClosing] = view.simulation.stateAt(elapsed).actors
    expect(secondOpening.rate.cmp(0)).toBe(heading)
    expect(firstOpening.position).toEqual(secondOpening.leftEnd)
    expect(firstClosing.leftEnd).toEqual(secondClosing.position)
  })

  it.each([
    ['exercise-train-pole', '800', '3/5', 'pole', 'pole'],
    ['exercise-train-wood', '600', '1', 'wood-entry', 'wood-exit'],
  ] as const)('%s places the timing landmarks at the train endpoints', (id, answer, elapsed, entry, exit) => {
    const {lesson} = exerciseById.get(id)!
    const result = solve(lesson)
    expect(result.answerKey).toBe(answer)
    expect(proofMoments(result).map(({minutes,markId}) => [minutes,markId])).toEqual([['0',entry],[elapsed,exit]])

    const view = resolveScene(lesson)
    if (view.kind !== 'absolute') throw new Error('Expected a determined train')
    const at = (id: string) => resolveQuantity(view.lesson.scene.landmarks.find(mark => mark.id === id)!.at, view.lesson.parameters, 'm')
    expect(view.simulation.stateAt(0).actors[0].position).toEqual(at(entry))
    expect(view.simulation.stateAt(elapsed).actors[0].leftEnd).toEqual(at(exit))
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
    const lesson = catalog.find(lesson => lesson.id === exercise.id)!
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const visible = documentForIndependentCopy(builtinDocument(lesson))
      const expectedTitles = exercise.derivation!.steps.map(([titles]) => titles[locale === 'ru' ? 0 : 1])
      expect(solve(visible.lesson).steps.map(step => step.title)).toEqual(expectedTitles)
      const publicIllustrations = Object.fromEntries(visible.lesson.parameters.filter(p => !p.given).map(p => [p.id,p.value]))
      const copy = openTaskCopy(createTaskSnapshot(visible,{publicIllustrations}))
      for (const p of copy.lesson.parameters) if (!p.given) p.value = '413'
      const result = solve(copy.lesson)
      expect(result).toMatchObject({status:'solved',answerKey:q(exercise.answer).toString()})
      expect(result.steps.map(step => step.title)).toEqual(expectedTitles)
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
      expect(result.steps[1].model).toMatchObject({
        columns:['Share of the order', 'Time for the whole order, h', 'Time worked, h'],
        rows:[
          {label:'Apprentice',values:['0.75','18','18 × 0.75 = 13.5']},
          {label:'Turner',values:['0.25','12','12 × 0.25 = 3']},
        ],
      })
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
      const {body, model} = result.steps[0]
      expect(body).toContain(locale === 'ru' ? 'S — длина одной половины пути' : 'S be the length of either half of the route')
      expect(model?.rows).toHaveLength(3)
      expect(model?.followup).toContain(times + '.')
      expect(model?.followup).toContain(normalized + '.')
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
