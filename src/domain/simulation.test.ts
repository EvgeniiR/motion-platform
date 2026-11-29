import { describe, expect, it } from 'vitest'
import { parameterIds, resolveScalar, type Actor, type Environment, type Lesson, type Scalar, type Stage } from './model'
import { q } from './rational'
import { compileScene, velocityThroughWater } from './simulation'
import { describeDomainError, validateLesson } from './validation'

function at(id: string, minutes: string, rate: Scalar): Stage {
  return {id, start: {kind: 'time', minutes}, rate}
}
function actor(id: string, stages: Stage[], initial = '0'): Actor {
  return {id, name: id, glyph: 'cyclist', color: '#0ab', initial, stages}
}
function lesson(actors: Actor[], env: Environment = 'road'): Lesson {
  return {
    id: 'test', title: 'Test', parameters: [],
    scene: {environment: env, unit: 'km', period: 'hour', extent: '36', duration: '180', landmarks: [], actors},
    question: {kind: 'position', actorId: actors[0].id, minutes: '60'},
  }
}

describe('exact rational arithmetic and authored expressions', () => {
  it('preserves authored decimals, fractions and number inputs without float arithmetic', () => {
    expect(q(' -0,125 ').add('3/8').toString()).toBe('1/4')
    expect(q('-1.25e-2 / -0.1').toString()).toBe('1/8')
    expect(q(1e-7).mul('10e6').toString()).toBe('1')
    expect(q('9007199254740993').sub('9007199254740992').toString()).toBe('1')
    expect(q('-21/5').floor()).toBe(-5n)
    expect(q('-21/5').mod(4).toString()).toBe('19/5')
    expect(q('1e400').div(q('1e400').add(1)).toNumber()).toBeCloseTo(1)
  })
  it.each(['', '.', '1/0', '0/0', '1//2', 'NaN', '1 2', Infinity])('rejects invalid input %s', value => {
    expect(() => q(value)).toThrow()
  })
  it('resolves nested shared references and identifies dependencies only once', () => {
    const x = {param: 'speed'}
    const expression: Scalar = {op: 'div', left: {op: 'add', left: x, right: x}, right: '3'}
    const params = [{id: 'speed', label: 'v', unit: 'km/h', value: '1/7', given: false}]
    expect(parameterIds(expression)).toEqual(['speed'])
    expect(resolveScalar(expression, params).toString()).toBe('2/21')
    expect(() => resolveScalar(expression, [])).toThrow(/speed/)
  })
})

describe('piecewise processes', () => {
  it.each([['6', '30', '90', '18'], ['9', '45', '135', '27']])(
    'moving the chase mark to %s km recomputes the trace and 180 independent seeks', (mark, start, meeting, position) => {
      const b = actor('B', [{id: 'startB', rate: '18', start: {kind: 'reaches', actorId: 'A', markId: 'M'}}])
      const doc = lesson([b, actor('A', [at('startA', '0', '12')])])
      doc.scene.landmarks = [{id: 'M', label: 'M', at: mark}]
      const sim = compileScene(doc)
      expect(sim.events.map(event => [event.stageId, String(event.time)])).toEqual([['startA','0'], ['startB',start]])
      expect(sim.stateAt(meeting).actors.map(a => a.position.toString())).toEqual([position,position])
      for (let i = 0; i < 180; i++) {
        const t = q((i * 137) % 180).add('1/7')
        const [second, first] = sim.stateAt(t).actors
        expect(first.position.toString()).toBe(t.div(5).toString())
        const expected = t.cmp(start) < 0 ? '0' : t.sub(start).mul('3/10').toString()
        expect(second.position.toString()).toBe(expected)
      }
      // A consumer can mutate its returned frame without changing the compiled trace.
      sim.stateAt(0).actors[0].rate = q(-999)
      expect(sim.stateAt(0).actors[0].rate.toString()).toBe('0')
    })
  it('applies simultaneous stop, turn and start at the same coordinate in both actor orders', () => {
    const actors = [
      actor('A', [at('A1','0','2'), at('A2','4','-2')]),
      actor('B', [{id:'B1', start:{kind:'reaches',actorId:'A',markId:'M'},rate:'3'}]),
      actor('C', [at('C1','0','4'),{id:'C2',start:{kind:'distance',actorId:'C',distance:'16'},rate:'0'}]),
    ]
    for (const ordering of [actors, [...actors].reverse()]) {
      const doc = lesson(ordering)
      doc.scene.period = 'minute'
      doc.scene.landmarks = [{id:'M',label:'M',at:'8'}]
      const sim = compileScene(doc)
      expect(sim.events.filter(e => e.time.cmp(4) === 0).map(e => e.stageId).sort()).toEqual(['A2','B1','C2'])
      const boundary = sim.stateAt(4)
      expect(boundary.actors.find(a => a.id === 'A')?.rate.toString()).toBe('-2')
      const [a,b,c] = [...sim.stateAt(8).actors].sort((x,y) => x.id.localeCompare(y.id))
      expect([a.position,a.distance,b.position,c.position,c.rate].map(String)).toEqual(['0','16','12','16','0'])
    }
  })
  it('fires on a plateau once, even when enabled after the actor stopped there', () => {
    const doc = lesson([
      actor('A',[at('A1','0','1'),at('stop','4','0')]),
      actor('B',[at('B1','6','0'),{id:'B2',start:{kind:'reaches',actorId:'A',markId:'M'},rate:'0'}]),
    ])
    doc.scene.period = 'minute'
    doc.scene.landmarks = [{id:'M',label:'M',at:'4'}]
    const sim = compileScene(doc)
    expect(sim.events.filter(e => e.stageId === 'B2').map(e => String(e.time))).toEqual(['6'])
    expect(sim.knots.map(String)).toEqual(['0','4','6','180'])
  })
  it('detects incompatible commands and a missed absolute time by rule ID', () => {
    expect(() => compileScene(lesson([actor('A',[at('go','0','2'),at('stop','0','0')])]))).toThrow(/go, stop/)
    expect(() => compileScene(lesson([actor('A',[at('A1','5','1'), at('A2','2','1')])]))).toThrow(/A2/)
  })
  it('keeps physical motion when a conditional rule can never activate', () => {
    const waiting = (id: string, other: string): Stage => ({id, start:{kind:'distance',actorId:other,distance:'1'},rate:'5'})
    const doc = lesson([
      actor('A',[waiting('A1','B'),at('A2','100','7')]),actor('B',[waiting('B1','A')]),
      actor('C',[at('C1','0','-3')]),
      actor('D',[{id:'D1',start:{kind:'reaches',actorId:'C',markId:'M'},rate:'20'}]),
    ])
    doc.scene.landmarks = [{id:'M',label:'M',at:'6'}]
    const sim = compileScene(doc)
    expect(sim.unreached).toEqual(['A1','A2','B1','D1'])
    expect(sim.events.map(e => e.stageId)).toEqual(['C1'])
    for (const t of ['120','9/2','180','0']) {
      expect(sim.stateAt(t).actors.map(a => String(a.position))).toEqual(['0','0',String(q(t).mul('-1/20')),'0'])
    }
  })
  it('supports future authored switches outside the visible horizon and rejects invalid seeks', () => {
    const sim = compileScene(lesson([actor('A',[at('go','200','2')])]))
    expect(sim.events).toEqual([])
    expect(sim.stateAt(180).actors[0].position.toString()).toBe('0')
    expect(() => sim.stateAt(181)).toThrow(/outside/)
    expect(() => sim.stateAt(-1)).toThrow(/outside/)
  })
  it('wraps oriented mark crossings but keeps the path coordinate unwrapped', () => {
    const doc = lesson([
      actor('A',[at('A1','0','-7')], '-25'),
      actor('B',[{id:'B1',start:{kind:'reaches',actorId:'A',markId:'M'},rate:'3'}]),
    ], 'ring')
    doc.scene.extent = '14'
    doc.scene.landmarks = [{id:'M', label:'M', at:'10'}]
    const sim = compileScene(doc)
    expect(sim.events[1].time.toString()).toBe('60')
    expect(sim.stateAt(120).actors[0].position.toString()).toBe('-39')
    expect(sim.stateAt(120).actors[0].distance.toString()).toBe('14')
  })
  it('distinguishes docking from drifting and sums directed relative and shore velocities', () => {
    const doc = lesson([actor('boat', [
      at('drift','10','0'), at('upstream','30','-5'), {...at('dock','50','0'),docked:true},
      at('downstream','70','5'),
    ])], 'river')
    doc.scene.current = '2'
    const sim = compileScene(doc)
    expect([5,10,30,50,70].map(t => sim.stateAt(t).actors[0].rate.toString())).toEqual(['0','2','-3','0','7'])
    expect([5,10,30,50,70].map(t => {
      const frame = sim.stateAt(t)
      const actor = frame.actors[0]
      return [actor.waterMotion, velocityThroughWater(actor, frame.current!)?.toString()]
    })).toEqual([['waiting',undefined],['afloat','0'],['afloat','-5'],['moored','-2'],['afloat','5']])
    doc.scene.current = '-7'
    const adverse = compileScene(doc).stateAt(70)
    expect(adverse.actors[0].rate.toString()).toBe('-2')
    expect(velocityThroughWater(adverse.actors[0], adverse.current!)?.toString()).toBe('5')
    const last = sim.stateAt(100).actors[0]
    expect([last.position,last.distance].map(String)).toEqual(['19/6','31/6'])
  })
  it('accounts for overflow, later emptying, and later replenishment without phantom stored water', () => {
    const doc = lesson([
      actor('in',[at('in1','0','8'),at('in2','10','0'),at('in3','40','8')]),
      actor('out',[at('out1','0','-3'),at('out2','4','0'),at('out3','10','-3')]),
    ], 'tank')
    Object.assign(doc.scene, {period:'minute', extent:'60', initialStock:'12', duration:'50'})
    const sim = compileScene(doc)
    expect([0,4,'15/2',9,10,29,31,40,41].map(t => sim.stateAt(t).stock?.toString()))
      .toEqual(['12','32','60','60','60','3','0','0','5'])
    expect([9,10,30,40,'749/100','15/2'].map(t => {
      const {retained, overflow, dry} = sim.stateAt(t).tankFlow!
      return [String(retained), String(overflow), dry]
    })).toEqual([['0','8',false],['-3','0',false],['0','0',true],['5','0',false],['8','0',false],['0','8',false]])
    expect(sim.knots.map(String)).toEqual(['0','4','15/2','10','30','40','50'])
    expect(sim.events.some(e => e.time.cmp('15/2') === 0)).toBe(false)
    expect(sim.stockBoundaries?.map(({time,kind}) => [String(time),kind])).toEqual([['15/2','tank-full'],['30','tank-empty']])
  })
  it('stops a finite shared order exactly and leaves tied or later commands inactive', () => {
    const doc = lesson([
      actor('A',[at('start','0','8'),at('speedup','5','12'),at('late','12','20')]),
      actor('B',[at('joined','5','4')]),
      actor('C',[at('too-late','17/2','20')]),
    ], 'work')
    Object.assign(doc.scene,{unit:'item',finiteWork:true,period:'minute',extent:'100',initialStock:'4',duration:'20'})
    const sim = compileScene(doc)
    expect(sim.events.map(event => event.id)).toEqual(['start','speedup','joined'])
    expect(sim.unreached).toEqual(['late','too-late'])
    expect(sim.knots.map(String)).toEqual(['0','5','17/2','20'])
    expect(sim.stateAt('849/100').orderComplete).toBeUndefined()
    for (const time of ['17/2','12','20']) {
      const frame = sim.stateAt(time)
      expect(frame.orderComplete).toBe(true)
      expect(String(frame.stock)).toBe('100')
      expect(frame.actors.map(actor => [String(actor.rate),String(actor.position)])).toEqual([['0','82'],['0','14'],['0','0']])
    }
    doc.scene.initialStock = '101'
    expect(() => compileScene(doc)).toThrow(/order size/)
    doc.scene.initialStock = '100'
    expect(compileScene(doc).stateAt(0).orderComplete).toBe(true)
    delete doc.scene.finiteWork
    expect(String(compileScene(doc).stateAt(20).stock)).toBe('674')
  })
  it('accumulates each worker contribution independently of the initial coordinate or target', () => {
    const doc = lesson([actor('A',[at('a','0','5')],'10'), actor('B',[at('b','30','2')])], 'work')
    doc.scene.initialStock = '3'
    const frame = compileScene(doc).stateAt(60)
    expect(frame.stock?.toString()).toBe('9')
    expect(frame.actors.map(a => String(a.distance))).toEqual(['5','1'])
  })
})

describe('document validation', () => {
  it('allows an empty board with a free question and preserves its wording', () => {
    const doc = lesson([actor('A',[])])
    doc.scene.actors = []
    for (const text of ['', 'Где поезд окажется завтра?']) {
      doc.question = {kind:'custom', text}
      const sim = compileScene(doc)
      expect(sim.stateAt('45/2').actors).toEqual([])
      expect(sim.knots.map(String)).toEqual(['0','180'])
      expect(doc.question.text).toBe(text)
    }
  })
  it('checks dynamic expressions, references, unknown tags and duplicate identifiers', () => {
    const doc = lesson([actor('A',[at('go','0','1')])])
    validateLesson(doc)
    const stage = doc.scene.actors[0].stages[0]
    stage.rate = {op:'div',left:'1',right:'0'}
    expect(() => validateLesson(doc)).toThrow(/go.rate/)
    stage.rate = {param:'absent'}
    expect(() => validateLesson(doc)).toThrow(/absent/)
    stage.rate = '1'
    doc.scene.actors.push(actor('B',[at('go','1','2')]))
    expect(() => validateLesson(doc)).toThrow(/go/)
    expect(() => validateLesson({...doc, scene:{...doc.scene, environment:'orbit'}})).toThrow(/environment/)
    expect(() => validateLesson({})).toThrow(/lesson.id/)
  })
  it('keeps observation givens even when they conflict with one another or the illustration', () => {
    const doc = lesson([actor('A',[at('go','0','12')])])
    const quantity = {kind:'position' as const, actorId:'A'}
    doc.observations = [
      {id:'one',quantity, minutes:'30',value:'7'},
      {id:'two',quantity, minutes:'30',value:'8'},
    ]
    const sim = compileScene(doc)
    expect(String(sim.stateAt(30).actors[0].position)).toBe('6')
    expect(doc.observations.map(o => o.value)).toEqual(['7','8'])
    doc.observations[0].minutes = '181'
    expect(() => validateLesson(doc)).toThrow(/one.minutes/)
    doc.observations[0].minutes = '1/7'
    doc.observations[0].quantity = {kind:'stock'}
    expect(() => validateLesson(doc)).toThrow(/one.stock/)
    doc.observations[0].quantity = {kind:'distance',actorId:'A'}
    doc.observations[0].value = '-1/3'
    expect(() => validateLesson(doc)).toThrow(/one.value/)
  })
  it('converts referenced lengths, stage times and speeds before seeking', () => {
    const doc = lesson([actor('A',[{id:'go',start:{kind:'time',minutes:{param:'t'}},rate:{param:'v'}}])])
    doc.parameters = [
      {id:'x', label:'x', unit:'m', value:'250', given:true},
      {id:'t', label:'t', unit:'h', value:'1/2', given:true},
      {id:'v', label:'v', unit:'m/s', value:'5', given:true},
    ]
    doc.scene.actors[0].initial = {param:'x'}
    const sim = compileScene(doc)
    expect(sim.events[0].time.toString()).toBe('30')
    expect(sim.stateAt(60).actors[0].position.toString()).toBe('37/4')
    doc.parameters[2].unit = 'min'
    expect(() => compileScene(doc)).toThrow(/unit/i)
  })
  it('includes conflicting stage IDs in the Russian UI diagnostic', () => {
    let diagnostic = ''
    try { compileScene(lesson([actor('A',[at('A1','0','1'),at('A2','0','2')])])) }
    catch (error) { diagnostic = describeDomainError(error) }
    expect(diagnostic).toMatch(/разные скорости.*A1, A2/)
  })
})
