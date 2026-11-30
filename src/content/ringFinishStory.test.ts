import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { openVariantDocument } from '../library/storage'
import { solve } from '../solver/solve'
import { isDetachedCatalogVariantCondition } from '../variants/catalogVariantStatement'
import { runVariants } from '../variants/engine'
import { documentForIndependentCopy } from './builtinLocale'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withReleasedStatementWording, withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

function scene(id: string) {
  const lesson = structuredClone(catalog.find(item => item.id === id)!)
  lesson.id = 'teacher-ring-finish'
  return lesson
}

it.each([
  ['ring-finish-gap','12','2','10','20','24'],
  ['exercise-race-finishes-1','60','3','15','10','108'],
  ['exercise-race-finishes-2','99','4','20','22','108'],
])('uses the start and finish clocks in both languages for %s', (id,laps,length,pass,gap,answer) => {
  const lesson = scene(id)
  for (const parameter of lesson.parameters.filter(p => !p.given))
    Object.defineProperty(parameter,'value',{get() { throw new Error('hidden artwork value') }})
  const ru = generateStatement(lesson)
  expect(ru).toContain(`Длина круга — ${length} км. Число кругов у каждого участника — ${laps}.`)
  expect(ru).toContain(`Через ${pass} мин после общего старта первый участник опережает второго ровно на круг.`)
  expect(ru).toContain(`Второй финиширует на ${gap} мин позже первого.`)
  expect(ru).not.toContain('По условию')
  expect(resolveStatement({lesson,statement:{version:1,nodes:generatedStatementNodes(lesson)}})).toMatchObject({text:ru,unknown:0,missing:0})
  const en = withAppLocale('en',() => generateStatement(lesson))
  expect(en).toContain(`Each completes ${laps} laps of ${length} km.`)
  expect(en).toContain(`${pass} min after the common start, the first participant gains exactly one lap`)
  expect(en).toContain(`The second finishes ${gap} min after the first.`)
  expect(en).not.toContain('We are given')
  expect(solve(lesson)).toMatchObject({status:'solved',answerKey:answer})
})

it('keeps both race clocks and the start subjects linked after numeric and name edits', () => {
  const lesson = scene('ring-finish-gap')
  const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
  lesson.scene.actors[0].name = 'Клуб A'
  lesson.parameters.find(p => p.id === 'overtake')!.value = '20'
  lesson.parameters.find(p => p.id === 'gap')!.value = '15'
  const text = resolveStatement({lesson,statement}).text
  expect(text).toContain('Клуб A и Зелёная команда стартуют одновременно')
  expect(text).toContain('Через 20 мин после общего старта')
  expect(text).toContain('Второй финиширует на 15 мин позже первого.')
  expect(text).toBe(generateStatement(lesson))
})

it('recognizes a lap gained exactly at the winner’s finish and declines a later pass', () => {
  const lesson = scene('ring-finish-gap')
  const pass = lesson.parameters.find(p => p.id === 'overtake')!
  pass.value = '220'
  expect(generateStatement(lesson)).toContain('Через 220 мин после общего старта')
  expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'6'})
  pass.value = '221'
  expect(generateStatement(lesson)).not.toContain('после общего старта')
  expect(solve(lesson)).toMatchObject({status:'inconsistent'})
})

it('keeps authored course text, captions and stricter bounds', () => {
  const source = builtinDocument(catalog.find(item => item.id === 'ring-finish-gap')!)
  const old = withStatementEdition('sceneComparisons',() => resolveStatement(source).text)
  expect(resolveStatement(source).text).toBe(old)

  const lesson = scene('ring-finish-gap')
  lesson.parameters.find(p => p.id === 'slow')!.domain!.max = '60'
  lesson.relations![0].label = 'Контрольный замер'
  const text = generateStatement(lesson)
  expect(text).toContain('Второй финиширует на 20 мин позже первого.')
  expect(text).toContain('≤ 60 км/ч')
  expect(text).toContain('Контрольный замер')
})

it.each([
  ['exercise-race-finishes-1','180','1/6','100 − 90 = 10'],
  ['exercise-race-finishes-2','396','11/30','220 − 198 = 22'],
])('displays a constant-speed race and its exact speed equation for %s', (id,distance,gap,check) => {
  const source = builtinDocument(catalog.find(item => item.id === id)!)
  for (const locale of ['ru', 'en'] as const) withAppLocale(locale, () => {
    const phrase = locale === 'ru' ? 'едут в одном направлении с постоянными скоростями' : 'travel in the same direction at constant speeds'
    expect(resolveStatement(source).text).toContain(phrase)
    expect(withReleasedStatementWording(() => resolveStatement(source).text)).not.toContain(phrase)
    const result = solve(source.lesson)
    expect(result).toMatchObject({status:'solved',answerKey:'108'})
    expect(result.steps[1].body).toContain(`${distance}/x − ${distance}/(x + 12) = ${gap}`)
    expect(result.steps[2].body).toContain('(x + 6)² = 12960 + 36 = 12996')
    expect(result.steps[3].body).toContain(check)
  })
})

it('reopens a previously projected race card and preserves its stored authored wording', async () => {
  const source = builtinDocument(catalog.find(item => item.id === 'exercise-race-finishes-1')!)
  const result = await runVariants(source,{kind:'teacher',values:{'parameter:d':'4'}})
  const [card] = result.added
  expect(card?.solution.answerKey,result.message).toBe('144')
  for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
    const old = withReleasedStatementWording(() => documentForIndependentCopy({...source,lesson:card.lesson}))
    const detached = openVariantDocument(old,old.lesson)
    const text = resolveStatement(detached).text
    expect(isDetachedCatalogVariantCondition(detached)).toBe(true)
    expect(text).not.toMatch(/с постоянными скоростями|at constant speeds/u)
    const edited = structuredClone(detached)
    edited.statement!.nodes.unshift({id:'teacher-intro',kind:'text',text:'Условие учителя. '})
    expect(resolveStatement(edited).text).toBe('Условие учителя. ' + text)
  })
})
