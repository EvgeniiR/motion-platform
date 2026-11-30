import { describe, expect, it } from 'vitest'
import { exerciseById } from '../content/exercises'
import type { Lesson } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { project, rawReader } from './facts'
import { riverEquationSetup } from './riverEquationSetup'

const lesson = (id: string) => structuredClone(exerciseById.get(id)!.lesson)
const setup = (source: Lesson) => riverEquationSetup(project(source), source.relations![0], 'x')

describe('set up river equalities from the voyage and stated quantities', () => {
  it.each([
    ['exercise-river-time-current','11 − x км/ч','6 ч'],
    ['exercise-river-time-boat-1','x − 1 км/ч','255 км'],
    ['exercise-river-time-boat-2','x − 1 км/ч','224 км'],
    ['exercise-ship-current-1','15 + x км/ч','10 ч стоянки'],
    ['exercise-ship-current-2','16 − 10 = 6 ч','80 мин = 4/3 ч'],
    ['exercise-ship-current-3','16 + x км/ч','7 ч стоянки'],
    ['exercise-ship-still-water-1','18 − 10 = 8 ч','150 мин = 2,5 ч'],
    ['exercise-ship-still-water-2','x + 1 км/ч','2 ч стоянки'],
    ['exercise-voyage-distance','x/2 км','(x/2)·(1/28 + 1/22) = 25'],
    ['exercise-yacht-raft','24/2 = 12 ч','Судно вышло на 1 ч позже'],
    ['exercise-seasonal-current','v = 4·x','v = 5·(x − 1)'],
  ])('explains the checkable physical quantities in %s', (id, one, two) => {
    const step = withAppLocale('ru', () => setup(lesson(id)))
    const explanation = [step?.body, ...step?.model?.rows.flatMap(row => row.values) ?? [], step?.model?.followup].join(' ')
    expect(explanation).toContain(one)
    expect(explanation).toContain(two)
  })

  it('uses edited ratios in either equation orientation and ignores illustrative values', () => {
    const source = lesson('exercise-seasonal-current')
    source.id = 'teacher-copy'
    source.parameters.find(p => p.id === 'spring')!.value = '2'
    source.parameters.find(p => p.id === 'x')!.value = '900'
    const relation = source.relations![0]
    ;[relation.left, relation.right] = [relation.right, relation.left]
    const step = withAppLocale('en', () => setup(source))
    expect(step?.body).toContain('r = (v + c)/(v − c)')
    expect(step?.model?.rows).toEqual([
      {label:'Before the slowdown',values:['x','2','v = 3·x']},
      {label:'After the slowdown',values:['x − 1','1.5','v = 5·(x − 1)']},
    ])
  })

  it('chooses separate symbols and shows the converted current in a renamed seasonal problem', () => {
    const source = lesson('exercise-seasonal-current')
    const current = source.parameters.find(p => p.id === 'x')!
    current.label = 'v'
    current.unit = 'm/min'
    const step = withAppLocale('en', () => setup(source))
    expect(step?.body).toContain('Let u be the boat’s constant still-water speed')
    expect(step?.body).toContain('Measure both in km/h')
    expect(step?.model?.rows[0].values[0]).toBe('0.06·v')
  })

  it('returns the two directed speeds in the relation’s rate units', () => {
    const source = lesson('exercise-river-time-current')
    source.parameters.find(p => p.id === 'x')!.unit = 'm/min'
    const read = rawReader(project(source))
    const [up,down] = setup(source)!.positiveRates!.map(read)
    expect(up.constant.toString()).toBe('11')
    expect(up.terms.get('x')!.toString()).toBe('-3/50')
    expect(down.terms.get('x')!.toString()).toBe('3/50')
  })

  it('requires the current and commands to support the meaning of the equality', () => {
    const changed = lesson('exercise-ship-still-water-2')
    const stop = changed.scene.actors[0].stages[1]
    stop.rate = '0'
    delete stop.docked
    expect(setup(changed)).toBeUndefined()
    const moved = lesson('exercise-yacht-raft')
    moved.scene.actors.reverse()
    expect(setup(moved)).toBeDefined()
    moved.scene.actors.find(actor => actor.glyph === 'raft')!.trialId = 'different trial'
    expect(setup(moved)).toBeUndefined()
    const hidden = lesson('exercise-ship-current-2')
    hidden.parameters.find(p => p.id === 'p')!.given = false
    expect(setup(hidden)).toBeUndefined()
    const oneWay = lesson('exercise-voyage-distance')
    oneWay.scene.actors[0].stages.splice(1,2)
    expect(setup(oneWay)).toBeUndefined()
  })
})
