import { DomainError } from '../domain/errors'
import { parameterDomain, sameScalar, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { Contradiction, project, Unproved } from '../solver/facts'
import { measuredVesselPassage } from '../solver/relativeVessels'
import { exercises } from './exercises'
import { exercisePremiseShape } from './exercises/premiseShape'
import { join, localPhrase as say, type StatementStory, type StoryContext } from './statementStory'

function parameterSource(value?: Scalar): value is Extract<Scalar,{param:string}> {
  return typeof value === 'object' && 'param' in value
}

function cargoPass(ctx: StoryContext): StatementStory | undefined {
  const {lesson, units, bind, amount} = ctx
  const {scene} = lesson
  if (scene.actors.length !== 2 || scene.landmarks.length || lesson.observations?.length) return
  try {
    const passage = measuredVesselPassage(project(lesson))
    if (!passage || !passage.strictlyMoving || passage.before.cmp(0) !== 1 || passage.after.cmp(0) !== 1) return
    const {fast, lead, opening, closing, time} = passage
    const sources = [fast.actor.length, lead.actor.length, opening, closing, time]
    if (!sources.every(parameterSource)) return
    const [fastLength, leadLength, before, after, elapsed] = sources
    const first = ctx.actorName(lead.actor), second = ctx.actorName(fast.actor)
    const setup = say('Суда «{{0}}» и «{{1}}» идут в одном направлении с постоянными скоростями.',
      'The vessels “{{0}}” and “{{1}}” travel in the same direction at constant speeds.', first,second)
    const lengths = say('Длина судна «{{0}}» — {{2}}, а судна «{{1}}» — {{3}}.',
      'The vessel “{{0}}” is {{2}} long, and “{{1}}” is {{3}} long.',
      first,second,amount(leadLength,units.quantity),amount(fastLength,units.quantity))
    const clearances = say('Сначала нос судна «{{1}}» находится на {{2}} позади кормы судна «{{0}}». Через {{3}} корма судна «{{1}}» находится на {{4}} впереди носа судна «{{0}}».',
      'At first, the bow of “{{1}}” is {{2}} behind the stern of “{{0}}”. After {{3}}, the stern of “{{1}}” is {{4}} ahead of the bow of “{{0}}”.',
      first,second,amount(before,units.quantity),amount(elapsed,units.time),amount(after,units.quantity))
    const otherMeasurements = (lesson.eventFacts ?? []).filter(fact => {
      if (fact.kind !== 'elapsed' || !sameScalar(fact.minutes,time)) return true
      return !scene.actors.some(actor => {
        const [start,...later] = actor.stages
        return start.id === fact.fromStageId && later.some(stage =>
          stage.id === fact.toStageId && stage.start.kind === 'time' && sameScalar(stage.start.minutes,time))
      })
    })
    const knownPositive = new Set([
      ...sources.map(source => source.param),passage.leaderRateId,...passage.intermediateIds,passage.target,
    ])
    const bounds = lesson.parameters.filter(parameter => {
      const domain = parameterDomain(parameter)
      return !knownPositive.has(parameter.id) || domain?.min === undefined || q(domain.min).cmp(0) !== 0 ||
        domain.max !== undefined || domain.integer
    })
    const otherRelations = (lesson.relations ?? []).filter(relation => relation.label || !passage.relations.has(relation.id))
    return {
      facts: [
        join([setup,lengths], ' '), clearances,
        join(otherMeasurements.map(fact => bind({kind:'eventFact',factId:fact.id})), ' '),
        join(bounds.map(ctx.domainText), ' '),
        join(otherRelations.map(relation => bind({kind:'relation',relationId:relation.id})), ' '),
      ],
      includesEventFacts:true, includesBounds:true, includesRelations:true,
    }
  } catch (error) {
    if (!(error instanceof Contradiction || error instanceof Unproved || error instanceof DomainError || error instanceof RangeError)) throw error
  }
}

const checkedTransportShapes = new Set(exercises.flatMap(exercise => {
  const evidence = exercise.statementEvidence
  return exercise.setting === 'sea-air' && typeof evidence === 'object' && evidence.kind === 'mixed-transport-return' &&
    evidence.outward === 'yacht' && evidence.return === 'airplane' ? [exercisePremiseShape(exercise.lesson)] : []
}))

function mixedReturn(ctx: StoryContext): StatementStory | undefined {
  const {lesson} = ctx
  if (lesson.scene.actors.length !== 1 || lesson.scene.actors[0].glyph !== 'marker' || lesson.scene.actors[0].trialId !== undefined ||
      lesson.question.kind !== 'parameter' || !checkedTransportShapes.has(exercisePremiseShape(lesson))) return
  const [traveller] = lesson.scene.actors
  const [outward, back] = traveller.stages
  if (ctx.known(outward.rate,ctx.units.rate)?.cmp(0) !== 1 || ctx.known(back.rate,ctx.units.rate)?.cmp(0) !== -1) return
  const name = ctx.bind({kind:'actor',actorId:traveller.id},undefined,'opening')
  return {facts:[say('{{0}} пересекает море на яхте со скоростью {{1}}. Обратный путь проходит на самолёте со скоростью {{2}}. Расстояния туда и обратно одинаковы.',
    '{{0}} crosses the sea by yacht at {{1}} and returns by plane at {{2}}. The two legs cover the same distance.',
    name,ctx.stageRate(traveller,outward,true),ctx.stageRate(traveller,back,true))],
    includesBounds:true,includesRelations:true}
}

export function marinePassageStory(ctx: StoryContext): StatementStory | undefined {
  if (ctx.lesson.scene.environment !== 'lake' || ctx.lesson.scene.repeatRoute) return
  return cargoPass(ctx) ?? mixedReturn(ctx)
}
