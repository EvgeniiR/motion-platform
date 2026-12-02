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
  it.each(['ru','en'] as const)('prints velocity observations in speed units in %s', locale => withAppLocale(locale, () => {
    const {lesson} = entry('exercise-speed-chart')
    const actorId = lesson.scene.actors[0].id
    lesson.question = {kind:'distance',actorId,minutes:'300'}
    lesson.observations = [
      {id:'reading',quantity:{kind:'position',actorId},minutes:'255',value:'30'},
      {id:'variation',quantity:{kind:'distance',actorId},minutes:'255',value:'210'},
    ]
    const markup = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={resolveStatement({lesson}).text}/>)
    expect(markup).toContain(locale === 'ru' ? '· Скорость</td><td>30 км/ч' : '· Velocity</td><td>30 km/h')
    expect(markup).toContain(locale === 'ru' ? '· Суммарное изменение скорости</td><td>210 км/ч' : '· Total variation in velocity</td><td>210 km/h')
  }))

  it('shows departures from the given route points and the stated trigger', () => withAppLocale('ru', () => {
    const markup = render('cyclist-pursuit')
    expect(markup).toContain('6 км')
    expect(markup).toContain('18 км/ч')
    expect(markup).toContain('Второй велосипедист · старт')
    expect(markup).toContain('Первый велосипедист · достигает отметки')
    expect(markup).toMatch(/А–М · .*6 км/u)
    expect(markup).toContain('без масштаба')
    expect(markup.match(/data-direction="right"/gu)).toHaveLength(2)
    expect(markup).not.toContain('Место встречи')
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
    expect(markup).toContain(locale === 'ru' ? 'Остановка 15 мин' : 'Stop for 15 min')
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
    const work = render('ege-work-together-difference-01')
    expect(work).toContain('Один и тот же объём в каждом опыте')
    expect(work).toContain('Разница времён 3 ч')
    expect(work).toContain('Вклад за 2 ч')
  }))

  it('prints the clock at the declared starting time', () => withAppLocale('ru', () => {
    const markup = render('clock-hands')
    expect(markup).toContain('На часах 3:00')
    expect(markup).toContain('rotate(90)')
    expect(markup).toContain('rotate(0)')
  }))

  it('recognizes independent tanks and preserves the shared per-tank capacity', () => withAppLocale('ru', () => {
    const markup = render('practice-flow-matching-cisterns')
    expect(markup).toContain('data-tank-diagram="separate-fills"')
    expect(markup).toContain('data-tank-run="1"')
    expect(markup).toContain('data-tank-run="2"')
    expect(markup).toContain('Вместимость каждой')
    expect(markup).toContain('144 л')
    expect(markup).not.toContain('288 л')
    expect(markup).not.toContain('tank-teaching__water')
    expect(render('tank-valves')).toContain('data-tank-diagram="schedule"')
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
    const joined = render('shared-order')
    expect(joined).toContain('Подключение к общей работе')
    expect(joined).toContain('Через 2 ч')
    expect(joined).toContain('Нина')
    expect(render('ege-work-pairs-01')).toContain('Одинаковый заказ в каждом опыте')
  }))

  it('prints a drain at the bottom with separate flow and closure givens', () => withAppLocale('ru', () => {
    const {lesson} = entry('tank-valves')
    for (const volume of ['6','0','60']) {
      lesson.parameters.find(parameter => parameter.id === 'initial-water')!.value = volume
      const markup = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={resolveStatement({lesson}).text}/>)
      expect(markup).toContain('M55 40v4h28')
      expect(markup).toContain('Отток 3 л/мин')
      expect(markup).toContain('Слив закрыт')
      expect(markup.includes('M79 40l4 4-4 4')).toBe(volume !== '0')
    }
  }))

  it('does not repeat an unchanged cyclist command at an incidental event', () => withAppLocale('ru', () => {
    const markup = render('ege-road-delayed-catch-01')
    expect(markup.match(/12 км\/ч/gu)).toHaveLength(1)
    expect(markup).toContain('Велосипедист · уже в пути')
    expect(markup).toContain('Электросамокат · стартует')
  }))

  it('keeps the stated stop and numbers the driving legs on either side', () => withAppLocale('ru', () => {
    const markup = render('ege-road-average-time-02')
    expect(markup).toMatch(/Этап 1.*72 км\/ч.*30 мин/u)
    expect(markup).toMatch(/Остановка.*10 мин/u)
    expect(markup).toMatch(/Этап 2.*36 км\/ч.*20 мин/u)
    expect(markup).not.toContain('Этап 3')
  }))

  it('places the pier distance between the marks and prints the given machine rates by name', () => withAppLocale('ru', () => {
    expect(render('river-raft-gap')).toContain('class="problem-schematic__span">12 км')
    const markup = render('work-unknown-print-run')
    expect(markup).toMatch(/Машина 1.*15 шт\.\/ч/u)
    expect(markup).toMatch(/Машина 2.*12 шт\.\/ч/u)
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
    expect(markup).toContain('Обратно · против течения')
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
    expect(markup).toMatch(/Outward · downstream.*data-side="right">Downstream dock · Stop 5 h.*Return · upstream/u)
    expect(markup.match(/25 km\/h through water/gu)).toHaveLength(2)
    expect(markup).not.toContain('3 km/h through water')
  }))

  it('keeps the target volume and rate ratio captions from their own conditions', () => withAppLocale('ru', () => {
    const aquarium = render('practice-flow-aquarium-tests')
    expect(aquarium).toContain('В каждом опыте 480 л')
    expect(aquarium).not.toContain('Вместимость')
    expect(render('exercise-garden-pumps')).toContain('Общий опыт 25 л')
    expect(render('exercise-tank-filters')).toContain('Полная очистка')
    expect(render('tank-valves')).toContain('Вместимость')
    expect(render('exercise-bear-cookies')).toContain('Медведь : Маша = 3 : 1')
  }))

  it('keeps the labelled acceleration and distinct half-route speeds', () => withAppLocale('ru', () => {
    const acceleration = render('exercise-acceleration-distance')
    expect(acceleration).toContain('Ускорение</dt><dd>9000')
    expect(acceleration).not.toContain('problem-schematic__arrow')
    expect(render('exercise-split-speed')).toMatch(/Второй.*Первая половина.*24 км\/ч/u)
    expect(render('exercise-split-speed-threshold')).toMatch(/Второй.*Вторая половина.*78 км\/ч/u)
  }))

  it.each([
    ['ru', 'Путь к искомому моменту', 'м', 'Объём каждого заказа', 'Через 7 сут'],
    ['en', 'Distance travelled up to the requested time', 'm', 'Size of each order', 'After 7 d'],
  ] as const)('labels the partial braking distance and the separate orders in %s',
    (locale, distance, unit, order, transfer) => withAppLocale(locale, () => {
      expect(render('exercise-braking-time')).toContain(distance + '</dt><dd>90 ' + unit)
      const crews = render('exercise-team-transfer')
      expect(crews).toContain(order + ' · 1 ')
      expect(crews).toContain(transfer)
    }))

  it('does not infer a recorded measurement from numbers repeated in authored wording', () => withAppLocale('ru', () => {
    const {lesson} = entry('lake-crossing')
    const statement = {version:1,nodes:[
      {id:'unrelated',kind:'text',text:'Другой участник пробегает 3 км за 10 мин. Сравните способы рассуждения.'},
    ]} as const
    const authored = {version:statement.version,nodes:[...statement.nodes]}
    const condition = resolveStatement({lesson,statement:authored}).text
    const markup = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={condition} verifiedStatement={authored}/>)
    expect(markup).toBe('')
  }))

  it('keeps a stated speed magnitude in the givens of an independent route', () => withAppLocale('ru', () => {
    const {lesson} = entry('lake-paddling-distance')
    lesson.id = 'independent-route'
    const condition = resolveStatement({lesson}).text
    const markup = renderToStaticMarkup(<ProblemSchematic lesson={lesson} statement={condition}/>)
    expect(condition).toContain('12 км/ч')
    expect(markup).toContain('12 км/ч')
    expect(markup).not.toMatch(/[−-]12 км\/ч/u)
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
