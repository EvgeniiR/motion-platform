import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import type { Lesson } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { resolveScene } from '../solver/sceneInference'
import Views from '../timeline/Views'
import { StockPlate } from '../scene/StockPlate'
import { LinearPlate } from '../scene/LinearPlate'
import { statedReadings } from '../scene/statedReadings'
import { solve } from '../solver/solve'
import { presentScene } from './scenePresentation'
import { SceneBasis } from './SceneBasis'

function lesson(id: string): Lesson {
  return structuredClone(catalog.find(item => item.id === id)!)
}

describe('classroom playback from proved facts', () => {
  it('separates a route sign from its undisclosed expression and retains the stated coordinates', () => {
    const source = lesson('road-training-two-meetings')
    const {lesson: display, simulation} = presentScene(source, resolveScene(source), false)
    const props = {lesson:display, simulation, frame:simulation.stateAt(0), schematic:true, width:500, unit:'км'}
    const givens = statedReadings(source, simulation)
    const hidden = renderToStaticMarkup(<LinearPlate {...props} givens={givens}/>)
    expect(hidden).toContain('>План · встреча</text>')
    expect(hidden).toContain('>Тренировка · встреча</text>')
    expect(hidden).toContain('>Сад · 0 км</text>')
    expect(hidden).toContain('>Причал · 90 км</text>')
    expect(hidden).not.toContain('>План · встреча · 34 км</text>')
    expect(hidden).not.toContain('>Тренировка · встреча · 48 км</text>')
    expect(givens.mark('alternate-meeting')).toMatchObject({
      text:'(2 · («Скорость Оли на тренировке» + 1)) км', compact:undefined,
    })
    const revealed = renderToStaticMarkup(<LinearPlate {...props}/>)
    expect(revealed).toContain('>План · встреча · 34 км</text>')
    expect(revealed).toContain('>Тренировка · встреча · 48 км</text>')
  })

  it('leaves a direct short symbol in its original unit on the route sign', () => {
    const source = lesson('cyclist-pursuit')
    const position = source.parameters.find(parameter => parameter.id === 'marker-m')!
    Object.assign(position, { label:'x₀', unit:'m', given:false })
    Object.defineProperty(position, 'value', {get() {throw Error('Private coordinate accessed')}})
    const display = lesson('cyclist-pursuit')
    const {lesson: numeric, simulation} = presentScene(display, resolveScene(display), false)
    const props = {lesson:numeric, simulation, frame:simulation.stateAt(0), schematic:true, width:500, unit:'км'}
    const hidden = renderToStaticMarkup(<LinearPlate {...props} givens={statedReadings(source, simulation)}/>)
    expect(hidden).toContain('>М · x₀ м</text>')
    expect(hidden).not.toContain('>М · 6 км</text>')
  })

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

  it('uses regular volume ticks when the tank capacity is inferred', () => {
    const source = lesson('tank-valves')
    const capacity = source.parameters.find(p => p.id === 'tank-volume')!
    capacity.given = false
    source.relations = [{id:'capacity',left:{op:'mul',left:'2',right:{param:capacity.id}},right:'346',unit:'L'}]
    const view = presentScene(source,resolveScene(source),false)
    expect(view.simulation.extent.toString()).toBe('173')
    const props = {lesson:view.lesson,simulation:view.simulation,frame:view.simulation.stateAt(0),schematic:true,width:500,unit:'л'}
    const hidden = renderToStaticMarkup(<StockPlate {...props} givens={statedReadings(source,view.simulation)}/>)
    expect(hidden).toContain('>150</text>')
    expect(hidden).not.toContain('>173</text>')
    expect(renderToStaticMarkup(<StockPlate {...props}/>)).toContain('>173</text>')
  })

  it('shows exact measured progress for a single job in both interface languages', () => {
    const source = lesson('inverse-shared-order')
    const view = presentScene(source, resolveScene(source), false)
    const start = view.simulation.stateAt(0)
    const props = {lesson:view.lesson, simulation:view.simulation, schematic:true, width:500, unit:'job'}
    const frame = {...start, stock:view.simulation.extent.div(5)}
    expect(renderToStaticMarkup(<StockPlate {...props} frame={start}/>)).toContain('0 из 1')
    expect(renderToStaticMarkup(<StockPlate {...props} frame={frame}/>)).toContain('>1/5 из 1</text>')
    expect(withAppLocale('en', () => renderToStaticMarkup(<StockPlate {...props} frame={frame}/>))).toContain('>1/5 of 1</text>')
  })

  it('draws a proved distance only when the selected pair matches the disclosed scene', () => {
    const source = lesson('lake-crossing')
    const stationary = {name:'У берега', glyph:'boat' as const, color:'#123456', stages:[]}
    source.scene.actors.unshift({...stationary,id:'third',initial:'8'})
    source.scene.actors.push({...stationary,id:'anchor',initial:'-2'})
    source.question = {kind:'separation',firstId:'anchor',secondId:'boat',minutes:'30'}
    const moment = solve(source).moment!
    expect(moment.separation).toEqual({firstId:'anchor',secondId:'boat',distance:'9'})
    const {lesson: display, simulation} = presentScene(source,resolveScene(source),false)
    const props = {lesson:display, simulation, frame:simulation.stateAt(30), schematic:true, width:500, unit:'км', proofMoment:moment}
    const dimension = 'data-proof-distance="9"'
    expect(renderToStaticMarkup(<LinearPlate {...props}/>)).toContain(dimension)
    expect(renderToStaticMarkup(<LinearPlate {...props} givens={statedReadings(source,simulation)}/>)).not.toContain(dimension)
    const wrongPair = {...moment,separation:{...moment.separation!,firstId:'third'}}
    expect(renderToStaticMarkup(<LinearPlate {...props} proofMoment={wrongPair}/>)).not.toContain('data-proof-distance')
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
    const html = renderToStaticMarkup(<Views lesson={display.lesson} mode="table" referenceActorId="first" simulation={display.simulation}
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
