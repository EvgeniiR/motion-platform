import type {Actor, Lesson, Scalar, Scene} from '../../domain/model'
import {resolveQuantity} from '../../domain/units'
import type {AuthoredCase} from './authoredCase'
import {SceneBuilder, actor, add, div, mul, stage, sub, time} from './builder'

const positive = {min:'0',minExclusive:true}
const whole = {...positive,integer:true as const}

function given(b: SceneBuilder, id: string, label: string, value: string, unit: string, integer = false) {
  const parameter = b.known(id,label,value,unit)
  b.parameters.at(-1)!.domain = integer ? {...whole} : {...positive}
  return parameter
}

function worker(id: string, name: string, rate: Scalar, finish: Scalar, change?: {at:Scalar; rate:Scalar}) {
  return actor(id,name,'worker','0',[
    stage(id + '-start',time(),rate),
    ...(change ? [stage(id + '-switch',time(change.at),change.rate)] : []),
    stage(id + '-end',time(finish),'0'),
  ])
}

function work(b: SceneBuilder, unit: string, extent: Scalar, duration: Scalar, actors: Actor[], separate = false): Scene {
  return {environment:'work',unit,period:'hour',extent,landmarks:[],actors,
    duration:resolveQuantity(duration,b.parameters,'min').toString(),
    ...(separate ? {independentStocks:true} : {initialStock:'0'})}
}

function equalContributions(b: SceneBuilder) {
  const batch = given(b,'batch','Объём всей партии','60','item')
  const jointly = given(b,'joint','Время совместной сборки','6','h')
  const a = given(b,'firstTime','Время Анны на равную часть','2','h')
  const v = given(b,'secondTime','Время Веры на равную часть','3','h')
  const anna = b.unknown('annaRate','Темп Анны','6','item/h')
  const vera = b.unknown('veraRate','Темп Веры','4','item/h')
  b.eq(mul(anna,a),mul(vera,v),'item','За указанные промежутки вклад Анны равен вкладу Веры')
  b.eq(add(mul(anna,jointly),mul(vera,jointly)),batch,'item','Складываем доли партии, собранные Анной и Верой за общее время')
  const solo = div(batch,anna)
  return b.lesson(work(b,'item',batch,solo,[worker('anna','Анна одна',anna,solo)]),
    {kind:'stockTarget',target:batch,answerUnit:'h'})
}

function unknownAmount(b: SceneBuilder) {
  const fast = given(b,'fast','Темп первой машины','15','item/h')
  const slow = given(b,'slow','Темп второй машины','12','item/h')
  const gap = given(b,'gap','Разность времени печати','48','min')
  const sheets = b.unknown('sheets','Число листов в одном тираже','48','item',{...whole})
  const first = div(sheets,fast)
  const second = div(sheets,slow)
  b.eq(sub(second,first),gap,'h','Из времени второй машины вычитаем время первой')
  return b.lesson(work(b,'item',sheets,second,[worker('first','Первый тираж',fast,first),
    worker('second','Второй тираж',slow,second)],true),{kind:'parameter',paramId:'sheets'})
}

function jointTimeGap(b: SceneBuilder) {
  const batch = given(b,'batch','Число деталей в пробной партии','56','item',true)
  const difference = given(b,'difference','Разность часовых выработок','2','item/h',true)
  const gap = given(b,'gap','Экономия времени при совместной работе','3','h')
  const target = given(b,'target','Число деталей в новом заказе','15','item',true)
  const slow = b.unknown('slow','Часовая выработка Лады','6','item/h',{...whole})
  const fast = add(slow,difference)
  const soloTime = div(batch,fast)
  const togetherTime = div(batch,add(fast,slow))
  b.eq(sub(soloTime,togetherTime),gap,'h','Сравниваем время Юры со временем двоих при сумме их выработок')
  const finish = div(target,slow)
  return b.lesson(work(b,'item',target,finish,[worker('lada','Лада одна',slow,finish)]),
    {kind:'stockTarget',target,answerUnit:'h'})
}

function transferredTeam(b: SceneBuilder) {
  const first = given(b,'first','Первоначальный состав первой бригады','8','чел.',true)
  const second = given(b,'second','Первоначальный состав второй бригады','14','чел.',true)
  const moved = given(b,'moved','Число переплётчиков, перешедших в первую бригаду','5','чел.',true)
  const before = given(b,'before','До перехода','4','h')
  const total = b.unknown('total','Время выполнения обоих заказов','10','h')
  const after = b.unknown('after','Время после перехода','6','h')
  const firstAfter = add(first,moved)
  const secondAfter = b.unknown('remaining','Переплётчиков осталось во второй бригаде','9','чел.',{...whole})
  b.eq(secondAfter,sub(second,moved),'чел.','Часть второй бригады остаётся на своём заказе')
  const firstWork = add(mul(first,before),mul(firstAfter,after))
  const secondWork = add(mul(second,before),mul(secondAfter,after))
  // The same unknown output per person-hour cancels when comparing equal lots.
  b.eq(firstWork,secondWork,'чел.·h','Одинаковые заказы потребовали поровну человеко-часов. Складываем труд до и после перехода в каждой бригаде')
  b.eq(total,add(before,after),'h','Всё время складывается из двух смен')
  return b.lesson(work(b,'чел.·h',firstWork,total,[
    worker('first','Первый заказ',first,total,{at:before,rate:firstAfter}),
    worker('second','Второй заказ',second,total,{at:before,rate:secondAfter}),
  ],true),{kind:'parameter',paramId:'total'})
}

function swappedAssignments(b: SceneBuilder) {
  const sheets = given(b,'sheets','Всего карточек','80','item',true)
  const k = given(b,'factor','Отношение темпов Иры и Лены','2','1')
  const half = '1/2'
  const ratio = b.unknown('ratio','Отношение времени до обмена ко времени после','2','1')
  // Equal shares on the ribbon give (1/2)/t2 = k × (1/2)/t1.
  b.eq(mul(half,ratio),mul(k,half),'1','Каждая разметила половину ленты. Отношение времён Лены и Иры обратно отношению их темпов')
  const ira = b.unknown('iraCards','Число карточек, оформленных Ирой','64','item',{...whole})
  const lena = b.unknown('lenaCards','Число карточек, оформленных Леной','16','item',{...whole})
  b.eq(add(ira,lena),sheets,'item','Складываем карточки Иры и Лены')
  // First-stage time and card rate are both higher for Ira.
  b.eq(ira,mul(mul(k,ratio),lena),'item','Для карточек умножаем отношение темпов Иры и Лены на отношение времён их работы')
  // The absolute clock is free. Each track measures % of its own assignment.
  const later = b.unknown('later','Длительность второго этапа для показа','1','h')
  const earlier = mul(later,ratio)
  const end = add(earlier,later)
  const iraShare = div(ira,sheets)
  const lenaShare = div(lena,sheets)
  const portionRate = (share: Scalar, duration: Scalar) => div(share,duration)
  return b.lesson(work(b,'%','100',end,[
    worker('cards','Карточки · Ира → Лена',portionRate(iraShare,earlier),end,
      {at:earlier,rate:portionRate(lenaShare,later)}),
    worker('ribbon','Лента · Лена → Ира',portionRate(half,earlier),end,
      {at:earlier,rate:portionRate(half,later)}),
  ],true),{kind:'parameter',paramId:'iraCards'})
}

function exercise(id: string, title: string, family: string, level: AuthoredCase['level'], sourceIds: string[],
  value: string, unit: string, statementTemplate: string, build: (b: SceneBuilder) => Lesson): AuthoredCase {
  const expected = {value,unit}
  return {id,title,family,level,sourceIds,topics:['math:rates','math:comparison','math:inference'],expected,
    statementTemplate,build:() => build(new SceneBuilder({id,title,family,givens:{},question:'',answer:expected}))}
}

export const workRelationCases: readonly AuthoredCase[] = [
  exercise('work-equal-contributions','Сборка одной партии','Равные вклады исполнителей','basic',
    ['reshu-profile-26596','reshu-basic-39799'],'10','h',
    'Анна и Вера вместе собирают партию из {batch} за {joint}. За {firstTime} Анна выполняет столько же работы, сколько Вера за {secondTime}. На сцене Анна собирает такую же партию одна. {question}',equalContributions),
  exercise('work-unknown-print-run','Сколько листов в тираже?','Объём работы по разности времён','profile',
    ['reshu-profile-99621'],'48','item',
    'Две машины одновременно начали печатать два одинаковых тиража. Первая печатает со скоростью {fast}, вторая — {slow}. Второй тираж был готов на {gap} позже первого. {question}',unknownAmount),
  exercise('work-solo-joint-time-gap','Контрольная партия в мастерской','Одиночное и совместное время','profile',
    ['reshu-profile-501213'],'5/2','h',
    '{integer-slow} Выработка Юры выше выработки Лады на {difference}. Пробную партию объёмом {batch} они заканчивают вместе на {gap} быстрее, чем Юра один. Теперь Лада выполняет новый заказ объёмом {target} самостоятельно. {question}',jointTimeGap),
  exercise('work-transfer-between-teams','Две бригады переплётчиков','Перевод между бригадами','profile',
    ['reshu-profile-323854'],'10','h',
    'На два одинаковых заказа поставили две бригады. В начале работы за первый заказ взялись {first}, а за второй — {second} из той же мастерской. Все переплётчики работают с одинаковой производительностью. Через {before} из второй бригады перевели {moved} в первую. Оба заказа начали и закончили одновременно. На графике труд каждой бригады измерен в человеко-часах. {question}',transferredTeam),
  exercise('work-simultaneous-swap','Карточки и лента для выставки','Обмен заданиями','basic',
    ['reshu-basic-514916'],'64','item',
    'Для выставки нужно оформить комплект из {sheets} и разметить ленту. Ира начала с карточек, а Лена — с ленты. В один момент они обменялись заданиями. Обе начали и закончили одновременно. Отношение темпа Иры к темпу Лены равно {factor} для каждого вида работы. Каждая разметила половину ленты. Каждая линия показывает выполненную часть своего заказа в процентах. {question}',swappedAssignments),
]
