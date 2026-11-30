import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { displayDocument, displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { setAppLocale, type AppLocale } from '../i18n/locale'
import { runVariants } from '../variants/engine'
import { varyLesson } from '../variants/sources'
import { readPrintPremises } from './printPremises'
import { RoadEncounterTeachingDiagram } from './RoadEncounterTeachingDiagram'

const source = (id: string) => builtinDocument(structuredClone(catalog.find(lesson => lesson.id === id)!))

const families: [string,string][] = [
  ['cyclist-pursuit','pursuit-release'],
  ['road-walking-gap','same-direction-gap'],
  ['ege-road-delayed-catch-01','pursuit-head-start'],
  ...[2,3,4,5].map((number): [string,string] => ['ege-road-delayed-catch-0' + number,'pursuit-shared-road']),
  ...[1,2,3,4,5].map((number): [string,string] => ['ege-road-opposite-delay-0' + number,'opposite-approach']),
  ['road-courier-rider-duration','opposite-approach'],
  ['road-gap-after-pass','overtake-separation'],
  ['fipi-mr2026-basic-20.3','opposite-approach'],
  ['fipi-mr2026-basic-20.4','opposite-late-start'],
  ['exercise-opposing-cars','opposite-approach'],
  ...[1,2].flatMap((number): [string,string][] => [
    ['exercise-meeting-speed-' + number,'opposite-approach'],
    ['exercise-meeting-position-' + number,'opposite-approach'],
  ]),
  ...[1,2,3].map((number): [string,string] => ['exercise-delayed-meeting-speed-' + number,'opposite-approach']),
  ['exercise-walking-gap','same-direction-gap'],
  ['exercise-cars-after-passing','overtake-separation'],
  ['exercise-acceleration-distance','acceleration-givens'],
  ['exercise-braking-time','acceleration-givens'],
]

function print(id: string, language: AppLocale, values?: Record<string,string>) {
  setAppLocale(language)
  const original = source(id)
  const doc = displayDocument(values ? {...original,lesson:varyLesson(original.lesson,values)} : original)
  const {lesson,statement} = doc
  const premises = readPrintPremises(lesson,resolveStatement(doc).text,statement)
  return renderToStaticMarkup(<RoadEncounterTeachingDiagram {...{lesson,language,premises:premises!}}/>)
}

afterEach(() => setAppLocale('ru'))

describe('printed road approaches and shared starts', () => {
  it.each(families)('prints %s from both source languages and all checked numeric cards', async (id,kind) => {
    for (const language of ['ru','en'] as const) {
      const doc = source(id)
      const tag = 'data-road-diagram="' + kind + '"'
      expect(print(id,language)).toContain(tag)
      const result = await runVariants(doc,{kind:'search',count:4})
      expect(result.added.length).toBeGreaterThan(0)
      for (const checked of result.added) {
        const lesson = displayLesson(checked.lesson)
        const premises = readPrintPremises(lesson,checked.statement,checked.verifiedStatement,checked.verifiedCatalogId)
        expect(premises?.catalogId).toBe(id)
        const html = renderToStaticMarkup(<RoadEncounterTeachingDiagram {...{lesson,language,premises:premises!}}/>)
        expect(html).toContain(tag)
      }
    }
  })

  it('anchors the reference card at the second departure and leaves the meeting unsolved', () => {
    const doc = source('cyclist-pursuit')
    const lesson = varyLesson(doc.lesson,{'parameter:marker-m':'3','parameter:first-speed':'6','parameter:second-speed':'9'})
    const premises = readPrintPremises(lesson,resolveStatement({lesson}).text)!
    const markup = renderToStaticMarkup(<RoadEncounterTeachingDiagram lesson={lesson} language="ru" premises={premises}/>)
    expect(markup).toContain('В момент старта второго')
    expect(markup).toContain('Второй велосипедист · стартует')
    expect(markup).toContain('Первый велосипедист · достигает отметки')
    expect(markup).toContain('А–М · <strong>3 км</strong>')
    expect(markup).toContain('<strong>6 км/ч</strong>')
    expect(markup).toContain('<strong>9 км/ч</strong>')
    expect(markup.match(/data-direction="right"/gu)).toHaveLength(2)
    expect(markup).not.toContain('90 мин')
    expect(markup).not.toContain('<strong>9 км</strong>')
  })

  it('leaves unknown trial values unread while drawing given geometry', () => {
    const doc = displayDocument(source('fipi-mr2026-basic-20.3'))
    Object.defineProperty(doc.lesson.parameters.find(parameter => parameter.id === 'firstSpeed')!,'value',{
      get() { throw new Error('Private road speed was read') },
    })
    const premises = readPrintPremises(doc.lesson,resolveStatement(doc).text,doc.statement)!
    const html = renderToStaticMarkup(<RoadEncounterTeachingDiagram lesson={doc.lesson} language="ru" premises={premises}/>)
    expect(html).toContain('data-road-span="0:2"')
    expect(html).toContain('320 км')
    expect(html).toContain('data-road-span="1:2"')
    expect(html).toContain('170 км')
    expect(html).toContain('2 ч')
    expect(html).not.toContain('75 км/ч')
  })

  it('makes the delayed head start an event and leaves its position and meeting coordinate unstated', () => {
    const html = print('fipi-mr2026-basic-20.4','en')
    expect(html).toContain('1 h after leaving A')
    expect(html).toContain('Sets off from B')
    expect(html).not.toContain('50 km<')
    expect(html).not.toContain('Meeting</strong>')
    expect(html).not.toContain('data-solo-phase')
  })

  it.each([
    ...[1,2,3,4,5].map(number => 'ege-road-opposite-delay-0' + number),
    ...[1,2].map(number => 'exercise-meeting-position-' + number),
    ...[1,2,3].map(number => 'exercise-delayed-meeting-speed-' + number),
  ])('marks the end of the first traveller’s solo phase in %s', id => {
    const html = print(id,'en')
    expect(html.match(/data-solo-phase/gu)).toHaveLength(1)
    expect(html).toContain('paper-road-solo-route')
    expect(html).toContain('First traveller at the second departure')
  })

  it('keeps simultaneous departure as a single phase', () => {
    expect(print('exercise-opposing-cars','en')).not.toContain('data-solo-phase')
  })

  it.each([
    ['60','65','435','near-end',[-1,-1,-1]],
    ['50','90','435','near-start',[-1,-1,-1]],
    ['70','60','435','near-end',[1,-1,-1]],
    ['60','60','435','near-end',[0,-1,-1]],
    ['60','65','125','near-end',[-1,1,1]],
    ['60','65','185','near-end',[-1,0,-1]],
  ] as const)('preserves the drawn distance order at speeds %s and %s on a %s km road', (a,b,d,side,orders) => {
    const html = print('exercise-meeting-position-1','en',{'parameter:a':a,'parameter:b':b,'parameter:d':d})
    expect(html).toContain('data-road-middle="' + side + '"')
    const [first,second] = [...html.matchAll(/class="paper-road-shaft" style="([^"]+)"/gu)].map(match => match[1])
    const width = (style: string) => Number(style.match(/--road-width:([\d.]+)%/u)?.[1])
    const solo = Number(first.match(/--solo-section:([\d.]+)%/u)?.[1])
    const firstSolo = width(first) * solo / 100
    const firstShared = width(first) - firstSolo
    const secondShared = width(second)
    const cmp = (left:number,right:number) => Math.sign(Math.round((left - right)*1e7))
    expect([cmp(firstShared,secondShared),cmp(firstSolo,firstShared),cmp(firstSolo,secondShared)]).toEqual(orders)
  })

  it('puts both opposing car speeds directly below their matching arrows', () => {
    const html = print('exercise-opposing-cars','en')
    const arrows = [...html.matchAll(/class="paper-road-shaft" style="([^"]+)"/gu)].map(match => match[1])
    const labels = [...html.matchAll(/data-arrow-label="" style="([^"]+)"/gu)].map(match => match[1])
    expect(arrows).toHaveLength(2)
    expect(arrows[0]).not.toBe(arrows[1])
    expect(labels).toEqual(arrows)
  })

  it('draws both full trips in the station-to-mill story and leaves the route length unstated', () => {
    const html = print('road-courier-rider-duration','en')
    expect(html).toContain('data-road-middle="near-end"')
    expect(html).toContain('translateX(30%)')
    expect(html).toContain('Direction Station → Mill')
    expect(html).toContain('Direction Mill → Station')
    expect(html).toContain('The driver arrives 4 h earlier')
    expect(html).not.toContain('100 km')
  })

  it.each(['exercise-meeting-speed-1','exercise-meeting-speed-2'])('uses exact fractional lengths to place the meeting in %s', id => {
    for (const [fraction,placement] of [['7/5','near-start'], ['7/6','halfway'], ['7/8','near-end']] as const) {
      const html = print(id,'en',{'parameter:d':'7/3','parameter:s':fraction})
      expect(html).toContain('data-road-middle="' + placement + '"')
      expect(html).toContain('Meeting–B · ' + fraction + ' km')
      expect(html).toContain('A–Meeting · ? km')
    }
  })

  it.each(['road-walking-gap','exercise-walking-gap'])('shows only the known gap when %s asks for elapsed time', id => {
    const html = print(id,'en')
    expect(html).toContain('paper-road-break')
    expect(html).not.toContain('data-road-span="0:1"')
    expect(html).toContain('data-road-span="1:2"')
    expect(html).toContain('data-direction="right"')
    expect(html).not.toContain('data-road-middle')
  })

  it('does not borrow a catalog interpretation for an edited approach', () => {
    const doc = source('exercise-meeting-speed-1')
    doc.lesson.scene.actors[1].initial = '1'
    const condition = resolveStatement(doc).text
    const premises = readPrintPremises(doc.lesson,condition,doc.statement)
    expect(premises?.catalogId).toBeUndefined()
    expect(renderToStaticMarkup(<RoadEncounterTeachingDiagram lesson={doc.lesson} language="ru" premises={premises!}/>)).toBe('')
  })
})
