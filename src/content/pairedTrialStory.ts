import { DomainError } from '../domain/errors'
import { parameterDomain, sameScalar, type Actor, type Scalar } from '../domain/model'
import { complementaryPairRates, pairedMeasurement, pairedTrials, type PairedTrial } from '../domain/pairedTrials'
import { q, type Rational } from '../domain/rational'
import { displayUnit, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { join, localPhrase, type Phrase, type StatementStory, type StoryContext } from './statementStory'
import { usesWorkAndRouteStoryWording } from './statementWording'

type Read = (value: Scalar, unit: string) => Rational | undefined
type Trial = Omit<PairedTrial, 'relation'> & {relation?: PairedTrial['relation']}

interface TrialModel {
  target: Scalar
  trials: Trial[]
  positive: string[]
  calculation?: string
}

function stockTrials(ctx: StoryContext): TrialModel | undefined {
  const {lesson, units, known} = ctx
  const {scene, question, parameters} = lesson
  if (question.kind !== 'stockTarget') return
  const paired = pairedTrials(lesson, time => known(time, units.time)?.cmp(0) === 0)
  const tank = scene.environment === 'tank'
  if (!paired || (tank && scene.actors.some(actor => actor.glyph !== 'inlet'))) return

  // The story uses steady positive contributors. Keep every stronger or
  // discretizing bound as a separate explicit premise.
  const rates = [...paired.actors.keys()]
  if (!rates.every(id => {
    const source = parameters.find(entry => entry.id === id)
    if (!source || source.given) return false
    const domain = parameterDomain(source)
    if (domain?.min === undefined) return false
    const minimum = q(domain.min).cmp(0)
    return minimum > 0 || (minimum === 0 && domain.minExclusive)
  })) return
  return {target: question.target, trials: [...paired.trials.values()], positive: rates}
}

/** The original exercise adapter uses three complementary rate expressions
 * for the joint scene and gives its duration as a separate answer equation. */
function complementaryTrials(ctx: StoryContext, read: Read): TrialModel | undefined {
  const {lesson, units} = ctx
  const {scene, question, relations, parameters} = lesson
  if (question.kind !== 'parameter' || (scene.environment !== 'work' && scene.environment !== 'tank') ||
      scene.independentStocks || scene.landmarks.length || scene.actors.length !== 3 || relations?.length !== 1 ||
      !sameScalar(scene.initialStock ?? '0', '0') || displayUnit(units.quantity, 'en') !== 'job') return
  const result = parameters.find(parameter => parameter.id === question.paramId)
  if (!result || result.given || !unitConversion(result.unit, 'min')) return

  const glyph = scene.environment === 'tank' ? 'inlet' : 'worker'
  if (!scene.actors.every(actor => {
    const [stage] = actor.stages
    return actor.glyph === glyph && actor.trialId === undefined && actor.stages.length === 1 && !stage.graph && !stage.docked &&
      stage.start.kind === 'time' && read(stage.start.minutes, units.time)?.cmp(0) === 0 && read(stage.rate, units.rate)?.cmp(0) === 1
  })) return
  const pairs = complementaryPairRates(scene.actors.map(actor => actor.stages[0].rate))
  if (!pairs || pairs.complements.some((term, i) => pairs.complements.slice(0, i).some(previous => sameScalar(previous, term)))) return
  const [relation] = relations
  if (relation.label || !unitConversion(relation.unit, 'min')) return
  const jointTime = {op: 'div' as const, left: scene.extent, right: pairs.total}
  const answer = {param: result.id}
  if (![[relation.left, relation.right], [relation.right, relation.left]].some(([value,time]) =>
    sameScalar(value, answer) && sameScalar(time, jointTime))) return

  const trials = pairs.complements.map((given, missing) => {
    const [a,b] = scene.actors.filter((_, index) => index !== missing)
    return {given, participants: [a,b] as [Actor,Actor]}
  }).reverse()
  return {target: scene.extent, trials, positive: [result.id], calculation: relation.id}
}

/** The other three runs are pair measurements, while the scene starts all three together. */
export function pairedTrialStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson, units, known, bind, amount, domainText} = ctx
  const {scene, question, parameters} = lesson
  const read: Read = (value, unit) => {
    try { return known(value, unit) }
    catch (error) {
      if (!(error instanceof DomainError || error instanceof RangeError)) throw error
      return undefined
    }
  }
  const model = question.kind === 'stockTarget' ? stockTrials(ctx) : usesWorkAndRouteStoryWording() ? complementaryTrials(ctx, read) : undefined
  if (!model) return
  const tank = scene.environment === 'tank'
  const target = known(model.target, units.quantity)
  const initial = known(scene.initialStock ?? '0', units.quantity)
  const capacity = tank || scene.finiteWork ? known(scene.extent, units.quantity) : undefined
  if (!target || !initial || initial.cmp(0) < 0 || target.cmp(initial) <= 0 ||
      ((tank || scene.finiteWork) && (!capacity || target.cmp(capacity) > 0))) return

  const trials = model.trials.map(trial => ({...trial, measurement: pairedMeasurement(trial.given, scene, read)}))
  if (trials.some(trial => !trial.measurement)) return
  const linkedParameter = (value: Scalar) => typeof value === 'object' && 'param' in value &&
    parameters.some(entry => entry.id === value.param && entry.given && entry.unit.trim())
  const linkedSample = (trial: (typeof trials)[number]) => {
    const sample = trial.measurement?.sample
    return sample && !trial.relation?.label && linkedParameter(sample.amountSource) && linkedParameter(sample.timeSource) ? sample : undefined
  }
  const firstSample = linkedSample(trials[0])
  const shared = firstSample && trials.every(trial => {
    const sample = linkedSample(trial)
    return sample && sameScalar(firstSample.amountSource, sample.amountSource)
  }) ? firstSample.amountSource : undefined
  // A derived rate stays hidden only when the actual pair observations can be linked.
  if (model.calculation && (!shared || !sameScalar(shared, model.target))) return
  const sharedCapacity = tank && shared && sameScalar(shared, scene.extent)
  const fullFill = tank && shared && model.calculation

  const name = (actor: Actor, first: boolean) => bind({kind: 'actor', actorId: actor.id}, undefined, first ? 'opening' : 'subject')
  const intro = fullFill ? localPhrase('В каждом опыте одна пара полностью наполняет пустой бак. За полное наполнение принимают {{0}}.',
    'In each trial, one pair fills an empty tank. One complete fill is represented by {{0}}.', amount(shared, units.quantity))
    : shared && sharedCapacity
    ? localPhrase('Вместимость бака — {{0}}. В каждом попарном опыте набирают столько же воды.',
      'The tank holds {{0}}. Each pair trial supplies that volume of water.', amount(shared, units.quantity))
    : shared ? (tank
      ? localPhrase('В каждом попарном опыте набирают {{0}} воды.', 'Each pair trial supplies {{0}} of water.', amount(shared, units.quantity))
      : localPhrase('Во всех попарных опытах объём работы одинаков — {{0}}.',
        'The amount of work completed in each pair trial is {{0}}.', amount(shared, units.quantity)))
      : tr('Известны результаты работы трёх участников в парах.', 'The results for each pair of contributors are known.')
  const rows = trials.map(trial => {
    const [a, b] = trial.participants
    const first = name(a, true), second = name(b, false)
    const sample = linkedSample(trial)
    if (sample) {
      const duration = amount(sample.timeSource, sample.timeUnit)
      if (shared) return localPhrase('{{0}} и {{1}} справляются за {{2}}.', '{{0}} and {{1}} take {{2}}.', first, second, duration)
      const measured = amount(sample.amountSource, units.quantity)
      return tank ? localPhrase('{{0}} и {{1}} вместе набирают {{2}} воды за {{3}}.',
        '{{0}} and {{1}} together supply {{2}} of water in {{3}}.', first, second, measured, duration)
        : localPhrase('{{0}} и {{1}} вместе выполняют {{2}} за {{3}}.',
          '{{0}} and {{1}} together complete {{2}} in {{3}}.', first, second, measured, duration)
    }
    if (!trial.measurement?.sample && !trial.relation?.label && linkedParameter(trial.given)) {
      const rate = amount(trial.given, units.rate)
      return tank ? localPhrase('{{0}} и {{1}} вместе подают воду с расходом {{2}}.',
        '{{0}} and {{1}} together supply water at {{2}}.', first, second, rate)
        : localPhrase('{{0}} и {{1}} вместе работают с производительностью {{2}}.',
          '{{0}} and {{1}} have a combined work rate of {{2}}.', first, second, rate)
    }
    return trial.relation ? bind({kind: 'relation', relationId: trial.relation.id}) : ''
  })

  let limit: Phrase = ''
  if (tank && !sharedCapacity) limit = localPhrase('Вместимость бака — {{0}}.', 'The tank holds {{0}}.', bind({kind: 'scene', field: 'extent'}))
  if (scene.finiteWork) limit = localPhrase('Работа заканчивается, когда выполнено {{0}}.',
    'Work stops once {{0}} is complete.', bind({kind: 'scene', field: 'extent'}))
  const start = bind({kind: 'scene', field: 'initialStock'})
  const joint = fullFill ? tr('Теперь все три насоса одновременно включают для наполнения такого же пустого бака. Расход каждого насоса постоянный и сохраняется во всех опытах.',
    'Now all three pumps start at the same time to fill an identical empty tank. Each pump keeps the same constant rate in all trials.')
    : tank ? localPhrase('Теперь все три трубы открывают одновременно. В этот момент в баке {{0}} воды. Каждая труба подаёт воду с постоянным расходом, который сохраняется при любом составе пары и при общем пуске.',
    'Now all three pipes are opened at once. The tank holds {{0}} of water when they are opened. Each pipe keeps its constant rate in the pair trials and in the joint run.', start)
    : localPhrase('Теперь все трое приступают к общей работе одновременно. К этому моменту выполнено {{0}}. Каждый участник работает с постоянной производительностью. Она сохраняется в попарных опытах и при работе втроём.',
      'Now all three start working together at the same time. At that point, {{0}} is already complete. Each contributor keeps their constant work rate in the pair trials and in the joint run.', start)
  const usedRelations = new Set(trials.map(trial => trial.relation?.id))
  if (model.calculation) usedRelations.add(model.calculation)
  const otherRelations = join((lesson.relations ?? []).filter(relation => !usedRelations.has(relation.id))
    .map(relation => bind({kind: 'relation', relationId: relation.id})), ' ')
  const otherBounds = join(parameters.map(entry => {
    const domain = parameterDomain(entry)
    if (domain?.min !== undefined && q(domain.min).cmp(0) === 0 && domain.max === undefined && !domain.integer &&
      (model.positive.includes(entry.id) || (entry.given && q(entry.value).cmp(0) > 0))) return ''
    return domainText(entry)
  }), ' ')

  return {facts: [join([intro, ...rows], ' '), join([limit, joint], ' '), otherBounds, otherRelations], includesBounds: true, includesRelations: true}
}
