import type {Actor, EventFact, Landmark, Lesson, Scalar} from '../../domain/model'
import {resolveQuantity} from '../../domain/units'
import {SceneBuilder, actor, add, after, div, mul, neg, reaches, stage, sub, time, type TaskRow} from './builder'
import type {AuthoredCase} from './authoredCase'

const rateUnit = 'km/h'
const mark = (id: string, label: string, at: Scalar): Landmark => ({id,label,at})
const elapsed = (id: string, fromStageId: string, toStageId: string, minutes: Scalar): EventFact =>
  ({id, kind:'elapsed', fromStageId, toStageId, minutes})
const stopAt = (who: string, where: string) => stage(who + '-finish', reaches(who,where), '0')

function scene(b: SceneBuilder, extent: Scalar, duration: Scalar, actors: Actor[], landmarks: Landmark[]) {
  return {environment:'road' as const, unit:'km',period:'hour' as const,extent,
    duration:resolveQuantity(duration,b.parameters,'min').toString(), actors, landmarks}
}

function walkers(b: SceneBuilder): Lesson {
  const d = b.given('span','Расстояние до разворота','km')
  const slow = b.given('firstSpeed','Скорость первого пешехода',rateUnit)
  const fast = b.given('secondSpeed','Скорость второго пешехода',rateUnit)
  const pause = b.row.givens.pause === undefined ? undefined : b.given('pause','Время остановки','min')
  const slower = actor('first','Первый пешеход','runner','0',[stage('walk-first',time(),slow),stopAt('first','turn')])
  const faster = actor('second','Второй пешеход','runner','0',[stage('walk-second',time(),fast),
    ...(pause ? [stage('wait',reaches('second','turn'),'0'),stage('return',after(pause),neg(fast))]
      : [stage('return',reaches('second','turn'),neg(fast))]),stopAt('second','origin')])
  const window = add(div(mul('2',d),fast),pause ?? '0')
  return b.lesson(scene(b,d,window,[slower,faster],[mark('origin','Старт','0'),mark('turn','Разворот',d)]),
    {kind:'catch',firstId:'first',secondId:'second',afterStageId:'walk-first',answerQuantity:'position'})
}

function returningCourier(b: SceneBuilder): Lesson {
  const d = b.given('span','Расстояние между пунктами','km')
  const r = b.given('riderSpeed','Скорость курьера',rateUnit)
  const delay = b.given('delay','Задержка выезда курьера','min')
  const x = b.unknown('meetingPlace','Расстояние от старта до места догонки',b.row.answer.value,'km')
  const ride = div(x,r)
  const meeting = add(delay,ride)
  const carRate = div(x,meeting)
  const returned = add(meeting,ride)
  // The courier turns at the same position the van reaches at delay + x/r.
  // Comparing the van's full trip with the courier's round trip leaves one unknown.
  b.eq(div(d,carRate),returned,'h')
  const van = actor('van','Фургон','car','0',[stage('van-start',time(),carRate),
    stage('van-at-meet',reaches('van','meet'),carRate),stopAt('van','finish')])
  const courier = actor('courier','Курьер','marker','0',[stage('courier-departs',time(delay),r),
    stage('courier-turns',reaches('courier','meet'),neg(r)),stopAt('courier','start')])
  const lesson = b.lesson(scene(b,d,returned,[van,courier],[mark('start','Склад','0'),mark('meet','Место догонки',x),mark('finish','Пункт выдачи',d)]),
    {kind:'parameter',paramId:'meetingPlace'})
  lesson.eventFacts = [elapsed('contact','van-at-meet','courier-turns','0'),
    elapsed('simultaneous-arrival','van-finish','courier-finish','0')]
  return lesson
}

function twoOvertakes(b: SceneBuilder): Lesson {
  const first = b.given('firstSpeed','Скорость первого велосипедиста',rateUnit)
  const second = b.given('secondSpeed','Скорость второго велосипедиста',rateUnit)
  const delay2 = b.given('secondDelay','Интервал между первым и вторым стартами','min')
  const delay3 = b.given('thirdDelay','Интервал между вторым и третьим стартами','min')
  const interval = b.given('interval','Время между обгонами','min')
  const speed = b.unknown('thirdSpeed','Скорость третьего велосипедиста',b.row.answer.value,rateUnit)
  const start = add(delay2,delay3)
  const relativeFirst = sub(speed,first)
  const relativeSecond = sub(speed,second)
  const catchSecond = div(mul(second,delay3),relativeSecond)
  const catchFirst = div(mul(first,start),relativeFirst)
  b.eq(sub(catchFirst,catchSecond), interval,'h')
  // Positive time from the third start to each overtake also excludes the
  // algebraic root where the third rider cannot catch either predecessor.
  const thirdToSecond = b.unknown('timeToSecond','Время до обгона второго',20,'min')
  const thirdToFirst = b.unknown('timeToFirst','Время до обгона первого',90,'min')
  b.eq(thirdToSecond,catchSecond,'min')
  b.eq(thirdToFirst,catchFirst,'min')
  const firstContact = mul(speed,thirdToSecond)
  const lastContact = mul(speed,thirdToFirst)
  const riders = [actor('first','Первый велосипедист','cyclist','0',[stage('first-start',time(),first),
      stage('first-contact',reaches('first','last'),first)]),
    actor('second','Второй велосипедист','cyclist','0',[stage('second-start',time(delay2),second),
      stage('second-contact',reaches('second','early'),second)]),
    actor('third','Третий велосипедист','cyclist','0',[stage('third-start',time(start),speed),
      stage('overtake-second',reaches('third','early'),speed),stage('overtake-first',reaches('third','last'),speed)])]
  const lesson = b.lesson(scene(b,lastContact,add(start,thirdToFirst),riders,
    [mark('start','Старт','0'),mark('early','Первый обгон',firstContact),mark('last','Второй обгон',lastContact)]),
    {kind:'parameter',paramId:'thirdSpeed'})
  lesson.eventFacts = [elapsed('second-coincidence','second-contact','overtake-second','0'),
    elapsed('first-coincidence','first-contact','overtake-first','0'),
    elapsed('separate-overtakes','overtake-second','overtake-first',interval)]
  return lesson
}

function entry(id: string,title: string,source: string,level: AuthoredCase['level'],family: string,
  givens: TaskRow['givens'],value: string,unit: string,statementTemplate: string,make: (b: SceneBuilder) => Lesson): AuthoredCase {
  const expected = {value,unit}
  return {id,title,family,level,topics:make === walkers ? ['math:opposite','math:stages'] : ['math:pursuit','math:inference'],
    sourceIds:[source], expected, statementTemplate,
    build:() => {
      const lesson = make(new SceneBuilder({id,title,family,givens,question:'',answer:expected}))
      for (const p of lesson.parameters) {
        if (p.given) p.domain = {min:'0',minExclusive:p.id !== 'pause'}
      }
      return lesson
    }}
}

export const encounterCases: readonly AuthoredCase[] = [
  entry('practice-encounter-ridge','Встреча на горной тропе','reshu-profile-323849','profile','Встреча после разворота',
    {span:9,firstSpeed:4,secondSpeed:5},'8','km',
    'Два пешехода одновременно выходят из лагеря к перевалу. По тропе до перевала {span}. Первый идёт со скоростью {firstSpeed}, второй — {secondSpeed}. На перевале второй сразу поворачивает назад и сохраняет прежнюю скорость. От лагеря отсчитывают координату по тропе. {question}',walkers),
  entry('practice-encounter-lighthouse','Вдоль берега к маяку','reshu-basic-532943','basic','Встреча после разворота',
    {span:8,firstSpeed:'18/5',secondSpeed:6},'6','km',
    'Два пешехода одновременно вышли от пристани в сторону маяка, до которого {span}. Скорости пешеходов постоянны и равны {firstSpeed} и {secondSpeed} соответственно. Второй у маяка сразу пошёл обратно навстречу первому. Начало координат находится у пристани. {question}',walkers),
  entry('practice-encounter-lookout-stop','Пауза у смотровой площадки','reshu-basic-533062','basic','Встреча после остановки',
    {span:9,firstSpeed:4,secondSpeed:6,pause:15},'39/5','km',
    'От станции к смотровой площадке одновременно отправились два пешехода. До площадки {span}. Первый идёт со скоростью {firstSpeed}, второй — {secondSpeed}. Второй остаётся на площадке на {pause}, после чего возвращается той же дорогой с прежней скоростью. Расстояние отсчитывается от станции. {question}',walkers),
  entry('practice-encounter-returning-courier','Курьер возвращается на склад','reshu-profile-99594','profile','Догонка и одновременное возвращение',
    {span:110,riderSpeed:66,delay:30},'66','km',
    'Фургон едет от склада до пункта выдачи по прямой дороге длиной {span}. Спустя {delay} от склада следом едет мотокурьер со скоростью {riderSpeed}. Догнав фургон, курьер сразу поворачивает к складу. Оба едут с постоянными по модулю скоростями. Курьер возвращается на склад в момент прибытия фургона в пункт выдачи. {question}',returningCourier),
  entry('practice-encounter-three-riders','Два обгона на лесном шоссе','reshu-profile-99597','profile','Два последовательных обгона',
    {firstSpeed:12,secondSpeed:8,secondDelay:30,thirdDelay:30,interval:70},'20',rateUnit,
    'Три велосипедиста выезжают от одного указателя по шоссе в одном направлении и не меняют скорости. Первый едет со скоростью {firstSpeed}. Через {secondDelay} выезжает второй со скоростью {secondSpeed}. Третий стартует через {thirdDelay} после второго. Он обгоняет второго велосипедиста, а спустя ещё {interval} — первого. {question}',twoOvertakes),
]
