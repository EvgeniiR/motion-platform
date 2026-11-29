import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { displayDocument } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { withAppLocale, type AppLocale } from '../i18n/locale'
import { runVariants } from '../variants/engine'
import { readPrintPremises } from './printPremises'
import { TankTeachingDiagram } from './TankTeachingDiagram'

function render(id: string, language: AppLocale, edit?: (doc: ReturnType<typeof builtinDocument>) => void) {
  return withAppLocale(language, () => {
    const original = builtinDocument(structuredClone(catalog.find(candidate => candidate.id === id)!))
    edit?.(original)
    const doc = displayDocument(original)
    const condition = resolveStatement(doc).text
    const premises = readPrintPremises(doc.lesson, condition, doc.statement)
    return premises ? renderToStaticMarkup(<TankTeachingDiagram lesson={doc.lesson} language={language} premises={premises}/>) : ''
  })
}

const tanks = catalog.filter(lesson => lesson.scene.environment === 'tank')

describe.each(['ru','en'] as const)('verified tank teaching diagrams in %s', language => {
  it.each(tanks.map(lesson => lesson.id))('prints a useful diagram for %s without using private rate samples', id => {
    const diagram = render(id, language)
    expect(diagram).toContain('data-tank-diagram=')
    const alternate = render(id, language, doc => {
      for (const parameter of doc.lesson.parameters.filter(parameter => !parameter.given)) parameter.value = '789123'
    })
    expect(alternate).toBe(diagram)
    expect(diagram).not.toContain('789123')
  })
})

it('shows the disclosed switch as the boundary between two active flow configurations', () => {
  const diagram = render('tank-valves','ru')
  const [before,after] = diagram.split('data-tank-phase="1"')
  expect(before).toContain('data-flow="-1"')
  expect(before).toContain('Вместимость 60 л')
  expect(after).toContain('С 4 мин от начала')
  expect(after).toContain('data-flow="1"')
  expect(after).not.toContain('data-flow="-1"')
  expect(diagram).not.toContain('7,5 мин')
})

it('connects each measured time to the corresponding pair and conceals the joint answer', () => {
  const diagram = render('practice-flow-paired-pump-tests','en')
  expect(diagram).toMatch(/data-tank-trial="1\+2".*?12 min/)
  expect(diagram).toMatch(/data-tank-trial="1\+3".*?15 min/)
  expect(diagram).toMatch(/data-tank-trial="2\+3".*?20 min/)
  expect(diagram).toMatch(/data-tank-trial="1\+2\+3".*?Not stated/)
  expect(diagram).not.toContain('10 min')
})

it('keeps separate fills and their stated rate and time comparisons distinct', () => {
  const diagram = render('practice-flow-greenhouse-lines','en')
  expect(diagram).toMatch(/data-tank-run="1".*?180 L/)
  expect(diagram).toMatch(/data-tank-run="2".*?120 L/)
  expect(diagram).toMatch(/data-tank-gap="rate".*?Pipe 2.*?3 L\/min.*?Pipe 1/)
  expect(diagram).toMatch(/data-tank-gap="time".*?Pipe 1.*?7 min.*?Pipe 2/)
})

it('preserves stated common capacities without converting a trial volume into capacity', () => {
  const equal = render('practice-flow-matching-cisterns','ru')
  expect(equal).toContain('Вместимость каждой 144 л')
  expect(equal).not.toContain('Объём опыта')
  expect(render('fipi-mr2026-profile-10.4','en')).toContain('Capacity of the same tank 104 L')
  expect(render('exercise-pipe-equal-slow-1','en')).not.toContain('Capacity')
  expect(render('exercise-tank-filters','en')).toContain('Complete cleaning 1')
})

it('prints the sample target and joint target as different uses of the measured pumps', () => {
  const diagram = render('practice-flow-calibrated-pumps','en')
  expect(diagram).toContain('Volume per sample 12 L')
  expect(diagram).toContain('Joint trial 90 L')
  expect(diagram).not.toContain('Capacity')
})

it('omits diagrams for unchecked authored prose even when the stored model has measurements', () => {
  expect(render('tank-valves','en',doc => {
    delete doc.statement
    doc.statementOverride = 'A tank is being filled.'
  })).toBe('')
})

it('reads the teacher-edited valve time in a detached, checked worksheet variant', async () => {
  const original = builtinDocument(structuredClone(catalog.find(lesson => lesson.id === 'tank-valves')!))
  const result = await runVariants(original,{kind:'teacher',values:{'parameter:close-drain':'3'}})
  const variant = result.added[0]
  expect(variant, result.message).toBeDefined()
  const lesson = {...variant.lesson,id:'variant-saved-copy'}
  const premises = readPrintPremises(lesson,variant.statement,variant.verifiedStatement,variant.verifiedCatalogId)
  expect(premises?.catalogId).toBe('tank-valves')
  const diagram = renderToStaticMarkup(<TankTeachingDiagram lesson={lesson} language="ru" premises={premises!}/>)
  expect(diagram).toContain('С 3 мин от начала')
  expect(diagram).toContain('Слив закрыт')
  expect(diagram).not.toContain('С 4 мин от начала')
})

it('does not identify an edited stock target with the original trial volume', () => {
  const diagram = render('practice-flow-calibrated-pumps','en',doc => {
    doc.lesson.question = {kind:'stockTarget',target:'47'}
    delete doc.statement
  })
  expect(diagram).not.toContain('Joint trial 90 L')
})

it('does not interpret decorative filter artwork as a filtration premise', () => {
  const diagram = render('practice-flow-aquarium-tests','en',doc => {
    doc.lesson.scene.actors.forEach(actor => {actor.artwork = 'filter'})
  })
  expect(diagram).toContain('Pair trials')
  expect(diagram).not.toContain('Filtration trials')
})
