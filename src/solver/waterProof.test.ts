import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { withAppLocale } from '../i18n/locale'
import { displayLesson, withCanonicalCatalogWording } from '../content/builtinLocale'
import { proofMoments } from './evidence'
import { solve } from './solve'

const source = (id:string) => structuredClone(catalog.find(lesson => lesson.id===id)!)
const proof = (lesson:ReturnType<typeof source>) => solve(lesson).steps.map(step=>step.body).join(' ')

describe('school derivations for water motion', () => {
  it('follows a delayed release and a translated route without assuming its origin', () => {
    const lesson = source('river-raft-meeting')
    lesson.id='independent'
    const [raft,boat] = lesson.scene.actors
    raft.initial='-8'
    boat.initial='4'
    lesson.scene.actors.reverse()
    expect(solve(lesson).answerKey).toBe('75')
    expect(proof(lesson)).toContain('9 + 3 = 12')
    expect(proof(lesson)).toContain('−4,25 км')
    lesson.parameters.find(p=>p.id==='boat-start')!.value='300'
    expect(solve(lesson).answerKey).toBe('240')
    expect(proof(lesson)).not.toContain('9 + 3 = 12')
  })

  it('rejects a meeting between boats in separate current trials', () => {
    const lesson = source('ege-river-opposite-01')
    expect(proof(lesson)).toContain('10 + 8 = 18')
    lesson.scene.actors[1].current='1'
    expect(solve(lesson).status).toBe('inconsistent')
    expect(proof(lesson)).not.toContain('одним течением')
  })

  it('derives both shore speeds from the observed elapsed times and keeps the unit scale', () => {
    const lesson = source('ege-river-leg-times-01')
    lesson.eventFacts!.reverse()
    lesson.parameters.filter(p=>!p.given).forEach(p=>p.value='900')
    expect(proof(lesson)).toContain('(12 − 8) ÷ 2 = 2 км/ч')
    lesson.parameters.find(p=>p.id==='current')!.unit = 'm/min'
    expect(solve(lesson).answerKey).toBe('100/3')
  })

  it('distinguishes returning-leg time from the scene clock at the finish', () => {
    const result = solve(source('ege-river-leg-times-02'))
    expect(result.steps[0].model?.rows).toMatchObject([
      {label:'По течению',values:['18 ÷ 1,2 = 15','18','72 мин = 1,2 ч'],moment:{minutes:'72'}},
      {label:'Против течения',values:['18 ÷ 2 = 9','18','120 мин = 2 ч'],moment:{minutes:'192'}},
    ])
    expect(result.steps).toHaveLength(2)
    expect(result.steps[1].body).toContain('(15 + 9) ÷ 2 = 12 км/ч')
    expect(proofMoments(result).map(moment => moment.minutes)).toEqual(['72','192'])
  })

  it('subtracts travel times in comparable units and clears fractional quadratic coefficients', () => {
    const lesson = source('ege-river-time-difference-04')
    lesson.id = 'independent-time-difference'
    lesson.parameters.find(parameter => parameter.id === 'current')!.value = '80'
    const result = solve(lesson)
    expect(result).toMatchObject({answerKey:'3', steps:[
      {body:expect.stringContaining('меньшей скоростью займёт больше времени')},
      {body:expect.stringContaining('180 мин = 3 ч'),model:{
        rows:[
          {label:'Против течения',values:['11 − c','56','56/(11 − c)']},
          {label:'По течению',values:['11 + c','56','56/(11 + c)']},
        ],
        followup:expect.stringContaining('56/(11 − c) − 56/(11 + c) = 3'),
      }},
      {body:expect.stringMatching(/0 ≤ c < 11.*\(c − 3\)\(3c \+ 121\) = 0.*3 и −121\/3/su)},
      {body:expect.stringContaining('7 − 4 = 3 ч'),moment:{minutes:'420',markId:'upstream'}},
    ], equationSteps:[{body:expect.stringMatching(/3c² \+ 112c − 363 = 0.*\)\/6/u)}]})
    expect(withAppLocale('en', () => solve(lesson).steps[1].body)).toContain('180 min = 3 h')
  })

  it('uses the ordinary proof when the given measures only the upstream leg', () => {
    const lesson = source('ege-river-time-difference-04')
    const [fact] = lesson.eventFacts!
    if (fact.kind !== 'elapsed') throw new Error('An elapsed-time observation is required')
    fact.minutes = '420'
    const result = solve(lesson)
    expect(result.answerKey).toBe('3')
    expect(result.steps.some(step => step.methodKey?.startsWith('river-time-difference:'))).toBe(false)
  })

  it('uses a passive drift reading to find the sailing time before making a two-leg equation', () => {
    const lesson = source('ege-river-raft-return-01')
    lesson.id = 'independent-drift-return'
    const [boat, raft] = lesson.scene.actors
    boat.name = 'Стриж'
    raft.name = 'Маяк'
    lesson.parameters.find(p => p.id === 'boatSpeed')!.value = '99'
    const result = solve(lesson)
    expect(result).toMatchObject({answerKey:'10', steps:[
      {body:expect.stringMatching(/Маяк.*11 ÷ 2 = 5,5 ч.*Стриж.*5,5 − 0,5 = 5 ч/u)},
      {model:{rows:[
        {label:'По течению',values:['v + 2','24','24/(v + 2)']},
        {label:'Против течения',values:['v − 2','24','24/(v − 2)']},
      ],followup:expect.stringContaining('24/(v + 2) + 24/(v − 2) = 5')}},
      {body:expect.stringMatching(/v > 2.*5v² − 48v − 20 = 0.*\(v − 10\).*\(5v \+ 2\).*10 и −0,4/su)},
      {moment:{minutes:'150',markId:'downstream'}},
      {body:expect.stringContaining('2 × 5,5 = 11 км'),moment:{minutes:'330',markId:'upstream'}},
    ], equationSteps:[{body:expect.stringContaining('5v² − 48v − 20 = 0')}]})
  })

  it('keeps a delayed raft release and a reversed axis on the same exact proof', () => {
    const lesson = source('ege-river-raft-return-01')
    const [boat, raft] = lesson.scene.actors
    const negate = <T extends typeof boat.initial>(right: T) => ({op:'sub' as const,left:'0',right})
    lesson.scene.current = negate(lesson.scene.current!)
    boat.initial = '24'
    raft.initial = '24'
    lesson.scene.landmarks[0].at = '24'
    lesson.scene.landmarks[1].at = '0'
    boat.stages[0].rate = negate(boat.stages[0].rate)
    boat.stages[1].rate = negate(boat.stages[1].rate)
    raft.stages[0].start = {kind:'time',minutes:'60'}
    lesson.parameters.find(p => p.id === 'raftDistance')!.value = '9'
    const result = solve(lesson)
    expect(result).toMatchObject({answerKey:'10', steps:[
      {body:expect.stringContaining('4,5 + 0,5 = 5 ч'),methodKey:'drift-return:travel-time:-1'},
      {}, {}, {moment:{minutes:'150',markId:'downstream'}},
      {body:expect.stringContaining('2 + 3 − 0,5 = 4,5 ч'),moment:{minutes:'330',markId:'upstream'}},
    ]})
    expect(withAppLocale('en', () => solve(lesson).steps[0].body)).toContain('4.5 + 0.5 = 5 h')
  })

  it('separates an observed sailing time and stop while keeping all three replay times', () => {
    const lesson = source('ege-river-return-dwell-02')
    lesson.id = 'independent-stopped-voyage'
    const [vessel] = lesson.scene.actors
    vessel.name = 'Волна'
    vessel.stages[0].start = {kind:'time', minutes:'45'}
    lesson.parameters.find(parameter => parameter.id === 'boatSpeed')!.value = '91'
    const result = solve(lesson)
    expect(result).toMatchObject({answerKey:'13', steps:[
      {body:expect.stringContaining('317,5 − 25 = 292,5 мин, или 4,875 ч')},
      {model:{rows:[
        {label:'По течению',values:['v + 3','30','30/(v + 3)']},
        {label:'Стоянка',values:['0','0','5/12']},
        {label:'Против течения',values:['v − 3','30','30/(v − 3)']},
      ],followup:expect.stringContaining('30/(v + 3) + 30/(v − 3) = 4,875')}},
      {body:expect.stringMatching(/v > 3.*13 и −9\/13/u)},
      {model:{rowHeading:'Этап рейса',followup:expect.stringContaining('112,5 + 25 + 180 = 317,5 мин'),rows:[
        {label:'Путь туда',values:['30 ÷ 16 = 1,875 ч = 112,5 мин'],moment:{minutes:'315/2',markId:'downstream'}},
        {label:'Стоянка',values:['25 мин'],moment:{minutes:'365/2'}},
        {label:'Обратный путь',values:['30 ÷ 10 = 3 ч = 180 мин'],moment:{minutes:'725/2',markId:'upstream'}},
      ]}},
    ], equationSteps:[{body:expect.stringContaining('Дискриминант')}]})
    expect(proofMoments(result).map(moment=>moment.minutes)).toEqual(['315/2','365/2','725/2'])
    expect(withAppLocale('en', () => solve(lesson).steps[0].body)).toContain('317.5 − 25 = 292.5 min, or 4.875 h')
  })

  it('keeps the ordinary return proof if a zero-duration stop is removed', () => {
    const lesson = source('ege-river-return-dwell-01')
    lesson.parameters.find(parameter => parameter.id === 'stopMinutes')!.value = '0'
    lesson.parameters.find(parameter => parameter.id === 'elapsedMinutes')!.value = '300'
    const result = solve(lesson)
    expect(result.answerKey).toBe('10')
    expect(result.steps.some(step => step.methodKey?.startsWith('stopped-voyage:'))).toBe(false)
  })

  it('counts one full relative turn for the first overlap strictly after coincident hands', () => {
    const lesson = source('clock-hands')
    lesson.scene.actors.forEach(a=>a.initial='0')
    expect(proof(lesson)).toContain('полный оборот')
    expect(solve(lesson).answerKey).toBe('720/11')
  })
})

it('derives the length of an untimed stop from the scheduled departure and checks both observation clocks', () => {
  const lake = source('lake-return-stop')
  expect(proof(lake)).toContain('55 − 40 = 15 мин')
  lake.parameters.find(p=>p.id==='return-start')!.value='60'
  expect(proof(lake)).toContain('60 − 40 = 20 мин')
  const statedStop = source('river-pier-return')
  expect(proof(statedStop)).toContain('60 + 15 = 75 мин')
  const roundTrip = source('fipi-mr2026-profile-10.6')
  const roundTripProof = solve(roundTrip)
  expect(roundTripProof.steps.at(-1)?.model?.followup).toContain('18 + 3 + 26 = 47 ч')
  expect(roundTripProof.equationSteps).toBeUndefined()
  const drift = source('fipi-mr2026-profile-10.8')
  expect(proof(drift)).toContain('4 × 23 = 92 км')
})

it('includes a stop and only the requested part of a return in the travel table', () => {
  const result = solve(source('lake-paddling-distance'))
  expect(result.steps.find(step=>step.model)?.model?.rows.map(row=>row.values)).toEqual([
    ['9','9','9 ÷ 9 = 1'],
    ['0','0','0,25'],
    ['12','12 × 1/3 = 4','1/3'],
    ['—','13','19/12 ч = 95 мин'],
  ])
  const position = solve(source('lake-return-stop'))
  const positionModel = position.steps.find(step => step.model)?.model
  expect(positionModel?.rows.some(row => row.total)).toBe(false)
  expect(positionModel?.rows.at(-1)?.values).toEqual(['18','18 × 0,25 = 4,5','0,25'])
  expect(positionModel?.followup).toContain('8 − 4,5 = 3,5 км')
})

it('uses story names for drifting objects while retaining authored names and stored catalog labels', () => {
  for (const locale of ['ru','en'] as const) withAppLocale(locale,()=>{
    const lesson=source('ege-river-raft-return-03')
    const view=displayLesson(lesson)
    expect(view.scene.actors[1].name).toBe(locale==='ru' ? 'Плавучий маячок' : 'Floating beacon')
    expect(proof(view)).toContain(locale==='ru' ? 'Плавучий маячок' : 'The floating beacon')
    expect(withCanonicalCatalogWording(()=>displayLesson(lesson)).scene.actors[1].name).toBe(locale==='ru' ? 'Плот' : 'Raft')
    expect(lesson.scene.actors[1].name).toBe('Плот')
    lesson.scene.actors[1].name='Echo'
    expect(proof(displayLesson(lesson))).toContain('Echo')
  })
})

it('compares trip durations only when the departure offsets cancel', () => {
  const lesson=source('practice-route-lake-service')
  expect(proof(lesson)).toContain('4 − 3 = 1 ч')
  expect(proof(lesson)).not.toContain('прибывает раньше')
  const start=lesson.scene.actors[1].stages[0].start
  if (start.kind!=='time') throw new Error('Expected a timed departure')
  start.minutes='60'
  expect(solve(lesson).answerKey).toBe('14')
  const edited=proof(lesson)
  expect(edited).toContain('6 − 5 = 1')
  expect(edited).not.toContain('Сравним, сколько времени')
})
