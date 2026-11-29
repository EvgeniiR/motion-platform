import { expect, it } from 'vitest'
import { q } from '../domain/rational'
import type { Frame } from '../domain/simulation'
import { ringCrossing, ringLevels } from './ringLevels'

it('draws only true lap levels and bounds their density before enumerating either direction', () => {
  const levels = (min:string, max:string) => ringLevels(q('3/2'),q(min),q(max),6)
  expect(levels('-4','4').values.map(String)).toEqual(['-3','-3/2','0','3/2','3'])
  const dense = levels('-1e180','2e180')
  expect(dense.stride).toBeGreaterThan(1n)
  expect(dense.values.length).toBeLessThanOrEqual(7)
  for (const level of dense.values) expect(level.mod(q('3/2')).toString()).toBe('0')
})

it('seeks the tapped passage of a signed level on either side of a reversal', () => {
  const frames:Frame[] = [['0','1/2'],['3','-4'],['5','-1']].map(([t,v]) => ({
    time:q(t),actors:['a','b'].map(id => ({id,position:q(id === 'a' ? 0 : v),rate:q(0),distance:q(0)})),
  }))
  const read = (near:string) => ringCrossing(frames,q('-3/2'),q(near),q('1/10'),'a')?.time.toString()
  expect(read('1.32')).toBe('4/3')
  expect(read('4.67')).toBe('14/3')
  expect(read('3')).toBeUndefined()
})
