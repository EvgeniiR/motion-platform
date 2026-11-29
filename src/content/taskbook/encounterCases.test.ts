import {describe,expect,it} from 'vitest'
import {encounterCases} from './encounterCases'
import {compileScene, type Simulation} from '../../domain/simulation'
import {illustrationIssues} from '../../domain/illustration'
import {solve} from '../../solver/solve'
import {resolveScene} from '../../solver/sceneInference'
import {decodeLessonFile,encodeLessonFile} from '../../library/lessonFile'
import {requiredLessonDocumentVersion} from '../../library/storage'
import {createTaskSnapshot,openTaskCopy} from '../../sharing/snapshot'
import {generateStatementQuestion} from '../statement'
import {q} from '../../domain/rational'

function build(suffix: string) {
  const sample = encounterCases.find(e => e.id === 'practice-encounter-' + suffix)
  if (!sample) throw new Error('Missing case ' + suffix)
  return sample.build()
}

function contact(simulation: Simulation, minutes: string, a: string, b: string) {
  const frame = simulation.stateAt(minutes)
  const first = frame.actors.find(actor => actor.id === a)!
  const second = frame.actors.find(actor => actor.id === b)!
  expect(first.position).toEqual(second.position)
  return first.position.toString()
}

describe('compound encounters', () => {
  it.each([
    ['ridge','8 км','span','27/2','12 км'],
    ['lighthouse','6 км','firstSpeed','2','4 км'],
    ['lookout-stop','7,8 км','pause','60','9 км'],
    ['returning-courier','66 км','span','99/2','33 км'],
    ['three-riders','20 км/ч','interval','45','24 км/ч'],
  ])('solves %s before and after editing a stated quantity', (id,answer,key,value,changed) => {
    const lesson = build(id)
    expect(illustrationIssues(lesson,compileScene(lesson))).toEqual([])
    expect(solve(lesson)).toMatchObject({status:'solved',answer})
    for (const trial of lesson.parameters.filter(p => !p.given)) trial.value = '11'
    expect(solve(lesson)).toMatchObject({status:'solved',answer})
    lesson.parameters.find(p => p.id === key)!.value = value
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answer:changed})
    const view = resolveScene(lesson)
    if (view.kind !== 'absolute') throw new Error('Expected a determined edited route')
    if (lesson.question.kind === 'catch') {
      const position = contact(view.simulation,result.moment!.minutes,lesson.question.firstId,lesson.question.secondId)
      expect(q(position).cmp(changed.split(' ')[0])).toBe(0)
    } else if (id === 'returning-courier') {
      const at = view.simulation.events.find(e => e.stageId === 'courier-turns')!.time.toString()
      expect(contact(view.simulation,at,'courier','van')).toBe('33')
      expect(result.steps.some(s => s.moment?.minutes === at)).toBe(true)
      const end = view.simulation.stateAt(90).actors.map(a => a.position.toString())
      expect(end).toEqual(['99/2','0'])
    } else {
      expect(contact(view.simulation,'75','third','second')).toBe('6')
      expect(contact(view.simulation,'120','third','first')).toBe('24')
      const cues = result.steps.map(s => s.moment?.minutes)
      expect(cues).toEqual(expect.arrayContaining(['75','120']))
    }
  })

  it('rejects the second algebraic root when the third rider is too slow to overtake either predecessor', () => {
    const lesson = build('three-riders')
    const rejection = solve(lesson).steps.find(step => step.title === 'Исключаем корень 48/7')
    expect(rejection?.body).toBe('Время до обгона второго = -210 мин. По условию это значение должно быть больше 0 мин.')
    const third = lesson.parameters.find(p => p.id === 'thirdSpeed')!
    // Both 20 and 48/7 satisfy the cleared quadratic. The latter would put
    // both contacts before the third departure and contradicts the elapsed facts.
    Object.assign(third,{given:true,value:'48/7'})
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('locates the meeting at a stop or exactly at the resumption boundary', () => {
    const lesson = build('lookout-stop')
    const wait = lesson.parameters.find(p => p.id === 'pause')!
    for (const duration of ['45','60']) {
      wait.value = duration
      expect(solve(lesson)).toMatchObject({status:'solved',answer:'9 км',moment:{minutes:'135'}})
    }
  })

  it('distinguishes the next isolated contact from continuous shared motion', () => {
    const lesson = build('ridge')
    lesson.parameters.find(p => p.id === 'secondSpeed')!.value = '4'
    expect(solve(lesson).status).toBe('unreachable')
    lesson.scene.actors[1].initial = '3'
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'7,5 км'})
  })

  it('retains the selected answer and legacy combined output through editable copies', async () => {
    const lesson = build('ridge')
    const doc = {version:requiredLessonDocumentVersion({lesson,notes:[]}),lesson,notes:[]}
    expect(doc.version).toBe(9)
    const fromFile = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text()))
    const snapshot = createTaskSnapshot(doc)
    expect(snapshot.version).toBe(7)
    const fromShare = openTaskCopy(snapshot)
    for (const copy of [fromFile,fromShare]) {
      expect(copy.lesson.question).toEqual(lesson.question)
      expect(generateStatementQuestion(copy.lesson)).toContain('На каком расстоянии от места старта пешеходы впервые встретятся?')
      expect(solve(copy.lesson).answer).toBe('8 км')
    }
    if (lesson.question.kind !== 'catch') throw new Error('Expected meeting')
    delete lesson.question.answerQuantity
    expect(solve(lesson).answer).toBe('120 мин от начала, на отметке 8 км')
  })
})
