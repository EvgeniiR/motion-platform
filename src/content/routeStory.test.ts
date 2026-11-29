import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { catalog } from './catalog'
import { generatedStatementNodes, generateStatement, generateStatementQuestion } from './statement'
import { resolveStatement } from './statementBindings'
import { withPreviousStatementWording } from './statementWording'

function example(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

describe('classroom journey narratives', () => {
  it('keeps both nonzero map readings and both speed references live when a pupil edits the journey', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example('lake-paddling-distance')
      const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
      const read = () => resolveStatement({lesson, statement}).text
      expect(read()).toBe(generateStatement(lesson))
      expect(read()).toContain(locale === 'ru' ? 'от лодочной станции' : 'from the boathouse')
      lesson.scene.landmarks[0].label = 'X {{0}}'
      lesson.scene.landmarks[1].at = '19'
      lesson.parameters.find(p => p.id === 'inbound')!.value = '17'
      expect(read()).toContain('X {{0}}')
      expect(read()).toContain(locale === 'ru' ? '19 км' : '19 km')
      expect(read()).toContain(locale === 'ru' ? '17 км/ч' : '17 km/h')
    })
  })

  it('keeps the answer a speed when the selected line segment slopes down', () => {
    const lesson = example('road-graph-cyclist')
    lesson.question = {kind:'graphSpeed',actorId:'rider',stageId:'back'}
    expect(generateStatementQuestion(lesson)).toContain('скорость на участке от 20 мин до 30 мин')
    expect(withAppLocale('en', () => generateStatementQuestion(lesson))).toContain('speed from 20 min to 30 min')
    lesson.scene.actors[0].name = 'Нина'
    expect(generateStatement(lesson)).toContain('Нина')
  })

  it('retains other observations when a special lake story no longer applies', () => {
    const lesson = example('lake-crossing')
    lesson.observations!.push({id:'s', minutes:'40', value:'8',quantity:{kind:'distance',actorId:'boat'}})
    expect(generateStatement(lesson)).toContain('путь, пройденный')
    expect(generateStatement(lesson)).toContain('8 км')
  })

  it('keeps a course with unknown signed speed and rejects an unsupported change of direction', () => {
    const lesson = example('track-lap')
    Object.defineProperty(lesson.parameters.find(p => p.id === 'pace')!, 'value', {get() {throw Error('Read hidden example speed')}})
    expect(generateStatement(lesson)).toContain('с учётом знака')
    expect(generateStatement(lesson)).not.toContain('едут в одну сторону')
    lesson.scene.actors[1].stages.push({id:'later',start:{kind:'time',minutes:'25'},rate:'-5'})
    expect(generateStatement(lesson)).toContain('25 мин')
  })

  it('keeps a zero-degree clock question separate from the cut-off time', () => {
    const lesson = example('clock-right-angle')
    if (lesson.question.kind !== 'firstCoincidence') throw new Error('Expected a clock')
    lesson.question.separation = '0'
    expect(generateStatementQuestion(lesson)).toContain('во второй раз совпадут')
    lesson.question.afterMinutes = '5'
    expect(generateStatementQuestion(lesson)).toContain('после 5 мин')
  })

  it('retains the former linked wording when checking a saved journey', () => {
    const lesson = example('river-current-from-return')
    expect(generateStatement(lesson)).toContain('Весь рейс')
    const old = withPreviousStatementWording(() => generateStatement(lesson))
    expect(old).toContain('От начала первого этапа катера')
    expect(old).not.toContain('Весь рейс')
  })
})
