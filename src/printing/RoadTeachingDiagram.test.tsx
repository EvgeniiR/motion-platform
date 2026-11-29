import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'
import { displayDocument, displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { setAppLocale } from '../i18n/locale'
import { runVariants } from '../variants/engine'
import { readPrintPremises } from './printPremises'
import { RoadTeachingDiagram } from './RoadTeachingDiagram'

afterEach(() => setAppLocale('ru'))

it.each(['ru','en'] as const)('covers the complete road catalog and its checked %s variants', async language => {
  setAppLocale(language)
  const roads = catalog.filter(lesson => lesson.scene.environment === 'road')
  expect(roads).toHaveLength(97)
  for (const original of roads) {
    const doc = builtinDocument(original)
    const shown = displayDocument(doc)
    const hasDeclaredGraph = original.scene.actors.some(actor => actor.stages.some(stage => stage.graph))
    const expectFigure = ({lesson,statement,verifiedStatement,verifiedCatalogId}: {
      lesson: typeof original; statement: string; verifiedStatement?: typeof shown.statement; verifiedCatalogId?: string
    }) => {
      const premises = readPrintPremises(lesson,statement,verifiedStatement,verifiedCatalogId)
      expect(premises?.catalogId,original.id).toBe(original.id)
      const figure = renderToStaticMarkup(<RoadTeachingDiagram {...{lesson,language,premises:premises!}}/>)
      if (hasDeclaredGraph) expect(figure,original.id).toBe('')
      else expect(figure,original.id).toContain('<figure')
    }
    expectFigure({lesson:shown.lesson,statement:resolveStatement(shown).text,verifiedStatement:shown.statement})
    const variants = await runVariants(doc,{kind:'search',count:4})
    expect(variants.added.length,original.id).toBeGreaterThan(0)
    for (const variant of variants.added) expectFigure({...variant,lesson:displayLesson(variant.lesson)})
  }
}, 30_000)
