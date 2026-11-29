import { eventFactReading } from '../domain/eventFacts'
import { riverCurrent, minutesPerPeriod, shoreRate, type Actor, type Lesson, type Stage } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { resolveQuantity, sceneUnits } from '../domain/units'
import { Contradiction, format, reader, Unproved, type Problem, type Step, unitName } from './facts'
import type { Premises } from './intervals'

function cue(lesson: Lesson, actor: Actor, stage: Stage, minutes: string) {
  const trigger = stage.start
  if (trigger.kind === 'reaches') {
    const mark = lesson.scene.landmarks.find(m => m.id === trigger.markId)!
    const source = lesson.scene.actors.find(a => a.id === trigger.actorId)!
    return {minutes, markId:mark.id, caption:source.name + ' у отметки «' + mark.label + '»'}
  }
  if (lesson.scene.environment === 'tank' && lesson.scene.independentStocks && stage === actor.stages.at(-1))
    return {minutes, caption:actor.name + ' · ёмкость наполнена'}
  return {minutes, caption:actor.name + ' начинает этап ' + (actor.stages.indexOf(stage) + 1)}
}

/** On every feasible trajectory the observed stage occurs. Its explicitly
 * stated clock time is known even if a common velocity is still free. */
export function statedMeasurementEnds(problem: Problem): Step[] {
  const read = reader(problem)
  const steps: Step[] = []
  for (const fact of problem.eventFacts ?? []) {
    if (fact.kind !== 'elapsed') continue
    const actor = problem.scene.actors.find(actor => actor.stages.some(stage => stage.id === fact.toStageId))
    const stage = actor?.stages.find(stage => stage.id === fact.toStageId)
    if (!actor || stage?.start.kind !== 'time') continue
    try {
      const at = read(stage.start.minutes, 'min').exact()
      steps.push({title:'Конец измерения', body:'Последнее положение участника «' + actor.name +
        '» в этом измерении зафиксировано через ' + format(at) + ' мин от начала отсчёта.',
        moment:{minutes:at.toString(), caption:'Конец измерения · ' + actor.name}})
    } catch (error) {
      if (!(error instanceof Unproved)) throw error
    }
  }
  return steps
}

/** Check the actual scene at the named starts. Numerical steps and their replay
 * instants may reach the class only after the candidate-agreement check. */
export function checkEventFacts(lesson: Lesson, proof: Premises): Step[] {
  if (!lesson.eventFacts?.length) return []
  const simulation = compileScene(lesson)
  const steps: Step[] = []
  const described = new Set<string>()
  const units = sceneUnits(lesson.scene)
  for (const fact of lesson.eventFacts) {
    const {actual, expected, unit} = eventFactReading(lesson, simulation, fact)
    if (!actual) throw new Contradiction('Указанное в условии событие не наступает при этих значениях.')
    if (actual.cmp(expected) !== 0) throw new Contradiction('При указанном событии получается '
      + format(actual) + ' ' + unitName(unit) + ', а в условии дано ' + format(expected) + ' ' + unitName(unit) + '.')
    const targetId = fact.kind === 'elapsed' ? fact.toStageId : fact.stageId
    const actor = lesson.scene.actors.find(a => a.stages.some(s => s.id === targetId))!
    const end = actor.stages.findIndex(s => s.id === targetId)
    const at = simulation.observedFrames!.get(targetId)!
    if (lesson.scene.environment === 'river') {
      const start = fact.kind === 'elapsed' ? Math.max(0, actor.stages.findIndex(s => s.id === fact.fromStageId)) : 0
      for (let i = start + 1; i <= end; i++) {
        const current = actor.stages[i]
        const previous = actor.stages[i - 1]
        if (described.has(current.id)) continue
        const trigger = current.start
        if (!previous.docked && (trigger.kind !== 'reaches' || trigger.actorId !== actor.id)) continue
        const from = proof.starts.get(previous.id)!.time
        const to = proof.starts.get(current.id)!.time
        const elapsed = to.sub(from)
        let body: string
        if (previous.docked) {
          if (elapsed.cmp(0) === 0) continue
          body = 'Стоянка длится ' + format(elapsed) + ' мин. Следующий этап начинается в момент '
            + format(from) + ' + ' + format(elapsed) + ' = ' + format(to) + ' мин.'
        } else {
          const own = resolveQuantity(previous.rate, lesson.parameters, units.rate)
          const flow = resolveQuantity(riverCurrent(lesson.scene, actor), lesson.parameters, units.rate)
          const speed = shoreRate('river', own, flow).abs()
          if (speed.cmp(0) === 0) continue
          const periods = elapsed.div(minutesPerPeriod(lesson.scene.period))
          const distance = speed.mul(periods)
          body = 'Скорость относительно берега по модулю равна ' + format(speed) + ' ' + unitName(units.rate)
            + '. Делим путь на скорость: ' + format(distance) + ' ÷ ' + format(speed) + ' = ' + format(periods)
            + (lesson.scene.period === 'hour' ? ' ч, или ' + format(elapsed) + ' мин.' : ' мин.')
        }
        described.add(current.id)
        const moment = cue(lesson, actor, current, to.toString())
        steps.push({title:moment.caption, body, moment})
      }
    }
    let body: string
    if (fact.kind === 'elapsed') {
      const from = simulation.observedFrames!.get(fact.fromStageId)!
      body = (lesson.scene.independentStocks && lesson.scene.environment === 'tank' ? 'При наполнении ёмкостей' : 'По движению участников') + ' два события наступают на ' + format(from.time) + '-й и ' + format(at.time)
        + '-й минутах. Разность ' + format(at.time) + ' − ' + format(from.time) + ' = ' + format(actual) + ' мин.'
    } else {
      const name = lesson.scene.actors.find(a => a.id === fact.actorId)!.name
      body = 'По движению участников событие наступает на ' + format(at.time) + '-й минуте. К этому моменту «'
        + name + '» проходит ' + format(actual) + ' ' + unitName(unit) + '.'
    }
    steps.push({title:'Проверяем измерение по этапам', body, moment:cue(lesson, actor, actor.stages[end], at.time.toString())})
  }
  return steps
}
