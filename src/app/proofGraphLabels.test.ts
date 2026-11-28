import { expect, it } from 'vitest'
import { proofGraphLabels } from './proofGraphLabels'
import type { ProofRow } from '../solver/evidence'
import { q } from '../domain/rational'

const bounds = {left:40, right:333, top:12, bottom:146}
const x = (time: string) => 40 + q(time).toNumber() / 7.5 * 293
const y = (value: string) => 146 - q(value).toNumber() / 60 * 134
const rows: ProofRow[] = [
  {minutes:'0', values:['12'], reason:'start'}, {minutes:'4',values:['32'],reason:'stage'}, {minutes:'15/2',values:['60'],reason:'answer'},
]

it.each([1, 1.25, 1.5])('labels the initial volume, valve change and target at label scale %s', scale => {
  const labels = proofGraphLabels(rows,x,y,bounds,'л',scale)
  expect([...labels.times].sort()).toEqual(['0','15/2','4'])
  expect(labels.values.map(label => label.label)).toEqual(['60 л','32 л','12 л'])
})

it('gives the verified endpoint priority when a nearby stage label would collide', () => {
  const dense: ProofRow[] = [...rows.slice(0,2),{minutes:'749/100',values:['59'],reason:'stage'},rows[2]]
  const labels = proofGraphLabels(dense,x,y,bounds,'л')
  expect(labels.times.has('15/2')).toBe(true)
  expect(labels.times.has('749/100')).toBe(false)
  expect(labels.values.some(label => label.minutes === '15/2')).toBe(true)
})
