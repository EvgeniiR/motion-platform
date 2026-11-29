import { fillExperimentCapacity } from '../domain/fillExperiments'
import { riverCurrent, isLinearRoute, minutesPerPeriod, type Actor, type EventFact, type ParameterDomain, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, normalizeScalar, sceneUnits } from '../domain/units'
import { Contradiction, format, rawReader, Unproved, type Problem, type Step } from './facts'
import { expressionText } from './notation'

type Operation = Extract<Scalar, {op: string}>['op']

function arithmetic(op: Operation, left: Scalar, right: Scalar): Scalar {
  if (typeof left === 'string' && typeof right === 'string') {
    if (op === 'div' && q(right).cmp(0) === 0) throw new Contradiction('Нельзя пройти участок с нулевой скоростью относительно берега.')
    return q(left)[op](right).toString()
  }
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
    function elapsed(stageId: string): Scalar {
      const actor = scene.actors.find(a => a.stages.some(s => s.id === stageId))
      if (!actor) throw new Contradiction('Указанная труба отсутствует.')
      if (actor.stages[0].id === stageId) return '0'
      const capacity = fillExperimentCapacity(actor)
      if (capacity === undefined) throw new Unproved('Укажите объём для завершения опыта.')
      const volume = normalizeScalar(capacity, problem.parameters, units.quantity)
      const rate = normalizeScalar(actor.stages[0].rate, problem.parameters, units.rate)
      return arithmetic('mul', arithmetic('div', volume, rate), String(minutesPerPeriod(scene.period)))
    }
    return {left:arithmetic('sub',elapsed(fact.toStageId),elapsed(fact.fromStageId)),
      right:normalizeScalar(fact.minutes,problem.parameters,'min'),towardMark:[],
      method:{title:'Сравниваем время двух наполнений',
        body:'Время до закрытия трубы равно объёму её ёмкости, делённому на расход. Из времени конечного события вычитаем время начального.'}}
  }
  if (!isLinearRoute(scene.environment)) throw new Unproved('Вывод неизвестных по этапам поддерживается для прямого маршрута.')
  const units = sceneUnits(scene)
  const period = String(minutesPerPeriod(scene.period))
  const periodUnit = scene.period === 'hour' ? 'ч' : 'мин'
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
  const value = (s: Scalar, unit: string) => simplified(normalizeScalar(s, problem.parameters, unit))
  const time = (s: Scalar) => arithmetic('div', value(s, units.time), period)
  const reasons = new Set<string>()
  // Additive speed terms all have the stage's rate dimension. Show how a
  // per-minute measurement enters a per-hour equation before simplifying it.
  function explainSpeedUnits(term: Scalar) {
    if (typeof term === 'string') return
    if ('param' in term) {
      const p = problem.parameters.find(p => p.id === term.param)
      if (p?.value && p.unit && displayUnit(p.unit) !== displayUnit(units.rate)) {
        reasons.add(format(p.value) + ' ' + displayUnit(p.unit) + ' = ' + quantityText(value(term, units.rate)) + ' ' + displayUnit(units.rate) + '.')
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
  const towardMark: Scalar[] = []
  const stopName = scene.environment === 'lake' || scene.environment === 'river' ? 'Стоянка у берега' : 'Остановка'
  let knownWait = q(0)
  function stageTime(id: string, since?: string): Scalar {
    const actor = scene.actors.find(a => a.stages.some(stage => stage.id === id))
    if (!actor) throw new Contradiction('В измерении указан отсутствующий этап.')
    let position = value(actor.initial, units.quantity)
    let t: Scalar = '0'
    let previous: Stage | undefined
    let afterStart = false
    for (const stage of actor.stages) {
      const trigger = stage.start
      if (trigger.kind === 'time' && !previous) {
        t = time(trigger.minutes)
        if (t !== '0' && !since) reasons.add('Участник «' + actor.name + '» отправляется через ' + quantityText(t) + ' ' + periodUnit + ' от начала отсчёта.')
      } else if (trigger.kind === 'afterPrevious' && previous && shore(actor, previous) === '0') {
        const wait = time(trigger.minutes)
        if (afterStart && typeof wait === 'string') knownWait = knownWait.add(wait)
        else {
          t = arithmetic('add', t, wait)
          if (wait !== '0' && (!since || afterStart)) reasons.add(stopName + ' добавляет ' + quantityText(wait) + ' ' + periodUnit + ' к общему времени.')
        }
      } else if (trigger.kind === 'reaches' && trigger.actorId === actor.id && previous) {
        const mark = scene.landmarks.find(m => m.id === trigger.markId)
        if (!mark) throw new Contradiction('В измерении указана отсутствующая отметка.')
        const destination = value(mark.at, units.quantity)
        const gap = simplified(arithmetic('sub', destination, position))
        const rate = shore(actor, previous)
        if (gap !== '0') {
          // At a coincident mark a stationary actor also triggers the stage.
          // Never divide two potentially zero quantities and lose that case.
          if (typeof gap !== 'string' && typeof rate !== 'string')
            throw new Unproved('Для неизвестных положения и скорости нужно учесть совпадающие отметки.')
          if (rate === '0' && typeof gap !== 'string')
            throw new Unproved('При нулевой скорости нужно установить, совпадают ли отметки.')
          if (rate === '0' || (typeof gap === 'string' && typeof rate === 'string' && q(gap).cmp(0) !== q(rate).cmp(0)))
            throw new Contradiction(actor.name + ' не достигнет отметки «' + mark.label + '» с заданной скоростью относительно берега.')
          let numerator = gap
          let denominator = rate
          if (typeof gap === 'string' && q(gap).cmp(0) < 0) {
            numerator = q(gap).abs().toString()
            denominator = shore(actor, previous, true)
          }
          if (typeof gap === 'string' && typeof denominator !== 'string') towardMark.push(denominator)
          const elapsed = arithmetic('div', numerator, denominator)
          t = arithmetic('add', t, elapsed)
          if (!since || afterStart) reasons.add('Участник «' + actor.name + '» проходит участок до отметки «' + mark.label + '» за ' + quantityText(elapsed) + ' ' + periodUnit + '.')
        }
        position = destination
      } else {
        throw new Unproved('Для этого порядка этапов выражение времени пока не построено.')
      }
      if (stage.id === since) { t = '0'; afterStart = true }
      if (stage.id === id) return t
      previous = stage
    }
    throw new Contradiction('В измерении указан отсутствующий этап.')
  }
  let left: Scalar
  let right: Scalar
  let simultaneous = false
  if (fact.kind === 'elapsed') {
    const actor = scene.actors.find(a => a.stages.some(s => s.id === fact.fromStageId))
    const fromIndex = actor?.stages.findIndex(s => s.id === fact.fromStageId) ?? -1
    const toIndex = actor?.stages.findIndex(s => s.id === fact.toStageId) ?? -1
    const start = actor?.stages[fromIndex]?.start
    const end = actor?.stages[toIndex]?.start
    right = time(fact.minutes)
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
      right = arithmetic('sub', right, knownWait.toString())
      const remaining = arithmetic('sub', total, knownWait.mul(period).toString())
      reasons.add(stopName + ' входит в общее время. Вычитаем её длительность и получаем '
        + quantityText(total) + ' − ' + format(knownWait.mul(period))
        + (typeof remaining === 'string' ? ' = ' + format(q(remaining)) : '') + ' мин'
        + (period !== '1' && typeof right === 'string' ? ', или ' + format(q(right)) + ' ч.' : '.'))
    } else if (simultaneous) {
      reasons.add('События происходят одновременно. Приравняем их моменты на общей шкале времени.')
    } else {
      reasons.add(fromIndex >= 0 && toIndex >= fromIndex ? 'Складываем длительности между указанными событиями.' : 'Вычитаем момент первого события из момента второго.')
    }
  } else {
    const at = stageTime(fact.stageId)
    const actor = scene.actors.find(a => a.id === fact.actorId)
    if (!actor) throw new Contradiction('В измерении указан отсутствующий участник.')
    const [stage] = actor.stages
    if (actor.stages.length !== 1 || stage.start.kind !== 'time')
      throw new Unproved('Для вывода по пути пока нужен участник с одной постоянной скоростью.')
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
      else throw new Unproved('Для пути нужно установить направление скорости относительно берега.')
    }
    const release = time(stage.start.minutes)
    if (magnitude === '0') {
      left = '0'
    } else {
      // A positive reading proves release occurred. When the release starts at
      // zero this also holds for a zero reading. Otherwise max(t−release, 0)
      // has two regimes and the linear path expression would discard one.
      if (release !== '0' && (typeof right !== 'string' || q(right).cmp(0) <= 0))
        throw new Unproved('По нулевому пути нельзя установить, успел ли участник начать движение.')
      left = arithmetic('mul', magnitude, arithmetic('sub', at, release))
    }
    reasons.add('Путь участника «' + actor.name + '» равен модулю скорости относительно берега, умноженному на время от его старта до наблюдаемого события.')
  }
  const river = scene.environment === 'river' && scene.actors.some(actor => value(riverCurrent(scene, actor), units.rate) !== '0') ? 'Складываем собственную скорость и скорость течения с учётом их направлений. ' : ''
  const method = {title:'Время и путь по этапам', body:river + [...reasons].join(' ')}
  // One timed passage gives a linear shore-speed equation even when both
  // medium and native speed are unknown. Check every root on the actual trace.
  if (fact.kind === 'elapsed' && !simultaneous && typeof left !== 'string' && 'op' in left && left.op === 'div')
    return {left:left.left, right:arithmetic('mul', right, left.right), method, towardMark}
  return {left, right, method, towardMark}
}
