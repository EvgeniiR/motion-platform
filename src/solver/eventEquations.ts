import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { fillExperimentCapacity } from '../domain/fillExperiments'
import { riverCurrent, isLinearRoute, minutesPerPeriod, periodTimeUnit, type Actor, type EventFact, type ParameterDomain, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, normalizeScalar, sceneUnits } from '../domain/units'
import { Contradiction, format, rawReader, unitName, Unproved, type Problem, type Step } from './facts'
import { divisionText, expressionText, symbolFor } from './notation'
import { flowModel, modelTable, travelModel, type ModelTable } from './modelTable'
import { riverModel } from './riverModel'

type Operation = Extract<Scalar, {op: string}>['op']

function arithmetic(op: Operation, left: Scalar, right: Scalar): Scalar {
  if (typeof left === 'string' && typeof right === 'string') {
    if (op === 'div' && q(right).cmp(0) === 0) throw new Contradiction(tr('Нельзя пройти участок с нулевой скоростью относительно берега.', 'A vessel with zero speed relative to the bank cannot cover this leg.'))
    return q(left)[op](right).toString()
  }
  if (op === 'add' && typeof left === 'object' && 'op' in left && left.op === 'div' &&
      typeof right === 'object' && 'op' in right && right.op === 'div' &&
      JSON.stringify(left.right) === JSON.stringify(right.right))
    return arithmetic('div', arithmetic('add', left.left, right.left), left.right)
  if (op === 'div' && typeof right === 'string' && right !== '0' && typeof left === 'object' && 'op' in left &&
      left.op === 'mul' && left.left === right) return left.right
  if (typeof right === 'string' && typeof left !== 'string' && 'op' in left && left.right === right) {
    if (op === 'add' && left.op === 'sub') return left.left
    if (op === 'div' && left.op === 'mul' && right !== '0') return left.left
  }
  if (op === 'sub' && left === '0' && typeof right !== 'string' && 'op' in right && right.op === 'sub' && right.left === '0') return right.right
  if (op === 'add' && typeof right !== 'string' && 'op' in right && right.op === 'sub' && right.left === '0') return arithmetic('sub', left, right.right)
  if (op === 'add' && typeof right === 'string' && q(right).cmp(0) < 0) return arithmetic('sub', left, q(right).abs().toString())
  if (op === 'add' && left === '0') return right
  if ((op === 'sub' || op === 'add') && right === '0') return left
  if ((op === 'div' || op === 'mul') && right === '1') return left
  return {op, left, right}
}

export interface EventEquation {left: Scalar; right: Scalar; method: Step; towardMark: Scalar[]}
export const WATER_ARRIVAL_COMPARISON = 'water:uniform-arrivals'

export function riverUnknown(problem: Problem, id: string) {
  if (problem.scene.environment !== 'river') return
  const p = problem.parameters.find(parameter => parameter.id === id)
  if (!p || p.domain?.min === undefined || q(p.domain.min).cmp(0)<0) return
  const reference = (s:Scalar) => typeof s === 'object' && 'param' in s && s.param === id
  const magnitude = (s:Scalar) => reference(s) || (typeof s === 'object' && 'op' in s &&
    s.op === 'sub' && s.left === '0' && reference(s.right))
  const actors = problem.scene.actors.filter(actor => actor.stages.some(stage => !stage.docked && !stage.graph && magnitude(stage.rate)))
  const inCurrent = problem.scene.actors.some(actor => magnitude(riverCurrent(problem.scene,actor)))
  const symbol = symbolFor(p), unit = unitName(p.unit)
  if (inCurrent && !actors.length) return tr('Пусть {{0}} — скорость течения в {{1}}. ',
    'Let {{0}} be the current speed in {{1}}. ',symbol,unit)
  if (!inCurrent && actors.length === 1) return tr('Пусть {{0}} — собственная скорость судна в {{1}}. ',
    'Let {{0}} be the vessel’s still-water speed in {{1}}. ',symbol,unit)
}

/** Each nonzero trip to a mark needs a strictly positive shore velocity along
 * that leg. Convert a + b·x > 0 to an open bound on the original parameter. */
export function passageDomain(problem: Problem, target: string, rates: Scalar[]): ParameterDomain | undefined {
  const read = rawReader(problem)
  const domain = {...problem.parameters.find(p => p.id === target)?.domain}
  let applicable = false
  for (const rate of rates) {
    let expression
    try { expression = read(rate) } catch (error) {
      if (error instanceof Unproved) continue
      throw error
    }
    const coefficient = expression.terms.get(target)
    if (!coefficient || expression.terms.size !== 1) continue
    applicable = true
    const limit = expression.constant.mul(-1).div(coefficient)
    const side = coefficient.cmp(0) > 0 ? 'min' : 'max'
    const previous = domain[side]
    if (previous === undefined || (side === 'min' ? limit.cmp(previous) >= 0 : limit.cmp(previous) <= 0)) {
      domain[side] = limit.toString()
      domain[side === 'min' ? 'minExclusive' : 'maxExclusive'] = true
    }
  }
  return applicable ? domain : undefined
}

/** A necessary equation for an observed stage start. The concrete event trace
 * subsequently checks that all referenced stages actually start in order. */
export function eventEquation(problem: Problem, fact: EventFact): EventEquation {
  const {scene} = problem
  if (scene.independentStocks && scene.environment === 'tank' && fact.kind === 'elapsed') {
    const units = sceneUnits(scene)
    const period = minutesPerPeriod(scene.period)
    type Filling = {volume: Scalar; rate: Scalar; duration: Scalar}
    function experiment(stageId: string) {
      const actor = scene.actors.find(a => a.stages.some(s => s.id === stageId))
      if (!actor) throw new Contradiction(tr('Указанная труба отсутствует.', 'The problem refers to a missing pipe.'))
      if (actor.stages[0].id === stageId) return {actor, minutes:'0', filling:undefined}
      const capacity = fillExperimentCapacity(actor)
      if (capacity === undefined) throw new Unproved(tr('Укажите объём для завершения опыта.', 'Specify the volume at which this experiment ends.'))
      const volume = normalizeScalar(capacity, problem.parameters, units.quantity)
      const rate = normalizeScalar(actor.stages[0].rate, problem.parameters, units.rate)
      const filling: Filling = {volume, rate, duration:{op:'div',left:volume,right:rate}}
      return {actor, filling, minutes:arithmetic('mul', arithmetic('div', volume, rate), String(period))}
    }
    const from = experiment(fact.fromStageId), to = experiment(fact.toStageId)
    const completions = from.actor.stages.at(-1)?.id === fact.fromStageId && to.actor.stages.at(-1)?.id === fact.toStageId
    const target = problem.question.kind === 'parameter' ? problem.question.paramId : undefined
    const values = ({rate,duration,volume}: Filling) => [rate,duration,volume].map(term => expressionText(term, problem, target))
    const model = completions && from.actor.id !== to.actor.id && from.filling && to.filling
      ? flowModel([{label:to.actor.name, values:values(to.filling)}, {label:from.actor.name, values:values(from.filling)}],
        displayUnit(units.rate), displayUnit(periodTimeUnit(scene.period)), displayUnit(units.quantity), tr('Опыт', 'Run'))
      : undefined
    if (model) model.followup = period !== 1
      ? tr('Вычитаем длительность второй строки из первой и выражаем разность в минутах.',
        'Subtract the duration in the second row from the first and convert the difference to minutes.')
      : tr('Вычитаем длительность второй строки из первой и приравниваем разность к времени из условия.',
        'Subtract the duration in the second row from the first and set it equal to the given time gap.')
    const fillingRates = [from, to].flatMap(({filling}) => filling ? [filling.rate] : [])
    return {left:arithmetic('sub',to.minutes,from.minutes),
      right:normalizeScalar(fact.minutes,problem.parameters,'min'),towardMark:fillingRates,
      method:{title:tr('Сравниваем время двух наполнений', 'Compare the two filling times'), model,
        body:model ? tr('Делим объём воды в каждом баке на расход его трубы.',
          'Divide the volume in each tank by the flow rate of its pipe.')
          : tr('Время наполнения равно объёму бака, делённому на расход. Отсчитываем время каждого указанного события от начала наполнения и находим разность.',
            'Filling time is volume divided by flow rate. Measure both stated events from the start of filling, then take the difference.')}}
  }
  if (!isLinearRoute(scene.environment)) throw new Unproved(tr('Вывод неизвестных по этапам поддерживается для прямого маршрута.', 'This method uses stage times to find unknowns on a straight route.'))
  const units = sceneUnits(scene)
  const period = String(minutesPerPeriod(scene.period))
  const periodUnit = unitName(scene.period === 'hour' ? 'h' : 'min')
  const read = rawReader(problem)
  function simplified(s: Scalar): Scalar {
    try {
      const value = read(s)
      if (!value.terms.size) return value.constant.toString()
    } catch (error) {
      if (!(error instanceof Unproved)) throw error
    }
    return typeof s !== 'string' && 'op' in s ? arithmetic(s.op, simplified(s.left), simplified(s.right)) : s
  }
  const quantityText = (quantity: Scalar) => expressionText(quantity, problem,
    problem.question.kind === 'parameter' ? problem.question.paramId : undefined)
  const withUnit = (quantity:Scalar, unit:string) => {
    const text = quantityText(quantity)
    const additive = typeof quantity === 'object' && 'op' in quantity && (quantity.op === 'add' || quantity.op === 'sub')
    return (additive ? '('+text+')' : text)+' '+unitName(unit)
  }
  const value = (s: Scalar, unit: string) => simplified(normalizeScalar(s, problem.parameters, unit))
  function time(s: Scalar): Scalar {
    const minutes = value(s, units.time)
    // Convert each duration separately. A sum of a journey in hours and a
    // delay in minutes should read D/v + delayHours in a travel-time equation.
    if (typeof minutes === 'object' && 'op' in minutes && (minutes.op === 'add' || minutes.op === 'sub'))
      return arithmetic(minutes.op, arithmetic('div', minutes.left, period), arithmetic('div', minutes.right, period))
    return arithmetic('div', minutes, period)
  }
  const reasons = new Set<string>()
  // Additive speed terms all have the stage's rate dimension. Show how a
  // per-minute measurement enters a per-hour equation before simplifying it.
  function explainSpeedUnits(term: Scalar) {
    if (typeof term === 'string') return
    if ('param' in term) {
      const p = problem.parameters.find(p => p.id === term.param)
      if (p?.value && p.unit && displayUnit(p.unit, 'en') !== displayUnit(units.rate, 'en')) {
        reasons.add(format(p.value) + ' ' + unitName(p.unit) + ' = ' + quantityText(value(term, units.rate)) + ' ' + unitName(units.rate) + '.')
      }
    } else if (term.op === 'add' || term.op === 'sub') {
      explainSpeedUnits(term.left)
      explainSpeedUnits(term.right)
    }
  }
  function shore(actor: Actor, stage: Stage, reversed = false): Scalar {
    const current = scene.environment === 'river' ? value(riverCurrent(scene, actor), units.rate) : '0'
    explainSpeedUnits(stage.rate)
    const own = value(stage.rate, units.rate)
    const directed = (s: Scalar) => reversed ? arithmetic('sub', '0', s) : s
    return stage.docked ? '0' : simplified(arithmetic('add', directed(own), directed(current)))
  }
  function currentDirection(actor:Actor) {
    if (scene.environment !== 'river') return 0
    const term = value(riverCurrent(scene,actor), units.rate)
    if (typeof term === 'string') return q(term).cmp(0)
    // A disclosed direction can survive a hidden current magnitude. Other
    // expressions stay unnamed until their sign follows from the givens.
    if ('param' in term) {
      const domain = problem.parameters.find(p=>p.id===term.param)?.domain
      if (domain?.min !== undefined && q(domain.min).cmp(0)>=0) return 1
      if (domain?.max !== undefined && q(domain.max).cmp(0)<=0) return -1
    }
    return 0
  }
  const towardMark: Scalar[] = []
  type Passage = {actor:Actor; label:string; duration:Scalar; rate:Scalar; distance:Scalar}
  const passages = new Map<string,Passage>()
  const included = new Set<string>()
  const passageReasons = new Set<string>()
  const explainPassage = (reason: string) => {
    reasons.add(reason)
    passageReasons.add(reason)
  }
  const stopName = scene.environment === 'lake' || scene.environment === 'river' ? tr('Стоянка у берега', 'The stop at the bank') : tr('Остановка', 'The stop')
  let knownWait = q(0)
  function stageTime(id: string, since?: string): Scalar {
    const actor = scene.actors.find(a => a.stages.some(stage => stage.id === id))
    if (!actor) throw new Contradiction(tr('В измерении указан отсутствующий этап.', 'The measurement refers to a missing stage.'))
    let position = value(actor.initial, units.quantity)
    let t: Scalar = '0'
    let previous: Stage | undefined
    let afterStart = false
    for (const stage of actor.stages) {
      const trigger = stage.start
      if (trigger.kind === 'time' && !previous) {
        t = time(trigger.minutes)
        if (t !== '0' && !since) reasons.add(tr('{{0}} отправляется через {{1}} {{2}} от начала отсчёта.',
          '{{0}} sets off {{1}} {{2}} after time zero.', actorProseName(actor, 'start'), quantityText(t), periodUnit))
      } else if (trigger.kind === 'afterPrevious' && previous && shore(actor, previous) === '0') {
        const wait = time(trigger.minutes)
        if (wait !== '0' && (!since || afterStart)) {
          passages.set(stage.id,{actor,label:stopName,duration:wait,rate:'0',distance:'0'})
          included.add(stage.id)
        }
        if (afterStart && typeof wait === 'string') knownWait = knownWait.add(wait)
        else {
          t = arithmetic('add', t, wait)
          if (wait !== '0' && (!since || afterStart)) reasons.add(tr('{{0}} добавляет {{1}} {{2}} к общему времени.',
            '{{0}} adds {{1}} {{2}} to the total time.', stopName, quantityText(wait), periodUnit))
        }
      } else if (trigger.kind === 'reaches' && trigger.actorId === actor.id && previous) {
        const mark = scene.landmarks.find(m => m.id === trigger.markId)
        if (!mark) throw new Contradiction(tr('В измерении указана отсутствующая отметка.', 'The measurement refers to a missing landmark.'))
        const destination = value(mark.at, units.quantity)
        const gap = simplified(arithmetic('sub', destination, position))
        const rate = shore(actor, previous)
        if (gap !== '0') {
          // At a coincident mark a stationary actor also triggers the stage.
          // Never divide two potentially zero quantities and lose that case.
          if (typeof gap !== 'string' && typeof rate !== 'string')
            throw new Unproved(tr('Для неизвестных положения и скорости нужно учесть совпадающие отметки.', 'When both position and speed are unknown, the landmarks might coincide.'))
          if (rate === '0' && typeof gap !== 'string')
            throw new Unproved(tr('При нулевой скорости нужно установить, совпадают ли отметки.', 'At zero speed, we need to know whether the landmarks coincide.'))
          if (rate === '0' || (typeof gap === 'string' && typeof rate === 'string' && q(gap).cmp(0) !== q(rate).cmp(0)))
            throw new Contradiction(tr('При заданной скорости {{0}} не достигнет отметки «{{1}}».',
              'At the given velocity, {{0}} cannot reach {{1}}.', actorProseName(actor, 'start'), mark.label))
          let numerator = gap
          let denominator = rate
          if (typeof gap === 'string' && q(gap).cmp(0) < 0) {
            numerator = q(gap).abs().toString()
            denominator = shore(actor, previous, true)
          }
          if (typeof gap === 'string' && typeof denominator !== 'string') towardMark.push(denominator)
          const elapsed = arithmetic('div', numerator, denominator)
          passages.set(stage.id,{actor,label:tr('До отметки «{{0}}»','To {{0}}',mark.label),
            duration:elapsed,rate:denominator,distance:numerator})
          t = arithmetic('add', t, elapsed)
          if (!since || afterStart) {
            included.add(stage.id)
            const direction = typeof gap === 'string' ? q(gap).cmp(0)*currentDirection(actor) : 0
            const oneVessel = scene.actors.filter(a=>a.glyph==='boat').length === 1 && actor.glyph==='boat'
            if (direction && oneVessel) {
              const leg = direction>0 ? tr('По течению','Downstream') : tr('Против течения','Upstream')
              explainPassage(tr('{{0}} скорость относительно берега равна {{1}}. Чтобы пройти {{2}}, потребуется {{3}} {{4}}.',
                '{{0}}, the speed relative to shore is {{1}}. Covering {{2}} takes {{3}} {{4}}.',
                leg,withUnit(denominator,units.rate),withUnit(numerator,units.quantity),quantityText(elapsed),periodUnit))
            } else explainPassage(tr('{{0}} проходит до отметки «{{1}}» расстояние {{2}} со скоростью {{3}}. На этот путь уходит {{4}} {{5}}.',
              '{{0}} covers {{2}} to reach {{1}} at {{3}}. This takes {{4}} {{5}}.',
              actorProseName(actor,'start'),mark.label,withUnit(numerator,units.quantity),withUnit(denominator,units.rate),quantityText(elapsed),periodUnit))
          }
        }
        position = destination
      } else {
        throw new Unproved(tr('Для этого порядка этапов выражение времени пока не построено.', 'This method cannot yet express the elapsed time for this sequence of stages.'))
      }
      if (stage.id === since) { t = '0'; afterStart = true }
      if (stage.id === id) return t
      previous = stage
    }
    throw new Contradiction(tr('В измерении указан отсутствующий этап.', 'The measurement refers to a missing stage.'))
  }
  let left: Scalar
  let right: Scalar
  let simultaneous = false
  let uniformWaterArrivals = false
  let followup: string | undefined
  let roundTripRows: Passage[] | undefined
  if (fact.kind === 'elapsed') {
    const actor = scene.actors.find(a => a.stages.some(s => s.id === fact.fromStageId))
    const fromIndex = actor?.stages.findIndex(s => s.id === fact.fromStageId) ?? -1
    const toIndex = actor?.stages.findIndex(s => s.id === fact.toStageId) ?? -1
    const start = actor?.stages[fromIndex]?.start
    const end = actor?.stages[toIndex]?.start
    right = time(fact.minutes)
    const other = scene.actors.find(a => a.stages.some(s => s.id === fact.toStageId))
    const otherArrival = other?.stages.find(s => s.id === fact.toStageId)?.start
    const arrivals = (scene.environment === 'lake' || scene.environment === 'river') && actor && other &&
      actor.id !== other.id && start?.kind === 'reaches' && start.actorId === actor.id &&
      otherArrival?.kind === 'reaches' && otherArrival.actorId === other.id && start.markId === otherArrival.markId
    uniformWaterArrivals = Boolean(arrivals && fromIndex === 1 && other.stages[1]?.id === fact.toStageId &&
      !actor.stages[0].graph && !other.stages[0].graph && !actor.stages[0].docked && !other.stages[0].docked)
    simultaneous = toIndex < 0 && right === '0'
    if (simultaneous) {
      left = stageTime(fact.fromStageId)
      right = stageTime(fact.toStageId)
    } else if (start?.kind === 'time' && end?.kind === 'time') {
      left = arithmetic('sub', time(end.minutes), time(start.minutes))
    } else {
      left = fromIndex >= 0 && toIndex >= fromIndex
        ? stageTime(fact.toStageId, fact.fromStageId)
        : arithmetic('sub', stageTime(fact.toStageId), stageTime(fact.fromStageId))
    }
    if (knownWait.cmp(0) > 0) {
      const total = value(fact.minutes, units.time)
      const totalPeriods = right
      const outward = passages.get(fact.fromStageId)
      const home = end?.kind === 'reaches' && scene.landmarks.find(mark => mark.id === end.markId)
      const sameAsOutwardTrip = actor && (scene.environment === 'lake' || scene.environment === 'river') &&
        fromIndex === 1 && end?.kind === 'reaches' && end.actorId === actor.id && home &&
        value(home.at,units.quantity) === value(actor.initial,units.quantity) && outward &&
        JSON.stringify(outward.duration) === JSON.stringify(totalPeriods)
      if (sameAsOutwardTrip) {
        included.add(fact.fromStageId)
        if (typeof left !== 'string' && 'op' in left && left.op === 'div' && typeof left.left === 'string') {
          roundTripRows = [
            {...outward,label:tr('Путь туда','Outward trip')},
            {actor,label:tr('Движение на обратном пути','Return trip under way'),duration:left,rate:left.right,distance:left.left},
            {actor,label:stopName,duration:knownWait.toString(),rate:'0',distance:'0'},
          ]
        }
        right = arithmetic('add',left,knownWait.toString())
        left = totalPeriods
        followup = tr('По условию время пути туда равно сумме времени движения обратно и стоянки.',
          'The outward trip takes as long as the return journey including the stop.')
      } else {
        right = arithmetic('sub',right,knownWait.toString())
        followup = tr('Длительности переходов в сумме дают время движения. Длительность стоянки уже вычли из общего времени.',
          'The moving legs add up to the time under way. The stop has already been subtracted from the total.')
        const remaining = arithmetic('sub',total,knownWait.mul(period).toString())
        const calculation = quantityText(total) + ' − ' + format(knownWait.mul(period))
          + (typeof remaining === 'string' ? ' = ' + format(q(remaining)) : '')
        const timeParameter = typeof fact.minutes === 'object' && 'param' in fact.minutes ? fact.minutes.param : undefined
        const originalTime = problem.parameters.find(p => p.id === timeParameter)
        if (typeof totalPeriods !== 'string' || (originalTime && displayUnit(originalTime.unit,'en') === 'h' && period === '60')) {
          const timing = tr('Измеренный промежуток составил {{0}} {{1}}. ', 'The measured interval was {{0}} {{1}}. ',quantityText(totalPeriods),periodUnit)
          reasons.add(timing+tr('Вычтем {{0}} {{1}} стоянки и получим время движения, {{2}} {{1}}.',
            'Subtract the {{0}} {{1}} stop to obtain the time under way, {{2}} {{1}}.',format(knownWait),periodUnit,
            quantityText(totalPeriods)+' − '+format(knownWait)+(typeof right === 'string' ? ' = '+quantityText(right) : '')))
        } else reasons.add(tr('{{0}} входит в общее время. Вычитаем её длительность и получаем {{1}} мин',
          '{{0}} is included in the total time. Subtract its duration to get {{1}} min', stopName, calculation)
          + (period !== '1' && typeof right === 'string' ? tr(', или {{0}} ч.', ', or {{0}} h.', format(q(right))) : '.'))
      }
    } else if (simultaneous) {
      followup = arrivals
        ? tr('Суда прибыли одновременно. К времени в пути каждого судна прибавим время его отправления и приравняем результаты.',
          'The vessels arrived together. For each vessel, add its travel time to its departure time, then set the two arrival times equal.')
        : tr('События происходят одновременно. Приравняем их моменты на общей шкале времени.',
          'The events occur at the same time. Set their times equal on the common time axis.')
    } else {
      const home = actor?.stages[2]?.start
      const returnPassage = (() => {
        if (!actor || scene.environment !== 'river' || fromIndex !== 0 || toIndex !== 1 ||
            end?.kind !== 'reaches' || end.actorId !== actor.id || home?.kind !== 'reaches' || home.actorId !== actor.id) return
        const from = scene.landmarks.find(mark => mark.id === end.markId)
        const to = scene.landmarks.find(mark => mark.id === home.markId)
        if (!from || !to || value(to.at,units.quantity) !== value(actor.initial,units.quantity)) return
        const fromPosition = value(from.at,units.quantity), toPosition = value(to.at,units.quantity)
        if (typeof fromPosition !== 'string' || typeof toPosition !== 'string') return
        const gap = q(toPosition).sub(fromPosition)
        if (gap.cmp(0) === 0) return
        return {duration:arithmetic('div',gap.abs().toString(),shore(actor,actor.stages[1],gap.cmp(0)<0)),
          direction:gap.cmp(0)*currentDirection(actor)}
      })()
      if (returnPassage && typeof right === 'object' && 'op' in right && right.op === 'add' && typeof right.right === 'string' &&
          q(right.right).cmp(0)>0 && typeof right.left==='object' && 'op' in right.left && right.left.op==='div' &&
          JSON.stringify(right.left) === JSON.stringify(returnPassage.duration)) {
        const comparison = right.left
        const extra = right.right
        const direction = returnPassage.direction
        const leg = direction>0 ? tr('По течению','Downstream') : direction<0 ? tr('Против течения','Upstream') : tr('На обратном пути','On the return leg')
        const difference = direction>0
          ? tr('По условию путь против течения занимает на {{0}} {{1}} больше, чем по течению. Вычтем время по течению из времени против течения.',
            'The upstream trip takes {{0}} {{1}} longer than the downstream trip. Subtract the downstream time from the upstream time.',quantityText(extra),periodUnit)
          : tr('Разность времени двух переходов по условию равна {{0}} {{1}}. Из большего времени вычтем меньшее.',
            'The two travel times differ by {{0}} {{1}}. Subtract the shorter time from the longer one.',quantityText(extra),periodUnit)
        reasons.add(tr('{{0}} скорость относительно берега равна {{1}}. Тот же путь судно проходит за {{2}} {{3}}. ',
          '{{0}}, the speed relative to shore is {{1}}. The vessel covers the same distance in {{2}} {{3}}. ',
          leg,withUnit(comparison.right,units.rate),quantityText(comparison),periodUnit)+difference)
        left = arithmetic('sub', left, comparison)
        right = extra
      } else if (arrivals && typeof right === 'string' && q(right).cmp(0) > 0) {
        const departureA=actor.stages[0].start, departureB=other.stages[0].start
        if (departureA.kind==='time' && departureB.kind==='time' &&
            JSON.stringify(time(departureA.minutes))===JSON.stringify(time(departureB.minutes))) {
          followup = tr('Сравним, сколько времени каждое судно было в пути. {{0}} тратит на рейс на {{1}} {{2}} меньше. Из большего времени вычтем меньшее.',
            'Compare the time each vessel spends under way. {{0}} takes {{1}} {{2}} less time to cover the route. Subtract the shorter travel time from the longer one.',
            actorProseName(actor,'start'),quantityText(right),periodUnit)
        } else followup = tr('«{{0}}» прибывает раньше, чем «{{1}}», на {{2}} {{3}}. Вычтем более раннее время прибытия из более позднего.',
          '{{0}} arrives {{2}} {{3}} before {{1}}. Subtract the earlier arrival time from the later one.',actor.name,other.name,quantityText(right),periodUnit)
      } else followup = fromIndex >= 0 && toIndex >= fromIndex
        ? tr('Складываем длительности между указанными событиями.', 'Add the durations of the stages between the two events.')
        : tr('Вычитаем момент первого события из момента второго.', 'Subtract the time of the first event from the time of the second.')
    }
  } else {
    const actor = scene.actors.find(a => a.id === fact.actorId)
    if (!actor) throw new Contradiction(tr('В измерении указан отсутствующий участник.', 'The measurement refers to a missing participant.'))
    const [stage] = actor.stages
    if (actor.stages.length !== 1 || stage.start.kind !== 'time')
      throw new Unproved(tr('Для вывода по пути пока нужен участник с одной постоянной скоростью.', 'To find an unknown from this distance, the method needs a participant moving at a single constant speed.'))
    const speed = shore(actor, stage)
    right = value(fact.distance, units.quantity)
    let magnitude: Scalar
    if (typeof speed === 'string') magnitude = q(speed).abs().toString()
    else {
      // Bounds are in the original units of the free symbols. Coefficients
      // already include unit conversions and the sign of the coordinate axis.
      const affine = read(speed)
      function bound(side: 'min' | 'max') {
        let result = affine.constant
        for (const [id, coefficient] of affine.terms) {
          const direction = coefficient.cmp(0) > 0 ? side : side === 'min' ? 'max' : 'min'
          const limit = problem.parameters.find(p => p.id === id)?.domain?.[direction]
          if (limit === undefined) return
          result = result.add(coefficient.mul(limit))
        }
        return result
      }
      if ((bound('min')?.cmp(0) ?? -1) >= 0) magnitude = speed
      else if ((bound('max')?.cmp(0) ?? 1) <= 0) magnitude = arithmetic('sub', '0', speed)
      else throw new Unproved(tr('Для пути нужно установить направление скорости относительно берега.', 'To calculate the distance, we need the direction of motion relative to the bank.'))
    }
    const release = time(stage.start.minutes)
    let inferredTime = false
    if (magnitude === '0') {
      stageTime(fact.stageId)
      left = '0'
    } else {
      // A positive reading proves release occurred. When the release starts at
      // zero this also holds for a zero reading. Otherwise max(t−release, 0)
      // has two regimes and the linear path expression would discard one.
      if (release !== '0' && (typeof right !== 'string' || q(right).cmp(0) <= 0))
        throw new Unproved(tr('По нулевому пути нельзя установить, успел ли участник начать движение.', 'A distance of zero does not tell us whether the participant has started moving.'))
      const traveller = scene.actors.find(a => a.stages.some(s => s.id === fact.stageId))
      const departure = traveller?.stages[0]
      const departed = departure?.start.kind === 'time' ? time(departure.start.minutes) : undefined
      if (traveller && traveller.id !== actor.id && departure?.start.kind === 'time' &&
          typeof right === 'string' && typeof magnitude === 'string' && typeof release === 'string' &&
          q(right).cmp(0) > 0 && typeof departed === 'string') {
        inferredTime = true
        const start = q(departed)
        const drift = q(right).div(magnitude)
        const delay = start.sub(release)
        const duration = drift.sub(delay)
        reasons.add(tr('{{0}} движется со скоростью {{2}} {{5}}. Ко времени наблюдения пройдено {{1}} {{6}}, поэтому с момента старта прошло {{1}} ÷ {{2}} = {{3}} {{4}}.',
          '{{0}} moves at {{2}} {{5}} and covers {{1}} {{6}} by the observed event. Its time under way is {{1}} ÷ {{2}} = {{3}} {{4}}.',
          actorProseName(actor,'start'), quantityText(right), quantityText(magnitude), format(drift), periodUnit, unitName(units.rate), unitName(units.quantity)))
        if (delay.cmp(0) !== 0) reasons.add(tr('{{0}} отправляется на {{1}} {{2}} {{3}}. Весь рейс занимает {{4}} {{5}} {{1}} = {{6}} {{2}}.',
          '{{0}} sets off {{1}} {{2}} {{3}}, so its entire trip takes {{4}} {{5}} {{1}} = {{6}} {{2}}.',
          actorProseName(traveller,'start'), format(delay.abs()), periodUnit,
          delay.cmp(0) > 0 ? tr('позже','later') : tr('раньше','earlier'), format(drift), delay.cmp(0) > 0 ? '−' : '+', format(duration)))
        left = stageTime(fact.stageId, departure.id)
        right = duration.sub(knownWait).toString()
        if (knownWait.cmp(0) > 0) reasons.add(tr('Вычитаем стоянку. На движение осталось {{0}} − {{1}} = {{2}} {{3}}.',
          'Subtract the stop. The time under way is {{0}} − {{1}} = {{2}} {{3}}.', format(duration), format(knownWait), quantityText(right), periodUnit))
      } else {
        left = arithmetic('mul', magnitude, arithmetic('sub', stageTime(fact.stageId), release))
      }
    }
    if (!inferredTime) reasons.add(tr('Путь участника «{{0}}» равен модулю скорости относительно берега, умноженному на время от его старта до наблюдаемого события.',
      'For {{0}}, multiply the speed relative to the bank by the time from departure to the observed event to find the distance travelled.', actorProseName(actor)))
  }
  const selected = roundTripRows ?? [...passages].filter(([id]) => included.has(id)).map(([,passage]) => passage)
  let model: ModelTable | undefined
  if (fact.kind === 'elapsed' && selected.every(leg => typeof leg.distance === 'string')) {
    const count = new Map<string,number>()
    for (const {actor} of selected) count.set(actor.id,(count.get(actor.id) ?? 0)+1)
    const rows = selected.map(({actor,label,duration,rate,distance}) => {
      const time = quantityText(duration)
      const calculation = typeof distance === 'string' && typeof rate === 'string' && distance !== '0' && rate !== '0'
        ? divisionText(q(distance),q(rate)) + ' = ' + time : time
      return {
        label:count.size === 1 ? label : count.get(actor.id) === 1 ? actor.name : actor.name + ' · ' + label,
        values:[quantityText(rate),quantityText(distance),calculation],
      }
    })
    const rowHeading = count.size > 1
      ? [...count.values()].every(legs => legs === 1) ? tr('Участник','Traveller') : tr('Участник и этап','Traveller and leg')
      : tr('Этап пути','Leg')
    model = scene.environment === 'river' ? riverModel(units.rate,units.quantity,period === '60' ? 'h' : 'min',rows)
      : travelModel(rows,unitName(units.rate),unitName(units.quantity),periodUnit)
    if (model) model = {...model,rowHeading,followup}
  }
  const narration = model ? [
    scene.environment === 'river' && uniformWaterArrivals
      ? tr('Чтобы найти время между пристанями, делим путь на скорость относительно берега. В скоростях из таблицы течение уже учтено.',
        'Divide the distance between the piers by the shore speed to find each travel time. The speeds in the table already include the effect of the current.')
      : tr('Для каждого участка движения делим путь на скорость и получаем его длительность.',
      'For each moving leg, divide its distance by its speed to find its duration.'),
    ...[...reasons].filter(reason => !passageReasons.has(reason)),
  ] : [...reasons,followup]
  const method = {title:tr('Время и путь по этапам', 'Time and distance for each stage'), body:narration.filter(Boolean).join(' '), model,
    ...(uniformWaterArrivals && {methodKey:WATER_ARRIVAL_COMPARISON})}
  // One timed passage gives a linear shore-speed equation even when both
  // medium and native speed are unknown. Check every root on the actual trace.
  if (fact.kind === 'elapsed' && !simultaneous && typeof right === 'string' && typeof left !== 'string' && 'op' in left && left.op === 'div')
    return {left:left.left, right:arithmetic('mul', right, left.right), method, towardMark}
  return {left, right, method, towardMark}
}
