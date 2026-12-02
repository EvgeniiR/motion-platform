import { appLocale } from '../i18n/locale'
import { displayLesson } from '../content/builtinLocale'
import { tr } from '../i18n/messages'
import { clockStartField, setClockStart } from '../domain/clock'
import { projectGraphMotion } from '../domain/graphSegment'
import {
  containsParameterValue, isAccumulation, parameterDomain, parameterIds,
  type Actor, type Lesson, type Scalar,
} from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits, unitConversion } from '../domain/units'
import { velocityObservationLabel } from '../domain/velocityScene'
import { workRunLabel } from '../content/workComparisonText'

export interface VariantInput {id: string; label: string; unit: string; value: string}

interface Binding extends VariantInput {write: (value: string) => void}
type Add = (id: string, label: string, unit: string, value: string, write: (value: string) => void) => void

function equalLiterals(a: Scalar | undefined, b: Scalar | undefined) {
  return typeof a === 'string' && typeof b === 'string' && q(a).cmp(b) === 0
}

export class VariantValueError extends RangeError {}

function invalid(label: string): never {
  throw new VariantValueError(tr('Недопустимое значение величины «{{0}}».', 'Invalid value for “{{0}}”.', label))
}

/** A vertex owns the next stage's start. Its ordinate continues across a
 * horizontal segment: a declared stop must stay a stop when the height moves. */
export function graphInputId(stageId: string, field: 'minutes' | 'to') {
  return 'graph:' + stageId + ':' + field
}

function graphBindings(lesson: Lesson, actor: Actor, add: Add) {
  const {question, scene} = lesson
  const stages = actor.stages
  for (const [index, stage] of stages.entries()) {
    const graph = stage.graph
    const next = stages[index + 1]
    if (!graph || next?.start.kind !== 'time' || typeof next.start.minutes !== 'string') continue
    const asked = question.kind === 'graphSpeed' ? question.stageId : undefined
    const label = tr('График «{{0}}», вершина {{1}}', 'Graph for “{{0}}”, vertex {{1}}', actor.name, index + 2)
    if (!asked || asked === stage.id || asked === next.id) {
      const start = next.start
      add(graphInputId(stage.id, 'minutes'), label + tr(', время', ', time'), 'min', graph.endMinutes, value => {
        graph.endMinutes = value
        start.minutes = value
      })
    }
    if (equalLiterals(graph.from, graph.to)) continue
    const governed = [graph]
    let end = index + 1
    while (end < stages.length) {
      const following = stages[end].graph
      if (!following || following.quantity !== graph.quantity || !equalLiterals(following.from, graph.to)) break
      if (!equalLiterals(following.from, following.to)) break
      governed.push(following)
      end++
    }
    const following = stages[end]?.graph
    const joins = following?.quantity === graph.quantity && equalLiterals(following.from, graph.to)
    if (asked && !stages.slice(index, end + (joins ? 1 : 0)).some(s => s.id === asked)) continue
    const ordinate = graph.quantity === 'distance' ? tr(', путь', ', distance')
      : unitConversion(scene.unit, 'km/h') ? tr(', скорость', ', speed') : tr(', координата', ', position')
    add(graphInputId(stage.id, 'to'), label + ordinate, scene.unit, graph.to, value => {
      graph.to = value
      for (const plateau of governed.slice(1)) plateau.from = plateau.to = value
      if (joins) following.from = value
    })
  }
}

/** Bind writes to the supplied lesson. Only varyLesson invokes them, on its own
 * copy. Named references keep their authored units, even inside expressions.
 * Literal factors and offsets inside arithmetic have no independent identity. */
function bindings(lesson: Lesson): Binding[] {
  const {scene, question} = lesson
  const units = sceneUnits(scene)
  const rows: Binding[] = []
  const add: Add = (id, label, unit, raw, write) => {
    rows.push({id, label, unit, value:q(raw).toString(), write})
  }
  const used = new Set<string>()
  const fixed = new Set<string>()
  function refs(value: Scalar | undefined, ids = used) {
    if (value !== undefined) for (const id of parameterIds(value)) ids.add(id)
  }
  function scalar(id: string, label: string, unit: string, raw: Scalar | undefined, write: (value: string) => void) {
    refs(raw)
    if (typeof raw !== 'string' || q(raw).cmp(0) === 0) return
    const sign = q(raw).cmp(0)
    add(id, label, unit, raw, value => {
      if (q(value).cmp(0) !== sign) invalid(label)
      write(value)
    })
  }

  // In independent experiments, only the measured durations determine the
  // requested run's duration. Changing all workloads leaves that answer fixed.
  if (lesson.workComparison) {
    for (const fact of lesson.workComparison.facts) {
      const run = fact.kind === 'completion' ? fact.run : fact.longer
      const label = fact.kind === 'completion' ? tr('Время опыта «{{0}}»', 'Time for trial “{{0}}”', workRunLabel(lesson, run))
        : tr('На сколько дольше опыт «{{0}}»', 'Extra time for trial “{{0}}”', workRunLabel(lesson, run))
      scalar('work:' + fact.id + ':value', label, fact.unit, fact.value, v => { fact.value = v })
    }
    return rows
  }

  function knownQuantity(value: Scalar) {
    if (parameterIds(value).some(id => !lesson.parameters.some(p => p.id === id && p.given))) return
    return resolveQuantity(value, lesson.parameters, units.quantity)
  }
  if (scene.repeatRoute) {
    const repeat = scene.repeatRoute
    scalar('repeatRoute:returnMinutes',tr('Длительность обратного пути', 'Return trip duration'),'min',repeat.returnMinutes, value => { repeat.returnMinutes = value })
  }
  const clock = scene.environment === 'clock'
  const field = clock ? clockStartField(lesson) : undefined
  if (clock) {
    refs(scene.extent, fixed)
    if (field?.editable) {
      const [h, m] = field.time.split(':').map(Number)
      add('clock:start', tr('Начало отсчёта (минут после 12:00)', 'Starting time (minutes after 12:00)'), 'min', String(h % 12 * 60 + m), value => {
        const minutes = q(value)
        if (minutes.denominator !== 1n || minutes.cmp(0) < 0 || minutes.cmp(720) >= 0) invalid(tr('Время на часах', 'Clock time'))
        const hours = minutes.div(60).floor() || 12n
        if (!setClockStart(lesson, hours + ':' + minutes.mod(60).toString().padStart(2, '0'))) invalid(tr('Время на часах', 'Clock time'))
      })
    }
  }
  if (scene.environment === 'ring') scalar('scene:extent', tr('Длина круга', 'Lap length'), units.quantity, scene.extent, v => { scene.extent = v })
  if (scene.environment === 'river') scalar('scene:current', tr('Скорость течения', 'Current speed'), units.rate, scene.current, v => { scene.current = v })
  const marks = new Set<string>()
  if (question.kind === 'arrival') marks.add(question.markId)
  if (question.kind === 'trainPassage') {
    marks.add(question.entryMarkId)
    marks.add(question.exitMarkId)
  }
  if (isAccumulation(scene.environment)) {
    const whole = question.kind === 'stockTarget' && equalLiterals(question.target, scene.extent)
    const sameSource = question.kind === 'stockTarget' && typeof scene.extent === 'object' && 'param' in scene.extent &&
      typeof question.target === 'object' && 'param' in question.target && scene.extent.param === question.target.param
    // Independent authored sources may coincide in this lesson's units. When
    // they describe a full tank, preserve that family without inventing a link.
    const target = question.kind === 'stockTarget' ? knownQuantity(question.target) : undefined
    const coincident = !whole && !sameSource && target && knownQuantity(scene.extent)?.cmp(target) === 0
    const oneJob = displayUnit(units.quantity, 'en') === 'job' && knownQuantity(scene.extent)?.cmp(1) === 0
    if (oneJob || coincident) refs(scene.extent, fixed)
    else if (whole || scene.environment === 'tank') {
      scalar('scene:extent', scene.environment === 'tank' ? tr('Вместимость ёмкости', 'Tank capacity') : tr('Объём заказа', 'Job size'),
        units.quantity, scene.extent, v => {
          scene.extent = v
          if (whole) question.target = v
        })
    }
    scalar('scene:initialStock', tr('Начальное количество', 'Initial amount'), units.quantity, scene.initialStock, v => { scene.initialStock = v })
    if (question.kind === 'stockTarget') {
      if (coincident) refs(question.target, fixed)
      else if (!whole) scalar('question:target', tr('Заданный уровень', 'Target level'), units.quantity, question.target, v => { question.target = v })
    }
  }
  for (const actor of scene.actors) {
    if (field) refs(actor.initial, fixed)
    else if (!isAccumulation(scene.environment) && !actor.stages[0]?.graph) {
      // Independent coordinates that coincide at departure do not establish
      // an editable link. Keep the coincidence in this family of problems.
      if (!scene.landmarks.some(mark => equalLiterals(mark.at, actor.initial)) &&
          !scene.actors.some(other => other !== actor && equalLiterals(other.initial, actor.initial))) {
        scalar('actor:' + actor.id + ':initial', tr('Начальная координата «{{0}}»', 'Starting position of “{{0}}”', actor.name), units.quantity, actor.initial, v => { actor.initial = v })
      }
    }
    scalar('actor:' + actor.id + ':current', tr('Скорость течения в опыте «{{0}}»', 'Current speed in trial “{{0}}”', actor.name), units.rate, actor.current, v => { actor.current = v })
    scalar('actor:' + actor.id + ':length', tr('Длина «{{0}}»', 'Length of “{{0}}”', actor.name), units.quantity, actor.length, v => { actor.length = v })
    for (const [i, stage] of actor.stages.entries()) {
      const start = stage.start
      const prefix = 'stage:' + stage.id
      const label = tr('«{{0}}», этап {{1}}', '“{{0}}”, stage {{1}}', actor.name, i + 1)
      if (start.kind === 'reaches') marks.add(start.markId)
      else if (start.kind === 'distance') scalar(prefix + ':distance', label + tr(', путь до начала', ', distance before start'), units.quantity, start.distance, v => { start.distance = v })
      else if (clock) refs(start.minutes, fixed)
      else if (!actor.stages[i - 1]?.graph) {
        scalar(prefix + ':minutes', label + (start.kind === 'time' ? tr(', начало', ', start') : tr(', время после предыдущего этапа', ', time after previous stage')),
          'min', start.minutes, v => { start.minutes = v })
      }
      if (clock || stage.docked || actor.glyph === 'raft') refs(stage.rate, fixed)
      else if (!stage.graph) scalar(prefix + ':rate', label + (isAccumulation(scene.environment) ? tr(', темп', ', rate') : tr(', скорость', ', speed')),
        units.rate, stage.rate, v => { stage.rate = v })
    }
    graphBindings(lesson, actor, add)
  }
  for (const mark of scene.landmarks) {
    if (marks.has(mark.id) && !scene.actors.some(a => equalLiterals(a.initial, mark.at)) &&
        !lesson.observations?.some(o => (o.quantity.kind === 'position' || o.quantity.kind === 'leftEnd') && equalLiterals(o.value, mark.at))) {
      scalar('landmark:' + mark.id + ':at', tr('Координата «{{0}}»', 'Position of “{{0}}”', mark.label), units.quantity, mark.at, v => { mark.at = v })
    }
  }
  if (question.kind === 'averageSpeed') {
    scalar('question:fromMinutes', tr('Начало промежутка', 'Start of interval'), 'min', question.fromMinutes, v => { question.fromMinutes = v })
    if ('toMinutes' in question)
      scalar('question:toMinutes', tr('Конец промежутка', 'End of interval'), 'min', question.toMinutes, v => { question.toMinutes = v })
  }
  if ('minutes' in question) scalar('question:minutes', tr('Момент времени в вопросе', 'Time asked about'), 'min', question.minutes, v => { question.minutes = v })
  if ('afterMinutes' in question) scalar('question:afterMinutes', tr('Начало отсчёта событий', 'Start counting events at'), 'min', question.afterMinutes, v => { question.afterMinutes = v })
  if (question.kind === 'firstCoincidence') {
    if (clock) refs(question.separation, fixed)
    else scalar('question:separation', tr('Заданное расстояние', 'Given distance'), units.quantity, question.separation, v => { question.separation = v })
  }
  for (const [i, obs] of (lesson.observations ?? []).entries()) {
    const prefix = 'observation:' + obs.id
    const label = tr('Наблюдение ', 'Observation ') + (i + 1)
    scalar(prefix + ':minutes', label + tr(', время', ', time'), 'min', obs.minutes, v => { obs.minutes = v })
    if ((obs.quantity.kind === 'position' || obs.quantity.kind === 'leftEnd') && scene.landmarks.some(m => equalLiterals(m.at, obs.value))) continue
    const name = velocityObservationLabel(scene, obs.quantity.kind)?.toLowerCase() ??
      {stock:tr('количество', 'amount'), position:tr('координата', 'position'), leftEnd:tr('координата левого конца', 'left end position'), distance:tr('путь', 'distance')}[obs.quantity.kind]
    scalar(prefix + ':value', label + ', ' + name, units.quantity, obs.value, v => { obs.value = v })
  }
  for (const [i, fact] of (lesson.eventFacts ?? []).entries()) {
    const prefix = 'event:' + fact.id
    const label = tr('Наблюдение за этапами ', 'Stage observation ') + (i + 1)
    if (fact.kind === 'elapsed') scalar(prefix + ':minutes', label + tr(', время', ', time'), 'min', fact.minutes, v => { fact.minutes = v })
    else scalar(prefix + ':distance', label + tr(', путь', ', distance'), units.quantity, fact.distance, v => { fact.distance = v })
  }
  for (const [i, relation] of (lesson.relations ?? []).entries()) {
    for (const side of ['left', 'right'] as const) {
      const label = tr('Равенство ', 'Equation ') + (i + 1) + (side === 'left' ? tr(', левая часть', ', left side') : tr(', правая часть', ', right side'))
      scalar('relation:' + relation.id + ':' + side, label, relation.unit, relation[side], v => { relation[side] = v })
    }
  }
  const parameters: Binding[] = []
  for (const p of lesson.parameters) {
    if (!p.given || !used.has(p.id) || fixed.has(p.id) || question.kind === 'parameter' && question.paramId === p.id) continue
    const original = q(p.value)
    const domain = parameterDomain(p)
    if (original.cmp(0) === 0 || domain?.min !== undefined && domain.max !== undefined && q(domain.min).cmp(domain.max) === 0) continue
    parameters.push({id:'parameter:' + p.id, label:p.label, unit:p.unit, value:original.toString(), write(value) {
      const number = q(value)
      if (number.cmp(0) !== original.cmp(0) || !containsParameterValue(domain, number)) invalid(p.label)
      p.value = value
    }})
  }
  return [...parameters, ...rows]
}

export function variantInputs(lesson: Lesson): VariantInput[] {
  return bindings(displayLesson(lesson)).map(({id, label, unit, value}) => ({id, label, unit, value}))
}

export function varyLesson(lesson: Lesson, values: Record<string, string>): Lesson {
  const copy = structuredClone(lesson)
  const available = new Map(bindings(copy).map(binding => [binding.id, binding]))
  for (const [id, raw] of Object.entries(values)) {
    const binding = available.get(id)
    if (!binding) throw new VariantValueError(tr('Одну из величин в этом варианте нельзя менять.', 'One quantity in this variant can’t be changed.'))
    if (typeof raw !== 'string') invalid(binding.label)
    const value = q(raw).toString()
    if (binding.value === value) continue
    try {
      binding.write(value)
    } catch (error) {
      // Bind writes to raw fields. Use the same label as the teacher's input
      // when explaining why an edited field is outside its allowed range.
      if (error instanceof VariantValueError && appLocale() === 'en')
        invalid(variantInputs(lesson).find(input => input.id === id)?.label ?? binding.label)
      throw error
    }
  }
  for (const [i, actor] of copy.scene.actors.entries()) {
    for (const [j, stage] of actor.stages.entries()) {
      const graph = stage.graph
      if (!graph) continue
      const original = lesson.scene.actors[i].stages[j].graph!
      if (stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string' ||
          q(graph.endMinutes).cmp(stage.start.minutes) <= 0 || q(graph.to).cmp(graph.from) !== q(original.to).cmp(original.from)) {
        invalid(tr('Вершина графика', 'Graph vertex'))
      }
    }
  }
  return projectGraphMotion(copy)
}
