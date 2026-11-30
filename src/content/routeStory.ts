import { usesCurrentStatementWording, usesRevisedStatementWording, usesSceneStoryWording, usesWorkAndRouteStoryWording } from './statementWording'
import { conventionalClockStart } from '../domain/clock'
import { minutesPerPeriod, parameterDomain, sameScalar, type Actor, type Landmark, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { appLocale, tr } from '../i18n/messages'
import { graphRunEnd, isUndisclosedDescription, statementDirection } from './statementNodes'
import { statementSubjectName } from './statementNames'
import { join, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'
import { clockObservationStory } from './clockObservationStory'

function markName(ctx: StoryContext, mark: Landmark): Phrase {
  return ctx.bind({kind:'landmark', markId:mark.id, field:'name'}, undefined, 'place')
}

function subject(ctx: StoryContext, actor: Actor): Phrase {
  return ctx.bind({kind:'actor', actorId:actor.id}, undefined, 'subject')
}

function coordinate(ctx: StoryContext, mark: Landmark): Phrase {
  return ctx.bind({kind:'landmark', markId:mark.id, field:'coordinate'})
}

function startsAtZero(ctx: StoryContext, stage: Stage): boolean {
  return stage.start.kind === 'time' && ctx.known(stage.start.minutes, ctx.units.time)?.cmp(0) === 0
}

function numberedOccurrence(ordinal: number): string {
  const suffix = new Intl.PluralRules('en', {type:'ordinal'}).select(ordinal)
  const ending = suffix === 'one' ? 'st' : suffix === 'two' ? 'nd' : suffix === 'few' ? 'rd' : 'th'
  return tr('{{0}}-й', '{{0}}{{1}}', ordinal, ending)
}

function occurrence(ordinal = 1): string | undefined {
  if (usesWorkAndRouteStoryWording() && Number.isSafeInteger(ordinal) && ordinal > 3)
    return tr('в {{0}} раз', 'for the {{0}} time', numberedOccurrence(ordinal))
  return [
    tr('впервые', 'for the first time'),
    tr('во второй раз', 'for the second time'),
    tr('в третий раз', 'for the third time'),
  ][ordinal - 1]
}

function clock(ctx: StoryContext): StatementStory | undefined {
  const {scene, question} = ctx.lesson
  if (scene.environment !== 'clock' || scene.landmarks.length) return
  const reading = conventionalClockStart(ctx.lesson)
  if (!reading) return
  if (question.kind !== 'firstCoincidence')
    return usesWorkAndRouteStoryWording() ? clockObservationStory(ctx, reading) : undefined
  const nth = occurrence(question.ordinal)
  if (!nth || question.firstId === question.secondId || !scene.actors.every(hand =>
    [question.firstId, question.secondId].includes(hand.id) && hand.name === (hand.glyph === 'hourHand'
      ? tr('Часовая стрелка', 'Hour hand') : tr('Минутная стрелка', 'Minute hand')))) return
  const time = ctx.bind({kind:'clockStart'}, reading)
  const appliesFromStart = ctx.known(question.afterMinutes, ctx.units.time)?.cmp(0) === 0
  if (!appliesFromStart) return
  const angle = question.separation
  const angleValue = angle === undefined ? undefined : ctx.known(angle,ctx.units.quantity)
  const askingAngle = angle !== undefined && angleValue?.cmp(0) !== 0
  const quarter = angleValue && ctx.known(scene.extent,ctx.units.quantity)?.cmp(angleValue.mul(4)) === 0
  const excludeStart = usesWorkAndRouteStoryWording() && reading === '12:00'
    ? say(' Начальное совпадение в {{0}} не учитывайте.', ' Exclude the initial coincidence at {{0}}.', time) : ''
  return {
    facts:[say('На часах {{0}}.', 'The clock shows {{0}}.', time)],
    question:quarter
      ? say('Через сколько минут стрелки {{1}} образуют прямой угол? Начальный момент {{0}} не учитывайте.',
        'How many minutes later will the hands form a right angle {{1}}? Exclude the initial position at {{0}}.', time,nth)
      : askingAngle
      ? say('Через сколько минут стрелки {{1}} образуют меньший угол, равный {{2}}? Начальное положение в {{0}} не учитывайте.',
        'How many minutes later will the smaller angle between the hands be {{2}} {{1}}? Exclude the initial position at {{0}}.',
        time, nth, ctx.amount(angle, ctx.units.quantity))
      : say('Через сколько минут часовая и минутная стрелки {{0}} совпадут?{{1}}',
        'How many minutes later will the hour and minute hands coincide {{0}}?{{1}}', nth, excludeStart),
  }
}

function ring(ctx: StoryContext): StatementStory | undefined {
  const {scene, question} = ctx.lesson
  if (scene.environment !== 'ring' || question.kind !== 'firstCoincidence' || scene.actors.length !== 2 ||
      question.firstId === question.secondId || question.separation !== undefined ||
      !scene.actors.every(a => [question.firstId, question.secondId].includes(a.id) && a.stages.length === 1 && !a.stages[0].docked && startsAtZero(ctx, a.stages[0]))) return
  const [a,b] = scene.actors
  const start = scene.landmarks.find(mark => ctx.equals(mark.at, a.initial, ctx.units.quantity))
  const second = scene.landmarks.find(mark => ctx.equals(mark.at, b.initial, ctx.units.quantity))
  if (!start || !second || scene.landmarks.some(m => m !== start && m !== second)) return
  const facts: Phrase[] = []
  const lap = ctx.amount(scene.extent, ctx.units.quantity, false, {kind:'scene', field:'extent'})
  const speed = (actor: Actor, absolute: boolean) => ctx.stageRate(actor, actor.stages[0], absolute)
  if (start === second) {
    const sa = statementDirection(ctx.lesson, a.stages[0].rate, ctx.units.rate)
    const sb = statementDirection(ctx.lesson, b.stages[0].rate, ctx.units.rate)
    if (!sa || !sb) return
    const runners = a.glyph === 'runner' && b.glyph === 'runner' &&
      (!usesWorkAndRouteStoryWording() || [a,b].every(actor =>
        /^(?:Бегун(?: \d+)?|(?:Первый|Второй) бегун|Runner(?: \d+)?|(?:First|Second) runner)$/iu.test(actor.name)))
    const modernRunner = runners && usesCurrentStatementWording()
    if (modernRunner) facts.push(say('Два бегуна одновременно стартуют у отметки {{1}} и бегут {{2}}. Длина круга — {{0}}.',
      'Two runners set off together from {{1}} and run {{2}} around a circular track. One lap is {{0}}.',
      lap,markName(ctx,start),sa === sb ? tr('в одну сторону','in the same direction') : tr('в противоположные стороны','in opposite directions')),
      say('{{2}} бежит со скоростью {{0}}, а {{3}} — со скоростью {{1}}.',
        '{{2}} runs at {{0}} and {{3}} at {{1}}.',speed(a,true),speed(b,true),ctx.actorName(a),subject(ctx,b)))
    else facts.push(say(runners ? 'Два бегуна одновременно стартуют от отметки {{1}} на круговой дорожке длиной {{0}} и бегут {{2}}.' : 'Два участника одновременно стартуют от отметки {{1}} на круговой трассе длиной {{0}} и движутся {{2}}.',
      runners ? 'Two runners start together at {{1}} on a {{0}} track and run {{2}}.' : 'Both participants start together at {{1}} on a {{0}} track and travel {{2}}.', lap, markName(ctx, start),
      sa === sb ? tr('в одну сторону', 'in the same direction') : tr('в противоположные стороны', 'in opposite directions')),
      say('{{0}} движется со скоростью {{1}}, а {{2}} — со скоростью {{3}}.',
        '{{0}} travels at {{1}}, and {{2}} at {{3}}.', ctx.actorName(a), speed(a, true), subject(ctx,b), speed(b, true)))
  } else {
    const offset = ctx.known(second.at, ctx.units.quantity)
    const length = ctx.known(scene.extent, ctx.units.quantity)
    if (ctx.known(start.at, ctx.units.quantity)?.cmp(0) !== 0 || !offset || !length || offset.cmp(0) <= 0 || offset.cmp(length) >= 0) return
    if (usesCurrentStatementWording()) facts.push(
      say('Длина круговой трассы — {{0}}. Выберем направление обхода, в котором от отметки {{1}} до отметки {{2}} нужно пройти {{3}}.',
        'One lap of a circular track is {{0}}. Choose the direction around the track in which the distance from {{1}} to {{2}} is {{3}}.',
        lap,markName(ctx,start),markName(ctx,second),coordinate(ctx,second)),
      say('{{0}} стартует из {{1}}, а {{2}} в тот же момент — из {{3}}. Их скорости равны {{4}} и {{5}} соответственно. Знак плюс означает движение в выбранную сторону, знак минус — в обратную.',
        '{{0}} starts at {{1}} and {{2}} starts at {{3}} at the same time. Their velocities are {{4}} and {{5}}, respectively. A positive velocity means travelling in the chosen direction and a negative velocity means travelling the other way.',
        ctx.actorName(a),markName(ctx,start),subject(ctx,b),markName(ctx,second),speed(a,false),speed(b,false)))
    else facts.push(say('Длина круговой трассы — {{0}}. Если идти от {{1}} в выбранном направлении, до {{2}} нужно пройти {{3}}.',
      'The circuit is {{0}} long. Following the chosen direction from {{1}}, it is {{3}} to {{2}}.', lap, markName(ctx,start), markName(ctx,second), coordinate(ctx,second)),
      say('{{0}} стартует из {{1}}, а {{2}} в тот же момент — из {{3}}. Их скорости в выбранном направлении с учётом знака равны {{4}} и {{5}} соответственно.',
        '{{0}} starts at {{1}} and {{2}} starts at {{3}} at the same time. Their signed velocities in the chosen direction are {{4}} and {{5}}, respectively.',
        ctx.actorName(a), markName(ctx,start), subject(ctx,b), markName(ctx,second), speed(a, false), speed(b, false)))
  }
  const nth = occurrence(question.ordinal)
  if (!nth) return
  const cutoff = ctx.known(question.afterMinutes, ctx.units.time)
  const ordinal = question.ordinal ?? 1
  const count = ordinal <= 3
    ? [tr('первой', 'first'), tr('второй', 'second'), tr('третьей', 'third')][ordinal - 1] : numberedOccurrence(ordinal)
  const ask = cutoff?.cmp(0) === 0 ? say('Через сколько минут после старта они {{0}} встретятся?', 'How many minutes after the start will they meet {{0}}?', nth)
    : usesWorkAndRouteStoryWording() ? say('Считайте только встречи, которые произойдут строго позже чем через {{0}} после старта. Сколько минут пройдёт от старта до {{1}} из этих встреч?',
      'Count only meetings strictly more than {{0}} after the start. How many minutes after the start will the {{1}} of these meetings occur?',
      ctx.amount(question.afterMinutes,ctx.units.time),count)
    : usesCurrentStatementWording() ? say('Не учитывайте встречи за первые {{0}} после старта. Сколько минут пройдёт от старта до {{1}} встречи после этого времени?',
      'Ignore any meetings during the first {{0}} after the start. How many minutes after the start will the {{1}} meeting after that interval occur?',
      ctx.amount(question.afterMinutes,ctx.units.time),count)
    : say('Считайте только встречи, которые произойдут позже чем через {{0}} после старта. Сколько минут пройдёт от старта до {{1}} из этих встреч?',
      'Count only meetings that occur more than {{0}} after the start. How many minutes will have passed since the start at the {{1}} of those meetings?',
      ctx.amount(question.afterMinutes,ctx.units.time), count)
  return {facts, question:ask}
}

function graph(ctx: StoryContext, actor: Actor): StatementStory | undefined {
  const {scene, question} = ctx.lesson
  if (scene.environment !== 'road' || scene.landmarks.length || question.kind !== 'graphSpeed' || question.actorId !== actor.id ||
      actor.stages[0]?.graph?.quantity !== 'position') return
  const last = graphRunEnd(actor.stages,0)
  const terminal = actor.stages[last+1]
  const listed = actor.stages.slice(0,last+1)
  const selected = listed.find(stage => stage.id === question.stageId)
  if (!selected?.graph || selected.start.kind !== 'time' || !terminal || actor.stages.length !== last+2 || terminal.graph ||
      terminal.start.kind !== 'time' || ctx.known(terminal.rate,ctx.units.rate)?.cmp(0) !== 0 ||
      !ctx.equals(terminal.start.minutes, listed[last].graph!.endMinutes, ctx.units.time) ||
      !startsAtZero(ctx, listed[0]) || !ctx.equals(actor.initial, listed[0].graph!.from, ctx.units.quantity)) return
  const end = ctx.amount(selected.graph.endMinutes,ctx.units.time)
  const velocity = velocitySceneUnits(scene)
  const answerUnit = velocity ? '' : say(' Ответ дайте в {{0}}.', ' Give your answer in {{0}}.', displayUnit(ctx.units.rate))
  const first = startsAtZero(ctx,selected)
  const cyclist = actor.glyph === 'cyclist' && statementSubjectName(ctx.lesson,actor) === tr('велосипедист', 'the cyclist')
  const ask = first ? say(cyclist ? 'С какой скоростью ехал велосипедист в первые {{0}}?{{1}}' : 'По графику определите скорость в первые {{0}}.{{1}}',
    cyclist ? 'How fast was the cyclist travelling in the first {{0}}?{{1}}' : 'Use the graph to find the speed in the first {{0}}.{{1}}', end, answerUnit)
    : say('По графику определите скорость на участке от {{0}} до {{1}}.{{2}}',
      'Use the graph to find the speed from {{0}} to {{1}}.{{2}}',
      ctx.amount(selected.start.minutes,ctx.units.time), end, answerUnit)
  const participant = ctx.bind({kind:'actor',actorId:actor.id},undefined,'indefinite')
  return {facts:[
    velocity ? say('По прямой дороге движется {{0}}.', 'On a straight road, {{0}} travels as shown on the graph.', participant)
      : say('По прямой дороге движется {{0}}. В конце показанного участка движение прекращается.',
        'On a straight road, {{0}} travels as shown on the graph and then stops.', participant),
    ctx.bind({kind:'stage', actorId:actor.id, stageId:listed[0].id, field:'graph', untilStageId:terminal.id}),
  ], question:ask}
}

function sightings(ctx: StoryContext, actor: Actor): StatementStory | undefined {
  const {scene, question, observations} = ctx.lesson
  const [stage] = actor.stages
  if (ctx.lesson.relations?.length || ctx.lesson.eventFacts?.length || ctx.lesson.parameters.some(p => !p.given && parameterDomain(p)) ||
      scene.environment !== 'lake' || scene.landmarks.length || question.kind !== 'position' || question.actorId !== actor.id ||
      actor.stages.length !== 1 || stage.graph || stage.docked || !startsAtZero(ctx,stage) ||
      typeof actor.initial !== 'object' || !('param' in actor.initial) || typeof stage.rate !== 'object' || !('param' in stage.rate) ||
      actor.initial.param === stage.rate.param || ctx.known(actor.initial,ctx.units.quantity) || ctx.known(stage.rate,ctx.units.rate) ||
      !observations?.length || !observations.every(o => o.quantity.kind === 'position' && o.quantity.actorId === actor.id)) return
  if (usesCurrentStatementWording()) {
    if (actor.glyph !== 'boat') return
    const name = ctx.bind({kind:'actor',actorId:actor.id},undefined,'indefinite')
    const facts = [say('По озеру вдоль прямой линии с постоянной скоростью плывёт {{0}}. Направление движения остаётся тем же. На карте вдоль этой линии проведена координатная ось с делениями в километрах. Ноль оси выбран произвольно.',
      'On a lake, {{0}} moves along a straight line at a constant speed and in the same direction. The map shows a coordinate axis along this line, marked in kilometres. The zero point can be anywhere on the line.',name),
      ...[...observations].sort((a,b) => q(a.minutes).cmp(q(b.minutes))).map(o => say('Через {{0}} после выхода судно было у отметки {{1}}.',
        'The boat was at the {{1}} mark {{0}} after setting off.',ctx.amount(o.minutes,ctx.units.time),ctx.amount(o.value,ctx.units.quantity)))]
    return {facts:[join(facts,' ')],includesObservations:true,question:say('У какой отметки будет судно через {{0}} после выхода?',
      'Which mark will the boat be at {{0}} after setting off?',ctx.amount(question.minutes,ctx.units.time))}
  }
  const facts: Phrase[] = [say('По озеру равномерно, без разворотов, движется {{0}}. Положение отмечают по шкале на карте.',
    'On a lake, {{0}} travels in a straight line at a constant velocity. A scale on the map shows positions along the route.', ctx.bind({kind:'actor',actorId:actor.id},undefined,'indefinite'))]
  for (const observation of observations) {
    facts.push(say('Через {{0}} после старта положение на шкале — {{1}}.',
      '{{0}} after the start, the reading on the scale is {{1}}.',
      ctx.amount(observation.minutes,ctx.units.time), ctx.amount(observation.value,ctx.units.quantity)))
  }
  return {facts, includesObservations:true, question:say('На какой отметке окажется лодка через {{0}} после старта?',
    'What will the reading be {{0}} after the start?', ctx.amount(question.minutes,ctx.units.time))}
}

function arrivalAt(stage: Stage, actor: Actor, mark: Landmark): boolean {
  return stage.start.kind === 'reaches' && stage.start.actorId === actor.id && stage.start.markId === mark.id
}

/** A measurement tied to the return declares that the upstream leg was completed. */
function measuredOwnSpeed(ctx: StoryContext, outward: Stage, back: Stage, finish: Stage, raft?: Actor) {
  const {question, parameters, eventFacts, observations} = ctx.lesson
  if (question.kind !== 'parameter' || observations?.length) return
  const entry = parameters.find(p => p.id === question.paramId && !p.given)
  if (!entry) return
  const rate = {param:entry.id}
  if (!sameScalar(outward.rate,rate) || !sameScalar(back.rate,{op:'sub',left:'0',right:rate})) return
  if (eventFacts?.some(fact => raft
    ? fact.kind === 'distanceAtStage' && fact.stageId === finish.id && fact.actorId === raft.id &&
      ctx.known(fact.distance,ctx.units.quantity)?.cmp(0) === 1
    : fact.kind === 'elapsed' && fact.fromStageId === outward.id && fact.toStageId === finish.id &&
      ctx.known(fact.minutes,ctx.units.time)?.cmp(0) === 1)) return entry
}

function returnJourney(ctx: StoryContext): StatementStory | undefined {
  const {scene, question} = ctx.lesson
  const water = scene.environment === 'river' || scene.environment === 'lake'
  if (!water && scene.environment !== 'road') return
  const raft = scene.actors.find(a => a.glyph === 'raft')
  const subject = scene.actors.find(a => a !== raft)
  if (!subject || scene.actors.length !== (raft ? 2 : 1) || scene.landmarks.length !== 2 ||
      !(water ? subject.glyph === 'boat' : subject.glyph === 'cyclist') ||
      !['arrival','position','distance','parameter'].includes(question.kind) ||
      ('actorId' in question && question.actorId !== subject.id)) return
  const home = scene.landmarks.find(mark => ctx.equals(mark.at, subject.initial, ctx.units.quantity))
  const away = scene.landmarks.find(mark => mark !== home)
  if (!home || !away) return
  const from = ctx.known(home.at, ctx.units.quantity)
  const to = ctx.known(away.at, ctx.units.quantity)
  if (!from || !to) return
  const direction = to.cmp(from)
  const stages = subject.stages
  const outward = stages[0]
  const change = stages[1]
  if (!direction || !outward || !change || outward.start.kind !== 'time' || stages.some(s => s.graph) || outward.docked ||
      (!raft && !startsAtZero(ctx,outward)) || statementDirection(ctx.lesson,outward.rate,ctx.units.rate) !== direction) return
  const river = scene.environment === 'river'
  const pause = change.docked || (!river && ctx.known(change.rate,ctx.units.rate)?.cmp(0) === 0) ? change : undefined
  const back = stages[pause ? 2 : 1]
  const finish = stages[pause ? 3 : 2]
  if (!back || back.docked || stages.length > (pause ? 4 : 3) || statementDirection(ctx.lesson,back.rate,ctx.units.rate) !== -direction ||
      (finish && (!arrivalAt(finish,subject,home) || !(finish.docked || (!river && ctx.known(finish.rate,ctx.units.rate)?.cmp(0) === 0))))) return
  if (raft && (!river || !ctx.equals(raft.initial,subject.initial,ctx.units.quantity) || raft.stages.length !== 1 ||
      !startsAtZero(ctx,raft.stages[0]) || raft.stages[0].docked || raft.stages[0].graph || ctx.known(raft.stages[0].rate,ctx.units.rate)?.cmp(0) !== 0)) return
  if (!water && (!pause || raft || finish || question.kind !== 'arrival')) return
  const timedRest = pause && !river && pause.start.kind === 'time' && back.start.kind === 'time'
  if (timedRest && pause?.start.kind === 'time' && back.start.kind === 'time') {
    const rest = ctx.known(pause.start.minutes,ctx.units.time)
    const restart = ctx.known(back.start.minutes,ctx.units.time)
    if (!rest || !restart || rest.cmp(0) <= 0 || restart.cmp(rest) <= 0) return
  } else if (!arrivalAt(change,subject,away) || (pause && back.start.kind !== 'afterPrevious' && back.start.kind !== 'time')) return
  const current = scene.current ?? '0'
  const flow = river ? ctx.known(current,ctx.units.rate) : q(0)
  let flowSign = flow?.cmp(0)
  if (river && flowSign === undefined && typeof current === 'object' && 'param' in current) {
    const entry = ctx.lesson.parameters.find(p => p.id === current.param)
    const lower = entry && parameterDomain(entry)?.min
    if (lower !== undefined && q(lower).cmp(0) >= 0) flowSign = 1
  }
  if (flowSign === undefined) return
  if (flow && [outward,back].some((s,i) => {
    const rate = ctx.known(s.rate,ctx.units.rate)
    return rate && rate.add(flow).cmp(0) !== (i ? -direction : direction)
  })) return
  // A zero-based landmark reading is itself the distance. Otherwise retain
  // both live readings so an edit to either mark still reaches the description.
  const originIsFixedZero = typeof home.at === 'string' && from.cmp(0) === 0 && direction === 1
  const stop = pause && back.start.kind === 'afterPrevious' ? back.start.minutes : undefined
  const stopDuration = stop === undefined ? undefined : ctx.known(stop,ctx.units.time)
  const measuredSpeed = usesSceneStoryWording() && river && finish && originIsFixedZero && flow?.cmp(0) === 1 &&
    (!pause || (stopDuration && stopDuration.cmp(0) >= 0)) &&
    (!raft || ctx.known(outward.start.minutes,ctx.units.time)?.cmp(0) === 1) &&
    isUndisclosedDescription(ctx.lesson,outward.rate) &&
    measuredOwnSpeed(ctx,outward,back,finish,raft)
  if (!measuredSpeed && [outward, back].some(s => isUndisclosedDescription(ctx.lesson,s.rate))) return

  // A scheduled restart after reaching a landmark must allow enough time to
  // get there. An impossible or undetermined schedule needs the general rules.
  if (pause && !timedRest && back.start.kind === 'time') {
    const engine = ctx.known(outward.rate,ctx.units.rate)
    const restart = ctx.known(back.start.minutes,ctx.units.time)
    const groundSpeed = engine && flow && engine.add(flow).abs()
    if (!restart || !groundSpeed || groundSpeed.cmp(0) === 0 ||
        to.sub(from).abs().mul(minutesPerPeriod(scene.period)).div(groundSpeed).cmp(restart) >= 0) return
  }
  const a = markName(ctx,home), b = markName(ctx,away)
  const location = (mark: Landmark, form: 'fromPlace' | 'towardsPlace' | 'atPlace') =>
    ctx.bind({kind:'landmark',markId:mark.id,field:'name'},undefined,form)
  const fromHome = location(home,'fromPlace'), atAway = location(away,'atPlace')
  const toAway = timedRest && !water && usesCurrentStatementWording()
    ? say('в сторону {{0}}', 'in the direction of {{0}}', ctx.bind({kind:'landmark',markId:away.id,field:'name'},undefined,'ofPlace'))
    : location(away,'towardsPlace')
  const name = ctx.bind({kind:'actor',actorId:subject.id},undefined,'indefinite')
  if (measuredSpeed) {
    const magnitude = ctx.amount(current,ctx.units.rate,true,{kind:'scene',field:'current',absolute:true})
    const launch = ctx.bind({kind:'actor',actorId:subject.id},undefined,'opening')
    const facts: Phrase[] = []
    if (raft) {
      const float = ctx.bind({kind:'actor',actorId:raft.id},undefined,'opening')
      facts.push(say('{{0}} начинает дрейфовать {{1}} вместе с течением.',
        '{{0}} starts drifting {{1}} with the current.', float,fromHome))
      const source = outward.start.minutes
      facts.push(typeof source === 'object' && 'param' in source
        ? say('Через {{0}} после этого оттуда же отправляется {{1}}. Судно идёт по течению {{2}}.',
          '{{0}} later, {{1}} leaves the same point and heads downstream {{2}}.',
          ctx.amount(source,ctx.units.time),name,toAway)
        : say('{{0}} оттуда же отправляется {{1}}. Судно идёт по течению {{2}}.',
          '{{0}} {{1}} leaves the same point and heads downstream {{2}}.',
          ctx.bind({kind:'stage',actorId:subject.id,stageId:outward.id,field:'start'},undefined,'opening'),name,toAway))
    } else facts.push(say('{{0}} отправляется {{1}} по течению {{2}}.',
      '{{0}} travels downstream {{1}} {{2}}.',launch,fromHome,toAway))
    facts.push(say('Расстояние между пунктами — {{0}}. Скорость течения — {{1}}.',
      'The two points are {{0}} apart, and the current flows at {{1}}.',coordinate(ctx,away),magnitude))
    if (pause) {
      facts.push(typeof stop === 'object' && 'param' in stop
        ? say('Судно стоит {{0}} {{1}}, а затем отправляется обратно против течения.',
          'The boat stops {{0}} for {{1}}, then sets off upstream.',atAway,ctx.amount(stop,ctx.units.time))
        : say('Судно останавливается {{0}}. {{1}} судно отправляется обратно против течения.',
          'The boat stops {{0}}. {{1}} the boat sets off upstream.',atAway,
          ctx.bind({kind:'stage',actorId:subject.id,stageId:back.id,field:'start'},undefined,'opening')))
    } else facts.push(say('Судно разворачивается {{0}} и сразу идёт обратно против течения.',
      'The boat turns around {{0}} and heads straight back upstream.',atAway))
    facts.push(tr('На обоих участках собственная скорость судна одинакова.',
      'The boat has the same still-water speed on both legs.'))
    const bounds = join(ctx.lesson.parameters.map(p => {
      const bound = parameterDomain(p)
      // Both completed legs imply a positive still-water speed. Stronger or
      // additional constraints are independent givens and remain visible.
      return p === measuredSpeed && bound?.min !== undefined && q(bound.min).cmp(0) === 0 &&
        bound.minExclusive && bound.max === undefined && !bound.integer ? '' : ctx.domainText(p)
    }), ' ')
    return {facts:[join(facts, ' '),bounds], includesBounds:true}
  }
  const firstRate = ctx.stageRate(subject,outward,true), secondRate = ctx.stageRate(subject,back,true)
  const frame = river ? tr(' относительно воды',' relative to the water') : ''
  const verb = water ? tr('идёт', 'travels') : tr('едет', 'rides')
  const downstream = flowSign !== 0 && flow && direction === flowSign
  const upstream = flowSign !== 0 && flow && direction !== flowSign
  const course = downstream ? tr(' по течению',' downstream') : upstream ? tr(' против течения',' upstream') : ''
  const facts: Phrase[] = []
  if (raft) {
    if (!flow || !flowSign || ctx.known(outward.start.minutes,ctx.units.time)?.cmp(0) !== 1) return
    facts.push(say('Сначала {{0}} плывёт по течению {{1}}. Через {{2}} из того же пункта отправляется {{3}}.',
      'First, {{0}} starts drifting {{1}}. After {{2}}, {{3}} leaves the same point.',
      ctx.bind({kind:'actor',actorId:raft.id},undefined,'indefinite'),fromHome,ctx.amount(outward.start.minutes,ctx.units.time),name))
  }
  if (originIsFixedZero) {
    facts.push(raft
      ? say('Судно идёт{{2}} {{0}} со скоростью {{3}}{{4}}. От места старта до места разворота {{1}}.',
        'The boat heads{{2}} {{0}} at {{3}}{{4}}. The turning point is {{1}} from the start.',
        toAway,coordinate(ctx,away),course,firstRate,frame)
      : say('В начале пути {{0}} {{1}}{{2}} {{3}} {{4}} со скоростью {{5}}{{6}}. Расстояние между ними — {{7}}.',
        'On the outward leg, {{0}} {{1}}{{2}} {{3}} {{4}} at {{5}}{{6}}. The two points are {{7}} apart.',
        name,verb,course,fromHome,toAway,firstRate,frame,coordinate(ctx,away)))
  } else if (usesCurrentStatementWording()) {
    const setting = scene.environment === 'lake' ? tr('По озеру', 'On a lake') : river ? tr('По реке','On a river') : tr('По прямой дороге','On a straight road')
    facts.push(say('{{7}} {{0}} {{1}}{{2}} {{3}} {{4}} со скоростью {{5}}{{6}}.',
      '{{7}}, {{0}} {{1}}{{2}} {{3}} {{4}} at {{5}}{{6}}.',
      name,verb,course,fromHome,toAway,firstRate,frame,setting),
      say('На карте маршрута {{0}} стоит отметка {{1}}, а {{2}} — {{3}}.',
        'On the route map, the reading is {{1}} {{0}} and {{3}} {{2}}.',
        location(home,'atPlace'),coordinate(ctx,home),atAway,coordinate(ctx,away)))
  } else {
    facts.push(say('Сначала {{0}} {{1}}{{2}} {{3}} (отметка {{4}}) {{5}} (отметка {{6}}) со скоростью {{7}}{{8}}.',
      'First, {{0}} {{1}}{{2}} {{3}} ({{4}} on the route map) {{5}} ({{6}}) at {{7}}{{8}}.',
      name,verb,course,fromHome,coordinate(ctx,home),toAway,coordinate(ctx,away),firstRate,frame))
  }
  if (river && flowSign) {
    const magnitude = ctx.amount(current,ctx.units.rate,true,{kind:'scene',field:'current',absolute:true})
    facts.push(flow ? say('Скорость течения — {{0}}.', 'The current flows at {{0}}.',magnitude)
      : say('Если течение есть, вода идёт {{0}} {{1}}. Скорость течения — {{2}}.',
        'Any current flows {{0}} {{1}}. Its speed is {{2}}.',
        direction === flowSign ? fromHome : location(away,'fromPlace'), direction === flowSign ? toAway : location(home,'towardsPlace'), magnitude))
  } else if (water) facts.push(tr('Течения нет.', 'There is no current.'))
  if (pause) {
    if (pause.start.kind === 'time' && back.start.kind === 'time') {
      if (usesCurrentStatementWording()) facts.push(say('Через {{0}} после выезда {{3}} останавливается отдохнуть, а через {{1}} после выезда едет обратно со скоростью {{2}}.',
        '{{3}} stops for a rest {{0}} after leaving and sets off back {{1}} after the original departure at {{2}}.',
        ctx.amount(pause.start.minutes,ctx.units.time),ctx.amount(back.start.minutes,ctx.units.time),secondRate,ctx.bind({kind:'actor',actorId:subject.id},undefined,appLocale() === 'en' ? 'opening' : 'subject')))
      else facts.push(say('Через {{0}} после старта начинается привал. Обратный путь начинается через {{1}} после старта. Скорость на обратном пути — {{2}}.',
        'The rider stops for a rest {{0}} after setting off, then starts back {{1}} after the original departure at {{2}}.',
        ctx.amount(pause.start.minutes,ctx.units.time),ctx.amount(back.start.minutes,ctx.units.time),secondRate))
    } else if (back.start.kind === 'afterPrevious') {
      if (usesCurrentStatementWording()) facts.push(say('Стоянка {{0}} длится {{1}}. Затем {{4}} отправляется обратно со скоростью {{2}}{{3}}.',
        '{{4}} stops {{0}} for {{1}}, then sets off back at {{2}}{{3}}.',atAway,ctx.amount(back.start.minutes,ctx.units.time),secondRate,frame,
        ctx.bind({kind:'actor',actorId:subject.id},undefined,appLocale() === 'en' ? 'opening' : 'subject')))
      else facts.push(say('Судно стоит {{0}} {{1}}, а затем отправляется обратно со скоростью {{2}}{{3}}.',
        'The boat stops {{0}} for {{1}}, then sets off back at {{2}}{{3}}.',
        atAway,ctx.amount(back.start.minutes,ctx.units.time),secondRate,frame))
    } else if (back.start.kind === 'time') {
      if (usesCurrentStatementWording()) facts.push(say('По прибытии {{3}} останавливается {{0}}. Через {{1}} после выхода {{4}} {{3}} отправляется обратно со скоростью {{2}}{{5}}.',
        'On arrival, {{3}} stops {{0}}. {{1}} after leaving {{6}}, {{3}} sets off back at {{2}}{{5}}.',
        atAway,ctx.amount(back.start.minutes,ctx.units.time),secondRate,ctx.bind({kind:'actor',actorId:subject.id},undefined,'subject'),fromHome,frame,ctx.bind({kind:'landmark',markId:home.id,field:'name'},undefined,'ofPlace')))
      else facts.push(say('Судно останавливается {{0}}. Через {{1}} после отправления оно начинает обратный путь со скоростью {{2}}{{3}}.',
        'The boat stops {{0}} and sets off back {{1}} after its original departure. Its return speed is {{2}}{{3}}.',
        atAway,ctx.amount(back.start.minutes,ctx.units.time),secondRate,frame))
    }
  } else if (usesCurrentStatementWording()) facts.push(say('Разворот происходит {{0}}. Сразу после него {{3}} идёт обратно со скоростью {{1}}{{2}}.',
    'On arrival, {{3}} turns back {{0}} and travels at {{1}}{{2}} on the return trip.', atAway,secondRate,frame,ctx.bind({kind:'actor',actorId:subject.id},undefined,'subject')))
  else facts.push(say('Судно разворачивается {{0}} и идёт обратно со скоростью {{2}}{{1}}.',
    'The boat turns back {{0}}. Its speed{{1}} on the return leg is {{2}}.', atAway,frame,secondRate))
  const fixedTime = question.kind === 'position' || question.kind === 'distance'
  if (fixedTime && usesCurrentStatementWording()) {
    const traveller = ctx.bind({kind:'actor',actorId:subject.id},undefined,'subject')
    facts.push(finish
      ? say('По возвращении {{0}} {{1}} останавливается.', 'On returning to {{2}}, {{1}} stops.',
        location(home,'towardsPlace'),traveller,ctx.bind({kind:'landmark',markId:home.id,field:'name'},undefined,'ofPlace'))
      : say('На обратном пути {{0}} проходит исходную отметку без остановки.',
        'On the return leg, {{0}} passes the starting mark without stopping.',traveller))
  } else if (finish && usesCurrentStatementWording()) facts.push(say('Рейс заканчивается {{0}}.', 'The trip ends {{0}}.',location(home,'atPlace')))
  else if (finish) facts.push(tr('По возвращении в исходный пункт судно останавливается.', 'The boat stops on returning to its starting point.'))
  if (originIsFixedZero && question.kind === 'position') facts.push(say('Положение отсчитывайте от {{0}} в сторону {{1}}.',
    'Measure position from {{0}} towards {{1}}.', a,b))
  const allBoundsKnown = ctx.lesson.parameters.every(p => {
    const domain = parameterDomain(p)
    if (!domain) return true
    // Keep explicitly authored constraints in a linked statement even when
    // the current numerical given satisfies them.
    if (!p.given || p.domain) return false
    const value = q(p.value)
    return (!domain.integer || value.denominator === 1n) &&
      (domain.min === undefined || value.cmp(domain.min) >= (domain.minExclusive ? 1 : 0)) &&
      (domain.max === undefined || value.cmp(domain.max) <= (domain.maxExclusive ? -1 : 0))
  })
  const firstReturn = question.kind === 'arrival' && question.markId === home.id &&
    (question.ordinal ?? 1) === 1 && question.answerQuantity !== 'cycle' && ctx.known(question.afterMinutes,ctx.units.time)?.cmp(0) === 0
  const secondPass = scene.environment === 'road' && question.kind === 'arrival' && question.ordinal === 2 &&
    question.markId === away.id && ctx.known(question.afterMinutes,ctx.units.time)?.cmp(0) === 0 && question.answerQuantity !== 'cycle'
  // A scheduled rest can be before, at, or beyond the checkpoint. The
  // linked question rechecks its wording when either mark or time changes.
  const restAt = pause?.start.kind === 'time' && ctx.known(pause.start.minutes,ctx.units.time)
  const outwardRate = ctx.known(outward.rate,ctx.units.rate)
  const passedBeforeRest = secondPass && restAt && outwardRate &&
    outwardRate.abs().mul(restAt).div(minutesPerPeriod(scene.period)).cmp(to.sub(from).abs()) > 0
  const ask = originIsFixedZero && question.kind === 'position' && !raft && usesRevisedStatementWording()
    ? say('Какова координата судна через {{0}} после отправления {{1}}?',
      'What is the boat’s coordinate {{0}} after leaving {{2}}?',
      ctx.amount(question.minutes,ctx.units.time),fromHome,ctx.bind({kind:'landmark',markId:home.id,field:'name'},undefined,'ofPlace'))
    : passedBeforeRest && usesCurrentStatementWording() ? say(
    'До привала {{0}} проезжает мимо {{1}} и едет дальше. Сколько минут пройдёт от выезда {{2}} до второго проезда мимо {{1}}?',
    'On the outward ride, {{0}} passes {{1}} and continues along the road before stopping for a rest. How many minutes after leaving {{3}} will the rider pass that point a second time?',
    ctx.bind({kind:'actor',actorId:subject.id},undefined,'subject'),ctx.bind({kind:'landmark',markId:away.id,field:'name'},undefined,'ofPlace'),
    fromHome,ctx.bind({kind:'landmark',markId:home.id,field:'name'},undefined,'ofPlace'))
    : secondPass ? say('Через сколько минут после старта {{0}} во второй раз окажется {{1}}?',
    'How many minutes after setting off will {{0}} be {{1}} for the second time?', ctx.bind({kind:'actor',actorId:subject.id},undefined,'subject'),atAway)
    : firstReturn ? say('Через сколько минут после отправления {{0}} впервые вернётся {{1}}?',
      'How many minutes after setting off will {{0}} first return to the starting point?',
      ctx.bind({kind:'actor',actorId:subject.id},undefined,'subject'),location(home,'towardsPlace')) : undefined
  return {facts:[join(facts, ' ')], includesBounds:allBoundsKnown, question:ask}
}

export function routeStory(ctx: StoryContext): StatementStory | undefined {
  const {scene} = ctx.lesson
  if (scene.repeatRoute || scene.actors.some(a => a.trialId !== undefined || a.current !== undefined || a.length !== undefined)) return
  if (scene.actors.some(a => a.stages.some(s => s.graph && scene.environment !== 'road'))) return
  if (scene.environment === 'clock') return clock(ctx)
  if (scene.environment === 'ring') return ring(ctx)
  if (scene.actors.length === 1) {
    const [actor] = scene.actors
    const single = graph(ctx,actor) ?? sightings(ctx,actor)
    if (single) return single
  }
  return returnJourney(ctx)
}
