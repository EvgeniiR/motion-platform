import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { displayLesson } from '../content/builtinLocale'
import { withAppLocale } from '../i18n/locale'
import type { Lesson } from '../domain/model'
import { routeScheme } from './routeScheme'
import { solve } from './solve'

const fixture = (id:string) => structuredClone(catalog.find(item => item.id===id)!)
function scheme(lesson: Lesson) { return routeScheme(lesson,solve(lesson)) }
function arithmetic(lesson:Lesson) {
  const result = scheme(lesson)!
  return result.panels.flatMap(panel => [...panel.spans.map(span=>span.label),...panel.readings.map(row=>row.value)])
    .concat(result.conclusion?.value ?? '').join(' ')
}

describe('school route constructions from independent givens', () => {
  it.each([false,true])('keeps a river head start and shore velocities on the route (reverse axis %s)', reverse => {
    const lesson = fixture('river-raft-meeting')
    if (reverse) {
      lesson.scene.actors[0].initial='12'; lesson.scene.actors[1].initial='0'
      lesson.scene.current='-3'; lesson.scene.actors[1].stages[0].rate='12'
    }
    const swapped = {...lesson,question:{kind:'firstCoincidence' as const,firstId:'boat',secondId:'raft',afterMinutes:'0'}}
    for (const source of [lesson,swapped]) {
      const result = scheme(source)!
      const [head,meet] = result.panels
      expect(result.answer).toContain('75 мин')
      expect(head.spans.map(v=>v.label)).toEqual(['На старте между ними 12 км','Плот · путь 3 × 1/3 = 1 км','Через 20 мин между ними 12 − 1 = 11 км'])
      expect(meet.spans[0]).toEqual({...head.spans[2],label:'Через 20 мин между ними 11 км'})
      const raft = meet.arrows.find(a=>a.actorId==='raft')!, boat = meet.arrows.find(a=>a.actorId==='boat')!
      expect(raft.to).toBe(boat.to)
      expect(raft.from).toBe(reverse?'11':'1')
      expect(boat.from).toBe(reverse?'0':'12')
      expect(boat.label).toContain('9 км/ч')
      expect(meet.title).toContain('С 20 мин до встречи')
      expect(boat.label).toContain('12 − 3 = 9')
      expect(meet.readings.map(row=>row.value).join(' ')).toMatch(/9 \+ 3 = 12.*11 ÷ 12.*20 \+ 55 = 75/)
    }
    lesson.parameters.find(p=>p.id==='boat-start')!.value='30'
    expect(scheme(lesson)!.panels[1].moment.minutes).toBe('30')
    expect(arithmetic(lesson)).toContain('12 − 1,5 = 10,5')
    withAppLocale('en',()=>{
      const [a,b] = scheme(displayLesson(lesson))!.panels
      expect(a.spans[1].label).toMatch(/travelled .* = 1\.5 km/)
      expect(b.spans[0].label).toBe('At 30 min, 10.5 km apart')
    })
  })

  it('constructs the head start and the meeting coordinate in the pursuit', () => {
    const lesson = fixture('cyclist-pursuit')
    const result = scheme(lesson)!
    expect(result.panels[0].spans[0].label).toBe('Через 30 мин отрыв — 6 км')
    expect(result.panels[1].spans[0].label).toBe(result.panels[0].spans[0].label)
    expect(result.panels[1].marks).toContainEqual({at:'18',label:expect.stringContaining('x = ?')})
    expect(result.panels[1].coordinates).toEqual(['6','0'])
    expect(arithmetic(lesson)).toMatch(/6 ÷ 12.*18 − 12 = 6.*30 \+ 60 = 90.*6 \+ 12 = 18/)
    const road = scheme(fixture('road-meeting-stop'))!
    expect(road.coordinateAxis).toEqual({unit:'км',coordinateOrigin:'А'})
    expect(road.panels.map(panel=>panel.coordinates)).toEqual([['0','10','2'],['2','10','4','7'],['4','7']])
    expect(road.panels[1].spans).toContainEqual({from:'10',to:'7',label:'Илья · путь 18 × 1/6 = 3 км'})
    expect(road.panels[1].spans).toContainEqual(expect.objectContaining({from:'4',to:'7',label:expect.stringContaining('3 км'),carried:true}))
    expect(road.panels.at(-1)?.arrows[0].label).toContain('стоит')
  })

  it('uses complementary lengths in the inverse speed problem without assuming the unknown or a derived speed', () => {
    const lesson = fixture('fipi-mr2026-basic-20.3')
    lesson.scene.landmarks.push({id:'computed',label:'Hidden marker',at:{op:'mul',
      left:{param:'distance'},right:{op:'div',left:{param:'firstSpeed'},right:{param:'firstSpeed'}}}})
    const result = scheme(lesson)!
    expect(result.panels[0].marks.every(mark=>!mark.label.includes('Hidden marker'))).toBe(true)
    expect(JSON.stringify(result)).not.toContain('85 км/ч')
    expect(result.panels[0].title).toContain('2 ч')
    expect(result.panels[0].arrows[0].label).toContain('v = ?')
    expect(arithmetic(lesson)).toMatch(/320 − 170 = 150.*150 ÷ 2 = 75/)
    lesson.parameters.find(p=>p.id==='fromB')!.value='140'
    expect(arithmetic(lesson)).toMatch(/320 − 140 = 180.*180 ÷ 2 = 90/)
    const delayed = fixture('fipi-mr2026-basic-20.4')
    expect(arithmetic(delayed)).toMatch(/610 − 50 = 560.*560 ÷ 140 = 4 ч.*50 \+ 200 = 250/)
    expect(scheme(delayed)?.panels.at(-1)?.spans.at(-1)?.label).toContain('? км')
  })

  it('measures elapsed time from the requested departure and masks inverse speeds in both directions', () => {
    const courier = scheme(fixture('ege-road-delayed-catch-02'))!
    expect(courier.panels[0].arrows[0].label).toContain('24 + 18 = 42 мин')
    expect(courier.panels[0].arrows[1].label).toContain('в пути 24 мин')
    const fromEarlier = fixture('ege-road-delayed-catch-02')
    const interval = fromEarlier.eventFacts!.find(fact => fact.kind === 'elapsed')!
    if (interval.kind !== 'elapsed') throw new Error('Expected the stated travel time')
    interval.fromStageId = fromEarlier.scene.actors[0].stages[0].id
    interval.minutes = '42'
    const sameMeeting = scheme(fromEarlier)!
    expect(sameMeeting.panels[0].arrows[1].label).toContain('42 − 18 = 24 мин')
    expect(sameMeeting.answer).toBe(courier.answer)
    for (const family of ['delayed-catch','opposite-delay']) {
      const time = scheme(fixture('ege-road-'+family+'-01'))!
      expect(time.panels.at(-1)?.title).toContain('От старта в ')
      for (const suffix of ['02','03','04','05']) {
        const lesson = fixture('ege-road-'+family+'-'+suffix)
        const first = scheme(lesson)!
        expect(first.panels[0].arrows.filter(a=>a.label.includes('v = ?'))).toHaveLength(1)
        for (const p of lesson.parameters) if (!p.given) p.value='777'
        expect(scheme(lesson)).toEqual(first)
      }
    }
  })

  it('carries the established position through a stop into the final diagram', () => {
    const lesson = fixture('practice-encounter-lookout-stop')
    const last = () => scheme(lesson)!.panels.at(-1)!
    expect(last().spans).toContainEqual({from:'0',to:'7',label:'Первый пешеход к 105 мин · 6 + 1 = 7 км от старта'})
    lesson.parameters.find(p => p.id === 'pause')!.value = '30'
    expect(last().spans).toContainEqual({from:'0',to:'8',label:'Первый пешеход к 120 мин · 6 + 2 = 8 км от старта'})
    expect(last().spans.at(-1)!.label).toContain('? км')
  })

  it('adds physical lengths on a return and keeps direction for position', () => {
    const river = fixture('river-turn')
    expect(scheme(river)!.panels.map(p=>p.arrows[0].label)).toEqual([
      'Катер · вниз по реке · 15 + 3 = 18 км/ч','Катер · вверх по реке · 15 − 3 = 12 км/ч'])
    expect(arithmetic(river)).toContain('9 − 5 = 4')
    river.question = {kind:'distance',actorId:'boat',minutes:'55'}
    expect(arithmetic(river)).toContain('9 + 5 = 14 км')
    withAppLocale('en',()=>{
      const lake = displayLesson(fixture('lake-return-stop'))
      expect(scheme(lake)?.panels.at(-1)?.readings.at(-1)?.value).toContain('8 − 4.5 = 3.5 km')
    })
  })

  it('requires a proved spatial construction and handles a simultaneous start', () => {
    const river = fixture('river-raft-meeting')
    river.parameters.find(p=>p.id==='boat-start')!.value='0'
    expect(scheme(river)?.panels).toHaveLength(1)
    river.parameters.find(p=>p.id==='boat-speed')!.given=false
    expect(scheme(river)).toBeUndefined()
    expect(scheme(fixture('clock-right-angle'))).toBeUndefined()
    expect(scheme(fixture('tank-valves'))).toBeUndefined()
    expect(scheme(fixture('fipi-mr2026-basic-20.2'))).toBeUndefined()
  })
})
