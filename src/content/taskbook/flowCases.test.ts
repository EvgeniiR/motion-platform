import { describe, expect, it } from 'vitest'
import { format } from '../../solver/facts'
import { q } from '../../domain/rational'
import { compileScene } from '../../domain/simulation'
import { validateLesson } from '../../domain/validation'
import { displayUnit } from '../../domain/units'
import { solve } from '../../solver/solve'
import { resolveScene } from '../../solver/sceneInference'
import { encodeLessonFile, decodeLessonFile } from '../../library/lessonFile'
import { requiredLessonDocumentVersion, serializeLessonDocument, decodeLessonDocument } from '../../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../../sharing/snapshot'
import { flowCases } from './flowCases'

describe('measured and joint pump experiments', () => {
  it.each(flowCases)('$id derives the exact answer from the givens and carries them in a public copy', async item => {
    const lesson = item.build()
    const proof = solve(lesson)
    expect(proof.status, proof.steps.map(step => step.body).join(' ')).toBe('solved')
    expect(proof.answer.replace(' от начала','')).toBe(format(q(item.expected.value)) + ' ' + displayUnit(item.expected.unit))
    const version = requiredLessonDocumentVersion({lesson,notes:[]})
    const doc = serializeLessonDocument({lesson,version,notes:[]})
    const portable = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text()))
    expect(solve(portable.lesson).answer).toBe(proof.answer)
    const publicIllustrations = Object.fromEntries(lesson.parameters.filter(p => !p.given).map(p => [p.id,p.value]))
    const snapshot = createTaskSnapshot(doc,{publicIllustrations})
    expect(solve(openTaskCopy(snapshot).lesson).answer).toBe(proof.answer)
    if (lesson.scene.independentStocks) {
      expect([doc.version,snapshot.version]).toEqual([9,7])
      expect(() => decodeLessonDocument({...doc,version:8})).toThrow()
      expect(() => decodeTaskSnapshot({...snapshot,version:6})).toThrow()
    }
    expect(resolveScene(lesson).kind).toBe('absolute')
    lesson.parameters.filter(p => !p.given).forEach(p => {p.value = '37'})
    expect(solve(lesson).answer).toBe(proof.answer)
  })

  it('measures each independent vessel on its own clock and stops its inlet at capacity', () => {
    const lesson = flowCases.find(x => x.id.endsWith('greenhouse-lines'))!.build()
    const solved = solve(lesson)
    const model = solved.steps.find(step => step.model)?.model
    expect(model?.rows.map(row => row.values)).toEqual([['x','180/x','180'],['x + 3','120/(x + 3)','120']])
    expect(model?.followup).toContain('180/x − 120/(x + 3) = 7')
    const roots = solved.steps.find(step => step.title === 'Находим возможные корни')?.body
    expect(roots).toContain('x > 0')
    expect(roots).not.toContain('≠ 0')
    const simulation = compileScene(lesson)
    const firstFull = simulation.stateAt(8)
    expect(firstFull.stock).toBeUndefined()
    expect(firstFull.actors.map(a => [a.position.toString(),a.rate.toString()])).toEqual([['96','12'],['120','0']])
    expect(simulation.stateAt(15).actors.map(a => a.position.toString())).toEqual(['180','120'])
    lesson.parameters.find(p => p.id === 'timeGap')!.value = '16/3'
    expect(solve(lesson).answer).toBe('15 л/мин')
    lesson.parameters.find(p => p.id === 'timeGap')!.value = '-2'
    expect(solve(lesson).status).toBe('inconsistent')
    expect(() => validateLesson({...lesson, question:{kind:'stockTarget',target:'2'}})).toThrow()
  })

  it('explains the pair double count and rejects a set requiring a negative pipe flow', () => {
    const lesson = flowCases.find(x => x.id.endsWith('paired-pump-tests'))!.build()
    expect(solve(lesson).steps.map(s => s.body).join(' ')).toContain('каждая труба учтена дважды')
    lesson.parameters.find(p => p.id === 'timeAB')!.value = '1'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('checks independent filling times in the daily rate unit', () => {
    const lesson = flowCases.find(item => item.id.endsWith('greenhouse-lines'))!.build()
    lesson.scene.period = 'day'
    lesson.scene.duration = '28800'
    for (const parameter of lesson.parameters) {
      if (parameter.unit === 'L/min') parameter.unit = 'L/d'
      if (parameter.unit === 'min') parameter.unit = 'd'
    }
    const result = solve(lesson)
    expect(result.answer).toBe('12 л/сут')
    const check = result.steps.find(step => step.title === 'Сверяем результат с измерением')
    expect(check?.body).toContain('180 ÷ 12 = 15 сут')
    expect(check?.body).toContain('15 − 8 = 7 сут')
    expect(check?.moment?.minutes).toBe('21600')
  })
})
