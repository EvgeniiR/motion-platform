import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { solve } from '../solver/solve'
import { runVariants } from '../variants/engine'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withFirstSceneStoryWording, withReleasedStatementWording, withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

function scene(id: string) {
  const lesson = structuredClone(catalog.find(item => item.id === id)!)
  lesson.id = 'teacher-ring'
  return lesson
}

it('describes a head start along the track with both riders moving in the same direction', () => {
  const lesson = scene('ege-ring-pursuit-01')
  const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
  expect(generateStatement(lesson)).toContain('на 60 м впереди по ходу движения')
  expect(generateStatement(lesson)).not.toMatch(/По условию|в долях круга|Координата/u)
  expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'3'})

  lesson.parameters.find(p => p.id === 'gap')!.value = '80'
  lesson.scene.actors[1].name = 'Маша'
  expect(resolveStatement({lesson,statement}).text).toContain('Маша находится на 80 м впереди')
  expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'4'})
})

it.each(['ru','en'] as const)('describes separate clocks for the late departure and both passes in %s', locale => withAppLocale(locale, () => {
  const lesson = scene('ege-ring-observed-overtakes-01')
  for (const parameter of lesson.parameters.filter(p => !p.given))
    Object.defineProperty(parameter,'value',{get() { throw new Error('hidden artwork value') }})
  const text = generateStatement(lesson)
  expect(text).toContain(locale === 'ru' ? 'через 4 мин после своего старта' : '4 min after setting off')
  expect(text).toContain(locale === 'ru' ? 'Следующий обгон происходит ещё через 6 мин.' : 'The next pass occurs another 6 min later.')
  expect(text).not.toMatch(/По условию|We are given|160 (м|m)/u)
  expect(resolveStatement({lesson,statement:{version:1,nodes:generatedStatementNodes(lesson)}}).text).toBe(text)
  expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'160'})
}))

it('keeps explicitly captioned or narrower premises and preserves unsupported timing', () => {
  const lesson = scene('ege-ring-pursuit-01')
  lesson.parameters.find(p => p.id === 'leadFraction')!.domain!.max = '1/4'
  lesson.relations![1].label = 'Ограничение соревнования'
  const received = generateStatement(lesson)
  expect(received).toContain('впереди по ходу движения')
  expect(received).toContain('< 1/4')
  expect(received).toContain('Ограничение соревнования')

  const overtakes = scene('ege-ring-observed-overtakes-01')
  overtakes.parameters.find(p => p.id === 'firstOvertakeMinutes')!.value = '7'
  expect(generateStatement(overtakes)).not.toContain('Следующий обгон происходит')
  expect(generateStatement(overtakes)).toContain('По условию')
})

it('identifies what a teacher-defined speed symbol measures', () => {
  const lesson = scene('ege-ring-observed-overtakes-01')
  lesson.parameters.find(p => p.id === 'secondSpeed')!.label = 'v'
  expect(generateStatement(lesson)).toContain('Скорость второго участника обозначена через v.')
  expect(generateStatement(lesson)).toContain('Найдите v (м/мин).')
})

it('checks a numerical card from an older linked circular condition', async () => {
  const lesson = scene('ege-ring-observed-overtakes-01')
  const statement = {version:1 as const,nodes:withFirstSceneStoryWording(() => generatedStatementNodes(lesson))}
  const doc = {lesson,statement}
  const original = resolveStatement(doc).text
  expect(original).toContain('По условию')
  const result = await runVariants(doc,{kind:'teacher',values:{'parameter:delayMinutes':'6'}})
  expect(result.added[0]?.solution.answerKey,result.message).toBe('400/3')
  expect(resolveStatement(doc).text).toBe(original)
})

it.each([
  ['exercise-two-passes-1','30','10','30','80'],
  ['exercise-two-passes-2','10','2','3','120'],
])('describes both passes from the compact equality in %s', (id,delay,first,next,answer) => {
  const lesson = scene(id)
  const parameter = lesson.parameters.find(p => p.id === 'x')!
  Object.defineProperty(parameter,'value',{get() { throw new Error('hidden artwork value') }})
  for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
    const text = generateStatement(lesson)
    expect(text).toContain(locale === 'ru' ? `Через ${delay} мин оттуда же` : `After ${delay} min`)
    expect(text).toContain(locale === 'ru' ? `через ${first} мин после своего старта` : `${first} min after setting off`)
    expect(text).toContain(locale === 'ru' ? `Следующий обгон происходит ещё через ${next} мин.` : `The next pass occurs another ${next} min later.`)
    expect(text).not.toMatch(/По условию|We are given/u)
    expect(resolveStatement({lesson,statement:{version:1,nodes:generatedStatementNodes(lesson)}})).toMatchObject({text,unknown:0,missing:0})
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:answer})
    const source = builtinDocument(catalog.find(item => item.id === id)!)
    const constantSpeeds = locale === 'ru' ? 'Оба ехали с постоянными скоростями.' : 'Both travel at constant speeds.'
    expect(resolveStatement(source)).toMatchObject({text:expect.stringContaining(constantSpeeds),unknown:0,missing:0})
    expect(withReleasedStatementWording(() => resolveStatement(source).text)).not.toContain(constantSpeeds)
    const linked = structuredClone(source)
    linked.lesson.parameters.find(p => p.id === 'late')!.value = '25'
    expect(resolveStatement(linked).text).toContain(locale === 'ru' ? 'Через 25 мин' : 'After 25 min')
    linked.statement!.nodes.push({id:'teacher-clause',kind:'text',text:' Teacher-authored clause.'})
    expect(resolveStatement(linked).text).toContain(' Teacher-authored clause.')
    expect(resolveStatement(linked).text).not.toContain(constantSpeeds)
  })
})

it('preserves the older equations and declines a compact first pass at or beyond the lap interval', async () => {
  const lesson = scene('exercise-two-passes-1')
  const statement = withStatementEdition('sceneComparisons',() => ({version:1 as const,nodes:generatedStatementNodes(lesson)}))
  const old = resolveStatement({lesson,statement}).text
  expect(old).toContain('По условию')
  const linked = await runVariants({lesson,statement},{kind:'teacher',values:{'parameter:d':'60'}})
  expect(linked.added[0]?.solution.answerKey,linked.message).toBe('160')
  expect(resolveStatement({lesson,statement}).text).toBe(old)
  const first = lesson.parameters.find(p => p.id === 'first')!
  for (const value of ['30','31']) {
    first.value = value
    expect(generateStatement(lesson)).toContain('По условию')
    expect(generateStatement(lesson)).not.toContain('ещё не завершил круг')
  }
})
