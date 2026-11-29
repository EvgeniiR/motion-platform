import {describe, expect, it} from 'vitest'
import {resolveScene} from '../../solver/sceneInference'
import {solve} from '../../solver/solve'
import {waterRail} from './waterRail'
import type {TaskRow} from './builder'

function problem(family: string, question: string, givens: TaskRow['givens']) {
  // A deliberately unusable key ensures the adapter uses only the stated measurements.
  return waterRail({id:'example', title:'Example', family, question, givens, answer:{value:'invalid', unit:''}})
}

describe('water and railway taskbook scenes', () => {
  it.each([
    [true, 72, 36, '240 м'],
    [true, 36, 72, '240 м'],
    [false, 72, 36, '1040 м'],
  ] as const)('places both train endpoints at first and final contact (%s, %s, %s)', (sameDirection, firstSpeed, secondSpeed, answer) => {
    const lesson = problem('rail-train-crossing', 'firstLength', {firstSpeed, secondSpeed, secondLength:160, seconds:40, sameDirection})
    expect(solve(lesson)).toMatchObject({status:'solved', answer})
    const view = resolveScene(lesson)
    expect(view.kind).toBe('absolute')
    if (view.kind !== 'absolute') throw new Error('Expected determined trains')
    const opening = view.simulation.stateAt(0).actors
    const closing = view.simulation.stateAt('2/3').actors
    const rear = sameDirection && firstSpeed < secondSpeed ? 1 : 0
    expect(opening[rear].position).toEqual(opening[1 - rear].leftEnd)
    expect(closing[rear].leftEnd).toEqual(closing[1 - rear].position)
    expect(opening[1].rate.cmp(0)).toBe(sameDirection ? 1 : -1)
    lesson.parameters.find(p => p.id === 'seconds')!.value = '1'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('infers train speed and length from two complete passages and follows edits to the shared times', () => {
    const lesson = problem('rail-two-crossings', 'speed', {
      firstObstruction:150, secondObstruction:450, firstSeconds:25, secondSeconds:40,
    })
    expect(solve(lesson).answer).toBe('72 км/ч')
    lesson.question = {kind:'parameter', paramId:'trainLength'}
    expect(solve(lesson).answer).toBe('350 м')
    lesson.parameters.find(p => p.id === 'secondSeconds')!.value = '45'
    expect(solve(lesson).answer).toBe('225 м')
  })

  it('times each direction separately and recovers both speeds after a change of units', () => {
    const lesson = problem('river-leg-times', 'current', {distance:24, downstreamMinutes:120, upstreamMinutes:180})
    expect(solve(lesson).answer).toBe('2 км/ч')
    lesson.question = {kind:'parameter', paramId:'boatSpeed'}
    const upstream = lesson.parameters.find(p => p.id === 'upstreamMinutes')!
    Object.assign(upstream, {value:'4', unit:'h'})
    expect(solve(lesson).answer).toBe('9 км/ч')
    lesson.question = {kind:'parameter', paramId:'current'}
    expect(solve(lesson).answer).toBe('3 км/ч')
  })

  it('rejects an impossible upstream leg even when the signed rational equation has a root', () => {
    const lesson = problem('river-time-difference', 'current', {distance:48, boatSpeed:10, timeDifferenceMinutes:120})
    expect(solve(lesson).answer).toBe('2 км/ч')
    lesson.parameters.find(p => p.id === 'timeDifferenceMinutes')!.value = '-120'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('measures drift from release through the later boat departure and return', () => {
    const lesson = problem('river-raft-return', 'boatSpeed', {distance:24, current:2, delayMinutes:30, raftDistance:11})
    const view = resolveScene(lesson)
    if (view.kind !== 'absolute') throw new Error('Expected determined return voyage')
    const simulation = view.simulation
    expect(simulation.events.find(event => event.stageId === 'depart')?.time.toString()).toBe('30')
    expect(simulation.events.find(event => event.stageId === 'homecoming')?.time.toString()).toBe('330')
    expect(simulation.stateAt(330).actors.map(a => a.position.toString())).toEqual(['0', '11'])
    lesson.parameters.find(p => p.id === 'raftDistance')!.value = '8'
    expect(solve(lesson).answer).toBe('14 км/ч')
  })
})
