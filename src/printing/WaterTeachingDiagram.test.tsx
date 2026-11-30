import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { displayDocument, displayLesson, documentForIndependentCopy } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { validateLesson } from '../domain/validation'
import { type AppLocale, withAppLocale } from '../i18n/locale'
import { openVariantDocument } from '../library/storage'
import { runVariants } from '../variants/engine'
import { varyLesson } from '../variants/sources'
import { readPrintPremises } from './printPremises'
import { WaterTeachingDiagram } from './WaterTeachingDiagram'

const source = (id: string) => structuredClone(catalog.find(lesson => lesson.id === id)!)
const water = catalog.filter(lesson => ['river','lake'].includes(lesson.scene.environment))

function render(id: string, language: AppLocale = 'en') {
  return withAppLocale(language, () => {
    const doc = displayDocument(builtinDocument(source(id)))
    const statement = resolveStatement(doc).text
    const premises = readPrintPremises(doc.lesson,statement)!
    return renderToStaticMarkup(<WaterTeachingDiagram lesson={doc.lesson} premises={premises} language={language}/>)
  })
}

describe('printed water figures', () => {
  it.each(['ru','en'] as const)('provides a purpose-specific figure for every water source except the recorded readings in %s', language => {
    for (const lesson of water) {
      const output = render(lesson.id,language)
      if (lesson.id === 'lake-crossing') expect(output).toBe('')
      else expect(output, lesson.id).toContain('data-water-diagram=')
    }
  })

  it('ties the watch of a raft to the delayed departure and the return event', () => {
    const output = render('fipi-mr2026-profile-10.8')
    expect(output).toContain('data-shared-end="true"')
    expect(output).toContain('Boat returns')
    expect(output).toContain('Distance 92 km')
    expect(output).toContain('Delay 3 h')
    expect(output).toContain('192 km')
    expect(output).toContain('Time · not to scale')
    expect(output).toMatch(/data-phase="moving"><ol class="water-teaching__sequence"><li><span>Outward<\/span><\/li>.*<span>Return<\/span>/u)
  })

  it('places the river stop at the named destination between the opposing arrows', () => {
    expect(render('river-pier-return')).toMatch(
      /data-direction="1"><div data-slot="whole">Outward.*water-teaching__turn-pause" data-side="right">Island · Stop 15 min.*data-direction="-1"><div data-slot="whole">Return/u,
    )
  })

  it('puts both starts and the given observation on the same clock without computing a travel duration', () => withAppLocale('ru', () => {
    const native = source('river-raft-gap')
    const lesson = displayLesson(varyLesson(native,{'parameter:delay':'15','parameter:reading':'1/2'}))
    const condition = resolveStatement({lesson}).text
    const premises = readPrintPremises(lesson,condition,undefined,native.id)!
    const diagram = renderToStaticMarkup(<WaterTeachingDiagram lesson={lesson} premises={premises} language="ru"/>)
    expect(diagram).toMatch(/От отправления плота.*Старт плота <strong>0 мин.*Старт катера <strong>15 мин.*Замер расстояния <strong>0,5 ч/u)
    expect(diagram).not.toContain('Время хода катера')
  }))

  it('recognizes delay and origin from native scene statements and keeps the stop at its given time', () => {
    expect(render('river-raft-meeting')).toContain('leaves after 20 min')
    const throughOrigin = render('river-turn')
    expect(throughOrigin).toContain('x = 0')
    expect(throughOrigin).toContain('data-through-origin="true"')
    const pause = render('lake-return-stop')
    expect(pause).toContain('B · Wait until 55 min after departure')
    expect(pause).not.toContain('data-through-origin')
    expect(pause).not.toContain('70 min')
  })

  it.each(['ru','en'] as const)('preserves the buoy and return time on a detached checked card in %s', async language => {
    const native = builtinDocument(source('lake-paddling-distance'))
    const result = await withAppLocale(language, () =>
      runVariants(native,{kind:'teacher',values:{'landmark:buoy:at':'11/2'}}))
    expect(result.added).toHaveLength(1)
    const [row] = result.added
    withAppLocale(language, () => {
      const view = documentForIndependentCopy({...native,lesson:row.lesson})
      const independent = openVariantDocument(view,view.lesson)
      const condition = resolveStatement(independent).text
      const premises = readPrintPremises(independent.lesson,condition)!
      expect(premises.automatic).toBe(true)
      expect(premises.catalogId).toBeUndefined()
      const output = renderToStaticMarkup(<WaterTeachingDiagram lesson={independent.lesson} premises={premises} language={language}/>)
      expect(output).toContain('data-water-diagram="return-trip"')
      expect(output).toContain(language === 'ru' ? '11/2 км' : '11/2 km')
      expect(output).toContain(language === 'ru' ? 'Буй · Стоянка до 75 мин' : 'Buoy · Wait until 75 min')
    })
  })

  it('keeps signed readings on a westbound route and requires a reachable scheduled stop', () => withAppLocale('en', () => {
    const lesson = displayLesson(source('lake-paddling-distance'))
    lesson.id = 'westbound-lake'
    const [boat] = lesson.scene.actors
    boat.initial = '0'
    boat.stages[0].rate = {op:'sub',left:'0',right:{param:'outbound'}}
    boat.stages[2].rate = {param:'inbound'}
    lesson.scene.landmarks.find(m => m.id === 'base')!.at = '0'
    lesson.scene.landmarks.find(m => m.id === 'buoy')!.at = '-4'
    const renderCurrent = () => {
      const premises = readPrintPremises(lesson,resolveStatement({lesson}).text)!
      return renderToStaticMarkup(<WaterTeachingDiagram lesson={lesson} premises={premises} language="en"/>)
    }
    const output = renderCurrent()
    expect(output).toMatch(/Buoy<\/strong><span>[−-]4 km.*Boathouse<\/strong><span>0 km/u)
    expect(output).toMatch(/data-direction="-1"><div data-slot="whole">Outward · 9 km\/h/u)
    expect(output).toMatch(/water-teaching__turn-pause" data-side="left">Buoy · Wait until 75 min/u)
    expect(output).not.toContain('problem-schematic__span')
    lesson.parameters.find(p => p.id === 'restart')!.value = '20'
    expect(renderCurrent()).toBe('')
  }))

  it.each([{min:'1'}, {min:'4',max:'4'}])('checks no sample coordinate when only a bound establishes direction', domain => withAppLocale('en', () => {
    const lesson = displayLesson(source('lake-paddling-distance'))
    lesson.id = 'lake-with-hidden-home'
    const home = {id:'home-position',label:'Boathouse coordinate',unit:'km',value:'4',given:false,domain}
    lesson.parameters.push(home)
    const [boat] = lesson.scene.actors
    boat.initial = {param:home.id}
    boat.stages[0].rate = {op:'sub',left:'0',right:{param:'outbound'}}
    boat.stages[2].rate = {param:'inbound'}
    lesson.scene.landmarks.find(m => m.id === 'base')!.at = boat.initial
    lesson.scene.landmarks.find(m => m.id === 'buoy')!.at = '0'
    validateLesson(lesson)
    Object.defineProperty(home,'value',{get: () => {throw new Error('A private coordinate reached a printed figure')}})
    const condition = resolveStatement({lesson}).text
    const premises = readPrintPremises(lesson,condition)!
    expect(premises.automatic).toBe(true)
    expect(renderToStaticMarkup(<WaterTeachingDiagram lesson={lesson} premises={premises} language="en"/>)).toBe('')
  }))

  it('matches a simultaneous-arrival variant by checked provenance without using the solution', () => withAppLocale('en', () => {
    const native = source('practice-route-river-first')
    const lesson = displayLesson(varyLesson(native, {'parameter:distance':'54','parameter:delay':'90'}))
    lesson.id = 'variant-moved'
    for (const parameter of lesson.parameters.filter(p => !p.given))
      Object.defineProperty(parameter,'value',{get: () => {throw new Error('A private value reached a printed figure')}})
    const statement = displayDocument(builtinDocument(native)).statement
    const condition = resolveStatement({lesson,statement}).text
    const premises = readPrintPremises(lesson,condition,statement,native.id)!
    const output = renderToStaticMarkup(<WaterTeachingDiagram lesson={lesson} premises={premises} language="en"/>)
    expect(output).toContain('data-water-diagram="same-arrival"')
    expect(output).toContain('54 km')
    expect(output).toContain('Delay 90 min')
    expect(output).toContain('Beacon')
    expect(output).not.toContain('72 km')
  }))

  it.each([
    ['practice-route-river-first','Pines → Beacon · 72 km'],
    ['practice-route-river-second','Pines → Beacon · 100 km'],
    ['exercise-ships-arrive-first-1','420 km'],
    ['exercise-ships-arrive-first-2','323 km'],
    ['exercise-ships-arrive-second-1','110 km'],
    ['exercise-ships-arrive-second-2','342 km'],
  ])('keeps the shared route of %s out of the time diagram', (id, route) => {
    const output = render(id)
    const [shared, timing] = output.split('class="water-teaching__timeline"')
    expect(shared).toContain('Shared route</strong> · ' + route)
    expect(timing).toContain('Time · not to scale · First departure')
    expect(timing).toContain('Simultaneous arrival')
    expect(timing.match(/data-phase="moving">Under way/gu)).toHaveLength(2)
    expect(timing).not.toMatch(/Pines|Beacon/u)
    expect(timing).not.toContain(route.split(' · ').at(-1))
  })

  it.each([
    ['practice-route-lake-service', '84 km', '60 min'],
    ['exercise-hydrofoil', '40 km', '36 min'],
  ])('separates the shared route and the duration difference in %s', (id, distance, difference) => {
    const output = render(id)
    const [route,timing] = output.split('class="water-teaching__timeline"')
    expect(route).toContain('Shared route')
    expect(route).toContain(distance)
    expect(timing).toContain('Start of each trip')
    expect(timing.match(/data-phase="moving">Under way/gu)).toHaveLength(2)
    expect(timing).toContain('data-phase="gap">Difference ' + difference)
    expect(timing).not.toContain(distance)
  })

  it('does not show a zero current arrow or a route against a known shore direction', () => withAppLocale('en', () => {
    const diagram = (flow: string) => {
      const edited = source('river-turn')
      edited.parameters.find(parameter => parameter.id === 'flow')!.value = flow
      const lesson = displayLesson(edited)
      const statement = resolveStatement({lesson}).text
      const premises = readPrintPremises(lesson,statement)!
      expect(premises.catalogId).toBe('river-turn')
      return renderToStaticMarkup(<WaterTeachingDiagram lesson={lesson} premises={premises} language="en"/>)
    }
    expect(diagram('0')).toContain('data-water-diagram="return-trip"')
    expect(diagram('0')).not.toContain('0 km/h')
    expect(diagram('-20')).toBe('')
  }))

  it('shows the bow-to-stern gaps at the right ends of the ships in both snapshots', () => {
    const output = render('sea-cargo-overtaking')
    expect(output).toMatch(/Wave.*Wave bow to Beacon stern.*180 m.*Beacon/u)
    expect(output).toMatch(/Beacon.*Wave stern to Beacon bow.*220 m.*Wave/u)
    expect(output).not.toContain('640 m')
  })
})
