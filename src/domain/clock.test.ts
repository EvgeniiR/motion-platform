import { describe, expect, it } from 'vitest'
import { clockStartField, conventionalClockStart, setClockStart, smallerClockArc } from './clock'
import type { Lesson } from './model'
import { q } from './rational'
import { compileScene } from './simulation'

function clock(): Lesson {
  return {
    id: 'clock', title: 'Clock', parameters: [],
    scene: {environment: 'clock', unit: 'deg', period: 'minute', extent: '360', duration: '120',
      actors: [
        {id: 'm', name: 'Long', glyph: 'minuteHand', color: '#a74630', initial: '150',
          stages: [{id: 'm0', start: {kind: 'time', minutes: '0'}, rate: '6'}]},
        {id: 'h', name: 'Short', glyph: 'hourHand', color: '#1d6452', initial: '205/2',
          stages: [{id: 'h0', start: {kind: 'time', minutes: '0'}, rate: '1/2'}]},
      ], landmarks: []},
    question: {kind: 'firstCoincidence', firstId: 'm', secondId: 'h', afterMinutes: '0'},
  }
}

describe('conventional clock authoring', () => {
  it('keeps the standard relationship with renamed/reordered hands and updates both coordinates at once', () => {
    const lesson = clock()
    expect(conventionalClockStart(lesson)).toBe('3:25')
    expect(setClockStart(lesson, '07:05')).toBe(true)
    expect(conventionalClockStart(lesson)).toBe('7:05')
    expect(compileScene(lesson).stateAt(0).actors.map(actor => actor.position.toString())).toEqual(['30','425/2'])
    expect(setClockStart(lesson, '12:59')).toBe(true)
    expect(lesson.scene.actors.map(a => a.initial)).toEqual(['354', '59/2'])
    expect(setClockStart(lesson, '12:00')).toBe(true)
    expect(lesson.scene.actors.map(a => a.initial)).toEqual(['0', '0'])
  })

  it('recognizes a clock authored in revolutions per hour and preserves those units', () => {
    const lesson = clock()
    Object.assign(lesson.scene, {unit: 'turn', period: 'hour', extent: '1'})
    const [minute, hour] = lesson.scene.actors
    Object.assign(minute,{initial:'5/12'})
    Object.assign(hour,{initial:'41/144'})
    minute.stages[0].rate='1'
    hour.stages[0].rate='1/12'
    expect(conventionalClockStart(lesson)).toBe('3:25')
    expect(setClockStart(lesson,'6:30')).toBe(true)
    expect([minute.initial,hour.initial]).toEqual(['1/2','13/24'])
  })

  it('retains known formulas and parameter references; invalid or custom mechanisms are unchanged', () => {
    const lesson = clock()
    lesson.parameters.push({id:'m',label:'M',value:'150',unit:'deg',given:true})
    lesson.scene.actors[0].initial={op:'add',left:{param:'m'},right:'0'}
    const original = structuredClone(lesson)
    expect(clockStartField(lesson)).toEqual({time:'3:25',editable:false})
    expect(setClockStart(lesson,'7:05')).toBe(false)
    expect(lesson).toEqual(original)
    const draft = clock()
    for (const invalid of ['13:00','00:12','1:60','11:2','25:25']) expect(setClockStart(draft,invalid)).toBe(false)
    expect(draft).toEqual(clock())
    draft.scene.actors[1].stages[0].rate='1'
    expect(conventionalClockStart(draft)).toBeUndefined()
    expect(setClockStart(draft,'1:20')).toBe(false)
  })

  it('never reads the private sample even if its value would make a clock conventional', () => {
    for (const field of ['initial', 'rate'] as const) {
      const lesson = clock()
      let reads = 0
      lesson.parameters.push({id:'hidden',label:'u',unit:field==='rate' ? 'deg/min' : 'deg',given:false,
        get value(): string { reads++; return field==='rate' ? '6' : '150' }})
      if (field==='rate') lesson.scene.actors[0].stages[0].rate={param:'hidden'}
      else lesson.scene.actors[0].initial={param:'hidden'}
      expect(conventionalClockStart(lesson)).toBeUndefined()
      expect(setClockStart(lesson,'6:00')).toBe(false)
      expect(reads).toBe(0)
    }
  })
})

describe('measured smaller arc', () => {
  it.each([
    ['205/2','150','360','95/2'], ['350','10','360','20'], ['10','350','360','-20'],
    ['720','-360','360','0'], ['-180','360','360','180'], ['1/12','11/12','1','-60'],
  ])('projects %s → %s on a %s-unit dial as %s degrees', (first,second,extent,expected) => {
    expect(smallerClockArc(q(first),q(second),q(extent)).toString()).toBe(expected)
  })
})
