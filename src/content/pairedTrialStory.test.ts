import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { measuredTrials } from '../printing/tankTeachingFacts'
import { solve } from '../solver/solve'
import { runVariants } from '../variants/engine'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { decodeLinkedStatement, resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { flowCases } from './taskbook/flowCases'
import { builtinDocument } from './taskbookMetadata'

function pumps() {
  const lesson = flowCases.find(item => item.id === 'practice-flow-paired-pump-tests')!.build()
  lesson.id = 'teacher-pair-trials'
  lesson.scene.actors[0].name = 'Труба A'
  return lesson
}

it('describes separate measurements and the joint run without using individual sample rates', () => {
  const lesson = pumps()
  const original = generateStatement(lesson)
  expect(original).toContain('В каждом попарном опыте набирают столько же воды')
  expect(original).toContain('Труба A и Вторая труба справляются за 12 мин')
  expect(original).toContain('Труба A и Третья труба справляются за 15 мин')
  expect(original).toContain('Вторая труба и Третья труба справляются за 20 мин')
  expect(original).toContain('Теперь все три трубы открывают одновременно')
  expect(original).not.toMatch(/По условию|переливается|> 0|36 л\/мин/u)
  for (const source of lesson.parameters.filter(parameter => !parameter.given)) source.value = '987'
  expect(generateStatement(lesson)).toBe(original)
  expect(solve(lesson)).toMatchObject({status: 'solved', answerKey: '10'})
})

it('keeps the measurements, names and starting stock linked after a saved copy is edited', () => {
  const lesson = pumps()
  const statement = decodeLinkedStatement({version: 1, nodes: generatedStatementNodes(lesson)})
  expect(resolveStatement({lesson, statement})).toMatchObject({text: generateStatement(lesson), unknown: 0, missing: 0})
  lesson.parameters.find(parameter => parameter.id === 'timeAB')!.value = '18'
  lesson.scene.actors[0].name = 'Северная линия'
  lesson.scene.initialStock = '24'
  const updated = resolveStatement({lesson, statement})
  expect(updated.text).toContain('Северная линия и Вторая труба справляются за 18 мин')
  expect(updated.text).toContain('в баке 24 л воды')
  expect(updated).toMatchObject({unknown: 0, missing: 0})
})

it('uses a named pair rate in prose and retains a literal equation as an editable source', () => {
  const lesson = pumps()
  lesson.parameters.push({id: 'pair-rate', label: 'Расход второй пары', unit: 'L/min', given: true, value: '24'})
  lesson.relations![1].right = {param: 'pair-rate'}
  lesson.relations![2].right = '18'
  const statement = generateStatement(lesson)
  expect(statement).toContain('Труба A и Вторая труба вместе набирают 360 л воды за 12 мин')
  expect(statement).toContain('Труба A и Третья труба вместе подают воду с расходом 24 л/мин')
  expect(statement).toMatch(/По условию .* = 18 \(в л\/мин\)/u)
  expect(generatedStatementNodes(lesson)).toContainEqual(expect.objectContaining({reference: {kind: 'relation', relationId: lesson.relations![2].id}}))
})

it('preserves stronger bounds and additional equalities, and falls back after staggered starts', () => {
  const lesson = pumps()
  lesson.parameters.find(parameter => parameter.id === 'rate-1')!.domain = {min: '1', max: '20', integer: true}
  lesson.relations!.push({id: 'extra', label: 'Дополнительный замер', left: {param: 'rate-1'}, right: '18', unit: 'L/min'})
  const text = generateStatement(lesson)
  expect(text).toContain('Теперь все три трубы открывают одновременно')
  expect(text).toContain('≥ 1 л/мин')
  expect(text).toContain('≤ 20 л/мин')
  expect(text).toContain('целое число')
  expect(text).toContain('Дополнительный замер')
  lesson.scene.actors[0].stages[0].start = {kind: 'time', minutes: '1'}
  expect(generateStatement(lesson)).not.toContain('Теперь все три трубы открывают одновременно')
  expect(generateStatement(lesson)).toContain('через 1 мин')
})

it('also describes work measurements in the selected language and answer period', () => {
  const lesson = structuredClone(catalog.find(entry => entry.id === 'ege-work-pairs-01')!)
  const statement = withAppLocale('en', () => generateStatement(lesson))
  expect(statement).toContain('The amount of work completed in each pair trial is 1 job.')
  expect(statement.match(/take [\d/]+ h\./gu)).toHaveLength(3)
  expect(statement).toContain('Now all three start working together')
  expect(statement).toContain('How many hours')
  expect(statement).not.toContain('We are given')
})

it('uses the updated pair observations on a checked card and its schematic', async () => {
  const lesson = pumps()
  const statement = decodeLinkedStatement({version: 1, nodes: generatedStatementNodes(lesson)})
  const result = await runVariants({lesson, statement}, {kind: 'teacher', values: {'parameter:timeAB': '10'}})
  expect(result.status).toBe('ok')
  const [card] = result.added
  expect(card.statement).toContain('Труба A и Вторая труба справляются за 10 мин')
  expect(card.solution).toMatchObject({status: 'solved', answerKey: '120/13'})
  const premises = readPrintPremises(card.lesson, card.statement, statement)!
  const trials = measuredTrials({lesson: card.lesson, language: 'ru', premises})
  expect(trials?.volume).toBe('360 л')
  expect(trials?.rows).toMatchObject([
    {active: [0, 1], time: '10 мин'}, {active: [0, 2], time: '15 мин'}, {active: [1, 2], time: '20 мин'},
    {active: [0, 1, 2], time: '?'},
  ])
})

const pairedExercises = catalog.filter(lesson => /^exercise-(?:worker|pump)-pair-times-/u.test(lesson.id))

it.each(['ru','en'] as const)('uses the three given durations rather than reconstructed rates in %s', locale => withAppLocale(locale, () => {
  expect(pairedExercises).toHaveLength(4)
  for (const lesson of pairedExercises) {
    const condition = generateStatement(lesson)
    const nodes = generatedStatementNodes(lesson)
    for (const id of ['A', 'B', 'C', 'job']) expect(nodes, lesson.id).toContainEqual(expect.objectContaining({
      kind: 'reference', reference: {kind: 'parameter', paramId: id, field: 'value'},
    }))
    expect(nodes, lesson.id).not.toContainEqual(expect.objectContaining({reference:expect.objectContaining({kind:'stage', field:'rate'})}))
    expect(condition, lesson.id).not.toMatch(/По условию|We are given|[=÷]/u)
    const previous = withStatementEdition('sceneComparisons', () => generateStatement(lesson))
    expect(previous, lesson.id).toMatch(/По условию|We are given/u)
    const doc = builtinDocument(lesson)
    expect(resolveStatement(doc).text, lesson.id).toBe(withStatementEdition('sceneComparisons', () => resolveStatement(doc).text))
  }
}))

it('keeps the source times editable in a detached pump exercise and rejects repeated complements', async () => {
  const lesson = structuredClone(pairedExercises.find(entry => entry.id === 'exercise-pump-pair-times-1')!)
  lesson.id = 'teacher-paired-pump-times'
  const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
  expect(resolveStatement({lesson, statement}).text).toBe(generateStatement(lesson))
  expect(generateStatement(lesson)).toContain('Насос 1 и Насос 2 справляются за 9 мин.')
  const checked = await runVariants({lesson, statement}, {kind: 'teacher', values: {'parameter:A': '10'}})
  expect(checked.status).toBe('ok')
  expect(checked.added[0].statement).toContain('Насос 1 и Насос 2 справляются за 10 мин.')
  expect(checked.added[0].solution).toMatchObject({status: 'solved', answerKey: '1260/143'})
  lesson.parameters.find(parameter => parameter.id === 'A')!.value = '10'
  expect(resolveStatement({lesson, statement}).text).toContain('Насос 1 и Насос 2 справляются за 10 мин.')
  expect(solve(lesson)).toMatchObject({status: 'solved', answerKey: '1260/143'})
  lesson.scene.actors[0].stages[0].rate = lesson.scene.actors[1].stages[0].rate
  expect(generateStatement(lesson)).not.toContain('В каждом опыте одна пара полностью наполняет')
})
