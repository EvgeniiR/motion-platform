import { generateStatementQuestion } from '../content/statement'
import { isLinearRoute, minutesPerPeriod, type Actor, type Lesson, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { positionFigure } from './coordinateEvidence'
import type { EncounterParameterEvidence } from './encounterParameter'
import type { PiecewiseEvidence, ProofMoment, ProofRow, RouteEvidence } from './evidence'
import { format, project, reader, type Solution, type Step, unitName } from './facts'
import { premises, type Premises } from './intervals'
import { divisionText } from './notation'

export interface SchemePanel {
  title: string
  moment: ProofMoment
  /** Exact positions on one spatial line. No time axis. */
  marks: {at:string; label:string}[]
  arrows: {actorId:string; from:string; to:string; label:string}[]
  spans: {from:string; to:string; label:string}[]
}
export interface RouteScheme {
  kind: 'meeting' | 'route'
  title: string
  question: string
  panels: SchemePanel[]
  steps: Step[]
  answer: string
}

type Meeting = Extract<PiecewiseEvidence, {kind:'meeting' | 'catch'}> | EncounterParameterEvidence
type Units = ReturnType<typeof schemeUnits>

function schemeUnits(lesson: Lesson) {
  return {length:unitName(lesson.scene.unit), rate:unitName(sceneUnits(lesson.scene).rate),
    time:unitName(lesson.scene.period === 'hour' ? 'h' : 'min'), period:minutesPerPeriod(lesson.scene.period), minute:unitName('min')}
}
const measured = (value: Rational, unit: string) => format(value) + ' ' + unit
const equation = (a: Rational, op: string, b: Rational, result: Rational, unit: string) =>
  format(a) + ' ' + op + ' ' + (b.cmp(0) < 0 ? '(' + format(b) + ')' : format(b)) + ' = ' + measured(result,unit)

function duration(minutes: Rational, units: Units) {
  const inPeriod = minutes.div(units.period)
  return measured(minutes,units.minute) + (units.period === 1 ? '' : ' = ' + measured(inPeriod,units.time))
}

function travel(rate: Rational, minutes: Rational, units: Units) {
  return equation(rate.abs(), '×', minutes.div(units.period), rate.abs().mul(minutes).div(units.period), units.length)
}

function span(from: Rational, to: Rational, label: string) {
  return {from:from.toString(), to:to.toString(), label}
}

function pathLabel(actor: Actor, length: string) {
  return tr('{{0}} · путь {{1}}', '{{0}} travelled {{1}}', actor.name, length)
}

function gapLabel(minutes: Rational, length: string, pursuit: boolean) {
  if (!minutes.cmp(0)) return pursuit
    ? tr('Начальный отрыв — {{0}}', 'Initial lead · {{0}}', length)
    : tr('На старте между ними {{0}}', 'At the start, {{0}} apart', length)
  return pursuit
    ? tr('Через {{0}} мин отрыв — {{1}}', 'Lead at {{0}} min · {{1}}', format(minutes), length)
    : tr('Через {{0}} мин между ними {{1}}', 'At {{0}} min, {{1}} apart', format(minutes), length)
}

function sameDirection(from: ProofRow, to: ProofRow | undefined) {
  if (!to) return false
  const first = q(to.values[0]).cmp(from.values[0])
  return first !== 0 && q(to.values[1]).cmp(from.values[1]) === first
}

function panelAt(title: string, minutes: string): SchemePanel {
  return {title, moment:{minutes,caption:tr('Начало этапа','Stage start')}, marks:[], arrows:[], spans:[]}
}

function arrow(panel: SchemePanel, actor: Actor, from: Rational, to: Rational, label: string) {
  panel.arrows.push({actorId:actor.id, from:from.toString(), to:to.toString(), label:actor.name + ' · ' + label})
}

function addMark(panel: SchemePanel, at: Rational, label: string) {
  const existing = panel.marks.find(mark => mark.at === at.toString())
  if (!existing) panel.marks.push({at:at.toString(),label})
  else if (existing.label !== label) existing.label += ' · ' + label
}

function namedMeeting(panel: SchemePanel, at: Rational) {
  if (!panel.marks.some(mark => mark.at === at.toString())) addMark(panel,at,tr('Встреча','Meeting'))
}

function sameSpan(a: Rational, b: Rational, x: Rational, y: Rational) {
  return (!a.cmp(x) && !b.cmp(y)) || (!a.cmp(y) && !b.cmp(x))
}

function bankSpeed(name: string, own: Rational, current: Rational, units: Units) {
  if (!own.cmp(0) || !current.cmp(0)) return
  const [large,small] = [own.abs(),current.abs()].sort((a,b) => b.cmp(a))
  return tr('{{0}}: скорость относительно берега {{1}}.', '{{0}}: speed relative to the shore is {{1}}.',
    name,equation(large,own.cmp(0)===current.cmp(0)?'+':'−',small,own.add(current).abs(),units.rate))
}

function landingMarks(panel: SchemePanel, lesson: Lesson) {
  const stated = (value: Scalar): boolean => typeof value === 'string' || ('param' in value
    ? lesson.parameters.some(p=>p.id===value.param && p.given) : stated(value.left) && stated(value.right))
  const read = reader(project(lesson))
  const coordinates = new Set(panel.arrows.flatMap(arrow => [arrow.from,arrow.to]))
  for (const mark of lesson.scene.landmarks) {
    if (!stated(mark.at)) continue
    const value = read(mark.at,lesson.scene.unit)
    if (!value.terms.size && coordinates.has(value.constant.toString())) addMark(panel,value.constant,mark.label)
  }
}

function speedLabel(rate: Rational, units: Units) {
  return rate.cmp(0) === 0 ? tr('стоит', 'stationary') : measured(rate.abs(),units.rate)
}

function phaseTitle(start: Rational, end: Rational) {
  return tr('От {{0}} до {{1}} мин', 'From {{0}} to {{1}} min', format(start), format(end))
}

function calculationForClosing(rates: Rational[], units: Units) {
  const speed = rates[0].sub(rates[1]).abs()
  if (rates.some(rate => rate.cmp(0) === 0)) return measured(speed,units.rate)
  const magnitudes = rates.map(rate => rate.abs()).sort((a,b) => b.cmp(a))
  return equation(magnitudes[0], rates[0].cmp(0) === rates[1].cmp(0) ? '−' : '+', magnitudes[1], speed, units.rate)
}

/** Anchor every segment to the row that begins it. Never count an intermediate
 * crossing as a simple first meeting or draw an arbitrary co-moving origin. */
function meetingPanels(lesson: Lesson, result: Solution, evidence: Meeting, actors: Actor[], proof?: Premises): RouteScheme | undefined {
  const units = schemeUnits(lesson)
  if (evidence.kind === 'encounterParameter' && evidence.reading.kind === 'slope') return inverseSpeed(lesson,result,evidence,actors,units)
  const rows = evidence.rows
  const end = rows.at(-1)!
  if (rows.length < 2 || rows.length > 5 || end.values[0] !== end.values[1] || rows.some(r => r.reason === 'meeting')) return
  const panels: SchemePanel[] = [], steps: Step[] = []
  for (let index=1; index<rows.length; index++) {
    const a = rows[index-1], b = rows[index]
    const from = a.values.map(q), to = b.values.map(q)
    const start = q(a.minutes), stop = q(b.minutes), elapsed = stop.sub(start)
    if (elapsed.cmp(0) <= 0) return
    const rates = from.map((p,i) => to[i].sub(p).mul(units.period).div(elapsed))
    const gap = from[1].sub(from[0]), next = to[1].sub(to[0])
    const final = index === rows.length-1
    if (gap.cmp(0)*next.cmp(0)<0 || (final && gap.cmp(0) === 0)) return
    if (rates.every(rate => rate.cmp(0) === 0) && !final) continue
    const title = final ? tr('От {{0}} мин до встречи', 'From {{0}} min until the meeting',format(start)) : phaseTitle(start,stop)
    const panel = panelAt(title,a.minutes)
    actors.forEach((actor,i) => arrow(panel,actor,from[i],to[i],speedLabel(rates[i],units)))
    landingMarks(panel,lesson)
    if (gap.cmp(0)) panel.spans.push(span(from[0],from[1],gapLabel(start,measured(gap.abs(),units.length),sameDirection(a,b))))
    if (final) {
      namedMeeting(panel,to[0])
      const asksPosition = evidence.kind === 'catch' || (evidence.kind === 'encounterParameter' && evidence.reading.kind === 'position')
      if (asksPosition) {
        addMark(panel,to[0],'x = ?')
        const originIndex = rows[0].values.findIndex(value => q(value).cmp(0) === 0)
        if (evidence.kind === 'encounterParameter' && originIndex >= 0 && to[0].cmp(0) > 0)
          panel.spans.push(span(q(0),to[0],tr('От старта до встречи · ? {{0}}', 'Start to meeting · ? {{0}}',units.length)))
      }
      const asksTime = evidence.kind === 'meeting' || (evidence.kind === 'catch' && !evidence.answerQuantity)
      if (asksTime) panel.title += tr(' · от начала ? мин',' · ? min from the start')
      if (evidence.kind === 'encounterParameter' && evidence.reading.kind === 'interval')
        panel.title += tr(' · от старта в {{0}} мин — ? мин',' · ? min after the departure at {{0}} min',format(q(evidence.reading.fromMinutes)))
      const water = evidence.kind === 'encounterParameter' ? undefined : evidence.series
      const bank = water?.flatMap(series => {
        if (!series.water) return []
        const own = q(series.water.stillRate), current = q(series.water.current)
        const shore = bankSpeed(series.name, own, current, units)
        return shore ? [shore] : []
      }) ?? []
      const closing = rates[0].sub(rates[1]).abs()
      if (!closing.cmp(0) || gap.abs().div(closing).mul(units.period).cmp(elapsed)) return
      steps.push({title:tr('Скорость сближения', 'Closing speed'),body:[...bank,calculationForClosing(rates,units)+'.'].join(' '),moment:panel.moment})
      const wait = divisionText(gap.abs(),closing) + ' = ' + measured(elapsed.div(units.period),units.time)
        + (units.period === 1 ? '' : ' = ' + measured(elapsed,units.minute))
      const anchor = evidence.kind === 'encounterParameter' && evidence.reading.kind === 'interval' ? q(evidence.reading.fromMinutes) : q(0)
      const total = stop.sub(anchor)
      const sum = start.cmp(anchor) === 0 ? '' : ' ' + equation(start.sub(anchor),'+',elapsed,total,units.minute)+'.'
      steps.push({title:tr('Время до встречи', 'Time to the meeting'),body:wait+'.'+sum,
        moment:{minutes:stop.toString(),caption:tr('Встреча','Meeting')}})
      if (asksPosition) {
        const i = rates[0].cmp(0) === 0 ? 1 : 0
        const delta = to[i].sub(from[i])
        steps.push({title:tr('Место встречи','Meeting position'),body:actors[i].name+' · '+travel(rates[i],elapsed,units)+'. '
          + equation(from[i],delta.cmp(0) < 0 ? '−' : '+',delta.abs(),to[i],units.length)+'.'})
      }
    } else {
      const parts: string[] = []
      // A landmark-triggered departure determines the duration of a head start.
      const event = proof && actorEvent(proof,actors,stop)
      if (event?.reason) parts.push(event.reason.body)
      parts.push(duration(elapsed,units)+'.')
      const paths = rates.map(rate => rate.abs().mul(elapsed).div(units.period))
      rates.forEach((rate,i) => {
        if (!rate.cmp(0)) return
        parts.push(actors[i].name+' · '+travel(rate,elapsed,units)+'.')
        if (!sameSpan(from[i],to[i],from[0],from[1]) && !sameSpan(from[i],to[i],to[0],to[1])) panel.spans.push(span(from[i],to[i],pathLabel(actors[i],measured(paths[i],units.length))))
      })
      const change = next.abs().sub(gap.abs())
      const gapCalc = gap.cmp(0) === 0 ? measured(next.abs(),units.length)
        : equation(gap.abs(),change.cmp(0)<0 ? '−' : '+',change.abs(),next.abs(),units.length)
      if (paths.every(path => path.cmp(0) !== 0)) {
        const [large,small] = [...paths].sort((a,b) => b.cmp(a))
        parts.push(tr('Расстояние изменилось на {{0}}.', 'The gap changed by {{0}}.',
          equation(large,rates[0].cmp(0)===rates[1].cmp(0)?'−':'+',small,change.abs(),units.length)))
      }
      parts.push(tr('К {{0}} мин между участниками {{1}}.', 'At {{0}} min the gap is {{1}}.', format(stop),gapCalc))
      if (next.cmp(0) && next.abs().cmp(gap.abs())) panel.spans.push(span(to[0],to[1],gapLabel(stop,measured(next.abs(),units.length),sameDirection(b,rows[index+1]))))
      steps.push({title,body:parts.join(' '),moment:{minutes:b.minutes,caption:title}})
    }
    panels.push(panel)
  }
  return {kind:'meeting',title:tr('Движение до встречи','Journey to the meeting'),question:generateStatementQuestion(lesson),panels,steps,answer:result.answer}
}

/** A whole-route length and one participant's travel establish the other's
 * travel. Common-origin pursuit is the equal-distance case. */
function statedTravel(actor: Actor, lesson: Lesson, time: Rational, path: Rational) {
  let rate: Scalar = actor.stages[0].rate
  if (typeof rate === 'object' && 'op' in rate && rate.op === 'sub' && rate.left === '0') rate = rate.right
  if (typeof rate !== 'object' || !('op' in rate) || rate.op !== 'div') return false
  const {left,right} = rate
  if (typeof left !== 'object' || !('param' in left) || typeof right !== 'object' || !('param' in right)) return false
  const length = lesson.parameters.find(p=>p.id===left.param), duration = lesson.parameters.find(p=>p.id===right.param)
  if (!length?.given || !duration?.given || !unitConversion(length.unit,lesson.scene.unit) || !unitConversion(duration.unit,'min')) return false
  const read = reader(project(lesson))
  const numerator = read(left,lesson.scene.unit), denominator = read(right,'min')
  return !numerator.terms.size && !denominator.terms.size && !numerator.constant.abs().cmp(path) && !denominator.constant.cmp(time)
}

function inverseSpeed(lesson: Lesson, result: Solution, evidence: EncounterParameterEvidence, actors: Actor[], units: Units): RouteScheme | undefined {
  const index = evidence.reading.seriesIndex, other = 1-index
  const end = q(evidence.reading.toMinutes)
  const from = evidence.series.map(s => q(s.initial))
  const to = q(evidence.rows.at(-1)!.values[index])
  const speed = evidence.series.map(s => q(s.perMinute).mul(units.period).abs())
  const times = evidence.series.map(s => end.sub(s.startMinutes))
  const paths = from.map(p => to.sub(p).abs())
  const gap = from[0].sub(from[1]).abs()
  if (times.some(t => t.cmp(0) <= 0)) return
  const givenPath = statedTravel(actors[other],lesson,times[other],paths[other])
  const title = tr('Путь каждого до встречи', 'Each journey to the meeting')
  const departure = evidence.series.map(s=>q(s.startMinutes)).sort((a,b)=>a.cmp(b))[0]
  const panel = panelAt(title,departure.toString())
  for (const i of [0,1]) {
    const label = i === index ? 'v = ?' : givenPath ? measured(paths[other],units.length) : speedLabel(speed[i],units)
    arrow(panel,actors[i],from[i],to,tr('{{0}} · старт в {{1}} мин','{{0}} · start at {{1}} min',label,format(q(evidence.series[i].startMinutes))))
  }
  landingMarks(panel,lesson)
  namedMeeting(panel,to)
  if (gap.cmp(0)) {
    panel.spans.push(span(from[0],from[1],gapLabel(departure,measured(gap,units.length),false)))
    if (paths[other].cmp(0)) panel.spans.push(span(from[other],to,pathLabel(actors[other],measured(paths[other],units.length))))
  }
  if (paths[index].cmp(0)) panel.spans.push(span(from[index],to,pathLabel(actors[index],'? '+units.length)))
  const steps: Step[] = []
  const unitsFor = (i: number) => duration(times[i],units)
  const startKnown = q(evidence.series[other].startMinutes), startAsked = q(evidence.series[index].startMinutes)
  if (startKnown.cmp(startAsked)) {
    const earlier = startKnown.cmp(startAsked)<0 ? other : index, later = 1-earlier
    steps.push({title:tr('Сравниваем время в пути','Compare the travel times'),body:tr('{{0}} отправляется на {{1}} мин раньше. Время в пути: {{0}} — {{2}}, {{3}} — {{4}}.',
      '{{0}} leaves {{1}} min earlier. {{0}} travels for {{2}} and {{3}} for {{4}}.',
      actors[earlier].name,format(startKnown.sub(startAsked).abs()),unitsFor(earlier),actors[later].name,unitsFor(later))})
  }
  if (!givenPath) steps.push({title:tr('Путь по известной скорости', 'Distance from the given speed'),
    body:actors[other].name+' · '+unitsFor(other)+'. '+travel(speed[other],times[other],units)+'.'})
  let construction: string
  if (!gap.cmp(0)) construction = tr('Участники начали в одной точке и встретились в одной точке. Каждый прошёл {{0}}.', 'Both participants travelled from the same start to the same meeting point. Each covered {{0}}.',measured(paths[other],units.length))
  else if (!gap.sub(paths[other]).cmp(paths[index])) construction = equation(gap,'−',paths[other],paths[index],units.length)+'.'
  else if (!paths[other].sub(gap).cmp(paths[index])) construction = equation(paths[other],'−',gap,paths[index],units.length)+'.'
  else if (!gap.add(paths[other]).cmp(paths[index])) construction = equation(gap,'+',paths[other],paths[index],units.length)+'.'
  else return
  steps.push({title:actors[index].name+' · '+tr('путь до встречи','distance to the meeting'),body:construction})
  steps.push({title:tr('Искомая скорость','Requested speed'),body:(givenPath ? unitsFor(index)+'. ' : '')+divisionText(paths[index],times[index].div(units.period))+' = '+measured(speed[index],units.rate)+'.',
    moment:{minutes:end.toString(),caption:tr('Встреча','Meeting')}})
  return {kind:'meeting',title,question:generateStatementQuestion(lesson),panels:[panel],steps,answer:result.answer}
}

function actorEvent(proof: Premises, actors: Actor[], time: Rational) {
  for (const actor of actors) {
    for (const stage of actor.stages) {
      const event = proof.starts.get(stage.id)
      if (event?.reason && event.time.cmp(time) === 0) return event
    }
  }
}

function singleRoute(lesson: Lesson, result: Solution, evidence: RouteEvidence, actor: Actor, proof: Premises): RouteScheme | undefined {
  const question = lesson.question
  if (question.kind !== 'distance' && question.kind !== 'position') return
  const units = schemeUnits(lesson)
  const end = reader(project(lesson))(question.minutes,'min').exact()
  if (end.cmp(0)<=0) return
  const coords = evidence.quantity === 'position' ? evidence : positionFigure(proof,actor.id,end,units.length,[],lesson.scene)
  if (!coords || coords.rows.length < 2 || coords.rows.length > 5) return
  const panels: SchemePanel[] = [], steps: Step[] = []
  const paths: Rational[] = []
  let last = q(coords.rows[0].value)
  for (let i=1; i<coords.rows.length; i++) {
    const a = coords.rows[i-1], b = coords.rows[i]
    const from=q(a.value), to=q(b.value), start=q(a.minutes), stop=q(b.minutes)
    const minutes=stop.sub(start), change=to.sub(from), rate=change.mul(units.period).div(minutes)
    const final = i===coords.rows.length-1
    const title = phaseTitle(start,stop)
    const panel = panelAt(title,a.minutes)
    arrow(panel,actor,from,to,speedLabel(rate,units))
    landingMarks(panel,lesson)
    if (i === 1) addMark(panel,from,tr('Старт · {{0}}','Start · {{0}}',measured(from,units.length)))
    if (final && question.kind === 'position') addMark(panel,to,'x = ?')
    if (rate.cmp(0)) panel.spans.push(span(from,to,pathLabel(actor,question.kind === 'distance' && coords.rows.length===2 ? '? '+units.length : measured(change.abs(),units.length))))
    const done = {minutes:b.minutes,caption:title}
    const event = actorEvent(proof,[actor],stop)
    const calculation = rate.cmp(0) ? travel(rate,minutes,units)+'.' : tr('Остановка. Пройденный путь за это время равен нулю.', 'During this stop no distance is travelled.')
    const active = proof.intervals.find(v => v.start.cmp(start)<=0 && (!v.end || v.end.cmp(start)>0))?.actors.get(actor.id)
    const through = active?.throughWater
    const shore = through && !through.terms.size ? bankSpeed(actor.name,through.constant,rate.sub(through.constant),units) : undefined
    const parts = [shore,event?.reason?.body,duration(minutes,units)+'.',calculation]
    if (question.kind === 'position' && rate.cmp(0)) parts.push(equation(from,change.cmp(0)<0?'−':'+',change.abs(),to,units.length)+'.')
    steps.push({title,body:parts.filter(Boolean).join(' '),moment:done})
    panels.push(panel)
    paths.push(change.abs())
    last=to
  }
  const sum = paths.reduce((total,leg) => total.add(leg),q(0))
  if (!sum.cmp(0)) return
  if (question.kind === 'distance' && paths.length > 1) steps.push({title:tr('Весь пройденный путь','Total distance travelled'),
    body:paths.map(format).join(' + ')+' = '+measured(sum,units.length)+'.'})
  if (result.status!=='solved' || q(result.answerKey).cmp(question.kind==='distance'?sum:last)) return
  return {kind:'route',title:tr('Участки маршрута','Legs of the route'),question:generateStatementQuestion(lesson),panels,steps,answer:result.answer}
}

/** A spatial construction is supplied only for an exact proof of the asked
 * quantity. Inverse encounters have a separate certificate built from the
 * original givens; an illustrative or fitted trajectory cannot qualify. */
export function routeScheme(lesson: Lesson, solution: Solution): RouteScheme | undefined {
  if (solution.status !== 'solved' || !isLinearRoute(lesson.scene.environment) || lesson.scene.repeatRoute) return
  const evidence = solution.evidence
  if (!evidence) return
  const actors = lesson.scene.actors
  const qn = lesson.question
  if (evidence.kind === 'encounterParameter') {
    if (qn.kind !== 'parameter') return
    const ordered = evidence.series.map(series => actors.find(a => a.id===series.actorId))
    if (!ordered[0] || !ordered[1] || ordered.some(a=>a?.length !== undefined)) return
    const scheme = meetingPanels(lesson,solution,evidence,[ordered[0],ordered[1]])
    const target = lesson.parameters.find(p => p.id === qn.paramId)
    const rawUnit = evidence.reading.kind === 'interval' ? 'min' : evidence.reading.kind === 'slope' ? sceneUnits(lesson.scene).rate : lesson.scene.unit
    const factor = target && unitConversion(rawUnit,target.unit)
    if (scheme && factor && factor.cmp(1)) {
      const value = q(solution.answerKey).div(factor)
      scheme.steps.push({title:tr('Ответ в заданных единицах','Answer in the requested units'),body:measured(value,unitName(rawUnit))+' = '+solution.answer+'.'})
    }
    return scheme
  }
  if (lesson.parameters.some(p=>!p.given) || actors.some(a=>a.stages.some(s=>s.graph))) return
  if (evidence.kind === 'meeting' || evidence.kind === 'catch') {
    if (qn.kind !== 'catch' && qn.kind !== 'firstCoincidence') return
    if (evidence.kind==='meeting' && evidence.ordinal!==1) return
    const pair = [qn.firstId,qn.secondId].map(id=>actors.find(a=>a.id===id))
    if (!pair[0] || !pair[1] || pair.some(a=>a?.length!==undefined)) return
    return meetingPanels(lesson,solution,evidence,[pair[0],pair[1]],premises(project(lesson)))
  }
  if (evidence.kind==='route' && (qn.kind==='position' || qn.kind==='distance')) {
    const actor = actors.find(a=>a.id===qn.actorId)
    if (actor && actor.length===undefined) return singleRoute(lesson,solution,evidence,actor,premises(project(lesson)))
  }
}
