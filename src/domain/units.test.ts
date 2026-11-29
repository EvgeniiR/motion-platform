import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import type { Parameter, Scalar } from './model'
import { q } from './rational'
import { displayQuantityUnit, displayUnit, normalizeScalar, resolveQuantity, sceneUnits } from './units'

const ref = (param: string) => ({param})
const parameter = (id: string, value: string, unit: string): Parameter => ({id, label: id, value, unit, given: true})
const rate = parameter('v', '2', 'м/с')
const time = parameter('t', '1/4', 'ч')

describe('exact unit projection', () => {
  it.each([
    ['м/с', 'км/ч', '18/5'], ['km/hr', 'м/с', '5/18'],
    ['h', 'мин', '60'], ['км', 'cm', '100000'],
    ['м³', 'л', '1000'], ['cm^3', 'mL', '1'], ['л/с', 'm³/min', '3/50'],
    ['об/мин', 'deg/s', '6'], ['job/d', 'работы/ч', '1/24'],
    ['pieces/minute', 'шт./ч', '60'], ['деталей/час', 'деталей/мин', '1/60'],
    ['%', '1', '1/100'], ['чел.·h', 'person·min', '60'],
  ])('%s to %s uses factor %s', (source, target, result) => {
    expect(String(resolveQuantity(ref('x'), [parameter('x', '1', source)], target))).toBe(result)
  })

  it('adds literal speed differences on the stage scale before multiplying by a scalar', () => {
    const extra: Scalar = {op: 'add', left: ref('v'), right: '21'}
    for (const expression of [{op: 'mul', left: extra, right: '2'}, {op: 'mul', left: '2', right: extra}] as Scalar[]) {
      expect(String(resolveQuantity(expression, [rate], 'km/h'))).toBe('282/5')
    }
    expect(String(resolveQuantity({op: 'sub', left: ref('v'), right: ref('u')},
      [rate, parameter('u', '360', 'м/мин')], 'km/h'))).toBe('-72/5')
  })

  it('multiplies and divides named quantities in their respective units', () => {
    expect(String(resolveQuantity({op: 'mul', left: ref('v'), right: ref('t')}, [rate, time], 'km'))).toBe('9/5')
    expect(String(resolveQuantity({op: 'div', left: ref('s'), right: ref('t')},
      [parameter('s', '1800', 'м'), time], 'км/ч'))).toBe('36/5')
    const percent = parameter('p', '25', '%')
    expect(String(resolveQuantity({op: 'mul', left: '12', right: ref('p')}, [percent], 'L'))).toBe('3')
    expect(String(resolveQuantity({op: 'mul', left: ref('p'), right: '12'}, [percent], 'L'))).toBe('3')
  })

  it('does not inspect sample values when binding symbols', () => {
    const symbols = [{id: 'v', unit: 'м/с', get value(): never { throw new Error('sample was read') }}]
    expect(normalizeScalar(ref('v'), symbols, 'km/h')).toEqual({op: 'mul', left: ref('v'), right: '18/5'})
    expect(String(resolveQuantity(ref('legacy'), [parameter('legacy', '3/4', '')], 'мин'))).toBe('3/4')
  })

  it('rejects incompatible dimensions even for zero or compound expressions', () => {
    const litre = parameter('V', '0', 'L')
    expect(() => resolveQuantity(ref('V'), [litre], 'км')).toThrow(/V.*L.*км/)
    expect(() => normalizeScalar({op: 'add', left: ref('V'), right: ref('v')}, [litre, rate], 'L')).toThrow()
    expect(() => normalizeScalar({op: 'mul', left: ref('v'), right: ref('t')}, [rate, time], 'deg')).toThrow()
    expect(() => normalizeScalar(ref('a'), [parameter('a', '0', 'заказов')], 'упаковок')).toThrow()
  })

  it('uses local labels for known units and preserves a custom name', () => {
    expect(displayUnit(sceneUnits({unit: 'km', period: 'hour'}).rate)).toBe('км/ч')
    expect(displayUnit('м³/сут', 'en')).toBe('m³/d')
    expect(displayUnit('Набор A/h')).toBe('Набор A/ч')
    expect(displayQuantityUnit('job', q(0))).toBe('ед. работы')
    expect(displayQuantityUnit('работы', q(1))).toBe('ед. работы')
    expect(displayQuantityUnit('job', q('1/2'))).toBe('работы')
    expect(displayQuantityUnit('ед. работы/ч', q('1/3'))).toBe('работы/ч')
    withAppLocale('en', () => {
      expect(displayUnit('Набор A/ч')).toBe('Набор A/h')
      expect(displayUnit('чел.·ч')).toBe('person·h')
      expect(displayQuantityUnit('чел.', q(9))).toBe('people')
      expect(displayQuantityUnit('шт./ч', q(-1))).toBe('item/h')
      expect(displayQuantityUnit('шт./ч', q(0))).toBe('items/h')
      expect(displayQuantityUnit('чел.·ч', q(2))).toBe('person·h')
      expect(displayUnit(sceneUnits({unit: 'km', period: 'hour'}).time)).toBe('min')
      expect(resolveQuantity(ref('v'), [{...rate, value: '0,5'}], 'km/h').toString()).toBe('9/5')
    })
  })
})
