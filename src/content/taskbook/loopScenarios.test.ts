import { describe, expect, it } from 'vitest'
import { compileScene } from '../../domain/simulation'
import { openTaskCopy, createTaskSnapshot } from '../../sharing/snapshot'
import { decodeLessonDocument, serializeLessonDocument } from '../../library/storage'
import { withAppLocale } from '../../i18n/locale'
import { runVariants } from '../../variants/engine'
import { resolveScene } from '../../solver/sceneInference'
import { solve } from '../../solver/solve'
import { catalog } from '../catalog'
import { generateStatement, generatedStatementNodes } from '../statement'
import { resolveStatement } from '../statementBindings'
import { withReleasedStatementWording } from '../statementWording'
import { builtinDocument } from '../taskbookMetadata'
import { authoredLoopScenarios } from './loopScenarios'

const [race, repeated] = authoredLoopScenarios
const build = (example: typeof race, values: Partial<Record<string,string>> = {}) => {
  const lesson = example.build()
  for (const [id,value] of Object.entries(values)) if (value !== undefined) lesson.parameters.find(p => p.id === id)!.value = value
  return lesson
}
describe('a fixed-lap race with a recorded first overtake and finish gap', () => {
  it.each([
    [{}, '24 км/ч','40','60'],
    [{lap:'3',overtake:'15',gap:'30'}, '24 км/ч','60','90'],
    [{gap:'160'}, '6 км/ч','80','240'],
    [{laps:'2',gap:'10'}, '12 км/ч','10','20'],
    [{overtake:'220'}, '6 км/ч','220','240'],
  ] as const)('derives both finishes and the first gained lap %#', (change, answer, fast, slow) => {
    const lesson = build(race,change)
    // An unrelated private illustration can finish earlier than the given
    // overtake. The normal edit/file boundary must still accept the changed data.
    expect(() => compileScene(lesson)).not.toThrow()
    const result = solve(lesson)
    expect(result, JSON.stringify(result)).toMatchObject({status:'solved',answer})
    const display = resolveScene(lesson)
    if (display.kind !== 'absolute') throw new Error(display.kind)
    const simulation = compileScene({...display.lesson,scene:{...display.lesson.scene,duration:slow}})
    const [a,b] = simulation.stateAt(lesson.parameters.find(p => p.id === 'overtake')!.value).actors
    expect(a.distance.sub(b.distance).toString()).toBe(lesson.parameters[0].value)
    expect(simulation.events.find(e => e.id === 'blue-finish')?.time.toString()).toBe(fast)
    expect(simulation.events.find(e => e.id === 'green-finish')?.time.toString()).toBe(slow)
    const observed = lesson.parameters.find(p => p.id === 'overtake')!.value
    expect(simulation.events.find(e => e.id === 'lap-ahead')?.time.toString()).toBe(observed)
    expect(result.steps.some(s => s.moment?.minutes === slow)).toBe(true)
  })
  it('uses the positive finishing time when taking the square root', () => {
    const proof = solve(build(race)).steps.map(s => s.body).join(' ')
    expect(proof).toContain('T(T + 20) = 12 × 10 × 20 = 2400')
    expect(proof).toContain('Время положительно, поэтому T + 10 = 50 и T = 50 − 10 = 40 мин.')
  })
  it('distinguishes a physically impossible overtake from an admissible irrational speed', () => {
    for (const values of [{overtake:'221'}, {laps:'2',gap:'1'}, {laps:'3',gap:'4'}]) {
      const impossible = build(race,values)
      const result = solve(impossible)
      expect(result.status).toBe('inconsistent')
      expect(result.steps[0].body).toContain('«Время от первого обгона до финиша синей команды» неотрицательна')
      expect(resolveScene(impossible).kind).toBe('inconsistent')
    }
    const admissible = solve(build(race,{overtake:'219'}))
    expect(admissible.status).toBe('unsupported')
    expect(admissible.steps[0].body).toContain('иррациональный')
  })
  it('checks whole lap counts, a positive time gap, and that the first overtake can occur during racing', () => {
    for (const change of [{laps:'5/2'}, {gap:'0'}, {laps:'1'}]) expect(solve(build(race,change)).status).toBe('inconsistent')
    const oneLap = build(race,{laps:'1'})
    expect(solve(oneLap).steps[0].body).toBe('Количество кругов = 1. По условию это значение должно быть не меньше 2.')
    expect(resolveScene(oneLap).kind).toBe('inconsistent')
  })
})
describe('a repeating two-stage route until first contact', () => {
  it('shows the complete outward and return movements, then stops partway through the last outward stage', () => {
    const lesson = build(repeated)
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answer:'4',moment:{minutes:'65/3',markId:'signal'}})
    expect(generateStatement(lesson)).toContain('повторяются, пока участник впервые не достигнет отметки')
    const display = resolveScene(lesson)
    if (display.kind !== 'absolute') throw new Error(display.kind)
    const {simulation} = display
    for (const [t,pos,path,rate] of [['0','0','0','3'],['4','12','12','-3'],['6','6','18','3'],['18','18','54','3'],['65/3','29','65','0'],['22','29','65','0']]) {
      const frame = simulation.stateAt(t).actors[0]
      expect([frame.position,frame.distance,frame.rate].map(x => x.toString())).toEqual([pos,path,rate])
    }
    expect(result.steps.at(-1)?.body).toContain('1 + 3 = 4')
    expect(result.steps[1].body).toContain('12, 18, 24, 30')
    expect(result.steps[0].model?.rows.map(row => row.values)).toEqual([
      ['4', '12'], ['2', '−6'], ['6', '12 − 6 = 6'],
    ])
  })
  it.each([
    ['9','3','1','3'], ['12','3','1','4'], ['9','7','1','3'], ['18','3','2','10'],
    ['30','3','4','22'], ['3000000000004','3','500000000000','8999999999992/3'],
  ])('uses the first forward contact at target %s', (target,returnRate,cycle,minutes) => {
    const lesson = build(repeated,{target,returnRate})
    expect(solve(lesson)).toMatchObject({status:'solved',answer:cycle,moment:{minutes}})
  })
  it.each([
    ['ru', 'Начальная координата — 0 м.', 'Начальная координата — 6 м.'],
    ['en', 'The starting position is 0 m.', 'The starting position is 6 m.'],
  ] as const)('prints the initial coordinate from the same %s scene the solver reads', (locale, initial, moved) => {
    const doc = structuredClone(builtinDocument(catalog.find(lesson => lesson.id === repeated.id)!))
    withAppLocale(locale, () => {
      expect(resolveStatement(doc).text).toContain(initial)
      expect(withReleasedStatementWording(() => resolveStatement(doc).text)).not.toContain(initial)
      doc.lesson.scene.actors[0].initial = '6'
      const handout = resolveStatement(doc).text
      expect(handout).toContain(moved)
      expect(handout).not.toContain(initial)
      expect(solve(doc.lesson)).toMatchObject({status:'solved', answer:'3'})
      const snapshot = createTaskSnapshot(doc, {publicIllustrations:{}})
      expect(resolveStatement(openTaskCopy(snapshot)).text).toContain(moved)
      const scene = {lesson:doc.lesson, statement:{version:1 as const, nodes:generatedStatementNodes(doc.lesson)}}
      const generated = generateStatement(doc.lesson)
      expect(resolveStatement(scene).text).toBe(generated)
      expect(generated.split(moved)).toHaveLength(2)
      expect(generated.match(locale === 'ru' ? /(?<!\d)6 м(?=[., ])/gu : /\b6 m\b/gu)).toHaveLength(1)
    })
  })
  it('states and checks a changed starting position on a variant from the scene', async () => {
    const lesson = repeated.build()
    lesson.scene.actors[0].initial = '6'
    const result = await runVariants({lesson}, {kind:'teacher', values:{'actor:cart:initial':'12'}})
    expect(result.added[0], result.message).toMatchObject({answer:'2'})
    expect(result.added[0]?.statement).toContain('12 м')
    expect(lesson.scene.actors[0].initial).toBe('6')
  })
  it('handles zero or negative net progress and huge horizons without enumerating elapsed cycles', () => {
    for (const returnRate of ['6','7']) {
      const lesson = build(repeated,{returnRate})
      lesson.scene.duration = '100000000000000000004'
      expect(solve(lesson).status).toBe('unreachable')
      const simulation = compileScene(lesson)
      expect(simulation.knots.length).toBeLessThan(400)
      expect(simulation.graphBreaks?.size).toBeGreaterThan(0)
      expect(simulation.stateAt('100000000000000000002').time.toString()).toBe('100000000000000000002')
    }
  })
  it('checks edits, converted units, time questions, hidden premises and graph observations', () => {
    const lesson = build(repeated,{forwardTime:'240',target:'16'})
    lesson.parameters.find(p => p.id === 'forwardTime')!.unit = 's'
    lesson.question = {kind:'arrival',actorId:'cart',markId:'signal',afterMinutes:'0'}
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'28/3 мин',moment:{minutes:'28/3'}})
    lesson.observations = [{id:'wrong',quantity:{kind:'position',actorId:'cart'},minutes:'5',value:'10'}]
    expect(solve(lesson).status).toBe('inconsistent')
    lesson.observations = []
    lesson.parameters[0].given = false
    expect(solve(lesson).status).toBe('unsupported')
    expect(resolveScene(lesson).kind).toBe('unsupported')
  })
  it('preserves the cycle and whole-lap premises across editable files and publication copies', () => {
    for (const example of [race,repeated]) {
      const lesson = example.build()
      const doc = serializeLessonDocument({version:2,notes:[],lesson})
      expect(doc.version).toBe(9)
      expect(decodeLessonDocument(JSON.parse(JSON.stringify(doc))).lesson).toEqual(lesson)
      const snapshot = createTaskSnapshot(doc,{publicIllustrations:{slow:'24',toFinish:'30'}})
      expect(snapshot.version).toBe(7)
      const copy = openTaskCopy(snapshot)
      expect(solve(copy.lesson).answer).toBe(solve(lesson).answer)
      expect(copy.lesson.scene.repeatRoute).toEqual(lesson.scene.repeatRoute)
      expect(() => decodeLessonDocument({...doc,version:8})).toThrow()
    }
  })
})
