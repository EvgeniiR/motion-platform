import { actorProseName } from '../content/actorProseName'
import { minutesPerPeriod, riverCurrent, type Actor } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { separationMoment } from './evidence'
import { format as f, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { modelTable } from './modelTable'
import { divisionText } from './notation'
import { relativeVessels } from './relativeVessels'
import { riverLegLabel, riverModel } from './riverModel'
import { simpleWaterTrip } from './simpleWaterTrip'
import { seasonalCurrentProof } from './seasonalCurrentProof'

type Solved = Extract<Solution,{status:'solved'}>

function lakeReadings(problem:Problem, result:Solved): Step[] | undefined {
  const {question,scene} = problem
  if (question.kind !== 'position') return
  const actor = scene.actors.find(a => a.id === question.actorId)
  const stage = actor?.stages[0]
  if (!actor || !stage || actor.stages.length !== 1 || stage.start.kind !== 'time' || stage.graph || stage.docked) return
  const observations = problem.observations?.filter(o => o.quantity.kind === 'position' && o.quantity.actorId === question.actorId)
  if (observations?.length !== 2) return
  const [first,last] = [...observations].sort((a,b) => q(a.minutes).cmp(b.minutes))
  const time = reader(problem)(question.minutes,'min').exact()
  const start = reader(problem)(stage.start.minutes,'min').exact()
  if (start.cmp(first.minutes) > 0 || time.cmp(last.minutes) < 0 || q(first.minutes).cmp(last.minutes) === 0) return
  const elapsed = q(last.minutes).sub(first.minutes)
  const displacement = q(last.value).sub(first.value)
  const rate = displacement.div(elapsed)
  const extra = time.sub(last.minutes)
  const position = q(last.value).add(rate.mul(extra))
  if (position.cmp(result.answerKey) !== 0) return
  const unit = unitName(scene.unit)
  const initial = f(q(first.value))
  const operand = q(first.value).cmp(0)<0 ? '('+initial+')' : initial
  const native = typeof stage.rate==='object' && 'param' in stage.rate ? stage.rate.param : undefined
  const parameter = problem.parameters.find(p=>p.id===native)
  const scale = parameter && unitConversion(scene.unit+'/min',parameter.unit)
  const hourly = scale && parameter ? ' '+parameter.label+' = '+f(rate.mul(scale))+' '+unitName(parameter.unit)+
    (scale.cmp(1)===0 ? '' : ' ('+f(rate)+' × '+f(scale)+')')+'.' : ''
  const reading = tr('Две отметки положения','Two position readings')
  const slope = tr('Скорость по графику координаты','Change in position per minute')
  const final = tr('Положение через {{0}} мин','Position at {{0}} min',f(time))
  const readings: Step = {title:reading,moment:{minutes:first.minutes,caption:reading},body:tr('В моменты {{0}} и {{1}} мин координаты равны {{2}} и {{3}} {{4}}. За {{5}} мин координата изменилась на {{3}} − {{7}} = {{6}} {{4}}.',
    'At {{0}} and {{1}} min the positions are {{2}} and {{3}} {{4}}. In {{5}} min the position changed by {{3}} − {{7}} = {{6}} {{4}}.',
    f(q(first.minutes)),f(q(last.minutes)),f(q(first.value)),f(q(last.value)),unit,f(elapsed),f(displacement),operand)}
  if (extra.cmp(elapsed) === 0) {
    return [readings, {title:final,moment:{minutes:time.toString(),caption:final},body:tr(
      'После второго наблюдения пройдёт столько же времени, {{0}} − {{1}} = {{2}} мин. Скорость постоянна, поэтому координата изменится на столько же. Получаем {{3}} {{4}} {{5}} = {{6}} {{7}}.',
      'The second reading is followed by an equal interval, {{0}} − {{1}} = {{2}} min. The velocity is constant, so the position changes by the same amount. The result is {{3}} {{4}} {{5}} = {{6}} {{7}}.',
      f(time),f(q(last.minutes)),f(extra),f(q(last.value)),displacement.cmp(0)<0?'−':'+',f(displacement.abs()),f(position),unit)}]
  }
  return [
    readings,
    {title:slope,moment:{minutes:last.minutes,caption:slope},body:tr('Скорость постоянна. Наклон прямой на графике координаты равен {{0}} = {{1}} {{2}}/мин.',
      'The velocity is constant. The slope of the position graph is {{0}} = {{1}} {{2}}/min.',divisionText(displacement,elapsed),f(rate),unit)+hourly},
    {title:final,moment:{minutes:time.toString(),caption:final},body:tr('От последнего наблюдения прошло {{0}} − {{1}} = {{2}} мин. Получаем координату {{3}} {{4}} {{5}} × {{2}} = {{6}} {{7}}.',
      'Another {{0}} − {{1}} = {{2}} min have elapsed since the last reading. The position is {{3}} {{4}} {{5}} × {{2}} = {{6}} {{7}}.',
      f(time),f(q(last.minutes)),f(extra),f(q(last.value)),rate.cmp(0)<0?'−':'+',f(rate.abs()),f(position),unit)},
  ]
}

function timedLegs(problem:Problem, result:Solved): Step[] | undefined {
  const {scene,question,eventFacts} = problem
  if (question.kind !== 'parameter' || scene.actors.length !== 1 || eventFacts?.length !== 2) return
  const [actor] = scene.actors
  if (actor.stages.length !== 3) return
  const [out,back,end] = actor.stages
  if (out.start.kind !== 'time' || back.start.kind !== 'reaches' || end.start.kind !== 'reaches' ||
      back.start.actorId !== actor.id || end.start.actorId !== actor.id || out.docked || back.docked || out.graph || back.graph) return
  const outward = eventFacts.find(fact => fact.kind === 'elapsed' && fact.fromStageId === out.id && fact.toStageId === back.id)
  const homeward = eventFacts.find(fact => fact.kind === 'elapsed' && fact.fromStageId === back.id && fact.toStageId === end.id)
  if (outward?.kind !== 'elapsed' || homeward?.kind !== 'elapsed') return
  const {quantity, rate} = sceneUnits(scene)
  const read = reader(problem)
  const start = read(actor.initial,quantity).exact()
  const mark = (id:string) => read(scene.landmarks.find(m => m.id === id)!.at,quantity).exact()
  const trip = mark(back.start.markId).sub(start)
  if (trip.cmp(0) === 0 || mark(end.start.markId).cmp(start) !== 0) return
  const v = read(out.rate,rate).times(q(trip.cmp(0))), c = read(riverCurrent(scene,actor),rate).times(q(trip.cmp(0)))
  if (read(out.rate,rate).plus(read(back.rate,rate)).exact().cmp(0) !== 0 ||
      v.terms.size !== 1 || c.terms.size !== 1 || v.constant.cmp(0) || c.constant.cmp(0)) return
  const [[vId,vScale]] = v.terms, [[cId,cScale]] = c.terms
  if (vId === cId || (question.paramId !== cId && question.paramId !== vId)) return
  const t1 = read(outward.minutes,'min').exact(), t2 = read(homeward.minutes,'min').exact()
  if (t1.cmp(0) <= 0 || t2.cmp(0) <= 0) return
  const period = minutesPerPeriod(scene.period), timeUnit = period===60?'h':'min'
  const d = trip.abs(), a = d.div(t1).mul(period), b = d.div(t2).mul(period)
  const own = a.add(b).div(2), current = a.sub(b).div(2)
  const currentTarget = question.paramId === cId
  const answer = currentTarget ? current : own
  if ((currentTarget ? cScale : vScale).cmp(1) !== 0 || answer.cmp(result.answerKey)!==0 || current.cmp(0)<0) return
  const cue = (id:string) => result.steps.find(s => s.moment?.markId === id)?.moment
  const returnCue = cue(end.start.markId)
  const turnCue = cue(back.start.markId)
  const shore = (minutes: typeof t1, speed: typeof a) => divisionText(d,minutes.div(period))+' = '+f(speed)
  const duration = (minutes: typeof t1) => period===60
    ? f(minutes)+' '+unitName('min')+' = '+f(minutes.div(period))+' '+unitName(timeUnit) : f(minutes)
  const legs = riverModel(rate, quantity, timeUnit, [
    {label:riverLegLabel(true),values:[shore(t1,a),f(d),duration(t1)],moment:turnCue},
    {label:riverLegLabel(false),values:[shore(t2,b),f(d),duration(t2)],moment:returnCue},
  ])
  return [
    {title:tr('Находим скорости относительно берега','Find the shore speeds'),model:legs && {...legs,timelineCues:true},
      body:tr('На каждом переходе делим расстояние между пристанями на время в пути.',
        'For each leg, divide the distance between the piers by the time spent travelling.')},
    {title:currentTarget ? tr('Скорость течения','Current speed') : tr('Собственная скорость','Still-water speed'),
      body:currentTarget ? tr('По течению к собственной скорости судна прибавляется скорость течения, а против течения она вычитается. Разность скоростей относительно берега равна удвоенной скорости течения. ({{0}} − {{1}}) ÷ 2 = {{2}}.',
        'Downstream, the current speed is added to the still-water speed. Upstream, it is subtracted. The difference between the two shore speeds is twice the current speed. ({{0}} − {{1}}) ÷ 2 = {{2}}.',f(a),f(b),result.answer)
        : tr('При сложении скоростей по течению и против течения прибавка от течения и потеря скорости взаимно уничтожаются. Полусумма равна собственной скорости. ({{0}} + {{1}}) ÷ 2 = {{2}}.',
          'Adding the two shore speeds cancels the gain and loss due to the current. Half their sum is the still-water speed. ({{0}} + {{1}}) ÷ 2 = {{2}}.',f(a),f(b),result.answer)},
  ]
}

function approachingBoats(problem:Problem, result:Solved): Step[] | undefined {
  const {question,scene} = problem
  if (question.kind !== 'firstCoincidence' && question.kind !== 'separation') return
  const read = reader(problem), units = sceneUnits(scene)
  if (question.kind === 'firstCoincidence' && (question.ordinal && question.ordinal !== 1 ||
      read(question.afterMinutes,'min').exact().cmp(0) !== 0 || read(question.separation ?? '0',units.quantity).exact().cmp(0) !== 0)) return
  const swimmers = scene.actors.filter(a => a.id === question.firstId || a.id === question.secondId)
  if (swimmers.length !== 2) return
  const legs = swimmers.map((actor:Actor) => {
    const [stage] = actor.stages
    if (!stage || stage.docked || stage.graph || stage.start.kind !== 'time') return
    return {actor, own:read(stage.rate,units.rate).exact(),current:read(riverCurrent(scene,actor),units.rate).exact(),
      initial:read(actor.initial,units.quantity).exact(), start:read(stage.start.minutes,'min').exact()}
  })
  const [a,b] = legs
  if (!a || !b || a.current.cmp(b.current) || a.current.cmp(0)===0) return
  const [early,late] = a.start.cmp(b.start)<=0 ? [a,b] : [b,a]
  const direction = late.initial.cmp(early.initial)
  const earlySpeed = early.own.add(early.current).mul(direction)
  const lateSpeed = late.own.add(late.current).mul(-direction)
  if (!direction || early.start.cmp(0) !== 0 || earlySpeed.cmp(0)<=0 || lateSpeed.cmp(0)<=0 ||
      early.own.mul(direction).cmp(0)<0 || late.own.mul(-direction).cmp(0)<0) return
  const period = minutesPerPeriod(scene.period), unit = unitName(units.quantity), rateUnit = unitName(units.rate)
  const gap = late.initial.sub(early.initial).abs(), spent = earlySpeed.mul(late.start).div(period)
  const rest = gap.sub(spent), closing = earlySpeed.add(lateSpeed)
  if (rest.cmp(0)<=0) return
  const meeting = late.start.add(rest.div(closing).mul(period))
  const when = question.kind === 'separation' ? read(question.minutes,'min').exact() : meeting
  // A later change of command can invalidate a constant-speed crossing.
  for (const leg of [early,late]) {
    const next = leg.actor.stages[1]
    if (!next) continue
    if (next.start.kind !== 'reaches' || next.start.actorId !== leg.actor.id) return
    const target = scene.landmarks.find(mark => next.start.kind==='reaches' && mark.id===next.start.markId)
    if (!target) return
    const travel = read(target.at,units.quantity).exact().sub(leg.initial).div(leg.own.add(leg.current)).mul(period)
    if (travel.cmp(0)<0 || leg.start.add(travel).cmp(when)<0) return
  }
  const left = rest.sub(closing.mul(when.sub(late.start)).div(period))
  if (when.cmp(late.start)<0 || left.cmp(0)<0 || (question.kind==='separation'?left:meeting).cmp(result.answerKey)!==0) return
  const steps: Step[] = []
  const driven = early.own.cmp(0)===0 && early.actor.glyph==='raft' && early.current.cmp(0)===direction
  const initialTitle = tr('Расстояние до второго старта','Separation before the second departure')
  if (late.start.cmp(0)>0) steps.push({title:initialTitle,
    moment:separationMoment(q(0),initialTitle,question,gap),
    body:tr('{{0}} пока стоит. {{2}} движется со скоростью {{3}} {{7}}. За {{1}} мин{{10}} пройдено {{3}} × {{4}} = {{5}} {{6}}. Перед вторым стартом осталось {{8}} − {{5}} = {{9}} {{6}}.',
      '{{0}} is still waiting. In the first {{1}} min{{10}}, {{2}} travels at {{3}} {{7}} and covers {{3}} × {{4}} = {{5}} {{6}}. The remaining gap is {{8}} − {{5}} = {{9}} {{6}}.',
      actorProseName(late.actor,'start'),f(late.start),actorProseName(early.actor),f(earlySpeed),f(late.start.div(period)),f(spent),unit,rateUnit,f(gap),f(rest),period===60 ? tr(' ({{0}} ч)',' ({{0}} h)',f(late.start.div(period))) : '')})
  const rateTitle = tr('Скорость сближения','Closing speed')
  const rateBody = driven ? tr('Скорость против течения относительно берега равна {{0}} − {{1}} = {{2}} {{3}}. Плот плывёт навстречу со скоростью {{1}} {{3}}, поэтому скорость сближения равна {{2}} + {{1}} = {{4}} {{3}}.',
    'The upstream speed relative to shore is {{0}} − {{1}} = {{2}} {{3}}. The raft drifts towards the vessel at {{1}} {{3}}, so their closing speed is {{2}} + {{1}} = {{4}} {{3}}.',
    f(late.own.abs()),f(late.current.abs()),f(lateSpeed),rateUnit,f(closing))
    : tr('Оба судна сносит одним течением. При сложении встречных скоростей относительно берега прибавка на одном пути равна потере на другом. Поэтому скорость сближения равна сумме собственных скоростей, {{0}} + {{1}} = {{2}} {{3}}.',
      'The same current carries both vessels. The downstream gain and the upstream loss cancel when the shore speeds are added. The closing speed is the sum of the still-water speeds, {{0}} + {{1}} = {{2}} {{3}}.',
      f(early.own.abs()),f(late.own.abs()),f(closing),rateUnit)
  function shore(leg: typeof early, sense: number, speed: typeof earlySpeed) {
    return f(leg.own.abs()) + (leg.current.cmp(0)===sense ? ' + ' : ' − ') + f(leg.current.abs()) + ' = ' + f(speed)
  }
  const speeds = modelTable(tr('Скорости после обоих стартов','Speeds after both departures'), [
    tr('Скорость относительно берега, {{0}}','Shore speed, {{0}}',rateUnit),
  ], [
    {label:early.actor.name,values:[shore(early,direction,earlySpeed)]},
    {label:late.actor.name,values:[shore(late,-direction,lateSpeed)]},
  ],tr('Участник','Participant'))
  steps.push({title:rateTitle,moment:separationMoment(late.start,rateTitle,question,rest),body:rateBody,model:speeds})
  const wait = when.sub(late.start)
  if (question.kind === 'separation') steps.push({title:tr('Расстояние в заданный момент','Separation at the stated time'),moment:result.moment,
    body:tr('После второго старта прошло {{0}} − {{1}} = {{2}} мин. Осталось {{3}} − {{4}} × {{5}} = {{6}} {{7}}.',
      'After the second departure, {{0}} − {{1}} = {{2}} min have elapsed. The remaining gap is {{3}} − {{4}} × {{5}} = {{6}} {{7}}.',
      f(when),f(late.start),f(wait),f(rest),f(closing),f(wait.div(period)),f(left),unit)})
  else {
    const place = early.initial.add(earlySpeed.mul(direction).mul(when).div(period))
    const delay = late.start.cmp(0)===0 ? '' : tr(' От начала отсчёта прошло {{0}} + {{1}} = {{2}} мин.', ' From the start, the elapsed time is {{0}} + {{1}} = {{2}} min.',f(late.start),f(wait),f(when))
    steps.push({title:tr('Время встречи','Meeting time'),moment:result.moment,
      body:tr('Чтобы расстояние {{0}} {{1}} сократилось до нуля, потребуется {{2}}{{3}} = {{4}} мин.',
        'To close the gap of {{0}} {{1}} takes {{2}}{{3}} = {{4}} min.',f(rest),unit,divisionText(rest,closing),period===60?' × 60':'',f(wait))+delay})
    if (driven) steps.push({title:tr('Проверяем место встречи','Check the meeting point'),moment:result.moment,
      body: early.initial.cmp(0)===0 && direction>0 && period===60
        ? tr('За {{0}} мин, или {{1}} ч, плот проплывёт от места спуска {{2}} × {{1}} = {{3}} {{4}}. Здесь он и встретит судно.',
          'In {{0}} min, or {{1}} h, the raft travels {{2}} × {{1}} = {{3}} {{4}} from its launch point. This is where it meets the vessel.',
          f(when),f(when.div(period)),f(earlySpeed),f(place),unit)
        : tr('За {{0}} мин плот переместился от отметки {{1}} до отметки {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.',
        'In {{0}} min the raft moves from position {{1}} to position {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.',
        f(when),f(early.initial),direction>0?'+':'−',f(earlySpeed),f(when.div(period)),f(place),unit)})
  }
  return steps
}

export function waterProof(problem:Problem, result:Solved): Step[] | undefined {
  if (problem.scene.environment==='lake') return lakeReadings(problem,result) ?? simpleWaterTrip(problem,result) ?? relativeVessels(problem,result)
  if (problem.scene.environment==='river') return timedLegs(problem,result) ?? approachingBoats(problem,result) ?? seasonalCurrentProof(problem,result) ?? simpleWaterTrip(problem,result)
}
