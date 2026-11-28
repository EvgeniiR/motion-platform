import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { solve } from './solve'

function example(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

describe('proofs presented as tables and graphs', () => {
  it('derives the pursuit breakpoint and intersection from the edited mark, independent of playback duration', () => {
    const lesson = example('cyclist-pursuit')
    lesson.parameters.find(p => p.id === 'marker-m')!.value = '9'
    lesson.scene.duration = '100'
    const result = solve(lesson)
    expect(result.evidence).toMatchObject({
      kind: 'catch', after: '45', segmentStart: '45', rows: [
        {minutes:'0', values:['0','0']}, {minutes:'45', values:['9','0']}, {minutes:'135', values:['27','27']},
      ], series: [{intercept: '9', perMinute: '1/5'},{intercept: '0', perMinute:'3/10'}],
    })
    lesson.parameters.find(p => p.id === 'second-speed')!.given = false
    expect(solve(lesson)).toMatchObject({status:'underdetermined'})
    expect(solve(lesson).evidence).toBeUndefined()
  })

  it('uses the proven net flow on each phase for an exact graph of the tank quantity', () => {
    const result = solve(example('tank-valves'))
    expect(result.evidence).toMatchObject({kind:'stock', target:'60', segmentStart:'4',
      rows:[{minutes:'0',values:['12']},{minutes:'4',values:['32']},{minutes:'15/2',values:['60']}],
      series:[{intercept:'32',perMinute:'8'}],
    })
  })

  it('adds a zero-volume plateau before the direction of the flow changes', () => {
    const lesson = example('tank-valves')
    lesson.scene.actors = [{...lesson.scene.actors[0], stages: [
      {id:'empty',start:{kind:'time',minutes:'0'},rate:'-8'}, {id:'fill',start:{kind:'time',minutes:'4'},rate:'8'},
    ]}]
    const evidence = solve(lesson).evidence
    expect(evidence?.kind === 'stock' && evidence.rows.map(row => [row.minutes,row.values[0]])).toEqual([
      ['0','12'],['3/2','0'],['4','0'],['23/2','60'],
    ])
  })

  it('graphs combined work when the individual shares are unknown, without choosing illustrative rates', () => {
    const lesson = example('shared-order')
    const unknown = lesson.parameters.find(p => p.id === 'alex-rate')!
    unknown.given = false
    lesson.scene.actors[1].stages = [{id:'nina-start',start:{kind:'time',minutes:'0'},
      rate:{op:'sub',left:'10',right:{param:unknown.id}}}]
    const first = solve(lesson).evidence
    expect(first).toMatchObject({kind:'stock', series:[{intercept:'0', perMinute:'1/6'}],
      rows:[{minutes:'0',values:['0']},{minutes:'288',values:['48']}],
    })
    unknown.value = '999'
    expect(solve(lesson).evidence).toEqual(first)
  })

  it('retains the ordinary explanation for a family without a proven figure', () => {
    const result = solve(example('track-lap'))
    expect(result.status).toBe('solved')
    expect(result.steps.length).toBeGreaterThan(0)
    expect(result.evidence).toBeUndefined()
  })
})
