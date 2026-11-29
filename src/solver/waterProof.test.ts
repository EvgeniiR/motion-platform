import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { withAppLocale } from '../i18n/locale'
import { displayLesson, withCanonicalCatalogWording } from '../content/builtinLocale'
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

  it('subtracts travel times in comparable units and clears fractional quadratic coefficients', () => {
    const lesson = source('ege-river-time-difference-04')
    expect(proof(lesson)).toContain('56/(11 − c) − 56/(11 + c) = 3')
    expect(proof(lesson)).toContain('3c² + 112c − 363 = 0')
    expect(proof(lesson)).toContain(')/6')
    expect(solve(lesson).answerKey).toBe('3')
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
  expect(proof(roundTrip)).toContain('18 + 3 + 26 = 47 ч')
  const drift = source('fipi-mr2026-profile-10.8')
  expect(proof(drift)).toContain('4 × 23 = 92 км')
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
