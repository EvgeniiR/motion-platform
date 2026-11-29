import {describe,expect,it} from 'vitest'
import {compileScene} from '../../domain/simulation'
import {illustrationIssues} from '../../domain/illustration'
import {solve} from '../../solver/solve'
import {resolveScene} from '../../solver/sceneInference'
import {varyLesson} from '../../variants/sources'
import {decodeLessonFile,encodeLessonFile} from '../../library/lessonFile'
import {openTaskCopy,createTaskSnapshot} from '../../sharing/snapshot'
import {routeCases} from './arrivalCases'

function item(slug: string) {
  const match = routeCases.find(c => c.id === 'practice-route-' + slug)
  if (!match) throw Error('Missing practice case ' + slug)
  return match
}

// Independent positive roots: D/v − D/(v+Δ) = τ, or equal arrival
// times over two known distances. The changed inputs preserve rational roots.
const keys = [
  ['river-first','18','240','distance','120','24'],
  ['river-second','25','300','distance','150','30'],
  ['barge-return','18','360','distance','108','27'],
  ['lake-service','21','240','distance','140','28'],
  ['rail-freight','48','180','distance','288','72'],
  ['rail-midpoint','60','150','distance','360','72'],
  ['road-transfer','48','180','eastRoad','135','54'],
]

describe('arrival and journey comparisons', () => {
  it.each(keys)('%s derives the speed and physical finish from editable givens', (slug, answer, end, key, value, edited) => {
    const lesson = item(slug).build()
    const sim = compileScene(lesson)
    expect(illustrationIssues(lesson,sim)).toEqual([])
    expect(sim.events.at(-1)?.time.toString()).toBe(end)
    expect(solve(lesson)).toMatchObject({status:'solved',answer:answer+' км/ч'})
    for (const p of lesson.parameters) if (!p.given) p.value = '123'
    const variant = varyLesson(lesson,{['parameter:'+key]:value})
    const solved = solve(variant)
    expect(solved).toMatchObject({status:'solved',answer:edited+' км/ч'})
    expect(solved.steps.some(step => step.moment?.markId)).toBe(true)
    expect(resolveScene(variant).kind).toBe('absolute')
  })

  it('holds shore speeds fixed when current changes, and constrains the delayed vessel to move toward the destination', () => {
    const lesson = item('river-second').build()
    const varied = varyLesson(lesson,{'parameter:current':'4'})
    const solution = solve(varied)
    expect(solution.answer).toBe('25 км/ч')
    expect(solution.steps.map(s=>s.body).join(' ')).toContain('> 5')
    expect(compileScene(varied).stateAt('61').actors.map(a=>a.rate.toString())).toEqual(['20','25'])
  })

  it('uses absolute minutes for the stop and retains the signed second approach on the road', () => {
    const lesson = item('road-transfer').build()
    const sim = compileScene(lesson)
    const second = (t: string) => sim.stateAt(t).actors[1]
    expect(second('0').rate.toString()).toBe('-48')
    expect(second('90').rate.toString()).toBe('0')
    expect(second('105').rate.toString()).toBe('-48')
    expect(sim.stateAt('180').actors.map(a=>a.position.toString())).toEqual(['150','150'])
    expect(solve(varyLesson(lesson,{'parameter:stop':'240'})).status).toBe('inconsistent')
  })

  it('round-trips public and private lessons with their editable stages and event observations', async () => {
    for (const definition of routeCases) {
      const lesson = definition.build()
      const doc = {version:4 as const, lesson, notes:[]}
      const file = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text()))
      const publicIllustrations = Object.fromEntries(lesson.parameters.filter(p=>!p.given).map(p=>[p.id,p.value]))
      const copy = openTaskCopy(createTaskSnapshot(doc,{publicIllustrations}))
      for (const restored of [file,copy]) {
        expect(restored.lesson.eventFacts).toEqual(lesson.eventFacts)
        expect(solve(restored.lesson).answer).toBe(definition.expected.value + ' км/ч')
      }
    }
  })
})
