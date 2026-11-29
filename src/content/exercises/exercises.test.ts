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
import {resolveStatement} from '../statementBindings'
import {decodeLessonDocument} from '../../library/storage'

describe('local exercise collection', () => {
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
    const copy = openTaskCopy(createTaskSnapshot(doc,{publicIllustrations}))
    expect(resolveStatement(copy).text).toBe(resolveStatement(doc).text)
    for (const p of copy.lesson.parameters) if (!p.given) p.value = '413'
    const result = solve(copy.lesson)
    expect(result.status,result.answer).toBe('solved')
    expect(q(result.answer.match(/-?\d+(?:[.,/]\d+)?/u)![0]).cmp(exercise.answer),result.answer).toBe(0)
  })
})
