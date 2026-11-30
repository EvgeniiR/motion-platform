import { expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { q } from '../domain/rational'
import { Linear, number, project } from './facts'
import { differenceText, divisionText, intervalCalculation, rateSumText, timeToLevelText } from './notation'
import { solve } from './solve'

it('distinguishes the duration of a chase from the time since the start', () => {
  const result = solve(catalog.find(lesson => lesson.id === 'cyclist-pursuit')!)
  expect(result.steps.map(step => step.moment?.minutes)).toEqual(['30','30','90','90'])
  expect(result.steps[1].body).toContain('18 − 12 = 6 км/ч')
  expect(result.steps[2].body).toContain('30 + 60 = 90 мин')
  expect(result.steps[3].body).toContain('за 1 ч проходит 12 × 1 = 12 км')
  expect(result.steps[3].body).toContain('6 + 12 = 18 км')
})

it('keeps signed and compound operands legible in exact interval arithmetic', () => {
  const problem = project(catalog[0])
  problem.parameters.push({id:'v',label:'v',unit:'км/ч'})
  const v = new Linear(q(0), new Map([['v',q(1)]]))
  expect(differenceText(v.plus(number(21)), v, problem)).toBe('(v + 21) − v')
  expect(differenceText(number(7), v.plus(number(2)), problem)).toBe('7 − (v + 2)')
  expect(differenceText(number(1), number(-2), problem)).toBe('1 − (−2)')
  expect(rateSumText([number(8),number(-3),number(0)], problem)).toBe('8 − 3')
  expect(intervalCalculation(number(9),number(-6),q(30),q(60),problem)).toBe('30 мин = 0,5 ч. 9 − 6 × 0,5')
  expect(timeToLevelText(q(0), q(2), q(-1))).toBe('(0 − 2) ÷ (−1)')
  expect(divisionText(q(7), q('1/3'))).toBe('7 ÷ (1/3)')
})
