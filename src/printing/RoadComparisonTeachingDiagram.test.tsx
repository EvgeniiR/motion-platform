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
      if (id === 'road-training-two-meetings') expect(markup.match(/data-track="facing"/gu)).toHaveLength(2)
      if (id === 'exercise-alternative-meeting') {
        expect(markup.match(/class="road-comparison__meeting-mark"/gu)).toHaveLength(2)
        expect(markup.match(/class="road-comparison__meeting-leg"/gu)).toHaveLength(4)
        expect(markup).toContain('data-meeting="near-end"')
        expect(markup).toContain('data-meeting="near-start"')
      }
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

  it.each(['ru','en'] as const)('compares each changed speed with the rider’s own first ride in %s', language => withAppLocale(language, () => {
    const text = read('exercise-alternative-meeting', lesson => {
      lesson.parameters.find(parameter => parameter.id === 'g')!.value = '2'
    }).replace(/<[^>]*>/gu,'')
    expect(text).toContain(language === 'ru' ? 'встреча через 3 ч' : 'meet after 3 h')
    expect(text).toContain(language === 'ru' ? 'встреча через 2 ч' : 'meet after 2 h')
    expect(text).toContain(language === 'ru'
      ? 'Первый прибавляет 2 км/ч к своей скорости в первом заезде, второй удваивает свою.'
      : 'The first rider adds 2 km/h to his own speed from the first ride. The second doubles his own.')
    expect(text).not.toMatch(/(?:16|18) (?:км\/ч|km\/h)/u)
  }))

  it('keeps distinct meetings on the same side of halfway when both rides put the first rider farther along', () => {
    const markup = read('exercise-alternative-meeting', lesson => {
      lesson.parameters.find(({id}) => id === 'h')!.value = '4'
      lesson.parameters.find(({id}) => id === 'j')!.value = '3'
      lesson.parameters.find(({id}) => id === 'g')!.value = '2'
    })
    expect(markup).toContain('data-meeting="near-end" style="--road-meet:70%"')
    expect(markup).toContain('data-meeting="near-end" style="--road-meet:60%"')
    expect(markup).not.toMatch(/(?:8|22|24) (?:км\/ч|km\/h)/u)
  })

  it.each(['ru','en'] as const)('shows the two summands of the appointment interval from the call in %s', language => withAppLocale(language, () => {
    const markup = read('exercise-meeting-appointment')
    const text = markup.replace(/<[^>]*>/gu,'')
    expect(text).toContain(language === 'ru' ? 'Звонок' : 'Call')
    expect(text).toContain(language === 'ru' ? 'Намеченное прибытие' : 'Planned arrival')
    expect(text).toContain(language === 'ru' ? 'Расстояние 168 км, скорость 72 км/ч' : 'Distance 168 km, speed 72 km/h')
    expect(text).toContain(language === 'ru' ? '165 кмВремя движения+Остановка 30 мин' : '165 kmMoving time+30 min stop')
    expect(text).not.toMatch(/Одновременный выезд|Simultaneous departure|90 (?:км\/ч|km\/h)/u)
    expect(markup.match(/data-track="time"/gu)).toHaveLength(2)
    expect(markup.match(/data-duration-parts=""/gu)).toHaveLength(1)
    expect(markup).not.toContain('road-comparison__split')
  }))

  it('adds the revised motorcycle stop duration to unknown moving time within its full lane', () => withAppLocale('ru', () => {
    const markup = read('exercise-motorcycle-stop', lesson => {
      lesson.parameters.find(parameter => parameter.id === 'p')!.value = '25'
    })
    const text = markup.replace(/<[^>]*>/gu,'')
    expect(text).toContain('Одновременный выезд')
    expect(text).toContain('Одновременное прибытие')
    expect(text).toContain('Расстояние 275 км, скорость 75 км/ч')
    expect(text).toContain('255 кмВремя движения+Остановка 25 мин')
    expect(markup).not.toContain('road-comparison__split')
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
