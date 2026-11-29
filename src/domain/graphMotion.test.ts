import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { generateStatement, generatedStatementNodes } from '../content/statement'
import { resolveStatement } from '../content/statementBindings'
import { solve } from '../solver/solve'
import { applyGraphMotion, describeGraphMotionError, graphMotionSpans, graphMotionSubspan, projectGraphMotion, validateGraphMotionVertices } from './graphMotion'
import type { Actor, GraphQuantity, Lesson, Scalar } from './model'
import { illustrationIssues } from './illustration'
import { resolveScene } from '../solver/sceneInference'
import { compileScene } from './simulation'
import { validateLesson } from './validation'

function route(times = ['0','10','20'], rates: Scalar[] = ['18','0','-36'], duration = '30'): Lesson {
  const traveller: Actor = {id:'rider', name:'Турист', glyph:'cyclist', color:'#385432', initial:'2',
    stages:times.map((minutes,i) => ({id:'leg-' + i, start:{kind:'time', minutes}, rate:rates[i]}))}
  return {id:'test', title:'Маршрут', scene:{environment:'road', unit:'km', period:'hour', extent:'20', duration,
    actors:[traveller], landmarks:[]}, parameters:[], question:{kind:'distance', actorId:'rider', minutes:'25'}}
}
function declare(lesson: Lesson, quantity: GraphQuantity = 'position') {
  const span = graphMotionSpans(lesson, 'rider', quantity).find(s => s.editable)!
  return applyGraphMotion(lesson, 'rider', quantity, span.id, span.vertices)
}
function frame(lesson: Lesson, t: string) {
  const a = compileScene(lesson).stateAt(t).actors[0]
  return [a.position,a.distance,a.rate].map(v => v.toString())
}
function vertices(lesson: Lesson, quantity: GraphQuantity = 'position') {
  return graphMotionSpans(lesson, 'rider', quantity)[0].vertices
}

describe('a finite linear law given by graph vertices', () => {
  it('states the original vertices and computes the signed slopes, path and slope question from them', () => {
    const lesson = declare(route())
    expect(frame(lesson,'25')).toEqual(['2','6','-36'])
    expect(frame(lesson,'10')).toEqual(['5','3','0'])
    expect(frame(lesson,'30')).toEqual(['-1','9','-36'])
    expect(solve(lesson)).toMatchObject({status:'solved', answer:'6 км'})
    expect(solve(lesson).steps).toHaveLength(1)
    expect(solve(lesson).steps[0].body).toContain('5 из 10 мин')
    const speed: Lesson = {...lesson, question:{kind:'graphSpeed', actorId:'rider', stageId:'leg-2'}}
    const wording = generateStatement(speed)
    expect(wording).toContain('(20 мин, 5 км) и (30 мин, −1 км)')
    expect(wording).toContain('модуль скорости')
    expect(wording).not.toContain('18 км/ч')
    const result = solve(speed)
    expect(result).toMatchObject({status:'solved', answer:'36 км/ч'})
    expect(result.steps[0].body).toContain('координата убывает')
    expect(result.steps[0].body).toContain('5 − (-1) = 6 км')
    expect(result.steps[0].body).toContain('30 − 20 = 10 мин = 1/6 ч')
    expect(result.steps[0].body).toContain('6 ÷ (1/6) = 36 км/ч')
    expect(result.evidence).toMatchObject({kind:'graphSpeed',from:{value:'5'},to:{value:'-1'},speed:'36'})
    const linked = {version:1 as const, nodes:generatedStatementNodes(speed)}
    const span = graphMotionSpans(speed, 'rider','position')[0]
    const edit = applyGraphMotion(speed,'rider','position',span.id,span.vertices.map((v,i) => i === 1 ? {...v, value:'4'} : v))
    expect(edit.scene.actors[0].stages.slice(0,3).map(s => s.rate)).toEqual(['12','6','-36'])
    expect(resolveStatement({lesson:edit,statement:linked}).text).toContain('(10 мин, 4 км)')
    expect(resolveStatement({lesson:edit,statement:linked}).missing).toBe(0)
    expect(vertices(speed)[1].value).toBe('5')
    const editedSpeed = solve({...edit,question:{kind:'graphSpeed',actorId:'rider',stageId:'leg-0'}})
    expect(editedSpeed).toMatchObject({answer:'12 км/ч',moment:{minutes:'5'}})
    expect(frame(edit,editedSpeed.moment!.minutes)[2]).toBe('12')
    expect(frame(edit,'10')[2]).toBe('6')
  })

  it('retains exact fractional times, negative coordinates and independent units of the scene rate', () => {
    const initial = route(['0','5/2'], ['24','-12'], '15/2')
    initial.scene.actors[0].initial = '-1/3'
    const lesson = declare(initial)
    expect(frame(lesson,'5')).toEqual(['1/6','3/2','-12'])
    expect(vertices(lesson).map(v => v.value)).toEqual(['-1/3','2/3','-1/3'])
    const short = solve({...lesson,question:{kind:'graphSpeed',actorId:'rider',stageId:'leg-0'}})
    expect(short.moment?.minutes).toBe('5/4')
    expect(frame(lesson,short.moment!.minutes)[2]).toBe('24')
    expect(frame(lesson,'5/2')[2]).toBe('-12')
    const minutes = projectGraphMotion({...lesson, scene:{...lesson.scene,period:'minute'}})
    expect(frame(minutes,'5')).toEqual(['1/6','3/2','-1/5'])
    expect(solve({...minutes, question:{kind:'graphSpeed',actorId:'rider',stageId:'leg-0'}}).answer).toBe('0,4 км/мин')
  })

  it('requires explicit directions on rising path segments and retains the independently given initial position', () => {
    const source = route()
    const span = graphMotionSpans(source, 'rider','distance')[0]
    expect(span.vertices.map(v => v.direction)).toEqual([1,undefined,-1,undefined])
    const path = applyGraphMotion(source,'rider','distance',span.id,span.vertices)
    const opposite = applyGraphMotion(source,'rider','distance',span.id,span.vertices.map(v =>
      ({...v, direction:v.direction === 1 ? -1 : v.direction === -1 ? 1 : undefined})))
    expect(frame(path,'30').slice(0,2)).toEqual(['-1','9'])
    expect(frame(opposite,'30').slice(0,2)).toEqual(['5','9'])
    expect(generateStatement(path)).toContain('в точке с координатой 2 км')
    expect(() => validateGraphMotionVertices(span,'distance',span.vertices.map(v => ({...v,direction:undefined})))).toThrow(/direction of travel/)
    expect(() => validateGraphMotionVertices(span,'distance',span.vertices.map((v,i) => i === 2 ? {...v,value:'2'} : v))).toThrow(/cannot decrease/)
    expect(() => validateGraphMotionVertices(span,'position',span.vertices.map((v,i) => i === 1 ? {...v,minutes:'0'} : v))).toThrow(/vertex time/)
    let diagnostic: unknown
    try {
      validateGraphMotionVertices(span, 'position', span.vertices.map((v,i) => i === 1 ? {...v,value:''} : v))
    } catch (error) { diagnostic = error }
    expect(diagnostic).toMatchObject({code:'number', row:1})
    expect(describeGraphMotionError(diagnostic)).toBe('Введите точное время и значение в строке 2.')
    withAppLocale('en', () => {
      expect(describeGraphMotionError(diagnostic)).toBe('Enter an exact time and value in row 2.')
    })
  })

  it('preserves the existing command beyond the declared endpoint and stable IDs on insertion', () => {
    const source = route(['0'],['6'],'30')
    const span = graphMotionSpans(source,'rider','position')[0]
    const lesson = applyGraphMotion(source,'rider','position',span.id,[
      {...span.vertices[0], value:'2'}, {minutes:'10',value:'5'}, {minutes:'20',value:'5'}, {minutes:'30',value:'-1'},
    ])
    const stages = lesson.scene.actors[0].stages
    expect(stages[0].id).toBe('leg-0')
    expect(stages.at(-1)).toMatchObject({start:{kind:'time',minutes:'30'}, rate:'6'})
    expect(stages.at(-1)?.graph).toBeUndefined()
    expect(frame({...lesson,scene:{...lesson.scene,duration:'40'}},'40')).toEqual(['0','10','6'])
    expect(source.scene.actors[0].stages).toHaveLength(1)
    expect(() => validateGraphMotionVertices(graphMotionSpans(lesson,'rider','position')[0], 'position',
      vertices(lesson).filter((_, i) => i !== 1))).toThrow(/original stages/)
  })

  it('lets known prefix and suffix coexist with unknown stages without substituting illustrative values', () => {
    const source = route(['0','10','20','30'],['12',{param:'p'},{op:'sub',left:'18',right:{param:'p'}},'12'],'40')
    source.scene.actors[0].initial = '0'
    source.parameters = [{id:'p',label:'p',unit:'km/h',given:false,value:'6'}]
    const spans = graphMotionSpans(source,'rider','position')
    expect(spans.map(s => s.editable)).toEqual([true,false,false,true])
    expect(spans[1].sources.some(s => s.parameterId === 'p')).toBe(true)
    expect(spans[1].vertices).toEqual([])
    const graph = applyGraphMotion(source,'rider','position',spans[3].id,spans[3].vertices)
    expect(graph.scene.actors[0].stages.slice(0,3)).toEqual(source.scene.actors[0].stages.slice(0,3))
    for (const value of ['6','12']) {
      const lesson = {...graph,parameters:graph.parameters.map(p => ({...p,value}))}
      expect(graphMotionSpans(lesson,'rider','position')).toEqual(graphMotionSpans(graph,'rider','position'))
      expect(solve({...lesson,question:{kind:'position',actorId:'rider',minutes:'35'}}).answer).toBe('6 км')
      expect(solve({...lesson,question:{kind:'position',actorId:'rider',minutes:'15'}}).status).toBe('underdetermined')
    }
  })

  it('only includes the chosen actor’s literal boundaries and preserves event and relative starts', () => {
    const source = route(['0','10','20'],['12','0','-12'])
    const actor = source.scene.actors[0]
    actor.stages[1].start = {kind:'reaches', actorId:'rider',markId:'summit'}
    actor.stages[2].start = {kind:'afterPrevious', minutes:'10'}
    source.scene.landmarks.push({id:'summit',label:'Вершина',at:'4'})
    const spans = graphMotionSpans(source,'rider','position')
    expect(spans.every(s => !s.editable)).toBe(true)
    expect(spans[0].sources).toContainEqual(expect.objectContaining({actorId:'rider', path:'leg-1.start'}))
    expect(() => applyGraphMotion(source,'rider','position','leg-0',[])).toThrow()
    const other = route(['0','10'],['12','6'])
    other.scene.actors.push({...actor,id:'other',stages:[{id:'other-stage',start:{kind:'time',minutes:'5'},rate:'1'}]})
    expect(vertices(other).map(v => v.minutes)).toEqual(['0','10','30'])
  })

  it('uses shore coordinates and retains the water-relative command and source of the current', () => {
    const source = route(['0'],['2'])
    source.scene.environment = 'river'
    source.parameters = [{id:'flow',label:'u',unit:'km/h',given:true,value:'4'}]
    source.scene.current = {param:'flow'}
    const span = graphMotionSpans(source,'rider','position')[0]
    const graph = applyGraphMotion(source,'rider','position',span.id,[span.vertices[0],{minutes:'30',value:'2'}])
    expect(frame(graph,'15')).toEqual(['2','0','0'])
    expect(graph.scene.actors[0].stages[0].rate).toEqual({op:'sub',left:'0',right:{param:'flow'}})
    const shifted = {...graph, parameters:graph.parameters.map(p => ({...p,value:'8'}))}
    expect(frame(shifted,'15')).toEqual(['2','0','0'])
    expect(generateStatement(shifted)).toContain('относительно берега')
    const docked = structuredClone(source)
    Object.assign(docked.scene.actors[0].stages[0],{docked:true,rate:'0'})
    expect(graphMotionSpans(docked,'rider','position')[0].editable).toBe(false)
  })

  it('can convert a bounded selection while preserving adjacent independent rules and their IDs', () => {
    const base = route()
    const full = graphMotionSpans(base,'rider','position')[0]
    const middle = graphMotionSubspan(full, 'leg-1','leg-1')
    expect(middle.vertices.map(v => v.minutes)).toEqual(['10','20'])
    expect(middle.lockStartValue).toBe(true)
    const graph = applyGraphMotion(base,'rider','position',middle.id,middle.vertices)
    const regions = graphMotionSpans(graph,'rider','position')
    expect(regions.map(s => [s.label,s.declared])).toEqual([['0–10 мин',false],['10–20 мин',true],['20–30 мин',false]])
    withAppLocale('en', () => {
      expect(graphMotionSpans(graph, 'rider', 'position').map(s => s.label)).toEqual(['0–10 min', '10–20 min', '20–30 min'])
    })
    expect(regions[0].lockEndValue).toBe(true)
    expect(() => applyGraphMotion(graph,'rider','position',regions[0].id,[regions[0].vertices[0],{minutes:'10',value:'9'}])).toThrow(/next vertex/)
    expect(graph.scene.actors[0].stages[0]).toEqual(base.scene.actors[0].stages[0])
    expect(graph.scene.actors[0].stages[2]).toEqual(base.scene.actors[0].stages[2])
    // A known future command stays at its own time, including after playback.
    const delayed = route(['0','60'],['6','9'],'30')
    const finite = declare(delayed)
    expect(finite.scene.actors[0].stages.map(s => [s.start,s.rate])).toEqual([
      [{kind:'time',minutes:'0'},'6'], [{kind:'time',minutes:'30'},'6'], [{kind:'time',minutes:'60'},'9']])
  })

  it.each(['position','distance'] as const)('checks absolute %s at each join even when all segment slopes match', quantity => {
    const base = route()
    const graph = declare(base, quantity)
    const actor = graph.scene.actors[0]
    actor.stages[1].graph!.from = '9'
    actor.stages[1].graph!.to = '9'
    expect(actor.stages[1].rate).toBe('0')
    expect(() => validateLesson(graph)).toThrow(/graph/)
    const ordinaryFirst = structuredClone(base)
    const span = graphMotionSubspan(graphMotionSpans(ordinaryFirst,'rider',quantity)[0], 'leg-1','leg-2')
    const suffix = applyGraphMotion(ordinaryFirst,'rider',quantity,span.id,span.vertices)
    suffix.scene.actors[0].stages[0].rate = '48'
    expect(() => validateLesson(suffix)).toThrow(/graph/)
    const first = declare(route(),quantity)
    const g = first.scene.actors[0].stages[0].graph!
    g.from = '10'
    g.to = '13'
    expect(() => validateLesson(first)).toThrow(/graph/)
  })

  it('establishes a linked anchor using givens without importing its deliberately contradictory private trial', () => {
    const base = route()
    base.parameters = [{id:'origin',label:'a',value:'777',given:false,unit:'km'}]
    base.scene.actors[0].initial = {param:'origin'}
    for (const given of [
      {relations:[{id:'origin-eq', unit:'km',left:{param:'origin'},right:'2'}]},
      {observations:[{id:'at-zero',minutes:'0',value:'2',quantity:{kind:'position' as const,actorId:'rider'}}]},
    ]) {
      const lesson = declare({...base,...given})
      expect(lesson.scene.actors[0].initial).toEqual({param:'origin'})
      expect(vertices(lesson)[0]).toMatchObject({value:'2'})
      expect(generateStatement(lesson)).not.toContain('777')
      expect(solve({...lesson,question:{kind:'position',actorId:'rider',minutes:'5'}})).toMatchObject({status:'solved',answer:'3,5 км'})
    }
  })

  it('accepts a new coordinate vertex as a given on earlier motion even when the private sample disagrees', () => {
    const original = route(['0','30'],[{param:'p'},'0'],'45')
    original.scene.actors[0].initial = '0'
    original.parameters = [{id:'p',label:'v',value:'50',given:false,unit:'km/h'}]
    const span = graphMotionSpans(original,'rider','position')[1]
    expect(span).toMatchObject({editable:true,lockStartValue:false})
    expect(span.vertices.map(v => v.value)).toEqual(['',''])
    const graph = applyGraphMotion(original,'rider','position',span.id,
      span.vertices.map((v,i) => ({...v,value:i === 0 ? '6' : '9'})))
    expect(graph.observations).toBeUndefined()
    expect(graph.scene.actors[0].initial).toBe('0')
    expect(graph.scene.actors[0].stages[0].rate).toEqual({param:'p'})
    expect(solve({...graph,question:{kind:'parameter',paramId:'p'}})).toMatchObject({status:'solved',answer:expect.stringContaining('12')})
    expect(solve({...graph,question:{kind:'position',actorId:'rider',minutes:'35'}})).toMatchObject({status:'solved',answer:'7 км'})
    expect(solve({...graph,question:{kind:'graphSpeed',actorId:'rider',stageId:span.id}})).toMatchObject({status:'solved',answer:'12 км/ч'})
    expect(resolveScene(graph)).toMatchObject({kind:'absolute',inferred:{p:'12'}})
    expect(illustrationIssues(graph,compileScene(graph))).toContainEqual({kind:'graph',id:span.id})
    const impossible: Lesson = {...graph,parameters:graph.parameters.map(p => ({...p,domain:{min:'0',max:'5'}})),
      question:{kind:'graphSpeed',actorId:'rider',stageId:span.id}}
    expect(solve(impossible).status).toBe('inconsistent')
    expect(resolveScene(impossible).kind).toBe('inconsistent')
  })

  it('uses an unsigned path anchor to recover two earlier directions and a single later path reading', () => {
    const original = route(['0','10'],[{param:'p'},'0'],'20')
    original.scene.actors[0].initial = '0'
    original.parameters = [{id:'p',label:'v',value:'23',given:false,unit:'km/h'}]
    const span = graphMotionSpans(original,'rider','distance')[1]
    expect(span.vertices.map(v => v.value)).toEqual(['',''])
    const graph = applyGraphMotion(original,'rider','distance',span.id,[{...span.vertices[0],value:'5',direction:-1},
      {...span.vertices[1],value:'8'}])
    expect(solve({...graph,question:{kind:'position',actorId:'rider',minutes:'15'}}).status).toBe('underdetermined')
    expect(solve({...graph,question:{kind:'distance',actorId:'rider',minutes:'15'}})).toMatchObject({status:'solved',answer:'6,5 км'})
    expect(solve({...graph,question:{kind:'graphSpeed',actorId:'rider',stageId:span.id}})).toMatchObject({status:'solved',answer:'18 км/ч'})
    expect(resolveScene(graph).kind).toBe('underdetermined')
    expect(solve({...graph,question:{kind:'distance',actorId:'rider',minutes:'15'}}).steps).toHaveLength(1)
  })

  it('derives a selected graph slope even with a separate unproved arrival rule', () => {
    const lesson = declare(route())
    lesson.parameters.push({id:'p',label:'u',unit:'km/h',value:'777',given:false})
    lesson.scene.actors.push({...lesson.scene.actors[0],id:'other',initial:'0',stages:[
      {id:'depart',start:{kind:'time',minutes:'0'},rate:{param:'p'}},
      {id:'arrive',start:{kind:'reaches',actorId:'other',markId:'m'},rate:'0'},
    ]})
    lesson.scene.landmarks.push({id:'m',label:'М',at:'5'})
    const query: Lesson = {...lesson, question:{kind:'graphSpeed',actorId:'rider',stageId:'leg-2'}}
    expect(solve(query)).toMatchObject({status:'solved',answer:'36 км/ч'})
    expect(JSON.stringify(solve(query))).not.toContain('777')
  })

  it('rejects stale projected slopes, altered times, broken anchors, negative paths and invalid graph-speed references', () => {
    const original = declare(route())
    for (const edit of [
      (a: Actor) => { a.stages[0].rate = '99' },
      (a: Actor) => { a.stages[0].graph!.endMinutes = '12' },
      (a: Actor) => { a.initial = '3' },
      (a: Actor) => { a.stages.at(-1)!.start = {kind:'afterPrevious',minutes:'10'} },
      (a: Actor) => { a.stages[0].graph!.quantity = 'distance' },
    ]) {
      const changed = structuredClone(original)
      edit(changed.scene.actors[0])
      expect(() => validateLesson(changed)).toThrow()
    }
    expect(() => validateLesson({...original,question:{kind:'graphSpeed',actorId:'rider',stageId:'missing'}})).toThrow()
  })
})
