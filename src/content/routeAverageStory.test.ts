import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withPreSceneStoryWording } from './statementWording'

function averageCase(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

const routeAverages = catalog.filter(lesson =>
  /^ege-road-average-(?:time|distance)-/u.test(lesson.id) || lesson.id === 'fipi-mr2026-basic-20.2')

describe('average speed statements based on the whole route', () => {
  it.each(routeAverages.map(lesson => [lesson.id] as const))('describes the intervals and keeps references live in %s', id => {
    const lesson = averageCase(id)
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      const legacy = withPreSceneStoryWording(() => generateStatement(lesson))
      const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
      expect(text).not.toBe(legacy)
      expect(text).toContain(locale === 'ru' ? 'по прямой дороге' : 'along a straight road')
      expect(text).not.toMatch(/Координата отметки|Landmark .* is at/u)
      expect(resolveStatement({lesson, statement})).toMatchObject({text, missing:0, unknown:0})
    })
  })

  it('retains editable independent fractions, speeds and the question', () => {
    const lesson = averageCase('ege-road-average-distance-02')
    lesson.id = 'teacher-average-route'
    const text = generateStatement(lesson)
    const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
    const premises = readPrintPremises(lesson,text)!
    expect(text.match(/1\/3 всего пути/gu)).toHaveLength(3)
    expect(text).not.toContain('(1/3 + 1/3)')
    expect(premises.has({kind:'parameter',paramId:'fractions1',field:'value'})).toBe(true)
    expect(premises.has({kind:'stage',actorId:'traveller',stageId:'leg-2',field:'rate',absolute:true})).toBe(true)

    lesson.parameters.find(p => p.id === 'fractions0')!.value = '1/4'
    lesson.parameters.find(p => p.id === 'fractions1')!.value = '1/4'
    lesson.parameters.find(p => p.id === 'fractions2')!.value = '1/2'
    lesson.parameters.find(p => p.id === 'speeds1')!.value = '48'
    const edited = resolveStatement({lesson,statement})
    expect(edited.text).toContain('48 км/ч')
    expect(edited.text).toContain('1/2 всего пути')
    expect(edited.text).toBe(generateStatement(lesson))
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'576/13'})

    lesson.question = {kind:'custom',text:'Объясните, почему ответ зависит от долей пути.'}
    expect(resolveStatement({lesson,statement}).text).toContain('Объясните, почему ответ зависит от долей пути.')
  })

  it('uses the disclosed pause duration and keeps narrower bounds and captioned relations', () => {
    const withStop = averageCase('ege-road-average-time-02')
    expect(generateStatement(withStop)).toContain('30 мин при скорости 72 км/ч. Остановка длится 10 мин.')
    expect(generateStatement(withStop)).toContain('с учётом остановок')

    const scaled = averageCase('ege-road-average-distance-02')
    scaled.id = 'teacher-bounded-route'
    const scale = scaled.parameters.find(p => p.id === 'scale')!
    Object.defineProperty(scale,'value',{get() {throw new Error('The statement read an undisclosed illustration')}})
    scale.domain!.max = '300'
    scaled.relations![0].label = 'Уточнение учителя.'
    expect(generateStatement(scaled)).toContain('≤ 300 км')
    expect(generateStatement(scaled)).toContain('Уточнение учителя.')

    scaled.parameters.find(p => p.id === 'fractions2')!.value = '1/2'
    expect(generateStatement(scaled)).not.toContain('1/2 всего пути')
  })

  it('keeps the clock readings of a teacher-created route editable, including the final stop', () => {
    const lesson = averageCase('ege-road-average-time-02')
    const traveller = lesson.scene.actors[0]
    lesson.id = 'teacher-timed-route'
    lesson.parameters = []
    lesson.scene.landmarks = []
    lesson.scene.extent = '80'
    traveller.name = 'Нина'
    traveller.stages = [
      {id:'move',start:{kind:'time',minutes:'0'},rate:'48'},
      {id:'pause',start:{kind:'time',minutes:'15'},rate:'0'},
      {id:'resume',start:{kind:'time',minutes:'20'},rate:'60'},
      {id:'end',start:{kind:'time',minutes:'50'},rate:'0'},
    ]
    lesson.question = {kind:'averageSpeed',actorId:traveller.id,fromMinutes:'0',toStageId:'end'}
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'252/5'})
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    expect(generateStatement(lesson)).toContain('Через 50 мин после старта движение заканчивается.')
    traveller.stages[2].start = {kind:'time',minutes:'25'}
    expect(resolveStatement({lesson,statement}).text).toContain('Через 25 мин после старта скорость составляет 60 км/ч.')
    traveller.stages[2].start = {kind:'afterPrevious',minutes:'10'}
    expect(generateStatement(lesson)).toContain('Через 10 мин после начала предыдущего этапа скорость составляет 60 км/ч.')
    traveller.stages[2].rate = '-60'
    expect(generateStatement(lesson)).not.toContain('движение заканчивается')
  })
})
