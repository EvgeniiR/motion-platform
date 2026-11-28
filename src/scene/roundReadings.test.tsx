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
    expect(html).toContain('Полных кругов')
    expect(html).not.toContain('data-reference-origin')
  })

  it('interprets a supplied co-moving frame without ground landmarks or ground-speed readouts', () => {
    const html = readings(true)
    expect(html).toContain('data-reference-origin="true"')
    expect(html).toContain('data-local-label="a"')
    expect(html).toContain('data-local-label="b"')
    expect(html).toContain('Относительная скорость')
    expect(html).toContain('Относительная координата')
    expect(html).not.toContain('Полных кругов')
    expect(html).not.toContain('data-landmark-id')
  })
})
