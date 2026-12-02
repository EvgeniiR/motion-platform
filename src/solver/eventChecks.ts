import type { Rational } from '../domain/rational'
import { waterEventCheck } from './waterEventCheck'
import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { fillExperimentCapacity } from '../domain/fillExperiments'
import { divisionText } from './notation'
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
    return {minutes, markId:mark.id, caption:tr('{{0}} у отметки «{{1}}»', '{{0}} at landmark {{1}}', actorProseName(source, 'start'), mark.label)}
  }
  if (lesson.scene.environment === 'tank' && lesson.scene.independentStocks && stage === actor.stages.at(-1))
    return {minutes, caption:tr('{{0}} · ёмкость наполнена', '{{0}} · tank full', actor.name)}
  if (actor.stages[actor.stages.indexOf(stage) - 1]?.docked && !stage.docked)
    return {minutes, caption:tr('Конец стоянки · {{0}}', 'End of the stop · {{0}}', actor.name)}
  return {minutes, caption:tr('{{0}} начинает этап {{1}}', '{{0}} starts stage {{1}}', actorProseName(actor, 'start'), actor.stages.indexOf(stage) + 1)}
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
      steps.push({title:tr('Конец измерения', 'End of the measurement'),
        body:tr('Последнее положение участника «{{0}}» в этом измерении зафиксировано через {{1}} мин от начала отсчёта.',
          'The final position of {{0}} in this measurement was recorded at {{1}} min.', actorProseName(actor), format(at)),
        moment:{minutes:at.toString(), caption:tr('Конец измерения · {{0}}', 'End of the measurement · {{0}}', actor.name)}})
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
  const daily = lesson.scene.period === 'day'
  const timeUnit = unitName(daily ? 'd' : 'min')
  const clock = (minutes: Rational) => format(daily ? minutes.div(minutesPerPeriod('day')) : minutes)
  for (const fact of lesson.eventFacts) {
    const {actual, expected, unit} = eventFactReading(lesson, simulation, fact)
    if (!actual) throw new Contradiction(tr('Указанное в условии событие не наступает при этих значениях.', 'With these values, the event described in the problem never occurs.'))
    if (actual.cmp(expected) !== 0) throw new Contradiction(tr('При указанном событии получается {{0}} {{1}}, а в условии дано {{2}} {{1}}.',
      'At this event the calculated value is {{0}} {{1}}, but the given value is {{2}} {{1}}.', format(actual), unitName(unit), format(expected)))
    const targetId = fact.kind === 'elapsed' ? fact.toStageId : fact.stageId
    const actor = lesson.scene.actors.find(a => a.stages.some(s => s.id === targetId))!
    const end = actor.stages.findIndex(s => s.id === targetId)
    const at = simulation.observedFrames!.get(targetId)!
    const waterCheck = waterEventCheck(lesson,fact,actor,proof,actual,at.time)
    if (waterCheck?.moment) described.add(targetId)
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
          body = tr('Стоянка длится {{0}} мин. Следующий этап начинается в момент {{1}} + {{0}} = {{2}} мин.',
            'The stop lasts {{0}} min. The next stage starts at {{1}} + {{0}} = {{2}} min.', format(elapsed), format(from), format(to))
        } else {
          const own = resolveQuantity(previous.rate, lesson.parameters, units.rate)
          const flow = resolveQuantity(riverCurrent(lesson.scene, actor), lesson.parameters, units.rate)
          const speed = shoreRate('river', own, flow).abs()
          if (speed.cmp(0) === 0) continue
          const periods = elapsed.div(minutesPerPeriod(lesson.scene.period))
          const distance = speed.mul(periods)
          body = tr('Скорость относительно берега равна {{0}} {{1}}. Делим путь на скорость: {{2}} ÷ {{0}} = {{3}}',
            'The speed relative to the bank is {{0}} {{1}}. Divide distance by speed to find the time, {{2}} ÷ {{0}} = {{3}}',
            format(speed), unitName(units.rate), format(distance), format(periods))
            + (lesson.scene.period === 'hour' ? tr(' ч, или {{0}} мин.', ' h, or {{0}} min.', format(elapsed)) : tr(' мин.', ' min.'))
        }
        described.add(current.id)
        const moment = cue(lesson, actor, current, to.toString())
        steps.push({title:moment.caption, body, moment})
      }
    }
    if (waterCheck) {
      steps.push({...waterCheck,moment:waterCheck.moment ?? cue(lesson,actor,actor.stages[end],at.time.toString())})
      continue
    }
    let body: string
    if (fact.kind === 'elapsed') {
      const from = simulation.observedFrames!.get(fact.fromStageId)!
      if ((lesson.scene.environment === 'river' || lesson.scene.environment === 'lake') && actual.cmp(0)===0)
        body = tr('Оба события произошли через {{0}} мин от начала отсчёта, что соответствует условию одновременности.',
          'Both events occur {{0}} min after the start, as the simultaneity condition requires.',format(at.time))
      else if ((lesson.scene.environment === 'river' || lesson.scene.environment === 'lake') && from.time.cmp(0)===0) {
        body = tr('От начала отсчёта до указанного события прошло {{0}} мин. Это совпадает с измерением.', 'The event occurs {{0}} min after time zero, in agreement with the measurement.',format(actual))
      } else body = tr('Первое событие происходит при t = {{0}} {{3}}, второе — при t = {{1}} {{3}}. Между ними проходит {{1}} − {{0}} = {{2}} {{3}}.',
        'The first event occurs at t = {{0}} {{3}} and the second at t = {{1}} {{3}}. The time between them is {{1}} − {{0}} = {{2}} {{3}}.',
        clock(from.time), clock(at.time), clock(actual), timeUnit)
      if (lesson.scene.environment === 'tank' && lesson.scene.independentStocks) {
        const first = lesson.scene.actors.find(a => a.stages.some(s => s.id === fact.fromStageId))!
        const firstStage = first.stages.find(s => s.id === fact.fromStageId)!
        if (firstStage === first.stages.at(-1) && end === actor.stages.length-1) {
          const time = (pipe:Actor) => {
            const volume = resolveQuantity(fillExperimentCapacity(pipe)!,lesson.parameters,units.quantity)
            const rate = resolveQuantity(pipe.stages[0].rate,lesson.parameters,units.rate)
            return divisionText(volume,rate) + (lesson.scene.period === 'hour' ? ' × 60' : '')
          }
          body = tr('Проверим время наполнения каждого бака. {{0}}: {{1}} = {{2}} {{7}}. {{3}}: {{4}} = {{5}} {{7}}. Разность {{5}} − {{2}} = {{6}} {{7}} совпадает с условием.',
            'Check the filling time for each tank. {{0}}: {{1}} = {{2}} {{7}}. {{3}}: {{4}} = {{5}} {{7}}. The difference of {{5}} − {{2}} = {{6}} {{7}} agrees with the given time difference.',
            first.name,time(first),clock(from.time),actor.name,time(actor),clock(at.time),clock(actual),timeUnit)
        }
      }
    } else {
      const observed = lesson.scene.actors.find(a => a.id === fact.actorId)!
      body = tr('Событие происходит при t = {{0}} мин. Путь к этому моменту ({{1}}) равен {{2}} {{3}}.',
        'The event occurs at {{0}} min. By then {{1}} has travelled {{2}} {{3}}.', format(at.time), actorProseName(observed), format(actual), unitName(unit))
    }
    steps.push({title:tr('Сверяем результат с измерением', 'Check the result against the measurement'), body, moment:cue(lesson, actor, actor.stages[end], at.time.toString())})
  }
  return steps
}
