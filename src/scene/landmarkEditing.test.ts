import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { q } from '../domain/rational'
import { compileScene } from '../domain/simulation'
import { solve } from '../solver/solve'
import { dragIncrement, dragPosition, landmarkSource, moveLandmark } from './landmarkEditing'

const chase = catalog[0]

describe('linear landmark editing', () => {
  it('moves the linked mark and recalculates the stage and answer in one edit', () => {
    const changed = moveLandmark(chase, 'm', '9')
    expect(changed.scene).toBe(chase.scene)
    expect(changed.scene.landmarks[1].at).toEqual({param:'marker-m'})
    expect(changed.parameters.find(p => p.id === 'marker-m')?.value).toBe('9')
    const simulation = compileScene(changed)
    expect(simulation.events.find(e => e.stageId === 'second-departure')?.time.toString()).toBe('45')
    expect(simulation.stateAt('60').actors[1].position.toString()).toBe('9/2')
    expect(solve(changed).answer).toContain('135 мин')
    expect(solve(chase).answer).toContain('90 мин')
    expect(moveLandmark(changed, 'm', '18/2')).toBe(changed)
  })

  it('retains rational values and the original parameter unit, even starting at zero', () => {
    const lesson = structuredClone(chase)
    const parameter = lesson.parameters.find(p => p.id === 'marker-m')!
    Object.assign(parameter,{unit:'m',value:'0'})
    const source = landmarkSource(lesson,lesson.scene.landmarks[1])
    expect(source.editable).toBe(true)
    if (!source.editable) return
    expect(source.scenePerUnit.toString()).toBe('1/1000')
    const edited = moveLandmark(lesson, 'm', q('9/7').div(source.scenePerUnit).toString())
    expect(edited.parameters.find(p => p.id === 'marker-m')).toMatchObject({unit:'m',value:'9000/7'})
    expect(compileScene(edited).events.find(e => e.stageId === 'second-departure')?.time.toString()).toBe('45/7')
    const literal = moveLandmark(chase, 'a', '-2/7')
    expect(literal.scene.landmarks[0].at).toBe('-2/7')
  })

  it('preserves hidden and formula sources and rejects invalid exact input or bridge order', () => {
    const lesson = structuredClone(chase)
    lesson.parameters.find(p => p.id === 'marker-m')!.given = false
    const mark = lesson.scene.landmarks[1]
    expect(landmarkSource(lesson,mark)).toEqual({editable:false,reason:'unknown'})
    expect(() => moveLandmark(lesson,'m','9')).toThrow()
    mark.at = {op:'add',left:'1',right:'2'}
    expect(landmarkSource(lesson,mark)).toEqual({editable:false,reason:'formula'})
    expect(() => moveLandmark(lesson,'m','9')).toThrow()
    expect(() => moveLandmark(chase,'m','1/0')).toThrow()
    const train = catalog.find(l => l.scene.environment === 'rail')!
    const start = train.scene.landmarks.find(m => m.role === 'bridgeStart')!
    expect(() => moveLandmark(train,start.id,'1000000000000')).toThrow()
  })

  it('snaps each pointer sample from its original exact coordinate on the same axis', () => {
    const scale = q('9/70')
    const step = dragIncrement(scale)
    expect(step.toString()).toBe('1')
    const at = (delta: number) => dragPosition(q(6),delta,scale,step,q(0),q(36)).toString()
    expect([at(23.4),at(-8),at(23.4),at(0),at(500)]).toEqual(['9','5','9','6','36'])
  })
})
