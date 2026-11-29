import { describe, it, expect } from 'vitest'
import { catalog } from '../content/catalog'
import { q } from '../domain/rational'
import { encounterParameterEvidence } from './encounterParameter'
import { project } from './facts'
import { solve } from './solve'

const lesson = (id: string) => structuredClone(catalog.find(item => item.id === id)!)
const evidenceFor = (source: ReturnType<typeof lesson>) => encounterParameterEvidence(project(source), solve(source))

describe('an independently constructed graph of a stated road encounter', () => {
  const cases = [
    ['ege-road-delayed-catch-01','interval','30','6'],
    ['ege-road-opposite-delay-01','interval','60','12'],
    ['ege-road-delayed-catch-02','slope','42','14'],
    ['ege-road-delayed-catch-03','slope','80','72'],
    ['ege-road-delayed-catch-04','slope','45','21'],
    ['ege-road-delayed-catch-05','slope','40','12'],
    ['ege-road-opposite-delay-02','slope','45','18'],
    ['ege-road-opposite-delay-03','slope','45','27/2'],
    ['ege-road-opposite-delay-04','slope','44','198/5'],
    ['ege-road-opposite-delay-05','slope','45','27'],
    ['fipi-mr2026-basic-20.3','slope','120','150'],
    ['fipi-mr2026-basic-20.4','position','300','250'],
  ]
  it.each(cases)('%s determines its departure, common point and requested reading from the givens', (id,kind,time,position) => {
    const source = lesson(id)
    const graph = evidenceFor(source)
    expect(graph?.reading).toMatchObject({kind,toMinutes:time})
    expect(graph?.moment).toMatchObject({minutes:time,markId:id.startsWith('fipi-') ? 'meet' : 'meeting-point'})
    expect(graph?.rows.at(-1)).toEqual({minutes:time,values:[position,position],reason:'answer'})
    source.id = 'independent-copy'
    source.scene.duration = '1'
    for (const parameter of source.parameters.filter(p => !p.given)) parameter.value = '900'
    expect(evidenceFor(source)).toEqual(graph)
  })

  it('locates a meeting from two disclosed distances, including a change in the distance unit', () => {
    const source = lesson('fipi-mr2026-basic-20.3')
    const coordinate = () => evidenceFor(source)?.givenMeetingPosition?.calculation
    expect(coordinate()).toBe('320 − 170 = 150 км')
    const graph = evidenceFor(source)!
    expect(graph.steps[1].body).toContain('320 − 170 = 150 км')
    expect(graph.steps[1].body).not.toContain('85 км/ч')
    Object.assign(source.parameters.find(p => p.id === 'fromB')!,{unit:'m',value:'165000'})
    expect(coordinate()).toBe('320 − 165 = 155 км')
    expect(evidenceFor(source)?.steps.at(-1)?.body).toContain('155 ÷ 2 = 77,5 км/ч')
  })

  it('reconstructs a changed meeting beyond the illustration window', () => {
    const source = lesson('ege-road-delayed-catch-01')
    source.parameters.find(p => p.id === 'delayMinutes')!.value = '15'
    const mark = source.scene.landmarks.find(m => m.id === 'meeting-point')!
    mark.label = 'У моста'
    const graph = evidenceFor(source)
    expect(graph?.reading).toEqual({kind:'interval',seriesIndex:1,fromMinutes:'15',toMinutes:'45'})
    expect(graph?.moment).toEqual({minutes:'45',markId:mark.id,caption:'Встреча · У моста'})
  })

  it('reads a slope in the requested unit even with reversed actor order', () => {
    const source = lesson('ege-road-opposite-delay-02')
    source.scene.actors.reverse()
    source.parameters.find(p => p.id === 'firstSpeed')!.unit = 'm/min'
    const graph = evidenceFor(source)
    expect(graph?.reading).toEqual({kind:'slope',seriesIndex:1,fromMinutes:'0',toMinutes:'45'})
    expect(graph?.steps.at(-1)?.body).toContain('400')
    expect(graph?.series[0].perMinute).toBe('-1/2')
  })

  it('requires both trajectories to share the stated endpoint independently of the answer', () => {
    const source = lesson('ege-road-delayed-catch-02')
    const response = solve(source)
    // At the default hidden speed this unrelated mark has the correct
    // coordinate; the original givens no longer identify it with the peer.
    source.scene.landmarks.find(mark => mark.id === 'meeting-point')!.at = '14'
    expect(encounterParameterEvidence(project(source), response)).toBeUndefined()
    expect(evidenceFor(source)).toBeUndefined()
  })

  it('checks the direction of the inferred speed before comparing its magnitude', () => {
    const source = lesson('ege-road-opposite-delay-02')
    const response = solve(source)
    const stage = source.scene.actors[0].stages[0]
    stage.rate = {op:'sub', left:'0', right:stage.rate}
    expect(encounterParameterEvidence(project(source),response)).toBeUndefined()
  })

  it('requires a shared clock, shared location and elapsed-time premise', () => {
    const source = lesson('fipi-mr2026-basic-20.4')
    const response = solve(source)
    source.eventFacts = []
    expect(encounterParameterEvidence(project(source), response)).toBeUndefined()
    const separate = lesson('fipi-mr2026-basic-20.4')
    separate.scene.actors[0].trialId = 'earlier run'
    expect(encounterParameterEvidence(project(separate),response)).toBeUndefined()
    const otherMark = lesson('fipi-mr2026-basic-20.4')
    otherMark.scene.actors[0].stages[1].start = {kind:'reaches',actorId:otherMark.scene.actors[0].id,markId:'b'}
    expect(encounterParameterEvidence(project(otherMark), response)).toBeUndefined()
  })

  it('cannot supply an unknown departure or coordinate from a hidden illustration or a solved instance', () => {
    const source = lesson('ege-road-delayed-catch-02')
    const result = solve(source)
    source.parameters.find(p => p.id === 'delayMinutes')!.given = false
    expect(encounterParameterEvidence(project(source),result)).toBeUndefined()
    const substituted = project(lesson('ege-road-delayed-catch-02'))
    substituted.parameters.find(p => p.id === 'secondSpeed')!.value = q(35)
    expect(encounterParameterEvidence(substituted,result)).toBeUndefined()
  })
})
