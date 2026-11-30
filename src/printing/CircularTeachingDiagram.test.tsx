import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { displayDocument } from '../content/builtinLocale'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { setClockStart } from '../domain/clock'
import { withAppLocale, type AppLocale } from '../i18n/locale'
import { varyLesson } from '../variants/sources'
import { CircularTeachingDiagram } from './CircularTeachingDiagram'
import { readPrintPremises } from './printPremises'

const cyclic = catalog.filter(lesson => lesson.scene.environment === 'ring' || lesson.scene.environment === 'clock')

function figure(id: string, language: AppLocale, edits?: Record<string, string>, detached = false) {
  return withAppLocale(language, () => {
    const original = cyclic.find(lesson => lesson.id === id)!
    const document = builtinDocument(edits ? varyLesson(original, Object.fromEntries(Object.entries(edits).map(([id,value]) => ['parameter:' + id, value]))) : structuredClone(original))
    if (detached) document.lesson.id = 'detached-test-lesson'
    const localized = displayDocument(document)
    const { lesson, statement } = localized
    const text = resolveStatement(localized).text
    const premises = readPrintPremises(lesson, text, statement, id)
    expect(premises).toBeDefined()
    for (const parameter of lesson.parameters.filter(parameter => !parameter.given)) {
      Object.defineProperty(parameter, 'value', { get() { throw Error('Private sample reached the printed diagram') } })
    }
    return renderToStaticMarkup(<CircularTeachingDiagram lesson={lesson} language={language} premises={premises!}/>)
  })
}

describe('printed diagrams for rings and clocks', () => {
  it.each(cyclic.flatMap(({id}) => [[id,'ru'],[id,'en']] as const))('draws the verified condition for %s in %s', (id,language) => {
    const markup = figure(id, language)
    expect(markup).toContain('teaching-diagram')
    if (language === 'en') expect(markup).not.toMatch(/[А-Яа-яЁё]/u)
  })

  it('attaches the named directed arc to the given dimensions, even when the lap length changes', () => {
    const quarter = figure('track-lap','ru',{'lap-length':'14','half-lap':'3.5'})
    const half = figure('track-lap','ru',{'lap-length':'7','half-lap':'3.5'})
    expect(quarter).toContain('А → Б')
    expect(quarter).toContain('7/2 км')
    expect(quarter).toMatch(/data-point="Б"><circle cx="30" cy="-1\.8\d+e-15"/u)
    expect(half).toMatch(/data-point="Б"><circle cx="3\.6\d+e-15" cy="30"/u)
  })

  it('prints numbered pursuit starts, the bound directed gap, and the disclosed signed-speed magnitudes', () => {
    const pursuit = figure('ege-ring-pursuit-01','en',{gap:'45',firstSpeed:'120',secondSpeed:'75'},true)
    expect(pursuit).toContain('data-point="1"')
    expect(pursuit).toContain('data-point="2"')
    expect(pursuit).toContain('Arc 1 → 2')
    expect(pursuit).toContain('45 m')
    expect(pursuit).toContain('75 m/min')
    const opposite = figure('ring-repeated-meetings','ru')
    expect(opposite).toContain('data-point="Старт"')
    expect(opposite).toContain('150 м/мин')
    expect(opposite).toContain('100 м/мин')
    expect(opposite).toContain('Время — от старта. Встречи — строго после 3 мин.')
  })

  it('places the stated intervals on the separate start and pass events without labeling unknown positions', () => {
    const markup = figure('ege-ring-observed-overtakes-01','en',{delayMinutes:'2',firstOvertakeMinutes:'2',nextOvertakeMinutes:'3'},true)
    expect(markup.match(/ctd-event-label">[^<]+/gu)).toEqual([
      'ctd-event-label">Start 1','ctd-event-label">Start 2','ctd-event-label">First pass','ctd-event-label">Second pass',
    ])
    expect(markup.match(/ctd-event-time"><strong>[^<]+<\/strong> [^<]+/gu)).toEqual([
      'ctd-event-time"><strong>2 min</strong> after Start 1',
      'ctd-event-time"><strong>2 min</strong> after Start 2',
      'ctd-event-time"><strong>3 min</strong> after first pass',
    ])
    expect(markup).toContain('the second gains 1 lap (480 m)')
    expect(markup).not.toContain('data-point=')
  })

  it('ties each given race duration to its event pair without marking the first finish time', () => {
    const markup = figure('ring-finish-gap','en',{overtake:'5',gap:'10'})
    expect(markup).toContain('ctd-event-label">First pass</span><p class="ctd-event-time"><strong>5 min</strong> from start')
    expect(markup).toContain('ctd-event-label">Blue finish</span></li>')
    expect(markup).toContain('ctd-event-label">Green finish</span><p class="ctd-event-time"><strong>10 min</strong> after blue finish')
  })

  it('keeps the requested coincidence time out of the picture and renders both distinct hands at 8:00', () => {
    const markup = figure('exercise-clock-coincidences-1','en')
    expect(markup).toContain('Clock face showing 8:00')
    expect(markup).toContain('rotate(240)" class="ctd-hour"')
    expect(markup).toContain('rotate(0)" class="ctd-minute"')
    expect(markup).not.toContain('240 min')
    expect(figure('exercise-clock-coincidences-2','ru',{n:'6'},true)).toContain('На часах 3:00')
    const lesson = structuredClone(cyclic.find(lesson => lesson.id === 'clock-hands')!)
    expect(setClockStart(lesson,'3:01')).toBe(true)
    const text = resolveStatement({lesson}).text
    const premises = readPrintPremises(lesson,text)!
    const variant = renderToStaticMarkup(<CircularTeachingDiagram lesson={lesson} premises={premises} language="ru"/>)
    expect(variant).toContain('rotate(90.5)" class="ctd-hour"')
    expect(variant).toContain('От отметки 3 на 0,5°')
  })

  it('offers D position hypotheses without revealing station order or circumference', () => {
    const markup = figure('exercise-petrol-stations','en',{AB:'25',AC:'20',CD:'12.5',DA:'17.5'},true)
    expect(markup).toContain('Could D lie on the highlighted shorter arc AC or on the other arc?')
    expect(markup).toContain('Can you determine the lap length? What does AB tell you about the location of B and the shorter arc BC?')
    expect(figure('exercise-petrol-stations','ru')).toContain('Можно ли определить длину кольца?')
    expect(markup.match(/data-point="D\?" data-candidate="true"/gu)).toHaveLength(2)
    for (const pair of ['AB','AC','CD','DA']) expect(markup).toContain('<dt>' + pair + '</dt>')
    expect(markup).toContain('25/2 km')
    expect(markup).not.toMatch(/data-point="B"|Lap length|50 km|>BC<|>5 km<\/dd>/u)
  })

  it('prints the generated station observations without drawing the inferred layout', () => {
    const lesson = structuredClone(cyclic.find(item => item.id === 'exercise-petrol-stations')!)
    const condition = resolveStatement({lesson}).text
    const premises = readPrintPremises(lesson,condition)!
    expect(premises.automatic).toBe(true)
    const markup = renderToStaticMarkup(<CircularTeachingDiagram lesson={lesson} premises={premises} language="ru"/>)
    expect(markup).toContain('Кратчайшие расстояния по кольцу')
    expect(markup).toContain('<dt>DA</dt><dd>35 км</dd>')
    expect(markup.match(/data-point="D\?" data-candidate="true"/gu)).toHaveLength(2)
    expect(markup).not.toMatch(/data-point="B"|100 км|65 км/u)
  })
})
