import { withAppLocale } from '../i18n/locale'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Lesson } from '../domain/model'
import { compileScene } from '../domain/simulation'
import SceneView from './SceneView'

const lesson: Lesson = {
  id: 'track', title: 'Track', parameters: [],
  scene: {
    environment:'ring', unit:'km', period:'hour', duration:'120', extent:'14',
    actors: [
      {id:'a',name:'A',glyph:'car',color:'#116b64',initial:'0',stages:[]},
      {id:'b',name:'B',glyph:'car',color:'#b7583b',initial:'7',stages:[{id:'b1',rate:'21',start:{kind:'time',minutes:'0'}}]},
    ],
    landmarks:[{id:'north',label:'A',at:'0'},{id:'south',label:'B',at:'7'}],
  },
  question:{kind:'firstCoincidence',firstId:'a',secondId:'b',afterMinutes:'0'},
}

function readings(relative: boolean) {
  const simulation = compileScene(lesson)
  return renderToStaticMarkup(<SceneView lesson={lesson} simulation={simulation} frame={simulation.stateAt(60)}
    schematic={false} relative={relative}/>)
}

describe('classroom ring readings', () => {
  it('keeps fixed landmarks and lap counts in the ground frame', () => {
    const html = readings(false)
    expect(html).toContain('data-landmark-id="north"')
    expect(html).toContain('data-landmark-id="south"')
    expect(html).toContain('Полные круги')
    expect(html).not.toContain('data-reference-origin')
  })

  it('rounds sampled coordinates while keeping exact values and the measured ground frame', () => {
    const event: Lesson = {...lesson, scene: {...lesson.scene, extent:'22', duration:'360', actors:lesson.scene.actors.map((actor,i) => ({
      ...actor, initial:i ? '11' : '0',
      stages:[{id:actor.id+'-start',start:{kind:'time',minutes:'0'},rate:i ? '44' : '42'}],
    }))}}
    const simulation = compileScene(event)
    const at = (time: string) => renderToStaticMarkup(<SceneView lesson={event} simulation={simulation}
      frame={simulation.stateAt(time)} schematic/>)
    const sampled = at('24.335')
    expect(sampled).toContain('≈17,03')
    expect(sampled).toContain('≈6,85')
    expect(sampled).toContain('Точное значение 17,0345 км')
    expect(sampled).toContain('Точное значение 20537/3000 км')
    expect(sampled).toContain('data-position="86537/3000"')
    expect(at('329.999')).toContain('≈11')
    expect(at('330')).not.toContain('≈11')
  })

  it.each([true, false])('follows the signed stage at a meeting, stop and reversal (schematic %s)', schematic => {
    const source = structuredClone(lesson)
    for (const [i, actor] of source.scene.actors.entries()) {
      actor.glyph = 'runner'
      actor.initial = '0'
      actor.stages = [
        {id:actor.id+'-start', start:{kind:'time',minutes:'0'}, rate:i ? '-7' : '7'},
        {id:actor.id+'-turn', start:{kind:'time',minutes:'60'}, rate:i ? '7' : '0'},
      ]
    }
    const simulation = compileScene(source)
    function draw(time: number) {
      return renderToStaticMarkup(<SceneView lesson={source} simulation={simulation}
        frame={simulation.stateAt(time)} schematic={schematic}/>)
    }
    expect(draw(0).match(/data-ring-direction="[^"]+"/g)).toEqual(['data-ring-direction="1"','data-ring-direction="-1"'])
    expect(draw(60).match(/data-ring-direction="[^"]+"/g)).toEqual(['data-ring-direction="1"'])
    expect(draw(60)).toContain('data-positive-axis')
    expect(draw(59)).toContain('data-ring-direction="-1"')
  })

  it('interprets a supplied co-moving frame without ground landmarks or ground-speed readouts', () => {
    const html = readings(true)
    expect(html).toContain('data-reference-origin="true"')
    expect(html).toContain('data-local-label="a"')
    expect(html).toContain('data-local-label="b"')
    expect(html).toContain('Относительная скорость')
    expect(html).toContain('Относительная координата')
    expect(html).not.toContain('Полные круги')
    expect(html).not.toContain('data-landmark-id')
  })
})

it('renders English ring measurements without changing the authored names or exact positions', () => {
  const source = structuredClone(lesson)
  source.title = 'Задача класса'
  source.scene.actors[1].name = 'Группа Б'
  source.scene.actors[1].initial = '1/16'
  const simulation = compileScene(source)
  const html = withAppLocale('en', () => renderToStaticMarkup(<SceneView lesson={source}
    simulation={simulation} frame={simulation.stateAt(0)} schematic={false}/>))
  expect(html).toContain('Participant positions and velocities')
  expect(html).toContain('Full laps')
  expect(html).toContain('Exact value 0.0625 km')
  expect(html).toContain('data-position="1/16"')
  expect(html).toContain('Задача класса')
  expect(html).toContain('Группа Б')
})
