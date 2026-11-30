import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const waterExamples = catalog.filter(lesson => /^ege-river-(?:leg-times|time-difference)-/u.test(lesson.id))

function example(id: string) {
  return structuredClone(waterExamples.find(lesson => lesson.id === id)!)
}

describe('river conditions reconstructed from measured legs', () => {
  it.each(waterExamples.map(lesson => [lesson.id] as const))('states the measurements with live references in %s', id => {
    const lesson = example(id)
    const delays = id.includes('time-difference')
    for (const locale of ['ru', 'en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      expect(text).toMatch(locale === 'ru' ? /Между двумя причалами/u : /The two piers are/u)
      expect(text).toMatch(locale === 'ru' ? /Скорость течения постоянна/u : /current speed is constant/u)
      expect(text).toMatch(locale === 'ru'
        ? delays ? /путь занимает на .* больше времени/u : /собственная скорость судна одинакова в обе стороны/iu
        : delays ? /upstream leg takes .* longer/u : /same still-water speed on both legs/u)
      expect(text).not.toMatch(/этап|stage|\(\(\(/iu)
      const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
      expect(resolveStatement({lesson, statement})).toMatchObject({text, missing: 0, unknown: 0})
      const print = readPrintPremises(lesson, text)!
      expect(print.has({kind: 'landmark', markId: 'downstream', field: 'coordinate'})).toBe(true)
      for (const paramId of delays ? ['boatSpeed', 'timeDifferenceMinutes'] : ['downstreamMinutes', 'upstreamMinutes']) {
        expect(print.has({kind: 'parameter', paramId, field: 'value'})).toBe(true)
      }
      const doc = builtinDocument(lesson)
      expect(resolveStatement(doc)).toEqual(withStatementEdition('sceneComparisons', () => resolveStatement(doc)))
      expect(generateStatement(lesson)).not.toBe(withStatementEdition('sceneComparisons', () => generateStatement(lesson)))
    })
  })

  it('follows disclosed edits in a renamed copy and keeps the upstream direction first', () => {
    const lesson = example('ege-river-time-difference-01')
    lesson.id = 'teacher-upstream-round-trip'
    lesson.scene.actors[0].name = 'Волна'
    const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
    const parameter = (id: string) => lesson.parameters.find(p => p.id === id)!
    parameter('distance').value = '42'
    parameter('boatSpeed').value = '11'
    Object.assign(parameter('timeDifferenceMinutes'), {unit: 'h', value: '9/4'})
    lesson.scene.landmarks[0].label = 'Сосны'
    lesson.scene.landmarks[1].label = 'Маяк'
    const text = generateStatement(lesson)
    expect(text).toContain('42 км')
    expect(text).toContain('Волна идёт от пункта «Маяк» к пункту «Сосны» против течения')
    expect(text).toContain('11 км/ч')
    expect(text).toContain('на 2,25 ч больше времени')
    expect(resolveStatement({lesson, statement}).text).toBe(text)
    expect(solve(lesson)).toMatchObject({status: 'solved', answerKey: '3'})
  })

  it('preserves stricter bounds and does not access illustrative values', () => {
    const lesson = example('ege-river-leg-times-02')
    lesson.id = 'teacher-river-two-legs'
    const current = lesson.parameters.find(p => p.id === 'current')!
    current.domain!.max = '4'
    const own = lesson.parameters.find(p => p.id === 'boatSpeed')!
    for (const parameter of [current, own]) {
      Object.defineProperty(parameter, 'value', {get() { throw Error('Read an illustrative value') }})
    }
    const text = generateStatement(lesson)
    expect(text).toContain('по течению за 72 мин и возвращается против течения за 120 мин')
    expect(text).toContain('Скорость течения обозначим c.')
    expect(text).toContain('c ≤ 4 км/ч.')
    expect(text).toContain('Найдите собственную скорость судна (км/ч).')
  })

  it('falls back when a measured leg uses a different travel command or ends at the wrong event', () => {
    const lesson = example('ege-river-leg-times-02')
    lesson.scene.actors[0].stages[1].rate = '-9'
    expect(generateStatement(lesson)).not.toContain('Собственная скорость судна одинакова в обе стороны.')

    const difference = example('ege-river-time-difference-01')
    const fact = difference.eventFacts![0]
    if (fact.kind !== 'elapsed') throw new Error('Expected an elapsed fact')
    fact.toStageId = difference.scene.actors[0].stages[2].id
    expect(generateStatement(difference)).not.toContain('путь занимает на 120 мин больше времени')
    expect(generateStatement(difference)).toContain('Весь рейс от отправления до возвращения')
  })

  it('keeps the equation when its travel time uses another distance or the current has no disclosed direction', () => {
    const lesson = example('ege-river-time-difference-01')
    const fact = lesson.eventFacts![0]
    if (fact.kind !== 'elapsed' || typeof fact.minutes !== 'object' || !('op' in fact.minutes) ||
        typeof fact.minutes.left !== 'object' || !('op' in fact.minutes.left)) throw new Error('Expected a sum of travel times')
    lesson.parameters.push({id: 'other-distance', label: 'Расстояние до другого причала', unit: 'km', given: true, value: '42'})
    fact.minutes.left.left = {param: 'other-distance'}
    expect(generateStatement(lesson)).not.toContain('путь занимает на 120 мин больше времени')
    expect(generateStatement(lesson)).toContain('42 /')

    const times = example('ege-river-leg-times-01')
    delete times.parameters.find(p => p.id === 'current')!.domain
    expect(generateStatement(times)).not.toContain('по течению за 120 мин')
  })
})
