import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import type { Lesson } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { ProblemSchematic } from './ProblemSchematic'

function entry(id: string) {
  const original = catalog.find(lesson => lesson.id === id)
  if (!original) throw new Error('Missing catalog entry: ' + id)
  return builtinDocument(structuredClone(original))
}

function render(id: string) {
  const doc = entry(id)
  return renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement={resolveStatement(doc).text}/>)
}

function hideSampleValues(lesson: Lesson) {
  for (const parameter of lesson.parameters) {
    if (!parameter.given) {
      Object.defineProperty(parameter,'value',{get() { throw new Error('A printable figure read a private sample'); }})
    }
  }
}

describe('printable problem schematics', () => {
  it('shows departures from the given route points and the stated trigger', () => withAppLocale('ru', () => {
    const markup = render('cyclist-pursuit')
    expect(markup).toContain('6 км')
    expect(markup).toContain('18 км/ч')
    expect(markup).toContain('Второй велосипедист · старт')
    expect(markup).toContain('достигнет отметки')
    expect(markup).toContain('без масштаба')
    expect(markup).toContain('problem-schematic__extension" data-side="right"')
    expect(markup).not.toContain('Место встречи')
    expect(render('river-turn')).not.toContain('problem-schematic__extension')
  }))

  it('prints the delayed departure and average-speed stages without exposing solved readings', () => withAppLocale('ru', () => {
    const chase = render('ege-road-delayed-catch-01')
    expect(chase).toContain('10 мин')
    expect(chase).toContain('12 км/ч')
    expect(chase).toContain('18 км/ч')
    expect(chase).not.toMatch(/Место встречи|(?<!\d)(?:6 км|20 мин|30 мин)/u)
    const average = render('ege-road-average-time-02')
    expect(average).toContain('36 км/ч')
    expect(average).not.toMatch(/36 км(?!\/ч)|48 км/u)
  }))

  it.each(['ru','en'] as const)('labels a given waiting interval as a pause in %s', locale => withAppLocale(locale, () => {
    const markup = render('practice-encounter-lookout-stop')
    expect(markup).toContain(locale === 'ru' ? 'после остановки на 15 мин' : 'after a stop of 15 min')
    expect(markup).not.toContain(locale === 'ru' ? 'после начала этапа' : 'after the previous stage began')
  }))

  it.each(['ru','en'] as const)('labels the stated stop on an illustrated route in %s', locale => withAppLocale(locale, () => {
    const {lesson} = entry('road-graph-cyclist')
    lesson.scene.landmarks = [
      {id:'school', label:'School', at:'-1'},
      {id:'bridge', label:'Bridge', at:'2'},
      {id:'park', label:'Park', at:'5'},
    ]
    const statement = resolveStatement({lesson}).text
    const markup = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={statement}/>)
    expect(markup).toContain(locale === 'ru' ? 'Велосипедист · остановка' : 'Cyclist · stop')
    expect(markup).toContain(locale === 'ru' ? '30 мин' : '30 min')
  }))

  it.each(['ru','en'] as const)('prints isolated observations as measurements in %s', locale => withAppLocale(locale, () => {
    const markup = render('lake-crossing')
    expect(markup).toContain('<table')
    expect(markup).toContain('10')
    expect(markup).toContain('30')
    expect(markup).not.toContain('50')
    expect(markup).not.toContain('<svg')
  }))

  it('associates both tested lengths with their named train and bridge', () => withAppLocale('ru', () => {
    const markup = render('train-bridge')
    expect(markup).toContain('Поезд')
    expect(markup).toContain('180 м')
    expect(markup).toContain('Длина моста')
    expect(markup).toContain('540 м')
    expect(markup).toContain('Въезд головы')
    expect(markup).toContain('Выход хвоста')
    expect(markup).not.toContain('720 м')
  }))

  it('keeps each train in its own lane and leaves an unknown length out', () => withAppLocale('en', () => {
    const markup = render('ege-rail-train-crossing-01')
    expect(markup.match(/class="problem-schematic__vehicle"/gu)).toHaveLength(2)
    expect(markup).toContain('scale(-1 1)')
    expect(markup.match(/km\/h/gu)).toHaveLength(2)
    expect(markup).not.toContain('m/min')
    expect(markup).not.toContain('200 m')
  }))

  it('identifies the chosen arc separately from the still-unknown runner directions', () => withAppLocale('ru', () => {
    const markup = render('track-lap')
    expect(markup).toContain('problem-schematic__reference-arc')
    expect(markup).toContain('А → Б')
  }))

  it('keeps the actual trial names and durations, including both sides of a comparison', () => withAppLocale('ru', () => {
    const markup = render('tank-compared-inlets')
    expect(markup).toContain('Северная')
    expect(markup).toContain('0,8 ч')
    expect(markup).toContain('Вместе')
    expect(markup).toContain('30 мин')
    expect(markup).not.toContain('80 мин')
    expect(render('ege-work-together-difference-01')).toContain('дольше, чем')
  }))

  it('prints the clock at the declared starting time', () => withAppLocale('ru', () => {
    const markup = render('clock-hands')
    expect(markup).toContain('На часах 3:00')
    expect(markup).toContain('rotate(90)')
    expect(markup).toContain('rotate(0)')
  }))

  it('recognizes independent tanks and preserves the shared per-tank capacity', () => withAppLocale('ru', () => {
    const markup = render('practice-flow-matching-cisterns')
    expect(markup).toContain('Отдельные ёмкости')
    expect(markup).toContain('Вместимость каждой')
    expect(markup).toContain('144 л')
    expect(markup).not.toContain('288 л')
    expect(markup).not.toContain('problem-schematic__tank')
    expect(markup).toContain('Ёмкость 1')
    expect(markup).toContain('Ёмкость 2')
    expect(markup).not.toContain('problem-schematic__water')
    expect(render('tank-valves')).toContain('без масштаба')
  }))

  it('shows parallel courses and labels the transport for mixed-mode trips', () => withAppLocale('en', () => {
    const ships = render('sea-cargo-overtaking')
    expect(ships).toContain('Parallel courses')
    expect(ships).toContain('not to scale')
    expect(ships).toContain('Beacon')
    expect(ships).toContain('Wave')
    expect(ships).toContain('Wave bow to Beacon stern')
    expect(ships).toContain('Wave stern to Beacon bow')
    expect(ships).not.toContain('640 m')
    const mixed = render('fipi-mr2026-basic-20.1')
    expect(mixed).toContain('Outward · yacht')
    expect(mixed).toContain('Return · plane')
    expect(mixed).not.toContain('for display')
  }))

  it('distinguishes stage changes from pair trials', () => withAppLocale('ru', () => {
    expect(render('shared-order')).toContain('Нина · присоединяется')
    expect(render('ege-work-pairs-01')).toContain('Данные о работе')
  }))

  it('allows no figure for unmatched prose or stale catalog structure', () => withAppLocale('en', () => {
    const doc = entry('ege-rail-train-crossing-01')
    const statement = resolveStatement(doc).text
    expect(renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement="An unrelated classroom question."/>)).toBe('')
    doc.lesson.scene.actors[1].stages[0].rate = '11'
    expect(renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement={statement}/>)).toBe('')
  }))

  it('never reads an unknown value for a catalog story, even if it has a diagram', () => withAppLocale('en', () => {
    const doc = entry('ege-rail-train-crossing-01')
    const statement = resolveStatement(doc).text
    hideSampleValues(doc.lesson)
    expect(renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement={statement}/>)).toContain('Train passage schematic')
  }))
})
