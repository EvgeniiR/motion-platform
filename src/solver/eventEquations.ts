import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { fillExperimentCapacity } from '../domain/fillExperiments'
import { riverCurrent, isLinearRoute, minutesPerPeriod, type Actor, type EventFact, type ParameterDomain, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, normalizeScalar, sceneUnits } from '../domain/units'
import { Contradiction, format, rawReader, unitName, Unproved, type Problem, type Step } from './facts'
import { expressionText } from './notation'

type Operation = Extract<Scalar, {op: string}>['op']

function arithmetic(op: Operation, left: Scalar, right: Scalar): Scalar {
  if (typeof left === 'string' && typeof right === 'string') {
    if (op === 'div' && q(right).cmp(0) === 0) throw new Contradiction(tr('Нельзя пройти участок с нулевой скоростью относительно берега.', 'A vessel with zero speed relative to the bank cannot cover this leg.'))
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
      if (!actor) throw new Contradiction(tr('Указанная труба отсутствует.', 'The problem refers to a missing pipe.'))
      if (actor.stages[0].id === stageId) return '0'
      const capacity = fillExperimentCapacity(actor)
      if (capacity === undefined) throw new Unproved(tr('Укажите объём для завершения опыта.', 'Specify the volume at which this experiment ends.'))
      const volume = normalizeScalar(capacity, problem.parameters, units.quantity)
      const rate = normalizeScalar(actor.stages[0].rate, problem.parameters, units.rate)
      return arithmetic('mul', arithmetic('div', volume, rate), String(minutesPerPeriod(scene.period)))
    }
    const endpoint = (id:string) => {
      const actor = scene.actors.find(a => a.stages.some(s => s.id === id))!
      return actor.stages[0].id === id ? tr('начало опыта «{{0}}»', 'the start of the “{{0}}” trial', actor.name) :
        tr('конец опыта «{{0}}»', 'the end of the “{{0}}” trial', actor.name)
    }
    const from = elapsed(fact.fromStageId), to = elapsed(fact.toStageId)
    return {left:arithmetic('sub',to,from),
      right:normalizeScalar(fact.minutes,problem.parameters,'min'),towardMark:[],
      method:{title:tr('Сравниваем время двух наполнений', 'Compare the two filling times'),
        body:tr('Для каждой трубы делим объём её ёмкости на расход. Границы измеренного промежутка — {{0}} и {{1}}. Из более позднего времени вычитаем более раннее.',
          'Find each filling time by dividing that container’s volume by its own pipe’s flow rate. The measured interval runs from {{0}} to {{1}}. Subtract the earlier time from the later time.',endpoint(fact.fromStageId),endpoint(fact.toStageId))}}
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
  const value = (s: Scalar, unit: string) => simplified(normalizeScalar(s, problem.parameters, unit))
  const time = (s: Scalar) => arithmetic('div', value(s, units.time), period)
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
  const towardMark: Scalar[] = []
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
          t = arithmetic('add', t, elapsed)
          if (!since || afterStart) reasons.add(tr('{{0}} достигает отметки «{{1}}» за {{2}} {{3}}.',
            '{{0}} takes {{2}} {{3}} to reach landmark {{1}}.', actorProseName(actor, 'start'), mark.label, quantityText(elapsed), periodUnit))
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
      const calculation = quantityText(total) + ' − ' + format(knownWait.mul(period))
        + (typeof remaining === 'string' ? ' = ' + format(q(remaining)) : '')
      reasons.add(tr('{{0}} входит в общее время. Вычитаем её длительность и получаем {{1}} мин',
        '{{0}} is included in the total time. Subtract its duration to get {{1}} min', stopName, calculation)
        + (period !== '1' && typeof right === 'string' ? tr(', или {{0}} ч.', ', or {{0}} h.', format(q(right))) : '.'))
    } else if (simultaneous) {
      reasons.add(tr('События происходят одновременно. Приравняем их моменты на общей шкале времени.', 'The events occur at the same time. Set their times equal on the common time axis.'))
    } else {
      reasons.add(fromIndex >= 0 && toIndex >= fromIndex ? tr('Складываем длительности между указанными событиями.', 'Add the durations of the stages between the two events.') : tr('Вычитаем момент первого события из момента второго.', 'Subtract the time of the first event from the time of the second.'))
    }
  } else {
    const at = stageTime(fact.stageId)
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
    if (magnitude === '0') {
      left = '0'
    } else {
      // A positive reading proves release occurred. When the release starts at
      // zero this also holds for a zero reading. Otherwise max(t−release, 0)
      // has two regimes and the linear path expression would discard one.
      if (release !== '0' && (typeof right !== 'string' || q(right).cmp(0) <= 0))
        throw new Unproved(tr('По нулевому пути нельзя установить, успел ли участник начать движение.', 'A distance of zero does not tell us whether the participant has started moving.'))
      left = arithmetic('mul', magnitude, arithmetic('sub', at, release))
    }
    reasons.add(tr('Путь участника «{{0}}» равен модулю скорости относительно берега, умноженному на время от его старта до наблюдаемого события.',
      'For {{0}}, multiply the speed relative to the bank by the time from departure to the observed event to find the distance travelled.', actorProseName(actor)))
  }
  const river = scene.environment === 'river' && scene.actors.some(actor => value(riverCurrent(scene, actor), units.rate) !== '0') ? tr('Складываем собственную скорость и скорость течения с учётом их направлений. ', 'Add the velocity through the water to the velocity of the current, taking their directions into account. ') : ''
  const method = {title:tr('Время и путь по этапам', 'Time and distance for each stage'), body:river + [...reasons].join(' ')}
  // One timed passage gives a linear shore-speed equation even when both
  // medium and native speed are unknown. Check every root on the actual trace.
  if (fact.kind === 'elapsed' && !simultaneous && typeof left !== 'string' && 'op' in left && left.op === 'div')
    return {left:left.left, right:arithmetic('mul', right, left.right), method, towardMark}
  return {left, right, method, towardMark}
}
