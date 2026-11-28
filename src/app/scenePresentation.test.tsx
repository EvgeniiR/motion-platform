import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import type { Lesson } from '../domain/model'
import { resolveScene } from '../solver/sceneInference'
import Views from '../timeline/Views'
import { presentScene } from './scenePresentation'
import { SceneBasis } from './SceneBasis'

function lesson(id: string): Lesson {
  return structuredClone(catalog.find(item => item.id === id)!)
}

describe('classroom playback from proved facts', () => {
  it('opens the inferred train without replacing its private sample or revealing the answer', () => {
    const source = lesson('train-length-observation')
    const original = structuredClone(source)
    const proof = resolveScene(source)
    const display = presentScene(source, proof, false)
    expect(display.basis).toBe('absolute')
    expect(display.simulation.stateAt('3/4').actors[0].leftEnd?.toString()).toBe('450')
    const trial = presentScene(source, proof, true)
    expect(trial.basis).toBe('trial')
    expect(trial.simulation.stateAt('3/4').actors[0].leftEnd?.toString()).toBe('495')
    const html = renderToStaticMarkup(<SceneBasis lesson={source} proof={proof} trial={false} toggle={() => {}}/>)
    expect(html).toContain('Сцена рассчитана по условию')
    expect(html).not.toContain('225')
    expect(source).toEqual(original)
  })

  it('uses the reference participant and describes the measured ring coordinate in their frame', () => {
    const source = lesson('ring-repeated-meetings')
    source.parameters = [{ id: 'v', label: 'v', unit: 'm/min', given: false, value: '381' }]
    source.scene.actors[0].stages[0].rate = { param: 'v' }
    source.scene.actors[1].stages[0].rate = { op: 'add', left: { param: 'v' }, right: '12' }
    const display = presentScene(source, resolveScene(source), false)
    expect(display.basis).toBe('relative')
    expect(display.lesson.scene.landmarks).toEqual([])
    const frame = display.simulation.stateAt('3/2')
    expect(frame.actors.map(actor => actor.position.toString())).toEqual(['0','18'])
    const html = renderToStaticMarkup(<Views lesson={display.lesson} mode="table" relative simulation={display.simulation}
      frame={frame} onSeek={() => {}}/>)
    expect(html).toContain('Относительная развёрнутая координата')
    expect(html).not.toContain('Задать ячейку как дано')
    expect(html).not.toContain('381')
  })

  it('keeps authored times available without evaluating a guessed trajectory', () => {
    const source = lesson('train-length-observation')
    const proof = {kind: 'underdetermined' as const, reason: 'Для длины допустимы разные значения.'}
    for (const p of source.parameters) if (!p.given) {
      Object.defineProperty(p, 'value', { get() { throw new Error('Private sample accessed') } })
    }
    const display = presentScene(source, proof, false)
    expect(display.simulation.stateAt('3/4').actors).toEqual([])
    const html = renderToStaticMarkup(<Views lesson={source} mode="table" showMeasurements={false}
      simulation={display.simulation} frame={display.simulation.stateAt('3/4')} onSeek={() => {}}/>)
    expect(html).toContain('450')
    expect(html).toContain('Данные из условия')
  })
})

it('puts the worked solution action beside the statement and keeps the answer folded', async () => {
  const { Workspace } = await import('./Workspace')
  const source = lesson('train-length-observation')
  const ignore = () => {}
  const html = renderToStaticMarkup(<Workspace doc={{version:2, lesson:source, notes:[]}} paused={false}
    editSource={ignore} editActor={ignore} editStatement={ignore} editValues={ignore} changeLesson={ignore}
    changeNotes={ignore} changeObservations={ignore} notify={ignore}/>)
  expect(html).toContain('data-scene-basis="absolute"')
  expect(html.indexOf('Разобрать задачу')).toBeGreaterThan(0)
  expect(html.indexOf('Разобрать задачу')).toBeLessThan(html.indexOf('data-testid="statement"'))
  expect(html).not.toContain('data-testid="solver-answer"')
})
