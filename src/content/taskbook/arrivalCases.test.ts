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
    expect(solution.steps.find(step => step.model)?.model).toMatchObject({
      rows:[
        {label:'Первый теплоход',values:['x − 5','100','100/(x − 5)']},
        {label:'Второй теплоход',values:['x','100','100/x']},
      ],
      followup:expect.stringContaining('100/(x − 5) = 1 + 100/x'),
    })
    expect(compileScene(varied).stateAt('61').actors.map(a=>a.rate.toString())).toEqual(['20','25'])
  })

  it.each([
    ['river-first','240','72 ÷ 18 = 4 ч','72 ÷ 24 = 3 ч','1 + 3 = 4 ч'],
    ['river-second','300','100 ÷ 20 = 5 ч','100 ÷ 25 = 4 ч','1 + 4 = 5 ч'],
  ])('checks both travel times at a single common arrival in %s', (slug, minutes, first, second, arrival) => {
    const proof = solve(item(slug).build())
    const checks = proof.steps.filter(step => step.moment?.minutes === minutes)
    expect(checks).toHaveLength(1)
    expect(checks[0]).toMatchObject({moment:{minutes,markId:'port',caption:'Оба судна у отметки «Маяк»'}})
    expect(checks[0].body).toContain('Первый теплоход проходит маршрут за '+first)
    expect(checks[0].body).toContain('Второй теплоход проходит маршрут за '+second)
    expect(checks[0].body).toContain(arrival)
  })

  it('clears both denominators and selects the physical root before checking simultaneous arrival', () => {
    const lesson = item('river-first').build()
    const proof = solve(lesson)
    expect(proof.steps).toHaveLength(3)
    expect(proof.steps[0].body).toContain('В скоростях из таблицы течение уже учтено')
    expect(proof.steps[1].body).toMatch(/x > 0.*x·\(x \+ 6\).*72·\(x \+ 6\) = x·\(x \+ 6\) \+ 72·x.*x² \+ 6x − 432 = 0.*только 18/su)
    const variant = varyLesson(lesson,{'parameter:distance':'120'})
    expect(solve(variant).steps[1].body).toMatch(/120·\(x \+ 6\) = x·\(x \+ 6\) \+ 120·x.*только 24/su)
  })

  it('checks the difference in lake journey times using both exact durations', () => {
    const proof = solve(item('lake-service').build())
    expect(proof.steps).toHaveLength(3)
    expect(proof.steps[1].body).toMatch(/x > 0.*21 и −28.*только 21/su)
    const check = proof.steps.find(step => step.moment?.minutes === '240')
    expect(check?.body).toContain('84 ÷ 28 = 3 ч')
    expect(check?.body).toContain('84 ÷ 21 = 4 ч')
    expect(check?.body).toContain('4 − 3 = 1 ч')
  })

  it('compares the full outward leg to the return and stop when the route and observed durations match', () => {
    const lesson = item('barge-return').build()
    const solution = solve(lesson)
    expect(solution.steps.find(step => step.model)?.model).toMatchObject({
      rows:[
        {label:'Путь туда',values:['x','54','54/x']},
        {label:'Движение на обратном пути',values:['x + 9','54','54/(x + 9)']},
        {values:['0','0','1']},
      ],
      followup:expect.stringContaining('54/x = 54/(x + 9) + 1'),
    })
    expect(solution.steps.find(step=>step.moment?.minutes==='360')?.body).toContain('54 ÷ 27 + 1 = 3 ч')

    const measurement = lesson.eventFacts![0]
    if (measurement.kind !== 'elapsed') throw new Error('Expected a measured duration')
    measurement.minutes = '180'
    const measuredReturn = solve(lesson)
    expect(measuredReturn.answerKey).toBe(solution.answerKey)
    expect(measuredReturn.steps.find(step => step.model)?.model?.rows.some(row => row.label === 'Путь туда')).toBe(false)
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
