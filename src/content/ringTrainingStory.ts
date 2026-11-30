import { parameterDomain, parameterIds, sameScalar, type Actor, type Parameter, type Relation, type Scalar } from '../domain/model'
import { compactRingOvertakeSources, ringLeadBound, ringOvertakeSources } from '../domain/ringOvertakes'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { isSimpleQuantitySymbol } from './statementNodes'
import { join, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'
import { usesWorkAndRouteStoryWording } from './statementWording'

function parameterOf(ctx: StoryContext, source: Scalar): Parameter | undefined {
  return typeof source === 'object' && 'param' in source
    ? ctx.lesson.parameters.find(p => p.id === source.param) : undefined
}

function positiveDomain(parameter: Parameter, upper?: string) {
  const range = parameterDomain(parameter)
  return range?.min !== undefined && q(range.min).cmp(0) === 0 && range.minExclusive && !range.integer &&
    (upper === undefined ? range.max === undefined : range.max !== undefined && q(range.max).cmp(upper) === 0 && range.maxExclusive)
}

function isolatedDefinition(ctx: StoryContext, parameter: Parameter, relation: Relation): boolean {
  const {lesson} = ctx
  const {scene, question} = lesson
  const uses = (value: Scalar) => parameterIds(value).includes(parameter.id)
  if (parameter.given || relation.label || question.kind === 'parameter' && question.paramId === parameter.id ||
      question.kind === 'firstCoincidence' && (uses(question.afterMinutes) || uses(question.separation ?? '0'))) return false
  return !uses(scene.extent) && !scene.landmarks.some(mark => uses(mark.at)) &&
    !scene.actors.some(actor => uses(actor.initial) || actor.stages.some(stage => uses(stage.rate) ||
      stage.start.kind === 'time' && uses(stage.start.minutes))) &&
    !(lesson.relations ?? []).some(other => other !== relation && (uses(other.left) || uses(other.right)))
}

function withRemainingPremises(ctx: StoryContext, facts: Phrase[], quantities: Scalar[], definitions: [Parameter, Relation][],
  observation?: {parameter: Parameter; relation: Relation}): StatementStory {
  const {lesson} = ctx
  const used = new Set(quantities.flatMap(parameterIds))
  const omitBounds = new Set(definitions.map(([parameter]) => parameter.id))
  const omitRelations = new Set(definitions.map(([,relation]) => relation.id))
  if (observation) omitRelations.add(observation.relation.id)
  const bounds = join(lesson.parameters.filter(p =>
    !omitBounds.has(p.id) && !((p.given && used.has(p.id) && q(p.value).cmp(0) > 0 || p === observation?.parameter) && positiveDomain(p)))
    .map(ctx.domainText), ' ')
  const equalities = join((lesson.relations ?? []).filter(relation => !omitRelations.has(relation.id))
    .map(relation => ctx.bind({kind:'relation', relationId:relation.id})), ' ')
  return {facts:[...facts,bounds,equalities],includesBounds:true,includesRelations:true}
}

function lapDescription(ctx: StoryContext) {
  const extent = ctx.bind({kind:'scene',field:'extent'})
  return say('Длина круговой трассы — {{0}}.', 'One lap of the circular track is {{0}}.', extent)
}

function person(ctx: StoryContext, actor: Actor, first: boolean) {
  return ctx.bind({kind:'actor',actorId:actor.id},undefined,first ? 'opening' : 'subject')
}

function pursuit(ctx: StoryContext, first: Actor, second: Actor): StatementStory | undefined {
  const {lesson,units,known,bind} = ctx
  const {scene,question} = lesson
  if (question.kind !== 'firstCoincidence' || question.firstId !== first.id || question.secondId !== second.id ||
      known(question.separation ?? '0',units.quantity)?.cmp(0) !== 0 ||
      known(question.afterMinutes,units.time)?.cmp(0) !== 0 ||
      typeof first.initial !== 'string' || q(first.initial).cmp(0) !== 0) return
  const [a] = first.stages, [b] = second.stages
  if (a.start.kind !== 'time' || known(a.start.minutes, units.time)?.cmp(0) !== 0 ||
      b.start.kind !== 'time' || known(b.start.minutes, units.time)?.cmp(0) !== 0) return
  const lap = known(scene.extent,units.quantity)
  const gap = known(second.initial,units.quantity)
  const firstSpeed = known(a.rate,units.rate)
  const secondSpeed = known(b.rate,units.rate)
  if (!lap || !gap || gap.cmp(0) <= 0 || gap.cmp(lap) >= 0 || !firstSpeed || !secondSpeed ||
      secondSpeed.cmp(0) <= 0 || firstSpeed.cmp(secondSpeed) <= 0) return
  const mark = scene.landmarks.find(mark => sameScalar(mark.at,second.initial))
  if (!mark && !parameterOf(ctx,second.initial)?.given) return
  const distance = ctx.amount(second.initial,units.quantity,false,mark && {kind:'landmark',markId:mark.id,field:'coordinate'})
  const facts = [
    lapDescription(ctx),
    say('{{0}} и {{1}} стартуют одновременно и движутся в одном направлении. В момент старта {{1}} находится на {{2}} впереди по ходу движения.',
      '{{0}} and {{1}} start at the same time and travel in the same direction. At the start, {{1}} is {{2}} ahead along the track.',
      person(ctx,first,true),person(ctx,second,false),distance),
    say('{{0}} движется со скоростью {{2}}, а {{1}} — со скоростью {{3}}.',
      '{{0}} travels at {{2}} and {{1}} at {{3}}.',person(ctx,first,true),person(ctx,second,false),
      ctx.stageRate(first,a,true),ctx.stageRate(second,b,true)),
  ]
  const definitions: [Parameter,Relation][] = []
  const fraction = ringLeadBound(lesson,second.initial)
  if (fraction && positiveDomain(fraction.parameter,'1') && isolatedDefinition(ctx,fraction.parameter,fraction.relation))
    definitions.push([fraction.parameter,fraction.relation])
  for (const relation of lesson.relations ?? []) {
    if (unitConversion(relation.unit,units.rate)?.cmp(1) !== 0) continue
    for (const [variable,difference] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      if (!sameScalar(difference,{op:'sub',left:a.rate,right:b.rate})) continue
      const advantage = parameterOf(ctx,variable)
      if (advantage && positiveDomain(advantage) && isolatedDefinition(ctx,advantage,relation))
        definitions.push([advantage,relation])
    }
  }
  return withRemainingPremises(ctx,[join(facts,' ')],[scene.extent,second.initial,a.rate,b.rate],definitions)
}

function observedOvertakes(ctx: StoryContext, early: Actor, late: Actor): StatementStory | undefined {
  const {lesson,units,known} = ctx
  const {scene,question} = lesson
  if (question.kind !== 'parameter') return
  const target = parameterOf(ctx,late.stages[0].rate)
  if (!target || target.given || question.paramId !== target.id || unitConversion(target.unit,units.rate)?.cmp(1) !== 0) return
  const staged = [...ringOvertakeSources(lesson,early,late)]
  const candidates = !staged.length && usesWorkAndRouteStoryWording() ? [...compactRingOvertakeSources(lesson,early,late)] : staged
  const [terms,...more] = candidates
  if (!terms || more.length || terms.relation.label ||
      known(terms.firstStart,units.time)?.cmp(0) !== 0 || known(scene.extent,units.quantity)?.cmp(0) !== 1) return
  const definitions: [Parameter,Relation][] = []
  if (staged[0]) {
    const {parameter,relation} = staged[0].lead
    if (!positiveDomain(parameter,'1') || !isolatedDefinition(ctx,parameter,relation)) return
    definitions.push([parameter,relation])
  }
  const clocks = [terms.delay,terms.firstPass,terms.nextPass]
  if (clocks.some(clock => !parameterOf(ctx,clock)?.given || known(clock,units.time)?.cmp(0) !== 1)) return
  if (known(terms.firstPass,units.time)!.cmp(known(terms.nextPass,units.time)!) >= 0) return
  const [delay,first,next] = clocks.map(clock => ctx.amount(clock,units.time))
  const facts = [
    lapDescription(ctx),
    say('{{0}} начинает движение. Через {{2}} оттуда же в том же направлении стартует {{1}}. К этому моменту первый участник ещё не завершил круг.',
      '{{0}} sets off. After {{2}}, {{1}} sets off from the same point in the same direction. By then, the first participant has yet to complete a lap.',
      person(ctx,early,true),person(ctx,late,false),delay),
    say('Оба движутся с постоянными скоростями. Второй участник впервые обгоняет первого через {{0}} после своего старта. Следующий обгон происходит ещё через {{1}}.',
      'Both travel at constant speeds. The second participant passes the first {{0}} after setting off. The next pass occurs another {{1}} later.',
      first,next),
  ]
  if (isSimpleQuantitySymbol(target.label)) facts.push(say(
    'Скорость второго участника обозначена через {{0}}.',
    'The second participant’s speed is denoted by {{0}}.',ctx.bind({kind:'parameter',paramId:target.id,field:'label'})))
  return withRemainingPremises(ctx,[join(facts,' ')],[scene.extent,...clocks],definitions,
    {parameter:target,relation:terms.relation})
}

export function ringTrainingStory(ctx: StoryContext): StatementStory | undefined {
  const {scene,observations,eventFacts} = ctx.lesson
  if (scene.environment !== 'ring' || scene.repeatRoute || scene.actors.length !== 2 ||
      observations?.length || eventFacts?.length ||
      scene.actors.some(actor => actor.trialId !== undefined || actor.length !== undefined ||
        actor.stages.length !== 1 || actor.stages[0].graph || actor.stages[0].docked)) return
  const [a,b] = scene.actors
  return pursuit(ctx,a,b) ?? pursuit(ctx,b,a) ?? observedOvertakes(ctx,a,b) ?? observedOvertakes(ctx,b,a)
}
