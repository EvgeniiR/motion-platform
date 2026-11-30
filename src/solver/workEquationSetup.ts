import { actorProseName } from '../content/actorProseName'
import { parameterIds, sameScalar, type Actor, type Scalar } from '../domain/model'
import { DomainError } from '../domain/errors'
import { normalizeScalar, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { Contradiction, format, reader, type Problem, type Step, unitName, Unproved } from './facts'
import { expressionText } from './notation'

type Relation = NonNullable<Problem['relations']>[number]
type Expression = Extract<Scalar, {op: string}>
type Operation = Expression['op']
/** Denominators which represent a positive physical rate or elapsed duration.
 * Their scales are normalized, but each parameter is in its authored unit. */
export type WorkEquationSetup = Step & {positiveRates?: Scalar[]; separateOrders?: SeparateOrders}

interface SeparateOrders {
  longer: Expression
  shorter: Expression
  gap: Scalar
  timeUnit: string
  rateUnit: string
}

function op(term: Scalar, kind: Operation): term is Expression {
  return typeof term === 'object' && 'op' in term && term.op === kind
}

const expr = (op: Operation, left: Scalar, right: Scalar): Expression => ({op, left, right})
const ref = (param: string): Scalar => ({param})
const timeUnits = ['s', 'min', 'h', 'd']
const inUnit = (unit: string, candidates: string[]) => candidates.find(candidate => unitConversion(unit, candidate)?.cmp(1) === 0)

function isParameter(term: Scalar, id: string): boolean {
  return typeof term === 'object' && 'param' in term && term.param === id
}

function eitherOrder([first, second]: [Scalar, Scalar]): [Scalar, Scalar][] {
  return [[first, second], [second, first]]
}

function known(problem: Problem, term: Scalar, unit: string) {
  if (!parameterIds(term).every(id => problem.parameters.find(parameter => parameter.id === id)?.value !== undefined)) return
  try {
    return reader(problem)(term, unit).exact()
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof Contradiction || error instanceof RangeError)) throw error
  }
}

function zero(problem: Problem, term: Scalar, unit: string): boolean {
  return known(problem, term, unit)?.cmp(0) === 0
}

function positive(problem: Problem, term: Scalar, unit: string): boolean {
  return (known(problem, term, unit)?.cmp(0) ?? 0) > 0
}

function affineMatch(problem: Problem, a: Scalar, b: Scalar, unit: string) {
  const read = reader(problem)
  const difference = read(a, unit).minus(read(b, unit))
  return !difference.terms.size && difference.constant.cmp(0) === 0
}

function amount(problem: Problem, value: Scalar, unit: string, target?: string) {
  const numeric = known(problem, value, unit)
  const text = numeric !== undefined
    ? format(numeric)
    : expressionText(normalizeScalar(value, problem.parameters, unit), problem, target)
  return (numeric || !text.includes(' ') ? text : '(' + text + ')') + ' ' + unitName(unit, numeric)
}

function normalizedDenominators(problem: Problem, terms: Scalar[], unit: string): Scalar[] {
  return terms.map(term => normalizeScalar(term, problem.parameters, unit))
}

function startsAt(problem: Problem, actor: Actor, from: Scalar) {
  const stage = actor.stages[0]
  return stage && stage.start.kind === 'time' && !stage.docked && !stage.graph &&
    (sameScalar(stage.start.minutes, from) || (zero(problem, stage.start.minutes, 'min') && zero(problem, from, 'min'))) &&
    zero(problem, actor.initial, problem.scene.unit)
}

function activeFromStart(problem: Problem, actor: Actor) {
  return startsAt(problem, actor, '0') && actor.stages.length === 1
}

function emptyAtStart(problem: Problem) {
  return zero(problem, problem.scene.initialStock ?? '0', problem.scene.unit)
}

function matchedDuration(problem: Problem, term: Expression, timeUnit: string): Actor | undefined {
  const {scene} = problem
  return scene.actors.find(actor => {
    if (!startsAt(problem, actor, '0') || !sameScalar(actor.stages[0].rate, term.right)) return false
    const stop = actor.stages[1]
    if (!stop) return sameScalar(scene.extent, term.left)
    if (actor.stages.length !== 2 || stop.docked || stop.graph || !zero(problem, stop.rate, scene.unit + '/' + timeUnit)) return false
    return (stop.start.kind === 'time' && sameScalar(stop.start.minutes, term)) ||
      (stop.start.kind === 'distance' && stop.start.actorId === actor.id && sameScalar(stop.start.distance, term.left))
  })
}

/** A quotient is a duration only when its denominator is the relevant process rate.
 * For a single modeled run the same amount can also be compared at an explicitly
 * offset rate or, with a second order stated, at a joint rate that includes this actor. */
function differenceOfDurations(problem: Problem, disclosed: Problem, difference: Scalar, gap: Scalar, unit: string, target?: string): WorkEquationSetup | undefined {
  const time = inUnit(unit, timeUnits)
  if (!time || !op(difference, 'sub') || !op(difference.left, 'div') || !op(difference.right, 'div') ||
      !positive(disclosed, gap, time) || !emptyAtStart(disclosed)) return

  const {scene} = disclosed
  const [long, short] = [difference.left, difference.right]
  if ([long.left, short.left].some(size => (known(disclosed, size, scene.unit)?.cmp(0) ?? 1) <= 0)) return
  const longActor = matchedDuration(disclosed, long, time)
  const shortActor = matchedDuration(disclosed, short, time)
  const byActor = longActor && shortActor && longActor !== shortActor &&
    (scene.environment !== 'tank' || scene.independentStocks)
  const sameAmount = sameScalar(long.left, short.left)
  const rateUnit = scene.unit + '/' + time
  let alternate = false
  let jointMember: Scalar | undefined
  if (!byActor && sameAmount && scene.actors.length === 1) {
    const [actor] = scene.actors
    const rateGap = reader(disclosed)(short.right, rateUnit).minus(reader(disclosed)(long.right, rateUnit))
    if (!rateGap.terms.size && rateGap.constant.cmp(0) > 0) alternate = Boolean(longActor || shortActor)
    if (!alternate && scene.environment === 'work' && activeFromStart(disclosed, actor) &&
        affineMatch(disclosed, expr('sub', short.right, long.right), actor.stages[0].rate, rateUnit) &&
        problem.relations?.some(relation => eitherOrder([relation.left, relation.right]).some(([product, total]) =>
          sameScalar(total, scene.extent) && op(product, 'mul') &&
          eitherOrder([product.left, product.right]).some(([rate, duration]) =>
            sameScalar(rate, actor.stages[0].rate) && problem.question.kind === 'parameter' &&
            isParameter(duration, problem.question.paramId))))) {
      jointMember = actor.stages[0].rate
    }
  }
  if (!byActor && !alternate && !jointMember) return

  const title = tr('Сравниваем два времени', 'Compare the two durations')
  const positiveRates = normalizedDenominators(problem, [long.right, short.right], rateUnit)
  const sizeLong = amount(problem, long.left, scene.unit, target)
  const sizeShort = amount(problem, short.left, scene.unit, target)
  const speedLong = amount(problem, long.right, rateUnit, target)
  const speedShort = amount(problem, short.right, rateUnit, target)
  const delay = amount(problem, gap, time, target)
  if (jointMember) return {title, positiveRates, body: tr(
    'В обоих случаях выполняют один и тот же набор ({{0}}). При работе в одиночку производительность равна {{1}}. Вдвоём прибавляем производительность второго участника, {{2}}, и получаем {{3}}. Делим число задач на каждую производительность. Вдвоём на это уходит на {{4}} меньше.',
    'Both runs complete the same set ({{0}}). The solo rate is {{1}}. For the joint run, add the second contributor’s rate, {{2}}, to get {{3}}. Divide the set size by each rate. The joint run takes {{4}} less.',
    sizeLong, speedLong, amount(problem, jointMember, rateUnit, target), speedShort, delay,
  )}
  if (scene.environment === 'tank') return {title, positiveRates, body: tr(
    'Длительность наполнения равна объёму воды, делённому на расход. Для более длительного наполнения делим {{0}} на {{1}}, а для более короткого — {{2}} на {{3}}. Вычитаем второе время из первого и получаем {{4}}.',
    'Filling time is the volume divided by the flow rate. For the longer fill, divide {{0}} by {{1}}. For the shorter fill, divide {{2}} by {{3}}. Subtract the shorter time from the longer one to get {{4}}.',
    sizeLong, speedLong, sizeShort, speedShort, delay,
  )}
  const separateOrders = byActor ? {longer:long, shorter:short, gap, timeUnit:time, rateUnit} : undefined
  return {title, positiveRates, separateOrders, body: tr(
    'Делим объём на постоянную производительность. Для более длительной работы делим {{0}} на {{1}}, а для более короткой — {{2}} на {{3}}. Из первого времени вычитаем второе и получаем {{4}}.',
    'Duration is the amount divided by the constant rate. For the longer run, divide {{0}} by its rate, {{1}}. For the shorter run, divide {{2}} by its rate, {{3}}. The difference between the two durations is {{4}}.',
    sizeLong, speedLong, sizeShort, speedShort, delay,
  )}
}

function wholeJob(disclosed: Problem) {
  const {scene} = disclosed
  return Boolean(unitConversion(scene.unit, 'job')) && emptyAtStart(disclosed) && positive(disclosed, scene.extent, 'job')
}

function actorWithSoloTime(disclosed: Problem, duration: Scalar) {
  const rate = expr('div', disclosed.scene.extent, duration)
  const matches = disclosed.scene.actors.filter(actor => activeFromStart(disclosed, actor) && sameScalar(actor.stages[0].rate, rate))
  return matches.length === 1 ? matches[0] : undefined
}

function reciprocal(value: Scalar): value is Expression {
  return op(value, 'div') && sameScalar(value.left, '1')
}

function perPeriod(unit: string) {
  switch (unit) {
    case 's': return tr('за секунду', 'per second')
    case 'min': return tr('за минуту', 'per minute')
    case 'h': return tr('за час', 'per hour')
    default: return tr('за сутки', 'per day')
  }
}

function soloRateDifference(disclosed: Problem, solo: Scalar, lost: Scalar, unit: string): WorkEquationSetup | undefined {
  if (!reciprocal(solo) || !op(lost, 'sub') || !reciprocal(lost.left) || !reciprocal(lost.right)) return
  const time = inUnit(unit, timeUnits.map(period => '1/' + period))?.slice(2)
  if (!time || disclosed.scene.actors.length !== 2 || disclosed.scene.independentStocks || !wholeJob(disclosed)) return

  const joint = known(disclosed, lost.left.right, time)
  const other = known(disclosed, lost.right.right, time)
  const asked = actorWithSoloTime(disclosed, solo.right)
  const helper = actorWithSoloTime(disclosed, lost.right.right)
  if (!joint || !other || joint.cmp(0) <= 0 || other.cmp(joint) <= 0 || !asked || !helper || asked === helper) return

  const timeUnit = unitName(time)
  const positiveRates = normalizedDenominators(disclosed, [solo.right], time)
  return {title: tr('Совместная и отдельная производительность', 'Combined and solo rates'), positiveRates, body: tr(
    'Примем весь объём за 1. При совместной работе выполняется 1/{{0}} всего объёма {{3}}, потому что весь объём выполняется за {{0}} {{4}}. {{1}} самостоятельно выполняет 1/{{2}} всего объёма {{3}} и справляется со всем объёмом за {{2}} {{4}}. Вклады складываются, поэтому вычитаем известную производительность из общей, чтобы получить искомую.',
    'Count the whole job as 1. Together they complete 1/{{0}} of the job {{3}}, since the whole job takes {{0}} {{4}}. {{1}} completes 1/{{2}} of the job {{3}}, since the whole job takes {{2}} {{4}} when working alone. Their contributions add, so subtract the known rate from the combined rate to find the rate for {{5}} alone.',
    format(joint), actorProseName(helper, 'start'), format(other), perPeriod(time), timeUnit, actorProseName(asked),
  )}
}

function sumOfReciprocalRates(problem: Problem, disclosed: Problem, sum: Scalar, combined: Scalar, unit: string, target?: string): WorkEquationSetup | undefined {
  if (!op(sum, 'add') || !reciprocal(sum.left) || !reciprocal(sum.right) || !reciprocal(combined)) return
  const time = inUnit(unit, timeUnits.map(period => '1/' + period))?.slice(2)
  if (!time || disclosed.scene.actors.length !== 2 || disclosed.scene.independentStocks || !wholeJob(disclosed) ||
      !positive(disclosed, combined.right, time)) return
  const [a, b] = [sum.left, sum.right]
  const first = actorWithSoloTime(disclosed, a.right)
  const second = actorWithSoloTime(disclosed, b.right)
  if (!first || !second || first === second) return

  const positiveRates = normalizedDenominators(disclosed, [a.right, b.right], time)
  return {title: tr('Вклады в общий объём', 'Contributions to the whole job'), positiveRates, body: tr(
    'Порознь участники выполняют весь объём за {{0}} и {{1}}. Примем весь объём за 1. Делим единицу на эти времена и получаем доли, которые участники выполняют {{2}}. Вместе они выполняют весь объём за {{3}}, поэтому сумма этих долей равна единице, делённой на время совместной работы.',
    'The solo times are {{0}} and {{1}}. Count the whole job as 1. Dividing 1 by each time gives the share each participant completes {{2}}. Together they finish in {{3}}, so those shares add up to 1 divided by the joint completion time.',
    amount(problem, a.right, time, target), amount(problem, b.right, time, target), perPeriod(time), amount(problem, combined.right, time, target),
  )}
}

function rateTimeProduct(problem: Problem, disclosed: Problem, product: Scalar, total: Scalar, relation: Relation, target?: string): Step | undefined {
  const {scene, question} = disclosed
  if (scene.environment !== 'work' || scene.actors.length !== 1 || question.kind !== 'parameter' ||
      !activeFromStart(disclosed, scene.actors[0]) || !op(product, 'mul') || !sameScalar(total, scene.extent) ||
      !positive(disclosed, total, relation.unit) || !emptyAtStart(disclosed)) return
  const parameter = problem.parameters.find(p => p.id === question.paramId)
  const time = parameter && inUnit(parameter.unit, timeUnits)
  if (!time) return
  const factors = eitherOrder([product.left, product.right]).find(([rate, duration]) => isParameter(duration, question.paramId) &&
    sameScalar(rate, scene.actors[0].stages[0].rate))
  if (!factors) return
  const rate = amount(problem, factors[0], scene.unit + '/' + time, target)
  return {title: tr('Время на отдельный заказ', 'Time for the individual order'), body: tr(
    'Объём отдельного задания ({{0}}) равен произведению производительности {{1}} и времени его выполнения.',
    'Multiply the rate {{1}} by the working time to get the size of the individual task ({{0}}).',
    amount(problem, total, relation.unit, target), rate,
  )}
}

function rateDifference(problem: Problem, disclosed: Problem, solo: Scalar, combined: Scalar, relation: Relation, target?: string): Step | undefined {
  const {scene} = disclosed
  if (!op(combined, 'add') || scene.actors.length !== 2 ||
      !timeUnits.some(time => unitConversion(relation.unit, scene.unit + '/' + time) !== undefined)) return
  const active = scene.actors.filter(actor => startsAt(disclosed, actor, '0'))
  const faster = active.find(actor => sameScalar(actor.stages[0].rate, solo))
  const gap = eitherOrder([combined.left, combined.right]).find(([base, change]) => positive(disclosed, change, relation.unit) &&
    active.some(actor => actor !== faster && sameScalar(actor.stages[0].rate, base)))?.[1]
  if (!faster || !gap) return
  return {title: tr('Разность производительностей', 'Difference in production rates'), body: tr(
    'По условию одна производительность на {{0}} выше другой. К меньшей производительности прибавляем эту разность и получаем большую.',
    'One rate is {{0}} higher than the other. Add that difference to the lower rate to obtain the higher rate.',
    amount(problem, gap, relation.unit, target),
  )}
}

function transferredPeople(problem: Problem, disclosed: Problem, firstWork: Scalar, secondWork: Scalar, relation: Relation, target?: string): Step | undefined {
  const {scene, question} = disclosed
  const time = timeUnits.find(unit => unitConversion(relation.unit, 'person*' + unit)?.cmp(1) === 0)
  if (!time || question.kind !== 'parameter' || scene.environment !== 'work' || !scene.independentStocks ||
      scene.actors.length !== 2 || !wholeJob(disclosed) ||
      !op(firstWork, 'add') || !op(secondWork, 'sub') || !op(firstWork.left, 'mul') ||
      !op(secondWork.left, 'mul') || !op(firstWork.right, 'mul') || !sameScalar(firstWork.right, secondWork.right)) return

  const elapsed = ref(question.paramId)
  const [first, second] = [firstWork.left.left, secondWork.left.left]
  const [moved, after] = [firstWork.right.left, firstWork.right.right]
  if (!sameScalar(firstWork.left.right, elapsed) || !sameScalar(secondWork.left.right, elapsed) ||
      !op(after, 'sub') || !sameScalar(after.left, elapsed)) return
  const before = after.right
  const firstCount = known(disclosed, first, 'person')
  const secondCount = known(disclosed, second, 'person')
  const movedCount = known(disclosed, moved, 'person')
  if (!firstCount || !secondCount || !movedCount || [firstCount, secondCount, movedCount].some(count =>
    count.cmp(0) <= 0 || count.denominator !== 1n) || secondCount.cmp(movedCount) <= 0 || !positive(disclosed, before, time)) return

  const perPerson = expr('div', scene.extent, firstWork)
  function hasTeamRate(start: Scalar, end: Scalar) {
    return scene.actors.some(actor => {
      if (!startsAt(disclosed, actor, '0') || actor.stages.length !== 2) return false
      const [startStage, transfer] = actor.stages
      return sameScalar(startStage.rate, expr('mul', start, perPerson)) && transfer.start.kind === 'time' &&
        sameScalar(transfer.start.minutes, before) && !transfer.docked && !transfer.graph &&
        sameScalar(transfer.rate, expr('mul', end, perPerson))
    })
  }
  if (!hasTeamRate(first, expr('add', first, moved)) || !hasTeamRate(second, expr('sub', second, moved))) return
  return {title: tr('Труд двух бригад', 'Work done by the two teams'), body: tr(
    'У всех работников одинаковая выработка, поэтому сравниваем суммы «число людей × время». Если бы перехода не было, число работников всё время было бы равно {{0}} в первой бригаде и {{1}} во второй. Через {{3}} из второй бригады в первую перешло {{2}} работников. Их труд за оставшееся время прибавляем к вкладу первой бригады и вычитаем из вклада второй. Заказы равны, значит, равны и эти суммы.',
    'Every worker has the same rate, so compare the totals of workers × time. Without the transfer, the first team would keep {{0}} workers and the second would keep {{1}} workers throughout. {{2}} workers move after {{3}}. Add their contribution in the remaining time to the first team and subtract it from the second. Equal orders require equal totals.',
    format(firstCount), format(secondCount), format(movedCount), amount(problem, before, time, target),
  )}
}

/** Explain the relation only when the stated operands match the modeled work. */
export function workEquationSetup(problem: Problem, relation: Relation, target?: string): WorkEquationSetup | undefined {
  if (relation.label || (problem.scene.environment !== 'work' && problem.scene.environment !== 'tank')) return
  const disclosed = {...problem, substitutions:undefined}
  try {
    for (const [a, b] of eitherOrder([relation.left, relation.right])) {
      const setup = differenceOfDurations(problem, disclosed, a, b, relation.unit, target) ??
        soloRateDifference(disclosed, a, b, relation.unit) ??
        sumOfReciprocalRates(problem, disclosed, a, b, relation.unit, target) ??
        rateTimeProduct(problem, disclosed, a, b, relation, target) ??
        rateDifference(problem, disclosed, a, b, relation, target) ??
        transferredPeople(problem, disclosed, a, b, relation, target)
      if (setup) return setup
    }
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof Unproved || error instanceof Contradiction || error instanceof RangeError)) throw error
  }
}
