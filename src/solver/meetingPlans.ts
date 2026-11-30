import { tr } from '../i18n/messages'
import { DomainError } from '../domain/errors'
import type { Simulation } from '../domain/simulation'
import { minutesPerPeriod, type Actor, type Lesson, type Scalar } from '../domain/model'
import { routeTrialGroups } from '../domain/routeTrials'
import { q, type Rational } from '../domain/rational'
import { displayUnit, sceneUnits } from '../domain/units'
import { Contradiction, Unproved, format, number, project, reader, unitName, type Linear, type Problem, type Step } from './facts'
import { divisionText } from './notation'
import { modelTable } from './modelTable'

const equal = (a:Linear,b:Linear) => {
  const difference = a.minus(b)
  return difference.terms.size === 0 && difference.constant.cmp(0) === 0
}
interface Plan {
  actors:Actor[]; time:Rational; distance:Rational; leftStart:Rational; speeds:Linear[]; markId:string; caption:string
}

/** Recover a meeting from its stated distance = time × closing speed.
 * Its two signed commands must start together and reach the very same mark at that time. */
function meetingPlans(problem:Problem) {
  const {scene} = problem
  const read = reader(problem)
  const units = sceneUnits(scene)
  const timeUnit = scene.period === 'hour' ? 'h' : 'min'
  const groups = new Map<string,Actor[]>()
  for (const actor of scene.actors) {
    const [start,stop] = actor.stages
    if (actor.stages.length !== 2 || start.start.kind !== 'time' || read(start.start.minutes,'min').exact().cmp(0) !== 0 ||
      stop.start.kind !== 'reaches' || stop.start.actorId !== actor.id || read(stop.rate,units.rate).exact().cmp(0) !== 0 ||
      actor.stages.some(s => s.graph || s.docked)) return []
    const {markId} = stop.start
    groups.set(markId,[...(groups.get(markId) ?? []),actor])
  }
  if (groups.size !== 2) return []
  // Older lessons placed both runs on one unlabelled road. When a teacher
  // assigns trials, the two riders at each meeting must belong to that run.
  if (scene.actors.some(actor => actor.trialId !== undefined)) {
    const trials = routeTrialGroups(scene)
    const meetings = [...groups.values()]
    if (trials.length !== 2 || trials.some(trial => trial.length !== 2 ||
      !meetings.some(riders => riders.length === 2 && riders.every(rider => trial.includes(rider))))) return []
  }
  const plans:Plan[] = []
  for (const [markId,actors] of groups) {
    const mark = scene.landmarks.find(m => m.id === markId)
    if (!mark || actors.length !== 2) return []
    const pair = actors.map(a => ({start:read(a.initial,units.quantity).exact(),rate:read(a.stages[0].rate,units.rate)}))
      .sort((a,b) => a.start.cmp(b.start))
    const [left,right] = pair
    const distance = right.start.sub(left.start)
    if (distance.cmp(0) <= 0) return []
    const closing = left.rate.minus(right.rate)
    const plan = (product:Scalar,span:Scalar) => {
      if (typeof product === 'string' || !('op' in product) || product.op !== 'mul') return
      const length = read(span,units.quantity)
      if (!equal(length,number(distance))) return
      for (const [duration,sum] of [[product.left,product.right],[product.right,product.left]]) {
        // Only a sum of two speeds is a candidate for this explanation.
        if (typeof sum === 'string' || !('op' in sum) || sum.op !== 'add' || !equal(read(sum,units.rate),closing)) continue
        const time = read(duration,timeUnit).exact()
        if (time.cmp(0) <= 0 || !equal(read(product,units.quantity),closing.times(time)) ||
          !equal(read(mark.at,units.quantity),number(left.start).plus(left.rate.times(time)))) continue
        return {actors,time,distance,leftStart:left.start,speeds:[left.rate,right.rate.times(q(-1))],markId,caption:mark.label}
      }
    }
    let match:Plan | undefined
    for (const relation of problem.relations ?? []) {
      if (displayUnit(relation.unit, 'en') !== displayUnit(units.quantity, 'en')) continue
      match = plan(relation.left,relation.right) ?? plan(relation.right,relation.left)
      if (match) break
    }
    if (!match) return []
    plans.push(match)
  }
  return plans
}

export interface MeetingPlanEnd {
  time: Rational
  caption: string
}

/** These comparison runs state motion up to the meeting. Their final stages
 * hold the illustration at the endpoint while the other run can still play. */
export function meetingPlanEnds(lesson:Lesson, simulation:Simulation): ReadonlyMap<string,MeetingPlanEnd> {
  const ends = new Map<string,MeetingPlanEnd>()
  if (lesson.scene.environment !== 'road' || lesson.question.kind !== 'parameter' ||
    lesson.scene.actors.length !== 4 || !lesson.relations?.length) return ends
  let plans: Plan[]
  try {
    plans = meetingPlans(project(lesson))
  } catch (error) {
    if (error instanceof Unproved || error instanceof Contradiction || error instanceof DomainError || error instanceof RangeError) return ends
    throw error
  }
  for (const {actors, time, caption} of plans) {
    const end = {time:time.mul(minutesPerPeriod(lesson.scene.period)), caption}
    if (end.time.cmp(simulation.duration) > 0 || !actors.every(actor =>
      simulation.events.some(event => event.stageId === actor.stages[1].id && event.time.cmp(end.time) === 0))) continue
    // An authored observation after the meeting extends the depicted run.
    const observedLater = lesson.observations?.some(({quantity,minutes}) => quantity.kind !== 'stock' &&
      actors.some(actor => actor.id === quantity.actorId) && q(minutes).cmp(end.time) > 0)
    const measuredLater = lesson.eventFacts?.some(fact => fact.kind === 'distanceAtStage' &&
      actors.some(actor => actor.id === fact.actorId) &&
      simulation.events.some(event => event.stageId === fact.stageId && event.time.cmp(end.time) > 0))
    if (observedLater || measuredLater) continue
    for (const actor of actors) ends.set(actor.id,end)
  }
  return ends
}

export function compareMeetingPlans(problem:Problem): {steps:Step[]; equationSteps:Step[]; equationAlternative:true} | undefined {
  const {scene,question} = problem
  if (scene.environment !== 'road' || question.kind !== 'parameter' || scene.actors.length !== 4) return
  const target = problem.parameters.find(p => p.id === question.paramId)
  const units = sceneUnits(scene)
  if (!target || target.value || displayUnit(target.unit, 'en') !== displayUnit(units.rate, 'en')) return
  const plans = meetingPlans(problem)
  if (plans.length !== 2) return
  const requested = reader(problem)({param:target.id},units.rate)
  // Identify the original run by the unscaled requested speed, independent of actor or relation order.
  const baseIndex = plans.findIndex(p => p.speeds.some(speed => equal(speed,requested)))
  if (baseIndex === -1) return
  const base = plans[baseIndex], next = plans[1-baseIndex]
  if (base.leftStart.cmp(next.leftStart) !== 0 || base.distance.cmp(next.distance) !== 0) return
  const i = base.speeds.findIndex(speed => equal(speed,requested))
  const other = base.speeds[1-i], changed = next.speeds[i]
  const gain = next.speeds[1-i].minus(other)
  const factor = changed.terms.get(target.id)
  if (!factor || factor.cmp(1) <= 0 || changed.terms.size !== 1 || changed.constant.cmp(0) !== 0 ||
    other.terms.size !== 1 || other.terms.has(target.id) || gain.terms.size || gain.constant.cmp(0) < 0) return
  const v1 = base.distance.div(base.time), v2 = next.distance.div(next.time)
  const difference = v2.sub(v1)
  const extra = difference.sub(gain.constant), multiplier = factor.sub(1)
  const speed = extra.div(multiplier)
  if (speed.cmp(0) <= 0 || v1.cmp(speed) <= 0) return
  const rateUnit = unitName(units.rate), period = minutesPerPeriod(scene.period)
  const periodUnit = unitName(period === 60 ? 'h' : 'min')
  function closing(plan:Plan,total:Rational,title:string):Step {
    return {title, body:tr('До встречи вместе преодолевают {{0}} {{1}} за {{2}} {{3}}. Скорость сближения равна {{4}} = {{5}} {{6}}.',
      'Together they cover {{0}} {{1}} in {{2}} {{3}} before they meet. Their closing speed is {{4}} = {{5}} {{6}}.',
      format(plan.distance), unitName(units.quantity), format(plan.time), periodUnit, divisionText(plan.distance,plan.time), format(total), rateUnit),
      moment:{minutes:plan.time.mul(period).toString(),markId:plan.markId,caption:plan.caption}}
  }
  const table = modelTable(tr('Сравнение заездов', 'Compare the races'), [
    tr('Путь до встречи двух участников, {{0}}', 'Combined distance to the meeting, {{0}}', unitName(units.quantity)),
    tr('Длительность, {{0}}', 'Duration, {{0}}', periodUnit),
    tr('Скорость сближения, {{0}}', 'Closing speed, {{0}}', rateUnit),
  ], [
    {label:tr('Первый', 'First'), values:[format(base.distance), format(base.time), format(v1)]},
    {label:tr('Второй', 'Second'), values:[format(next.distance), format(next.time), format(v2)]},
  ], tr('Заезд', 'Race'))!
  table.followup = tr('Скорость сближения выросла на {{0}} − {{1}} = {{2}} {{3}}. Из них {{4}} {{3}} прибавил другой участник. На изменение искомой скорости пришлось {{2}} − {{4}} = {{5}} {{3}}. {{6}}',
      'The closing speed increased by {{0}} − {{1}} = {{2}} {{3}}. The other participant accounts for {{4}} {{3}} of that increase. The increase in the speed we want is {{2}} − {{4}} = {{5}} {{3}}. {{6}}',
      format(v2), format(v1), format(difference), rateUnit, format(gain.constant), format(extra), (factor.cmp(2) === 0 ? tr('При удвоении прибавка равна исходной скорости.',
        'Doubling a speed increases it by exactly its original value.') :
        tr('При умножении скорости на {{0}} прибавка составляет {{0}} − 1 = {{1}} исходной скорости. Значит, исходная скорость равна {{2}} = {{3}} {{4}}.',
          'Multiplying the speed by {{0}} increases it by {{0}} − 1 = {{1}} times its original value. The original speed is therefore {{2}} = {{3}} {{4}}.',
          format(factor), format(multiplier), divisionText(extra,multiplier), format(speed), rateUnit)))
  const steps = [closing(base,v1,tr('Скорость сближения в первом заезде', 'Closing speed in the first race')), closing(next,v2,tr('Скорость сближения во втором заезде', 'Closing speed in the second race')),
    {title:tr('Сравниваем прибавки к скоростям', 'Compare the increases in speed'),
      body:tr('Оба заезда начинаются с одного и того же расстояния между участниками.', 'The riders start the same distance apart in both races.'), model:table,
      established:{parameterId:target.id,value:speed.toString()}}]
  const otherSpeed = v1.sub(speed)
  const equations = [
    {title:tr('Скорости в первом заезде','Speeds in the first race'),body:tr('Пусть x — искомая скорость, y — скорость другого участника в первом заезде ({{0}}). Они ехали навстречу друг другу {{1}} {{2}} и вместе прошли {{3}} {{4}}. Тогда {{1}}(x + y) = {{3}}, откуда x + y = {{5}}.',
      'Let x be the requested speed and y the other speed in the first race ({{0}}). They rode towards each other for {{1}} {{2}}, covering {{3}} {{4}} between them. Thus {{1}}(x + y) = {{3}}, giving x + y = {{5}}.',rateUnit,format(base.time),periodUnit,format(base.distance),unitName(units.quantity),format(v1))},
    {title:tr('Скорости во втором заезде','Speeds in the second race'),body:tr('Теперь скорости равны {{0}}x и y + {{1}}. Тот же путь пройден за {{2}} {{3}}: {{2}}({{0}}x + y + {{1}}) = {{4}}, откуда {{0}}x + y = {{5}} − {{1}} = {{6}}.',
      'The new speeds are {{0}}x and y + {{1}}. They cover the same distance in {{2}} {{3}}: {{2}}({{0}}x + y + {{1}}) = {{4}}, giving {{0}}x + y = {{5}} − {{1}} = {{6}}.',format(factor),format(gain.constant),format(next.time),periodUnit,format(next.distance),format(v2),format(v2.sub(gain.constant)))},
    {title:tr('Вычитаем первое уравнение из второго','Subtract the first equation from the second'),body:tr('После вычитания y сокращается: ({{0}} − 1)x = {{1}} − {{2}} = {{3}}. Значит, x = {{4}} = {{5}} {{6}}. Тогда y = {{2}} − {{5}} = {{7}} {{6}}.',
      'Subtracting eliminates y: ({{0}} − 1)x = {{1}} − {{2}} = {{3}}. Hence x = {{4}} = {{5}} {{6}} and y = {{2}} − {{5}} = {{7}} {{6}}.',format(factor),format(v2.sub(gain.constant)),format(v1),format(extra),divisionText(extra,multiplier),format(speed),rateUnit,format(otherSpeed))},
    {title:tr('Проверка в исходном равенстве','Check the original equation'),body:tr('В первом заезде {{0}} × ({{1}} + {{2}}) = {{3}} {{4}}. Во втором {{5}} × ({{6}} × {{1}} + {{2}} + {{7}}) = {{3}} {{4}}.',
      'The distance in the first race is {{0}} × ({{1}} + {{2}}) = {{3}} {{4}}. In the second it is {{5}} × ({{6}} × {{1}} + {{2}} + {{7}}) = {{3}} {{4}}.',format(base.time),format(speed),format(otherSpeed),format(base.distance),unitName(units.quantity),format(next.time),format(factor),format(gain.constant))}]
  return {steps,equationSteps:equations,equationAlternative:true}
}
