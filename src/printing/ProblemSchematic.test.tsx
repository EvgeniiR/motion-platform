import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import type { Lesson } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { varyLesson } from '../variants/sources'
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
    expect(markup).toContain('data-track-drawing="bridge"')
    expect(markup).toContain('data-contact="front-entry"')
    expect(markup).toContain('data-contact="rear-clearance"')
    expect(markup).not.toContain('720 м')
  }))

  it('keeps each train in its own lane and leaves an unknown length out', () => withAppLocale('en', () => {
    const markup = render('ege-rail-train-crossing-01')
    expect(markup.match(/data-rail-train=/gu)).toHaveLength(4)
    expect(markup.match(/data-heading="-1"/gu)).toHaveLength(2)
    expect(markup).toContain('data-passage-phase="clearance"')
    expect(markup.match(/km\/h/gu)).toHaveLength(2)
    expect(markup).not.toContain('m/min')
    expect(markup).not.toContain('200 m')
  }))

  it('mirrors both train positions for a bridge passage in the reverse direction', () => withAppLocale('en', () => {
    const {lesson} = entry('train-bridge')
    lesson.parameters.find(parameter => parameter.id === 'train-speed')!.value = '-36'
    lesson.scene.actors[0].initial = '720'
    if (lesson.question.kind !== 'trainPassage') throw new Error('Expected a bridge passage')
    lesson.question.entryMarkId = 'exit'
    lesson.question.exitMarkId = 'entry'
    const markup = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={resolveStatement({lesson}).text}/>)
    expect(markup.match(/scale\(-1 1\)/gu)).toHaveLength(2)
    expect(markup).toContain('Bridge length</dt><dd>540 m')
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

  it('prints a drain at the bottom with separate flow and closure givens', () => withAppLocale('ru', () => {
    const {lesson} = entry('tank-valves')
    for (const volume of ['6','0','60']) {
      lesson.parameters.find(parameter => parameter.id === 'initial-water')!.value = volume
      const markup = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={resolveStatement({lesson}).text}/>)
      expect(markup).toContain('M112 47v7h69m-63-7v4h63')
      expect(markup).toContain('Слив · расход')
      expect(markup).toContain('Слив · закрытие')
      expect(markup.includes('M177 48l5 4.5-5 4.5')).toBe(volume !== '0')
    }
  }))

  it('does not repeat an unchanged cyclist command at an incidental event', () => withAppLocale('ru', () => {
    const markup = render('ege-road-delayed-catch-01')
    expect(markup.match(/>Велосипедист<\/dt>/gu)).toHaveLength(1)
    expect(markup).toContain('Электросамокат · старт')
  }))

  it('keeps the stated stop and numbers the driving legs on either side', () => withAppLocale('ru', () => {
    const markup = render('ege-road-average-time-02')
    expect(markup).toContain('Микроавтобус · участок 1')
    expect(markup).toContain('Микроавтобус · участок 2')
    expect(markup).toMatch(/Микроавтобус · остановка<\/dt><dd>через \d+ мин от начала/u)
    expect(markup).not.toContain('участок 3')
  }))

  it('places the pier distance between the marks and prints the given machine rates by name', () => withAppLocale('ru', () => {
    expect(render('river-raft-gap')).toContain('class="problem-schematic__span">12 км')
    const markup = render('work-unknown-print-run')
    expect(markup).toContain('Скорость печати первой машины')
    expect(markup).toContain('Скорость печати второй машины')
  }))

  it('allows no figure for unmatched prose or stale catalog structure', () => withAppLocale('en', () => {
    const doc = entry('ege-rail-train-crossing-01')
    const statement = resolveStatement(doc).text
    expect(renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement="An unrelated classroom question."/>)).toBe('')
    doc.lesson.scene.actors[1].stages[0].rate = '11'
    expect(renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement={statement}/>)).toBe('')
  }))

  it.each([
    ['exercise-ship-still-water-1', '1 км/ч'],
    ['exercise-ship-still-water-2', '1 км/ч'],
  ])('prints a stated current once and leaves unknown boat speeds out for %s', (id, current) => withAppLocale('ru', () => {
    const doc = entry(id)
    const statement = resolveStatement(doc).text
    hideSampleValues(doc.lesson)
    const markup = renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement={statement}/>)
    expect(markup.split(current)).toHaveLength(2)
    expect(markup).not.toContain('отн. воды')
    expect(markup).not.toContain('против течения')
  }))

  it('keeps the linked givens of a saved river scene that uses a cancelling speed at the dock', () => withAppLocale('en', () => {
    const doc = entry('exercise-ship-still-water-2')
    const stop = doc.lesson.scene.actors[0].stages[1]
    delete stop.docked
    stop.rate = {op:'sub', left:'0', right:{param:'u'}}
    const statement = resolveStatement(doc).text
    const markup = renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement={statement} verifiedStatement={doc.statement}/>)
    expect(markup.split('1 km/h')).toHaveLength(2)
    expect(markup).not.toContain('through water')
  }))

  it('separates the current, motion and stopped interval on a round trip', () => withAppLocale('en', () => {
    const markup = render('exercise-voyage-distance')
    expect(markup).toContain('Trip duration including the stop')
    expect(markup).toContain('Stop duration')
    expect(markup).toContain(' · downstream')
    expect(markup).toContain(' · upstream')
    expect(markup.match(/25 km\/h through water/gu)).toHaveLength(2)
    expect(markup).not.toContain('3 km/h through water')
  }))

  it('keeps the target volume and rate ratio captions from their own conditions', () => withAppLocale('ru', () => {
    const aquarium = render('practice-flow-aquarium-tests')
    expect(aquarium).toContain('Объём воды для долива</dt><dd>480 л')
    expect(aquarium).not.toContain('problem-schematic__tank')
    expect(render('exercise-garden-pumps')).toContain('Общий объём перекачки</dt><dd>25 л')
    expect(render('exercise-tank-filters')).toContain('Вся работа по очистке')
    expect(render('tank-valves')).toContain('Вместимость')
    expect(render('exercise-bear-cookies')).toContain('Отношение скоростей Медведя и Маши')
  }))

  it('keeps the labelled acceleration and distinct half-route speeds', () => withAppLocale('ru', () => {
    const acceleration = render('exercise-acceleration-distance')
    expect(acceleration).toContain('Ускорение</dt><dd>9000')
    expect(acceleration).not.toContain('problem-schematic__arrow')
    expect(render('exercise-split-speed')).toContain('Скорость второй машины на первой половине пути')
    expect(render('exercise-split-speed-threshold')).toContain('Скорость второй машины на второй половине пути')
  }))

  it.each([
    ['ru', 'Путь к искомому моменту', 'м', 'Объём каждого заказа', 'Время до перехода'],
    ['en', 'Distance travelled up to the requested time', 'm', 'Amount of work in each order', 'Time before transfer'],
  ] as const)('labels the partial braking distance and the separate orders in %s',
    (locale, distance, unit, order, transfer) => withAppLocale(locale, () => {
      expect(render('exercise-braking-time')).toContain(distance + '</dt><dd>90 ' + unit)
      const crews = render('exercise-team-transfer')
      expect(crews).toContain(order + '</dt><dd>1 ')
      expect(crews).toContain(transfer + '</dt><dd>7 ')
    }))

  it('names the measured rear of a train whose motion defines that end', () => withAppLocale('en', () => {
    const markup = render('train-length-observation')
    expect(markup).toContain('aria-label="Position of the rear · 45 s · 450 m"')
    expect(markup).toContain('data-contact="observed-rear"')
    expect(markup).not.toContain('Bridge length')
    expect(markup).not.toContain('End of the bridge')
    const original = entry('train-length-observation').lesson
    const lesson = varyLesson(original, {'observation:left-end-at-exit:value':'502'})
    const variant = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={resolveStatement({lesson}).text}/>)
    expect(variant).toContain('<td>45 s</td><td>Train · Rear</td><td>502 m</td>')
    expect(variant).not.toContain('Bridge length')
  }))

  it('never reads an unknown value for a catalog story, even if it has a diagram', () => withAppLocale('en', () => {
    const doc = entry('ege-rail-train-crossing-01')
    const statement = resolveStatement(doc).text
    hideSampleValues(doc.lesson)
    expect(renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} statement={statement}/>)).toContain('data-rail-diagram="head-on"')
  }))
})
