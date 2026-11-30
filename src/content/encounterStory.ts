import { usesCurrentStatementWording, usesExpandedSceneStoryWording, usesSceneStoryWording } from './statementWording'
import { minutesPerPeriod, parameterDomain, type Actor, type Landmark, type Stage } from '../domain/model'
import { displayUnit } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { tr } from '../i18n/messages'
import { delayedRoadEncounter } from '../solver/encounterParameter'
import { builtinTemplate } from './builtinStatement'
import { statementDirection } from './statementNodes'
import { catalogQuantityLabel, statementSubjectName } from './statementNames'
import { join, line, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'

function place(ctx: StoryContext, mark: Landmark): Phrase {
  return ctx.bind({kind:'landmark', markId:mark.id, field:'name'}, undefined, 'place')
}

function departurePlace(ctx: StoryContext, mark: Landmark): Phrase {
  return /^[\p{L}\d]$/u.test(mark.label)
    ? say('из пункта {{0}}','from point {{0}}',place(ctx,mark))
    : ctx.bind({kind:'landmark',markId:mark.id,field:'name'}, undefined, 'fromPlace')
}

function coordinate(ctx: StoryContext, mark: Landmark): Phrase {
  return ctx.bind({kind:'landmark', markId:mark.id, field:'coordinate'})
}

/** A landmark reading is also a distance when its origin is a fixed zero.
 * For two independently editable readings, show both on the same scale. */
function geography(ctx: StoryContext, a: Landmark, b: Landmark, flow: number): Phrase {
  const {units, known} = ctx
  const first = known(a.at, units.quantity)
  const second = known(b.at, units.quantity)
  if (!first || !second) return ''
  if (typeof a.at === 'string' && first.cmp(0) === 0 && second.cmp(0) > 0) {
    if (flow !== 0) {
      const destination = ctx.bind({kind:'landmark',markId:b.id,field:'name'},undefined,'placeTitle')
      const origin = ctx.bind({kind:'landmark',markId:a.id,field:'name'},undefined,'ofPlace')
      return say(flow > 0 ? '{{0}} находится на {{1}} ниже {{2}} по течению.' : '{{0}} находится на {{1}} выше {{2}} по течению.',
        flow > 0 ? '{{0}} lies {{1}} downstream from {{2}}.' : '{{0}} lies {{1}} upstream from {{2}}.', destination, coordinate(ctx,b), origin)
    }
    return say('Расстояние от пункта {{0}} до пункта {{1}} — {{2}}.', 'Points {{0}} and {{1}} are {{2}} apart.',
      place(ctx,a), place(ctx,b), coordinate(ctx,b))
  }
  if (typeof b.at === 'string' && second.cmp(0) === 0 && first.cmp(0) > 0)
    return geography(ctx, b, a, flow)
  const axis = flow > 0 ? tr(' вниз по течению', ' downstream') : flow < 0 ? tr(' вверх по течению', ' upstream') : ''
  return say('На шкале расстояний{{4}} пункту {{0}} соответствует отметка {{1}}, а пункту {{2}} — {{3}}.',
    'On the distance scale{{4}}, point {{0}} is at {{1}} and point {{2}} is at {{3}}.',
    place(ctx,a), coordinate(ctx,a), place(ctx,b), coordinate(ctx,b), axis)
}

function namedOrigin(ctx: StoryContext, actor: Actor): Landmark | undefined {
  const matches = ctx.lesson.scene.landmarks.filter(mark => ctx.equals(actor.initial, mark.at, ctx.units.quantity))
  return matches.length === 1 ? matches[0] : undefined
}

function noExtraMarks(ctx: StoryContext, ...marks: Landmark[]): boolean {
  return ctx.lesson.scene.landmarks.every(mark => marks.includes(mark))
}

function ordinaryDeparture(actor: Actor): boolean {
  const stages = actor.stages
  return stages.length > 0 && actor.length === undefined && actor.trialId === undefined && actor.current === undefined &&
    stages.every(stage => !stage.graph && !stage.docked)
}

function roadVerb(actor: Actor): string {
  if (actor.glyph === 'cyclist' || actor.glyph === 'car') return tr('выезжает', 'sets off')
  return tr('отправляется', 'sets off')
}

function inverseEncounter(ctx: StoryContext): StatementStory | undefined {
  const {lesson, units, known, stageRate} = ctx
  if (!usesExpandedSceneStoryWording() || lesson.scene.environment !== 'road' ||
    lesson.scene.repeatRoute || lesson.observations?.length || lesson.relations?.length ||
    !lesson.scene.actors.every(ordinaryDeparture) || velocitySceneUnits(lesson.scene)) return
  const encounter = delayedRoadEncounter(lesson)
  if (!encounter) return
  const {first, second, fact, mark, target, requested} = encounter
  const firstDirection = statementDirection(lesson,first.departure.rate,units.rate)
  const secondDirection = statementDirection(lesson,second.departure.rate,units.rate)
  if (!firstDirection || !secondDirection) return
  // The classroom question asks for a speed magnitude. A signed unknown or a
  // quantity with an unproved direction still needs the general statement.
  if (requested === 'speed' && statementDirection(lesson,{param:target.id},target.unit) !== 1) return

  const firstMark = namedOrigin(ctx,first.actor), secondMark = namedOrigin(ctx,second.actor)
  const towardSecond = second.initial.cmp(first.initial)
  const together = !towardSecond && firstDirection === secondDirection
  const opposing = firstMark && secondMark && towardSecond === firstDirection && secondDirection === -firstDirection
    ? {from:firstMark,to:secondMark} : undefined
  if (!together && !opposing) return

  const firstFrom = firstMark ? departurePlace(ctx,firstMark) : tr('от общей точки старта','from the shared starting point')
  const secondFrom = opposing ? departurePlace(ctx,opposing.to) : tr('из той же точки','from the same point')
  const course = (destination: Landmark) => say('в сторону пункта {{0}}','towards point {{0}}',place(ctx,destination))
  const speed = ({actor,departure}: typeof first) => known(departure.rate,units.rate)
    ? say('с постоянной скоростью {{0}}','at a constant speed of {{0}}',stageRate(actor,departure,true))
    : tr('с постоянной скоростью','at a constant speed')
  const start = ctx.bind({kind:'actor',actorId:first.actor.id},undefined,'opening')
  const later = ctx.bind({kind:'actor',actorId:second.actor.id},undefined,'subject')
  const opening = ctx.bind({kind:'stage',actorId:second.actor.id,stageId:second.departure.id,field:'start'},undefined,'opening')
  const firstSentence = line(join([say('{{0}} {{1}} {{2}} по прямой дороге',
    '{{0}} {{1}} {{2}} along a straight road',start,roadVerb(first.actor),firstFrom),
    opposing ? course(opposing.to) : '',speed(first)],' '))
  const secondCourse = opposing ? course(opposing.from) : tr('в том же направлении','in the same direction')
  const secondSentence = line(join([opening,later,roadVerb(second.actor),secondFrom,secondCourse,speed(second)],' '))

  let timing: Phrase = ''
  if (requested === 'speed') {
    timing = typeof fact.minutes === 'object' && 'param' in fact.minutes
      ? say('Через {{0}} после второго выезда они встретились.',
        'They met {{0}} after the second departure.',ctx.amount(fact.minutes,units.time))
      : join([say('Они встретились у отметки {{0}}.','They met at landmark {{0}}.',place(ctx,mark)),
        ctx.bind({kind:'eventFact',factId:fact.id})],' ')
  }

  let question: Phrase | undefined
  // Keep the current question of an edited catalog paragraph. Its native
  // question reference renders identically in the condition and in the catalog.
  if (!builtinTemplate(lesson.id) && !catalogQuantityLabel(lesson,target.id,target.label)) {
    const unit = ctx.bind({kind:'parameter',paramId:target.id,field:'unit'})
    if (requested === 'elapsed') question = displayUnit(target.unit,'en') === 'min'
      ? tr('Через сколько минут после второго выезда они встретились?','How many minutes after the second departure did they meet?')
      : say('Сколько времени прошло от второго выезда до встречи? Ответ дайте в {{0}}.',
        'How long after the second departure did they meet? Give your answer in {{0}}.',unit)
    else question = encounter.speed === 0
      ? say('Найдите скорость того, кто выехал первым. Ответ дайте в {{0}}.',
        'Find the speed of the traveller who set off first. Give your answer in {{0}}.',unit)
      : say('Найдите скорость того, кто выехал вторым. Ответ дайте в {{0}}.',
        'Find the speed of the traveller who set off second. Give your answer in {{0}}.',unit)
  }
  const otherBounds = lesson.parameters.filter(parameter => {
    const domain = parameterDomain(parameter)
    return parameter !== target || domain?.min !== '0' || domain.max !== undefined || domain.integer
  }).map(ctx.domainText)
  return {facts:[join([firstSentence, opposing ? geography(ctx,opposing.from,opposing.to,0) : '', secondSentence, timing],' '),
    join(otherBounds,' ')],question,includesEventFacts:true,includesBounds:true}
}

function pursuits(ctx: StoryContext, leader: Actor, follower: Actor): StatementStory | undefined {
  const {lesson, units, known, actorName, stageRate} = ctx
  const {scene, question} = lesson
  const [lead] = leader.stages
  const [chase] = follower.stages
  const revised = usesSceneStoryWording()
  if (question.kind !== 'catch' || question.firstId !== leader.id || question.secondId !== follower.id ||
    question.afterStageId !== chase.id || (!revised && question.answerQuantity === 'position') ||
    scene.environment !== 'road' || leader.stages.length !== 1 || follower.stages.length !== 1 ||
    lead.start.kind !== 'time' || known(lead.start.minutes,units.time)?.cmp(0) !== 0) return
  if (revised && velocitySceneUnits(scene)) return

  const start = chase.start
  if (start.kind === 'afterPrevious' || (start.kind !== 'time' && start.actorId !== leader.id)) return
  const from = namedOrigin(ctx,leader)
  const nextFrom = namedOrigin(ctx,follower)
  const target = start.kind === 'reaches' ? scene.landmarks.find(mark => mark.id === start.markId) : undefined
  const x = known(leader.initial,units.quantity), followerX = known(follower.initial,units.quantity)
  const unnamedOrigin = revised && !from && !nextFrom &&
    typeof leader.initial === 'string' && typeof follower.initial === 'string' &&
    x?.cmp(0) === 0 && followerX?.cmp(0) === 0
  if ((!unnamedOrigin && (!from || !nextFrom)) || (start.kind === 'reaches' && (!target || from === target))) return
  if (!revised && (!from || !target || nextFrom !== from || !noExtraMarks(ctx,from,target))) return
  const v = known(lead.rate,units.rate), w = known(chase.rate,units.rate)
  if (!x || !followerX || !v || !w) return
  const direction = v.cmp(0)
  if (!direction || w.cmp(0) !== direction || (nextFrom !== from && followerX.cmp(x) !== -direction)) return
  const fixedOrigin = (unnamedOrigin || typeof from?.at === 'string') && x.cmp(0) === 0 && direction > 0
  if (target) {
    const y = known(target.at,units.quantity)
    if (!y && !fixedOrigin) return
    if (y && (revised || !fixedOrigin) && y.cmp(x) !== direction) return
  } else if ((start.kind === 'time' ? known(start.minutes,units.time) :
    start.kind === 'distance' ? known(start.distance,units.quantity) : undefined)?.cmp(0) !== 1) return

  const departure = (mark: Landmark) => say('из пункта {{0}}','from point {{0}}',place(ctx,mark))
  const first = say('{{0}} {{1}} {{2}} по прямой дороге со скоростью {{3}}.',
    '{{0}} {{1}} {{2}} along a straight road at {{3}}.',actorName(leader),roadVerb(leader),
    from ? departure(from) : tr('от общей точки старта','from the shared starting point'),stageRate(leader,lead,true))

  const pointReading = (mark: Landmark) => say('Пункт {{0}} находится на отметке {{1}}.',
    'Point {{0}} is at coordinate {{1}}.',place(ctx,mark),coordinate(ctx,mark))
  const origin = from ? say('от пункта {{0}}','from point {{0}}',place(ctx,from))
    : tr('от места старта','from the starting point')
  const locations: Phrase[] = []
  if (fixedOrigin && target) {
    // Keep the origin and orientation even when the release mark is unknown.
    locations.push(say('Пункт {{0}} находится на отметке {{1}}, считая {{2}} по ходу движения.',
      'Point {{0}} is at the {{1}} mark, measured {{2}} in the direction of travel.',
      place(ctx,target),coordinate(ctx,target),origin))
  } else if (!revised && from && target) {
    locations.push(geography(ctx,from,target,0))
  } else if (fixedOrigin) {
    locations.push(say('Координату отсчитывают {{0}} по ходу движения.',
      'Coordinates are measured {{0}} in the direction of travel.',origin))
  } else {
    locations.push(from ? pointReading(from) : say('Координату отсчитывают {{0}}.','Coordinates are measured {{0}}.',origin))
    if (target) locations.push(pointReading(target))
    locations.push(direction > 0
      ? tr('По ходу движения координата увеличивается.', 'Coordinates increase in the direction of travel.')
      : tr('По ходу движения координата уменьшается.', 'Coordinates decrease in the direction of travel.'))
  }
  if (nextFrom && nextFrom !== from) locations.push(pointReading(nextFrom))

  const release = ctx.bind({kind:'stage',actorId:follower.id,stageId:chase.id,field:'start'}, undefined, 'opening')
  const subject = ctx.bind({kind:'actor',actorId:follower.id}, undefined,'subject')
  const second = say('{{0}} {{1}} в том же направлении {{2}} {{3}} со скоростью {{4}}.',
    '{{0}} {{3}} sets off {{1}} in the same direction at {{4}}.',release,
    nextFrom ? departure(nextFrom) : tr('от общей точки старта','from the shared starting point'),
    roadVerb(follower),subject,stageRate(follower,chase,true))

  const facts = [join([first, ...locations, second],' ')]
  if (!revised) return {facts}
  if (question.answerQuantity === 'position') return {facts, question:tr(
    'На какой отметке они впервые встретятся после второго старта?',
    'At what mark do they first meet after the second departure?')}
  const cyclists = leader.glyph === 'cyclist' && follower.glyph === 'cyclist' &&
    leader.name === 'Первый велосипедист' && follower.name === 'Второй велосипедист'
  return {facts, question:say(
    cyclists ? 'Через сколько минут после старта первого велосипедиста второй его догонит? На какой отметке они встретятся?'
      : 'Когда они впервые встретятся после начала движения второго участника? Укажите время в минутах от первого старта и отметку встречи.',
    'How many minutes after {{0}} sets off does {{1}} first catch up? At what mark do they meet?',
    actorName(leader),actorName(follower))}
}

function speedDifference(ctx: StoryContext, a: Actor, b: Actor): StatementStory | undefined {
  const {lesson, units, known} = ctx
  const {scene, question} = lesson
  if (scene.environment !== 'road' || question.kind !== 'firstCoincidence' || !question.separation ||
    a.stages.length !== 1 || b.stages.length !== 1) return
  const [first] = a.stages, [second] = b.stages
  if (first.start.kind !== 'time' || second.start.kind !== 'time' ||
    known(first.start.minutes,units.time)?.cmp(0) !== 0 || known(second.start.minutes,units.time)?.cmp(0) !== 0) return
  const mark = namedOrigin(ctx,a)
  if (!mark || namedOrigin(ctx,b) !== mark || !noExtraMarks(ctx,mark)) return
  const pace = first.rate, sum = second.rate
  if (typeof pace === 'string' || !('param' in pace) || typeof sum === 'string' || !('op' in sum) || sum.op !== 'add' ||
    typeof sum.left === 'string' || !('param' in sum.left) || sum.left.param !== pace.param ||
    statementDirection(lesson,pace,units.rate) !== 1 || known(sum.right,units.rate)?.cmp(0) !== 1) return
  const setup = say('{{0}} и {{1}} одновременно отправляются {{2}} по прямой дороге в одном направлении.',
    '{{0}} and {{1}} set off together {{2}} along a straight road in the same direction.',
    ctx.actorName(a),ctx.actorName(b),departurePlace(ctx,mark))
  const rates = say('{{0}} движется со скоростью {{1}}, а {{2}} — на {{3}} быстрее.',
    '{{0}} travels at {{1}} and {{2}} travels {{3}} faster.',
    ctx.actorName(a),ctx.stageRate(a,first),ctx.actorName(b),ctx.amount(sum.right,units.rate))
  const ask = (question.ordinal ?? 1) === 1 && known(question.afterMinutes,units.time)?.cmp(0) === 0 &&
    known(question.separation,units.quantity)?.cmp(0) === 1
    ? say('Через сколько минут после выхода расстояние между ними впервые достигнет {{0}}?',
      'How many minutes after they set off will they first be {{0}} apart?',ctx.amount(question.separation,units.quantity)) : undefined
  if (usesCurrentStatementWording() && ask) {
    // Setting off and travelling in this direction already states that the speed
    // is positive. Keep every further restriction live in the linked question.
    const bounds = lesson.parameters.filter(entry => {
      const domain = parameterDomain(entry)
      return entry.id !== pace.param || domain?.min !== '0' || !domain.minExclusive ||
        domain.max !== undefined || domain.integer
    }).map(ctx.domainText)
    return {facts:[join([setup,rates],' ')], question:join([...bounds,ask],' '), includesBounds:true}
  }
  return {facts:[join([setup,rates],' ')], question:ask}
}

interface Departure {
  actor: Actor
  stage: Stage
  mark: Landmark
  time: NonNullable<ReturnType<StoryContext['known']>>
  position: NonNullable<ReturnType<StoryContext['known']>>
  rate: NonNullable<ReturnType<StoryContext['known']>>
}

function timedDeparture(ctx: StoryContext, actor: Actor): Departure | undefined {
  const [stage, stop] = actor.stages
  if (stage.start.kind !== 'time' || actor.stages.length > 2) return
  const time = ctx.known(stage.start.minutes,ctx.units.time)
  const rate = ctx.known(stage.rate,ctx.units.rate)
  const mark = namedOrigin(ctx,actor)
  const position = mark && ctx.known(mark.at,ctx.units.quantity)
  if (!time || time.cmp(0) < 0 || !rate || !mark || !position) return
  if (stop && (ctx.lesson.scene.environment !== 'road' || stop.start.kind !== 'time' ||
    ctx.known(stop.rate,ctx.units.rate)?.cmp(0) !== 0 ||
    ctx.known(stop.start.minutes,ctx.units.time)?.cmp(time) !== 1)) return
  return {actor, stage, mark, time, position, rate}
}

function departures(ctx: StoryContext, a: Departure, b: Departure): StatementStory | undefined {
  const {lesson, units, known, actorName, stageRate} = ctx
  const {scene, question} = lesson
  if (question.kind !== 'firstCoincidence' && question.kind !== 'separation') return
  const [first,second] = a.time.cmp(b.time) > 0 ? [b,a] : [a,b]
  if (first.time.cmp(0) !== 0 || first.mark === second.mark || !noExtraMarks(ctx,first.mark,second.mark)) return
  const river = scene.environment === 'river'
  const current = known(scene.current ?? '0', units.rate)
  if (!current || (river && current.cmp(0) === 0)) return
  const flow = river ? current.cmp(0) : 0
  const overGround = (d: Departure) => river ? d.rate.add(current) : d.rate
  const towardSecond = second.position.cmp(first.position)
  const ground1 = overGround(first), ground2 = overGround(second)
  if (!towardSecond || (!river && (!ground1.cmp(0) || !ground2.cmp(0)))) return
  const facts: Phrase[] = []
  const ordered: {time: Departure['time']; sentence: Phrase}[] = []
  for (const [index, d] of [first,second].entries()) {
    const {actor, stage, mark, time} = d
    if (stage.start.kind !== 'time') return
    const sign = d.rate.cmp(0)
    const onset = !index ? '' : time.cmp(0) === 0 ? tr('Одновременно', 'At the same time,') :
      ctx.bind({kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'}, undefined, 'opening')
    const subject = ctx.bind({kind:'actor',actorId:actor.id},undefined,'indefinite')
    let sentence: Phrase
    if (river) {
      if (sign === 0) {
        sentence = index === 0 && mark.label.length > 1
          ? say('{{1}} плывёт {{0}} вниз по течению.', '{{1}} drifts downstream {{0}}.',departurePlace(ctx,mark),
            ctx.bind({kind:'actor',actorId:actor.id},undefined,'opening'))
          : index === 0
          ? say('Из пункта {{0}} вниз по течению отправляется {{1}}.', 'From point {{0}}, {{1}} sets off downstream with the current.',place(ctx,mark),subject)
          : say('{{2}} из пункта {{0}} вниз по течению отправляется {{1}}.', '{{2}} {{1}} sets off downstream from point {{0}} with the current.',place(ctx,mark),subject,onset)
      } else {
        const course = sign === flow ? tr('по течению','downstream') : tr('против течения','upstream')
        const firstPosition = first.position.add(ground1.mul(second.time).div(minutesPerPeriod(scene.period)))
        const approaching = index === 1 && ground1.cmp(0) === second.position.cmp(firstPosition) &&
          ground2.cmp(0) === firstPosition.cmp(second.position)
        const departure = index === 0
          ? say('Из пункта {{0}} выходит {{1}} и держит курс {{2}}.', 'From point {{0}}, {{1}} sets off {{2}}.',place(ctx,mark),subject,course)
          : approaching
            ? say('{{2}} {{0}} навстречу {{3}} выходит {{1}}.',
              '{{2}} {{1}} sets off {{0}} towards {{3}}.',departurePlace(ctx,mark),subject,onset,
              ctx.bind({kind:'actor',actorId:first.actor.id},undefined,'dative'))
            : say('{{3}} из пункта {{0}} выходит {{1}} и держит курс {{2}}.', '{{3}} {{1}} leaves point {{0}} and heads {{2}}.',place(ctx,mark),subject,course,onset)
        sentence = join([departure, say('Скорость {{1}} в стоячей воде — {{0}}.', 'In still water, {{1}} travels at {{0}}.',stageRate(actor,stage,true),
          ctx.bind({kind:'actor',actorId:actor.id},undefined,'genitive'))],' ')
      }
    } else {
      const other = index ? first : second
      const direction = sign === other.position.cmp(d.position)
        ? say('в сторону пункта {{0}}','towards point {{0}}',place(ctx,other.mark))
        : say('в противоположную от пункта {{0}} сторону','away from point {{0}}',place(ctx,other.mark))
      sentence = index === 0
        ? say('{{0}} {{1}} из пункта {{2}} по прямой дороге {{3}} со скоростью {{4}}.',
          '{{0}} {{1}} from point {{2}} along a straight road {{3}} at {{4}}.',
          actorName(actor),roadVerb(actor),place(ctx,mark),direction,stageRate(actor,stage,true))
        : say('{{5}} из пункта {{2}} {{1}} {{0}} и движется {{3}} со скоростью {{4}}.',
          '{{5}} {{0}} {{1}} from point {{2}} {{3}} at {{4}}.',
          subject,roadVerb(actor),place(ctx,mark),direction,stageRate(actor,stage,true),onset)
    }
    ordered.push({time,sentence})
    const stop = actor.stages[1]
    if (stop?.start.kind === 'time') {
      if (usesCurrentStatementWording() && d === first) {
        ordered.push({time:known(stop.start.minutes,units.time)!, sentence:say('Через {{0}} после выезда {{1}} {{2}} останавливается.',
          '{{2}} stops {{0}} after setting off {{1}}.',ctx.amount(stop.start.minutes,units.time),departurePlace(ctx,mark),
          ctx.bind({kind:'actor',actorId:actor.id},undefined,'subject'))})
      } else ordered.push({time:known(stop.start.minutes,units.time)!, sentence:say('{{0}} останавливается через {{1}} после первого выезда.',
        '{{0}} stops {{1}} after the first departure.',actorName(actor),ctx.amount(stop.start.minutes,units.time))})
    }
  }
  ordered.sort((left,right) => left.time.cmp(right.time))
  facts.push(ordered[0].sentence, geography(ctx,first.mark,second.mark,flow), ...ordered.slice(1).map(event=>event.sentence))
  if (river) facts.push(say('Скорость течения — {{0}}.','The current flows at {{0}}.',
    ctx.amount(scene.current ?? '0',units.rate,true,{kind:'scene',field:'current',absolute:true})))
  const raft = river && first.actor.glyph === 'raft' && !first.rate.cmp(0) && statementSubjectName(lesson,first.actor) !== first.actor.name
  const roadStart = !river && usesCurrentStatementWording() && second.time.cmp(0) > 0
  const anchor = roadStart
    ? say('после выезда {{0}}', 'after {{1}} sets off',departurePlace(ctx,first.mark),ctx.bind({kind:'actor',actorId:first.actor.id},undefined,'subject'))
    : raft ? tr('после отправления плота','after the raft sets off') : river ? tr('после первого отправления','after the first departure') : tr('после первого выезда','after the first departure')
  const ask = question.kind === 'separation' ? say('Какое расстояние будет между ними через {{0}} {{1}}?',
    'How far apart will they be {{0}} {{1}}?',ctx.amount(question.minutes,units.time),anchor) :
    (question.ordinal ?? 1) === 1 && known(question.afterMinutes,units.time)?.cmp(0) === 0 &&
    known(question.separation ?? '0',units.quantity)?.cmp(0) === 0 ?
      say('Через сколько минут {{0}} они впервые встретятся?', 'How many minutes {{0}} will they first meet?',anchor) : undefined
  const stops = [first,second].filter(d => d.actor.stages.length === 2)
  if (usesCurrentStatementWording() && ask && !river && stops.length) {
    // Keep the terminal-stop assumption in the live question: it must
    // disappear from a previously linked reading if the actor starts again.
    const waiting = stops.map(d => say('После остановки {{0}} остаётся на месте до конца наблюдения.',
      'After stopping, {{0}} stays in the same place for the rest of the observation.',
      ctx.bind({kind:'actor',actorId:d.actor.id},undefined,'subject')))
    return {facts:[join(facts,' ')],question:join([...waiting,ask],' ')}
  }
  return {facts:[join(facts,' ')],question:ask}
}

export function encounterStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson} = ctx
  const {scene, question} = lesson
  const inverse = inverseEncounter(ctx)
  if (inverse) return inverse
  if ((scene.environment !== 'road' && scene.environment !== 'river') || scene.actors.length !== 2 ||
    scene.repeatRoute || lesson.observations?.length || lesson.eventFacts?.length || lesson.relations?.length ||
    !('firstId' in question) || !('secondId' in question) || question.firstId === question.secondId ||
    !scene.actors.every(ordinaryDeparture)) return
  const a = scene.actors.find(actor => actor.id === question.firstId), b = scene.actors.find(actor => actor.id === question.secondId)
  if (!a || !b) return
  const pursuit = pursuits(ctx,a,b) ?? speedDifference(ctx,a,b) ?? speedDifference(ctx,b,a)
  if (pursuit) return pursuit
  const first = timedDeparture(ctx,a), second = timedDeparture(ctx,b)
  return first && second ? departures(ctx,first,second) : undefined
}
