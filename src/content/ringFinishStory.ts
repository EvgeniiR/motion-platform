import { parameterDomain, parameterIds, sameScalar, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { compactRingFinishSources, lapGainByFinish, stagedRingFinishSources } from '../domain/ringFinishRace'
import { unitConversion } from '../domain/units'
import { isSimpleQuantitySymbol } from './statementNodes'
import { join, localPhrase as say, type StatementStory, type StoryContext } from './statementStory'

/** Express the lap gain and finish gap in their original clocks. */
export function ringFinishStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson,units,known,amount,bind} = ctx
  const {scene,question,relations,parameters,eventFacts} = lesson
  if (scene.environment !== 'ring' || scene.repeatRoute || scene.actors.length !== 2 || question.kind !== 'parameter') return
  const target = parameters.find(p => p.id === question.paramId)
  if (!target || target.given || unitConversion(target.unit,units.rate)?.cmp(1) !== 0) return
  const second = scene.actors.find(actor => actor.stages[0] && sameScalar(actor.stages[0].rate,{param:target.id}))
  const first = scene.actors.find(actor => actor !== second)
  if (!second || !first) return
  const staged = stagedRingFinishSources(lesson,second,first)
  const race = staged ?? (relations ?? []).flatMap(relation => [[relation.left,relation.right],[relation.right,relation.left]]
    .flatMap(([left,right]) => compactRingFinishSources(lesson,relation,target.id,left,right) ?? []))[0]
  if (!race || race.starts.some(start => known(start,units.time)?.cmp(0) !== 0) ||
      race.stopRates.some(rate => known(rate,units.rate)?.cmp(0) !== 0) || known(scene.extent,units.quantity)?.cmp(0) !== 1) return

  const sourceParameter = (value: Scalar) => typeof value === 'object' && 'param' in value
    ? parameters.find(p => p.id === value.param) : undefined
  const clocks = [race.laps,race.passTime,race.gap]
  if (clocks.some(value => !sourceParameter(value)?.given || !sourceParameter(value)?.unit)) return
  const laps = known(race.laps,'1'), pass = known(race.passTime,units.time), gap = known(race.gap,units.time)
  if (!laps || !pass || !gap || !lapGainByFinish(laps,pass,gap)) return
  const remaining = staged && sourceParameter(staged.remaining)
  if (staged && (!remaining || remaining.given)) return

  const firstName = bind({kind:'actor',actorId:first.id},undefined,'opening')
  const secondName = bind({kind:'actor',actorId:second.id},undefined,'subject')
  const facts = [join([
    say('{{0}} и {{1}} стартуют одновременно с одной линии. Они движутся в одном направлении с постоянными скоростями.',
      '{{0}} and {{1}} start together at the same line. Both travel in the same direction at constant speeds.',firstName,secondName),
    say('Длина круга — {{0}}. Число кругов у каждого участника — {{1}}.',
      'Each completes {{1}} laps of {{0}}.',bind({kind:'scene',field:'extent'}),amount(race.laps,'1')),
    say('Через {{0}} после общего старта первый участник опережает второго ровно на круг. Второй финиширует на {{1}} позже первого.',
      '{{0}} after the common start, the first participant gains exactly one lap on the second. The second finishes {{1}} after the first.',
      amount(race.passTime,units.time),amount(race.gap,units.time)),
  ],' ')]
  if (isSimpleQuantitySymbol(target.label)) facts.push(say(
    'Скорость второго участника обозначена через {{0}}.', 'The second participant’s speed is denoted by {{0}}.', bind({kind:'parameter',paramId:target.id,field:'label'})))

  const shown = new Set([scene.extent,...clocks].flatMap(parameterIds))
  const lapCount = sourceParameter(race.laps)
  const bounds = join(parameters.filter(p => {
    const domain = parameterDomain(p)
    if (!domain || domain.min === undefined || domain.max !== undefined) return Boolean(domain)
    const min = q(domain.min)
    if (p === lapCount && domain.integer && !domain.minExclusive && min.cmp(2) <= 0) return false
    if (domain.integer || min.cmp(0) !== 0) return true
    return !(p === target || (p === remaining && !domain.minExclusive) || shown.has(p.id) && p.given)
  }).map(ctx.domainText),' ')
  const extraRelations = join((relations ?? []).filter(relation => relation.label || !race.relations.includes(relation))
    .map(relation => bind({kind:'relation',relationId:relation.id})),' ')
  const extraEvents = join((eventFacts ?? []).filter(event => event !== staged?.event)
    .map(event => bind({kind:'eventFact',factId:event.id})),' ')
  return {facts:[...facts,bounds,extraRelations,extraEvents],includesBounds:true,includesRelations:true,includesEventFacts:true}
}
