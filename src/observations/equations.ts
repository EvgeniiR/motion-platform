import type { Observation } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { at, label, stockAt } from '../solver/answers'
import { Contradiction, format, Linear, number, type Problem, type Step, unitName, Unproved } from '../solver/facts'
import { premises, type Premises } from '../solver/intervals'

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
      throw new Contradiction(description + '. Значение расходится с другими данными задачи.')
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
  const time = 'при t = ' + format(q(reading.minutes)) + ' мин'
  if (quantity.kind === 'stock') {
    return (problem.scene.environment === 'tank' ? 'Объём воды ' : 'Выполненная работа ') + time
  }
  const actor = problem.scene.actors.find(item => item.id === quantity.actorId)
  if (!actor) throw new Contradiction('Измерение ссылается на отсутствующего участника.')
  return (quantity.kind === 'distance' ? 'Путь' : 'Координата') + ' участника «' + actor.name + '» ' + time
}

function valueAt(problem: Problem, proof: Premises, reading: Observation, time: Rational) {
  const { quantity } = reading
  if (quantity.kind === 'stock') {
    const value = q(reading.value)
    if (problem.scene.environment === 'tank' && (value.cmp(0) < 0 || value.cmp(proof.extent) > 0)) {
      throw new Contradiction('Заданный объём воды выходит за границы вместимости бака.')
    }
    return stockAt(problem, proof, time)
  }
  const interval = proof.intervals.find(item => !item.end || item.end.cmp(time) >= 0)!
  const motion = interval.actors.get(quantity.actorId)
  if (!motion) throw new Contradiction('В измерении указан отсутствующий участник.')
  const elapsed = time.sub(interval.start)
  if (quantity.kind === 'position') return at(motion, elapsed, proof)
  if (motion.distance === undefined || (elapsed.cmp(0) !== 0 && motion.rate.terms.size)) {
    throw new Unproved('Для измерения пути нужно установить модуль скорости на каждом пройденном участке.')
  }
  return number(motion.distance.add(motion.rate.constant.abs().mul(elapsed).div(proof.period)))
}

function checkTimes(problem: Problem, observations: Observation[]) {
  const seen = new Map<string, Rational>()
  const duration = q(problem.scene.duration)
  for (const reading of observations) {
    const time = q(reading.minutes)
    if (time.cmp(0) < 0 || time.cmp(duration) > 0) throw new Contradiction('Время измерения выходит за пределы сцены.')
    const quantity = reading.quantity
    const key = JSON.stringify([quantity.kind, quantity.kind === 'stock' ? null : quantity.actorId, time.toString()])
    const value = q(reading.value)
    const previous = seen.get(key)
    if (previous && previous.cmp(value) !== 0) {
      throw new Contradiction(readingName(reading, problem) + '. Для одной величины в один момент заданы разные значения.')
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
      return { title: 'Скорость по графику координаты',
        body: 'На этом этапе скорость участника «' + interval.actors.get(id)!.actor.name
          + '» постоянна, поэтому график — прямая. По двум заданным точкам её наклон равен ('
          + format(later.value) + ' − (' + format(earlier.value) + ')) / (' + format(later.time) + ' − '
          + format(earlier.time) + ') = ' + format(slope) + ' ' + unitName(problem.scene.unit) + '/мин.' }
    }
  }
}

export function reduceObservations(problem: Problem): Problem {
  const observations = problem.observations ?? []
  if (!observations.length) return problem
  checkTimes(problem, observations)
  const bindings = new Map<string, Linear>(problem.substitutions)
  const steps: Step[] = []
  let pending = observations
  let proof: Premises
  do {
    const projected = { ...problem, substitutions: bindings }
    proof = premises(projected)
    const retry: Observation[] = []
    const previousRank = bindings.size
    let limitation: Unproved | undefined
    for (const reading of pending) {
      const description = readingName(reading, problem)
      const value = q(reading.value)
      let expression: Linear
      try {
        expression = valueAt(projected, proof, reading, q(reading.minutes))
      } catch (error) {
        if (!(error instanceof Unproved)) throw error
        retry.push(reading)
        limitation = error
        continue
      }
      impose(expression.minus(number(value)), bindings, description)
      steps.push({ title: 'Измерение в условии',
        body: description + '. Подставляем время в закон этапа. '
          + label(expression, problem) + ' = ' + format(value) + ' ' + unitName(problem.scene.unit) + '.' })
    }
    if (limitation && previousRank === bindings.size) throw limitation
    pending = retry
  } while (pending.length > 0)
  for (const [id, binding] of bindings) {
    const parameter = problem.parameters.find(item => item.id === id)!
    steps.push({ title: 'Из уравнений по измерениям',
      body: parameter.label + ' = ' + label(binding, problem) + (parameter.unit ? ' (' + unitName(parameter.unit) + ')' : '') + '.' })
  }
  const graphical = graphStep(problem, proof, observations)
  if (graphical) steps.push(graphical)
  return { ...problem, substitutions: bindings, observationSteps: steps }
}
