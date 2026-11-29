import type { Lesson, Parameter, Scalar } from '../../domain/model'
import { resolveQuantity } from '../../domain/units'
import type { AuthoredCase } from './authoredCase'
import { actor, add, after, div, mul, neg, stage, sub, time } from './builder'

function given(id: string, label: string, value: string, unit: string): Parameter {
  return {id, label, value, unit, given:true, domain:{min:'0', minExclusive:true}}
}
const ref = (param: string): Scalar => ({param})

const race: AuthoredCase = {
  id:'ring-finish-gap', title:'Две команды на велодроме', family:'Обгон на круг и разность времён финиша',
  level:'profile', topics:['math:cycle','math:pursuit','math:inference'],
  sourceIds:['reshu-profile-323856','reshu-basic-324153'],
  statementTemplate:'Две команды одновременно выехали с одной линии велодрома и ехали в одном направлении с постоянными скоростями. Длина круга — {lap}, число кругов для каждой команды — {laps}. Впервые синяя команда опередила зелёную на целый круг через {overtake} после старта. Зелёная команда финишировала на {gap} позже синей. {question}',
  expected:{value:'24', unit:'km/h'},
  build(): Lesson {
    const laps = given('laps','Количество кругов','12','1')
    // At the first lap gained, the slower team has already travelled a positive
    // distance. The winner must therefore cover more than one lap before stopping.
    laps.domain = {min:'2', integer:true}
    const parameters = [given('lap','Длина круга','2','km'), laps, given('overtake','Время первого обгона','10','min'),
      given('gap','Разность времён финиша','20','min'),
      {...given('slow','Скорость зелёной команды','24','km/h'), given:false}]
    const distance = mul(ref('laps'), ref('lap'))
    const rateDifference = div(ref('lap'),ref('overtake'))
    const trialFinish = div(distance,add(ref('slow'),rateDifference))
    const remaining: Parameter = {id:'toFinish',label:'Время от первого обгона до финиша синей команды',
      value:resolveQuantity(sub(trialFinish,ref('overtake')),parameters,'min').toString(),
      unit:'min',given:false,role:'duration'}
    const winnerTime = add(ref('overtake'),ref(remaining.id))
    const lastTime = add(winnerTime,ref('gap'))
    const fast = div(distance,winnerTime)
    const slow = div(distance,lastTime)
    // Both finish the same course. The difference of these speeds times the
    // observed overtake time must be one lap, with only the final-leg time free.
    const fastTeam = actor('blue','Синяя команда','cyclist','0',[
      stage('blue-start', time(), fast), stage('lap-ahead', time(ref('overtake')),fast),
      stage('blue-finish', after(ref(remaining.id)), '0'),
    ])
    const slowTeam = actor('green','Зелёная команда','cyclist','0',[
      stage('green-start', time(), ref('slow')),
      stage('green-finish', {kind:'distance', actorId:'green', distance}, '0'),
    ])
    fastTeam.color = '#316ba5'
    return {id:race.id, title:race.title, parameters:[...parameters,remaining], scene:{environment:'ring', unit:'km', period:'hour',
      extent:ref('lap'), duration:'60', landmarks:[{id:'line', label:'Финиш', at:'0'}], actors:[fastTeam, slowTeam]},
      relations:[{id:'slow-race-speed', left:ref('slow'), right:slow, unit:'km/h'},
        {id:'lap-gained', left:mul(sub(fast,slow),ref('overtake')),right:ref('lap'),unit:'km'}],
      eventFacts:[{id:'finish-gap',kind:'elapsed',fromStageId:'blue-finish',toStageId:'green-finish',minutes:ref('gap')}],
      question:{kind:'parameter', paramId:'slow'}}
  },
}

const repeated: AuthoredCase = {
  id:'road-repeated-inspection', title:'Инспекционная тележка', family:'Первое достижение цели при повторении этапов',
  level:'basic', topics:['math:stages','math:route'], sourceIds:['reshu-basic-506136'],
  statementTemplate:'Тележка проверяет шов на прямом участке. От начала шва до сигнальной метки {target}. В каждом цикле тележка едет вперёд {forwardTime} со скоростью {forwardRate}, затем отъезжает назад {returnTime} со скоростью {returnRate}. При первом касании метки тележка сразу останавливается. {question}',
  expected:{value:'4',unit:''},
  build(): Lesson {
    return {id:repeated.id, title:repeated.title, parameters:[
      given('target','Расстояние до метки','29','m'), given('forwardTime','Время хода вперёд','4','min'),
      given('forwardRate','Скорость хода вперёд','3','m/min'), given('returnTime','Время хода назад','2','min'),
      given('returnRate','Скорость хода назад','3','m/min')],
      scene:{environment:'road', period:'minute', unit:'m', extent:ref('target'), duration:'22',
        repeatRoute:{stopMarkId:'signal', returnMinutes:ref('returnTime')},
        landmarks:[{id:'signal',label:'Сигнальная метка',at:ref('target')}],
        actors:[actor('cart','Инспекционная тележка','car','0',[
          stage('advance',time(),ref('forwardRate')), stage('backtrack',after(ref('forwardTime')),neg(ref('returnRate'))),
        ])]},
      question:{kind:'arrival',actorId:'cart',markId:'signal',afterMinutes:'0',answerQuantity:'cycle'}}
  },
}

export const authoredLoopScenarios: readonly AuthoredCase[] = [race, repeated]
