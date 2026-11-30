import { actorProseName } from '../content/actorProseName'
import type { Actor, EventFact, Lesson, Stage } from '../domain/model'
import { minutesPerPeriod } from '../domain/model'
import { differentRouteTrials } from '../domain/routeTrials'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import type { ProofMoment, ProofRow } from './evidence'
import { Contradiction, format, type Linear, number, type Problem, project, reader, type Solution, type Step, unitName, Unproved } from './facts'
import { differenceText, divisionText, intervalCalculation } from './notation'
import { sceneCoordinateOrigin } from './coordinateLandmarks'

type Index = 0 | 1
export interface EncounterParameterEvidence {
  kind: 'encounterParameter'
  /** Meeting coordinate explicitly specified by the difference of two disclosed lengths. */
  givenMeetingPosition?:{calculation:string; origin:string; distance:string}
  unit: string
  coordinateOrigin?: string
  series: [EncounterSeries, EncounterSeries]
  /** Departure from which the stated travel time to the meeting is measured. */
  timedDeparture?: Index
  rows: ProofRow[]
  reading: {kind:'interval'|'position'|'slope'; seriesIndex:Index; fromMinutes:string; toMinutes:string}
  steps: Step[]
  moment: ProofMoment
}

interface EncounterSeries {
  actorId:string
  name:string
  startMinutes:string
  initial:string
  perMinute:string
}

interface Leg {
  actor: Actor
  departure: Stage
  start: Rational
  initial: Rational
  rate: Linear
  arrival?: {stageId:string; markId:string; coordinate:Linear}
}

function readLeg(problem: Problem, actor: Actor): Leg | undefined {
  const [departure, next] = actor.stages
  if (departure?.start.kind !== 'time' || actor.stages.length > 2 || departure.graph || departure.docked) return
  const read = reader(problem)
  const units = sceneUnits(problem.scene)
  const start = read(departure.start.minutes, units.time).exact()
  if (start.cmp(0) < 0) return
  let arrival
  if (next) {
    const trigger = next.start
    if (trigger.kind !== 'reaches' || trigger.actorId !== actor.id) return
    const mark = problem.scene.landmarks.find(m => m.id === trigger.markId)
    if (!mark) return
    arrival = {stageId:next.id, markId:mark.id, coordinate:read(mark.at, units.quantity)}
  }
  return {actor, departure, start, initial:read(actor.initial, units.quantity).exact(), rate:read(departure.rate, units.rate), arrival}
}

const zero = (value: Linear) => !value.terms.size && value.constant.cmp(0) === 0
const other = (index: Index): Index => index === 0 ? 1 : 0
const indices = [0,1] as const

interface Encounter {
  markId:string
  mark: Linear
  /** When stated, the interval starts at the named departure. */
  timed?: {from:Index; elapsed:Linear}
}

function commonEndpoint(problem: Problem, legs: [Leg,Leg], fact: EventFact, period: Rational): Encounter | undefined {
  if (fact.kind !== 'elapsed') return
  const end = indices.find(i => legs[i].arrival?.stageId === fact.toStageId)
  if (end === undefined) return
  const arrival = legs[end].arrival!
  const peer = legs[other(end)]
  if (peer.arrival && peer.arrival.markId !== arrival.markId) return
  const elapsed = reader(problem)(fact.minutes, 'min')
  if (peer.arrival?.stageId === fact.fromStageId && zero(elapsed)) return {markId:arrival.markId,mark:arrival.coordinate}
  const from = indices.find(i => legs[i].departure.id === fact.fromStageId)
  if (from === undefined) return
  // A timed arrival at one landmark need not be a meeting. The second
  // trajectory must reach that coordinate at the same instant as an
  // identity in the original givens, before the requested value is known.
  const duration = elapsed.plus(number(legs[from].start.sub(peer.start))).times(q(1).div(period))
  const delta = peer.rate.terms.size ? peer.rate.times(duration.exact()) : duration.times(peer.rate.constant)
  if (!zero(arrival.coordinate.minus(number(peer.initial)).minus(delta))) return
  return {markId:arrival.markId,mark:arrival.coordinate, timed:{from,elapsed}}
}

/** The reading must be the requested quantity itself, converted to the authored unit. */
function measures(value: Linear, target: Pick<Problem['parameters'][number], 'id'|'unit'>, unit: string, magnitude = false) {
  const factor = unitConversion(target.unit, unit)
  const coefficient = value.terms.get(target.id)
  if (!factor || !coefficient || value.terms.size !== 1 || value.constant.cmp(0) !== 0) return false
  return (magnitude ? coefficient.abs() : coefficient).cmp(factor) === 0
}

/** Identify a delayed departure and a common arrival before using a solution.
 * A timed arrival at a mark alone is insufficient to state a meeting. */
export function delayedRoadEncounter(lesson: Lesson) {
  const {scene, question} = lesson
  const [fact] = lesson.eventFacts ?? []
  const target = question.kind === 'parameter' && lesson.parameters.find(p => p.id === question.paramId)
  if (!target || target.given || fact?.kind !== 'elapsed' || lesson.eventFacts?.length !== 1 ||
      scene.environment !== 'road' || scene.actors.length !== 2 ||
      differentRouteTrials(scene,scene.actors[0].id,scene.actors[1].id)) return
  try {
    const problem = project(lesson)
    const a = readLeg(problem,scene.actors[0]), b = readLeg(problem,scene.actors[1])
    if (!a || !b) return
    const pair: [Leg,Leg] = a.start.cmp(b.start) > 0 ? [b,a] : [a,b]
    const [first,second] = pair
    if (first.start.cmp(0) !== 0 || second.start.cmp(0) !== 1) return
    const event = commonEndpoint(problem,pair,fact,q(minutesPerPeriod(scene.period)))
    if (event?.timed?.from !== 1) return
    const {elapsed} = event.timed
    const mark = scene.landmarks.find(point => point.id === event.markId)!
    if (measures(elapsed,target,'min') && pair.every(leg => !leg.rate.terms.size))
      return {first,second,mark,fact,target,requested:'elapsed' as const}
    if (elapsed.terms.size || elapsed.constant.cmp(0) !== 1) return
    const speed = indices.find(i => measures(pair[i].rate,target,sceneUnits(scene).rate,true) &&
      !pair[other(i)].rate.terms.size)
    if (speed !== undefined) return {first,second,mark,fact,target,requested:'speed' as const,speed}
  } catch (error) {
    if (!(error instanceof Unproved || error instanceof Contradiction)) throw error
  }
}

function offset(leg: Leg, time: Rational) {
  return time.cmp(leg.start) > 0 ? time.sub(leg.start) : q(0)
}

function construct(problem: Problem, result: Extract<Solution,{status:'solved'}>, legs: [Leg,Leg],
  event: Encounter, period: Rational, target: Problem['parameters'][number]): EncounterParameterEvidence | undefined {
  const units = sceneUnits(problem.scene)
  const unit = unitName(units.quantity)
  const latest = legs[0].start.cmp(legs[1].start) > 0 ? legs[0].start : legs[1].start
  const steps: Step[] = []
  let end: Rational, value: Rational, rawUnit: string, index: Index, kind: EncounterParameterEvidence['reading']['kind']
  let givenMeetingPosition:EncounterParameterEvidence['givenMeetingPosition']
  const slopes: [Rational,Rational] = [q(0),q(0)]
  if (event.timed && !event.timed.elapsed.terms.size) {
    const asked = indices.find(i => measures(legs[i].rate, target, units.rate, true))
    if (asked === undefined || event.timed.elapsed.constant.cmp(0) < 0) return
    index = asked
    kind = 'slope'
    end = legs[event.timed.from].start.add(event.timed.elapsed.constant)
    if (end.cmp(latest) <= 0) return
    const known = other(index)
    const source = legs[known]
    slopes[known] = source.rate.exact().div(period)
    const ordinate = source.initial.add(slopes[known].mul(end.sub(source.start)))
    const run = end.sub(legs[index].start)
    const rise = ordinate.sub(legs[index].initial)
    slopes[index] = rise.div(run)
    // The requested speed can enter the signed command with either sign.
    // The independently derived displacement must agree with that direction.
    if (slopes[index].mul(legs[index].rate.terms.get(target.id)!).cmp(0) < 0) return
    value = slopes[index].abs().mul(period)
    rawUnit = units.rate
    const at = problem.scene.landmarks.find(mark => mark.id === event.markId)?.at
    if (at && typeof at === 'object' && 'op' in at && at.op === 'sub' &&
        [at.left,at.right].every(term => typeof term === 'string' || 'param' in term)) {
      const read = reader(problem)
      const whole = read(at.left,units.quantity), part = read(at.right,units.quantity)
      if (!whole.terms.size && !part.terms.size && whole.constant.sub(part.constant).cmp(ordinate) === 0) {
        givenMeetingPosition = {calculation:differenceText(whole,part,problem)+' = '+format(ordinate)+' '+unit,
          origin:whole.constant.toString(),distance:part.constant.toString()}
      }
    }
    const departure = legs[event.timed.from].start, delay = event.timed.elapsed.constant
    const clock = (departure.cmp(0) === 0 ? '' : format(departure)+' + '+format(delay)+' = ')+format(end)
    const hours = period.cmp(1) === 0 ? '' : tr('{{0}} мин = {{1}} ч. ', '{{0}} min = {{1}} h. ',format(delay),format(delay.div(period)))
    steps.push({
      title:tr('Отмечаем время встречи', 'Mark the meeting time'),
      body:hours+tr('От старта в {{0}} мин до встречи проходит {{1}} мин. Отметим на горизонтальной оси t = {{2}} мин и проведём через эту отметку вертикаль.',
        'The meeting is {{1}} min after the departure at {{0}} min. Mark t = {{2}} min on the time axis and draw a vertical line there.',
        format(departure),format(delay),clock),
    },{
      title:tr('Находим общую точку', 'Locate the shared point'),
      body:givenMeetingPosition
        ? tr('По двум расстояниям из условия находим координату встречи: {{0}}. На вертикали встречи отмечаем эту точку. Соединяем её с точками старта обоих участников.',
          'The two distances in the problem give the meeting position: {{0}}. Mark that point on the meeting-time line and join it to both departures.',givenMeetingPosition.calculation)
        : tr('{{0}} отправляется в {{1}} мин с отметки {{2}} {{3}} со скоростью {{4}} {{5}}. Найдём координату в момент встречи: {{6}} {{3}}. Соединяем эту точку с точкой старта. Вторая линия движения проходит через ту же точку встречи.',
        '{{0}} leaves at {{1}} min from {{2}} {{3}}, travelling at {{4}} {{5}}. Calculate the position at the meeting time: {{6}} {{3}}. Join this point to the starting point. The second line must pass through that same meeting point.',
        actorProseName(source.actor,'start'),format(source.start),format(source.initial),unit,format(source.rate.exact().abs()),unitName(units.rate),intervalCalculation(number(source.initial),source.rate,end.sub(source.start),period,problem)+' = '+format(ordinate)),
    },{
      title:tr('Читаем скорость по наклону', 'Read the speed from the slope'),
      body:tr('Соединяем точку старта «{{0}}» ({{1}} мин, {{2}} {{3}}) с точкой встречи. По горизонтали прошло {{4}} {{5}}, по вертикали координата изменилась на {{6}} {{3}}. Скорость равна {{7}} = {{8}} {{9}}.',
        'Join the departure of {{0}} at ({{1}} min, {{2}} {{3}}) to the meeting point. The horizontal interval is {{4}} {{5}} and the change in position is {{6}} {{3}}. The speed is {{7}} = {{8}} {{9}}.',
        actorProseName(legs[index].actor), format(legs[index].start), format(legs[index].initial), unit, format(run.div(period)),
        unitName(period.cmp(1) === 0 ? 'min' : 'h'), format(rise), divisionText(rise.abs(),run.div(period)), format(value), unitName(rawUnit)),
    })
  } else {
    if (event.timed && measures(event.timed.elapsed, target, 'min')) {
      kind = 'interval'; index = event.timed.from; rawUnit = 'min'
    } else if (!event.timed && measures(event.mark, target, units.quantity)) {
      kind = 'position'; index = 0; rawUnit = units.quantity
    } else return
    for (const i of indices) slopes[i] = legs[i].rate.exact().div(period)
    const positions = legs.map((leg,i) => leg.initial.add(slopes[i].mul(offset(leg,latest))))
    const difference = slopes[0].sub(slopes[1])
    if (difference.cmp(0) === 0) return
    const gap = positions[1].sub(positions[0])
    const [ahead,behind] = [...positions].sort((a,b) => b.cmp(a))
    const [fast,slow] = slopes.map(s => s.abs()).sort((a,b) => b.cmp(a))
    const closing = format(fast)+(slopes[0].cmp(0) === slopes[1].cmp(0) ? ' − ' : ' + ')+format(slow)+' = '+format(difference.abs())
    const remaining = gap.div(difference)
    if (remaining.cmp(0) <= 0) return
    end = latest.add(remaining)
    const coordinate = positions[0].add(slopes[0].mul(remaining))
    value = kind === 'interval' ? end.sub(legs[index].start) : coordinate
    steps.push({
      title:tr('Строим две линии движения', 'Draw the two position lines'),
      body:indices.map(i => {
        const leg = legs[i], speed = leg.rate.exact().abs()
        const change = period.cmp(1) === 0 ? format(speed) : divisionText(speed,period)+' = '+format(slopes[i].abs())
        const direction = slopes[i].cmp(0) < 0 ? tr('уменьшается','decreases') : tr('увеличивается','increases')
        return tr('{{0}} отправляется в {{1}} мин с отметки {{2}} {{3}}. При скорости {{4}} {{5}} координата за минуту {{6}} на {{7}} {{3}}.',
          '{{0}} leaves at {{1}} min from {{2}} {{3}}. At {{4}} {{5}}, the position {{6}} by {{7}} {{3}} each minute.',
          actorProseName(leg.actor,'start'),format(leg.start),format(leg.initial),unit,format(speed),unitName(units.rate),direction,change)
      }).join(' '),
    },{
      title:tr('Находим пересечение', 'Locate the intersection'),
      body:indices.filter(i => legs[i].start.cmp(latest)<0).map(i => tr('Найдём координату к моменту второго старта. {{0}} {{1}}. ', 'Find the earlier traveller’s position when the second one sets off. {{0}} {{1}}. ',
        intervalCalculation(number(legs[i].initial),legs[i].rate,latest.sub(legs[i].start),period,problem)+' = '+format(positions[i]),unit)).join('')
        + tr('В {{0}} мин между ними {{1}} {{2}}. За минуту расстояние уменьшается на {{3}} {{2}}. Линии пересекутся ещё через {{4}} = {{5}} мин. От начала отсчёта это {{0}} + {{5}} = {{6}} мин.',
          'At {{0}} min they are {{1}} {{2}} apart. Their separation decreases by {{3}} {{2}} each minute. The lines intersect after another {{4}} = {{5}} min, at {{0}} + {{5}} = {{6}} min from the start.',
          format(latest),differenceText(number(ahead),number(behind),problem)+' = '+format(gap.abs()),unit,closing,divisionText(gap.abs(),difference.abs()),format(remaining),format(end)),
    },kind === 'interval' ? {
      title:tr('Читаем промежуток на оси времени', 'Read the interval on the time axis'),
      body:tr('От старта участника «{{0}}» до встречи прошло {{1}} − {{2}} = {{3}} мин.',
        'The interval from the departure of {{0}} to the meeting is {{1}} − {{2}} = {{3}} min.',
        actorProseName(legs[index].actor),format(end),format(legs[index].start),format(value)),
    } : {
      title:tr('Читаем координату встречи', 'Read the meeting position'),
      body:tr('От пересечения проводим горизонталь к оси координат. Вычислим эту координату по линии «{{0}}». {{1}} {{2}}.',
        'Trace horizontally from the intersection to the position axis. Calculate the coordinate on the line for {{0}}. {{1}} {{2}}.',
        actorProseName(legs[0].actor), intervalCalculation(number(legs[0].initial), legs[0].rate, end.sub(legs[0].start), period, problem) + ' = ' + format(value), unit),
    })
  }
  // A participant stationary at their own arrival landmark could have
  // started the next command immediately; the timed fact may name only
  // the other participant's arrival.
  if (indices.some(i => legs[i].arrival && slopes[i].cmp(0) === 0)) return
  const conversion = unitConversion(rawUnit, target.unit)
  if (!conversion || value.mul(conversion).cmp(result.answerKey) !== 0) return
  if (conversion.cmp(1) !== 0) steps.at(-1)!.body += ' ' + format(value) + ' ' + unitName(rawUnit) + ' = ' + result.answer + '.'
  const times = [...new Set(['0', ...legs.map(leg => leg.start.toString()), end.toString()])].sort((a,b) => q(a).cmp(b))
  const rows = times.map((minutes): ProofRow => ({
    minutes, reason:minutes === end.toString() ? 'answer' : minutes === '0' ? 'start' : 'stage',
    values:legs.map((leg,i) => leg.initial.add(slopes[i].mul(offset(leg,q(minutes)))).toString()),
  }))
  const series = (i: Index): EncounterSeries => ({actorId:legs[i].actor.id, name:legs[i].actor.name,
    startMinutes:legs[i].start.toString(), initial:legs[i].initial.toString(), perMinute:slopes[i].toString()})
  const mark = problem.scene.landmarks.find(item => item.id === event.markId)!
  const moment = {minutes:end.toString(), markId:mark.id, caption:tr('Встреча · {{0}}', 'Meeting · {{0}}', mark.label)}
  return {kind:'encounterParameter', unit, rows, coordinateOrigin:sceneCoordinateOrigin(problem), series:[series(0),series(1)], moment,
    ...(givenMeetingPosition && {givenMeetingPosition}),
    ...(kind === 'slope' && event.timed && {timedDeparture:event.timed.from}),
    reading:{kind, seriesIndex:index, fromMinutes:legs[index].start.toString(), toMinutes:end.toString()}, steps}
}

/** Optional independent construction from the original premises. Neither a
 * solver substitution nor the verified answer supplies a point in this plot. */
export function encounterParameterEvidence(problem: Problem, result: Solution): EncounterParameterEvidence | undefined {
  const {scene, question} = problem
  if (result.status !== 'solved' || question.kind !== 'parameter' || !problem.eventFacts?.length ||
      scene.environment !== 'road' || scene.actors.length !== 2 || problem.substitutions?.size) return
  const target = problem.parameters.find(p => p.id === question.paramId)
  if (!target || target.value !== undefined || differentRouteTrials(scene, scene.actors[0].id, scene.actors[1].id)) return
  try {
    const legs = scene.actors.map(actor => readLeg(problem,actor))
    if (!legs[0] || !legs[1]) return
    const pair: [Leg,Leg] = [legs[0],legs[1]]
    const period = q(minutesPerPeriod(scene.period))
    for (const fact of problem.eventFacts) {
      const event = commonEndpoint(problem,pair,fact,period)
      const evidence = event && construct(problem,result,pair,event,period,target)
      if (evidence) return evidence
    }
  } catch { /* An unknown start, coordinate or nonlinear rate leaves this construction unavailable. */ }
}
