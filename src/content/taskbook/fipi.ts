import type {Actor, Landmark, Lesson, Scalar, Scene, Stage} from '../../domain/model'
import {resolveQuantity} from '../../domain/units'
import {SceneBuilder, actor, add, after, div, mul, neg, reaches, stage, sub, time, type TaskRow} from './builder'
import {road} from './road'

export interface FipiExample {
  id: string
  title: string
  practiceFamily: string
  statementTemplate: string
  build(): Lesson
}

const speed = 'km/h'
const mark = (id: string, label: string, at: Scalar): Landmark => ({id, label, at})
const arrived = (id: string, destination: string): Stage => stage(id + '-arrives', reaches(id, destination), '0')
const stopsAt = (id: string, boat: string, destination: string): Stage =>
  ({...stage(id, reaches(boat, destination), '0'), docked:true})
const asked = (b: SceneBuilder) => ({kind:'parameter' as const, paramId:b.row.question})
const answerTrial = (b: SceneBuilder, label: string, unit: string) => b.unknown(b.row.question, label, b.row.answer.value, unit)
function route(b: SceneBuilder, extent: Scalar, elapsed: Scalar, actors: Actor[], landmarks: Landmark[], environment: Scene['environment'] = 'road'): Scene {
  return {environment, unit:'km', period:'hour', extent, actors, landmarks,
    duration:resolveQuantity(elapsed, b.parameters, 'min').toString()}
}

function average(b: SceneBuilder): Lesson {
  const bySea = b.row.givens.thirdSpeed === undefined
  const rates = [b.given('firstSpeed', bySea ? 'Средняя скорость на яхте' : 'Скорость на первой трети', speed),
    b.given('secondSpeed', bySea ? 'Скорость в самолёте' : 'Скорость на второй трети', speed)]
  if (!bySea) rates.push(b.given('thirdSpeed', 'Скорость на последней трети', speed))
  // Each equal leg has an arbitrary positive length. Its common factor cancels
  // when total distance is divided by total time. The playback uses a trial length.
  const leg = b.unknown('legLength', 'Длина одного участка для иллюстрации', 30, 'km')
  const count = String(rates.length)
  const stops = [mark('origin', 'А', '0'), ...rates.map((_, i) =>
    mark('point-' + (i + 1), bySea ? (i === 0 ? 'Б' : 'А') : (i === 2 ? 'Финиш' : 'Граница ' + (i + 1)), mul(leg, String(i + 1))))]
  if (bySea) stops.pop()
  const stages = rates.map((v, i) => stage('leg-' + (i + 1), i ? reaches('traveller', 'point-' + i) : time(), bySea && i === 1 ? neg(v) : v))
  stages.push(arrived('traveller', bySea ? 'origin' : 'point-3'))
  const person = actor('traveller', bySea ? 'Путешественник' : 'Автомобиль', bySea ? 'marker' : 'car', '0', stages)
  const elapsed = rates.map(v => div(leg, v)).reduce(add)
  return b.lesson(route(b, bySea ? leg : mul(leg, count), elapsed, [person], stops, bySea ? 'lake' : 'road'),
    {kind:'averageSpeed',actorId:'traveller',fromMinutes:'0',toStageId:'traveller-arrives'})
}

function meeting(b: SceneBuilder): Lesson {
  const d = b.given('distance', 'Расстояние АБ', 'km')
  const speedAsked = b.row.question === 'firstSpeed'
  let first: Scalar, second: Scalar, where: Scalar, elapsed: Scalar
  let fromB: Scalar | undefined
  let delay: Scalar = '0'
  if (speedAsked) {
    elapsed = b.given('elapsed', 'Время до встречи', 'h')
    fromB = b.given('fromB', 'От города Б до встречи', 'km')
    where = sub(d, fromB)
    first = answerTrial(b, 'Скорость автомобиля из города А', speed)
    second = div(fromB, elapsed)
  } else {
    first = b.given('firstSpeed', 'Скорость автомобиля из А', speed)
    second = b.given('secondSpeed', 'Скорость автомобиля из Б', speed)
    delay = b.given('delay', 'Время между выездами', 'h')
    where = answerTrial(b, 'Расстояние от города А до встречи', 'km')
    elapsed = div(where, first)
  }
  const marks = [mark('a','А','0'), mark('meet','Встреча',where), mark('b','Б',d)]
  const cars = [actor('a-car','Автомобиль из А','car','0',[stage('a-start',time(),first), arrived('a-car','meet')]),
    actor('b-car','Автомобиль из Б','car',d,[stage('b-start',time(delay),neg(second)), arrived('b-car','meet')])]
  const lesson = b.lesson(route(b, d, elapsed, cars, marks), asked(b))
  lesson.eventFacts = fromB ? [
    {id:'at-meeting-time', kind:'elapsed', fromStageId:'a-start', toStageId:'a-car-arrives', minutes:elapsed},
    {id:'path-to-meeting', kind:'distanceAtStage', stageId:'a-car-arrives', actorId:'b-car', distance:fromB},
  ] : [{id:'same-meeting-time', kind:'elapsed', fromStageId:'a-car-arrives', toStageId:'b-car-arrives', minutes:'0'}]
  return lesson
}

function equalArrival(b: SceneBuilder): Lesson {
  const below = b.given('difference', 'Разность начальных скоростей', speed)
  const last = b.given('lastSpeed', 'Скорость на оставшейся части', speed)
  const lower = b.given('lower', 'Строгая нижняя граница скорости', speed)
  const fraction = b.given('fraction', 'Доля дороги до смены скорости', '')
  b.parameters.find(p => p.id === 'fraction')!.domain = {min:'0',minExclusive:true,max:'1',maxExclusive:true}
  const first = answerTrial(b, 'Скорость первого автомобиля', speed)
  const excess = b.unknown('excess', 'Превышение нижней границы', 33, speed)
  b.eq(first, add(lower, excess), speed)
  const slower = sub(first, below)
  b.eq(div('1', first), add(div(fraction, slower), div(sub('1', fraction), last)), 'h/km')
  const distance = b.unknown('distance', 'Длина маршрута для иллюстрации', 126, 'km')
  const marks = [mark('a','А','0'), mark('change','Смена скорости',mul(distance,fraction)), mark('b','Б',distance)]
  const cars = [actor('first','Первый автомобиль','car','0',[stage('first-start',time(),first),arrived('first','b')]),
    actor('second','Второй автомобиль','car','0',[stage('second-start',time(),slower),
      stage('change-speed',reaches('second','change'),last),arrived('second','b')])]
  return b.lesson(route(b, distance, div(distance,first), cars, marks), asked(b))
}

function bikeReturn(b: SceneBuilder): Lesson {
  const d = b.given('distance', 'Длина дороги АБ', 'km')
  const extra = b.given('extra', 'Прибавка скорости', speed)
  const pause = b.given('stop', 'Продолжительность остановки', 'h')
  const back = answerTrial(b, 'Скорость велосипедиста на обратном пути', speed)
  const out = sub(back,extra)
  const elapsed = div(d,out)
  b.eq(elapsed, add(div(d,back),pause), 'h')
  // The two clocks each start at departure. The unknown stop position affects
  // the return trace but cancels from its total time.
  const location = b.unknown('stopFraction','Положение остановки в долях маршрута', '1/2','1',
    {min:'0',minExclusive:true,max:'1',maxExclusive:true})
  const marks = [mark('a','А','0'),mark('rest','Остановка',mul(d,location)),mark('b','Б',d)]
  const runs = [actor('out','День 1 · туда','cyclist','0',[stage('out-start',time(),out),arrived('out','b')]),
    actor('back','День 2 · обратно','cyclist',d,[stage('back-start',time(),neg(back)),
      stage('pause',reaches('back','rest'),'0'),stage('resume',after(pause),neg(back)),arrived('back','a')])]
  runs[0].trialId = 'Первый день'
  runs[1].trialId = 'Второй день'
  return b.lesson(route(b,d,elapsed,runs,marks),asked(b))
}

function measuredRates(b: SceneBuilder): Lesson {
  const tank = b.row.family === 'tank-inverse-rate'
  const unit = tank ? 'L' : 'item'
  const period = tank ? 'min' : 'h'
  const rateUnit = unit + '/' + period
  const amount = b.given('amount', tank ? 'Вместимость резервуара' : 'Объём заказа', unit)
  const difference = b.given('difference', tank ? 'Разность расходов' : 'Разность производительностей',rateUnit)
  const gap = b.given('gap', 'Разность времени выполнения', period)
  const slow = answerTrial(b, tank ? 'Расход первой трубы' : 'Производительность второго рабочего',rateUnit)
  const fast = add(slow,difference)
  const slowTime = div(amount,slow)
  const fastTime = div(amount,fast)
  b.eq(sub(slowTime,fastTime),gap,period)
  // For independent fill tests the displayed reservoir is connected to the
  // first pipe only. Simultaneously opening both pipes would be another problem.
  const actors = tank ? [actor('first','Первая труба','inlet','0',[stage('open',time(),slow),stage('full',time(slowTime),'0')])] :
    [actor('first','Первый рабочий','worker','0',[stage('first-start',time(),fast),stage('first-end',time(fastTime),'0')]),
      actor('second','Второй рабочий','worker','0',[stage('second-start',time(),slow),stage('second-end',time(slowTime),'0')])]
  return b.lesson({environment:tank ? 'tank':'work', unit, period:tank ? 'minute':'hour', initialStock:'0', actors, landmarks:[],
    extent:tank ? amount:mul('2',amount),duration:resolveQuantity(slowTime,b.parameters,'min').toString()},asked(b))
}

function riverVoyage(b: SceneBuilder): Lesson {
  const withRaft = b.row.question === 'boatSpeed'
  const d = b.given('distance','Расстояние между пристанями','km')
  const own = withRaft ? answerTrial(b,'v',speed) : b.given('boatSpeed','Собственная скорость теплохода',speed)
  const current = withRaft ? b.given('current','Скорость течения',speed) : answerTrial(b,'c',speed)
  const delay = withRaft ? b.given('delay','Задержка старта яхты','h') : '0'
  const stop = withRaft ? undefined : b.given('stop','Стоянка теплохода','h')
  const path = withRaft ? b.given('raftDistance','Путь плота к возвращению яхты','km') : undefined
  const elapsed = path ? div(path,current) : b.given('total','Время рейса со стоянкой','h')
  const boat = actor('boat', withRaft ? 'Яхта' : 'Теплоход','boat','0',[
    stage('leave',time(delay),own),
    ...(stop ? [stopsAt('moored','boat','b'),stage('turn',after(stop),neg(own))] : [stage('turn',reaches('boat','b'),neg(own))]),
    stopsAt('home','boat','a')])
  if (!withRaft) boat.vessel = 'ship'
  const actors = withRaft ? [boat,actor('raft','Плот','raft','0',[stage('launch',time(),'0')])] : [boat]
  const scene = route(b,d,elapsed,actors,[mark('a','А','0'),mark('b','Б',d)],'river')
  const lesson = b.lesson({...scene,current},asked(b))
  lesson.eventFacts = [path ? {id:'raft-at-return',kind:'distanceAtStage',stageId:'home',actorId:'raft',distance:path}
    : {id:'total-time',kind:'elapsed',fromStageId:'leave',toStageId:'home',minutes:elapsed}]
  return lesson
}

function garden(b: SceneBuilder): Lesson {
  const actors = [actor('julia','Юля','worker','0',[]),actor('ulia','Уля','worker','0',[])]
  const lesson = b.lesson({environment:'work',unit:'job',period:'minute',initialStock:'0',extent:'1',duration:'120',actors,landmarks:[]},
    {kind:'stockTarget',target:'1'})
  lesson.workComparison = {actorIds:['julia','ulia'],questionRun:'first',facts:[
    {id:'joint',kind:'completion',run:'together',value:String(b.row.givens.joint),unit:'min'},
    {id:'solo',kind:'completion',run:'second',value:String(b.row.givens.solo),unit:'min'}]}
  return lesson
}

function example(code: string, title: string, family: string, question: string, givens: TaskRow['givens'],
  value: string, unit: string, statementTemplate: string, make: (b: SceneBuilder) => Lesson): FipiExample {
  const id = 'fipi-mr' + code
  return {id,title,practiceFamily:family,statementTemplate,build:() => make(new SceneBuilder({
    id,title,family,question,givens,answer:{value,unit},
  }))}
}

export const fipiExamples: readonly FipiExample[] = [
  example('2026-basic-20.1','Через море и обратно по воздуху','road-average-distance','averageSpeed',
    {firstSpeed:18,secondSpeed:306},'34',speed,
    'Путешественник добрался на другой берег на яхте. На переходе его средняя скорость составила {firstSpeed}. Обратный путь такой же длины он преодолел на спортивном самолёте со скоростью {secondSpeed}. {question}',average),
  example('2026-basic-20.2','Три трети автомобильной трассы','road-average-distance','averageSpeed',
    {firstSpeed:30,secondSpeed:150,thirdSpeed:100},'60',speed,
    'Разделим автомобильный маршрут на три равные части. Скорость машины на них последовательно составляла {firstSpeed}, {secondSpeed} и {thirdSpeed}. {question}',average),
  example('2026-basic-20.3','От места встречи до города Б','road-opposite-delay','firstSpeed',
    {distance:320,elapsed:2,fromB:170},'75',speed,
    'Города А и Б соединяет дорога длиной {distance}. Из каждого города в один момент отправилось по машине навстречу другой. Через {elapsed} машины поравнялись. От этого места до города Б ещё {fromB}. {question}',meeting),
  example('2026-basic-20.4','Где встретятся машины из А и Б?','road-opposite-delay','meetingPoint',
    {distance:610,firstSpeed:50,secondSpeed:90,delay:1},'250','km',
    'По дороге АБ длиной {distance} первая машина едет из А со скоростью {firstSpeed}. Встречная машина отправилась из Б через {delay} после первой. Её скорость равна {secondSpeed}. {question}',meeting),
  example('2026-profile-10.1','Два рабочих и одинаковые заказы','work-inverse-rate','secondRate',
    {amount:192,difference:4,gap:4},'12','item/h',
    'Оба рабочих получают одинаковый заказ объёмом {amount} и выполняют его по отдельности. У первого производительность выше на {difference}, поэтому он заканчивает свою партию на {gap} раньше второго. {question}',measuredRates),
  example('2026-profile-10.2','Один финиш при разных скоростях','road-equal-arrival','firstSpeed',
    {fraction:'1/2',difference:7,lastSpeed:72,lower:30},'63',speed,
    'Две машины выезжают из А вместе и в один момент достигают Б. Первая сохраняет постоянную скорость выше {lower}. Вторая машина проходит долю {fraction} всего пути со скоростью на {difference} ниже скорости первой. Затем она едет со скоростью {lastSpeed}. {question}',equalArrival),
  example('2026-profile-10.3','Обратный велопробег с остановкой','road-recover-delay','returnSpeed',
    {distance:128,extra:8,stop:8},'16',speed,
    'В первый день велосипедист проехал из А в Б расстояние {distance} с постоянной скоростью. На следующий день он вернулся той же дорогой. На обратных участках движения его скорость была выше на {extra}. Вместе с остановкой на {stop} обратный рейс занял столько же времени, сколько первый. Часы каждой поездки отсчитывают время от её старта. {question}',bikeReturn),
  example('2026-profile-10.4','Два испытания одного резервуара','tank-inverse-rate','firstRate',
    {amount:104,difference:5,gap:5},'8','L/min',
    'Пустой резервуар вмещает {amount}. В одном опыте его наполняют только первой трубой, в другом — только второй. Расход первой меньше на {difference}, и для наполнения ей требуется на {gap} больше. На сцене показан опыт с первой трубой. {question}',measuredRates),
  example('2026-profile-10.5','Скорость победителя велопробега','road-time-gap','fasterSpeed',
    {distance:220,speedDifference:9,timeDifferenceHours:9},'20',speed,
    'Два велосипедиста стартуют одновременно и едут по одной трассе длиной {distance}. Первый движется на {speedDifference} быстрее второго. Между их финишами прошло {timeDifferenceHours}. {question}',b => {
      const lesson = road(b.row)
      lesson.scene.actors[0].name = 'Второй велосипедист'
      lesson.scene.actors[1].name = 'Первый велосипедист'
      lesson.parameters.find(p => p.id === 'fasterSpeed')!.label = 'Скорость велосипедиста, финишировавшего первым'
      return lesson
    }),
  example('2026-profile-10.6','Теплоход возвращается к причалу','river-return-dwell','current',
    {distance:468,boatSpeed:22,stop:3,total:47},'4',speed,
    'Теплоход с собственной скоростью {boatSpeed} спускается по реке на {distance}. На нижней пристани он стоит {stop}, а затем поднимается к месту старта. Между отплытием и возвращением проходит {total}. {question}',riverVoyage),
  example('2026-profile-10.8','Яхта идёт вслед за плотом','river-raft-return','boatSpeed',
    {distance:192,delay:3,raftDistance:92,current:4},'20',speed,
    'Плот уходит от верхней пристани вместе с течением, скорость которого {current}. Через {delay} вслед за ним отправляется яхта. Она проходит {distance} до нижней пристани и сразу поворачивает к месту старта. Когда яхта возвращается, плот уже в {raftDistance} от верхней пристани. {question}',riverVoyage),
  example('2025-profile-10.1','Сколько времени нужно Юле на грядку?','work-combined','juliaTime',
    {joint:24,solo:120},'30','min',
    'Юля и Уля пропалывают одну и ту же грядку в разных опытах. {fact-joint} {fact-solo} {question}',garden),
]
