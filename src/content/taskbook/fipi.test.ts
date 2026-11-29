import {describe,expect,it} from 'vitest'
import {fipiExamples} from './fipi'
import {compileScene} from '../../domain/simulation'
import {illustrationIssues} from '../../domain/illustration'
import {solve} from '../../solver/solve'
import {resolveScene} from '../../solver/sceneInference'
import {decodeLessonFile, encodeLessonFile} from '../../library/lessonFile'
import {requiredLessonDocumentVersion} from '../../library/storage'
import {createTaskSnapshot, openTaskCopy} from '../../sharing/snapshot'

function example(suffix: string) {
  const item = fipiExamples.find(e => e.id === 'fipi-mr' + suffix)
  if (!item) throw new Error('Missing FIPI example ' + suffix)
  return item.build()
}

// Baseline keys from the numbered examples on pp. 35–36, 64–65 of the 2026
// FIPI guide and p. 53 of the 2025 guide. The edited cases have independent answers.
const cases = [
  ['2026-basic-20.1', '34 км/ч', 'firstSpeed', '306', '306 км/ч'],
  ['2026-basic-20.2', '60 км/ч', 'firstSpeed', '100', '112,5 км/ч'],
  ['2026-basic-20.3', '75 км/ч', 'fromB', '140', '90 км/ч'],
  ['2026-basic-20.4', '250 км', 'distance', '750', '300 км'],
  ['2026-profile-10.1', '12 шт./ч', 'amount', '96', '8 шт./ч'],
  ['2026-profile-10.2', '63 км/ч', 'lastSpeed', '105/2', '42 км/ч'],
  ['2026-profile-10.3', '16 км/ч', 'distance', '48', '12 км/ч'],
  ['2026-profile-10.4', '8 л/мин', 'amount', '24', '3 л/мин'],
  ['2026-profile-10.5', '20 км/ч', 'distance', '70', '14 км/ч'],
  ['2026-profile-10.6', '4 км/ч', 'total', '459/10', '2 км/ч'],
  ['2026-profile-10.8', '20 км/ч', 'raftDistance', '68', '28 км/ч'],
  ['2025-profile-10.1', '30 мин', 'joint', '20', '24 мин'],
]

describe('interactive FIPI examples', () => {
  it.each(cases)('%s follows the source data and can be edited', (id, answer, key, value, changed) => {
    const lesson = example(id)
    expect(illustrationIssues(lesson,compileScene(lesson))).toEqual([])
    expect(solve(lesson)).toMatchObject({status:'solved',answer})
    const input = lesson.workComparison?.facts.find(f => f.id === key) ?? lesson.parameters.find(p => p.id === key)
    if (!input) throw new Error('Missing editable source ' + key)
    input.value = value
    expect(solve(lesson)).toMatchObject({status:'solved',answer:changed})
  })

  it('enforces the strict threshold that selects the larger of two admissible speeds', () => {
    const lesson = example('2026-profile-10.2')
    const lower = lesson.parameters.find(p => p.id === 'lower')!
    lower.value = '15'
    expect(solve(lesson).status).toBe('underdetermined')
    lower.value = '16'
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'63 км/ч'})
    lower.value = '63'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it.each(['2026-basic-20.1','2026-basic-20.2','2026-profile-10.2','2026-profile-10.3'])(
    'keeps an unstated illustration value free in %s', id => {
      const lesson = example(id)
      const sample = lesson.parameters.find(p => ['legLength','distance','stopFraction'].includes(p.id) && !p.given)!
      const expected = solve(lesson).answer
      sample.value = sample.id === 'stopFraction' ? '1/4' : '198'
      expect(solve(lesson).answer).toBe(expected)
      expect(resolveScene(lesson).kind).toBe('underdetermined')
    })

  it('preserves the mixed-mode route point in lesson files and public copies even with an ordinary question', async () => {
    const lesson = example('2026-basic-20.1')
    lesson.question = {kind:'distance',actorId:'traveller',minutes:'1'}
    const doc = {version:8 as const, lesson, notes:[]}
    expect(requiredLessonDocumentVersion(doc)).toBe(8)
    const privateCopy = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text()))
    expect(privateCopy.lesson.scene.actors[0].glyph).toBe('marker')
    const snapshot = createTaskSnapshot(doc,{publicIllustrations:{legLength:'30'}})
    expect(snapshot.version).toBe(6)
    expect(openTaskCopy(snapshot).lesson.scene.actors[0].glyph).toBe('marker')
  })
})
