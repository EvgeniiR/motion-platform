import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const example = (id: string) => structuredClone(catalog.find(lesson => lesson.id === id)!)

describe('marine observations in generated conditions', () => {
  it.each([
    ['sea-cargo-overtaking', 'elapsed', '8', '180', '220', '24/5'],
    ['exercise-freighters', 'mins', '12', '400', '600', '6'],
  ])('describes the beginning and end of %s', (id,timeId,time,before,after,key) => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example(id)
      const condition = generateStatement(lesson)
      const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
      const shown = resolveStatement(builtinDocument(lesson)).text
      expect(withStatementEdition('sceneComparisons', () => resolveStatement(builtinDocument(lesson)).text)).toBe(shown)
      expect(withStatementEdition('sceneComparisons', () => generateStatement(lesson))).not.toBe(condition)
      expect(condition).toContain(locale === 'ru' ? 'в одном направлении с постоянными скоростями' : 'in the same direction at constant speeds')
      expect(condition).toContain(locale === 'ru' ? `на ${before} м позади кормы` : `${before} m behind the stern`)
      expect(condition).toContain(locale === 'ru' ? `Через ${time} мин корма` : `After ${time} min, the stern`)
      expect(condition).toContain(locale === 'ru' ? `на ${after} м впереди носа` : `${after} m ahead of the bow`)
      expect(condition).not.toMatch(/На озере|lake|По условию|we are given/iu)
      expect(resolveStatement({lesson,statement}).text).toBe(condition)
      expect(readPrintPremises(lesson,condition)?.has({kind:'parameter',paramId:timeId,field:'value'})).toBe(true)
      expect(solve(lesson)).toMatchObject({status:'solved',answerKey:key})

      lesson.parameters.find(p => p.id === timeId)!.value = '22'
      expect(resolveStatement({lesson,statement}).text).toContain(locale === 'ru' ? 'Через 22 мин' : 'After 22 min')
    })
  })

  it('requires the encoded starting gap and preserves separately stated conditions', () => {
    const lesson = example('sea-cargo-overtaking')
    lesson.id = 'teacher-cargo'
    lesson.parameters.find(p => p.id === 'after')!.domain = {min:'100'}
    Object.defineProperty(lesson.parameters.find(p => p.id === 'baseSpeed')!, 'value', {get() {
      throw new Error('Read hidden illustration speed')
    }})
    const statement = generateStatement(lesson)
    expect(statement).toContain('≥ 100 м')
    expect(statement).toContain('Суда «Маяк» и «Волна»')
    lesson.scene.actors.find(a => a.id === 'lead')!.initial = '999'
    expect(generateStatement(lesson)).not.toContain('позади кормы судна')
  })

  it('takes the two transport modes from the checked exercise, including in a detached copy', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const source = example('exercise-sea-flight')
      const authored = resolveStatement(builtinDocument(source)).text
      expect(withStatementEdition('sceneComparisons', () => resolveStatement(builtinDocument(source)).text)).toBe(authored)
      source.id = 'teacher-mixed-journey'
      const condition = generateStatement(source)
      expect(condition).toContain(locale === 'ru' ? 'на яхте со скоростью 20 км/ч' : 'by yacht at 20 km/h')
      expect(condition).toContain(locale === 'ru' ? 'на самолёте со скоростью 480 км/ч' : 'by plane at 480 km/h')
      const statement = {version:1 as const, nodes:generatedStatementNodes(source)}
      source.parameters.find(p => p.id === 'b')!.value = '400'
      expect(resolveStatement({lesson:source,statement}).text).toContain(locale === 'ru'
        ? 'на самолёте со скоростью 400 км/ч' : 'by plane at 400 km/h')
      source.scene.actors[0].stages[1].rate = '400'
      expect(generateStatement(source)).not.toMatch(/на самолёте|by plane/u)
    })
  })
})
