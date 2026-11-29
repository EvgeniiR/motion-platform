import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Frame } from '../domain/simulation'
import { compileScene } from '../domain/simulation'
import { catalog } from '../content/catalog'
import { q } from '../domain/rational'
import SceneView from '../scene/SceneView'
import Views from './Views'
import { withAppLocale } from '../i18n/locale'
import { exact, parseTime } from './labels'
import { pausedReading, readingScale } from './readings'

describe('current classroom measurements', () => {
  it('keeps live precision independent of trailing zeroes, rounding and direction', () => {
    const scale = readingScale(q(150))
    expect(['-1/200','-1/1000','0','9/10','21','22.124','22.125'].map(n => scale.live(q(n))))
      .toEqual(['≈−0,01','≈0,00','≈0,00','≈0,90','≈21,00','≈22,12','≈22,13'])
    expect(readingScale(q('1/10000')).live(q('1/100000'))).toBe('≈0,000010')
    expect(readingScale(q('1e-20')).live(q('1e-20'))).toBe('≈1,00·10^-20')
    expect(pausedReading(q('1/3'))).toBe('1/3')
    expect(pausedReading(q('5/4'))).toBe('1,25')
    expect(pausedReading(q('0.333333'))).toBe('0,333333')
  })

  it('uses English decimal and thousands separators without changing exact measurements', () => {
    withAppLocale('en', () => {
      expect(exact(q('1234.5'))).toBe('1,234.5')
      expect(parseTime('1,234.5').cmp('1234.5')).toBe(0)
      expect(parseTime('2,500/2').cmp(1250)).toBe(0)
      expect(() => parseTime('1,23')).toThrow()
      expect(exact(q('1/3'))).toBe('1/3')
      expect(pausedReading(q('0.333333'))).toBe('0.333333')
      expect(readingScale(q(150)).live(q('22.125'))).toBe('≈22.13')
    })
  })

  const chase = catalog.find(lesson => lesson.id === 'cyclist-pursuit')!
  const simulation = compileScene(chase)
  const view = (frame:Frame, playing:boolean, mode:'graph'|'table') => renderToStaticMarkup(<Views
    lesson={chase} simulation={simulation} frame={frame} playing={playing} mode={mode} onSeek={()=>{}}/>)

  it('presents one chosen live reading and restores all exact values and the cursor row on pause', () => {
    const frame = simulation.stateAt('89')
    const graph = view(frame,true,'graph')
    expect(graph.match(/class="mv-number"/g)).toHaveLength(1)
    expect(graph).toContain('≈17,80')
    expect(view(frame,true,'table')).not.toContain('data-time="89"')
    expect(view(frame,false,'table')).toContain('data-time="89"')
    expect(view(frame,false,'graph').match(/class="mv-number"/g)).toHaveLength(2)
  })

  it('continues to use the real positions for the picture and the current stage rates while moving', () => {
    const render = (time:string, playing:boolean) => renderToStaticMarkup(<SceneView lesson={chase}
      simulation={simulation} frame={simulation.stateAt(time)} schematic playing={playing}/>)
    expect(render('89',true)).toContain('data-position="89/5"')
    expect(render('89',true)).toContain('18 км/ч')
    expect(render('89',true)).not.toContain('17,8 км')
    expect(render('89',false)).toContain('17,8 км')
  })
})
