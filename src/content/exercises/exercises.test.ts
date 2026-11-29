import {describe,expect,it} from 'vitest'
import {exercises} from './index'
import {createTaskSnapshot,openTaskCopy} from '../../sharing/snapshot'
import {illustrationIssues} from '../../domain/illustration'
import {compileScene} from '../../domain/simulation'
import {solve} from '../../solver/solve'
import {q} from '../../domain/rational'
import {builtinDocument} from '../taskbookMetadata'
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
    const copy = openTaskCopy(createTaskSnapshot(doc,{publicIllustrations}))
    expect(resolveStatement(copy).text).toBe(resolveStatement(doc).text)
    for (const p of copy.lesson.parameters) if (!p.given) p.value = '413'
    const result = solve(copy.lesson)
    expect(result.status,result.answer).toBe('solved')
    expect(q(result.answer.match(/-?\d+(?:[.,/]\d+)?/u)![0]).cmp(exercise.answer),result.answer).toBe(0)
  })
})
