import { parameterDomain, sameScalar, type Actor, type EventFact, type Landmark, type Relation, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { appLocale } from '../i18n/locale'
import { isSimpleQuantitySymbol, statementDirection } from './statementNodes'
import { join, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'

type Ref = Extract<Scalar, {param: string}>
type Elapsed = Extract<EventFact,{kind:'elapsed'}>
type Op = Extract<Scalar,{op:string}>
type Departure = Stage & {start:{kind:'time'; minutes:Scalar}}
type LandmarkForm = 'fromPlace'|'towardsPlace'|'atPlace'|'ofPlace'

const ref = (value: Scalar): value is Ref => typeof value === 'object' && 'param' in value
const zero = (value: Scalar) => typeof value === 'string' && q(value).cmp(0) === 0
const expr = (op: Op['op'], left: Scalar, right: Scalar): Scalar => ({op,left,right})

function positiveSource(ctx: StoryContext, value: Scalar, unit: string): value is Ref {
  if (!ref(value)) return false
  const source = ctx.lesson.parameters.find(p => p.id === value.param)
  return !!source?.given && !!unitConversion(source.unit,unit) && ctx.known(value,unit)?.cmp(0) === 1
}

function location(ctx: StoryContext, mark: Landmark, form: LandmarkForm): Phrase {
  return ctx.bind({kind:'landmark',markId:mark.id,field:'name'},undefined,form)
}

function name(ctx: StoryContext, actor: Actor, opening = false): Phrase {
  return ctx.bind({kind:'actor',actorId:actor.id},undefined,opening ? 'opening' : 'subject')
}

function reached(ctx: StoryContext, actor: Actor, stage?: Stage): Landmark | undefined {
  const start = stage?.start
  return start?.kind === 'reaches' && start.actorId === actor.id
    ? ctx.lesson.scene.landmarks.find(mark => mark.id === start.markId) : undefined
}

function timedDeparture(actor: Actor): Departure | undefined {
  const stage = actor.stages[0]
  if (stage?.start.kind === 'time') return {...stage,start:stage.start}
}

function elapsed(ctx: StoryContext, from: Stage, to: Stage): Elapsed | undefined {
  return ctx.lesson.eventFacts?.find((fact): fact is Elapsed =>
    fact.kind === 'elapsed' && fact.fromStageId === from.id && fact.toStageId === to.id)
}

function together(ctx: StoryContext, first: Stage, second: Stage): Elapsed | undefined {
  return ctx.lesson.eventFacts?.find((fact): fact is Elapsed => fact.kind === 'elapsed' && zero(fact.minutes) &&
    (fact.fromStageId === first.id && fact.toStageId === second.id ||
      fact.fromStageId === second.id && fact.toStageId === first.id))
}

function timeEquation(ctx: StoryContext, left: Scalar, right: Scalar): Relation | undefined {
  return ctx.lesson.relations?.find(relation => !!unitConversion(relation.unit,'h') &&
    (sameScalar(relation.left,left) && sameScalar(relation.right,right) ||
      sameScalar(relation.right,left) && sameScalar(relation.left,right)))
}

function separationAfterDrawingLevel(ctx: StoryContext, first: Actor, second: Actor, requested: Ref): StatementStory | undefined {
  const {scene, relations, eventFacts, parameters} = ctx.lesson
  if (scene.landmarks.length || eventFacts?.length || relations?.length !== 1 ||
      first.stages.length !== 1 || second.stages.length !== 1 || first.glyph !== 'car' || second.glyph !== 'car' ||
      !ctx.equals(first.initial,second.initial,ctx.units.quantity)) return
  const a = timedDeparture(first), b = timedDeparture(second)
  if (!a || !b || !zero(a.start.minutes) || !zero(b.start.minutes) ||
      !positiveSource(ctx,a.rate,ctx.units.rate) || !positiveSource(ctx,b.rate,ctx.units.rate)) return
  const relation = relations[0]
  const target = parameters.find(p => p.id === requested.param)!
  if (unitConversion(relation.unit,ctx.units.quantity)?.cmp(1) !== 0 ||
      unitConversion(target.unit,ctx.units.quantity)?.cmp(1) !== 0) return
  const formula = sameScalar(relation.left,requested) ? relation.right
    : sameScalar(relation.right,requested) ? relation.left : undefined
  if (typeof formula !== 'object' || !('op' in formula) || formula.op !== 'mul' ||
      !positiveSource(ctx,formula.right,ctx.units.time)) return
  const [faster, slower] = ctx.known(a.rate,ctx.units.rate)!.cmp(ctx.known(b.rate,ctx.units.rate)!) === 1
    ? [a,b] : [b,a]
  if (ctx.equals(a.rate,b.rate,ctx.units.rate) || !sameScalar(formula.left,expr('sub',faster.rate,slower.rate))) return
  return condition(ctx,[
    say('В начальный момент два автомобиля находятся рядом. Они едут по прямой дороге в одном направлении и сохраняют свои скорости.',
      'Two cars are side by side at the start of the interval. They travel along a straight road in the same direction at constant speeds.'),
    say('{{0}} едет со скоростью {{1}}, а {{2}} — со скоростью {{3}}.',
      '{{0}} travels at {{1}}, and {{2}} travels at {{3}}.',
      name(ctx,first,true),ctx.stageRate(first,a,true),name(ctx,second),ctx.stageRate(second,b,true)),
    say('От начала отсчёта проходит {{0}}.',
      'The elapsed time is {{0}}.',ctx.amount(formula.right,ctx.units.time)),
  ],[a.rate,b.rate,formula.right,requested],[],[relation])
}

function oneMark(ctx: StoryContext, coordinate: Scalar): Landmark | undefined {
  const marks = ctx.lesson.scene.landmarks.filter(mark => sameScalar(mark.at,coordinate))
  if (marks.length === 1) return marks[0]
}

function roadLength(ctx: StoryContext, start: Landmark, finish: Landmark): Phrase {
  const length = ctx.amount(finish.at,ctx.units.quantity,false,
    ref(finish.at) ? undefined : {kind:'landmark',markId:finish.id,field:'coordinate'})
  return say('От {{0}} до {{1}} по дороге {{2}}.',
    'The road from {{0}} to {{1}} is {{2}} long.',
    location(ctx,start,'ofPlace'),location(ctx,finish,'ofPlace'),length)
}

function condition(ctx: StoryContext, facts: Phrase[], physical: Scalar[], usedFacts: EventFact[] = [], usedRelations: Relation[] = []): StatementStory {
  const ids = new Set(physical.filter(ref).map(p => p.param))
  const bounds = ctx.lesson.parameters.filter(p => {
    if (!ids.has(p.id)) return true
    const domain = parameterDomain(p)
    return domain?.min === undefined || !zero(domain.min) || domain.max !== undefined || domain.integer
  }).map(ctx.domainText)
  const observations = (ctx.lesson.eventFacts ?? []).filter(fact => !usedFacts.includes(fact)).map(fact =>
    ctx.bind({kind:'eventFact',factId:fact.id}))
  const equalities = (ctx.lesson.relations ?? []).filter(relation => relation.label || !usedRelations.includes(relation)).map(relation =>
    ctx.bind({kind:'relation',relationId:relation.id}))
  return {facts:[join(facts,' '),join(observations,' '),join(bounds,' '),join(equalities,' ')],
    includesBounds:true, includesEventFacts:true, includesRelations:true}
}

function walkingReturn(ctx: StoryContext): StatementStory | undefined {
  const {question,scene} = ctx.lesson
  if (question.kind !== 'catch' || question.answerQuantity !== 'position' || scene.actors.length !== 2) return
  const first = scene.actors.find(actor => actor.id === question.firstId)
  const second = scene.actors.find(actor => actor.id === question.secondId)
  if (!first || !second || first === second || first.stages.length !== 2 ||
      ![3,4].includes(second.stages.length) || !zero(first.initial) || !zero(second.initial)) return
  const out = timedDeparture(first), next = timedDeparture(second)
  if (!out || !next || !zero(out.start.minutes) || !zero(next.start.minutes) || question.afterStageId !== out.id) return
  const far = reached(ctx,first,first.stages[1])
  const home = reached(ctx,second,second.stages.at(-1))
  const turningPoint = reached(ctx,second,second.stages[1])
  if (!far || far !== turningPoint || !home || !zero(home.at) ||
      ctx.known(far.at,ctx.units.quantity)?.cmp(0) !== 1 || !zero(first.stages[1].rate) ||
      !zero(second.stages.at(-1)!.rate)) return
  const v1 = ctx.known(out.rate,ctx.units.rate), v2 = ctx.known(next.rate,ctx.units.rate)
  if (!v1 || !v2 || v1.cmp(0) !== 1 || v2.cmp(v1) !== 1) return
  const wait = second.stages.length === 4 ? second.stages[1] : undefined
  const back = second.stages.at(-2)!
  if (!sameScalar(back.rate,expr('sub','0',next.rate)) && !oppositeLiteralRates(next.rate,back.rate)) return
  const pause = wait && back.start.kind === 'afterPrevious' && back.start.minutes
  if (wait && (!zero(wait.rate) || !pause || !positiveSource(ctx,pause,ctx.units.time))) return

  const facts = [
    roadLength(ctx,home,far),
    say('{{0}} и {{1}} одновременно отправляются по этой дороге {{2}}.',
      '{{0}} and {{1}} set off together on this road {{2}}.',
      name(ctx,first,true),name(ctx,second),location(ctx,home,'fromPlace')),
    say('Первый движется со скоростью {{0}}, второй — со скоростью {{1}}.',
      'The first travels at {{0}} and the second at {{1}}.',
      ctx.stageRate(first,out,true),ctx.stageRate(second,next,true)),
    say('Первый заканчивает путь в конце дороги.', 'The first stops at the far end.'),
    pause ? say('Второй останавливается там на {{0}}, затем возвращается к месту старта с прежней скоростью.',
      'The second stops there for {{0}}, then returns to the starting point at the same speed.',
      ctx.amount(pause,ctx.units.time))
      : say('Второй сразу поворачивает там обратно и возвращается к месту старта с прежней скоростью.',
        'The second immediately turns back there and returns to the starting point at the same speed.'),
    say('Координату отсчитывают от места старта в сторону разворота.',
      'Measure position from the starting point towards the turning point.'),
  ]
  return condition(ctx,facts,[far.at,out.rate,next.rate,...(pause ? [pause] : [])])
}

function oppositeLiteralRates(out: Scalar, back: Scalar): boolean {
  return typeof out === 'string' && typeof back === 'string' && q(out).add(back).cmp(0) === 0
}

function opposingMeeting(ctx: StoryContext, first: Actor, second: Actor, requested: Ref): StatementStory | undefined {
  const a = timedDeparture(first), b = timedDeparture(second)
  const [,arrivalA] = first.stages, [,arrivalB] = second.stages
  if (!a || !b || first.stages.length !== 2 || second.stages.length !== 2 || !zero(first.initial) ||
      !zero(a.start.minutes) || !zero(arrivalA.rate) || !zero(arrivalB.rate)) return
  const homeA = oneMark(ctx,first.initial), homeB = oneMark(ctx,second.initial)
  const contact = reached(ctx,first,arrivalA)
  const distance = homeB?.at
  if (!homeA || !homeB || !contact || contact !== reached(ctx,second,arrivalB) ||
      !distance || !positiveSource(ctx,distance,ctx.units.quantity)) return

  const label = ctx.lesson.parameters.find(p => p.id === requested.param)!
  const delay = b.start.minutes
  if (positiveSource(ctx,delay,ctx.units.time) && sameScalar(contact.at,requested) &&
      unitConversion(label.unit,ctx.units.quantity) && positiveSource(ctx,a.rate,ctx.units.rate) &&
      typeof b.rate === 'object' && 'op' in b.rate && b.rate.op === 'sub' && zero(b.rate.left) &&
      positiveSource(ctx,b.rate.right,ctx.units.rate)) {
    const simultaneous = together(ctx,arrivalA,arrivalB)
    const tripA = ctx.known(expr('div',distance,a.rate),ctx.units.time)!
    if (!simultaneous || tripA.cmp(ctx.known(delay,ctx.units.time)!) <= 0) return
    return condition(ctx,[
      roadLength(ctx,homeA,homeB),
      say('{{0}} выезжает {{1}} {{2}} со скоростью {{3}}.',
        '{{0}} sets off {{1}} {{2}} at {{3}}.',name(ctx,first,true),
        location(ctx,homeA,'fromPlace'),location(ctx,homeB,'towardsPlace'),ctx.stageRate(first,a,true)),
      say('Через {{0}} {{1}} выезжает {{2}} навстречу со скоростью {{3}}.',
        '{{0}} later, {{1}} sets off {{2}} towards the first traveller at {{3}}.',
        ctx.amount(delay,ctx.units.time),name(ctx,second),location(ctx,homeB,'fromPlace'),ctx.stageRate(second,b,true)),
      say('Оба едут с постоянной скоростью до встречи.', 'Both keep a constant speed until they meet.'),
      isSimpleQuantitySymbol(label.label) ? say('{{0}} — расстояние {{1}} до встречи.',
        '{{0}} is the distance {{1}} to the meeting point.',
        ctx.bind({kind:'parameter',paramId:label.id,field:'label'}),location(ctx,homeA,'fromPlace')) : '',
    ], [distance,a.rate,b.rate.right,delay,requested], [simultaneous])
  }
  if (!zero(delay) || !sameScalar(a.rate,requested) || !unitConversion(label.unit,ctx.units.rate)) return
  const duration = elapsed(ctx,a,arrivalA)
  const approach = ctx.lesson.eventFacts?.find(fact => fact.kind === 'distanceAtStage' &&
    fact.stageId === arrivalA.id && fact.actorId === second.id)
  if (!duration || !approach || approach.kind !== 'distanceAtStage' ||
      !positiveSource(ctx,duration.minutes,ctx.units.time) || !positiveSource(ctx,approach.distance,ctx.units.quantity) ||
      ctx.known(approach.distance,ctx.units.quantity)!.cmp(ctx.known(distance,ctx.units.quantity)!) >= 0 ||
      !sameScalar(contact.at,expr('sub',distance,approach.distance)) ||
      !sameScalar(b.rate,expr('sub','0',expr('div',approach.distance,duration.minutes)))) return
  return condition(ctx,[
    roadLength(ctx,homeA,homeB),
    say('{{0}} выезжает {{2}}, а {{1}} — {{3}}. Они отправляются одновременно и едут навстречу друг другу с постоянными скоростями.',
      '{{0}} sets off {{2}} at the same time as {{1}} sets off {{3}}. They travel towards each other at constant speeds.',
      name(ctx,first,true),name(ctx,second),location(ctx,homeA,'fromPlace'),location(ctx,homeB,'fromPlace')),
    say('Через {{0}} после выезда они встречаются. От {{1}} до места встречи {{2}}.',
      'They meet {{0}} after setting off. The meeting point is {{2}} from {{1}}.',
      ctx.amount(duration.minutes,ctx.units.time),location(ctx,homeB,'ofPlace'),ctx.amount(approach.distance,ctx.units.quantity)),
    isSimpleQuantitySymbol(label.label) ? say('{{0}} — скорость того, кто выехал {{1}}.',
      '{{0}} is the speed of the traveller who set off {{1}}.',
      ctx.bind({kind:'parameter',paramId:label.id,field:'label'}),location(ctx,homeA,'fromPlace')) : '',
  ], [distance,duration.minutes,approach.distance,requested], [duration,approach])
}

function returningCourier(ctx: StoryContext, through: Actor, courier: Actor, requested: Ref): StatementStory | undefined {
  if (through.stages.length !== 3 || courier.stages.length !== 3 || !zero(through.initial) || !zero(courier.initial)) return
  const a = timedDeparture(through), b = timedDeparture(courier)
  const [,meetA,endA] = through.stages, [,meetB,endB] = courier.stages
  if (!a || !b || !zero(a.start.minutes) || !zero(endA.rate) || !zero(endB.rate) ||
      !sameScalar(a.rate,meetA.rate) || !sameScalar(meetB.rate,expr('sub','0',b.rate))) return
  const home = reached(ctx,courier,endB), far = reached(ctx,through,endA)
  const contact = reached(ctx,through,meetA)
  if (!home || !far || !contact || !zero(home.at) || !sameScalar(contact.at,requested) ||
      contact !== reached(ctx,courier,meetB) || !positiveSource(ctx,far.at,ctx.units.quantity) ||
      !positiveSource(ctx,b.rate,ctx.units.rate) || !positiveSource(ctx,b.start.minutes,ctx.units.time)) return
  const meeting = together(ctx,meetA,meetB)
  const arrival = together(ctx,endA,endB)
  if (!meeting || !arrival) return
  const ride = expr('div',requested,b.rate)
  const toCatch = expr('add',b.start.minutes,ride)
  if (!sameScalar(a.rate,expr('div',requested,toCatch))) return
  const fullDuration = expr('div',far.at,a.rate), roundTrip = expr('add',toCatch,ride)
  const equality = timeEquation(ctx,fullDuration,roundTrip)
  if (!equality) return
  const label = ctx.lesson.parameters.find(p => p.id === requested.param)!
  if (!unitConversion(label.unit,ctx.units.quantity)) return
  const arrivalPlace = appLocale() === 'ru' ? 'towardsPlace' : 'atPlace'
  return condition(ctx,[
    roadLength(ctx,home,far),
    say('{{0}} выезжает {{1}} {{2}} и едет с постоянной скоростью.',
      '{{0}} sets off {{1}} {{2}} and travels at a constant speed.',
      name(ctx,through,true),location(ctx,home,'fromPlace'),location(ctx,far,'towardsPlace')),
    say('Через {{0}} {{1}} выезжает {{2}} следом со скоростью {{3}}.',
      '{{0}} later, {{1}} follows at {{3}}, leaving {{2}}.',
      ctx.amount(b.start.minutes,ctx.units.time),name(ctx,courier),location(ctx,home,'fromPlace'),ctx.stageRate(courier,b,true)),
    say('При встрече {{0}} поворачивает обратно и возвращается с прежней скоростью.',
      'As soon as they meet, {{0}} turns back and returns at the same speed.',name(ctx,courier)),
    say('{{0}} возвращается к месту старта в тот же момент, когда {{1}} прибывает {{2}}.',
      '{{0}} gets back to the starting point at the same time as {{1}} arrives {{2}}.',
      name(ctx,courier,true),name(ctx,through),location(ctx,far,arrivalPlace)),
    isSimpleQuantitySymbol(label.label) ? say('{{0}} — расстояние от места старта до встречи.',
      '{{0}} is the distance from the starting point to the meeting point.',
      ctx.bind({kind:'parameter',paramId:label.id,field:'label'})) : '',
  ], [far.at,b.rate,b.start.minutes,requested], [meeting,arrival], [equality])
}

/** Match a measured overtake to both participants' visits to one landmark. */
function measuredOvertake(ctx: StoryContext, rider: Actor, overtaker: Actor, event: Stage, speed: Ref, lead: Scalar) {
  const crossing = reached(ctx,overtaker,event)
  const otherEvent = rider.stages[1]
  if (!crossing || crossing !== reached(ctx,rider,otherEvent)) return
  const observation = together(ctx,event,otherEvent)
  const {at} = crossing
  if (!observation || typeof at !== 'object' || !('op' in at) || at.op !== 'mul' || !sameScalar(at.left,speed) ||
      !ref(at.right) || statementDirection(ctx.lesson,at.right,ctx.units.time) !== 1) return
  const time = at.right
  const duration = ctx.lesson.parameters.find(p => p.id === time.param)
  if (!duration || duration.given || !unitConversion(duration.unit,ctx.units.time)) return
  const otherSpeed = rider.stages[0].rate
  const untilOvertake = expr('div',expr('mul',otherSpeed,lead),expr('sub',speed,otherSpeed))
  const equality = timeEquation(ctx,time,untilOvertake)
  if (equality) return {observation,equality,duration:time,untilOvertake}
}

function twoOvertakes(ctx: StoryContext, speed: Ref): StatementStory | undefined {
  const {scene,parameters} = ctx.lesson
  const third = scene.actors.find(actor => actor.stages.length === 3 && sameScalar(actor.stages[0].rate,speed))
  if (!third || scene.actors.some(actor => !zero(actor.initial) ||
      actor.stages.some(stage => !sameScalar(stage.rate,actor.stages[0].rate)))) return
  const leaders = scene.actors.filter(actor => actor !== third)
  const first = leaders.find(actor => {
    const stage = timedDeparture(actor)
    return stage && zero(stage.start.minutes)
  })
  const second = leaders.find(actor => actor !== first)
  if (!first || !second || first.stages.length !== 2 || second.stages.length !== 2 ||
      new Set(scene.actors.map(actor => actor.name)).size !== 3) return
  const one = timedDeparture(first), two = timedDeparture(second), three = timedDeparture(third)
  const home = oneMark(ctx,first.initial)
  if (!one || !two || !three || !home || !positiveSource(ctx,one.rate,ctx.units.rate) ||
      !positiveSource(ctx,two.rate,ctx.units.rate) || !positiveSource(ctx,two.start.minutes,ctx.units.time)) return
  const afterFirst = two.start.minutes
  const startOfThird = three.start.minutes
  if (typeof startOfThird !== 'object' || !('op' in startOfThird) || startOfThird.op !== 'add' ||
      !sameScalar(startOfThird.left,afterFirst) || !positiveSource(ctx,startOfThird.right,ctx.units.time)) return
  const afterSecond = startOfThird.right
  const [,earlier,later] = third.stages
  const gap = elapsed(ctx,earlier,later)
  const early = measuredOvertake(ctx,second,third,earlier,speed,afterSecond)
  const late = measuredOvertake(ctx,first,third,later,speed,startOfThird)
  if (!gap || !early || !late || sameScalar(early.duration,late.duration) ||
      !positiveSource(ctx,gap.minutes,ctx.units.time)) return
  const difference = timeEquation(ctx,expr('sub',late.untilOvertake,early.untilOvertake),gap.minutes)
  const target = parameters.find(parameter => parameter.id === speed.param)!
  if (!difference || !unitConversion(target.unit,ctx.units.rate)) return
  return condition(ctx,[
    say('Все трое выезжают {{0}} в одном направлении и едут с постоянными скоростями.',
      'All three set off {{0}} in the same direction and travel at constant speeds.',location(ctx,home,'fromPlace')),
    say('Сначала выезжает {{0}} со скоростью {{1}}. Через {{2}} отправляется {{3}} со скоростью {{4}}.',
      '{{0}} leaves first at {{1}}. {{2}} later, {{3}} sets off at {{4}}.',
      name(ctx,first),ctx.stageRate(first,one,true),ctx.amount(afterFirst,ctx.units.time),name(ctx,second),ctx.stageRate(second,two,true)),
    say('Через {{1}} после второго старта выезжает {{0}}. Третий обгоняет второго, а через {{2}} — первого.',
      '{{0}} sets off {{1}} after the second departure, then passes the second traveller and, {{2}} later, the first.',
      name(ctx,third),ctx.amount(afterSecond,ctx.units.time),ctx.amount(gap.minutes,ctx.units.time)),
    isSimpleQuantitySymbol(target.label) ? say('{{0}} — скорость, с которой едет {{1}}.',
      '{{0}} denotes the speed of {{1}}.',ctx.bind({kind:'parameter',paramId:target.id,field:'label'}),name(ctx,third)) : '',
  ], [one.rate,two.rate,afterFirst,afterSecond,gap.minutes,speed,early.duration,late.duration],
  [early.observation,late.observation,gap], [early.equality,late.equality,difference])
}

export function roadContactStory(ctx: StoryContext): StatementStory | undefined {
  const {scene,question} = ctx.lesson
  if (scene.environment !== 'road' || scene.repeatRoute || velocitySceneUnits(scene) || ![2,3].includes(scene.actors.length) ||
      ctx.lesson.observations?.length || scene.actors.some(actor => actor.length !== undefined ||
      actor.current !== undefined || actor.trialId !== scene.actors[0].trialId ||
      actor.stages.some(stage => stage.graph || stage.docked))) return
  if (question.kind === 'catch') return walkingReturn(ctx)
  if (question.kind !== 'parameter') return
  const target = ctx.lesson.parameters.find(p => p.id === question.paramId)
  if (!target || target.given || statementDirection(ctx.lesson,{param:target.id},target.unit) !== 1) return
  const requested = {param:target.id}
  if (scene.actors.length === 3) return twoOvertakes(ctx,requested)
  const [a,b] = scene.actors
  const separation = separationAfterDrawingLevel(ctx,a,b,requested)
  if (separation) return separation
  if (a.name === b.name) return
  return opposingMeeting(ctx,a,b,requested) ?? opposingMeeting(ctx,b,a,requested)
    ?? returningCourier(ctx,a,b,requested) ?? returningCourier(ctx,b,a,requested)
}
