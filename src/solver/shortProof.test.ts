import { describe, expect, it } from 'vitest'
import { flowCases } from '../content/taskbook/flowCases'
import { linearRelationsCases } from '../content/taskbook/linearRelations'
import { solve } from './solve'

const pumps = () => flowCases.find(item => item.id === 'practice-flow-paired-pump-tests')!.build()
const training = () => linearRelationsCases.find(item => item.id === 'road-training-two-meetings')!.build()

describe('classroom derivations from identified active stages and stated equations',() => {
  it('counts each of three rates twice, keeps evidence and full equations, and allows reordered pairs',() => {
    const lesson = pumps()
    lesson.id = 'teacher-copy'
    lesson.scene.actors.reverse()
    for (const eq of lesson.relations!.reverse()) [eq.left,eq.right] = [eq.right,eq.left]
    for (const p of lesson.parameters.filter(p => !p.given)) p.value = '371'
    const proof = solve(lesson)
    expect(proof.status).toBe('solved')
    expect(proof.steps.map(s => s.title)).toEqual(['Расход воды для каждой пары труб','Общий расход трёх труб','Время наполнения'])
    expect(proof.steps[0].model?.rows.map(row => row.values)).toEqual([
      ['360 ÷ 20 = 18','20','360'],
      ['360 ÷ 15 = 24','15','360'],
      ['360 ÷ 12 = 30','12','360'],
    ])
    expect(proof.steps[1].body).toContain('(18 + 24 + 30) ÷ 2 = 36 л/мин')
    expect(proof.steps[2]).toMatchObject({moment:{minutes:'10'}})
    expect(proof.equationSteps?.[0].body).toContain('a + b = 18\na + c = 24\nb + c = 30')
    expect(proof.equationSteps?.[1].body).toContain('2a = 18 + 24 − 30 = 12')
    expect(proof.equationAlternative).toBe(true)
    expect(proof.evidence?.kind).toBe('stock')
    lesson.parameters.find(p => p.id === 'timeAB')!.value = '6'
    expect(solve(lesson)).toMatchObject({status:'inconsistent'})
    expect(solve(lesson).equationSteps).toBeUndefined()
  })

  it('can combine rates given directly, and uses only the remaining stock for its final time',() => {
    const lesson = pumps()
    lesson.relations!.forEach((eq,i) => {eq.right = ['30','24','18'][i]})
    lesson.scene.initialStock = '36'
    const proof = solve(lesson)
    expect(proof.answer).toBe('9 мин от начала')
    expect(proof.steps[0].body).toContain('Известен расход воды для каждой пары труб')
    expect(proof.steps[0].model?.columns).toEqual(['Расход, л/мин'])
    expect(proof.steps.at(-1)?.body).toContain('324 ÷ 36 = 9 мин')
  })

  it('describes only the measured pairs as amount divided by time',() => {
    const lesson = pumps()
    lesson.relations![1].right = '24'
    const proof = solve(lesson)
    expect(proof.answer).toBe('10 мин от начала')
    const {body,model} = proof.steps[0]
    expect(model?.rows.map(row => row.values)).toEqual([
      ['360 ÷ 12 = 30','12','360'],
      ['24 (по условию)','—','—'],
      ['360 ÷ 20 = 18','20','360'],
    ])
    expect(body).not.toContain('трёх опытов')
  })

  it('falls back for a changed schedule, repeated pair, changed sample volume, or different question',() => {
    const later = pumps()
    later.scene.actors[0].stages[0].start = {kind:'time',minutes:'2'}
    expect(solve(later).status).toBe('solved')
    expect(solve(later).equationSteps).toBeUndefined()
    const repeat = pumps()
    repeat.relations![2].left = repeat.relations![1].left
    expect(solve(repeat).status).toBe('inconsistent')
    const unequal = pumps()
    unequal.relations![0].right = {op:'div',left:'300',right:{param:'timeAB'}}
    expect(solve(unequal).equationSteps).toBeUndefined()
    const single = pumps()
    single.question = {kind:'parameter',paramId:'rate-2'}
    expect(solve(single).equationSteps).toBeUndefined()
  })

  it('matches signed physical runs to their own meeting facts even after actor and equation reordering',() => {
    const lesson = training()
    lesson.id = 'changed-title-and-order'
    lesson.scene.actors.reverse()
    for (const eq of lesson.relations!.reverse()) [eq.left,eq.right] = [eq.right,eq.left]
    lesson.parameters.find(p => p.id === 'factor')!.value = '3'
    for (const p of lesson.parameters.filter(p => !p.given)) p.value = '55'
    const proof = solve(lesson)
    expect(proof.answer).toBe('7 км/ч')
    expect(proof.steps).toHaveLength(3)
    expect(proof.steps.map(s => s.moment?.minutes)).toEqual(['180','120',undefined])
    expect(proof.steps[2].model?.followup).toContain('14 ÷ 2 = 7 км/ч')
    expect(proof.equationSteps?.some(s => s.title.includes('равенств'))).toBe(true)
  })

  it('requires each meeting to belong to its trial and keeps unlabelled legacy copies readable',() => {
    const lesson = training()
    const [first,second,third] = lesson.scene.actors
    expect(solve(lesson).equationSteps).toBeDefined()
    first.trialId = third.trialId
    expect(solve(lesson).answer).toBe('14 км/ч')
    expect(solve(lesson).equationSteps).toBeUndefined()
    second.trialId = third.trialId
    expect(solve(lesson).equationSteps).toBeUndefined()
    lesson.scene.actors.forEach(actor => { delete actor.trialId })
    expect(solve(lesson).equationSteps).toBeDefined()
  })

  it('keeps general reasoning when rates do not change independently or a run no longer models the same meeting',() => {
    const degenerate = training()
    degenerate.parameters.find(p => p.id === 'factor')!.value = '1'
    expect(solve(degenerate).status).toBe('inconsistent')
    degenerate.parameters.find(p => p.id === 'increase')!.value = '15'
    expect(solve(degenerate).status).not.toBe('solved')
    const changed = training()
    changed.scene.actors[0].stages[0].start = {kind:'time',minutes:'10'}
    expect(solve(changed).equationSteps).toBeUndefined()
    const moved = training()
    moved.scene.landmarks.find(m => m.id === 'alternate-meeting')!.at = '33'
    expect(solve(moved).equationSteps).toBeUndefined()
  })
})
