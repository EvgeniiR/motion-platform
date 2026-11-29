import { actorProseName } from '../content/actorProseName'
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

function journey(actor: Actor, rate: Rational, minutes: Rational, units: Units) {
  return tr('{{0}} проходит {{1}}.', '{{0}} covers {{1}}.',
    actorProseName(actor,'start'), travel(rate,minutes,units))
}

function changeOfDirection(actor: Actor, before: number, after: number, earlier?: number) {
  const name = actorProseName(actor,'start')
  if (before * after < 0) return tr('{{0}} разворачивается.', '{{0}} turns back.',name)
  if (before && !after) return tr('{{0}} останавливается.', '{{0}} stops.',name)
  if (!before && after) return earlier && earlier * after < 0
    ? tr('{{0}} отправляется в обратный путь.', '{{0}} sets off on the return journey.',name)
    : tr('{{0}} начинает движение.', '{{0}} sets off.',name)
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
  panel.arrows.push({actorId:actor.id, from:from.toString(), to:to.toString(), label:label ? actor.name + ' · ' + label : actor.name})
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

function riverSpeed(own: Rational, current: Rational, units: Units) {
  if (!current.cmp(0)) return
  const shore = own.add(current)
  if (!own.cmp(0)) return tr('по течению · {{0}}', 'with the current · {{0}}', measured(current.abs(), units.rate))
  const [large,small] = [own.abs(),current.abs()].sort((a,b) => b.cmp(a))
  const speed = equation(large,own.cmp(0) === current.cmp(0) ? '+' : '−',small,shore.abs(),units.rate)
  if (!shore.cmp(0)) return tr('стоит относительно берега · {{0}}', 'stationary relative to the bank · {{0}}', speed)
  return shore.cmp(0) === current.cmp(0)
    ? tr('вниз по реке · {{0}}', 'downstream · {{0}}', speed)
    : tr('вверх по реке · {{0}}', 'upstream · {{0}}', speed)
}

function stageSpeed(proof: Premises | undefined, actor: Actor, start: Rational, rate: Rational, units: Units) {
  const active = proof?.intervals.find(interval => interval.start.cmp(start) <= 0 && (!interval.end || interval.end.cmp(start) > 0))
  const own = active?.actors.get(actor.id)?.throughWater
  if (own && !own.terms.size) {
    const speed = riverSpeed(own.constant,rate.sub(own.constant),units)
    if (speed) return speed
  }
  return speedLabel(rate,units)
}

function landingMarks(panel: SchemePanel, lesson: Lesson) {
  const stated = (value: Scalar): boolean => typeof value === 'string' || ('param' in value
    ? lesson.parameters.some(p=>p.id===value.param && p.given) : stated(value.left) && stated(value.right))
  const read = reader(project(lesson))
  const coordinates = new Set([...panel.arrows,...panel.spans].flatMap(segment => [segment.from,segment.to]))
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
    const asksPosition = evidence.kind === 'catch' || (evidence.kind === 'encounterParameter' && evidence.reading.kind === 'position')
    const asksTime = evidence.kind === 'meeting' || (evidence.kind === 'catch' && !evidence.answerQuantity)
    const anchor = evidence.kind === 'encounterParameter' && evidence.reading.kind === 'interval' ? q(evidence.reading.fromMinutes) : q(0)
    let title = phaseTitle(start,stop)
    if (final) {
      if (asksTime && !start.cmp(0)) title = tr('От старта до встречи — ? мин', 'From departure to the meeting · ? min')
      else if (asksTime) title = tr('С {{0}} мин до встречи. Всего от начала движения — ? мин', 'From {{0}} min until the meeting. Total time from departure · ? min',format(start))
      else if (evidence.kind === 'encounterParameter' && evidence.reading.kind === 'interval') {
        title = tr('От старта в {{0}} мин до встречи — ? мин','From the departure at {{0}} min to the meeting · ? min',format(anchor))
      } else title = tr('С {{0}} мин до встречи','From {{0}} min until the meeting',format(start))
    }
    const panel = panelAt(title,a.minutes)
    actors.forEach((actor,i) => arrow(panel,actor,from[i],to[i],stageSpeed(proof,actor,start,rates[i],units)))
    if (gap.cmp(0)) panel.spans.push(span(from[0],from[1],gapLabel(start,measured(gap.abs(),units.length),sameDirection(a,b))))
    if (final) {
      const moving = rates[0].cmp(0) === 0 ? 1 : 0
      if (asksPosition) {
        const originIndex = rows[0].values.findIndex(value => q(value).cmp(0) === 0)
        if (originIndex >= 0 && to[0].cmp(0) > 0 && (evidence.kind === 'encounterParameter' || evidence.kind === 'catch' && evidence.answerQuantity === 'position')) {
          // The last addition uses the position at the beginning of this leg.
          // Recover it from earlier rows, before either participant reaches the meeting.
          if (index > 1 && !q(rows[0].values[moving]).cmp(0) && from[moving].cmp(0) > 0 &&
              !sameSpan(q(0),from[moving],from[0],from[1])) {
            const previous = q(rows[index-2].values[moving])
            const advance = from[moving].sub(previous)
            const position = previous.cmp(0) && advance.cmp(0)
              ? equation(previous,advance.cmp(0) < 0 ? '−' : '+',advance.abs(),from[moving],units.length)
              : measured(from[moving],units.length)
            panel.spans.push(span(q(0),from[moving],tr('{{0}} к {{1}} мин · {{2}} от старта',
              '{{0}} at {{1}} min · {{2}} from the start',actors[moving].name,format(start),position)))
          }
          panel.spans.push(span(q(0),to[0],tr('От старта до встречи · ? {{0}}', 'Start to meeting · ? {{0}}',units.length)))
        }
      }
      landingMarks(panel,lesson)
      namedMeeting(panel,to[0])
      if (asksPosition) addMark(panel,to[0],'x = ?')
      const closing = rates[0].sub(rates[1]).abs()
      if (!closing.cmp(0) || gap.abs().div(closing).mul(units.period).cmp(elapsed)) return
      const calculation = calculationForClosing(rates,units)
      const relation = rates.some(rate => !rate.cmp(0))
        ? tr('Один участник стоит. Расстояние сокращается со скоростью другого — {{0}}.', 'One participant is stationary. The other closes the gap at {{0}}.',calculation)
        : rates[0].cmp(0) === rates[1].cmp(0)
          ? tr('Стрелки направлены в одну сторону. Отрыв сокращается со скоростью {{0}}.', 'The arrows point the same way. The lead shrinks at {{0}}.',calculation)
          : tr('Участники движутся навстречу. Расстояние сокращается со скоростью {{0}}.', 'The participants move towards each other. The gap closes at {{0}}.',calculation)
      steps.push({title:tr('Скорость сближения', 'Closing speed'),body:relation,moment:panel.moment})
      const needsMinutes = asksTime || evidence.kind === 'encounterParameter' && evidence.reading.kind === 'interval'
      const wait = divisionText(gap.abs(),closing) + ' = ' + measured(elapsed.div(units.period),units.time)
        + (units.period === 1 || !needsMinutes ? '' : ' = ' + measured(elapsed,units.minute))
      const elapsedFromDeparture = equation(start.sub(anchor),'+',elapsed,stop.sub(anchor),units.minute)
      const sum = !needsMinutes || !start.cmp(anchor) ? '' : !anchor.cmp(0)
        ? tr(' От начала движения прошло {{0}}.', ' The total time from the start is {{0}}.',elapsedFromDeparture)
        : tr(' От старта в {{0}} мин прошло {{1}}.', ' The elapsed time from the departure at {{0}} min is {{1}}.',format(anchor),elapsedFromDeparture)
      steps.push({title:start.cmp(0) ? tr('Сколько времени осталось до встречи', 'Time still needed to meet') : tr('Время до встречи', 'Time to the meeting'),
        body:wait+'.'+sum,moment:{minutes:stop.toString(),caption:tr('Встреча','Meeting')}})
      if (asksPosition) {
        const delta = to[moving].sub(from[moving])
        steps.push({title:tr('Место встречи','Meeting position'),body:journey(actors[moving],rates[moving],elapsed,units)+' '
          + tr('Место встречи находится на отметке {{0}}.', 'The meeting point is at {{0}}.',
            equation(from[moving],delta.cmp(0) < 0 ? '−' : '+',delta.abs(),to[moving],units.length))})
      }
    } else {
      landingMarks(panel,lesson)
      const parts: string[] = []
      // A landmark-triggered departure determines the duration of a head start.
      const event = proof && actorEvent(proof,actors,stop)
      const trigger = event?.stage.start
      const watched = trigger?.kind === 'reaches' ? actors.findIndex(actor => actor.id === trigger.actorId) : -1
      const paths = rates.map(rate => rate.abs().mul(elapsed).div(units.period))
      if (watched >= 0 && trigger?.kind === 'reaches') {
        const mark = lesson.scene.landmarks.find(mark => mark.id === trigger.markId)!
        parts.push(timeToMark(mark.label,paths[watched],rates[watched],elapsed,units))
      } else if (event?.reason && trigger?.kind === 'afterPrevious' && proof) {
        const delay = reader(project(lesson))(trigger.minutes,'min').exact()
        const begins = stop.sub(delay)
        const clock = equation(begins,'+',delay,stop,units.minute)
        parts.push(tr('К началу следующего этапа от старта проходит {{0}}.',
          'The next stage starts {{0}} after departure.',clock))
      } else if (event?.reason) parts.push(event.reason.body)
      if (watched < 0) parts.push(duration(elapsed,units)+'.')
      rates.forEach((rate,i) => {
        if (!rate.cmp(0)) return
        if (watched !== i) parts.push(journey(actors[i],rate,elapsed,units))
        if (!sameSpan(from[i],to[i],from[0],from[1]) && !sameSpan(from[i],to[i],to[0],to[1])) panel.spans.push(span(from[i],to[i],pathLabel(actors[i],measured(paths[i],units.length))))
      })
      const change = next.abs().sub(gap.abs())
      const gapCalc = gap.cmp(0) === 0 ? measured(next.abs(),units.length)
        : equation(gap.abs(),change.cmp(0)<0 ? '−' : '+',change.abs(),next.abs(),units.length)
      if (change.cmp(0) && paths.every(path => path.cmp(0) !== 0)) {
        const [large,small] = [...paths].sort((a,b) => b.cmp(a))
        parts.push(tr('За это время расстояние между участниками {{0}} на {{1}}.', 'The gap {{0}} by {{1}} over this stage.',
          change.cmp(0) < 0 ? tr('уменьшилось','shrinks') : tr('увеличилось','grows'), equation(large,rates[0].cmp(0)===rates[1].cmp(0)?'−':'+',small,change.abs(),units.length)))
      }
      if (gap.cmp(0)) parts.push(tr('К {{0}} мин между участниками остаётся {{1}}.', 'At {{0}} min the gap is {{1}}.', format(stop),gapCalc))
      else if (paths.some(path => !path.cmp(0))) parts.push(tr('Этот отрезок и есть начальный отрыв.', 'This distance is the head start.'))
      if (next.cmp(0) && next.abs().cmp(gap.abs())) panel.spans.push(span(to[0],to[1],gapLabel(stop,measured(next.abs(),units.length),sameDirection(b,rows[index+1]))))
      const after = rows[index+1]
      actors.forEach((actor,i) => {
        const earlier = index > 1 ? from[i].cmp(rows[index-2].values[i]) : undefined
        const action = changeOfDirection(actor,rates[i].cmp(0),q(after.values[i]).cmp(to[i]),earlier)
        if (action) parts.push(action)
      })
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
  const timed = evidence.timedDeparture
  if (timed === undefined) return
  const starts = evidence.series.map(series => q(series.startMinutes))
  const otherClock = 1-timed
  const difference = starts[timed].sub(starts[otherClock])
  const commonTime = difference.cmp(0) === 0
  const departure = starts[0].cmp(starts[1]) < 0 ? starts[0] : starts[1]
  const title = commonTime ? tr('До встречи оба в пути {{0}}','Both travel for {{0}} before meeting',measured(times[timed].div(units.period),units.time))
    : tr('Путь каждого до встречи', 'Each journey to the meeting')
  const panel = panelAt(title,departure.toString())
  const timeCalculation = format(times[timed]) + (difference.cmp(0) < 0 ? ' − ' : ' + ') + format(difference.abs())
    + ' = ' + measured(times[otherClock],units.minute)
  for (const i of [0,1]) {
    const rate = i === index ? 'v = ? '+units.rate : givenPath ? '' : speedLabel(speed[i],units)
    const time = commonTime ? '' : tr('в пути {{0}}','travel time {{0}}',i === timed ? measured(times[i],units.minute) : timeCalculation)
    arrow(panel,actors[i],from[i],to,[rate,time].filter(Boolean).join(' · '))
  }
  landingMarks(panel,lesson)
  namedMeeting(panel,to)
  if (gap.cmp(0)) {
    panel.spans.push(span(from[0],from[1],gapLabel(departure,measured(gap,units.length),false)))
    if (paths[other].cmp(0)) panel.spans.push(span(from[other],to,pathLabel(actors[other],
      givenPath ? measured(paths[other],units.length) : travel(speed[other],times[other],units))))
    if (paths[index].cmp(0)) panel.spans.push(span(from[index],to,pathLabel(actors[index],'? '+units.length)))
  } else panel.spans.push(span(from[index],to,tr('Одинаковый путь до встречи — ? {{0}}','Same distance to the meeting · ? {{0}}',units.length)))
  const steps: Step[] = []
  if (!commonTime) {
    const earlier = difference.cmp(0) > 0
    steps.push({title:tr('Время в пути до встречи','Travel times to the meeting'),body:
      tr('{{0}} отправляется на {{1}} мин {{2}}, поэтому находится в пути {{3}}.',
        '{{0}} sets off {{1}} min {{2}} and therefore travels for {{3}}.',
        actorProseName(actors[otherClock],'start'),format(difference.abs()),earlier ? tr('раньше','earlier') : tr('позже','later'),timeCalculation)})
  }
  if (!givenPath) {
    const conversion = units.period === 1 ? '' : duration(times[other],units)+'. '
    steps.push({title:tr('Путь по известной скорости', 'Distance from the given speed'),
      body:conversion+journey(actors[other],speed[other],times[other],units)})
  }
  let construction: string
  if (!gap.cmp(0)) construction = tr('Участники начали в одной точке и встретились в одной точке. Каждый прошёл {{0}}.', 'Both participants travelled from the same start to the same meeting point. Each covered {{0}}.',measured(paths[other],units.length))
  else if (!gap.sub(paths[other]).cmp(paths[index])) construction = tr('Место встречи делит весь маршрут на два отрезка. Вычитаем известную длину и получаем {{0}}.',
    'The meeting point splits the full route in two. Subtract the known part to get {{0}}.',equation(gap,'−',paths[other],paths[index],units.length))
  else if (!paths[other].sub(gap).cmp(paths[index])) construction = equation(paths[other],'−',gap,paths[index],units.length)+'.'
  else if (!gap.add(paths[other]).cmp(paths[index])) construction = equation(gap,'+',paths[other],paths[index],units.length)+'.'
  else return
  steps.push({title:actors[index].name+' · '+tr('путь до встречи','distance to the meeting'),body:construction})
  steps.push({title:tr('Искомая скорость','Requested speed'),body:(!commonTime && units.period !== 1 ? duration(times[index],units)+'. ' : '')+divisionText(paths[index],times[index].div(units.period))+' = '+measured(speed[index],units.rate)+'.',
    moment:{minutes:end.toString(),caption:tr('Встреча','Meeting')}})
  return {kind:'meeting',title:tr('Скорость по пути и времени','Speed from distance and time'),question:generateStatementQuestion(lesson),panels:[panel],steps,answer:result.answer}
}

function actorEvent(proof: Premises, actors: Actor[], time: Rational) {
  for (const actor of actors) {
    for (const stage of actor.stages) {
      const event = proof.starts.get(stage.id)
      if (event?.reason && event.time.cmp(time) === 0) return {...event,stage}
    }
  }
}

function timeToMark(mark: string, length: Rational, speed: Rational, elapsed: Rational, units: Units, difference?: string) {
  const time = divisionText(length,speed.abs()) + ' = ' + measured(elapsed.div(units.period),units.time)
  return tr('До отметки «{{0}}» нужно пройти {{1}}. Это займёт {{2}}.',
    'The distance to “{{0}}” is {{1}}. This takes {{2}}.', mark,difference ?? measured(length,units.length),
    time + (units.period === 1 ? '' : ' = ' + measured(elapsed,units.minute)))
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
    arrow(panel,actor,from,to,stageSpeed(proof,actor,start,rate,units))
    landingMarks(panel,lesson)
    if (i === 1) addMark(panel,from,tr('Старт · {{0}}','Start · {{0}}',measured(from,units.length)))
    if (final && question.kind === 'position') addMark(panel,to,'x = ?')
    if (rate.cmp(0)) panel.spans.push(span(from,to,pathLabel(actor,question.kind === 'distance' && coords.rows.length===2 ? '? '+units.length : measured(change.abs(),units.length))))
    const done = {minutes:b.minutes,caption:title}
    const event = actorEvent(proof,[actor],stop)
    const trigger = event?.stage.start
    const parts: string[] = []
    if (trigger?.kind === 'reaches' && trigger.actorId === actor.id && rate.cmp(0)) {
      const mark = lesson.scene.landmarks.find(mark => mark.id === trigger.markId)!
      const [higher,lower] = [from,to].sort((a,b)=>b.cmp(a))
      const difference = from.cmp(0) && to.cmp(0) ? equation(higher,'−',lower,change.abs(),units.length) : undefined
      parts.push(timeToMark(mark.label,change.abs(),rate,minutes,units,difference))
    } else if (!rate.cmp(0)) {
      parts.push(tr('Стоянка длится {{0}}. За это время пройденный путь не увеличивается.',
        'The stop lasts {{0}}. No distance is travelled during it.',equation(stop,'−',start,minutes,units.minute)))
    } else {
      const interval = (start.cmp(0) ? format(stop)+' − '+format(start)+' = ' : '')+duration(minutes,units)
      parts.push(tr('Время в пути на этом участке равно {{0}}.', 'Time spent on this leg is {{0}}.',interval))
      parts.push(journey(actor,rate,minutes,units))
      if (question.kind === 'position' && from.cmp(0)) {
        parts.push(tr('Конец отрезка находится на отметке {{0}}.', 'The leg ends at {{0}}.',
          equation(from,change.cmp(0)<0?'−':'+',change.abs(),to,units.length)))
      }
    }
    if (!final) {
      const earlier = i > 1 ? from.cmp(coords.rows[i-2].value) : undefined
      const action = changeOfDirection(actor,rate.cmp(0),q(coords.rows[i+1].value).cmp(to),earlier)
      if (action) parts.push(action)
    }
    steps.push({title,body:parts.join(' '),moment:done})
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
