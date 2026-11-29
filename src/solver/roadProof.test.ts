import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { setAppLocale } from '../i18n/locale'
import { solve } from './solve'

function copy(id:string) {
  const lesson = structuredClone(catalog.find(l => l.id === id)!)
  lesson.id = 'classroom-copy'
  lesson.scene.actors.reverse()
  for (const p of lesson.parameters.filter(p => !p.given)) p.value = '999'
  return lesson
}

describe('road proofs from the disclosed journey',() => {
  it('measures the head start and catch duration on their own clocks after a change of unit',() => {
    const lesson = copy('ege-road-delayed-catch-01')
    Object.assign(lesson.parameters.find(p => p.id === 'delayMinutes')!,{unit:'s',value:'900'})
    const solution = solve(lesson)
    expect(solution.answerKey).toBe('30')
    const bodies = solution.steps.map(s => s.body).join(' ')
    expect(bodies).toContain('12 × 0,25 = 3 км')
    expect(bodies).toContain('3 ÷ 6 = 0,5 ч = 30 мин')
    expect(solution.steps.at(-1)?.moment).toMatchObject({minutes:'45',markId:'meeting-point'})
  })

  it('uses the requested speed and the stated lower bound even when the auxiliary parameters are renamed',() => {
    const lesson = copy('fipi-mr2026-profile-10.2')
    for (const eq of lesson.relations!.reverse()) [eq.left,eq.right] = [eq.right,eq.left]
    lesson.parameters.find(p => p.id === 'excess')!.label = 'Другая подпись'
    const solution = solve(lesson)
    expect(solution.answerKey).toBe('63')
    expect(solution.steps.map(s => s.body).join(' ')).toContain('x > 30 км/ч')
    expect(solution.steps.at(-1)?.body).toContain('16')
    expect(solution.steps.at(-1)?.established).toEqual({parameterId:'firstSpeed',value:'63'})
  })

  it('ties the return and the two overtakes to their observed contacts',() => {
    const lesson = copy('practice-encounter-returning-courier')
    const solved = solve(lesson)
    expect(solved.answerKey).toBe('66')
    expect(solved.steps.map(s => s.body).join(' ')).toContain('x² = (110 − x)(33 + x)')
    expect(solved.steps.flatMap(s => s.moment?.minutes ?? [])).toEqual(['90','150'])
    lesson.eventFacts = []
    expect(solve(lesson).steps.map(s => s.body).join(' ')).not.toContain('x² = (110 − x)(33 + x)')
    const riders = solve(copy('practice-encounter-three-riders'))
    expect(riders.answerKey).toBe('20')
    expect(riders.steps[1].body).toContain('12/(x − 12) − 4/(x − 8) = 7/6')
    expect(riders.steps[2].body).toContain('x > 12')
  })

  it('shows the planned travel time and the available moving time after an edited delay',() => {
    const lesson = copy('ege-road-recover-delay-01')
    lesson.parameters.find(p => p.id === 'delayMinutes')!.value = '20'
    setAppLocale('en')
    try {
      const solution = solve(lesson)
      expect(solution.answerKey).toBe('54')
      expect(solution.steps[1].body).toContain('20 min = 1/3 h')
      expect(solution.steps[2].body).toContain('36 ÷ (2/3) = 54 km/h')
    } finally { setAppLocale('ru') }
  })
})
