import type {Actor, EventFact, Landmark, Lesson, Scalar, Scene, Stage} from '../../domain/model'
import {resolveQuantity} from '../../domain/units'
import type {AuthoredCase} from './authoredCase'
import {SceneBuilder, actor, add, after, div, neg, reaches, stage, sub, time, type TaskRow} from './builder'

const speed = 'km/h'
const finishId = (id: string) => id + '-arrival'
const pier = (id: string, label: string, at: Scalar): Landmark => ({id,label,at,appearance:'pier'})
const station = (id: string, label: string, at: Scalar): Landmark => ({id,label,at,appearance:'station'})
const stop = (id: string, owner: string, at: string, docked = false): Stage => ({
  ...stage(id, reaches(owner, at), '0'), ...(docked && {docked:true}),
})
const finish = (owner: string, at: string, docked = false) => stop(finishId(owner), owner, at, docked)
const elapsed = (from: string, to: string, minutes: Scalar = '0'): EventFact =>
  ({id:'arrival-clock',kind:'elapsed',fromStageId:from,toStageId:to,minutes})

function journey(b: SceneBuilder, environment: Scene['environment'], distance: Scalar, duration: Scalar,
  landmarks: Landmark[], actors: Actor[], fact: EventFact, current?: Scalar): Lesson {
  const lesson = b.lesson({environment, period:'hour', unit:'km', extent:distance, landmarks, actors,
    duration:resolveQuantity(duration,b.parameters,'min').toString(), ...(current !== undefined && {current})},
    {kind:'parameter',paramId:b.row.question})
  lesson.eventFacts = [fact]
  return lesson
}

function asked(b: SceneBuilder, label: string): Scalar {
  return b.unknown(b.row.question, label, b.row.answer.value, speed)
}

function delayedBoats(b: SceneBuilder): Lesson {
  const d = b.given('distance','Расстояние между пристанями','km')
  const gap = b.given('delay','Задержка второго теплохода','min')
  const advantage = b.given('difference','Разность путевых скоростей',speed)
  // The timetable gives ground speeds. Changing this stated current affects
  // motion through the water while preserving both shore-based journeys.
  const current = b.given('current','Скорость течения',speed)
  const findFirst = b.row.question === 'firstSpeed'
  const target = asked(b, findFirst ? 'скорость первого теплохода относительно берега' : 'скорость второго теплохода относительно берега')
  const first = findFirst ? target : sub(target,advantage)
  const second = findFirst ? add(target,advantage) : target
  function vessel(id: string, name: string, ground: Scalar, start: Scalar): Actor {
    return {...actor(id,name,'boat','0',[stage(id+'-departure',time(start),sub(ground,current)),finish(id,'port',true)]),vessel:'ship'}
  }
  return journey(b,'river',d,div(d,first),[pier('origin','Сосны','0'),pier('port','Маяк',d)],
    [vessel('first','Первый теплоход',first,'0'),vessel('second','Второй теплоход',second,gap)],
    elapsed(finishId('first'),finishId('second')),current)
}

function lakeReturn(b: SceneBuilder): Lesson {
  const d = b.given('distance','Расстояние между пристанями','km')
  const change = b.given('difference','Прибавка скорости на обратном рейсе',speed)
  const pause = b.given('stop','Время разгрузки на обратном рейсе','min')
  const slow = asked(b,'скорость баржи на первом рейсе')
  const back = neg(add(slow,change))
  const outward = div(d,slow)
  const barge: Actor = {...actor('barge','Баржа','boat','0',[
    stage('depart',time(),slow), stage('return',reaches('barge','far'),back),
    stop('unload','barge','island',true), stage('resume',after(pause),back), finish('barge','home',true),
  ]),vessel:'barge'}
  return journey(b,'lake',d,add(outward,outward),[pier('home','Верфь','0'),pier('island','Остров',div(d,'2')),pier('far','Мельница',d)],
    [barge],elapsed('return',finishId('barge'),outward))
}

function compareRuns(b: SceneBuilder, rail: boolean): Lesson {
  const d = b.given('distance',rail ? 'Расстояние между станциями' : 'Длина рейса','km')
  const gain = b.given('saving','Разность времени в пути','min')
  const advantage = b.given('difference','Разность скоростей',rail ? 'm/min' : speed)
  const slow = asked(b,rail ? 'скорость грузового поезда' : 'скорость прежнего катера')
  const fast = add(slow,advantage)
  const point = rail ? station : pier
  function run(id: string, name: string, rate: Scalar): Actor {
    return {...actor(id,name,rail ? 'train' : 'boat','0',[stage(id+'-departure',time(),rate),finish(id,'end',!rail)]),
      trialId:name}
  }
  // Each run has its own departure as t=0. The two lines compare durations.
  return journey(b,rail ? 'rail' : 'lake',d,div(d,slow),[point('origin','Южная','0'),point('end','Северная',d)],
    [run('slow',rail ? 'Грузовой поезд' : 'Прежний катер',slow), run('fast',rail ? 'Экспресс' : 'Новый катер',fast)],
    elapsed(finishId('fast'),finishId('slow'),gain))
}

function meetAtMidpoint(b: SceneBuilder): Lesson {
  const d = b.given('distance','Расстояние между станциями','km')
  const advantage = b.given('difference','Разность скоростей поездов',speed)
  const gap = b.given('delay','Интервал между отправлениями','min')
  const fast = asked(b,'скорость поезда из Еловой')
  const slow = sub(fast,advantage)
  const half = div(d,'2')
  return journey(b,'rail',d,div(half,slow),[station('west','Луговая','0'),{id:'midpoint',label:'Середина перегона',at:half,appearance:'sign'},station('east','Еловая',d)],
    [actor('first','Поезд из Луговой','train','0',[stage('first-departure',time(),slow),stage(finishId('first'),reaches('first','midpoint'),slow)]),
      actor('second','Поезд из Еловой','train',d,[stage('second-departure',time(gap),neg(fast)),stage(finishId('second'),reaches('second','midpoint'),neg(fast))])],
    elapsed(finishId('first'),finishId('second')))
}

function roadTransfer(b: SceneBuilder): Lesson {
  const west = b.given('westRoad','Длина западной дороги','km')
  const east = b.given('eastRoad','Длина восточной дороги','km')
  const bus = b.given('busSpeed','Скорость автобуса',speed)
  const pause = b.given('stop','Продолжительность остановки фургона','min')
  const van = asked(b,'скорость фургона в движении')
  const span = add(west,east)
  const marks: Landmark[] = [{id:'west',label:'Западный посёлок',at:'0'}, {id:'hub',label:'Вокзал',at:west},
    {id:'shop',label:'Склад',at:add(west,div(east,'2'))}, {id:'east',label:'Восточный посёлок',at:span}]
  return journey(b,'road',span,div(west,bus),marks,[
    actor('bus','Автобус','car','0',[stage('bus-departure',time(),bus),finish('bus','hub')]),
    actor('van','Фургон','car',span,[stage('van-departure',time(),neg(van)),stop('load','van','shop'),
      stage('resume',after(pause),neg(van)),finish('van','hub')]),
  ],elapsed(finishId('bus'),finishId('van')))
}

type CaseSpec = Omit<AuthoredCase,'id'|'build'|'expected'> & {
  slug: string; question: string; answer: string; givens: TaskRow['givens']; model: (b: SceneBuilder) => Lesson
}
function authored({slug,question,answer,givens,model,...details}: CaseSpec): AuthoredCase {
  const id = 'practice-route-' + slug
  const expected = {value:answer,unit:speed}
  return {...details,id,expected,build:() => model(new SceneBuilder({id,title:details.title,family:details.family,question,givens,answer:expected}))}
}

const riverText = 'Между пристанями Сосны и Маяк {distance}. Два теплохода прошли этот участок вниз по реке и причалили в одно время. Второй вышел из Сосен на {delay} позже. Его скорость относительно берега была на {difference} больше, чем у первого. Скорость течения равна {current}. {question}'

export const routeCases: readonly AuthoredCase[] = [
  authored({slug:'river-first', title:'Теплоходы у Маяка: скорость первого', family:'Общее прибытие после позднего старта',
    level:'basic',topics:['math:pursuit','math:route','math:inference'], sourceIds:['reshu-basic-39503','reshu-profile-26590'],
    question:'firstSpeed',answer:'18',givens:{distance:72,delay:60,difference:6,current:2},model:delayedBoats,statementTemplate:riverText}),
  authored({slug:'river-second', title:'Теплоходы у Маяка: скорость второго', family:'Общее прибытие после позднего старта',
    level:'profile',topics:['math:pursuit','math:route','math:inference'],sourceIds:['reshu-profile-26591','reshu-basic-39569'],
    question:'secondSpeed',answer:'25',givens:{distance:100,delay:60,difference:5,current:3},model:delayedBoats,statementTemplate:riverText}),
  authored({slug:'barge-return',title:'Два рейса баржи и разгрузка на острове',family:'Одинаковая длительность прямого и обратного рейсов',
    level:'profile',topics:['math:route','math:stages','math:inference'],sourceIds:['reshu-profile-27482','reshu-basic-40121'],
    question:'outboundSpeed',answer:'18',givens:{distance:54,difference:9,stop:60},model:lakeReturn,
    statementTemplate:'Баржа прошла по озеру от Верфи до Мельницы {distance}. На обратном рейсе скорость хода была на {difference} больше. У острова на полпути баржа остановилась на {stop} для разгрузки. Обратный рейс со стоянкой занял столько же времени, сколько прямой. {question}'}),
  authored({slug:'lake-service',title:'Новый катер на озёрной линии',family:'Сравнение длительности двух рейсов',
    level:'profile',topics:['math:route','math:inference'],sourceIds:['reshu-profile-680570'],
    question:'oldSpeed',answer:'21',givens:{distance:84,difference:7,saving:60},model:b=>compareRuns(b,false),
    statementTemplate:'На озёрной линии длиной {distance} прежний катер заменили новым. Новый катер идёт на {difference} быстрее и тратит на рейс на {saving} меньше. Оба рейса сравнивают от момента отправления. {question}'}),
  authored({slug:'rail-freight',title:'Грузовой поезд и экспресс на одном перегоне',family:'Сравнение времени поездов с разными скоростями',
    level:'profile',topics:['math:route','math:inference'],sourceIds:['reshu-profile-99593'],
    question:'freightSpeed',answer:'48',givens:{distance:144,difference:400,saving:60},model:b=>compareRuns(b,true),
    statementTemplate:'Экспресс и грузовой поезд по отдельности прошли перегон длиной {distance} с постоянными скоростями. Скорость экспресса на {difference} больше. Грузовому поезду потребовалось на {saving} больше времени. {question}'}),
  authored({slug:'rail-midpoint',title:'Два поезда на середине перегона',family:'Поздний выезд и встреча на середине маршрута',
    level:'profile',topics:['math:opposite','math:route','math:inference'],sourceIds:['reshu-profile-635151'],
    question:'expressSpeed',answer:'60',givens:{distance:240,difference:12,delay:30},model:meetAtMidpoint,
    statementTemplate:'Между Луговой и Еловой {distance}. Два поезда шли по параллельным путям навстречу друг другу. Поезд из Еловой вышел на {delay} позже и шёл на {difference} быстрее. Поезда поравнялись ровно на середине перегона. {question}'}),
  authored({slug:'road-transfer',title:'Автобус и фургон к вокзалу',family:'Прибытие по разным дорогам с остановкой',
    level:'profile',topics:['math:route','math:stages','math:inference'],sourceIds:['reshu-profile-323853','reshu-profile-502291'],
    question:'vanSpeed',answer:'48',givens:{westRoad:150,eastRoad:120,busSpeed:50,stop:30},model:roadTransfer,
    statementTemplate:'С запада до вокзала {westRoad}, с востока — {eastRoad}. Автобус и фургон отправились одновременно навстречу друг другу. Автобус ехал с запада со скоростью {busSpeed}. Фургон на своей дороге сделал остановку на {stop} у склада, расположенного на полпути к вокзалу. Они прибыли к вокзалу одновременно. {question}'}),
]
