import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { displayDocument } from '../content/builtinLocale'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { compileScene } from '../domain/simulation'
import { withoutSceneArtwork } from '../domain/sceneArtwork'
import { withAppLocale } from '../i18n/locale'
import { isOriginalBuiltin, isOriginalBuiltinCondition } from '../library/builtinLinks'
import { serializeLessonDocument } from '../library/storage'
import { ProblemSchematic } from '../printing/ProblemSchematic'
import { createTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { variantBasis } from '../variants/model'
import { resolveScene } from '../solver/sceneInference'
import { actorArtworkAt } from './actorArtworkAt'
import { LinearPlate } from './LinearPlate'
import { statedReadings } from './statedReadings'

function lesson(id: string) {
  return catalog.find(item => item.id === id)!
}

describe('catalogue artwork', () => {
  it.each(['fipi-mr2026-basic-20.1', 'exercise-sea-flight'])('switches from yacht to plane on the exact return stage of %s', id => {
    const source = lesson(id)
    const simulation = compileScene(source)
    const [actor] = source.scene.actors
    const turn = simulation.events.find(event => event.stageId === actor.stages[1].id)!.time
    expect(actorArtworkAt(actor, simulation.events, turn.sub('1/60'))).toBe('yacht')
    expect(actorArtworkAt(actor, simulation.events, turn)).toBe('airplane')
    const art = renderToStaticMarkup(<LinearPlate lesson={source} simulation={simulation} frame={simulation.stateAt(turn)}
      width={720} unit="km" schematic={false}/>)
    expect(art).toContain('data-figure="airplane"')
    expect(art).not.toContain('data-water-motion=')
    expect(art).not.toContain('data-shore-direction=')
    const schematic = renderToStaticMarkup(<LinearPlate lesson={source} simulation={simulation} frame={simulation.stateAt(turn)}
      width={720} unit="km" schematic/>)
    expect(schematic).not.toContain('data-water-motion=')
    expect(schematic).not.toContain('data-shore-direction=')
  })

  it.each(['exercise-motorcycle-stop','exercise-meeting-appointment'])('marks just the stated en-route stop in %s', id => {
    const source = lesson(id)
    const actor = source.scene.actors[1]
    const route = {...source, scene:{...source.scene, actors:[actor]}}
    const simulation = compileScene(route)
    const [,start,resume] = simulation.events.map(event => event.time)
    const givens = statedReadings(route,simulation)
    for (const schematic of [false,true]) {
      const draw = (time:Parameters<typeof simulation.stateAt>[0]) => renderToStaticMarkup(<LinearPlate
        lesson={route} simulation={simulation} frame={simulation.stateAt(time)} givens={givens}
        width={360} unit="km" schematic={schematic}/>)
      for (const time of [0,start.sub('1/60'),resume,simulation.duration]) {
        expect(draw(time)).not.toContain('data-route-stop=')
      }
      for (const time of [start,resume.sub('1/60')]) {
        expect(withAppLocale('en', () => draw(time))).toContain('>Stopped</text>')
      }
    }
  })

  it('keeps the motor circuit in the ordinarily opened relative motorcycle scene', () => {
    const shown = resolveScene(lesson('exercise-relative-lap'))
    expect(shown.kind).toBe('relative')
    if (shown.kind !== 'relative') throw new Error('The relative scene is unavailable')
    expect(shown.lesson.scene.artwork).toBe('motorCircuit')
    expect(shown.lesson.scene.actors.map(actor => actor.artwork)).toEqual(['motorcycle','motorcycle'])
  })

  it('preserves artwork in files and public copies, and verifies earlier copies of the condition', () => {
    const source = lesson('fipi-mr2026-basic-20.1')
    const doc = builtinDocument(source)
    const earlier = {...doc, lesson:withoutSceneArtwork(source)}
    const file = serializeLessonDocument(doc)
    const explicit = Object.fromEntries(source.parameters.filter(p => !p.given).map(p => [p.id,p.value]))
    const publicCopy = openTaskCopy(createTaskSnapshot(file,{publicIllustrations:explicit}))
    expect(publicCopy.lesson.scene.artwork).toBe('sea')
    expect(publicCopy.lesson.scene.actors[0].stages[1].artwork).toBe('airplane')
    expect(isOriginalBuiltinCondition(earlier,catalog)).toBe(true)
    expect(variantBasis(earlier)).toBe(variantBasis(doc))
    expect(isOriginalBuiltin(earlier,catalog)).toBe(false)
  })

  it.each(['ru','en'] as const)('prints the stated kind of railway structure in %s', locale => {
    withAppLocale(locale, () => {
      const expected = new Map([
        ['ege-rail-passage-01','signal'], ['ege-rail-passage-02','viaduct'], ['ege-rail-passage-03','gallery'],
        ['ege-rail-passage-04','platform'], ['ege-rail-passage-05','tunnel'], ['ege-rail-two-crossings-03','measurementZone'],
        ['exercise-train-wood','woods'],
      ])
      for (const source of catalog.filter(item => item.scene.environment === 'rail')) {
        const doc = displayDocument(builtinDocument(source))
        const html = renderToStaticMarkup(<ProblemSchematic lesson={doc.lesson} verifiedStatement={doc.statement} statement={resolveStatement(doc).text}/>)
        const kind = expected.get(source.id)
        if (kind) expect(html, source.id).toContain(`data-track-drawing="${kind}"`)
        if (!source.scene.landmarks.some(mark => mark.role === 'bridgeStart')) {
          expect(html, source.id).not.toContain('data-track-drawing="bridge"')
        }
      }
    })
  })
})
