import type { Actor, Landmark, Lesson, Scalar, Scene } from '../../domain/model'
import { resolveQuantity } from '../../domain/units'
import type { AuthoredCase } from './authoredCase'
import { SceneBuilder, actor, add, div, mul, neg, reaches, stage, time, type TaskRow } from './builder'

function example(metadata: Omit<AuthoredCase, 'build'>, question: string, givens: TaskRow['givens'],
  make: (b: SceneBuilder) => Lesson): AuthoredCase {
  return {...metadata, build:() => make(new SceneBuilder({...metadata, question, givens, answer:metadata.expected}))}
}
const speedUnit = 'km/h'
const stop = (id: string, landmarkId: string) => stage(id + '-arrives', reaches(id, landmarkId), '0')
function roadScene(b: SceneBuilder, extent: Scalar, horizon: Scalar, actors: Actor[], landmarks: Landmark[], unit = 'km'): Scene {
  return {environment:'road', period:'hour', unit, extent, actors, landmarks,
    duration:resolveQuantity(horizon, b.parameters, 'min').toString()}
}

function oppositeDurations(b: SceneBuilder): Lesson {
  const meeting = b.given('meeting', 'Время до встречи', 'min')
  const lead = b.given('lead', 'На сколько раньше приехал курьер', 'h')
  const fast = b.unknown('courierTime', 'Время курьера в пути', 2, 'h')
  const slow = b.unknown('riderTime', 'Время велосипедистки в пути', 6, 'h')
  b.eq(add(fast, lead), slow, 'h')
  // In the meeting interval the two fractions of the full course add to one.
  b.eq(add(div(meeting, fast), div(meeting, slow)), '1', '1')
  const actors = [
    actor('courier', 'Автокурьер', 'car', '0', [stage('courier-start', time(), div('1', fast)), stop('courier', 'mill')]),
    actor('rider', 'Велосипедистка', 'cyclist', '100', [stage('rider-start', time(), neg(div('1', slow))), stop('rider', 'station')]),
  ]
  return b.lesson(roadScene(b, '100', slow, actors, [
    {id:'station', label:'Станция', at:'0'}, {id:'mill', label:'Мельница', at:'100'},
  ], '%'), {kind:'parameter', paramId:'riderTime'})
}

function hillside(b: SceneBuilder): Lesson {
  const distance = b.given('distance', 'Длина тропы', 'km')
  const totalTime = b.given('totalTime', 'Время на всей тропе', 'h')
  const descentTime = b.given('descentTime', 'Время спуска', 'h')
  const climbTime = b.unknown('climbTime', 'Время подъёма', 3, 'h')
  b.eq(add(climbTime, descentTime), totalTime, 'h')
  const gain = b.given('gain', 'Прибавка скорости на спуске', speedUnit)
  const climb = b.unknown('climb', 'Скорость на подъёме', 3, speedUnit)
  const descent = b.unknown('descent', 'Скорость на спуске', 5, speedUnit)
  b.eq(add(climb, gain), descent, speedUnit)
  const summit = mul(climbTime, climb)
  b.eq(add(summit, mul(descentTime, descent)), distance, 'km')
  const walker = actor('walker', 'Проводник', 'runner', '0', [
    stage('climb-start', time(), climb), stage('over-saddle', reaches('walker', 'summit'), descent), stop('walker', 'shelter'),
  ])
  return b.lesson(roadScene(b, distance, totalTime, [walker], [
    {id:'valley', label:'Долина', at:'0'}, {id:'summit', label:'Перевал', at:summit}, {id:'shelter', label:'Приют', at:distance},
  ]), {kind:'parameter', paramId:'descent'})
}

function afterOvertake(b: SceneBuilder): Lesson {
  const van = b.given('van', 'Скорость фургона', speedUnit)
  const bus = b.given('bus', 'Скорость автобуса', speedUnit)
  const elapsed = b.given('elapsed', 'Время после обгона', 'min')
  // Both positions coincide at the marker. Playback starts at the overtake.
  const actors = [actor('van', 'Фургон', 'car', '0', [stage('van-pass', time(), van)]),
    actor('bus', 'Автобус', 'car', '0', [stage('bus-pass', time(), bus)])]
  return b.lesson(roadScene(b, mul(van, elapsed), elapsed, actors, [{id:'pass', label:'Место обгона', at:'0'}]),
    {kind:'separation', firstId:'bus', secondId:'van', minutes:elapsed})
}

function alternateMeeting(b: SceneBuilder): Lesson {
  const distance = b.given('distance', 'Длина велодорожки', 'km')
  const actualTime = b.given('actualTime', 'Время до встречи на тренировке', 'h')
  const alternateTime = b.given('alternateTime', 'Время до встречи по плану', 'h')
  const increase = b.given('increase', 'Прибавка к скорости Оли', speedUnit)
  const factor = b.given('factor', 'Во сколько раз изменится скорость Тимура', '')
  const first = b.unknown('firstSpeed', 'Скорость Оли на тренировке', 16, speedUnit)
  const second = b.unknown('secondSpeed', 'Скорость Тимура на тренировке', 14, speedUnit)
  const plans = [
    {id:'actual', label:'Тренировка', duration:actualTime, left:first, right:second},
    {id:'alternate', label:'План', duration:alternateTime, left:add(first, increase), right:mul(second, factor)},
  ]
  const riders: Actor[] = []
  const marks: Landmark[] = [{id:'garden', label:'Сад', at:'0'}, {id:'quay', label:'Причал', at:distance}]
  for (const run of plans) {
    b.eq(mul(run.duration, add(run.left, run.right)), distance, 'km')
    const meeting = run.id + '-meeting'
    marks.push({id:meeting, label:run.label + ' · встреча', at:mul(run.duration, run.left)})
    for (const [id, name, start, speed] of [
      [run.id + '-olya', 'Оля', '0', run.left],
      [run.id + '-timur', 'Тимур', distance, neg(run.right)],
    ] as const) {
      riders.push({...actor(id, run.label + ' · ' + name, 'cyclist', start, [stage(id + '-start', time(), speed), stop(id, meeting)]),
        trialId:run.label})
    }
  }
  return b.lesson(roadScene(b, distance, actualTime, riders, marks), {kind:'parameter', paramId:'secondSpeed'})
}

export const linearRelationsCases: readonly AuthoredCase[] = [
  example({id:'road-courier-rider-duration', title:'От станции до мельницы', family:'Время в пути по встрече и разности времён прибытия', level:'profile',
    topics:['math:opposite','math:inference'], sourceIds:['reshu-profile-99592'], expected:{value:'6', unit:'h'},
    statementTemplate:'От станции к мельнице отправился автокурьер, а от мельницы к станции в тот же момент выехала велосипедистка. Оба ехали без остановок с постоянными скоростями. Они поравнялись через {meeting} после старта. Курьер добрался до мельницы на {lead} раньше, чем велосипедистка до станции. {question}'},
    'riderTime', {meeting:90, lead:4}, oppositeDurations),
  example({id:'road-saddle-descent', title:'Тропа через перевал', family:'Скорость на подъёме и спуске', level:'basic',
    topics:['math:stages','math:route','math:inference'], sourceIds:['reshu-profile-323850','reshu-basic-530232'], expected:{value:'5', unit:speedUnit},
    statementTemplate:'Проводник прошёл {distance} от долины через перевал до приюта за {totalTime}. После перевала он спускался {descentTime}. На каждом склоне скорость была постоянной, а на спуске она была на {gain} выше, чем на подъёме. {question}'},
    'descent', {distance:19, totalTime:5, descentTime:2, gain:2}, hillside),
  example({id:'road-gap-after-pass', title:'Обгон у дорожного знака', family:'Расстояние после обгона', level:'profile',
    topics:['math:pursuit','math:gap'], sourceIds:['reshu-profile-549340'], expected:{value:'12', unit:'km'},
    statementTemplate:'У дорожного знака фургон поравнялся с рейсовым автобусом и обогнал его. Отсчёт времени начинается в момент обгона. Оба продолжают путь по прямому шоссе в одну сторону. Фургон едет со скоростью {van}, автобус — {bus}. {question}'},
    'separation', {van:78, bus:54, elapsed:30}, afterOvertake),
  example({id:'road-training-two-meetings', title:'Два плана велотренировки', family:'Встречи при разных скоростях', level:'basic',
    topics:['math:opposite','math:inference'], sourceIds:['reshu-basic-533039'], expected:{value:'14', unit:speedUnit},
    statementTemplate:'Между садом и причалом {distance}. Оля стартовала из сада, Тимур — с причала. Они выехали одновременно навстречу друг другу и встретились через {actualTime}. Тренер рассчитал другой вариант с теми же стартами. Если Оля прибавит {increase}, а Тимур умножит свою скорость на {factor}, то встреча произойдёт через {alternateTime}. В каждом варианте скорости постоянны. {question}'},
    'secondSpeed', {distance:90, actualTime:3, alternateTime:2, increase:1, factor:2}, alternateMeeting),
]
