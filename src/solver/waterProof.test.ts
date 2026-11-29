import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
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
    Object.assign(lesson.parameters.find(p=>p.id==='current'),{unit:'m/min'})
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
