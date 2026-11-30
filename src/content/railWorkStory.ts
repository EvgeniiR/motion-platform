import { q, type Rational } from '../domain/rational'
import { trainObservationSeconds } from '../domain/train'
import { usesCurrentStatementWording, usesExpandedSceneStoryWording, usesRevisedStatementWording, usesSceneStoryWording } from './statementWording'
import { minutesPerPeriod, type Actor, type Landmark, type Scalar, type Stage } from '../domain/model'
import { displayUnit } from '../domain/units'
import { tr } from '../i18n/messages'
import { soloOrderStory } from './soloOrderStory'
import { join, line, localPhrase, type Phrase, type StatementStory, type StoryContext } from './statementStory'
import { tankStory } from './tankStory'
import { measuredRailStory } from './measuredRailStory'

function subject(ctx: StoryContext, actor: Actor): Phrase {
  return ctx.bind({kind:'actor', actorId:actor.id}, undefined, 'opening')
}

function railStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson, units} = ctx
  const {scene, question} = lesson
  const [actor] = scene.actors
  if (scene.actors.length !== 1 || actor.glyph !== 'train' || actor.length === undefined ||
      actor.stages.length < 1 || actor.stages.length > 2 || actor.stages.some(s => s.graph || s.start.kind !== 'time' ||
        ctx.known(s.rate,units.rate)?.cmp(0) !== 1)) return
  const [first, next] = actor.stages
  if (first.start.kind !== 'time' || ctx.known(first.start.minutes,'min')?.cmp(0) !== 0) return
  const name = subject(ctx,actor)
  const markName = (m:Landmark) => ctx.bind({kind:'landmark',markId:m.id,field:'name'})
  const markAt = (m:Landmark) => ctx.amount(m.at,units.quantity,false,{kind:'landmark',markId:m.id,field:'coordinate'})
  const bridgeStart = scene.landmarks.find(m => m.role === 'bridgeStart')
  const bridgeEnd = scene.landmarks.find(m => m.role === 'bridgeEnd')
  const atBridgeStart = bridgeStart && ctx.equals(actor.initial,bridgeStart.at,units.quantity) &&
    ctx.known(bridgeStart.at,units.quantity)?.cmp(0) === 0
  const facts:Phrase[] = []
  const speed = ctx.stageRate(actor,first,true)
  if (question.kind === 'trainPassage' && question.actorId === actor.id && ctx.known(actor.length,units.quantity)) {
    const length = ctx.amount(actor.length,units.quantity)
    const crossesBridge = atBridgeStart && bridgeEnd && question.entryMarkId === bridgeStart.id && question.exitMarkId === bridgeEnd.id &&
      ctx.known(bridgeEnd.at,units.quantity)?.cmp(0) === 1
    if (crossesBridge) {
      const constant = usesCurrentStatementWording() && !next
      facts.push(localPhrase(constant ? '{{0}} длиной {{1}} проходит мост длиной {{2}} с постоянной скоростью {{3}}.'
        : '{{0}} длиной {{1}} въезжает на мост длиной {{2}} со скоростью {{3}}.',
        constant ? '{{0}} is {{1}} long and crosses a {{2}} bridge at a constant {{3}}.'
        : '{{0}} is {{1}} long and enters a {{2}} bridge at {{3}}.', name, length, markAt(bridgeEnd), speed))
    } else if (question.entryMarkId === question.exitMarkId && ctx.known(actor.initial,units.quantity)?.cmp(0) === 0) {
      const pole = scene.landmarks.find(m => m.id === question.entryMarkId)
      if (!pole || ctx.known(pole.at,units.quantity)?.cmp(0) !== 1) return
      if (usesCurrentStatementWording()) facts.push(localPhrase(
        next ? '{{0}} длиной {{1}} приближается {{4}} со скоростью {{2}}. В начале наблюдения от головы поезда до {{5}} остаётся {{3}}.'
          : '{{0}} длиной {{1}} приближается {{4}} с постоянной скоростью {{2}}. В начале наблюдения от головы поезда до {{5}} остаётся {{3}}.',
        '{{0}} is {{1}} long and travels {{4}} at {{2}}. At the start of the observation, its front is {{3}} from {{5}}.',
        name,length,speed,markAt(pole),ctx.bind({kind:'landmark',markId:pole.id,field:'name'},undefined,'towardsPlace'),
        ctx.bind({kind:'landmark',markId:pole.id,field:'name'},undefined,'ofPlace')))
      else facts.push(localPhrase('{{0}} длиной {{1}} движется со скоростью {{2}}. В начале наблюдения до отметки «{{4}}» от головы поезда остаётся {{3}}.',
        '{{0}} is {{1}} long and travels at {{2}}. At the start, the marker “{{4}}” is {{3}} ahead of the front of the train.', name, length, speed, markAt(pole),markName(pole)))
    } else return
    if (next) {
      if (next.start.kind !== 'time' || ctx.known(next.start.minutes,'min')?.cmp(0) !== 1) return
      if (usesCurrentStatementWording()) facts.push(localPhrase('Эта скорость сохраняется первые {{0}} наблюдения. Затем поезд движется с постоянной скоростью {{1}}.',
        'The train maintains that speed for the first {{0}}. It then travels at a constant {{1}}.',ctx.amount(next.start.minutes,'min'),ctx.stageRate(actor,next,true)))
      else facts.push(localPhrase('Через {{0}} после начала наблюдения поезд продолжает движение со скоростью {{1}}.',
        'After {{0}}, the train changes speed to {{1}}.', ctx.amount(next.start.minutes,'min'),ctx.stageRate(actor,next,true)))
    }
    if (usesCurrentStatementWording()) return {facts:[join(facts,' ')],question:crossesBridge
      ? tr('Через сколько секунд после въезда головы поезда на мост последний вагон полностью сойдёт с моста?',
        'How many seconds after the front of the train enters the bridge will the last carriage clear it?')
      : localPhrase('Сколько секунд пройдёт от появления головы поезда {{0}} до момента, когда мимо {{1}} пройдёт последний вагон?',
        'How many seconds pass between the front of the train reaching {{1}} and the last carriage clearing it?',
        ctx.bind({kind:'landmark',markId:question.entryMarkId,field:'name'},undefined,'atPlace'),
        ctx.bind({kind:'landmark',markId:question.entryMarkId,field:'name'},undefined,'ofPlace'))}
    return {facts:[join(facts,' ')], question: crossesBridge
      ? tr('Сколько секунд пройдёт от въезда головы поезда на мост до полного выхода последнего вагона?',
        'How many seconds pass between the front of the train entering the bridge and the last carriage clearing its far end?')
      : tr('Сколько секунд пройдёт от момента, когда голова поезда поравняется с отметкой, до полного прохода последнего вагона мимо неё?',
        'How many seconds pass between the front of the train reaching the marker and the last carriage clearing it?')}
  }
  if (!atBridgeStart || next || question.kind !== 'parameter' || typeof actor.length === 'string' ||
    !('param' in actor.length) || actor.length.param !== question.paramId || lesson.observations?.length !== 1) return
  const [reading] = lesson.observations
  if (reading.quantity.kind !== 'leftEnd' || reading.quantity.actorId !== actor.id || ctx.known(reading.value,units.quantity)?.cmp(0) !== 1) return
  if (usesCurrentStatementWording()) {
    const seconds = trainObservationSeconds(q(reading.minutes))
    const elapsed = seconds ? ctx.amount(seconds.toString(),'s') : ctx.amount(reading.minutes,'min')
    facts.push(localPhrase('{{0}} едет с постоянной скоростью {{1}}. Когда голова поезда въехала на мост, включили секундомер. Через {{2}} хвост поезда был в {{3}} от начала моста по ходу движения.',
      '{{0}} travels at a constant {{1}}. A stopwatch starts when the front of the train enters a bridge. {{2}} later, the rear of the train is {{3}} beyond the near end of the bridge.',
      name,speed,elapsed,ctx.amount(reading.value,units.quantity)))
    return {facts,question:tr('Какова длина поезда?','How long is the train?'),includesObservations:true}
  }
  // The observed rear position is independent of the far bridge landmark, even if their coordinates agree.
  facts.push(localPhrase('{{0}} движется с постоянной скоростью {{1}}. Когда голова поезда въехала на мост, включили секундомер. Через {{2}} хвост поезда оказался в {{3}} от начала моста по направлению движения.',
    '{{0}} travels at a constant {{1}}. A stopwatch starts as the front enters a bridge. After {{2}}, the rear of the train is {{3}} past the near end of the bridge.',
    name, speed, ctx.amount(reading.minutes,'min'), ctx.amount(reading.value,units.quantity)))
  return {facts,question:tr('Какова длина поезда?', 'How long is the train?'),includesObservations:true}
}

function legacyTankStory(ctx:StoryContext): StatementStory | undefined {
  const {scene,question} = ctx.lesson
  if (scene.independentStocks || question.kind !== 'stockTarget' || scene.actors.length !== 2 ||
    scene.actors.some(a => a.stages.length < 1 || a.stages.length > 2 || !['inlet','outlet'].includes(a.glyph))) return
  const initial = scene.initialStock ?? '0'
  if (!ctx.known(initial,ctx.units.quantity) || !ctx.known(scene.extent,ctx.units.quantity)) return
  const capacity = ctx.amount(scene.extent,ctx.units.quantity,false,{kind:'scene',field:'extent'})
  const stock = ctx.amount(initial,ctx.units.quantity,false,{kind:'scene',field:'initialStock'})
  const facts:Phrase[] = [line(localPhrase('В баке вместимостью {{0}} первоначально было {{1}} воды', 'A tank with a capacity of {{0}} initially contains {{1}} of water',capacity,stock))]
  const operating:Phrase[] = []
  const changes:{time:NonNullable<ReturnType<StoryContext['known']>>; source:Scalar; action:Phrase; afterSwitch?:Phrase}[] = []
  for (const actor of scene.actors) {
    const name = subject(ctx,actor)
    for (const [i,stage] of actor.stages.entries()) {
      if (stage.graph || stage.start.kind !== 'time') return
      const time = ctx.known(stage.start.minutes,'min')
      const rate = ctx.known(stage.rate,ctx.units.rate)
      if (!time || !rate || time.cmp(0) < 0 || (i === 1 && rate.cmp(0) !== 0) || (i === 0 && rate.cmp(0) === 0)) return
      const magnitude = ctx.stageRate(actor,stage,true)
      const flow = rate.cmp(0) > 0 ? localPhrase('{{0}} наполняет бак со скоростью {{1}}', '{{0}} supplies water at {{1}}',name,magnitude)
        : localPhrase('{{0}} отводит воду со скоростью {{1}}','{{0}} carries water away at {{1}}',name,magnitude)
      if (time.cmp(0) === 0) operating.push(line(flow))
      else {
        const when = ctx.amount(stage.start.minutes,'min')
        const action = rate.cmp(0) === 0
          ? localPhrase('{{0}} закрывается через {{1}} после начала отсчёта.', '{{0}} closes {{1}} after timing begins.',name,when)
          : localPhrase('{{0}} открывается через {{1}} после начала отсчёта и пропускает {{2}}.',
            '{{0}} opens {{1}} after timing begins. Its flow rate is {{2}}.',name,when,magnitude)
        if (rate.cmp(0) && actor.glyph !== (rate.cmp(0) > 0 ? 'inlet' : 'outlet')) return
        const afterSwitch = rate.cmp(0) < 0 ? localPhrase('Одновременно открывается {{0}}, и вода вытекает со скоростью {{1}}.',
          'At the same time, {{0}} opens and water flows out at {{1}}.', ctx.bind({kind:'actor',actorId:actor.id},undefined,'subject'), magnitude) : undefined
        changes.push({time, source:stage.start.minutes, action, afterSwitch})
      }
    }
  }
  changes.sort((a,b) => a.time.cmp(b.time))
  // Combine a closure and opening only when their start times share the same source.
  const closing = changes.find(change => !change.afterSwitch)
  const opening = changes.find(change => change.afterSwitch)
  const shared = closing && opening && changes.length === 2 && operating.length === 1 &&
    typeof closing.source === 'object' && 'param' in closing.source &&
    typeof opening.source === 'object' && 'param' in opening.source && closing.source.param === opening.source.param
  if (usesCurrentStatementWording() && operating.length === 2) facts.push(tr('Обе трубы открывают одновременно.', 'Both pipes are opened at the same time.'))
  facts.push(join([...operating,...(shared ? [closing.action,opening.afterSwitch!] : changes.map(c=>c.action))], ' '))
  if (!ctx.equals(question.target,scene.extent,ctx.units.quantity)) facts.push(tr('Если бак наполнится, лишняя вода перельётся через край.', 'If the tank fills up, any excess water spills over the rim.'))
  return {facts:[join(facts,' ')]}
}

function workshopStory(ctx:StoryContext): StatementStory | undefined {
  const {scene,question} = ctx.lesson
  if (scene.independentStocks || question.kind !== 'stockTarget' || displayUnit(scene.unit,'en') !== 'item' ||
      scene.actors.length !== 2 || !ctx.known(scene.extent,ctx.units.quantity) ||
      !ctx.equals(scene.initialStock ?? '0','0',ctx.units.quantity)) return
  const workers:{actor:Actor; stage:Stage; at:Rational; rate:Rational}[] = []
  for (const actor of scene.actors) {
    const [stage] = actor.stages
    if (actor.stages.length !== 1 || stage.graph || stage.start.kind !== 'time') return
    const rate = ctx.known(stage.rate,ctx.units.rate)
    const at = ctx.known(stage.start.minutes,'min')
    if (!at || !rate || rate.cmp(0) !== 1) return
    workers.push({actor,stage,at,rate})
  }
  workers.sort((a,b) => a.at.cmp(b.at))
  const [first, second] = workers
  if (first.at.cmp(0) !== 0 || second.at.cmp(0) !== 1 || second.stage.start.kind !== 'time') return
  if (usesCurrentStatementWording()) {
    const schedule = localPhrase(
      'Мастерской нужно изготовить партию изделий — {{0}} Сначала за работу берётся {{1}} с производительностью {{2}}. Через {{3}}, если заказ ещё не готов, присоединяется {{4}} с производительностью {{5}}.',
      'A workshop has an order for {{0}} {{1}} starts making the items at {{2}}. After {{3}}, {{4}} joins in at {{5}} if any work remains.',
      line(ctx.amount(scene.extent,ctx.units.quantity,false,{kind:'scene',field:'extent'})),ctx.actorName(first.actor),ctx.stageRate(first.actor,first.stage),
      ctx.amount(second.stage.start.minutes,'min'),ctx.actorName(second.actor),ctx.stageRate(second.actor,second.stage))
    let sharedItem = tr('Они могут работать вдвоём над одним изделием. При совместной работе их производительности складываются.',
      'They can work on the same item together. When they work together, their rates add.')
    if (!usesRevisedStatementWording()) {
      const target = ctx.known(question.target,ctx.units.quantity)
      const remainder = target?.sub(first.rate.mul(second.at).div(minutesPerPeriod(scene.period)))
      const secondShare = remainder?.mul(second.rate).div(first.rate.add(second.rate))
      sharedItem = !secondShare || (secondShare.cmp(0) > 0 && secondShare.denominator !== 1n)
        ? tr('Они могут работать вдвоём над одним изделием. При этом их производительности складываются.',
          'They can also work on the same item together, combining their rates.') : ''
    }
    return {facts:[join([schedule,sharedItem],' ')]}
  }
  return {facts:[localPhrase('В мастерской нужно изготовить партию изделий — {{0}} Сначала работает только {{1}} ({{2}}). Через {{3}} за работу берётся и {{4}} ({{5}}).',
    'A workshop has an order for {{0}} {{1}} starts work at {{2}}. After {{3}}, {{4}} joins in, producing {{5}}.',
    line(ctx.amount(scene.extent,ctx.units.quantity,false,{kind:'scene',field:'extent'})), ctx.actorName(first.actor),ctx.stageRate(first.actor,first.stage),
    ctx.amount(second.stage.start.minutes,'min'),ctx.actorName(second.actor),ctx.stageRate(second.actor,second.stage))]}
}

export function railWorkStory(ctx:StoryContext): StatementStory | undefined {
  if (ctx.lesson.workComparison || ctx.lesson.scene.repeatRoute) return
  switch (ctx.lesson.scene.environment) {
    case 'rail': return (usesExpandedSceneStoryWording() ? measuredRailStory(ctx) : undefined) ?? railStory(ctx)
    case 'tank': return usesSceneStoryWording() ? tankStory(ctx) : legacyTankStory(ctx)
    case 'work': return soloOrderStory(ctx) ?? workshopStory(ctx)
  }
}
