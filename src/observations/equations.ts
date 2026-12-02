import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { isMeasuredTrain, trainLeftEnd } from '../domain/train'
import { sceneUnits } from '../domain/units'
import { velocityObservationLabel } from '../domain/velocityScene'
import type { Observation } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { at, label, stockAt } from '../solver/answers'
import { Contradiction, format, Linear, number, reader, type Problem, type Step, unitName, Unproved } from '../solver/facts'
import { premises, type Premises } from '../solver/intervals'
import { trainMeasurement } from '../solver/trainTimingSteps'

export function substitute(expression: Linear, bindings: ReadonlyMap<string, Linear>) {
  let reduced = number(expression.constant)
  for (const [id, coefficient] of expression.terms) {
    const binding = bindings.get(id)
    const term = binding ? binding.times(coefficient) : new Linear(q(0), new Map([[id, coefficient]]))
    reduced = reduced.plus(term)
  }
  return reduced
}

// Keep every pivot expressed only in the remaining free variables, in its parameter's own units.
export function impose(difference: Linear, bindings: Map<string, Linear>, description: string) {
  const row = substitute(difference, bindings)
  const pivot = row.terms.entries().next()
  if (pivot.done) {
    if (row.constant.cmp(0) !== 0) {
      throw new Contradiction(description + tr('. Значение расходится с другими данными задачи.', '. This value conflicts with the other givens.'))
    }
    return
  }
  const [id, coefficient] = pivot.value
  const otherTerms = new Map(row.terms)
  otherTerms.delete(id)
  const binding = new Linear(row.constant, otherTerms).times(q(-1).div(coefficient))
  const pivotOnly = new Map([[id, binding]])
  for (const [other, previous] of bindings) {
    if (previous.terms.has(id)) bindings.set(other, substitute(previous, pivotOnly))
  }
  bindings.set(id, binding)
}

function readingName(reading: Observation, problem: Problem) {
  const { quantity } = reading
  const time = tr('при t = {{0}} мин', 'at t = {{0}} min', format(q(reading.minutes)))
  if (quantity.kind === 'stock') {
    return (problem.scene.environment === 'tank' ? tr('Объём воды ', 'Water volume ') : tr('Выполненная работа ', 'Work completed ')) + time
  }
  const actor = problem.scene.actors.find(item => item.id === quantity.actorId)
  if (!actor) throw new Contradiction(tr('Измерение ссылается на отсутствующего участника.', 'The measurement refers to a missing participant.'))
  const velocity = velocityObservationLabel(problem.scene, quantity.kind)
  if (velocity) return problem.scene.actors.length === 1 ? velocity + ' ' + time :
    tr('{{0}} на графике «{{1}}» {{2}}', '{{0}} on the graph “{{1}}” {{2}}', velocity, actor.name, time)
  if (isMeasuredTrain(problem.scene.environment, actor) && (quantity.kind === 'leftEnd' || quantity.kind === 'position')) {
    return quantity.kind === 'leftEnd'
      ? tr('Левый конец поезда «{{0}}» {{1}}', 'Left end of {{0}} {{1}}', actorProseName(actor), time)
      : tr('Правый конец поезда «{{0}}» {{1}}', 'Right end of {{0}} {{1}}', actorProseName(actor), time)
  }
  return quantity.kind === 'distance'
    ? tr('Путь участника «{{0}}» {{1}}', 'Distance travelled by {{0}} {{1}}', actorProseName(actor), time)
    : tr('Координата участника «{{0}}» {{1}}', 'Position of {{0}} {{1}}', actorProseName(actor), time)
}

function valueAt(problem: Problem, proof: Premises, reading: Observation, time: Rational) {
  const { quantity } = reading
  if (quantity.kind === 'stock') {
    const value = q(reading.value)
    if (problem.scene.finiteWork && (value.cmp(0) < 0 || value.cmp(proof.extent) > 0)) {
      throw new Contradiction(tr('Измеренное количество выходит за пределы заказа.', 'The measured amount is outside the order size.'))
    }
    if (problem.scene.environment === 'tank' && (value.cmp(0) < 0 || value.cmp(proof.extent) > 0)) {
      throw new Contradiction(tr('Заданный объём воды выходит за границы вместимости бака.', 'The given volume lies outside the range from zero to the tank’s capacity.'))
    }
    return stockAt(problem, proof, time)
  }
  const interval = proof.intervals.find(item => !item.end || item.end.cmp(time) >= 0)!
  const motion = interval.actors.get(quantity.actorId)
  if (!motion) throw new Contradiction(tr('В измерении указан отсутствующий участник.', 'The measurement refers to a missing participant.'))
  const elapsed = time.sub(interval.start)
  if (quantity.kind === 'position') return at(motion, elapsed, proof)
  if (quantity.kind === 'leftEnd') {
    if (!isMeasuredTrain(problem.scene.environment, motion.actor)) throw new Contradiction(tr('Для координаты левого конца нужны поезд и его длина.', 'The left-end position requires a train with a specified length.'))
    const length = reader(problem)(motion.actor.length, sceneUnits(problem.scene).quantity)
    return trainLeftEnd(at(motion, elapsed, proof), length)
  }
  if (motion.distance === undefined || (elapsed.cmp(0) !== 0 && motion.rate.terms.size)) {
    throw new Unproved(tr('Для измерения пути нужно установить модуль скорости на каждом пройденном участке.', 'To check a distance measurement, we need the speed on each leg travelled.'))
  }
  return number(motion.distance.add(motion.rate.constant.abs().mul(elapsed).div(proof.period)))
}

/** Build the endpoint subtraction from the same proven stage expressions as the observation equation. */
function trainLengthStep(problem: Problem, proof: Premises, reading: Observation, time: Rational): Step | undefined {
  if (reading.quantity.kind !== 'leftEnd') return
  const actorId = reading.quantity.actorId
  const unit = unitName(problem.scene.unit)
  const explanation: string[] = []
  for (const interval of proof.intervals) {
    const motion = interval.actors.get(actorId)!
    const end = interval.end && interval.end.cmp(time) < 0 ? interval.end : time
    const elapsed = end.sub(interval.start)
    const right = at(motion, elapsed, proof)
    if (elapsed.cmp(0) > 0 && !right.terms.size) {
      if (!motion.position.terms.size && !motion.rate.terms.size) {
        const perMinute = motion.rate.constant.div(proof.period)
        const initial = motion.position.constant
        if (!perMinute.cmp(0)) {
          explanation.push(tr('С {{0}} до {{1}} мин поезд стоял. Правый конец остался на отметке {{2}} {{3}}.',
            'From {{0}} to {{1}} min the train was stationary. Its right end stayed at {{2}} {{3}}.',
            format(interval.start),format(end),format(initial),unit))
        } else {
          const perSecond = perMinute.abs().div(60)
          const seconds = elapsed.mul(60)
          const useSeconds = unitName(problem.scene.unit) === unitName('m') && perSecond.denominator === 1n && seconds.denominator === 1n
          const speed = useSeconds ? perSecond : perMinute.abs()
          const duration = useSeconds ? seconds : elapsed
          const rate = trainMeasurement(problem,motion.actor.stages[motion.next-1]?.rate,sceneUnits(problem.scene).rate,speed,problem.scene.unit+(useSeconds ? '/s' : '/min'))
          const positive = perMinute.cmp(0) > 0
          const start = initial.cmp(0) === 0 && positive ? '' : format(initial) + (positive ? ' + ' : ' − ')
          const calculation = start + format(speed) + ' × ' + format(duration) + ' = ' + format(right.constant) + ' ' + unit
          const intervalTime = format(duration) + ' ' + unitName(useSeconds ? 's' : 'min')
          explanation.push(tr('Скорость поезда {{0}}. Время движения {{1}}. ', 'The train speed is {{0}}. The travel time is {{1}}. ',rate,intervalTime) +
            (positive ? tr('К концу этого промежутка голова поезда была на отметке {{0}}.', 'By then the front of the train was at {{0}}.',calculation)
              : tr('Поезд шёл влево. К концу этого промежутка задний конец поезда был на отметке {{0}}.', 'The train travelled to the left. By then its rear was at {{0}}.',calculation)))

        }
      } else {
        const calculation = '(' + label(motion.position, problem) + ') + (' + label(motion.rate, problem) + ') × '
          + format(elapsed.div(proof.period)) + ' = ' + format(right.constant) + ' ' + unit
        explanation.push(tr('В момент {{0}} мин координата правого конца равна {{1}}.',
          'At {{0}} min the position of the right end is {{1}}.', format(end), calculation))
      }
    }
    if (end.cmp(time) !== 0) continue
    if (right.terms.size) return
    const left = q(reading.value)
    const lengthCalculation = format(right.constant) + ' − ' + (left.cmp(0) < 0 ? '(' + format(left) + ')' : format(left))
      + ' = ' + format(right.constant.sub(left)) + ' ' + unit
    const direction = motion.rate.terms.size ? 0 : motion.rate.constant.cmp(0)
    const leftReading = direction > 0
      ? tr('В тот же момент хвост поезда был на отметке {{0}} {{1}}.', 'At that same moment the rear of the train was at {{0}} {{1}}.',format(left),unit)
      : direction < 0
        ? tr('В тот же момент передняя часть поезда была на отметке {{0}} {{1}}.', 'At that same moment the front was at {{0}} {{1}}.',format(left),unit)
        : tr('В тот же момент левый конец поезда был на отметке {{0}} {{1}}.', 'At that same moment the left end of the train was at {{0}} {{1}}.',format(left),unit)
    explanation.push(leftReading + ' ' + tr('Расстояние между концами поезда равно его длине. Получаем {{0}}.',
      'The distance between the two ends is the train length, {{0}}.',lengthCalculation))
    const length = motion.actor.length
    const parameter = length && typeof length !== 'string' && 'param' in length ? problem.parameters.find(p => p.id === length.param) : undefined
    const established = parameter && parameter.unit === problem.scene.unit ? {parameterId:parameter.id, value:right.constant.sub(left).toString()} : undefined
    // Seconds and minutes express the same speed × time calculation for an
    // uninterrupted forward run from zero. Retain the full comparison for other traces.
    const forwardFromOrigin = interval.start.cmp(0) === 0 && elapsed.cmp(0) > 0 && motion.next === 1 &&
      !motion.position.terms.size && motion.position.constant.cmp(0) === 0 && !motion.rate.terms.size && direction > 0
    return {title: tr('Длина по координатам концов', 'Find the length from the two endpoints'), body: explanation.join(' '),
      ...(forwardFromOrigin && {methodKey:'train-length:forward-from-origin'}), ...(established && {established})}
  }
}

function checkTimes(problem: Problem, observations: Observation[]) {
  const seen = new Map<string, Rational>()
  const duration = q(problem.scene.duration)
  for (const reading of observations) {
    const time = q(reading.minutes)
    if (time.cmp(0) < 0 || (time.cmp(duration) > 0 && !problem.graphAnchors?.includes(reading))) throw new Contradiction(tr('Время измерения выходит за пределы сцены.', 'The measurement time lies outside the scene’s time range.'))
    const quantity = reading.quantity
    const key = JSON.stringify([quantity.kind, quantity.kind === 'stock' ? null : quantity.actorId, time.toString()])
    const value = q(reading.value)
    const previous = seen.get(key)
    if (previous && previous.cmp(value) !== 0) {
      throw new Contradiction(readingName(reading, problem) + tr('. Для одной величины в один момент заданы разные значения.', '. The problem gives two different values for the same quantity at the same time.'))
    }
    seen.set(key, value)
  }
}

function graphStep(problem: Problem, proof: Premises, observations: Observation[]): Step | undefined {
  for (const interval of proof.intervals) {
    const firstByActor = new Map<string, { time: Rational; value: Rational }>()
    for (const reading of observations) {
      if (reading.quantity.kind !== 'position') continue
      const time = q(reading.minutes)
      if (time.cmp(interval.start) < 0 || (interval.end && time.cmp(interval.end) > 0)) continue
      const id = reading.quantity.actorId
      const value = q(reading.value)
      const first = firstByActor.get(id)
      if (!first) { firstByActor.set(id, { time, value }); continue }
      if (time.cmp(first.time) === 0) continue
      const earlier = time.cmp(first.time) > 0 ? first : { time, value }
      const later = time.cmp(first.time) > 0 ? { time, value } : first
      const slope = later.value.sub(earlier.value).div(later.time.sub(earlier.time))
      const initial = format(earlier.value)
      const calculation = '(' + format(later.value) + ' − ' + (earlier.value.cmp(0) < 0 ? '(' + initial + ')' : initial) + ') / (' + format(later.time) + ' − '
        + format(earlier.time) + ') = ' + format(slope) + ' ' + unitName(problem.scene.unit)
      return { title: tr('Скорость по графику координаты', 'Find velocity from the position graph'),
        body: tr('Движение равномерное, поэтому график координаты — прямая. Делим изменение координаты на промежуток времени между измерениями и получаем {{1}}/мин.',
          '{{0}} moves at constant velocity during this stage, so the position graph is a straight line. Its slope from the two given points is {{1}}/min.',
          actorProseName(interval.actors.get(id)!.actor, 'start'), calculation) }
    }
  }
}

export function reduceObservations(problem: Problem): Problem {
  const observations = [...(problem.observations ?? []), ...(problem.graphAnchors ?? [])]
  if (!observations.length) return problem
  checkTimes(problem, observations)
  const bindings = new Map<string, Linear>(problem.substitutions)
  const steps: Step[] = []
  let pending = observations
  let proof: Premises
  do {
    const projected = { ...problem, substitutions: bindings }
    let unknownCompletion: Unproved | undefined
    try {
      proof = premises(projected)
    } catch (error) {
      if (!projected.scene.finiteWork || !(error instanceof Unproved)) throw error
      unknownCompletion = error
      proof = premises(projected, {order:'unbounded'})
    }
    const retry: Observation[] = []
    const previousRank = bindings.size
    let limitation: Unproved | undefined
    for (const reading of pending) {
      const graphicalAnchor = problem.graphAnchors?.includes(reading)
      const description = readingName(reading, problem)
      const value = q(reading.value)
      let expression: Linear
      try {
        // A reading below the total of a finite order proves that work had
        // not stopped yet. A full reading does not establish the exact rate.
        if (unknownCompletion && (reading.quantity.kind !== 'stock' || value.cmp(proof.extent) === 0)) throw unknownCompletion
        expression = valueAt(projected, proof, reading, q(reading.minutes))
      } catch (error) {
        if (!(error instanceof Unproved)) throw error
        retry.push(reading)
        limitation = error
        continue
      }
      // A graph's anchor adds an equation only when it contributes new information.
      // Its interval slopes already follow from the stored vertices.
      if (graphicalAnchor && !expression.terms.size && expression.constant.cmp(value) === 0) continue
      impose(expression.minus(number(value)), bindings, description)
      const lengthStep = trainLengthStep(projected, proof, reading, q(reading.minutes))
      if (lengthStep) steps.push(lengthStep)
      else steps.push({ title: graphicalAnchor ? tr('Вершина заданного графика', 'Vertex of the given graph') : tr('Измерение в условии', 'Given measurement'),
        body: description + (reading.quantity.kind === 'leftEnd' ? tr('. Из координаты правого конца вычитаем длину поезда. ', '. Subtract the train length from the position of the right end. ') : tr('. Подставляем это время в формулу для данного участка. ', '. Substitute the time into the equation for this stage. '))
          + label(expression, problem) + ' = ' + format(value) + ' ' + unitName(problem.scene.unit) + '.' })
    }
    if (limitation && previousRank === bindings.size) throw limitation
    pending = retry
  } while (pending.length > 0)
  for (const [id, binding] of bindings) {
    const parameter = problem.parameters.find(item => item.id === id)!
    const established = binding.terms.size ? undefined : {parameterId:id, value:binding.constant.toString()}
    if (established && steps.some(step => step.established?.parameterId === id && step.established.value === established.value)) continue
    steps.push({ title: tr('Решаем уравнения по данным измерений', 'Solve the measurement equations'), ...(established && {established}),
      body: parameter.label + ' = ' + label(binding, problem) + (parameter.unit ? ' ' + unitName(parameter.unit, established ? binding.constant : undefined) : '') + (parameter.unit && unitName(parameter.unit).endsWith('.') ? '' : '.') })
  }
  const graphical = graphStep(problem, proof, problem.observations ?? [])
  if (graphical) steps.push(graphical)
  return { ...problem, substitutions: bindings, observationSteps: steps }
}
