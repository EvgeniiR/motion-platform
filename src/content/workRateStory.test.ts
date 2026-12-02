import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import type { Lesson } from '../domain/model'
import { solve } from '../solver/solve'
import { isDetachedCatalogVariantCondition } from '../variants/catalogVariantStatement'
import { runVariants } from '../variants/engine'
import { varyLesson } from '../variants/sources'
import { documentForIndependentCopy } from './builtinLocale'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes, generateStatementQuestion } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

it.each(['ru','en'] as const)('expresses a daily work schedule and the requested answer unit in %s', locale => withAppLocale(locale, () => {
  const lesson: Lesson = {
    id:'daily-order', title:'Print order', parameters:[],
    scene:{environment:'work',unit:'item',period:'day',extent:'50',duration:'14400',landmarks:[],
      actors:['Alex','Blair'].map((name,i) => ({name,id:name,glyph:'worker',color:'#176d66',initial:'0',
        stages:[{id:name+'-start',start:{kind:'time',minutes:i ? '4320' : '0'},rate:'4'}]}))},
    question:{kind:'stockTarget',target:'50'},
  }
  expect(generateStatement(lesson)).toContain(locale === 'ru' ? 'Через 3 дня' : 'After 3 days')
  expect(generateStatementQuestion(lesson)).toContain(locale === 'ru' ? 'сколько дней' : 'How many days')
  // A separately measured delay keeps the unit the author gave it.
  lesson.parameters.push({id:'delay',label:'Delay',given:true,unit:'h',value:'72'})
  lesson.scene.actors[1].stages[0].start = {kind:'time',minutes:{param:'delay'}}
  lesson.question = {kind:'stockTarget',target:'50',answerUnit:'h'}
  const linked = {version:1 as const,nodes:generatedStatementNodes(lesson)}
  const statement = resolveStatement({lesson,statement:linked}).text
  expect(statement).toBe(generateStatement(lesson))
  expect(statement).toContain(locale === 'ru' ? '72 ч' : '72 h')
  expect(statement).toContain(locale === 'ru' ? 'сколько часов' : 'How many hours')
}))

describe('joint work with stated solo durations', () => {
  const examples = catalog.filter(lesson => lesson.id.startsWith('ege-work-solo-to-together-'))
  it.each(examples.map(lesson => [lesson.id,lesson] as const))('states the measured solo durations in %s', (_id,lesson) => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      expect(text).toContain(locale === 'ru' ? 'может выполнить весь заказ самостоятельно' : 'can complete the entire job alone')
      const pair = lesson.scene.actors.length === 2
      expect(text).toContain(locale === 'ru'
        ? (pair ? 'Оба исполнителя начинают одновременно' : 'Все исполнители начинают одновременно')
        : (pair ? 'Both workers start at the same time' : 'All the workers start at the same time'))
      expect(withStatementEdition('sceneComparisons',() => generateStatement(lesson))).not.toBe(text)
      expect(resolveStatement({lesson,statement})).toMatchObject({text,missing:0})
      const doc = builtinDocument(lesson)
      expect(resolveStatement(doc).text).toBe(withStatementEdition('sceneComparisons',() => resolveStatement(doc)).text)
    })
  })

  it('keeps authors’ labels, units, measures, and stronger bounds', () => {
    const lesson = structuredClone(examples[0])
    lesson.id = 'teacher-joint-order'
    lesson.scene.actors[0].name = 'Анна'
    const duration = lesson.parameters.find(parameter => parameter.id === 'soloHours0')!
    duration.unit = 'min'
    duration.value = '240'
    duration.label = 'Время Анны'
    duration.domain = {max:'500'}
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'180'})
    expect(generateStatement(lesson)).toContain('Анна справится за 240 мин.')
    expect(generateStatement(lesson)).toContain('500 мин')
    duration.value = '180'
    lesson.scene.actors[0].name = 'Глеб'
    const text = resolveStatement({lesson,statement}).text
    expect(text).toContain('Глеб справится за 180 мин.')
    expect(text).toBe(generateStatement(lesson))
  })

  it('keeps the general statement when a contributor starts later or their solo run used another order', () => {
    const lesson = structuredClone(examples[0])
    const stage = lesson.scene.actors[0].stages[0]
    stage.start = {kind:'time',minutes:'10'}
    expect(generateStatement(lesson)).not.toContain('исполнителя начинают одновременно')
    stage.start.minutes = '0'
    const rate = stage.rate
    if (typeof rate === 'string' || !('op' in rate)) throw Error('Expected a measured rate')
    const [order] = lesson.parameters
    lesson.parameters.push({...order,id:'other-order'})
    rate.left = {param:'other-order'}
    expect(generateStatement(lesson)).not.toContain('может выполнить весь заказ самостоятельно')
  })

  it.each(['current','sceneComparisons'] as const)('checks a linked card in the %s wording', async edition => {
    const lesson = structuredClone(examples[0])
    lesson.id = 'teacher-solo-times'
    const nodes = withStatementEdition(edition,() => generatedStatementNodes(lesson))
    const doc = {lesson,statement:{version:1 as const,nodes}}
    const result = await runVariants(doc,{kind:'teacher',values:{'parameter:soloHours0':'6'}})
    expect(result.added[0]?.solution.answerKey,result.message).toBe('240')
    expect(result.added[0].statement.includes('справится за 6 ч.')).toBe(edition === 'current')
  })
})

describe('orders compared by their stated gaps', () => {
  const examples = catalog.filter(lesson => lesson.id.startsWith('ege-work-rate-compare-'))
  it.each(['ru','en'] as const)('names the printers in current prose and keeps saved actor links in %s', locale => withAppLocale(locale, () => {
    const lesson = structuredClone(examples[0])
    const current = generateStatement(lesson)
    const expected = locale === 'ru' ? ['Первый принтер','второй принтер'] : ['Printer 1','Printer 2']
    const earlier = withStatementEdition('sceneComparisons',() => generateStatement(lesson))
    for (const name of expected) expect(current).toContain(name)
    expect(earlier).not.toContain(expected[0])
    expect(lesson.scene.actors[0].name).toBe('Первый исполнитель')

    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    expect(resolveStatement({lesson,statement}).text).toBe(current)
    lesson.scene.actors[0].name = 'MY custom printer'
    expect(resolveStatement({lesson,statement}).text).toContain('MY custom printer')
  }))

  it.each(['ru','en'] as const)('recognizes detached variants with both projected name sets in %s', locale => withAppLocale(locale, () => {
    const source = builtinDocument(examples[0])
    for (const edition of ['sceneComparisons','current'] as const) {
      const varied = varyLesson(source.lesson,{'parameter:firstVolume':'46'})
      const doc = withStatementEdition(edition,() => documentForIndependentCopy({...source,lesson:varied}))
      doc.lesson = {...doc.lesson,id:'variant-1-2-3-4'}
      expect(isDetachedCatalogVariantCondition(doc)).toBe(true)
      doc.lesson.scene.actors[0].name = 'Edited name'
      expect(isDetachedCatalogVariantCondition(doc)).toBe(false)
    }
  }))

  it.each(examples.map(lesson => [lesson.id,lesson] as const))('keeps the four named givens visible in %s', (_id,lesson) => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      for (const id of ['firstVolume','secondVolume','rateDifference','timeDifferenceHours'])
        expect(statement.nodes).toContainEqual(expect.objectContaining({reference:{kind:'parameter',paramId:id,field:'value'}}))
      expect(text).toContain(locale === 'ru' ? 'На второй заказ уходит' : 'The second order takes')
      expect(text).not.toContain(locale === 'ru' ? 'По условию' : 'We are given')
      expect(text).not.toContain('шт..')
      expect(resolveStatement({lesson,statement})).toMatchObject({text,missing:0,unknown:0})
      const doc = builtinDocument(lesson)
      expect(resolveStatement(doc).text).toBe(withStatementEdition('sceneComparisons',() => resolveStatement(doc)).text)
    })
  })

  it('keeps a named gap editable and a separate authored relation visible without reading the private rate', () => {
    const lesson = structuredClone(examples[0])
    lesson.id = 'teacher-order-comparison'
    const target = lesson.parameters.find(parameter => parameter.id === 'secondRate')!
    Object.defineProperty(target,'value',{get(){throw Error('Private production rate was read')}})
    lesson.relations!.push({id:'extra',label:'Проверка партии',left:{param:'firstVolume'},right:'45',unit:'item'})
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    expect(generateStatement(lesson)).toContain('Проверка партии')
    expect(generateStatement(lesson)).toContain('производительность на 3 шт./ч выше')
    lesson.parameters.find(parameter => parameter.id === 'rateDifference')!.value = '4'
    expect(resolveStatement({lesson,statement}).text).toContain('производительность на 4 шт./ч выше')
    expect(resolveStatement({lesson,statement}).text).toBe(generateStatement(lesson))
  })

  it('uses the existing equation when the modeled stop does not match the completion time', () => {
    const lesson = structuredClone(examples[0])
    lesson.scene.actors[0].stages[1].start = {kind:'time',minutes:'60'}
    const text = generateStatement(lesson)
    expect(text).toContain('По условию')
    expect(text).not.toContain('На второй заказ уходит')
  })

  it('retains the caption of the time comparison without rewriting the same premise twice', () => {
    const lesson = structuredClone(examples[0])
    const [time] = lesson.relations!
    time.label = 'Замер от начала каждого заказа'
    const text = generateStatement(lesson)
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    expect(text.match(/Замер от начала каждого заказа/gu)).toHaveLength(1)
    expect(text).toContain('Замер от начала каждого заказа. По условию')
    expect(text).not.toContain('На второй заказ уходит')
    expect(resolveStatement({lesson,statement}).text).toBe(text)
  })
})
