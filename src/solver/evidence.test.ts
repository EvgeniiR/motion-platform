import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { type Stage } from '../domain/model'
import { solve } from './solve'

function example(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

describe('proofs presented as tables and graphs', () => {
  it('derives the pursuit breakpoint and intersection from the edited mark, independent of playback duration', () => {
    const lesson = example('cyclist-pursuit')
    lesson.parameters.find(p => p.id === 'marker-m')!.value = '9'
    lesson.scene.duration = '100'
    const result = solve(lesson)
    expect(result.evidence).toMatchObject({
      kind: 'catch', after: '45', segmentStart: '45', rows: [
        {minutes:'0', values:['0','0']}, {minutes:'45', values:['9','0']}, {minutes:'135', values:['27','27']},
      ], series: [{intercept: '9', perMinute: '1/5'},{intercept: '0', perMinute:'3/10'}],
    })
    lesson.parameters.find(p => p.id === 'second-speed')!.given = false
    expect(solve(lesson)).toMatchObject({status:'underdetermined'})
    expect(solve(lesson).evidence).toBeUndefined()
  })

  it('plots shore positions including the delayed boat at the dock and the crossing beyond its departure', () => {
    const lesson = example('river-raft-meeting')
    const result = solve(lesson)
    expect(result).toMatchObject({answerKey:'75', evidence:{kind:'meeting', ordinal:1, after:'0', segmentStart:'20',
      rows:[{minutes:'0', values:['0','12']}, {minutes:'20', values:['1','12']}, {minutes:'75', values:['15/4','15/4']}],
      period:60, rateUnit:'км/ч', series:[
        {intercept:'1',perMinute:'1/20',water:{stillRate:'0',current:'3'}},
        {intercept:'12',perMinute:'-3/20',water:{stillRate:'-12',current:'3'}}],
      continuation:{minutes:'90',values:['9/2','3/2']}}})
    lesson.scene.duration = '60'
    lesson.parameters.find(p => p.id === 'flow')!.value = '0'
    expect(solve(lesson)).toMatchObject({answerKey:'80', evidence:{
      rows:[{minutes:'0',values:['0','12']},{minutes:'20',values:['0','12']},{minutes:'80',values:['0','0']}],
    }})
    expect(solve(lesson).evidence).not.toHaveProperty('continuation')
  })

  it('plots the stop before the meeting and keeps the encounter at a turning point only once', () => {
    const lesson = example('road-meeting-stop')
    expect(solve(lesson)).toMatchObject({answerKey:'30', evidence:{kind:'meeting', coordinateOrigin:'А', rows:[
      {minutes:'0',values:['0','10']}, {minutes:'10',values:['2','10']}, {minutes:'20',values:['4','7']},
      {minutes:'30',values:['4','4']},
    ]}})
    const stage = (id:string, minutes:string, rate:string):Stage => ({id, start:{kind:'time',minutes}, rate})
    const [runner,marker] = lesson.scene.actors
    runner.stages = [stage('out','0','60'),stage('back','10','-60'),stage('out-again','14','60')]
    marker.stages = []
    const pair = {kind:'firstCoincidence' as const, firstId:runner.id, secondId:marker.id}
    lesson.question = {...pair, afterMinutes:'0', ordinal:2}
    expect(solve(lesson)).toMatchObject({answerKey:'18', evidence:{ordinal:2, rows:[
      {minutes:'0',reason:'start'}, {minutes:'10',reason:'meeting',values:['10','10']},
      {minutes:'14',reason:'stage'}, {minutes:'18',reason:'answer',values:['10','10']},
    ]}})
    lesson.question = {...pair, afterMinutes:'10'}
    expect(solve(lesson)).toMatchObject({answerKey:'18', evidence:{after:'10', rows:[
      {minutes:'0'}, {minutes:'10',reason:'after'}, {minutes:'14'}, {minutes:'18',reason:'answer'},
    ]}})
    lesson.question = {...pair, afterMinutes:'31/2'}
    expect(solve(lesson)).toMatchObject({answerKey:'18', evidence:{after:'31/2',rows:[
      {minutes:'0'}, {minutes:'10'}, {minutes:'14'}, {minutes:'31/2',reason:'after',values:['15/2','10']}, {minutes:'18'},
    ]}})
    lesson.question = {...pair, afterMinutes:'0'}
    expect(solve(lesson).evidence).not.toHaveProperty('continuation')
    runner.initial = marker.initial
    runner.stages = []
    expect(solve(lesson)).toMatchObject({status:'unreachable'})
    expect(solve(lesson).evidence).toBeUndefined()
  })

  it('uses the scene coordinates after translation and labels only a disclosed zero landmark', () => {
    const lesson = example('road-meeting-stop')
    lesson.scene.actors[0].initial = '-5'
    lesson.scene.actors[1].initial = '5'
    lesson.scene.landmarks[0].at = '-5'
    lesson.scene.landmarks[1].at = '5'
    lesson.parameters.push({id:'origin',label:'Reference position',unit:'m',given:false,value:'0'})
    lesson.scene.landmarks.push({id:'origin',label:'Crossing',at:{param:'origin'}})
    const result = solve(lesson)
    expect(result).toMatchObject({answerKey:'30',evidence:{kind:'meeting',rows:[
      {values:['-5','5']},{values:['-3','5']},{values:['-1','2']},{values:['-1','-1']},
    ]}})
    expect(result.evidence).not.toHaveProperty('coordinateOrigin','Crossing')
    lesson.parameters.at(-1)!.given = true
    expect(solve(lesson).evidence).toMatchObject({coordinateOrigin:'Crossing'})
  })

  it('preserves a relative meeting time when the initial coordinate is free', () => {
    const lesson = example('river-raft-meeting')
    const origin = {id:'origin',label:'Origin',unit:'km',given:false,value:'47'}
    lesson.parameters.push(origin)
    const [a,b] = lesson.scene.actors
    a.initial = {param:origin.id}
    b.initial = {op:'add',left:{param:origin.id},right:'12'}
    for (const trial of ['47','-900']) {
      origin.value = trial
      const result = solve(lesson)
      expect(result).toMatchObject({status:'solved',answerKey:'75'})
      expect(result.evidence).toBeUndefined()
    }
    origin.given = true
    origin.value = '1/4'
    expect(solve(lesson).evidence).toMatchObject({rows:[
      {values:['1/4','49/4']}, {values:['5/4','49/4']}, {values:['4','4']},
    ]})
  })

  it('reads lake position at the requested time, including the stationary interval and a negative return slope', () => {
    const lesson = example('lake-return-stop')
    expect(solve(lesson)).toMatchObject({answerKey:'7/2', evidence:{kind:'route',quantity:'position',rows:[
      {minutes:'0',value:'0'}, {minutes:'40',value:'8'}, {minutes:'55',value:'8'}, {minutes:'70',value:'7/2'},
    ]}})
    const observed = solve(example('lake-crossing'))
    expect(observed.evidence).toMatchObject({quantity:'position',positionLaw:{period:60,stages:[{initial:'1',rate:'12',minutes:'0'}]},rows:[
      {minutes:'0',value:'1',calculatedStart:true,caption:'Вычисленная начальная координата'}, {minutes:'10',value:'3',givenPosition:true,caption:'Координата по условию'},
      {minutes:'30',value:'7',givenPosition:true,caption:'Координата по условию'}, {minutes:'50',value:'11'},
    ]})
    lesson.question = {kind:'position',actorId:'boat',minutes:'0'}
    expect(solve(lesson)).toMatchObject({answerKey:'0',evidence:{rows:[{minutes:'0',value:'0'}]}})
  })

  it('uses only the requested finite segment for speed, including negative and zero coordinate slopes', () => {
    const lesson = example('road-graph-cyclist')
    for (const [id, from, to, v] of [
      ['out',['0','2'],['10','5'],'18'], ['rest',['10','5'],['20','5'],'0'], ['back',['20','5'],['30','-1'],'36'],
    ] as const) {
      lesson.question = {kind:'graphSpeed',actorId:'rider',stageId:id}
      expect(solve(lesson)).toMatchObject({answerKey:v, evidence:{kind:'graphSpeed',quantity:'position',period:60,speed:v,
        from:{minutes:from[0],value:from[1]},to:{minutes:to[0],value:to[1]}}})
    }
  })

  it('builds distance from coordinate changes including a partially traversed return segment', () => {
    const lesson = example('road-graph-cyclist')
    lesson.question = {kind:'distance',actorId:'rider',minutes:'25'}
    const result = solve(lesson)
    expect(result).toMatchObject({answerKey:'6',steps:[{model:{rows:[
      {label:'0–10',values:['3','|5 − (2)| = 3']},
      {label:'10–20',values:['0','|5 − (5)| = 0']},
      {label:'20–25',values:['−3','|-1 − (5)| × 0,5 = 3']},
    ]}}]})
  })

  it('uses the proven net flow on each phase for an exact graph of the tank quantity', () => {
    const result = solve(example('tank-valves'))
    expect(result).toMatchObject({answerKey:'15/2', steps:[
      {body:expect.stringMatching(/8 − 3 = 5\sл\/мин/u), moment:{minutes:'0'}},
      {body:expect.stringContaining('12 + 5 × 4 = 32 л'), moment:{minutes:'4'}},
      {title:'Слив прекращается', body:expect.stringContaining('8 л/мин'), moment:{minutes:'4'}},
      {title:'Время до заданного объёма', body:expect.stringContaining('60 − 32 = 28 л'), moment:{minutes:'15/2'}},
    ]})
    expect(result.evidence).toMatchObject({kind:'stock', target:'60', segmentStart:'4',
      rows:[{minutes:'0',values:['12']},{minutes:'4',values:['32']},{minutes:'15/2',values:['60']}],
      series:[{intercept:'32',perMinute:'8'}],
    })
  })

  it('adds a zero-volume plateau before the direction of the flow changes', () => {
    const lesson = example('tank-valves')
    lesson.scene.actors = [{...lesson.scene.actors[0], stages: [
      {id:'empty',start:{kind:'time',minutes:'0'},rate:'-8'}, {id:'fill',start:{kind:'time',minutes:'4'},rate:'8'},
    ]}]
    const result = solve(lesson)
    const evidence = result.evidence
    expect(evidence?.kind === 'stock' && evidence.rows.map(row => [row.minutes,row.values[0]])).toEqual([
      ['0','12'],['3/2','0'],['4','0'],['23/2','60'],
    ])
    expect(result.steps.at(-1)?.model?.rows.map(row => [row.moment?.minutes, row.values])).toEqual([
      ['3/2',['−8','1,5','−8 × 1,5 = −12','0']],
      ['4',['0','2,5','0','0']],
      ['23/2',['8','60 ÷ 8 = 7,5','60','60']],
    ])
  })

  it('uses only the flow up to the requested volume when it is reached at a switch', () => {
    const lesson = example('tank-valves')
    lesson.question = {kind:'stockTarget', target:'32'}
    expect(solve(lesson)).toMatchObject({answerKey:'4', steps:[
      {methodKey:'tank-flow:mixed:1::', moment:{minutes:'0'}},
      {methodKey:'tank-target:level:rising:boundary', moment:{minutes:'4'}},
    ], evidence:{segmentStart:'0', rows:[{minutes:'0',values:['12']},{minutes:'4',values:['32']}]}})
  })

  it('explains overflow before a switch and counts the draining time from that switch', () => {
    const result = solve(example('tank-fill-and-drain'))
    expect(result).toMatchObject({answerKey:'13', steps:[
      {moment:{minutes:'0'}},
      {body:expect.stringContaining('лишняя вода переливается через край'), moment:{minutes:'5'}},
      {body:expect.stringContaining('Подача воды прекращается. Начинается слив воды.'), moment:{minutes:'5'}},
      {title:'Когда бак опустеет', body:expect.stringContaining('5 + 8 = 13 мин'), moment:{minutes:'13'}},
    ], evidence:{rows:[
      {minutes:'0',values:['16']},{minutes:'3',values:['40']},{minutes:'5',values:['40']},{minutes:'13',values:['0']},
    ]}})
    expect(result.steps[1].body).toContain('40 − 16 = 24 л')
    expect(result.steps[1].body).toContain('24 ÷ 8 = 3 мин')
    expect(result.steps[1].body).toContain('С 3 до 5 мин в баке 40 л')
  })

  it('shows each simultaneous measured flow and its sum in one table', () => {
    const result = solve(example('practice-flow-rock-pool'))
    expect(result).toMatchObject({answerKey:'10', steps:[
      {moment:{minutes:'0'},model:{rows:[
        {values:['420 ÷ 20 = 21']},{values:['420 ÷ 30 = 14']},{values:['420 ÷ 60 = 7']},
        {total:true,values:['21 + 14 + 7 = 42']},
      ]}},
      {title:'Время до заданного объёма',body:expect.stringContaining('420 ÷ 42 = 10 мин'),moment:{minutes:'10'}},
    ]})
  })

  it('shows the initial worker and output together while retaining each stage time', () => {
    const result = solve(example('shared-order'))
    expect(result).toMatchObject({answerKey:'336', steps:[
      {body:expect.stringMatching(/Алексей.*6 шт\.\/ч.*6 × 2 = 12 шт\./u),moment:{minutes:'120'}},
      {body:expect.stringContaining('Нина присоединяется'),moment:{minutes:'120'}},
      {model:{rows:[{moment:{minutes:'120'}},{moment:{minutes:'336'}}]},moment:{minutes:'336'}},
      {body:'5,6 ч = 336 мин.',moment:{minutes:'336'}},
    ]})
  })

  it('graphs combined work when the individual shares are unknown, without choosing illustrative rates', () => {
    const lesson = example('shared-order')
    const unknown = lesson.parameters.find(p => p.id === 'alex-rate')!
    unknown.given = false
    lesson.scene.actors[1].stages = [{id:'nina-start',start:{kind:'time',minutes:'0'},
      rate:{op:'sub',left:'10',right:{param:unknown.id}}}]
    const first = solve(lesson).evidence
    expect(first).toMatchObject({kind:'stock', series:[{intercept:'0', perMinute:'1/6'}],
      rows:[{minutes:'0',values:['0']},{minutes:'288',values:['48']}],
    })
    unknown.value = '999'
    expect(solve(lesson).evidence).toEqual(first)
  })

  it('retains the ordinary explanation for a family without a proven figure', () => {
    const result = solve(example('track-lap'))
    expect(result.status).toBe('solved')
    expect(result.steps.length).toBeGreaterThan(0)
    expect(result.evidence).toBeUndefined()
  })
})
