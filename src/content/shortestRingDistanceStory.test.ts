import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { solve } from '../solver/solve'
import { runVariants } from '../variants/engine'
import { varyLesson } from '../variants/sources'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const source = catalog.find(lesson => lesson.id === 'exercise-petrol-stations')!

describe('shortest distances around a ring road', () => {
  it('states each observed distance in both languages without the inferred layout', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = structuredClone(source)
      const automatic = generateStatement(lesson)
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      const premises = readPrintPremises(lesson,automatic)!
      const rows = [['A–B','AB','50'],['A–C','AC','40'],['C–D','CD','25'],['D–A','DA','35']]
      for (const [label,paramId,value] of rows) {
        const rendered = locale === 'ru' ? `${label} — ${value} км` : `${label} = ${value} km`
        expect(automatic).toContain(rendered)
        expect(premises.valueOf({kind:'parameter',paramId,field:'value'})).toContain(value)
      }
      expect(automatic).not.toMatch(/100|65|(?:50\s*−\s*40)|\b10\b/u)
      expect(premises.has({kind:'scene',field:'extent'})).toBe(false)
      expect(premises.has({kind:'landmark',markId:'B',field:'coordinate'})).toBe(false)
      expect(premises.has({kind:'relation',relationId:lesson.relations![1].id})).toBe(false)
      expect(resolveStatement({lesson,statement})).toMatchObject({text:automatic,missing:0,unknown:0})
      const proof = solve(lesson)
      expect(proof).toMatchObject({status:'solved',answerKey:'10'})
      expect(proof.steps[1].body).toContain('|40 − 35|')
      expect(proof.steps[1].body).toContain(locale === 'ru' ? 'в разные стороны' : 'in opposite directions')
      expect(proof.steps[2].body).toContain('75 + 25 = 100')
      expect(proof.steps[3].body).toContain('50 − 40 = 10')

      const prior = withStatementEdition('sceneComparisons',() => generateStatement(lesson))
      const saved = withStatementEdition('sceneComparisons',() => ({version:1 as const,nodes:generatedStatementNodes(lesson)}))
      expect(prior).toContain('100')
      expect(resolveStatement({lesson,statement:saved}).text).toBe(prior)
      const authored = builtinDocument(lesson)
      expect(resolveStatement(authored).text).toBe(withStatementEdition('sceneComparisons',() => resolveStatement(authored)).text)
    })
  })

  it('keeps live arc fields for scaled givens and a new document identity', () => {
    const lesson = varyLesson(source,{'parameter:AB':'25','parameter:AC':'20','parameter:CD':'12.5','parameter:DA':'17.5'})
    lesson.id = 'independent-ring-geometry'
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'5'})
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    Object.defineProperty(lesson.parameters.find(p => !p.given)!,'value',{get(){throw Error('Read hidden shortest distance')}})
    expect(resolveStatement({lesson,statement}).text).toContain('D–A — 35/2 км')
    lesson.parameters.find(p => p.id === 'DA')!.value = '35'
    expect(resolveStatement({lesson,statement}).text).toBe(generateStatement(lesson))
    expect(generateStatement(lesson)).toContain('D–A — 35 км')
  })

  it('uses the magnitude of the same-side gap when AD is longer than AC', () => {
    const lesson = varyLesson(source,{'parameter:AC':'35','parameter:DA':'40'})
    const proof = solve(lesson)
    expect(proof).toMatchObject({status:'solved',answerKey:'15'})
    expect(proof.steps[1].body).toContain('|35 − 40|')
    expect(proof.steps[3].body).toContain('50 − 35 = 15')
  })

  it('keeps ordinary scene fields when an authored rule changes', () => {
    const lesson = structuredClone(source)
    lesson.scene.landmarks.find(mark => mark.id === 'D')!.at = '75'
    const statement = generateStatement(lesson)
    expect(statement).not.toContain('четыре заправки')
    expect(statement).toContain('75 км')
  })

  it.each([
    [{'parameter:AB':'0'},'должны быть положительными'],
    [{'parameter:DA':'-1'},'должны быть положительными'],
    [{'parameter:AC':'20','parameter:CD':'60','parameter:DA':'20'},'не может превышать сумму'],
    [{'parameter:AB':'55'},'превышает половину длины кольца'],
    [{'parameter:AB':'40','parameter:DA':'40'},'не более двух точек'],
  ] as const)('rejects impossible shortest-distance observations %j', (values, reason) => {
    const lesson = structuredClone(source)
    for (const [field,value] of Object.entries(values))
      lesson.parameters.find(parameter => 'parameter:' + parameter.id === field)!.value = value
    expect(solve(lesson)).toMatchObject({status:'inconsistent',steps:[{body:expect.stringContaining(reason)}]})
    expect(generateStatement(lesson)).not.toContain('Координата отметки')
  })

  it.each([
    [{'parameter:AB':'45'},'B находится напротив A'],
    [{'parameter:AB':'40'},'B находится напротив A'],
    [{'parameter:AC':'20','parameter:CD':'50','parameter:DA':'30'},'могут уложиться на одной части кольца'],
  ] as const)('uses an explicit unsupported result outside the antipodal proof domain %j', (values, reason) => {
    const lesson = varyLesson(source,values)
    expect(solve(lesson)).toMatchObject({status:'unsupported',steps:[{body:expect.stringContaining(reason)}]})
    expect(generateStatement(lesson)).not.toContain('Координата отметки')
  })

  it('checks physical shortest arcs before admitting cards generated from the scene', async () => {
    const request = {kind:'teacher' as const,values:{'parameter:AC':'20','parameter:CD':'60','parameter:DA':'20'}}
    expect(await runVariants({lesson:source},request)).toMatchObject({status:'rejected',added:[]})
    const scaled = {kind:'teacher' as const,values:{'parameter:AB':'25','parameter:AC':'20','parameter:CD':'12.5','parameter:DA':'17.5'}}
    expect(await runVariants({lesson:source},scaled)).toMatchObject({status:'ok',added:[{solution:{answerKey:'5'}}]})
  })
})
