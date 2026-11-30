import { actorProseName } from '../content/actorProseName'
import { parameterIds, sameScalar, type Actor, type Scalar } from '../domain/model'
import { DomainError } from '../domain/errors'
import { displayUnit, normalizeScalar, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { Contradiction, format, reader, type Problem, type Step, unitName, Unproved } from './facts'
import { expressionText } from './notation'
import { flowModel, modelTable, type ModelTable, workModel } from './modelTable'

type Relation = NonNullable<Problem['relations']>[number]
type Expression = Extract<Scalar, {op: string}>
type Operation = Expression['op']
/** Denominators which represent a positive physical rate or elapsed duration.
 * Their scales are normalized, but each parameter is in its authored unit. */
export type WorkEquationSetup = Step & {
  positiveRates?: Scalar[]; separateOrders?: SeparateOrders; equation?: string
  /** Display operands in the relation's unit, with unit scales already applied. */
  equationOperands?: readonly [Scalar, Scalar]
}

interface SeparateOrders {
  longer: Expression
  shorter: Expression
  longerLabel: string
  shorterLabel: string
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

function cell(problem: Problem, value: Scalar, unit: string, target?: string) {
  const numeric = known(problem, value, unit)
  return numeric !== undefined
    ? format(numeric).replace(/^-/, '−')
    : expressionText(normalizeScalar(value, problem.parameters, unit), problem, target)
}

function amount(problem: Problem, value: Scalar, unit: string, target?: string) {
  const numeric = known(problem, value, unit)
  const text = numeric !== undefined
    ? format(numeric)
    : expressionText(normalizeScalar(value, problem.parameters, unit), problem, target)
  return (numeric || !text.includes(' ') ? text : '(' + text + ')') + ' ' + unitName(unit, numeric)
}

function quotient(numerator: string, denominator: string) {
  const group = (term: string) => /[ /]/.test(term) ? '(' + term + ')' : term
  return group(numerator) + '/' + group(denominator)
}

function workOrTankModel(problem: Problem, rows: ModelTable['rows'], rateUnit: string, time: string, size: string) {
  const [rateUnitLabel, timeLabel, sizeLabel] = [rateUnit, time, size].map(unit => displayUnit(unit))
  const run = tr('Опыт', 'Run')
  if (problem.scene.environment !== 'tank') return workModel(rows, rateUnitLabel, timeLabel, sizeLabel, run)
  if (displayUnit(size, 'en') !== 'job') return flowModel(rows, rateUnitLabel, timeLabel, sizeLabel, run)
  return modelTable(tr('Величины наполнения', 'Filling quantities'), [
    tr('Доля бака за {{0}}', 'Fraction of tank per {{0}}', timeLabel),
    tr('Длительность, {{0}}', 'Duration, {{0}}', timeLabel),
    tr('Доля бака', 'Fraction of tank'),
  ], rows, run)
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
    const contribution = actor.stages[0]?.rate
    if (!alternate && scene.environment === 'work' && contribution &&
        affineMatch(disclosed, expr('sub', short.right, long.right), contribution, rateUnit)) {
      const question = problem.question
      const standaloneOrder = question.kind === 'stockTarget' && sameScalar(question.target, scene.extent) &&
        matchedDuration(disclosed, expr('div', scene.extent, contribution), time) === actor
      const durationRelation = question.kind === 'parameter' && activeFromStart(disclosed, actor) &&
        problem.relations?.some(relation => eitherOrder([relation.left, relation.right]).some(([product, total]) =>
          sameScalar(total, scene.extent) && op(product, 'mul') &&
          eitherOrder([product.left, product.right]).some(([rate, duration]) =>
            sameScalar(rate, contribution) && isParameter(duration, question.paramId))))
      if (standaloneOrder || durationRelation) jointMember = contribution
    }
  }
  if (!byActor && !alternate && !jointMember) return

  const title = tr('Сравниваем два времени', 'Compare the two durations')
  const positiveRates = normalizedDenominators(problem, [long.right, short.right], rateUnit)
  const delay = amount(problem, gap, time, target)
  const longerLabel = byActor ? longActor.name : jointMember ? tr('По отдельности', 'Working alone')
    : tr('Более длительный опыт', 'Longer run')
  const shorterLabel = byActor ? shortActor.name : jointMember ? tr('Вместе', 'Working together')
    : tr('Более короткий опыт', 'Shorter run')
  const model = workOrTankModel(disclosed, ([[long, longerLabel], [short, shorterLabel]] as const).map(([term, label]) => {
    const rate = cell(disclosed, term.right, rateUnit, target)
    const size = cell(disclosed, term.left, scene.unit, target)
    return {label, values:[rate, quotient(size, rate), size]}
  }), rateUnit, time, scene.unit)
  if (model) model.followup = tr('Из длительности первой строки вычитаем длительность второй. По условию разность равна {{0}}.',
    'Subtract the duration in the second row from the duration in the first row. The given difference is {{0}}.', delay)
  if (jointMember) return {title, model, positiveRates, body: tr(
    'В обоих случаях объём работы одинаковый. Для совместной работы к исходному темпу прибавляем производительность второго участника, {{0}}. Делим общий объём на соответствующую производительность.',
    'Both runs complete the same amount. For the joint run, add the second contributor’s rate, {{0}}, to the solo rate. Divide the amount by the corresponding rate.',
    amount(problem, jointMember, rateUnit, target),
  )}
  if (scene.environment === 'tank') return {title, model, positiveRates, body: tr(
    'В каждом опыте делим объём воды на расход соответствующей трубы. Получаем длительности наполнения.',
    'Divide each volume by the corresponding pipe’s flow rate to get the filling times.',
  )}
  const separateOrders = byActor ? {longer:long, shorter:short, longerLabel, shorterLabel, gap, timeUnit:time, rateUnit} : undefined
  return {title, model, positiveRates, separateOrders, body: tr(
    'Для каждого заказа делим объём на соответствующую производительность. Получаем длительности работы.',
    'Divide each order’s size by the corresponding work rate to get the two durations.',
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

function soloRateDifference(disclosed: Problem, solo: Scalar, lost: Scalar, unit: string, target?: string): WorkEquationSetup | undefined {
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
  const askedDuration = cell(disclosed, solo.right, time, target)
  const model = workOrTankModel(disclosed, [
    {label:asked.name, values:[quotient('1', askedDuration), askedDuration, '1']},
    {label:helper.name, values:[quotient('1', format(other)), format(other), '1']},
    {label:tr('Вместе', 'Working together'), values:[quotient('1', format(joint)), format(joint), '1']},
  ], 'job/' + time, time, 'job')
  if (model) model.followup = tr('Искомый темп — общий темп минус известный темп работы по отдельности.',
    'The requested rate is the combined rate minus the known solo rate.')
  return {title: tr('Совместная и отдельная производительность', 'Combined and solo rates'), model, positiveRates, body: tr(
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
  const runs = [
    {label:first.name, time:a.right}, {label:second.name, time:b.right}, {label:tr('Вместе', 'Working together'), time:combined.right},
  ]
  const model = workOrTankModel(disclosed, runs.map(run => {
    const duration = cell(disclosed, run.time, time, target)
    return {label:run.label, values:[quotient('1', duration), duration, '1']}
  }), 'job/' + time, time, 'job')
  if (model) model.followup = tr('Складываем доли за единицу времени из первых двух строк и приравниваем их к доле при совместной работе.',
    'Add the rates from the first two rows and equate the sum to the combined rate.')
  return {title: tr('Вклады в общий объём', 'Contributions to the whole job'), model, positiveRates, body: tr(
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
  if (scene.environment === 'tank') return {title: tr('Разность расходов', 'Difference in flow rates'), body: tr(
    'Больший расход получаем, прибавив {{0}} к меньшему.', 'Add {{0}} to the lower flow rate to get the higher one.',
    amount(problem, gap, relation.unit, target),
  )}
  return {title: tr('Разность производительностей', 'Difference in production rates'), body: tr(
    'По условию одна производительность на {{0}} выше другой. К меньшей производительности прибавляем эту разность и получаем большую.',
    'One rate is {{0}} higher than the other. Add that difference to the lower rate to obtain the higher rate.',
    amount(problem, gap, relation.unit, target),
  )}
}

function transferredPeople(disclosed: Problem, firstWork: Scalar, secondWork: Scalar, relation: Relation, target?: string): WorkEquationSetup | undefined {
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
  const priorTime = known(disclosed, before, time)
  if (!firstCount || !secondCount || !movedCount || !priorTime || [firstCount, secondCount, movedCount].some(count =>
    count.cmp(0) <= 0 || count.denominator !== 1n) || secondCount.cmp(movedCount) <= 0 || priorTime.cmp(0) <= 0) return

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
  const beforeTransfer = priorTime.toString()
  const afterTransfer = expr('sub', normalizeScalar(elapsed, disclosed.parameters, time), beforeTransfer)
  const firstEnd = firstCount.add(movedCount), secondEnd = secondCount.sub(movedCount)
  const teamWork = (start: string, end: string) =>
    expr('add', expr('mul', start, beforeTransfer), expr('mul', end, afterTransfer))
  const equationOperands = [teamWork(firstCount.toString(), firstEnd.toString()), teamWork(secondCount.toString(), secondEnd.toString())] as const
  const equation = equationOperands.map(term => expressionText(term, disclosed, target)).join(' = ')
  const model = modelTable(tr('Состав бригад по этапам', 'Team sizes by stage'), [
    tr('Длительность, {{0}}', 'Duration, {{0}}', displayUnit(time)),
    tr('Первая бригада, чел.', 'First team, people'),
    tr('Вторая бригада, чел.', 'Second team, people'),
  ], [
    {label:tr('До перехода', 'Before the transfer'), values:[format(priorTime),format(firstCount),format(secondCount)]},
    {label:tr('После перехода', 'After the transfer'), values:[expressionText(afterTransfer,disclosed,target),format(firstEnd),format(secondEnd)]},
  ], tr('Этап', 'Stage'))
  if (model) model.followup = tr(
    'Для каждой бригады складываем труд до и после перехода. Заказы одинаковые, значит, суммы равны.',
    'For each team, add its contributions before and after the transfer. The orders are identical, so the sums are equal.')
  return {title: tr('Труд двух бригад', 'Work done by the two teams'), model, equation, equationOperands, body: tr(
    'У всех работников одинаковая производительность. На каждом этапе труд бригады пропорционален произведению «число людей × время».',
    'Each worker has the same rate. In each phase the team’s output is proportional to its worker count × time.',
  )}
}

/** Explain the relation only when the stated operands match the modeled work. */
export function workEquationSetup(problem: Problem, relation: Relation, target?: string): WorkEquationSetup | undefined {
  if (relation.label || (problem.scene.environment !== 'work' && problem.scene.environment !== 'tank')) return
  const disclosed = {...problem, substitutions:undefined}
  try {
    for (const [a, b] of eitherOrder([relation.left, relation.right])) {
      const setup = differenceOfDurations(problem, disclosed, a, b, relation.unit, target) ??
        soloRateDifference(disclosed, a, b, relation.unit, target) ??
        sumOfReciprocalRates(problem, disclosed, a, b, relation.unit, target) ??
        rateTimeProduct(problem, disclosed, a, b, relation, target) ??
        rateDifference(problem, disclosed, a, b, relation, target) ??
        transferredPeople(disclosed, a, b, relation, target)
      if (setup) return setup
    }
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof Unproved || error instanceof Contradiction || error instanceof RangeError)) throw error
  }
}
