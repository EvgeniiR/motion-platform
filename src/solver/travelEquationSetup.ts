import { sameScalar, type Relation, type Scalar } from '../domain/model'
import { compactRingFinishSources, lapGainByFinish } from '../domain/ringFinishRace'
import { normalizeScalar, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, sentence, type Problem, type Step, unitName } from './facts'
import { modelTable, travelModel, type ModelTable } from './modelTable'
import { expressionText, signedValue, symbolFor } from './notation'

type Operation = Extract<Scalar, {op: string}>
const operation = (s: Scalar, op: Operation['op']): s is Operation =>
  typeof s === 'object' && 'op' in s && s.op === op
const ref = (param: string): Scalar => ({param})
const expr = (op: Operation['op'], left: Scalar, right: Scalar): Scalar => ({op,left,right})
const same = sameScalar

function negates(a: Scalar, b: Scalar) {
  return operation(a,'sub') && a.left === '0' && same(a.right,b)
}

function terms(s: Scalar): Scalar[] {
  return operation(s,'add') ? [...terms(s.left), ...terms(s.right)] : [s]
}

function firstDeparture(s: Problem['scene']['actors'][number]) {
  const stage = s.stages[0]
  return stage?.start.kind === 'time' && stage.start.minutes
}

function sameUnit(from: string, to: string) {
  return unitConversion(from,to)?.cmp(1) === 0
}

export type TravelSetup = Step & {positiveRates?: Scalar[]; equation?: string}

function tripRow(p: Problem, target: string, label: string, length: Scalar, speed: Scalar) {
  const path = normalizeScalar(length, p.parameters, p.scene.unit)
  const rate = normalizeScalar(speed, p.parameters, p.scene.unit+'/h')
  const show = (value: Scalar) => expressionText(value, p, target)
  return {label, values:[show(rate), show(path), show(expr('div', path, rate))]}
}

function equalSections(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  const [actor, other] = scene.actors
  const param = p.parameters.find(q => q.id === target)
  if (!actor || other || !param || p.question.kind !== 'parameter' || p.question.paramId !== target ||
      !sameUnit(relation.unit,'h/'+scene.unit) || !sameUnit(param.unit,scene.unit+'/h') ||
      !operation(left,'div') || !same(left.right,ref(target)) || firstDeparture(actor) !== '0') return
  const legs = terms(right)
  if (legs.length < 2 || left.left !== String(legs.length) || (actor.stages.length !== legs.length)) return
  const roundTrip = legs.length === 2 && operation(legs[1],'div') && negates(actor.stages[1].rate,legs[1].right)
  const portion = roundTrip ? scene.extent : expr('div',scene.extent,String(legs.length))
  const durations: Scalar[] = []
  const speeds: string[] = []
  const read = reader({...p,substitutions:undefined})
  for (const [i, term] of legs.entries()) {
    const stage = actor.stages[i]
    if (!operation(term,'div') || term.left !== '1' || stage.start.kind !== 'time') return
    const rate = term.right
    if (!same(stage.rate,rate) && !(roundTrip && i===1 && negates(stage.rate,rate))) return
    const v = read(rate,scene.unit+'/h')
    if (v.terms.size || v.constant.cmp(0)<=0) return
    const expected = durations.reduce<Scalar | undefined>((sum,t) => sum ? expr('add',sum,t) : t, undefined)
    if (expected) {
      const start = stage.start.minutes
      // Authors can group the divisor as n·v instead of dividing the distance twice.
      const flattened = (value: Scalar): Scalar => operation(value,'div') && operation(value.left,'div')
        ? expr('div',value.left.left,expr('mul',value.left.right,value.right)) : value
      const rhs = terms(expected).map(flattened)
      if (terms(start).length !== rhs.length || terms(start).some((term,i) => !same(term,rhs[i]))) return
    }
    durations.push(expr('div',portion,rate))
    speeds.push(format(v.constant))
  }
  const x = symbolFor(param)
  const count = String(legs.length), speedUnit = unitName(param.unit), lengthUnit = unitName(scene.unit)
  const distance = x==='d' ? 'ℓ' : 'd'
  const timeByLeg = speeds.map(v => distance+'/'+(v.includes('/') ? '('+v+')' : v))
  const time = timeByLeg.join(' + ')
  const rows = speeds.map((speed, i) => ({
    label:tr('Участок {{0}}', 'Leg {{0}}', i+1), values:[speed, distance, timeByLeg[i]],
  }))
  const model = travelModel([...rows, {label:tr('Итого', 'Total'), values:['—', count+distance, time], total:true}],
    speedUnit, lengthUnit, unitName('h'), tr('Участок', 'Leg'))
  if (model) model.followup = tr('При средней скорости {{0}} весь путь занял бы {{1}}{{2}}/{{0}} ч. Приравниваем это время сумме в таблице и сокращаем на {{2}}.',
    'At the average speed {{0}}, the whole trip would take {{1}}{{2}}/{{0}} h. Equate this time to the sum in the table and cancel {{2}}.',x,count,distance)
  return {title:tr('Общий путь и общее время','Total distance and total time'),methodKey:'equal-distance-average',body:tr(
    'Обозначим длину каждого участка через {{0}} ({{1}}). Чтобы найти длительность участка, делим его длину на скорость.',
    'Let {{0}} be the length of each leg ({{1}}). Divide the length of a leg by its speed to find its duration.',
    distance,lengthUnit),model,positiveRates:[ref(target)]}
}

function timeGap(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  const param = p.parameters.find(q => q.id === target)
  const [a,b,...others] = scene.actors
  if (!a || !b || others.length || !param || !sameUnit(relation.unit,'h') || !sameUnit(param.unit,scene.unit+'/h') ||
      !operation(left,'sub') || !operation(left.left,'div') || !operation(left.right,'div') ||
      !same(left.left.left,scene.extent) || !same(left.right.left,scene.extent)) return
  const half = (denominator:Scalar) => scene.environment==='rail' && operation(denominator,'mul') && denominator.left==='2' ? denominator.right : undefined
  const slowSpeed = half(left.left.right) ?? left.left.right
  const fastSpeed = half(left.right.right) ?? left.right.right
  const {left: slow, right: fast} = left
  const read = reader({...p,substitutions:undefined})
  const speedUnit = scene.unit+'/h'
  const slowActor = scene.actors.find(actor => same(actor.stages[0].rate,slowSpeed) || negates(actor.stages[0].rate,slowSpeed))
  const fastActor = scene.actors.find(actor => same(actor.stages[0].rate,fastSpeed) || negates(actor.stages[0].rate,fastSpeed))
  if (!slowActor || !fastActor || slowActor === fastActor) return
  const slowBack = negates(slowActor.stages[0].rate,slowSpeed), fastBack = negates(fastActor.stages[0].rate,fastSpeed)
  const sameOrigin = slowActor.initial === '0' && fastActor.initial === '0' && !slowBack && !fastBack
  const midpoint = !slowBack && fastBack && slowActor.initial === '0' && same(fastActor.initial,scene.extent)
  if (midpoint ? !half(slow.right) || !half(fast.right) : !sameOrigin || half(slow.right) || half(fast.right)) return
  const distance = read(scene.extent,scene.unit), gap = read(right,'h')
  const gain = read(fastSpeed,speedUnit).minus(read(slowSpeed,speedUnit))
  if (distance.terms.size || distance.constant.cmp(0)<=0 || gap.terms.size || gap.constant.cmp(0)<=0 || gain.terms.size || gain.constant.cmp(0)<=0) return
  const slowStart = firstDeparture(slowActor), fastStart = firstDeparture(fastActor)
  const actual = slowStart !== false && fastStart !== false && read(fastStart,'h').minus(read(slowStart,'h'))
  if (!actual || actual.terms.size || (actual.constant.cmp(0)!==0 && actual.constant.cmp(gap.constant)!==0)) return
  function fullLeg(actor: typeof a, leg: Scalar) {
    const [start,end] = actor.stages
    if (!end || actor.stages.length !== 2 || end.rate !== '0') return false
    if (end.start.kind === 'distance') return end.start.actorId === actor.id && same(end.start.distance,scene.extent)
    return end.start.kind === 'time' && start.start.kind === 'time' &&
      ((start.start.minutes==='0' && same(end.start.minutes,leg)) || same(end.start.minutes,expr('add',start.start.minutes,leg)))
  }
  if (midpoint) {
    if (a.stages.length!==1 || b.stages.length!==1 || actual.constant.cmp(gap.constant)!==0) return
  } else if (!fullLeg(slowActor,slow) || !fullLeg(fastActor,fast)) return
  const length = format(midpoint ? distance.constant.div(2) : distance.constant)
  const lengths = midpoint
    ? tr('До середины маршрута каждый поезд проехал половину расстояния. {{0}} ÷ 2 = {{1}} {{2}}.',
      'Each train covers half the route to the midpoint. {{0}} ÷ 2 = {{1}} {{2}}.',format(distance.constant),length,unitName(scene.unit))
    : tr('Каждый участник проходит {{0}} {{1}}.', 'Each traveller covers {{0}} {{1}}.',length,unitName(scene.unit))
  const moving = tr('Чтобы получить длительность поездки, делим путь на скорость.',
    'Divide the distance by the speed to find the journey time.')
  const difference = actual.constant.cmp(0)>0
    ? tr('Оба заканчивают движение в один момент. Более быстрый участник выехал на {{0}} ч позже, поэтому вычитаем его длительность из длительности медленной поездки и получаем {{0}} ч.',
      'They finish moving at the same time. The faster traveller leaves {{0}} h later, so subtract the faster journey’s duration from the slower journey’s to get {{0}} h.',format(gap.constant))
    : tr('Из времени медленной поездки вычитаем время быстрой. По условию разность равна {{0}} ч.',
      'Subtract the faster trip’s time from the slower trip’s time. The stated difference is {{0}} h.',format(gap.constant))
  const conversions = [right, operation(fastSpeed,'add') ? fastSpeed.right : operation(slowSpeed,'sub') ? slowSpeed.right : undefined]
    .flatMap((v,i) => {
      if (!v || typeof v === 'string' || !('param' in v)) return []
      const given = p.parameters.find(q => q.id===v.param)
      const unit = i===0?'h':speedUnit
      if (!given?.value || sameUnit(given.unit,unit)) return []
      return sentence(format(given.value)+' '+unitName(given.unit)+' = '+format(read(v,unit).constant)+' '+unitName(unit))
    })
  const legDistance = distance.constant.div(midpoint ? 2 : 1).toString()
  const model = travelModel([
    tripRow(p, target, slowActor.name, legDistance, slowSpeed),
    tripRow(p, target, fastActor.name, legDistance, fastSpeed),
  ], unitName(speedUnit), unitName(scene.unit), unitName('h'), tr('Участник', 'Traveller'))
  if (model) model.followup = difference
  return {title:tr('Сравниваем время в пути','Compare travel times'),methodKey:midpoint?'midpoint-travel-time':'travel-time-gap',
    body:[...conversions,lengths,moving].join(' '), model,
    positiveRates:[slowSpeed,fastSpeed].map(r=>normalizeScalar(r,p.parameters,speedUnit))}
}

function opposingTrips(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  const param = p.parameters.find(q => q.id === target)
  const [a,b,...others] = scene.actors
  if (!a || !b || others.length || !param || !sameUnit(relation.unit,'h') || !operation(left,'div') || !operation(right,'add')) return
  const outgoing = scene.actors.find(actor => actor.initial === '0')
  const [start, end] = outgoing?.stages ?? []
  const returning = scene.actors.find(actor => same(actor.initial,scene.extent))
  if (!start || !outgoing || !returning || end || firstDeparture(outgoing)!=='0') return
  const [go, stop, resume, extra] = returning.stages
  if (!go || !stop || !resume || extra || firstDeparture(returning)!=='0' || stop.rate!=='0' ||
      stop.start.kind!=='time' || resume.start.kind!=='time' || !same(resume.rate,go.rate) ||
      !same(left.left,scene.extent) || !same(left.right,start.rate) ||
      !operation(right.left,'div') || !same(right.left.left,scene.extent) || !negates(go.rate,right.left.right) ||
      !same(resume.start.minutes,expr('add',stop.start.minutes,right.right))) return
  const pRead = reader({...p,substitutions:undefined})
  const len = pRead(scene.extent,scene.unit), pause = pRead(right.right,'h')
  if (len.terms.size || len.constant.cmp(0)<=0 || pause.terms.size || pause.constant.cmp(0)<=0) return
  const model = travelModel([
    tripRow(p, target, tr('Туда', 'Outward leg'), left.left, left.right),
    tripRow(p, target, tr('Обратно в движении', 'Return leg in motion'), right.left.left, right.left.right),
    {label:tr('Остановка на обратном пути', 'Stop on the way back'), values:['0', '0', format(pause.constant)]},
  ], unitName(scene.unit+'/h'), unitName(scene.unit), unitName('h'), tr('Часть рейса', 'Part of the trip'))
  if (model) model.followup = tr('Складываем время движения обратно и время стоянки. По условию эта сумма равна времени рейса туда.',
    'Add the moving time on the return leg and the stopping time. The problem states that this sum equals the outward journey time.')
  return {title:tr('Время рейсов со стоянкой','Journey times with the stop'),methodKey:'return-stop-time',body:tr(
    'И туда, и обратно нужно пройти {{0}} {{1}}. В каждом направлении делим путь на скорость, чтобы найти время движения.',
    'Each direction covers {{0}} {{1}}. For each leg, divide the distance by its speed to get the moving time.',
    format(len.constant),unitName(scene.unit)), model,
    positiveRates:[left.right,right.left.right].map(s => normalizeScalar(s,p.parameters,scene.unit+'/h'))}
}

function meetingPosition(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  const [a,b,...others] = scene.actors
  const distance = ref(target)
  if (!a || !b || others.length || a.stages.length!==1 || b.stages.length!==1 || !sameUnit(relation.unit,'h') ||
      !operation(left,'div') || !same(left.left,distance) || !operation(right,'add') || !operation(right.right,'div') ||
      !same(right.right.left,expr('sub',scene.extent,distance))) return
  const first = scene.actors.find(actor => actor.initial==='0' && firstDeparture(actor)==='0' && same(actor.stages[0].rate,left.right))
  const secondSpeed = right.right.right
  const second = scene.actors.find(actor => same(actor.initial,scene.extent) && negates(actor.stages[0].rate,secondSpeed))
  const secondStart = second && firstDeparture(second)
  if (!first || !secondStart || !same(secondStart,right.left)) return
  const read = reader({...p,substitutions:undefined})
  const span = read(scene.extent,scene.unit), delay = read(secondStart,'h')
  const speeds = [left.right,right.right.right].map(v=>read(v,scene.unit+'/h'))
  if ([span,delay,...speeds].some(v=>v.terms.size || v.constant.cmp(0)<=0)) return
  const variable = symbolFor(p.parameters.find(x=>x.id===target)!)
  const model = travelModel([
    tripRow(p, target, first.name, left.left, left.right),
    tripRow(p, target, second.name, right.right.left, secondSpeed),
  ], unitName(scene.unit+'/h'), unitName(scene.unit), unitName('h'), tr('Участник', 'Traveller'))
  if (model) model.followup = tr('Считаем время до встречи от первого выезда. К длительности движения второго участника прибавляем {{0}} ч задержки и приравниваем результат к длительности движения первого.',
    'Measure time to the meeting from the first departure. Add the {{0}} h delay to the second traveller’s moving time and equate the result to the first traveller’s moving time.',format(delay.constant))
  return {title:tr('Время от первого выезда до встречи','Time from the first departure to the meeting'),methodKey:'meeting-distance-time',model,body:tr(
    'Участники движутся навстречу, поэтому их пути до встречи в сумме дают все {{0}} {{1}}. Если первый проехал {{2}} {{1}}, второй проехал оставшуюся часть.',
    'The two travellers move towards one another, so their distances to the meeting add to {{0}} {{1}}. If the first travels {{2}} {{1}}, the second travels the rest.',
    format(span.constant),unitName(scene.unit),variable)}
}

function stageDistances(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  const [actor, other] = scene.actors
  if (!actor || other || actor.stages.length!==2 || !sameUnit(relation.unit,scene.unit) || !same(left,scene.extent) ||
      !operation(right,'add') || !operation(right.left,'mul') || !operation(right.right,'mul') ||
      !operation(right.left.left,'sub') || !same(right.left.left.right,right.right.left)) return
  const [first,second] = actor.stages
  if (actor.initial!=='0' || firstDeparture(actor)!=='0' || second.start.kind!=='time' ||
      !same(second.start.minutes,right.left.left) || !same(first.rate,right.left.right) || !same(second.rate,right.right.right) ||
      !same(second.rate,ref(target)) || !operation(first.rate,'sub') || !same(first.rate.left,second.rate)) return
  const read = reader({...p,substitutions:undefined})
  const total = read(right.left.left.left,'h'), down = read(right.right.left,'h'), gain = read(first.rate.right,scene.unit+'/h')
  if ([total,down,gain].some(v=>v.terms.size || v.constant.cmp(0)<=0) || total.constant.cmp(down.constant)<=0) return
  const show = (value: Scalar) => expressionText(value, p, target)
  const firstDuration = total.constant.sub(down.constant).toString()
  const secondDuration = down.constant.toString()
  const rateUnit = scene.unit+'/h'
  const firstRate = normalizeScalar(first.rate, p.parameters, rateUnit)
  const secondRate = normalizeScalar(second.rate, p.parameters, rateUnit)
  const model = travelModel([
    {label:tr('Первый участок', 'First leg'), values:[show(firstRate), show(expr('mul', firstDuration, firstRate)), format(total.constant.sub(down.constant))]},
    {label:tr('Второй участок', 'Second leg'), values:[show(secondRate), show(expr('mul', secondDuration, secondRate)), format(down.constant)]},
  ], unitName(rateUnit), unitName(scene.unit), unitName('h'), tr('Участок', 'Leg'))
  if (model) model.followup = tr('Складываем пути из таблицы и приравниваем сумму к полной длине маршрута.',
    'Add the distances in the table and set the sum equal to the full route length.')
  return {title:tr('Складываем пути на двух участках','Add the distances on the two legs'),methodKey:'two-stage-distances',model,body:tr(
    'На первый участок ушло {{0}} − {{1}} = {{2}} ч. На втором участке скорость равна {{3}} {{4}}, а на первом она на {{5}} {{4}} меньше. На каждом участке умножаем скорость на время движения.',
    'The first leg takes {{0}} − {{1}} = {{2}} h. The speed on the second leg is {{3}} {{4}}, and the first leg is {{5}} {{4}} slower. Multiply each speed by the time spent at that speed.',
    format(total.constant),format(down.constant),format(total.constant.sub(down.constant)),show(secondRate),unitName(rateUnit),format(gain.constant))}
}

function turnBack(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  const [a,b,...others] = scene.actors
  const distance = ref(target)
  if (!a || !b || others.length || !sameUnit(relation.unit,scene.unit+'*h') ||
      !operation(left,'mul') || !same(left.left,scene.extent) || !operation(left.right,'add') ||
      !operation(left.right.right,'div') || !same(left.right.right.left,distance) || !operation(right,'mul') ||
      !same(right.left,distance) || !operation(right.right,'add')) return
  const passing = left.right
  const delay = passing.left, speed = left.right.right.right
  const outAndBack = expr('add',delay,expr('div',expr('mul','2',distance),speed))
  const car = scene.actors.find(actor => actor.stages.length===1 && actor.initial==='0' && firstDeparture(actor)==='0' &&
    same(actor.stages[0].rate,expr('div',distance,passing)))
  const bike = scene.actors.find(actor => actor.stages.length===2 && actor.initial==='0' &&
    same(actor.stages[0].rate,speed) && negates(actor.stages[1].rate,speed))
  if (!car || !bike || !same(right.right,outAndBack) || !same(bike.stages[0].start.kind==='time'?bike.stages[0].start.minutes:'-1',delay) ||
      bike.stages[1].start.kind!=='time' || !same(bike.stages[1].start.minutes,passing)) return
  const read = reader({...p,substitutions:undefined})
  const duration = read(delay,'h'), pace = read(speed,scene.unit+'/h'), span = read(scene.extent,scene.unit)
  if ([duration,pace,span].some(v=>v.terms.size || v.constant.cmp(0)<=0)) return
  const param = p.parameters.find(q=>q.id===target)!
  const givenDelay = typeof delay==='object' && 'param' in delay ? p.parameters.find(q=>q.id===delay.param) : undefined
  const conversion = givenDelay?.value && !sameUnit(givenDelay.unit,'h') ?
    sentence(format(givenDelay.value)+' '+unitName(givenDelay.unit)+' = '+format(duration.constant)+' '+unitName('h'))+' ' : ''
  if (!sameUnit(param.unit,scene.unit)) return
  const x = symbolFor(param)
  const speedText = format(pace.constant)
  const divisor = speedText.includes('/') ? '('+speedText+')' : speedText
  const untilOvertake = format(duration.constant)+' + '+x+'/'+divisor
  const untilReturn = format(duration.constant)+' + 2·'+x+'/'+divisor
  const total = format(span.constant)
  const model = travelModel([
    {label:tr('Автомобиль к моменту обгона', 'Car by the overtake'), values:[x+'/('+untilOvertake+')', x, untilOvertake]},
    {label:tr('Автомобиль к возвращению мотоциклиста', 'Car by the motorcyclist’s return'), values:[total+'/('+untilReturn+')', total, untilReturn]},
  ], unitName(scene.unit+'/h'), unitName(scene.unit), unitName('h'), tr('Момент', 'Event'))
  if (model) model.followup = tr('Автомобиль ехал с постоянной скоростью, поэтому приравниваем скорости из двух строк. {{0}}/({{1}}) = {{2}}/({{3}}). Умножаем на оба знаменателя.',
    'The car drove at a constant speed, so equate the speeds in the two rows. {{0}}/({{1}}) = {{2}}/({{3}}). Multiply by both denominators.',x,untilOvertake,total,untilReturn)
  return {title:tr('Постоянная скорость автомобиля','The car’s constant speed'),methodKey:'overtake-and-return',model,
    equation:total+'·('+untilOvertake+') = '+x+'·('+untilReturn+')',
    body:conversion+tr(
      'Мотоциклист едет со скоростью {{0}} {{1}}. К возвращению он проезжает удвоенное расстояние до места обгона. Оба времени в таблице считаем от выезда автомобиля, поэтому к времени движения мотоциклиста прибавляем {{2}} ч задержки.',
      'The motorcyclist rides at {{0}} {{1}}. By the return, the motorcyclist has covered twice the distance to the passing point. Both times in the table start at the car’s departure, so add the {{2}} h delay to the motorcyclist’s riding time.',
      speedText,unitName(scene.unit+'/h'),format(duration.constant))}
}

function raceGap(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  const race = compactRingFinishSources(p,relation,target,left,right)
  if (!race) return
  const read = reader({...p,substitutions:undefined})
  const rateUnit = scene.unit+'/h'
  const zero = (value:Scalar, unit:string) => {
    const reading = read(value,unit)
    return reading.terms.size === 0 && reading.constant.cmp(0) === 0
  }
  if (race.starts.some(start => !zero(start,'min')) || race.stopRates.some(rate => !zero(rate,rateUnit))) return
  const laps = read(race.laps,'1'), length = read(scene.extent,scene.unit), lapTime = read(race.passTime,'h'), gap = read(race.gap,'h')
  if ([laps,length,lapTime,gap].some(v=>v.terms.size) || length.constant.cmp(0) <= 0 ||
      !lapGainByFinish(laps.constant,lapTime.constant,gap.constant)) return
  const x = symbolFor(p.parameters.find(q=>q.id===target)!)
  const pace = length.constant.div(lapTime.constant), distance = laps.constant.mul(length.constant)
  return {title:tr('Обгон на круг и время финиша','The one-lap gain and finish times'),methodKey:'race-finish-gap',body:tr(
    'Старт одновременный. К первому обгону один гонщик проехал ровно на круг больше. Делим длину круга {{0}} {{1}} на время обгона {{2}} ч и получаем прибавку {{3}} {{4}}. Скорости гонщиков равны {{5}} и {{5}} + {{3}} {{4}}. Каждый проезжает {{6}} × {{0}} = {{7}} {{1}}. Делим этот путь на каждую скорость. Разность времён финиша равна {{8}} ч.',
    'They start together. At the first lap pass, the faster driver has covered exactly one more lap. Divide the lap length {{0}} {{1}} by the time to the pass, {{2}} h, to get a speed difference of {{3}} {{4}}. The speeds are {{5}} and {{5}} + {{3}} {{4}}. Both cover {{6}} × {{0}} = {{7}} {{1}}. Divide this distance by each speed. Their finish times differ by {{8}} h.',
    format(length.constant),unitName(scene.unit),format(lapTime.constant),format(pace),unitName(rateUnit),x,format(laps.constant),format(distance),format(gap.constant)),
    positiveRates:race.raceRates.map(r=>normalizeScalar(r,p.parameters,rateUnit))}
}

function staggeredPasses(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  if (scene.actors.length!==3 || !sameUnit(relation.unit,'h') || !operation(left,'sub') || !operation(left.left,'div') || !operation(left.right,'div')) return
  const passes = [left.left,left.right]
  const read = reader({...p,substitutions:undefined})
  const gap = read(right,'h')
  if (gap.terms.size || gap.constant.cmp(0)<=0) return
  const racers = scene.actors.filter(actor=>actor.initial==='0' && actor.stages.length===1 && firstDeparture(actor)!==false)
  if (racers.length!==3) return
  const names: string[] = []
  const rows: ModelTable['rows'] = []
  const rateUnit = scene.unit+'/h'
  let late: typeof racers[number] | undefined
  for (const pass of passes) {
    if (!operation(pass.left,'mul') || !operation(pass.right,'sub') || !same(pass.left.left,pass.right.right)) return
    const pace = pass.left.left
    const early = racers.find(actor=>same(actor.stages[0].rate,pace))
    const raceSpeed = pass.right.left
    const last = racers.find(actor=>same(actor.stages[0].rate,raceSpeed))
    if (!early || !last || early===last || (late && late!==last)) return
    const [earlyStart,lastStart] = [firstDeparture(early),firstDeparture(last)]
    if (earlyStart===false || lastStart===false) return
    const elapsed = read(lastStart,'h').minus(read(earlyStart,'h')), lead = read(pass.left.right,'h')
    if (lead.terms.size || lead.constant.cmp(0)<=0 || elapsed.minus(lead).constant.cmp(0)!==0 || elapsed.terms.size) return
    const speed = read(pace,rateUnit)
    if (speed.terms.size || speed.constant.cmp(0)<=0) return
    const name = early.name
    const headStart = speed.constant.mul(lead.constant)
    const headStartCalculation = format(speed.constant)+' × '+format(lead.constant)+' = '+format(headStart)
    const relativeSpeed = signedValue(reader(p)(pass.right, rateUnit), p, target)
    names.push(name)
    rows.push({label:name, values:[headStartCalculation, relativeSpeed, format(headStart)+'/('+relativeSpeed+')']})
    late = last
  }
  const advance = expressionText(normalizeScalar(late!.stages[0].rate,p.parameters,rateUnit),p,target)
  const model = modelTable(tr('Время от третьего старта до обгона', 'Time from the third departure to each overtake'), [
    tr('Фора, {{0}}', 'Head start, {{0}}', unitName(scene.unit)),
    tr('Скорость сближения, {{0}}', 'Closing speed, {{0}}', unitName(rateUnit)),
    tr('Время до обгона, {{0}}', 'Time until overtaken, {{0}}', unitName('h')),
  ], rows, tr('Кого догоняет', 'Traveller being caught'))
  if (model) model.followup = tr('Из времени до обгона участника «{{0}}» вычитаем время до обгона участника «{{1}}». По условию получаем {{2}} ч.',
    'Subtract the time to catch “{{1}}” from the time to catch “{{0}}”. The problem gives a difference of {{2}} h.',names[0],names[1],format(gap.constant))
  return {title:tr('Фора к третьему выезду и два обгона','Head starts and the two overtakes'),methodKey:'three-starts-two-passes',body:tr(
    'Третий участник движется со скоростью {{0}} {{1}}. Находим фору каждого соперника к моменту его старта и делим её на скорость сближения. Оба времени обгона отсчитываем от третьего старта.',
    'The third traveller moves at {{0}} {{1}}. Find each opponent’s head start at that departure and divide it by the closing speed. Measure both overtaking times from the third departure.',
    advance,unitName(rateUnit)), model,
    positiveRates:passes.map(pass=>normalizeScalar(pass.right,p.parameters,rateUnit))}
}

/** Match both premises of the constant-deceleration model to the vehicle. */
function brakingFacts(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar) {
  const [actor,other] = p.scene.actors
  if (!sameUnit(relation.unit,'m') || !actor || other || actor.stages.length!==1 || firstDeparture(actor)!=='0' || !operation(actor.stages[0].rate,'sub') ||
      actor.stages[0].rate.left!=='0' || !operation(right,'div') || right.right!=='2' || !operation(right.left,'mul') ||
      !same(right.left.right,ref(target)) || !operation(right.left.left,'add') || !same(right.left.left.left,actor.initial)) return
  const endSpeed = right.left.left.right
  const slowdown = expr('sub',actor.initial,expr('mul',actor.stages[0].rate.right,ref(target)))
  if (!p.relations?.some(r=>sameUnit(r.unit,'m/s') && ((same(r.left,endSpeed) && same(r.right,slowdown)) ||
      (same(r.right,endSpeed) && same(r.left,slowdown))))) return
  const read = reader({...p,substitutions:undefined})
  const initial = read(actor.initial,'m/s'), acceleration = read(actor.stages[0].rate.right,'m/s/s'), length = read(left,relation.unit)
  if ([initial,acceleration,length].some(v=>v.terms.size || v.constant.cmp(0)<=0)) return
  return {initial:actor.initial, deceleration:actor.stages[0].rate.right, distance:left, endSpeed,
    initialSpeed:initial.constant, acceleration:acceleration.constant, length:length.constant}
}

export function brakingModel(problem: Problem, target: string) {
  if (problem.relations?.length !== 2 || problem.relations.some(relation => relation.label)) return
  for (const relation of problem.relations) for (const [left,right] of [[relation.left,relation.right],[relation.right,relation.left]]) {
    const facts = brakingFacts(problem,relation,target,left,right)
    if (facts) return {...facts, distanceUnit:relation.unit}
  }
}

function braking(p: Problem, relation: Relation, target: string, left: Scalar, right: Scalar): TravelSetup | undefined {
  const facts = brakingFacts(p,relation,target,left,right)
  if (!facts) return
  const x = symbolFor(p.parameters.find(q=>q.id===target)!)
  return {title:tr('Путь за время торможения','Distance while braking'),methodKey:'constant-deceleration-path',body:tr(
    'Начальная скорость равна {{0}} м/с. За {{1}} с она уменьшается на {{2}}·{{1}} м/с, поэтому к искомому моменту равна {{0}} − {{2}}·{{1}} м/с. При равномерном торможении средняя скорость за это время равна полусумме начальной и конечной. Умножаем её на {{1}} с и получаем заданный путь {{3}} {{4}}.',
    'The initial speed is {{0}} m/s. Over {{1}} s it drops by {{2}}·{{1}} m/s, reaching {{0}} − {{2}}·{{1}} m/s. With constant deceleration, the average speed is the mean of the initial and final speeds. Multiply it by {{1}} s to get the stated distance of {{3}} {{4}}.',
    format(facts.initialSpeed),x,format(facts.acceleration),format(facts.length),unitName(relation.unit))}
}

function speedRelationship(p: Problem, relation: Relation, left: Scalar, right: Scalar): TravelSetup | undefined {
  const {scene} = p
  if (!sameUnit(relation.unit,scene.unit+'/h') || scene.actors.length!==3 ||
      scene.actors.some(a=>a.initial!=='0' || a.stages.length!==1) || !operation(right,'add')) return
  const first = scene.actors.find(a=>firstDeparture(a)==='0' && same(a.stages[0].rate,right.left))
  const last = scene.actors.find(a=>same(a.stages[0].rate,left))
  const lastStart = last && firstDeparture(last)
  const read = reader({...p,substitutions:undefined})
  if (!first || !lastStart || first===last || typeof right.right==='string' || !('param' in right.right)) return
  const lead = read(right.right,relation.unit), pace = read(right.left,relation.unit), later = read(lastStart,'h')
  if (!lead.terms.size || pace.terms.size || pace.constant.cmp(0)<=0 || later.terms.size || later.constant.cmp(0)<=0) return
  return {title:tr('Скорость третьего участника','Speed of the third cyclist'),methodKey:'speed-above-first-cyclist',
    body:tr('Третий участник должен догнать первого, который едет со скоростью {{0}} {{1}}. Чтобы выразить скорость третьего, прибавляем к скорости первого величину её превышения.',
      'To catch the first cyclist travelling at {{0}} {{1}}, the third cyclist needs a higher speed. Express the third cyclist’s speed by adding the speed advantage to the first cyclist’s speed.',
      format(pace.constant),unitName(relation.unit))}
}

function speedUnderBraking(p: Problem, relation: Relation, left: Scalar, right: Scalar): TravelSetup | undefined {
  const [actor,other] = p.scene.actors
  if (!sameUnit(relation.unit,'m/s') || !actor || other || actor.stages.length!==1 || firstDeparture(actor)!=='0' ||
      !operation(actor.stages[0].rate,'sub') || actor.stages[0].rate.left!=='0' ||
      !operation(right,'sub') || !same(right.left,actor.initial) || !operation(right.right,'mul') ||
      !same(right.right.left,actor.stages[0].rate.right) || typeof left==='string' || !('param' in left) ||
      p.question.kind!=='parameter' || !same(right.right.right,ref(p.question.paramId))) return
  const read = reader({...p,substitutions:undefined})
  const initial = read(actor.initial,'m/s'), brake = read(right.right.left,'m/s/s')
  if ([initial,brake].some(v=>v.terms.size || v.constant.cmp(0)<=0)) return
  return {title:tr('Скорость при равномерном торможении','Speed under constant deceleration'),methodKey:'braking-speed',
    body:tr('Начальная скорость равна {{0}} м/с. За каждую секунду скорость уменьшается на {{1}} м/с. Из начальной скорости вычитаем это уменьшение за всё время торможения.',
      'The initial speed is {{0}} m/s. Each second the speed falls by {{1}} m/s. Subtract the accumulated drop from the initial speed.',
      format(initial.constant),format(brake.constant))}
}

/** The expression and the corresponding authored commands must describe the same trips. */
export function travelEquationSetup(p: Problem, relation: Relation, target?: string): TravelSetup | undefined {
  const {scene} = p
  if (!target || scene.actors.some(a=>!a.stages.length || a.stages.some(s=>s.graph || s.docked)) ||
      (scene.environment!=='road' && scene.environment!=='rail' && scene.environment!=='lake' && scene.environment!=='ring')) return
  for (const [left,right] of [[relation.left,relation.right],[relation.right,relation.left]]) {
    const choice = scene.environment==='ring' ? raceGap(p,relation,target,left,right)
      : equalSections(p,relation,target,left,right) ?? timeGap(p,relation,target,left,right) ??
        (scene.environment==='lake' ? opposingTrips(p,relation,target,left,right) : undefined) ??
        (scene.environment==='road' ? meetingPosition(p,relation,target,left,right) ?? stageDistances(p,relation,target,left,right) ??
          turnBack(p,relation,target,left,right) ?? staggeredPasses(p,relation,target,left,right) ?? speedRelationship(p,relation,left,right) ??
          braking(p,relation,target,left,right) ?? speedUnderBraking(p,relation,left,right) : undefined)
    if (choice) return choice
  }
}
