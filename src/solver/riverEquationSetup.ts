import { DomainError } from '../domain/errors'
import { riverCurrent, sameScalar, type Actor, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { differentRouteTrials } from '../domain/routeTrials'
import { normalizeScalar, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { Contradiction, format, reader, type Problem, type Step, unitName, Unproved } from './facts'
import { modelTable } from './modelTable'
import { expressionText, symbolFor } from './notation'
import { riverLegLabel, riverModel } from './riverModel'

type Relation = NonNullable<Problem['relations']>[number]
type Operation = Extract<Scalar, {op: string}>
type RiverSetup = Step & {positiveRates?: Scalar[]}

function operation(term: Scalar, op: Operation['op']) {
  return typeof term === 'object' && 'op' in term && term.op === op ? term : undefined
}

function otherTerm(term: Operation, known: Scalar) {
  if (sameScalar(term.left, known)) return term.right
  if (sameScalar(term.right, known)) return term.left
}

function isOpposite(command: Scalar, speed: Scalar) {
  return sameScalar(command, {op:'sub', left:'0', right:speed})
    || (typeof command === 'string' && typeof speed === 'string' && q(command).add(speed).cmp(0) === 0)
}

/** A timed legacy stage can give its elapsed time directly or as the sum
 * of its previous clock time and the duration being interpreted. */
function startsAfter(stage: Stage, previous: Scalar, duration: Scalar) {
  if (stage.start.kind === 'afterPrevious') return sameScalar(stage.start.minutes, duration)
  if (stage.start.kind !== 'time') return false
  const time = stage.start.minutes
  if (sameScalar(previous, '0') && sameScalar(time, duration)) return true
  const sum = operation(time, 'add')
  const elapsed = sum && otherTerm(sum, previous)
  return elapsed !== undefined && sameScalar(elapsed, duration)
}

function matchLegs(passages: Operation) {
  const first = operation(passages.left, 'div'), second = operation(passages.right, 'div')
  if (!first || !second || !sameScalar(first.left, second.left)) return
  for (const [up,down] of [[first,second],[second,first]]) {
    const upstream = operation(up.right,'sub'), downstream = operation(down.right,'add')
    if (!upstream || !downstream) continue
    const own = otherTerm(downstream, upstream.right)
    if (own !== undefined && sameScalar(own, upstream.left))
      return {up,down,own,current:upstream.right,distance:up.left}
  }
}

type Legs = NonNullable<ReturnType<typeof matchLegs>>

function matchVoyage(actor: Actor, legs: Legs, problem: Problem, wait?: Scalar) {
  const {stages} = actor
  if (actor.glyph !== 'boat' || !sameScalar(riverCurrent(problem.scene, actor), legs.current)
      || stages.length !== (wait === undefined ? 2 : 3) || stages.some(s => s.graph)) return
  const [departure, turn] = stages, back = stages.at(-1)!
  if (departure.start.kind !== 'time' || departure.docked || back.docked) return
  const downstreamFirst = sameScalar(departure.rate, legs.own) && isOpposite(back.rate, legs.own)
  const upstreamFirst = isOpposite(departure.rate, legs.own) && sameScalar(back.rate, legs.own)
  if (!downstreamFirst && !upstreamFirst) return
  const out = downstreamFirst ? legs.down : legs.up
  if (!startsAfter(turn, departure.start.minutes, out)) return
  if (wait !== undefined) {
    const stopped = turn.docked ? sameScalar(turn.rate,'0') : isOpposite(turn.rate,legs.current)
    const arrival = turn.start.kind === 'time' ? turn.start.minutes
      : {op:'add' as const, left:departure.start.minutes, right:out}
    if (!stopped || !startsAfter(back, arrival, wait)) return
  }
  return {departs:departure.start.minutes, downstreamFirst}
}

function timeConversion(problem: Problem, time: Scalar, unit: string) {
  if (typeof time === 'string' || !('param' in time)) return ''
  const p = problem.parameters.find(candidate => candidate.id === time.param)
  const conversion = p && unitConversion(p.unit, unit)
  if (!p?.value || !conversion || conversion.cmp(1) === 0) return ''
  return format(p.value) + ' ' + unitName(p.unit) + ' = ' + format(p.value.mul(conversion)) + ' ' + unitName(unit) + '. '
}

function shoreSpeedSetup(problem: Problem, legs: Legs, speed: string, target: string) {
  const show = (term: Scalar) => expressionText(normalizeScalar(term,problem.parameters,speed),problem,target)
  return tr('По течению к собственной скорости прибавляем скорость течения и получаем {{0}} {{2}}. Против течения вычитаем её и получаем {{1}} {{2}}. ',
    'Add the current speed to the still-water speed downstream to get {{0}} {{2}}. Subtract it upstream to get {{1}} {{2}}. ',
    show(legs.down.right),show(legs.up.right),unitName(speed))
}

function voyageSetup(problem: Problem, relation: Relation, target: string) {
  const {scene} = problem, time = relation.unit, timeUnit = unitName(time)
  if (!unitConversion(time,'min')) return
  const read = reader(problem), speed = scene.unit + '/' + time
  const show = (term: Scalar, unit: string) => expressionText(normalizeScalar(term,problem.parameters,unit),problem,target)
  for (const [side, comparison] of [[relation.left,relation.right],[relation.right,relation.left]]) {
    const passages = operation(side,'add') ?? operation(side,'sub')
    const legs = passages && matchLegs(passages)
    if (!passages || !legs) continue
    const unknown = {param:target}
    const knownSpeed = sameScalar(legs.own,unknown) ? legs.current : sameScalar(legs.current,unknown) ? legs.own : undefined
    if (knownSpeed === undefined || read(knownSpeed,speed).exact().cmp(0) <= 0) continue
    const distance = read(legs.distance,scene.unit).exact()
    if (distance.cmp(0) <= 0) continue
    const positiveRates = [legs.up.right,legs.down.right].map(rate => normalizeScalar(rate,problem.parameters,speed))
    const leg = (downstream: boolean) => {
      const passage = downstream ? legs.down : legs.up
      return {label:riverLegLabel(downstream), values:[show(passage.right,speed),format(distance),show(passage,time)]}
    }
    const framing = shoreSpeedSetup(problem,legs,speed,target) +
      tr('Делим путь {{0}} {{1}} на каждую скорость, чтобы найти время движения на соответствующем участке. ',
        'Dividing {{0}} {{1}} by each speed gives the travel time for that leg. ',format(distance),unitName(scene.unit))
    if (passages.op === 'sub') {
      if (passages.left !== legs.up || !scene.actors.some(a => matchVoyage(a,legs,problem) !== undefined)) continue
      const gap = read(comparison,time).exact()
      if (gap.cmp(0) <= 0) continue
      return {title:tr('Время по течению и против течения','Downstream and upstream travel times'), positiveRates,
        model:riverModel(speed,scene.unit,time,[leg(false),leg(true)],
          tr('По условию путь против течения дольше на {{0}} {{1}}, поэтому вычитаем время по течению из времени против течения.',
            'The upstream trip takes {{0}} {{1}} longer, so subtract the downstream time from the upstream time.',format(gap),timeUnit)),
        body:framing + timeConversion(problem,comparison,time)}
    }
    const available = operation(comparison,'sub')
    if (!available) continue
    const elapsed = read(available.left,time).exact()
    const deduction = read(available.right,time).exact()
    if (deduction.cmp(0) <= 0 || elapsed.cmp(deduction) <= 0) continue
    const stop = scene.actors.map(actor => matchVoyage(actor,legs,problem,available.right)).find(voyage => voyage !== undefined)
    if (stop) {
      const duration = operation(available.left,'sub')
        ? tr('Полное время рейса равно разности между моментами возвращения и выхода, {{0}} = {{1}} {{2}}. ',
          'The full duration is the difference between the return and departure times, {{0}} = {{1}} {{2}}. ',
          show(available.left,time),format(elapsed),timeUnit)
        : tr('Весь рейс длится {{0}} {{1}}. ', 'The whole trip takes {{0}} {{1}}. ',format(elapsed),timeUnit)
      return {title:tr('Время движения без стоянки','Travel time excluding the stop'), positiveRates,
        model:riverModel(speed,scene.unit,time,[
          leg(stop.downstreamFirst),
          {label:tr('Стоянка','Stop'),values:['0','0',format(deduction)]},
          leg(!stop.downstreamFirst),
        ],
          tr('Вычитаем {{0}} {{1}} стоянки. Оставшееся время — сумма длительностей двух переходов.',
            'Subtract the {{0}} {{1}} stop. The remaining time is the sum of the two moving legs.',format(deduction),timeUnit)),
        body:framing + duration + timeConversion(problem,available.right,time)}
    }
    const drift = operation(available.left,'div')
    if (!drift || !sameScalar(drift.right,legs.current) || read(drift.left,scene.unit).exact().cmp(0) <= 0) continue
    const voyage = scene.actors.map(boat => {
      const route = matchVoyage(boat,legs,problem)
      if (!route || !sameScalar(route.departs,available.right)) return
      const followsRaft = scene.actors.some(raft => {
        const [launch] = raft.stages
        return raft.glyph === 'raft' && raft.stages.length === 1 && !launch.graph && !launch.docked
          && !differentRouteTrials(scene,boat.id,raft.id) && sameScalar(raft.initial,boat.initial)
          && sameScalar(riverCurrent(scene,raft),legs.current) && sameScalar(launch.rate,'0')
          && launch.start.kind === 'time' && sameScalar(launch.start.minutes,'0')
      })
      return followsRaft ? route : undefined
    }).find(route => route !== undefined)
    if (!voyage) continue
    return {title:tr('Время рейса по движению плота','Journey time from the raft’s distance'), positiveRates,
      model:riverModel(speed,scene.unit,time,[leg(voyage.downstreamFirst),leg(!voyage.downstreamFirst)],
        tr('Складываем времена движения туда и обратно.', 'Add the outward and return travel times.')),
      body:tr('Плот движется со скоростью течения. Делим пройденный им путь на эту скорость и получаем {{0}} = {{1}} {{2}} от запуска плота до возвращения судна. ',
        'The raft drifts at the speed of the current. Dividing its distance by that speed gives {{0}} = {{1}} {{2}} from the launch of the raft to the boat’s return. ',
        show(drift,time),format(elapsed),timeUnit) + timeConversion(problem,available.right,time) +
        tr('Судно вышло на {{0}} {{1}} позже, поэтому вычитаем этот интервал. ',
          'The boat left {{0}} {{1}} later, so subtract that interval. ',format(deduction),timeUnit) + framing}
  }
}

/** The direct formula has already factored out the single-leg distance.
 * Match the round-trip distance to the corresponding stage time before
 * showing where the sum of reciprocal speeds comes from. */
function voyageDistanceSetup(problem: Problem, relation: Relation, target: string) {
  const {scene} = problem, distanceUnit = relation.unit
  if (!unitConversion(distanceUnit,scene.unit)) return
  const time = scene.period === 'hour' ? 'h' : 'min', speed = distanceUnit + '/' + time
  const read = reader(problem)
  for (const [distance,formula] of [[relation.left,relation.right],[relation.right,relation.left]]) {
    if (!sameScalar(distance,{param:target})) continue
    const division = operation(formula,'div')
    const doubled = division && operation(division.left,'mul')
    const duration = doubled && otherTerm(doubled,'2')
    const moving = duration !== undefined && operation(duration,'sub')
    const reciprocals = division && operation(division.right,'add')
    const legs = reciprocals && matchLegs(reciprocals)
    if (!moving || !legs || !sameScalar(legs.distance,'1')) continue
    const travelTime = (leg: Operation): Operation => ({
      op:'div', left:distance, right:{op:'mul',left:'2',right:leg.right},
    })
    const voyage = {...legs,up:travelTime(legs.up),down:travelTime(legs.down)}
    const route = scene.actors.map(a => matchVoyage(a,voyage,problem,moving.right)).find(match => match !== undefined)
    if (!route) continue
    const elapsed = read(moving.left,time).exact(), stop = read(moving.right,time).exact()
    const down = read(legs.down.right,speed).exact(), up = read(legs.up.right,speed).exact()
    if (stop.cmp(0) <= 0 || elapsed.cmp(stop) <= 0 || up.cmp(0) <= 0 || down.cmp(up) <= 0) continue
    const half: Scalar = {op:'div',left:distance,right:'2'}
    const legDistance = expressionText(normalizeScalar(half,problem.parameters,distanceUnit),problem,target)
    const row = (downstream: boolean) => {
      const rate = format(downstream ? down : up)
      return {label:riverLegLabel(downstream), values:[rate,legDistance,'(' + legDistance + ') ÷ ' + rate]}
    }
    return {title:tr('Длина двух переходов','Distance over the two legs'),
      model:riverModel(speed,distanceUnit,time,[
        row(route.downstreamFirst),
        {label:tr('Стоянка','Stop'),values:['0','0',format(stop)]},
        row(!route.downstreamFirst),
      ],
        tr('Сложим времена двух переходов. Получаем ({{0}})·(1/{{1}} + 1/{{2}}) = {{3}}. Чтобы найти длину одного перехода, делим время движения на сумму обратных скоростей, затем удваиваем результат для всего рейса.',
          'Add the times of the two moving legs to get ({{0}})·(1/{{1}} + 1/{{2}}) = {{3}}. Divide the time under way by the sum of the reciprocal speeds to get one leg’s distance, then double it for the whole journey.',
          legDistance,format(down),format(up),format(elapsed.sub(stop)))),
      body:shoreSpeedSetup(problem,legs,speed,target) + timeConversion(problem,moving.right,time) +
        tr('Без стоянки судно шло {{0}} − {{1}} = {{2}} {{3}}. В каждую сторону оно прошло по {{4}} {{5}}.',
          'The boat spent {{0}} − {{1}} = {{2}} {{3}} under way. Each leg covers {{4}} {{5}}.',
          format(elapsed),format(stop),format(elapsed.sub(stop)),unitName(time),legDistance,unitName(distanceUnit))}
  }
}

/** The authored equation may already have eliminated the boat's own speed.
 * Recover each ratio only when its +1 and −1 terms use that same input. */
function reducedRatio(term: Scalar) {
  const quotient = operation(term,'div')
  const numerator = quotient && operation(quotient.left,'mul')
  const denominator = quotient && operation(quotient.right,'sub')
  if (!numerator || !denominator || !sameScalar(denominator.right,'1')) return
  for (const [factor,current] of [[numerator.left,numerator.right],[numerator.right,numerator.left]]) {
    const sum = operation(factor,'add')
    const ratio = sum && otherTerm(sum,'1')
    if (ratio !== undefined && sameScalar(ratio,denominator.left)) return {ratio,current}
  }
}

function seasonalSetup(problem: Problem, relation: Relation, target: string) {
  const {scene} = problem, [actor] = scene.actors
  const [stage] = actor.stages
  if (actor.glyph !== 'boat' || actor.stages.length !== 1 || stage.docked || stage.graph || stage.start.kind !== 'time'
    || !unitConversion(relation.unit,scene.unit+'/h')) return
  const initial = riverCurrent(scene,actor)
  if (!sameScalar(initial,{param:target})) return
  const read = reader(problem)
  for (const [before,after] of [[relation.left,relation.right],[relation.right,relation.left]]) {
    const first = reducedRatio(before), second = reducedRatio(after)
    const drop = second && operation(second.current,'sub')
    if (!first || !second || !drop || !sameScalar(first.current,initial) || !sameScalar(drop.left,initial)
      || !sameScalar(stage.rate,before)) continue
    const a = read(first.ratio,'1').exact(), b = read(second.ratio,'1').exact()
    if (a.cmp(b) <= 0 || b.cmp(1) <= 0 || read(drop.right,relation.unit).exact().cmp(0) <= 0) continue
    const factor = (ratio: typeof a) => ratio.add(1).div(ratio.sub(1))
    const show = (term: Scalar) => expressionText(normalizeScalar(term,problem.parameters,relation.unit),problem,target)
    const symbol = symbolFor(problem.parameters.find(p => p.id === target)!)
    const boat = symbol === 'v' ? 'u' : 'v'
    const current = symbol === 'c' ? 'w' : 'c'
    const ratio = symbol === 'r' ? 'k' : 'r'
    const multiple = (ratio: typeof a, current: string) => {
      const k = format(factor(ratio))
      return (k.includes('/') ? '(' + k + ')' : k) + '·' + current
    }
    const currentBefore = show(first.current), currentAfter = show(second.current)
    const speedBefore = multiple(a,currentBefore), speedAfter = multiple(b,'('+currentAfter+')')
    const table = modelTable(tr('Сравнение течений','Compare the currents'),[
      tr('Скорость течения, {{0}}','Current speed, {{0}}',unitName(relation.unit)),
      tr('Отношение скоростей','Ratio of shore speeds'),
      tr('Собственная скорость, {{0}}','Still-water speed, {{0}}',unitName(relation.unit)),
    ],[
      {label:tr('До замедления','Before the slowdown'),values:[currentBefore,format(a),boat + ' = ' + speedBefore]},
      {label:tr('После замедления','After the slowdown'),values:[currentAfter,format(b),boat + ' = ' + speedAfter]},
    ])
    return {title:tr('Отношения скоростей при двух течениях','Speed ratios at two current speeds'),
      model:table && {...table, rowHeading:tr('Условия','Conditions'),
        followup:tr('Собственная скорость одна и та же, поэтому приравниваем выражения из последнего столбца.',
          'The still-water speed stays the same, so equate the expressions in the last column.')},
      body:tr('Пусть {{0}} — постоянная собственная скорость судна, а {{1}} — скорость течения. Обе скорости измеряем в {{3}}. Отношение скорости по течению к скорости против течения равно {{2}} = ({{0}} + {{1}})/({{0}} − {{1}}). Умножаем на знаменатель и собираем слагаемые, получаем ({{2}} − 1)·{{0}} = ({{2}} + 1)·{{1}}.',
        'Let {{0}} be the boat’s constant still-water speed and {{1}} the current speed. Measure both in {{3}}. The downstream-to-upstream speed ratio is {{2}} = ({{0}} + {{1}})/({{0}} − {{1}}). Multiply by the denominator and collect terms to get ({{2}} − 1)·{{0}} = ({{2}} + 1)·{{1}}.',
        boat,current,ratio,unitName(relation.unit))}
  }
}

export function riverEquationSetup(problem: Problem, relation: Relation, target?: string): RiverSetup | undefined {
  if (problem.scene.environment !== 'river' || !target) return
  const parameter = problem.parameters.find(p => p.id === target)
  if (!parameter || parameter.value !== undefined || parameter.domain?.min === undefined || q(parameter.domain.min).cmp(0) < 0) return
  // Setup must be reconstructed from the disclosed premises, even if the
  // algebra engine already substituted an answer for another unknown.
  const premises = {...problem, substitutions:undefined}
  try {
    return voyageSetup(premises,relation,target)
      ?? voyageDistanceSetup(premises,relation,target)
      ?? (premises.scene.actors.length === 1 ? seasonalSetup(premises,relation,target) : undefined)
  } catch (error) {
    if (error instanceof Unproved || error instanceof Contradiction || error instanceof DomainError || error instanceof RangeError) return
    throw error
  }
}
