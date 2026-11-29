import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import type { Lesson } from '../domain/model'
import { appLocale, withAppLocale } from '../i18n/locale'
import { readPrintPremises } from './printPremises'
import { RoadComparisonTeachingDiagram } from './RoadComparisonTeachingDiagram'

function source(id:string, change?:(lesson:Lesson)=>void) {
  const lesson = displayLesson(structuredClone(catalog.find(entry => entry.id === id)!))
  change?.(lesson)
  const statement = builtinDocument(lesson).statement!
  return {lesson, statement}
}

function read(id:string, change?:(lesson:Lesson)=>void) {
  const doc = source(id, change)
  const premises = readPrintPremises(doc.lesson, resolveStatement(doc).text, doc.statement)
  expect(premises?.catalogId,id).toBe(id)
  return renderToStaticMarkup(<RoadComparisonTeachingDiagram lesson={doc.lesson} premises={premises!} language={appLocale()}/>)
}

describe('road comparison print diagrams', () => {
  const examples = [
    ['ege-road-time-gap-01','same-distance'], ['ege-road-time-gap-02','same-distance'],
    ['ege-road-time-gap-03','same-distance'], ['ege-road-time-gap-04','same-distance'], ['ege-road-time-gap-05','same-distance'],
    ['ege-road-equal-arrival-01','equal-arrival'], ['ege-road-equal-arrival-02','equal-arrival'],
    ['ege-road-equal-arrival-03','equal-arrival'], ['ege-road-equal-arrival-04','equal-arrival'], ['ege-road-equal-arrival-05','equal-arrival'],
    ['road-training-two-meetings','two-encounters'], ['fipi-mr2026-profile-10.2','equal-arrival'],
    ['fipi-mr2026-profile-10.5','same-distance'], ['exercise-split-speed','equal-arrival'], ['exercise-split-speed-threshold','equal-arrival'],
    ['exercise-driver-cyclist','same-distance'], ['exercise-race-winner','same-distance'], ['exercise-race-runner-up','same-distance'],
    ['exercise-motorcycle-stop','same-arrival-time'], ['exercise-meeting-appointment','same-arrival-time'],
    ['exercise-alternative-meeting','two-encounters'],
  ]
  it.each(examples)('prints %s in both languages with no sample-value access', (id,kind) => {
    for (const language of ['ru','en'] as const) withAppLocale(language, () => {
      const markup = read(id, lesson => {
        for (const parameter of lesson.parameters.filter(entry => !entry.given)) {
          Object.defineProperty(parameter,'value',{get() { throw new Error('Read a hidden sample'); }})
        }
      })
      expect(markup).toContain('data-comparison="'+kind+'"')
      expect(markup.match(/road-comparison__lane"/gu)).toHaveLength(2)
      if (kind === 'two-encounters') expect(markup.match(/data-track="facing"/gu)).toHaveLength(2)
      if (kind === 'same-arrival-time') expect(markup.match(/data-track="time"/gu)).toHaveLength(2)
    })
  })

  it('shows the changed distances, turnover point and port gate on same-direction trips', () => withAppLocale('ru', () => {
    const markup = read('ege-road-equal-arrival-02',lesson => {
      lesson.parameters.find(({id}) => id === 'firstSegmentDistance')!.value = '24'
      lesson.parameters.find(({id}) => id === 'secondSegmentDistance')!.value = '36'
    })
    expect(markup).toContain('Одновременный старт')
    expect(markup).toContain('Ворота порта')
    expect(markup).toContain('style="left:40%"')
    expect(markup).toContain('24 км')
    expect(markup).toContain('36 км')
    expect(markup).not.toContain('60 км')
    expect(markup.match(/data-track="forward"/gu)).toHaveLength(2)
  }))

  it('uses start and finish places for a same-duration trip without adding simultaneous starts', () => withAppLocale('en', () => {
    const text = read('exercise-split-speed-threshold').replace(/<[^>]*>/gu,'')
    expect(text).toContain('Route start')
    expect(text).toContain('First half')
    expect(text).toContain('13 km/h slower than the first')
    expect(text).toContain('78 km/h')
    expect(text).not.toContain('Simultaneous start')
  }))

  it('puts the second rider’s doubling and both stated meeting times on separate run lanes', () => withAppLocale('ru', () => {
    const text = read('exercise-alternative-meeting').replace(/<[^>]*>/gu,'')
    expect(text).toContain('встреча через 3 ч')
    expect(text).toContain('встреча через 2 ч')
    expect(text).toContain('второй удваивает скорость')
    expect(text).not.toContain('16 км/ч')
  }))

  it('starts the appointment clock at the call and gives the duration of the stop', () => withAppLocale('en', () => {
    const text = read('exercise-meeting-appointment').replace(/<[^>]*>/gu,'')
    expect(text).toContain('Call')
    expect(text).toContain('Planned arrival')
    expect(text).toContain('165 km · 30 min stop')
    expect(text).not.toContain('Simultaneous departure')
    expect(text).not.toContain('90 km/h')
  }))

  it('does not apply catalog geometry to edited linked wording', () => withAppLocale('en', () => {
    const doc = source('ege-road-equal-arrival-04')
    doc.statement = {...doc.statement,nodes:[...doc.statement.nodes,{kind:'text',id:'custom',text:' Compare the different roads.'}]}
    const premises = readPrintPremises(doc.lesson,resolveStatement(doc).text,doc.statement)
    expect(premises).toBeDefined()
    expect(premises?.catalogId).toBeUndefined()
    expect(renderToStaticMarkup(<RoadComparisonTeachingDiagram lesson={doc.lesson} premises={premises!} language="en"/>)).toBe('')
  }))
})
