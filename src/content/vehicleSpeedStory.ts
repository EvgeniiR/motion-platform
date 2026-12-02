import { parameterDomain, sameScalar, type Actor, type Parameter, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, unitConversion } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { project } from '../solver/facts'
import { speedProfileHourBoundaries, speedProfileQuestion } from '../solver/speedProfile'
import { brakingModel } from '../solver/travelEquationSetup'
import { graphRunEnd } from './statementNodes'
import { join, localPhrase as say, type StoryContext, type StatementStory } from './statementStory'

type Operation = Extract<Scalar, {op:string}>
const operation = (value: Scalar, op: Operation['op']): value is Operation =>
  typeof value !== 'string' && 'op' in value && value.op === op
const reference = (value: Scalar): value is Extract<Scalar, {param:string}> =>
  typeof value !== 'string' && 'param' in value

function strictPositive(parameter: Parameter) {
  const domain = parameterDomain(parameter)
  return domain?.min !== undefined && q(domain.min).cmp(0) === 0 && domain.minExclusive &&
    domain.max === undefined && !domain.integer
}

function remainingBounds(ctx: StoryContext, implied: ReadonlySet<Parameter>) {
  return join(ctx.lesson.parameters.filter(p => !implied.has(p) || !strictPositive(p)).map(ctx.domainText), ' ')
}

/** Keep the source quantity in its authored units. Explain the two time
 * denominators in the common cases without freezing a converted value. */
function accelerationUnits(ctx: StoryContext, value: Scalar, unit: string, braking: boolean) {
  const sourceId = reference(value) ? value.param : undefined
  const sourceUnit = ctx.lesson.parameters.find(p => p.id === sourceId)?.unit || unit
  const native = displayUnit(sourceUnit, 'en')
  if (native === 'm/s/s') return braking
    ? say(' Это уменьшение скорости в м/с за секунду.', ' It measures how many m/s the car loses each second.')
    : say(' Это прирост скорости в м/с за секунду.', ' It measures how many m/s the car gains each second.')
  if (native === 'km/h/h') return braking
    ? say(' Это уменьшение скорости в км/ч за час.', ' This is the loss of speed in km/h per hour.')
    : say(' Это прирост скорости в км/ч за час.', ' This is the gain in speed in km/h per hour.')
  return ''
}

function chartStory(ctx: StoryContext, actor: Actor): StatementStory | undefined {
  const {scene, question, relations} = ctx.lesson
  if ((question.kind !== 'speedProfile' && question.kind !== 'distance' && question.kind !== 'averageSpeed') ||
      question.actorId !== actor.id || relations?.length || actor.stages.length < 2) return
  const tail = actor.stages.at(-1)!
  const pieces = actor.stages.slice(0,-1)
  if (pieces.some(stage => stage.graph?.quantity !== 'position' || stage.docked) || graphRunEnd(actor.stages,0) !== pieces.length - 1 ||
      tail.graph || tail.docked || tail.start.kind !== 'time' || ctx.known(tail.rate,ctx.units.rate)?.cmp(0) !== 0) return
  const first = pieces[0], last = pieces.at(-1)!.graph!
  if (first.start.kind !== 'time' || ctx.known(first.start.minutes,'min')?.cmp(0) !== 0 ||
      ctx.known(actor.initial,scene.unit)?.cmp(first.graph!.from) !== 0 ||
      ctx.known(tail.start.minutes,'min')?.cmp(last.endMinutes) !== 0) return
  // The attached declared graph supplies its exact vertices on screen and in print.
  const hasNegativeVelocity = pieces.some(stage => q(stage.graph!.from).cmp(0) < 0 || q(stage.graph!.to).cmp(0) < 0)
  if (question.kind !== 'speedProfile') return {facts:[hasNegativeVelocity
    ? say('На графике показана проекция скорости на ось. Отрицательные значения соответствуют движению в обратную сторону.',
      'The graph shows signed velocity. Negative values indicate motion in the opposite direction.')
    : say('На графике показано, как менялась скорость во время движения.', 'The graph shows how speed changed during the journey.')]}
  if (hasNegativeVelocity || q(last.endMinutes).cmp(speedProfileHourBoundaries.at(-1)!) < 0) return
  return {facts:[say('На графике показано, как менялась скорость автомобиля во время поездки.',
    'The graph shows how the car’s speed changed during the journey.')], question:speedProfileQuestion()}
}

function accelerationStory(ctx: StoryContext, actor: Actor, stage: Stage, target: Parameter,
  velocity: NonNullable<ReturnType<typeof velocitySceneUnits>>): StatementStory | undefined {
  const {scene, relations} = ctx.lesson
  if (relations?.length !== 1 || relations[0].label || !unitConversion(target.unit,velocity.distance) ||
      !unitConversion(relations[0].unit,velocity.distance) || ctx.known(actor.initial,velocity.speed)?.cmp(0) !== 0 ||
      ctx.known(stage.rate,velocity.acceleration)?.cmp(0) !== 1) return
  const ask = {param:target.id}
  const {left,right} = relations[0]
  const formula = sameScalar(left,ask) ? right : sameScalar(right,ask) ? left : undefined
  if (formula === undefined || !operation(formula,'div') || !operation(formula.left,'mul') ||
      !sameScalar(formula.left.left,formula.left.right) || !operation(formula.right,'mul')) return
  const finalSpeed = formula.left.left
  const {left:factor,right:acceleration} = formula.right
  if (!(sameScalar(factor,'2') && sameScalar(acceleration,stage.rate) ||
        sameScalar(acceleration,'2') && sameScalar(factor,stage.rate)) ||
      !sameScalar(scene.extent,finalSpeed) || ctx.known(finalSpeed,velocity.speed)?.cmp(0) !== 1) return
  return {includesRelations:true, includesBounds:true, facts:[
    join([say('Автомобиль разгоняется с места с постоянным ускорением a = {{0}}.',
      'A car starts from rest and accelerates at a constant rate a = {{0}}.', ctx.amount(stage.rate,velocity.acceleration)),
    accelerationUnits(ctx,stage.rate,velocity.acceleration,false),
    say(' Скорость v и пройденный путь s связаны формулой v = √(2as). Скорость достигла {{0}}.',
      ' The speed v and distance s satisfy v = √(2as). The car reaches {{0}}.',ctx.amount(finalSpeed,velocity.speed))], ''),
    remainingBounds(ctx,new Set([target])),
  ]}
}

function brakingStory(ctx: StoryContext, target: Parameter): StatementStory | undefined {
  const {lesson} = ctx
  if (!unitConversion(target.unit,'s')) return
  const match = brakingModel(project(lesson),target.id)
  if (!match || !reference(match.endSpeed)) return
  const id = match.endSpeed.param
  const endSpeed = lesson.parameters.find(p => p.id === id)
  if (!endSpeed || endSpeed.given || !strictPositive(endSpeed)) return
  return {includesRelations:true, includesBounds:true, facts:[
    join([say('Автомобиль движется со скоростью v₀ = {{0}} и начинает равномерно тормозить. Модуль ускорения a = {{1}}.',
      'A car brakes at a constant rate from an initial speed v₀ = {{0}}. The magnitude of its deceleration is a = {{1}}.',
      ctx.amount(match.initial,'m/s'),ctx.amount(match.deceleration,'m/s/s')),
    accelerationUnits(ctx,match.deceleration,'m/s/s',true),
    say(' До остановки путь s за время t задаётся формулой s = v₀t − at²/2. К некоторому моменту до остановки автомобиль проехал {{0}}.',
      ' Before the car stops, its distance s after time t is given by s = v₀t − at²/2. At a point before stopping, the car has travelled {{0}}.',
      ctx.amount(match.distance,match.distanceUnit))], ''),
    remainingBounds(ctx,new Set([target,endSpeed])),
  ]}
}

/** Interpret a velocity ordinate as a vehicle's speed instead of spatial position. */
export function vehicleSpeedStory(ctx: StoryContext): StatementStory | undefined {
  const {scene, question, parameters, eventFacts, observations, workComparison} = ctx.lesson
  if (scene.environment !== 'road' || scene.actors.length !== 1 || scene.landmarks.length || scene.repeatRoute ||
      eventFacts?.length || workComparison) return
  const velocity = velocitySceneUnits(scene)
  if (!velocity) return
  const [actor] = scene.actors
  if (actor.trialId !== undefined) return
  if (question.kind === 'speedProfile' || question.kind === 'distance' || question.kind === 'averageSpeed') return chartStory(ctx,actor)
  if (question.kind !== 'parameter' || observations?.length || actor.stages.length !== 1) return
  const [stage] = actor.stages
  if (stage.graph || stage.docked || stage.start.kind !== 'time' || ctx.known(stage.start.minutes,'min')?.cmp(0) !== 0) return
  const target = parameters.find(p => p.id === question.paramId)
  if (!target || target.given) return
  return accelerationStory(ctx,actor,stage,target,velocity) ?? brakingStory(ctx,target)
}
