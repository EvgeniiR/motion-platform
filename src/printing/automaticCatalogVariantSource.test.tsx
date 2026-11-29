import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'
import { displayLesson, documentForIndependentCopy } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { setAppLocale, type AppLocale } from '../i18n/locale'
import { decodeLessonDocument, openVariantDocument } from '../library/storage'
import { runVariants } from '../variants/engine'
import { VariantCard } from '../variants/sheets'
import { varyLesson } from '../variants/sources'
import { automaticCatalogVariantSource } from './automaticCatalogVariantSource'
import { PrintProblemFigures } from './PrintProblemFigures'

const base = (id: string) => builtinDocument(catalog.find(lesson => lesson.id === id)!)

async function opened(id: string, language: AppLocale) {
  setAppLocale(language)
  const doc = base(id)
  const result = await runVariants(doc,{kind:'search',count:1})
  const checked = result.added[0]
  expect(checked, result.message).toBeDefined()
  const view = documentForIndependentCopy({...doc,lesson:checked.lesson})
  const copy = openVariantDocument(view,view.lesson)
  return {checked, saved:decodeLessonDocument(JSON.parse(JSON.stringify(copy)))}
}

afterEach(() => setAppLocale('ru'))

it.each(['ru','en'] as const)('keeps the exact checked figure when an automatic variant is reopened in %s', async language => {
  for (const [id, figure] of [
    ['river-turn','water-teaching'],
    ['road-meeting-stop','road-stage'],
    ['train-length-observation','rail-teaching'],
    ['inverse-shared-order','work-teaching'],
  ]) {
    const {checked,saved} = await opened(id,language)
    expect(saved.statement).toBeUndefined()
    const statement = resolveStatement(saved).text
    const worksheetFigure = renderToStaticMarkup(<PrintProblemFigures lesson={displayLesson(checked.lesson)}
      statement={checked.statement} verifiedCatalogId={checked.verifiedCatalogId} drawing/>)
    expect(worksheetFigure).toContain(figure)
    expect(renderToStaticMarkup(<PrintProblemFigures lesson={saved.lesson} statement={statement}
      automaticCondition drawing/>)).toBe(worksheetFigure)
  }
})

it.each([['ru','en'],['en','ru']] as const)('recovers frozen %s names when printing in %s without using unknown samples', async (savedLanguage,printLanguage) => {
  const {saved} = await opened('train-length-observation',savedLanguage)
  setAppLocale(printLanguage)
  saved.lesson.title = 'Teacher worksheet'
  saved.lesson.scene.duration = '12345'
  for (const parameter of saved.lesson.parameters.filter(p => !p.given))
    Object.defineProperty(parameter,'value',{get() { throw new Error('Read a private illustration') }})
  const statement = resolveStatement(saved).text
  expect(automaticCatalogVariantSource(saved.lesson,statement)).toBe('train-length-observation')
  expect(renderToStaticMarkup(<PrintProblemFigures {...saved} statement={statement} automaticCondition drawing/>))
    .toContain('rail-teaching')
})

it('withholds catalogue provenance from renamed participants, copied IDs and authored print text', async () => {
  const {saved} = await opened('river-turn','en')
  const statement = resolveStatement(saved).text
  expect(automaticCatalogVariantSource(saved.lesson,statement)).toBe('river-turn')
  expect(automaticCatalogVariantSource({...saved.lesson,id:'copy-1-2-3-4'},statement)).toBeUndefined()
  expect(automaticCatalogVariantSource(saved.lesson,statement + ' Teacher note.')).toBeUndefined()
  expect(renderToStaticMarkup(<PrintProblemFigures lesson={saved.lesson} statement={statement} drawing/>))
    .not.toContain('water-teaching')

  saved.lesson.scene.actors[0].name = 'Edited participant'
  expect(automaticCatalogVariantSource(saved.lesson,resolveStatement(saved).text)).toBeUndefined()
})

it('does not certify a structurally matching lake variant whose restart precedes arrival', () => {
  const source = base('lake-paddling-distance')
  const variant = varyLesson(source.lesson,{'parameter:restart':'20'})
  const saved = openVariantDocument(source,variant)
  const statement = resolveStatement(saved).text
  expect(automaticCatalogVariantSource(saved.lesson,statement)).toBeUndefined()
  expect(renderToStaticMarkup(<PrintProblemFigures lesson={saved.lesson} statement={statement} automaticCondition drawing/>))
    .not.toContain('data-water-diagram')
})

it('keeps the teaching figure in a worksheet made from the reopened automatic lesson', async () => {
  const {saved} = await opened('river-turn','en')
  const result = await runVariants(saved,{kind:'search',count:2})
  expect(result.added,result.message).toHaveLength(2)
  for (const [i,entry] of result.added.entries()) {
    expect(entry.verifiedCatalogId).toBeUndefined()
    expect(renderToStaticMarkup(<VariantCard entry={entry} number={i+1} drawing/>))
      .toContain('data-water-diagram="return-trip"')
  }
})

it('keeps the first departure as the reference for both the pursuit figure and answer field', async () => {
  const {saved} = await opened('cyclist-pursuit','en')
  const result = await runVariants(saved,{kind:'search',count:2})
  expect(result.added,result.message).toHaveLength(2)
  for (const [i,entry] of result.added.entries()) {
    expect(entry.verifiedCatalogId).toBeUndefined()
    const worksheet = renderToStaticMarkup(<VariantCard entry={entry} number={i+1} drawing/>)
    expect(worksheet).toContain('paper-road-figure')
    expect(worksheet).toContain('Time from the first start to the meeting')
    const withoutFigure = renderToStaticMarkup(<VariantCard entry={entry} number={i+1} drawing={false}/>)
    expect(withoutFigure).toContain('Time from the first start to the meeting')
    expect(withoutFigure).not.toContain('paper-road-figure')
    const authored = {...entry, authoredStatement:true}
    const custom = renderToStaticMarkup(<VariantCard entry={authored} number={i+1} drawing/>)
    expect(custom).toContain('Meeting time')
    expect(custom).not.toContain('Time from the first start to the meeting')
  }
})
