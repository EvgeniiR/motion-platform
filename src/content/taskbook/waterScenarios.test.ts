import { describe, expect, it } from 'vitest'
import { extendForProof } from '../../app/proofPlayback'
import { compileScene, velocityThroughWater } from '../../domain/simulation'
import { decodeLessonFile, encodeLessonFile } from '../../library/lessonFile'
import { createTaskSnapshot, openTaskCopy } from '../../sharing/snapshot'
import { resolveScene } from '../../solver/sceneInference'
import { solve } from '../../solver/solve'
import { waterScenarios } from './waterScenarios'

describe('river and ship comparisons', () => {
  it('solves both seasonal ratios with one engine speed, independent of the stored trials', () => {
    const lesson = waterScenarios[0].build()
    for (const parameter of lesson.parameters.filter(p => !p.given)) parameter.value = '99'
    const result = solve(lesson)
    expect(result.answer).toBe('6 км/ч')
    expect(result.steps[0].model?.rows.map(row=>row.values)).toEqual([
      ['v + c₁','v − c₁','2'], ['v + c₂','v − c₂','7/5'],
    ])
    const view = resolveScene(lesson)
    expect(view.kind).toBe('absolute')
    if (view.kind !== 'absolute') throw Error(view.kind)
    for (const [at, own, speeds] of [[0, 18, [24,21]], [30, -18, [-12,-15]]] as const) {
      const {actors,current} = view.simulation.stateAt(at)
      expect(actors.map(a => a.current!.toString())).toEqual(['6','3'])
      expect(actors.map(a => a.rate.toNumber())).toEqual(speeds)
      expect(actors.map(a => velocityThroughWater(a, current!)!.toNumber())).toEqual([own, own])
    }
    lesson.parameters.find(p => p.id === 'drop')!.value = '4'
    expect(solve(lesson).answer).toBe('8 км/ч')
    lesson.parameters.find(p => p.id === 'summerRatio')!.value = '2'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('keeps the true vessel speed free and locates each bow and stern through the pass', () => {
    const lesson = waterScenarios[1].build()
    lesson.parameters.find(p => p.id === 'baseSpeed')!.value = '72'
    lesson.parameters.find(p => p.id === 'difference')!.value = '17'
    expect(solve(lesson).answer).toBe('4,8 км/ч')
    expect(solve({...lesson, question:{kind:'parameter',paramId:'baseSpeed'}}).status).toBe('underdetermined')
    const result = solve(lesson)
    expect(result.steps[0].model?.rows.at(-1)).toMatchObject({total:true,values:['180 + 140 + 100 + 220 = 640']})
    expect(result.steps.map(step => step.body).join(' ')).toContain('640/8 = 80 м/мин')
    const view = resolveScene(lesson)
    expect(view.kind).toBe('relative')
    if (view.kind !== 'relative') throw Error(view.kind)
    const ends = (t: string) => view.simulation.stateAt(t).actors.map(a => [a.leftEnd!.toString(),a.position.toString()])
    expect(ends('0')).toEqual([['-140','0'],['-420','-320']])
    expect(ends('9/4')[1][1]).toBe('-140') // First contact, fast bow at slow stern.
    expect(ends('21/4')[1][0]).toBe('0') // Last contact, fast stern at slow bow.
    expect(ends('8')).toEqual([['-140','0'],['220','320']])
    for (const [id, value, answer] of [['after','300','5,4 км/ч'], ['leadLength','220','6 км/ч'], ['elapsed','10','4,8 км/ч']]) {
      lesson.parameters.find(p => p.id === id)!.value = value
      expect(solve(lesson).answer).toBe(answer)
    }
  })

  it('seeks the edited final clearance beyond the original eight-minute window', () => {
    const lesson = waterScenarios[1].build()
    lesson.parameters.find(p => p.id === 'elapsed')!.value = '10'
    const result = solve(lesson)
    expect(result.answer).toBe('3,84 км/ч')
    const end = result.steps.find(step => step.title === 'Конец измерения')!.moment!
    expect(end.minutes).toBe('10')
    const view = resolveScene(extendForProof(lesson, end.minutes))
    expect(view.kind).toBe('relative')
    if (view.kind !== 'relative') throw Error(view.kind)
    const [slow, fast] = view.simulation.stateAt(end.minutes).actors
    expect(fast.leftEnd!.sub(slow.position).toString()).toBe('220')
    expect(lesson.scene.duration).toBe('8')
  })

  it.each(waterScenarios)('keeps $id editable in personal files and public copies', async example => {
    const lesson = example.build()
    const doc = {version:9 as const, lesson, notes:[]}
    const privateCopy = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text()))
    const publicIllustrations = Object.fromEntries(lesson.parameters.filter(p => !p.given).map(p => [p.id, p.value]))
    const publicCopy = createTaskSnapshot(doc, {publicIllustrations})
    if (lesson.scene.actors.some(actor => actor.current)) {
      expect(privateCopy.version).toBe(9)
      expect(publicCopy.version).toBe(7)
    }
    for (const copy of [privateCopy, openTaskCopy(publicCopy)]) {
      expect(copy.lesson.scene).toEqual(lesson.scene)
      expect(solve(copy.lesson).answer).toBe(solve(lesson).answer)
      expect(() => compileScene(copy.lesson)).not.toThrow()
    }
  })
})
