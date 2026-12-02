import type { Actor, Stage } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import { stockAnswerUnit } from '../domain/workRate'
import { stockQuestionDuration } from './durationQuestionUnit'
import { join, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'

type TimedStage = Stage & {start: Extract<Stage['start'], {kind: 'time' | 'afterPrevious'}>}

interface FlowChange {
  actor: Actor
  stage: TimedStage
  minute: Rational
  previous: Rational
  rate: Rational
}

function schedule(ctx: StoryContext): FlowChange[] | undefined {
  const changes: FlowChange[] = []
  for (const actor of ctx.lesson.scene.actors) {
    let minute: Rational | undefined
    let previous = q(0)
    for (const stage of actor.stages) {
      if (stage.graph || stage.docked || (stage.start.kind !== 'time' && stage.start.kind !== 'afterPrevious')) return
      const elapsed = ctx.known(stage.start.minutes, ctx.units.time)
      const rate = ctx.known(stage.rate, ctx.units.rate)
      if (!elapsed || !rate || elapsed.cmp(0) < 0) return
      const start = stage.start.kind === 'time' ? elapsed : minute?.add(elapsed)
      if (!start || (minute && start.cmp(minute) <= 0)) return
      changes.push({actor, stage: {...stage, start: stage.start}, minute: start, previous, rate})
      minute = start
      previous = rate
    }
  }
  // List closures before openings at a shared switch so the change of regime reads in order.
  return changes.sort((a, b) => a.minute.cmp(b.minute) || Number(b.rate.cmp(0) === 0) - Number(a.rate.cmp(0) === 0))
}

function clockParameter(change: FlowChange): string | undefined {
  const {start} = change.stage
  return start.kind === 'time' && typeof start.minutes === 'object' && 'param' in start.minutes
    ? start.minutes.param : undefined
}

function fixedStart(change: FlowChange): boolean {
  return change.minute.cmp(0) === 0 && change.stage.start.kind === 'time' && typeof change.stage.start.minutes === 'string'
}

function switchTime(ctx: StoryContext, change: FlowChange, sameTime: boolean): Phrase {
  if (sameTime) return tr('в тот же момент', 'at the same time')
  if (clockParameter(change) && change.minute.cmp(0) > 0) return say(
    'через {{0}} от начала отсчёта', '{{0}} after the start', ctx.amount(change.stage.start.minutes, ctx.units.time))
  const start = ctx.bind({kind: 'stage', actorId: change.actor.id, stageId: change.stage.id, field: 'start'})
  return change.stage.start.kind === 'afterPrevious'
    ? say('{{0}} для этой трубы', '{{0}} for this pipe', start) : start
}

function flowSentence(ctx: StoryContext, change: FlowChange, when: Phrase | undefined, sharedOpening: boolean): Phrase {
  const {actor, stage, rate, previous} = change
  const name = ctx.bind({kind: 'actor', actorId: actor.id}, undefined, 'opening')
  const direction = rate.cmp(0)
  if (!direction) {
    if (!when) return ''
    return previous.cmp(0) === 0
      ? say('{{0}} остаётся без расхода {{1}}.', '{{0}} has no flow {{1}}.', name, when)
      : say('{{0}} закрывается {{1}}.', '{{0}} closes {{1}}.', name, when)
  }

  const magnitude = ctx.stageRate(actor, stage, true)
  const flow = direction > 0
    ? say('пропускает в бак {{0}}', 'supplies water at {{0}}', magnitude)
    : say('отводит из бака {{0}}', 'lets water out at {{0}}', magnitude)
  if (sharedOpening) return say('{{0}} {{1}}.', '{{0}} {{1}}.', name, flow)
  if (!when) return say('{{0}} {{1}} с начала отсчёта.', '{{0}} {{1}} from the start.', name, flow)
  if (previous.cmp(0) === 0) return say('{{0}} открывается {{1}} и {{2}}.', '{{0}} opens {{1}} and {{2}}.', name, when, flow)
  return say('{{0}} {{1}} {{2}}.', '{{0}} {{2}} starting {{1}}.', name, when, flow)
}

export function tankStory(ctx: StoryContext): StatementStory | undefined {
  const {scene, question} = ctx.lesson
  if (scene.independentStocks || scene.landmarks.length || question.kind !== 'stockTarget' || !scene.actors.length ||
      scene.actors.some(actor => actor.glyph !== 'inlet' && actor.glyph !== 'outlet')) return
  const initialStock = scene.initialStock ?? '0'
  const initial = ctx.known(initialStock, ctx.units.quantity)
  const capacity = ctx.known(scene.extent, ctx.units.quantity)
  if (!initial || !capacity || capacity.cmp(0) <= 0 || initial.cmp(0) < 0 || initial.cmp(capacity) > 0) return
  const changes = schedule(ctx)
  if (!changes?.some(({rate}) => rate.cmp(0))) return

  const facts: Phrase[] = [say('В баке вместимостью {{0}} сначала {{1}} воды.',
    'A tank with a capacity of {{0}} contains {{1}} of water at the start.',
    ctx.amount(scene.extent, ctx.units.quantity, false, {kind: 'scene', field: 'extent'}),
    ctx.amount(initialStock, ctx.units.quantity, false, {kind: 'scene', field: 'initialStock'}))]
  const active = new Map<string, Rational>()
  let canFill = false
  let canDrain = false
  for (let first = 0; first < changes.length;) {
    let end = first + 1
    while (end < changes.length && changes[first].minute.cmp(changes[end].minute) === 0) end++
    const phase = changes.slice(first, end)
    const sharedOpening = phase.length > 1 && phase.length === scene.actors.length &&
      phase.every(change => fixedStart(change) && change.rate.cmp(0) !== 0)
    const timed = new Set<string>()
    const prose = phase.map(change => {
      active.set(change.actor.id, change.rate)
      const parameter = clockParameter(change)
      const sameTime = parameter !== undefined && timed.has(parameter)
      if (parameter !== undefined) timed.add(parameter)
      const when = fixedStart(change) ? undefined : switchTime(ctx, change, sameTime)
      return flowSentence(ctx, change, when, sharedOpening)
    })
    if (sharedOpening) prose.unshift(phase.length === 2 ? tr(
      'В начале отсчёта открывают обе трубы.', 'Both pipes are opened at the start.') : tr(
      'В начале отсчёта открывают все трубы.', 'All the pipes are opened at the start.'))
    // Apply every simultaneous change before determining the possible direction of water level.
    const net = [...active.values()].reduce((total, rate) => total.add(rate), q(0))
    canFill ||= net.cmp(0) > 0
    canDrain ||= net.cmp(0) < 0
    if (phase.every(change => change.previous.cmp(0) < 0 && change.rate.cmp(0) === 0) &&
        [...active.values()].some(rate => rate.cmp(0) > 0)) prose.push(tr(
      'Подача воды продолжается с прежним расходом.', 'Water keeps flowing into the tank at the same rate.'))
    facts.push(join(prose, ' '))
    first = end
  }
  const target = ctx.known(question.target, ctx.units.quantity)
  // Before a first downward crossing, spilling may cap the water available to drain.
  // Before an upward crossing, a spell with no water cannot create a deficit.
  if (canFill && (!target || target.cmp(initial) < 0)) facts.push(tr(
    'Если бак наполнится, лишняя вода перельётся через край.', 'If the tank fills, any excess water spills over the rim.'))
  if (canDrain && (!target || target.cmp(initial) > 0)) facts.push(tr(
    'Из пустого бака может вытекать только вода, которая в него поступает.', 'When the tank is empty, only water flowing into it can drain out.'))
  // Keep the shared question wording for authored exercises that reference it.
  // A target already present at time zero does not require the tank to fill or empty.
  if (target?.cmp(initial) !== 0) return {facts}
  const unit = stockQuestionDuration(stockAnswerUnit(ctx.lesson))
  return {facts, question: say(
    'Через сколько {{0}} от начала отсчёта в баке впервые будет {{1}} воды?',
    'How {{0}} after the start will the tank first contain {{1}} of water?',
    unit, ctx.amount(question.target, ctx.units.quantity))}
}
