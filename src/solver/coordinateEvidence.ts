import { actorProseName } from '../content/actorProseName'
import { minutesPerPeriod, parameterIds, type Observation, type Question, type Scene } from '../domain/model'
import { sceneUnits } from '../domain/units'
import { unitName, type Problem } from './facts'
import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import { proofRow, type PiecewiseEvidence, type ProofRow, type ProofSeries, type RouteEvidence } from './evidence'
import { at, participant, type Interval, type Motion, type Premises } from './intervals'
import { sceneCoordinateOrigin } from './coordinateLandmarks'

type Meeting = Extract<Question, {kind:'catch' | 'firstCoincidence'}>
type Knot = {time:Rational; reason:ProofRow['reason']}

/** Constant-rate intervals are straight between their endpoints. Every bend in
 * a plotted actor's line must have a proved absolute coordinate. */
function coordinateRows(proof: Premises, ids: string[], time: Rational, extra: Knot[] = []) {
  const knots = new Map<string, Knot>()
  let previous: Interval | undefined
  for (const interval of proof.intervals) {
    if (interval.start.cmp(time) >= 0) break
    const previousActors = previous?.actors
    if (!previousActors || ids.some(id => previousActors.get(id)?.next !== participant(interval, id).next)) {
      knots.set(interval.start.toString(), {time:interval.start, reason:previous ? 'stage' : 'start'})
    }
    previous = interval
  }
  for (const knot of extra) knots.set(knot.time.toString(), knot)
  knots.set(time.toString(), {time, reason:'answer'})

  const rows: ProofRow[] = []
  let index = 0
  for (const knot of [...knots.values()].sort((a,b) => a.time.cmp(b.time))) {
    while (index+1 < proof.intervals.length && proof.intervals[index+1].start.cmp(knot.time) <= 0) index++
    const interval = proof.intervals[index]
    const values = ids.map(id => at(participant(interval,id), knot.time.sub(interval.start), proof))
    if (values.some(value => value.terms.size)) return
    rows.push(proofRow(knot.time, values.map(value => value.constant), knot.reason))
  }
  return rows
}

export function positionFigure(proof: Premises, id: string, time: Rational, unit: string, observations: Observation[], scene: Scene, parameters?: Problem['parameters']): RouteEvidence | undefined {
  const readings = observations.filter(o => o.quantity.kind === 'position' && o.quantity.actorId === id && q(o.minutes).cmp(time) <= 0)
  const times = new Set(readings.map(o => q(o.minutes).toString()))
  const rows = coordinateRows(proof, [id], time, [...times].map(minutes => ({time:q(minutes), reason:'stage'})))
  if (!rows) return
  const captions = {reading:tr('Координата по условию', 'Given position'), start:tr('Начало отсчёта', 'Start of the timeline'), stage:tr('Смена этапа', 'Stage change'),
    calculatedStart:tr('Вычисленная начальная координата', 'Calculated starting position'),
    answer:tr('Положение в заданное время', 'Position at the given time')}
  const actor = participant(proof.intervals[0], id).actor
  const initialIds = parameterIds(actor.initial)
  const initialInferred = parameters?.some(parameter => initialIds.includes(parameter.id) && parameter.value === undefined)
  const stages:NonNullable<RouteEvidence['positionLaw']>['stages'] = []
  let lawProved = true
  for (const interval of proof.intervals) {
    if (interval.start.cmp(time) >= 0) break
    const {position,rate} = participant(interval,id)
    if (position.terms.size || rate.terms.size) { lawProved = false; break }
    const speed = rate.constant.toString()
    if (stages.at(-1)?.rate !== speed) stages.push({minutes:interval.start.toString(),initial:position.constant.toString(),rate:speed})
  }
  return {kind:'route', quantity:'position', name:tr('Координата · {{0}}', 'Position · {{0}}', actor.name), unit,
    ...(lawProved && stages.length > 0 && {positionLaw:{period:minutesPerPeriod(scene.period),rateUnit:unitName(sceneUnits(scene).rate),stages}}),
    rows:rows.map(row => {
      const givenPosition = times.has(row.minutes)
      const calculatedStart = row.reason === 'start' && !givenPosition && initialInferred
      return {minutes:row.minutes, value:row.values[0], ...(givenPosition && {givenPosition:true as const}),
        ...(calculatedStart && {calculatedStart:true as const}),
        caption:row.reason === 'answer' ? captions.answer : givenPosition ? captions.reading
          : calculatedStart ? captions.calculatedStart : row.reason === 'start' ? captions.start : captions.stage}
    })}
}

export function meetingFigure(proof: Premises, question: Meeting, final: Interval, after: Rational, time: Rational,
  earlierMeetings: Rational[], unit: string, problem: Problem): PiecewiseEvidence | undefined {
  const {scene} = problem
  const ids = [question.firstId, question.secondId]
  const first = participant(final, question.firstId), second = participant(final, question.secondId)
  if ([first,second].some(actor => actor.rate.terms.size || actor.position.terms.size)) return
  const knots: Knot[] = [{time:final.start, reason:final.start.cmp(0) === 0 ? 'start' : 'stage'}]
  if (question.kind === 'catch' || after.cmp(0) > 0) knots.push({time:after, reason:question.kind === 'catch' ? 'pursuit' : 'after'})
  for (const time of earlierMeetings) knots.push({time, reason:'meeting'})
  const rows = coordinateRows(proof, ids, time, knots)
  if (!rows) return
  const line = (motion: Motion): ProofSeries => {
    const through = motion.throughWater
    const water = through && !through.terms.size
      ? {stillRate:through.constant.toString(), current:motion.rate.constant.sub(through.constant).toString()} : undefined
    return {name:motion.actor.name, subject:actorProseName(motion.actor,'start'), intercept:motion.position.constant.toString(),
      perMinute:motion.rate.constant.div(proof.period).toString(), ...(water && {water})}
  }

  // Keep a crossing visible without extending either line past a stage change.
  // Playback limits only this optional illustration beyond the proved answer.
  let end = time.add(time.sub(final.start).div(2))
  if (final.end && end.cmp(final.end) > 0) end = final.end
  if (end.cmp(scene.duration) > 0) end = q(scene.duration)
  const next = (motion: Motion) => at(motion, end.sub(final.start), proof).exact().toString()
  const continuation = end.cmp(time) > 0
    ? {minutes:end.toString(), values:[next(first),next(second)] as [string,string]} : undefined
  const series: [ProofSeries, ProofSeries] = [line(first), line(second)]
  const common = {unit, rows, coordinateOrigin:sceneCoordinateOrigin(problem), rateUnit:unitName(sceneUnits(scene).rate),
    period:minutesPerPeriod(scene.period), segmentStart:final.start.toString(), after:after.toString(), series, ...(continuation && {continuation})}
  const switches = ids.flatMap(id => participant(final,id).actor.stages.flatMap(stage => {
    const event = proof.starts.get(stage.id)
    return event?.reason && event.time.cmp(time)<0 ? [{time:event.time, body:event.reason.body}] : []
  }))
  const stageReasons = [...new Set(switches.sort((a,b) => a.time.cmp(b.time)).map(event => event.body))]
  const timing = stageReasons.length ? {stageReasons} : {}
  return question.kind === 'catch'
    ? {...common,...timing, kind:'catch', ...(question.answerQuantity === 'position' && {answerQuantity:'position'})}
    : {...common,...timing, kind:'meeting', ordinal:earlierMeetings.length+1}
}
