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
import { varyLesson } from '../variants/sources'
import { extendCalculatedWindow, presentScene } from './scenePresentation'
import { statedReadingReferences } from '../scene/calculatedReadings'
import { SceneBasis } from './SceneBasis'

function lesson(id: string): Lesson {
  return structuredClone(catalog.find(item => item.id === id)!)
}

describe('classroom playback from proved facts', () => {
  it('uses an ordinary exploration window when an inherited duration is the unstated completion time', () => {
    const source = lesson('ege-work-pairs-01')
    source.id = 'previously-saved-copy'
    const proof = extendCalculatedWindow(source, resolveScene(source))
    const display = presentScene(source, proof, false)
    expect(source.scene.duration).toBe('576')
    expect(display.simulation.duration.toString()).toBe('600')
    expect(display.simulation.stateAt(576).stock?.toString()).toBe('1')
    expect(solve(source).answerKey).toBe('576')
    source.observations = [{id:'known',quantity:{kind:'stock'},minutes:'576',value:'1'}]
    expect(presentScene(source, extendCalculatedWindow(source, resolveScene(source)), false).simulation.duration.toString()).toBe('576')
  })

  it('keeps a calculated coordinate when an authored condition explicitly gives it', () => {
    const source = lesson('ege-road-average-time-02')
    const {simulation} = presentScene(source, resolveScene(source), false)
    const references = statedReadingReferences({version:1,nodes:[{id:'reference',kind:'reference',
      reference:{kind:'landmark',markId:'end-1',field:'coordinate'}}]})
    const stated = statedReadings(source, simulation, undefined, true, undefined, references)
    expect(stated.calculatedMarks).toEqual(new Set(['end-2']))
    expect(stated.marks.find(mark => mark.id === 'end-1')?.value.toString()).toBe('36')
  })

  it.each([
    ['fipi-mr2026-profile-10.3', 'stopFraction', 'Доля пути до остановки'],
    ['exercise-bike-return', 'fraction', 'Место остановки в долях пути'],
    ['exercise-split-speed', 'span', 'Длина пути для построения'],
    ['exercise-split-speed-threshold', 'span', 'Длина пути для построения'],
  ])('names the free scene input in %s when the answer is determined', (id, parameterId, label) => {
    const source = lesson(id)
    const proof = resolveScene(source)
    expect(proof).toMatchObject({kind:'underdetermined',determinedAnswer:{varyingParameters:[parameterId]}})
    const html = withAppLocale('ru', () => renderToStaticMarkup(<SceneBasis lesson={source} proof={proof} trial={false} toggle={() => {}}/>))
    expect(html).toContain('Условие определяет ответ задачи')
    expect(html).toContain(label)
    expect(html).not.toContain('несколько скоростей')
  })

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
    expect(display.lesson.scene.landmarks.map(mark => mark.id)).toEqual(['entry'])
    const readings = statedReadings(source, display.simulation)
    expect(readings.marks.map(mark => mark.id)).toEqual(['entry'])
    expect(readings.mark('exit')).toBeUndefined()
    const trial = presentScene(source, proof, true)
    expect(trial.basis).toBe('trial')
    expect(trial.lesson.scene.landmarks.map(mark => mark.id)).toEqual(['entry'])
    expect(trial.simulation.stateAt('3/4').actors[0].leftEnd?.toString()).toBe('495')
    const html = renderToStaticMarkup(<SceneBasis lesson={source} proof={proof} trial={false} toggle={() => {}}/>)
    expect(html).toContain('Сцена рассчитана по условию')
    expect(html).not.toContain('225')
    expect(source).toEqual(original)
  })

  it('keeps both bridge boundaries when a crossing gives a bridge length', () => {
    const crossing = lesson('train-bridge')
    expect(presentScene(crossing, resolveScene(crossing), false).lesson.scene.landmarks.map(mark => mark.id)).toEqual(['entry','exit'])
  })

  it.each([false,true])('labels the given train rear exactly at its observed time in schematic=%s', schematic => {
    const source = lesson('train-length-observation')
    const proof = resolveScene(source)
    const display = presentScene(source, proof, false)
    const trial = presentScene(source, proof, true)
    const render = (view: typeof display, time: string, stated = true, authored = source) => {
      const givens = stated ? statedReadings(authored, view.simulation) : undefined
      return renderToStaticMarkup(<LinearPlate lesson={view.lesson} simulation={view.simulation}
        frame={view.simulation.stateAt(time)} width={500} unit="м" schematic={schematic} givens={givens}/>)
    }
    const marker = 'data-train-rear-reading="left-end-at-exit"'
    expect(render(display,'0')).not.toContain(marker)
    expect(render(display,'1')).not.toContain(marker)
    const observed = render(display,'3/4')
    expect(observed).toContain(marker)
    expect(observed).toContain('>Хвост · 450 м</text>')
    expect(observed).toContain('data-train-length-hidden')
    expect(observed).not.toContain('225 м')
    expect(observed).not.toContain('675 м')
    expect(render(trial,'3/4',false)).not.toContain(marker)

    const variant = varyLesson(source, {
      'observation:left-end-at-exit:value':'502',
      'observation:left-end-at-exit:minutes':'4/5',
    })
    const variedDisplay = presentScene(variant, resolveScene(variant), false)
    expect(render(variedDisplay,'3/4',true,variant)).not.toContain(marker)
    expect(render(variedDisplay,'4/5',true,variant)).toContain('>Хвост · 502 м</text>')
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
