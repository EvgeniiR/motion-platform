import { describe, expect, it } from 'vitest'
import { declaredGraphSegments } from '../domain/graphMotion'
import { withAppLocale } from '../i18n/locale'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { generatedStatementNodes, generateStatement } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const example = (id: string) => structuredClone(catalog.find(lesson => lesson.id === id)!)
const linked = (lesson:ReturnType<typeof example>) => ({version:1 as const,nodes:generatedStatementNodes(lesson)})

describe('vehicle speed conditions', () => {
  it('states acceleration from rest and the supplied law with linked quantities', () => {
    const lesson = example('exercise-acceleration-distance')
    const document = builtinDocument(lesson)
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      expect(text).toContain('v = √(2as)')
      expect(text).toContain(locale === 'ru' ? 'прирост скорости в км/ч за час' : 'gain in speed in km/h per hour')
      expect(text).not.toMatch(/начинает движение в точке|starts moving at coordinate|По условию|We are given/u)
      expect(resolveStatement({lesson,statement:linked(lesson)})).toMatchObject({text,missing:0,unknown:0})
      expect(resolveStatement(document)).toEqual(withStatementEdition('sceneComparisons',() => resolveStatement(document)))
      expect(withStatementEdition('sceneComparisons',() => generateStatement(lesson))).not.toBe(text)
    })
    lesson.id = 'edited-acceleration'
    const statement = linked(lesson)
    lesson.parameters.find(parameter => parameter.id === 'v')!.value = '180'
    expect(resolveStatement({lesson,statement}).text).toContain('180 км/ч')
    expect(solve(lesson).answerKey).toBe('9/5')
  })

  it('keeps braking speed loss in its authored units and requires a moment before stopping', () => {
    const lesson = example('exercise-braking-time')
    const statement = linked(lesson)
    const text = generateStatement(lesson)
    expect(text).toContain('3 м/с/с')
    expect(text).toContain('уменьшение скорости в м/с за секунду')
    expect(text).toContain('s = v₀t − at²/2')
    expect(text).toContain('К некоторому моменту до остановки автомобиль проехал 90 м.')
    expect(text).not.toMatch(/10800|Скорость в искомый момент/u)
    lesson.parameters.find(parameter => parameter.id === 'brake')!.value = '2'
    lesson.parameters.find(parameter => parameter.id === 'metres')!.value = '108'
    expect(resolveStatement({lesson,statement})).toMatchObject({text:generateStatement(lesson),missing:0,unknown:0})
    expect(generateStatement(lesson)).toContain('2 м/с/с')
    expect(solve(lesson).answerKey).toBe('6')
    delete lesson.parameters.find(parameter => parameter.id === 'remaining')!.domain
    expect(generateStatement(lesson)).not.toContain('К некоторому моменту до остановки')
  })

  it('introduces the chart and keeps exact edited vertices in the attached figure', () => {
    const lesson = example('exercise-speed-chart')
    const text = generateStatement(lesson)
    expect(text).toContain('На графике показано, как менялась скорость автомобиля')
    expect(text).toContain('Запишите четыре цифры')
    expect(text).not.toMatch(/проходит через точки|останавливается через/u)
    expect(linked(lesson).nodes.at(-1)).toMatchObject({kind:'reference',reference:{kind:'question'}})
    const [first,second] = lesson.scene.actors[0].stages
    first.graph!.to = '42'
    second.graph!.from = '42'
    first.rate = '7/5'
    second.rate = '-1/15'
    expect(generateStatement(lesson)).toBe(text)
    expect(declaredGraphSegments(lesson,lesson.scene.actors[0].id,'position').slice(0,2)).toMatchObject([
      {minutes:'0',graph:{from:'0',to:'42',endMinutes:'30'}},
      {minutes:'30',graph:{from:'42',to:'40',endMinutes:'60'}},
    ])
    expect(solve(lesson).answerKey).toBe('1342')
  })
})
