import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { documentForIndependentCopy, displayDocument, displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import type { Lesson } from '../domain/model'
import { setAppLocale, type AppLocale } from '../i18n/locale'
import { openVariantDocument } from '../library/storage'
import { runVariants } from '../variants/engine'
import { readPrintPremises } from './printPremises'
import { RoadJourneyTeachingDiagram } from './RoadJourneyTeachingDiagram'

afterEach(() => setAppLocale('ru'))

const source = (id: string) => builtinDocument(catalog.find(row => row.id === id)!)
const assigned: [string, string][] = [
  ...['time','distance'].flatMap(mode => ['01','02','03','04','05'].map((n): [string, string] =>
    ['ege-road-average-'+mode+'-'+n,'road-journey-stages'])),
  ...['01','02','03','04','05'].map((n): [string,string] => ['ege-road-recover-delay-'+n,'road-departure-delay']),
  ['road-saddle-descent','road-hillside'], ['road-repeated-inspection','road-repeated-cycle'],
  ['fipi-mr2026-basic-20.2','road-equal-legs'], ['fipi-mr2026-profile-10.3','road-round-trip'],
  ['exercise-bike-return','road-round-trip'], ['exercise-bike-outward','road-round-trip'],
  ['exercise-cycle-duration','road-meeting-duration'], ['exercise-equal-driving-times','road-journey-stages'],
  ['exercise-equal-road-sections-1','road-equal-legs'], ['exercise-equal-road-sections-2','road-equal-legs'],
  ...['1','2','3'].map((n): [string,string] => ['exercise-timed-road-sections-'+n,'road-journey-stages']),
  ['exercise-unequal-road-sections','road-journey-stages'],
  ['exercise-hillside-1','road-hillside'], ['exercise-hillside-2','road-hillside'],
  ['exercise-grasshopper','road-jumps'], ['exercise-snail','road-snail'],
]

function figure(lesson:Lesson,language:AppLocale,condition:string,link?:ReturnType<typeof source>['statement'],catalogId?:string) {
  const shown = displayLesson(lesson)
  const premises = readPrintPremises(shown, condition, link, catalogId)
  expect(premises,lesson.id).toBeDefined()
  return renderToStaticMarkup(<RoadJourneyTeachingDiagram lesson={shown} language={language} premises={premises!}/>)
}

describe('printed road journey diagrams', () => {
  it.each(assigned)('renders stated road information for %s', (id,mode) => {
    for (const language of ['ru','en'] as const) {
      setAppLocale(language)
      const doc = source(id)
      const statement = resolveStatement(doc).text
      const printed = figure(doc.lesson,language,statement)
      expect(printed,language).toContain('data-schematic="'+mode+'"')
      const changed = structuredClone(doc.lesson)
      changed.scene.duration = '999999'
      for (const param of changed.parameters) if (!param.given) param.value = '987654321'
      expect(figure(changed,language,statement)).toBe(printed)
    }
  })

  it.each([['ege-road-average-distance-03',20],['ege-road-average-distance-04',15]])(
    'keeps the stop duration outside the speed and distance cells in %s', (id,minutes) => {
      for (const language of ['ru','en'] as const) {
        setAppLocale(language)
        const doc = source(id)
        const html = figure(doc.lesson,language,resolveStatement(doc).text)
        const [speed,distance] = language === 'ru' ? ['Скорость','Длина'] : ['Speed','Distance']
        const stop = language === 'ru' ? `Остановка на ${minutes} мин` : `Stop for ${minutes} min`
        expect(html).toContain(`<th scope="col">${speed}</th><th scope="col">${distance}</th>`)
        expect(html).toContain(`<tr><th scope="row">${stop}</th><td></td><td></td></tr>`)
      }
    })

  it('keeps a stop in the duration column when the other rows specify absolute times', () => {
    const doc = source('ege-road-average-time-02')
    const html = figure(doc.lesson,'ru',resolveStatement(doc).text)
    expect(html).toContain('<th scope="col">Скорость</th><th scope="col">Длительность</th>')
    expect(html).toContain('<tr><th scope="row">Остановка</th><td>—</td><td>10 мин</td></tr>')
  })

  it('maps the meeting duration and the two unknown full-road times to their travellers', () => {
    for (const language of ['ru','en'] as const) {
      setAppLocale(language)
      const doc = source('exercise-cycle-duration')
      const html = figure(doc.lesson,language,resolveStatement(doc).text)
      const [motor,cycle,minutes,hours,heading] = language === 'ru'
        ? ['Мотоциклист','Велосипедист','мин','ч','Время на всю дорогу']
        : ['Motorcyclist','Cyclist','min','h','Time for the full route']
      expect(html).toContain(`${motor} · 48 ${minutes}`)
      expect(html).toContain(`${cycle} · 48 ${minutes}`)
      expect(html).toContain(`<th scope="col">${heading}</th>`)
      expect(html).toContain(`<th scope="row">${motor}</th><td>T₁</td>`)
      expect(html).toContain(`<th scope="row">${cycle}</th><td>T₂</td>`)
      expect(html).toContain(`T₂ − T₁ = 3 ${hours}`)
      expect(html).toContain(language === 'ru'
        ? 'Доля дороги на каждой стрелке = время до встречи ÷ время на всю дорогу'
        : 'Share of the route on each arrow = time to meet ÷ time for the full route')
      expect(html).not.toContain(`>4 ${hours}<`)
    }
  })

  it.each([['1',3],['8',17],['1000',17]] as const)('keeps the grasshopper workspace blank for %s checked jumps', async (n,ticks) => {
    setAppLocale('en')
    const variant = (await runVariants(source('exercise-grasshopper'),{kind:'teacher',values:{'parameter:n':n}})).added[0]
    expect(variant).toBeDefined()
    const html = figure(variant.lesson,'en',variant.statement,variant.verifiedStatement,variant.verifiedCatalogId)
    expect(html).toContain(`Total jumps · <strong>${n}</strong>`)
    expect(html.match(/class="road-jump-example"/gu) ?? []).toHaveLength(n === '1' ? 0 : 2)
    const workspace = html.match(/<svg class="road-jump-line".*?<\/svg>/u)?.[0]
    expect(workspace).toContain('Blank number line with the start at zero')
    expect(workspace?.match(/<circle /gu)).toHaveLength(1)
    expect(workspace?.match(/ 7v6"/gu)).toHaveLength(ticks)
  })

  it('keeps the scheduled and actual lanes on one arrival and localizes a checked detached variant', async () => {
    setAppLocale('en')
    const doc = source('ege-road-recover-delay-01')
    const variant = (await runVariants(doc,{kind:'search',count:1})).added[0]
    expect(variant).toBeDefined()
    const copy = documentForIndependentCopy({...doc,lesson:variant.lesson})
    const detached = openVariantDocument(copy,copy.lesson)
    const checked = (await runVariants(detached,{kind:'search',count:1})).added[0]
    expect(checked).toBeDefined()
    const printed = figure(checked.lesson,'en',checked.statement,checked.verifiedStatement,checked.verifiedCatalogId)
    expect(printed).toContain('data-run="scheduled"')
    expect(printed).toContain('data-run="actual"')
    expect(printed).toContain('On-time arrival')
    expect(printed.match(/On-time arrival/g)).toHaveLength(1)
    const shown = displayDocument({...doc,lesson:checked.lesson})
    const minutes = shown.lesson.parameters.find(row => row.id === 'delayMinutes')!.value.replace('/1','')
    expect(printed).toContain(minutes+' min')
    expect(printed).not.toContain('data-run="actual"><span>'+checked.answer)
  })

  it('names the descent duration and exposes no inferred ascent time or speed', () => {
    const doc = source('exercise-hillside-2')
    const html = figure(doc.lesson,'ru',resolveStatement(doc).text)
    expect(html).toContain('Время спуска</th><td>3 ч')
    expect(html).not.toContain('Первый интервал')
    expect(html).not.toContain('Время подъёма')
    expect(html).not.toContain('3 км/ч')
  })
  it('does not assign catalog-specific meanings to an unverified authored condition', () => {
    const doc = source('exercise-hillside-2')
    const lesson = {...doc.lesson,id:'teacher-hike'}
    const condition = resolveStatement({...doc,lesson}).text
    expect(figure(lesson,'ru',condition,doc.statement)).toBe('')
  })

})
