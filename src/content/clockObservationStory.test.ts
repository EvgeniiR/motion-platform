import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { generateStatement, generateStatementQuestion, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

function example(id: string) {
  return structuredClone(catalog.find(item => item.id === id)!)
}

describe('stated clock coincidences', () => {
  it.each([
    ['exercise-clock-coincidences-1','8:00',4,'240'],
    ['exercise-clock-coincidences-2','3:00',9,'540'],
  ] as const)('states the dial and requested event from the givens in %s', (id, start, ordinal, minutes) => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example(id)
      const generated = generateStatement(lesson)
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      expect(generated).toContain(start)
      expect(generated).toContain(locale === 'ru' ? `совпадение № ${ordinal}` : `coincidence number ${ordinal}`)
      expect(generated).not.toContain(locale === 'ru' ? 'По условию' : 'We are given')
      expect(statement.nodes).toContainEqual(expect.objectContaining({reference:{kind:'parameter',paramId:'n',field:'value'}}))
      expect(readPrintPremises(lesson,generated)?.valueOf({kind:'clockStart'})).toBe(start)
      expect(resolveStatement({lesson,statement})).toMatchObject({text:generated,missing:0,unknown:0})
      const solution = solve(lesson)
      expect(solution).toMatchObject({status:'solved',answerKey:minutes})
      const divisions = start.split(':')[0]
      expect(solution.steps[0].body).toContain(`(${divisions} ÷ 12) × 1`)
      expect(solution.steps[1].model?.rows.at(-1)?.values[0]).toBe(String(ordinal))

      const authored = builtinDocument(lesson)
      expect(resolveStatement(authored).text).toBe(withStatementEdition('sceneComparisons',() => resolveStatement(authored)).text)
      const saved = withStatementEdition('sceneComparisons', () => ({version:1 as const,nodes:generatedStatementNodes(lesson)}))
      const prior = withStatementEdition('sceneComparisons', () => generateStatement(lesson))
      expect(prior).not.toBe(generated)
      expect(resolveStatement({lesson,statement:saved}).text).toBe(prior)
    })
  })

  it('keeps the reading and ordinal live in a saved copy without consulting the illustration', () => {
    const lesson = example('exercise-clock-coincidences-1')
    lesson.id = 'teacher-clock'
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const target = lesson.parameters.find(p => !p.given)!
    Object.defineProperty(target,'value',{get(){throw Error('Read hidden clock delay')}})
    lesson.parameters.find(p => p.id === 'start')!.value = '4'
    lesson.parameters.find(p => p.id === 'n')!.value = '8'
    const generated = generateStatement(lesson)
    expect(generated).toContain('4:00')
    expect(generated).toContain('совпадение № 8')
    expect(generated).not.toContain('480')
    expect(resolveStatement({lesson,statement})).toMatchObject({text:generated,missing:0,unknown:0})
  })

  it.each([['start','0'],['n','3/2'],['minuteRate','2']] as const)(
    'retains the declared relation when %s does not describe a standard after-start coincidence', (id, value) => {
      const lesson = example('exercise-clock-coincidences-1')
      lesson.parameters.find(p => p.id === id)!.value = value
      const condition = generateStatement(lesson)
      expect(condition).toContain('По условию')
      expect(condition).not.toContain('совпадение №')
      if (id !== 'minuteRate') expect(solve(lesson).steps.some(step => step.model)).toBe(false)
    },
  )

  it('leaves a differently scaled equation visible despite standard rates in the scene', () => {
    const lesson = example('exercise-clock-coincidences-1')
    const [hour,minute] = lesson.scene.actors
    hour.initial = '2/3'
    hour.stages[0].rate = '1/12'
    minute.stages[0].rate = '1'
    lesson.scene.extent = '1'
    lesson.relations![0].right = {op:'div',
      left:{op:'add',left:hour.initial,right:{op:'mul',left:{op:'sub',left:{param:'n'},right:'1'},right:lesson.scene.extent}},
      right:{op:'sub',left:minute.stages[0].rate,right:hour.stages[0].rate}}
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'4'})
    expect(generateStatement(lesson)).toContain('По условию')
  })

  it('excludes the initial coincidence when reading an ordinary 12:00 dial', () => {
    const lesson = example('clock-hands')
    lesson.scene.actors.find(actor => actor.glyph === 'hourHand')!.initial = '0'
    expect(generateStatementQuestion(lesson)).toContain('Начальное совпадение в 12:00 не учитывайте.')
    expect(withAppLocale('en', () => generateStatementQuestion(lesson))).toContain('Exclude the initial coincidence at 12:00.')
  })
})

describe('ordered meetings on a circuit', () => {
  it('keeps a narrative for the fourth meeting and for later live edits', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example('ege-ring-opposite-04')
      const text = generateStatement(lesson)
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      expect(text).toContain(locale === 'ru' ? 'в противоположные стороны' : 'in opposite directions')
      expect(text).toContain(locale === 'ru' ? 'в 4-й раз' : 'for the 4th time')
      expect(withStatementEdition('sceneComparisons',() => generateStatement(lesson))).not.toBe(text)
      if (lesson.question.kind !== 'firstCoincidence') throw Error('Expected a meeting question')
      lesson.question.ordinal = 21
      expect(resolveStatement({lesson,statement}).text).toContain(locale === 'ru' ? 'в 21-й раз' : 'for the 21st time')
    })
  })

  it('states the strict boundary when a meeting falls exactly on it', () => {
    const lesson = example('ring-repeated-meetings')
    expect(generateStatement(lesson)).toContain('строго позже чем через 3 мин')
    expect(withAppLocale('en', () => generateStatement(lesson))).toContain('strictly more than 3 min')
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'12'})
    expect(withStatementEdition('sceneComparisons',() => generateStatement(lesson))).toContain('за первые 3 мин')
  })

  it.each(['ege-ring-opposite-02','ege-ring-opposite-05'])(
    'keeps the participant’s role when the scene uses the runner symbol in %s', id => {
      const lesson = example(id)
      expect(generateStatement(lesson)).not.toContain('бежит')
      expect(withAppLocale('en',() => generateStatement(lesson))).not.toContain(' runs ')
    },
  )
})
