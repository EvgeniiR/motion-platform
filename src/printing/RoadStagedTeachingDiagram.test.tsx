import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { displayDocument } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { withAppLocale, type AppLocale } from '../i18n/locale'
import { openVariantDocument } from '../library/storage'
import { runVariants } from '../variants/engine'
import { varyLesson } from '../variants/sources'
import { readPrintPremises } from './printPremises'
import { RoadStagedTeachingDiagram } from './RoadStagedTeachingDiagram'

const cases = [
  ['road-meeting-stop','road-waiting-cyclist','ждёт','waits'],
  ['road-second-checkpoint','road-checkpoint-return','Место привала','Rest stop'],
  ['practice-encounter-ridge','road-out-and-back','Перевал','Mountain pass'],
  ['practice-encounter-lighthouse','road-out-and-back','Маяк','Lighthouse'],
  ['practice-encounter-lookout-stop','road-out-and-back','Смотровая площадка','Lookout'],
  ['practice-encounter-returning-courier','road-turn-at-catch','одновременно','as the van reaches'],
  ['practice-encounter-three-riders','road-overtake-events','Обгон 1-го','Passes cyclist 1'],
  ['practice-route-road-transfer','road-station-transfer','Восточный посёлок','Eastern village'],
  ['exercise-motorcycle-turn','road-turn-at-catch','одновременно','as the car reaches'],
  ['exercise-three-cyclists','road-overtake-events','Обгон 1-го','Passes cyclist 1'],
  ['exercise-walk-to-woods-1','road-out-and-back','Опушка','Edge of the woods'],
  ['exercise-walk-to-woods-2','road-out-and-back','Опушка','Edge of the woods'],
  ['exercise-walk-to-woods-3','road-out-and-back','Опушка','Edge of the woods'],
] as const

function document(id:string) {
  return builtinDocument(structuredClone(catalog.find(lesson => lesson.id === id)!))
}

describe('staged road teaching diagrams', () => {
  it('uses separated direction arrows and keeps the full outward route to the turnaround', () => {
    const doc = displayDocument(document('practice-encounter-ridge'))
    const premises = readPrintPremises(doc.lesson,resolveStatement(doc).text,doc.statement)!
    const html = renderToStaticMarkup(<RoadStagedTeachingDiagram lesson={doc.lesson} premises={premises} language="ru"/>)
    expect(html).toContain('M61.5 26H130.5')
    expect(html).toContain('M61.5 49H298.5')
    expect(html).toContain('M298.5 72H229.5')
    expect(html).toContain('Место встречи нужно найти.')
  })

  it.each(['exercise-walk-to-woods-1','exercise-walk-to-woods-2','exercise-walk-to-woods-3'])(
    'joins both unknown legs at one meeting mark in %s', id => {
      const doc = displayDocument(document(id))
      const premises = readPrintPremises(doc.lesson,resolveStatement(doc).text,doc.statement)!
      const html = renderToStaticMarkup(<RoadStagedTeachingDiagram lesson={doc.lesson} premises={premises} language="ru"/>)
      expect(html).toContain('data-road-middle="near-end"')
      expect(html).toContain('Место встречи')
      expect(html).toContain('M216 9V72')
      expect(html).toContain('H214.5')
      expect(html).toContain('H217.5')
      expect(html).toContain('M61.5 49H298.5')
      expect(html.match(/data-route-break=""/gu)).toHaveLength(2)
      expect(html.match(/h\.2m2\.8 0h\.2m2\.8 0h\.2/gu)).toHaveLength(2)
    })

  it('raises the checkpoint label and aligns its guide when the rest stop is close', () => {
    const original = document('road-second-checkpoint')
    const render = (doc: typeof original) => {
      const displayed = displayDocument(doc)
      const {lesson,statement} = displayed
      const premises = readPrintPremises(lesson,resolveStatement(displayed).text,statement)!
      return renderToStaticMarkup(<RoadStagedTeachingDiagram {...{lesson,premises}} language="ru"/>)
    }
    const nearby = render(original)
    expect(nearby).toContain('translateX(30%);grid-row:1"><strong>Контрольный пункт')
    expect(nearby).toContain('road-stage__label-guide" style="grid-column:2;transform:translateX(30%)"')
    expect(nearby).toContain('grid-row:2"><strong>Место привала')
    const farther = varyLesson(original.lesson,{
      'parameter:outbound':'6','landmark:checkpoint:at':'2000',
    })
    expect(render({...original,lesson:farther})).not.toContain('road-stage__label-guide')
  })

  it.each([
    ['road-meeting-stop','near-start'],
    ['road-second-checkpoint','near-end'],
    ['practice-encounter-returning-courier','near-end'],
    ['exercise-motorcycle-turn','near-end'],
  ])('keeps the marked stop or turn on the warranted side of halfway in %s', (id,placement) => {
    const doc = displayDocument(document(id))
    const premises = readPrintPremises(doc.lesson,resolveStatement(doc).text,doc.statement)!
    const html = renderToStaticMarkup(<RoadStagedTeachingDiagram lesson={doc.lesson} premises={premises} language="ru"/>)
    expect(html).toContain('data-road-middle="' + placement + '"')
  })

  it.each(cases)('shows stated motion phases for %s', (id,diagram,ru,en) => {
    for (const language of ['ru','en'] as const) withAppLocale(language, () => {
      const doc = displayDocument(document(id))
      const condition = resolveStatement(doc).text
      const premise = readPrintPremises(doc.lesson,condition,doc.statement)
      expect(premise?.catalogId).toBe(id)
      const html = renderToStaticMarkup(<RoadStagedTeachingDiagram lesson={doc.lesson} premises={premise!} language={language}/>)
      expect(html).toContain(`data-schematic="${diagram}"`)
      expect(html).toContain(language === 'ru' ? ru : en)
      for (const parameter of doc.lesson.parameters) if (!parameter.given) parameter.value = '987654321'
      const changed = readPrintPremises(doc.lesson,condition,doc.statement)!
      expect(renderToStaticMarkup(<RoadStagedTeachingDiagram lesson={doc.lesson} premises={changed} language={language}/>)).toBe(html)
    })
  })

  it('uses the checked quantities in a detached variant and declines unverifiable phase prose', async () => {
    const language:AppLocale = 'ru'
    const doc = document('exercise-walk-to-woods-1')
    const generated = await runVariants(doc,{kind:'search',count:1})
    expect(generated.added).toHaveLength(1)
    const row = generated.added[0]
    const detached = openVariantDocument({...doc,statement:row.verifiedStatement},row.lesson)
    const variants = await runVariants(detached,{kind:'search',count:1})
    expect(variants.added).toHaveLength(1)
    const checked = variants.added[0]
    const printed = displayDocument({...detached,lesson:checked.lesson})
    const premise = readPrintPremises(printed.lesson,checked.statement,checked.verifiedStatement,checked.verifiedCatalogId)!
    const distance = premise.valueOf({kind:'parameter',paramId:'d',field:'value'})
    const html = renderToStaticMarkup(<RoadStagedTeachingDiagram lesson={printed.lesson} premises={premise} language={language}/>)
    expect(html).toContain(distance!)
    const changed = readPrintPremises(printed.lesson,resolveStatement({lesson:printed.lesson}).text)!
    expect(renderToStaticMarkup(<RoadStagedTeachingDiagram lesson={printed.lesson} premises={changed} language={language}/>)).toBe('')
  })
})
