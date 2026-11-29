import { pairedRates } from './pairedRates'
import { type Actor, type Scalar } from '../../domain/model'
import { resolveQuantity } from '../../domain/units'
import type { AuthoredCase } from './authoredCase'
import { actor, add, div, SceneBuilder, stage, time, type TaskRow } from './builder'

const rateUnit = 'L/min'
const names = ['Первая труба', 'Вторая труба', 'Третья труба']
function pipe(index: number, rate: Scalar, limit?: Scalar): Actor {
  const id = 'pipe-' + (index + 1)
  const stages = [stage(id + '-open', time(), rate)]
  if (limit !== undefined) stages.push(stage(id + '-full', {kind:'distance', actorId:id, distance:limit}, '0'))
  return actor(id, names[index], 'inlet', '0', stages)
}

interface FlowSpec {
  key: string
  title: string
  bank: string
  family: 'separate' | 'individual' | 'pairs' | 'different-target' | 'together-difference'
  givens: Record<string, string | number>
  question: string
  expected: string
  trial?: number
  wording: string
}

const specs: FlowSpec[] = [
  {key:'matching-cisterns', title:'Две одинаковые цистерны', bank:'profile-26598', family:'separate',
    givens:{firstVolume:144, rateGap:6, timeGap:4}, question:'fastRate', expected:'18', trial:12,
    wording:'На стенде две одинаковые пустые цистерны по {firstVolume}. Каждую цистерну заполняют своей трубой. Вторая подаёт на {rateGap} больше первой и заканчивает наполнение на {timeGap} раньше.'},
  {key:'greenhouse-lines', title:'Проверка линий полива', bank:'profile-26599', family:'separate',
    givens:{firstVolume:180, secondVolume:120, rateGap:3, timeGap:7}, question:'slowRate', expected:'12', trial:12,
    wording:'При проверке полива первая линия наполнила отдельную ёмкость объёмом {firstVolume}, вторая — другую ёмкость объёмом {secondVolume}. Расход второй линии на {rateGap} больше. Первое наполнение длилось на {timeGap} дольше второго.'},
  {key:'wash-station', title:'Мерные баки мойки', bank:'profile-26600', family:'separate',
    givens:{firstVolume:264, secondVolume:240, rateGap:4, timeGap:7}, question:'fastRate', expected:'16', trial:12,
    wording:'На мойке сравнивают две трубы с постоянным расходом. Первая наполняет свой пустой бак объёмом {firstVolume}, вторая — свой бак объёмом {secondVolume}. У второй расход больше на {rateGap}, а время наполнения меньше на {timeGap}.'},
  {key:'reservoir-inspection', title:'Замеры на насосной станции', bank:'basic-39999', family:'separate',
    givens:{firstVolume:240, secondVolume:180, rateGap:6, timeGap:10}, question:'slowRate', expected:'12', trial:12,
    wording:'Первая труба наполнила измерительный бак объёмом {firstVolume}. Вторую испытали отдельно с баком объёмом {secondVolume}. Расход первой трубы меньше расхода второй на {rateGap}. Первый опыт занял на {timeGap} больше второго.'},
  {key:'orchard-pumps', title:'Поливочный запас питомника', bank:'profile-99615', family:'individual',
    givens:{volume:360, timeA:24, timeB:36, timeC:72}, question:'finish', expected:'12',
    wording:'Для полива нужно набрать {volume} в пустую цистерну. Каждый из трёх насосов уже испытали отдельно с тем же объёмом воды. Первый перекачал его за {timeA}, второй за {timeB}, третий за {timeC}. Теперь включают все насосы сразу. Их расходы постоянны и складываются.'},
  {key:'rock-pool', title:'Сезонное заполнение пруда', bank:'basic-118555', family:'individual',
    givens:{volume:420, timeA:20, timeB:30, timeC:60}, question:'finish', expected:'10',
    wording:'Три насоса заполняют пустой декоративный пруд до объёма {volume}. По отдельности им потребовалось бы соответственно {timeA}, {timeB} и {timeC}. Насосы включают одновременно. Каждый сохраняет свой расход.'},
  {key:'paired-pump-tests', title:'Пуск насосов попарно', bank:'profile-323852', family:'pairs',
    givens:{volume:360, timeAB:12, timeAC:15, timeBC:20}, question:'finish', expected:'10',
    wording:'При каждой проверке в пустой резервуар наливают {volume}. Первая и вторая трубы вместе делают это за {timeAB}, первая и третья за {timeAC}, вторая и третья за {timeBC}. Во всех опытах расход каждой открытой трубы одинаков. Теперь открывают все три.'},
  {key:'aquarium-tests', title:'Три линии пополнения аквариума', bank:'basic-505384', family:'pairs',
    givens:{volume:480, timeAB:12, timeAC:16, timeBC:24}, question:'finish', expected:'32/3',
    wording:'В аквариум доливают {volume}. В опыте с первой и второй линиями на это уходит {timeAB}, с первой и третьей — {timeAC}, со второй и третьей — {timeBC}. Расходы отдельных линий постоянны. Все три линии открывают вместе.'},
  {key:'calibrated-pumps', title:'От мерной канистры к большой бочке', bank:'profile-99620', family:'different-target',
    givens:{sample:12,timeA:3,timeB:6,volume:90}, question:'finish', expected:'15',
    wording:'Первый насос наполняет мерную канистру объёмом {sample} за {timeA}, а второй такую же канистру за {timeB}. У насосов постоянные расходы. Оба насоса одновременно включили для наполнения пустой бочки объёмом {volume}.'},
  {key:'cistern-time-gap', title:'Время второй трубы на водонапорной башне', bank:'profile-99619', family:'together-difference',
    givens:{volume:240, jointly:6, difference:5}, question:'fastTime', expected:'10',
    wording:'На водонапорной башне проверили две трубы с постоянным расходом. {setup} {fact-joint} {fact-gap}'},
]

function makeLesson(spec: FlowSpec, id: string) {
  const row: TaskRow = {id,title:spec.title,family:spec.family,question:spec.question,givens:spec.givens,answer:{value:'',unit:''}}
  const b = new SceneBuilder(row)
  function given(key: string, label: string, unit: string) {
    const value = b.given(key, label, unit)
    b.parameters.at(-1)!.domain = {min:'0', minExclusive:true}
    return value
  }
  const amount = (key: string, label: string) => given(key, label, 'L')
  const measured = (key: string, label: string) => given(key, label, 'min')
  const base = {environment:'tank' as const, unit:'L', period:'minute' as const, initialStock:'0', landmarks:[]}
  if (spec.family === 'together-difference') {
    const volume = String(spec.givens.volume)
    const actors = [0,1].map(i => ({...pipe(i,'0'), stages:[]}))
    const lesson = b.lesson({...base,extent:volume,duration:'60',actors}, {kind:'stockTarget',target:volume})
    lesson.workComparison = {actorIds:[actors[0].id,actors[1].id],questionRun:'second',facts:[
      {id:'joint', kind:'completion',run:'together',value:String(spec.givens.jointly),unit:'min'},
      {id:'gap', kind:'difference',longer:'first',value:String(spec.givens.difference),unit:'min'},
    ]}
    return lesson
  }
  if (spec.family === 'separate') {
    const firstVolume = amount('firstVolume','Объём первой ёмкости')
    const secondVolume = 'secondVolume' in spec.givens ? amount('secondVolume','Объём второй ёмкости') : firstVolume
    const gap = given('rateGap','Разность расходов',rateUnit)
    const timeGap = measured('timeGap','Разность времени наполнения')
    const slow = b.unknown('slowRate','Расход первой трубы',spec.trial!,rateUnit)
    const fast = b.unknown('fastRate','Расход второй трубы',spec.trial! + Number(spec.givens.rateGap),rateUnit)
    b.eq(fast, add(slow,gap),rateUnit)
    const slowTime = div(firstVolume,slow)
    const scene = {...base,independentStocks:true as const,extent:add(firstVolume,secondVolume),
      duration:resolveQuantity(slowTime,b.parameters,'min').toString(),
      actors:[pipe(0,slow,firstVolume),pipe(1,fast,secondVolume)]}
    const lesson = b.lesson(scene,{kind:'parameter',paramId:spec.question})
    lesson.eventFacts = [{id:'finish-gap',kind:'elapsed',fromStageId:'pipe-2-full',toStageId:'pipe-1-full',minutes:timeGap}]
    return lesson
  }
  const volume = amount('volume','Объём для общего наполнения')
  let rates: Scalar[]
  if (spec.family === 'pairs') {
    const ab = div(volume,measured('timeAB','Время первой и второй труб'))
    const ac = div(volume,measured('timeAC','Время первой и третьей труб'))
    const bc = div(volume,measured('timeBC','Время второй и третьей труб'))
    rates = pairedRates(b,ab,ac,bc,rateUnit,names.map(name => 'Расход · ' + name)).rates
  } else {
    const sample = spec.family === 'different-target' ? amount('sample','Объём мерной канистры') : volume
    const keys = spec.family === 'different-target' ? ['timeA','timeB'] : ['timeA','timeB','timeC']
    rates = keys.map((key,i) => div(sample,measured(key,'Время отдельно · ' + names[i])))
  }
  const duration = resolveQuantity(div(volume,rates.reduce(add)),b.parameters,'min').toString()
  return b.lesson({...base,extent:volume,duration,actors:rates.map((rate,i) => pipe(i,rate))},
    {kind:'stockTarget',target:volume,answerUnit:'min'})
}

export const flowCases: readonly AuthoredCase[] = specs.map(spec => {
  const id = 'practice-flow-' + spec.key
  return {id,title:spec.title,level:spec.bank.startsWith('basic') ? 'basic' : 'profile',
    family:spec.family === 'separate' ? 'Сравнение расходов в независимых опытах' : 'Совместная работа труб',
    topics:['math:rates','math:comparison'], sourceIds:['reshu-' + spec.bank],
    statementTemplate:spec.wording + ' {question}', build:() => makeLesson(spec,id),
    expected:{value:spec.expected,unit:spec.family === 'separate' ? rateUnit : 'min'}}
})
