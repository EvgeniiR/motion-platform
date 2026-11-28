import { generateStatement, generateStatementQuestion } from '../content/statement'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import { isAccumulation, type Lesson } from '../domain/model'
import { q, Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { at } from '../solver/answers'
import { excludedCyclicMatches } from '../solver/cyclic'
import { number, project, reader, type Linear } from '../solver/facts'
import { premises } from '../solver/intervals'
import { analyzeWorkComparison } from '../solver/workComparison'
import { solve, type Solution } from '../solver/solve'
import { variantInputs, varyLesson, type VariantInput } from './sources'
import { fitsVariantValues, variantBasis, variantCount, variantStorageLimits, variantValuesKey, type StoredVariant, type VariantValues } from './model'
import type { CheckedVariant, VariantProgress, VariantRequest, VariantResult } from './engine'

const answerNumber = /[−-]?\d+(?:[.,]\d+|\/\d+)?/gu

/** Preserve units and all components of a compound answer. Round with integer arithmetic. */
export function approximateVariantAnswer(answer:string): string | undefined {
  let changed = false
  const rounded = answer.replace(answerNumber, token => {
    if (!token.includes('/')) return token
    changed = true
    const value = q(token.replace('−', '-'))
    const scale = 1000n
    const scaled = (2n * value.abs().numerator * scale + value.denominator) / (2n * value.denominator)
    const decimals = (scaled % scale).toString().padStart(3, '0').replace(/0+$/, '')
    return (scaled !== 0n && value.numerator < 0n ? '−' : '') + String(scaled / scale) + (decimals ? ',' + decimals : '')
  })
  return changed ? rounded : undefined
}

const proofFailure = {
  unsupported: 'Решатель пока не выводит точный ответ для этой задачи.',
  inconsistent: 'Указанные данные противоречат друг другу.',
  unreachable: 'При этих данных событие из вопроса не наступает.',
  underdetermined: 'Указанных данных недостаточно для единственного ответа.',
}
const sameNumbers = 'Эти числа уже есть в исходной задаче или в подборке.'
const sameAnswer = 'Такой ответ уже есть в исходной задаче или в подборке.'
const methodWarning = 'Изменился ход решения. Сравните этапы разбора с исходной задачей.'
const formatWarning = 'Запись точного ответа отличается по сложности от исходной задачи.'
const fixedNumberWarning = 'В авторском тексте есть числа, введённые вручную. Проверьте их перед печатью.'
const MAX_ATTEMPTS = 640

function numberPattern(text:string) { return text.replace(answerNumber, '#') }
function wordPattern(text:string) { return text.match(/[\p{L}]+/gu)?.join(' ') ?? '' }

function ordering(points:{id:string; value:Rational}[]) {
  const groups:string[][] = []
  const sorted = [...points].sort((a,b) => a.value.cmp(b.value))
  for (const [index, point] of sorted.entries()) {
    if (!index || point.value.cmp(sorted[index - 1].value) !== 0) groups.push([])
    groups[groups.length - 1].push(point.id)
  }
  return groups
}

/** A value read directly at a measured time, an interpolation and an
 * extrapolation can share the same final algebraic proof text. */
function measurementProfile(lesson:Lesson) {
  const times = (lesson.observations ?? []).map(o => ({id:o.id, value:q(o.minutes)}))
  if (!times.length) return
  const quantities = new Map<string,typeof times>()
  for (const o of lesson.observations ?? []) {
    const id = JSON.stringify(o.quantity)
    const group = quantities.get(id) ?? []
    group.push({id:o.id, value:q(o.value)})
    quantities.set(id, group)
  }
  if ('minutes' in lesson.question) {
    try {
      const value = resolveQuantity(lesson.question.minutes, lesson.parameters.filter(p => p.given), 'min')
      times.push({id:'@question', value})
    } catch { /* A symbolic cutoff has no known order among the stated times. */ }
  }
  return [ordering(times), [...quantities.values()].map(ordering)]
}

function knownSign(value:Linear) { return value.terms.size ? null : value.constant.cmp(0) }

function physicalProfile(lesson:Lesson, solution:Solution) {
  if (lesson.workComparison) {
    const {rates} = analyzeWorkComparison(lesson)
    return [rates.first && rates.second && rates.first.cmp(rates.second)]
  }
  const problem = project(lesson)
  const read = reader(problem)
  const units = sceneUnits(lesson.scene)
  const changes = lesson.scene.actors.map(actor => actor.stages.slice(1).map((stage, i) => {
    try {
      return read(stage.rate, units.rate).minus(read(actor.stages[i].rate, units.rate)).exact().cmp(0)
    } catch { return null }
  }))
  const question = lesson.question
  try {
    const proof = premises(problem)
    const bounds = [...proof.starts].map(([id,start]) => ({id:'stage:' + id, value:start.time}))
    const asked = 'minutes' in question ? read(question.minutes, units.time) : undefined
    if (asked && !asked.terms.size) bounds.push({id:'question', value:asked.constant})
    for (const [i, step] of solution.steps.entries()) {
      if (step.moment) bounds.push({id:'proof:' + i, value:q(step.moment.minutes)})
    }
    // These are actual stage rates in the external frame (including a current
    // or a mooring) and their sum for a stock, using only proved linear terms.
    const regimes = proof.intervals.map(interval => {
      const motions = [...interval.actors.values()]
      const flow = isAccumulation(lesson.scene.environment)
        ? knownSign(motions.reduce((sum,m) => sum.plus(m.rate), number(0))) : null
      const stages = motions.map(m => [m.next, knownSign(m.rate)])
      if (!('firstId' in question)) return [stages, flow]
      const first = interval.actors.get(question.firstId)!
      const second = interval.actors.get(question.secondId)!
      const position = first.position.minus(second.position)
      const rate = first.rate.minus(second.rate)
      const until = asked && !asked.terms.size && asked.constant.cmp(interval.start) >= 0 &&
        (!interval.end || asked.constant.cmp(interval.end) <= 0) ? asked.constant : interval.end
      const orderAtEnd = until && knownSign(at(first, until.sub(interval.start), proof).minus(at(second, until.sub(interval.start), proof)))
      return [stages, flow, knownSign(position), knownSign(rate), orderAtEnd]
    })
    let skipped:string | undefined
    if ((lesson.scene.environment === 'clock' || lesson.scene.environment === 'ring') && question.kind === 'firstCoincidence') {
      const cutoff = read(question.afterMinutes, units.time).exact()
      const distance = read(question.separation ?? '0', units.quantity).exact()
      skipped = cutoff.cmp(0) ? excludedCyclicMatches(proof, question, cutoff, distance) : '0'
    }
    return [changes, ordering(bounds), regimes, skipped]
  } catch {
    // Inverse measurements can establish the answer before an absolute
    // trajectory is known. The proved steps and evidence still define its method.
    return [changes]
  }
}

/** The solver exposes proof events, rejected roots, branch-specific explanations and
 * evidence rows. Compare these, including the named participants and runs, in order. */
function methodProfile(solution:Solution, lesson:Lesson): string {
  const ev = solution.evidence
  const evidence = ev?.kind === 'route' ? [ev.kind, ev.quantity, ev.rows.map(r => numberPattern(r.caption))]
    : ev?.kind === 'trainPassage' ? [ev.kind, ev.direction, ev.origin, ev.rows.map(r => r.reason)]
    : ev && [ev.kind, ev.rows.map(r => r.reason)]
  const steps = solution.steps.map(s => [
    numberPattern(s.title), s.established?.parameterId, s.moment?.workRun, s.moment?.markId,
    s.moment && numberPattern(s.moment.caption), wordPattern(s.body),
  ])
  const graphs = lesson.scene.actors.map(a => a.stages.map(s => s.graph &&
    [s.graph.quantity, q(s.graph.to).cmp(s.graph.from), s.graph.direction]))
  return JSON.stringify([lesson.question.kind, evidence, steps, graphs, measurementProfile(lesson), physicalProfile(lesson, solution), wordPattern(generateStatementQuestion(lesson))])
}

function answerProfile(answer:string) {
  return Array.from(answer.matchAll(answerNumber), ([text]) => ({
    sign: q(text.replace('−', '-')).cmp(0),
    form: text.includes('/') ? 'fraction' : /[.,]/.test(text) ? 'decimal' : 'integer',
    sizes: text.replace(/^[−-]/u, '').split(/[.,/]/u).map(part => part.length),
  }))
}

function balancedAnswer(original:ReturnType<typeof answerProfile>, candidate:string):boolean {
  const next = answerProfile(candidate)
  return original.length > 0 && next.length === original.length && original.every((base, i) =>
    base.sign === next[i].sign && base.form === next[i].form && next[i].sizes.every((length, j) => length <= base.sizes[j] + 1))
}

function normalizeCondition(text:string):string {
  return text.normalize('NFC').replace(/\s+/gu, ' ').replace(/[−–]/gu, '-').trim()
}

function inspectStatement(doc:StatementSource) {
  const rendered = resolveStatement(doc)
  if (rendered.mode === 'plain') throw new Error('Числа в текстовом условии не связаны с задачей. Верните автоматическое условие или добавьте связанные поля.')
  if (rendered.missing) throw new Error('Исправьте отсутствующие ссылки в авторском условии.')
  if (doc.statement) {
    // A set of references alone cannot certify the printed problem: placing
    // the slower rider's speed in the pursuer's sentence reverses the result.
    // Preserve the author's framing around an intact, freshly resolved task.
    const core = normalizeCondition(generateStatement(doc.lesson))
    const authored = normalizeCondition(rendered.text)
    const offset = authored.indexOf(core)
    const before = offset < 0 ? '' : authored.slice(0, offset).trim()
    const after = offset < 0 ? '' : authored.slice(offset + core.length).trim()
    if (offset < 0 || !doc.statement.nodes.some(n => n.kind === 'reference') ||
        (before && !/[.!?:»)]$/u.test(before)) || /[=<>?]/u.test(before + after)) {
      throw new Error('Не удалось подтвердить смысл авторского условия. Верните связанные фразы исходной задачи. Вступление можно оставить.')
    }
  }
  return rendered.text
}

interface Basis {
  doc:StatementSource
  inputs:VariantInput[]
  original:VariantValues
  statement:string
  solution:Solution
  method:string
  answerForm:ReturnType<typeof answerProfile>
  warnings:string[]
}

function prepare(doc:StatementSource):Basis {
  const statement = inspectStatement(doc)
  const solution = solve(doc.lesson)
  if (solution.status !== 'solved') throw new Error(proofFailure[solution.status])
  const inputs = variantInputs(doc.lesson)
  if (!inputs.length) throw new Error('В условии нет связанных числовых данных для замены.')
  const original = Object.fromEntries(inputs.map(i => [i.id, i.value]))
  if (variantBasis(doc).length > variantStorageLimits.basisLength)
    throw new Error('Слишком много числовых данных для сохранения подборки.')
  return {doc, inputs, original, statement, solution,
    method:methodProfile(solution, doc.lesson), answerForm:answerProfile(solution.answer),
    warnings:doc.statement?.nodes.some(n => n.kind === 'text' && /\d/u.test(n.text)) ? [fixedNumberWarning] : []}
}

function canonical(base:Basis, patch:VariantValues):VariantValues {
  const values:VariantValues = {}
  for (const [id, raw] of Object.entries(patch)) {
    if (!Object.hasOwn(base.original, id)) throw new Error('В наборе есть неизвестное или скрытое поле.')
    try {
      if (typeof raw !== 'string' || raw.length > 128 || /e/i.test(raw)) throw new Error()
      const value = q(raw.replace('−', '-')).toString()
      if (value !== base.original[id]) values[id] = value
    } catch {
      throw new Error('Введите целое число, десятичную или обыкновенную дробь.')
    }
  }
  if (!Object.keys(values).length) throw new Error(sameNumbers)
  if (!fitsVariantValues(values)) throw new Error('Запись числа слишком длинная для карточки.')
  return values
}

interface Used { numbers:Set<string>; statements:Set<string>; answers:Set<string> }

function check(base:Basis, stored:StoredVariant, used:Used):CheckedVariant {
  const values = canonical(base, stored.values)
  if (used.numbers.has(variantValuesKey(values))) throw new Error(sameNumbers)
  const lesson = varyLesson(base.doc.lesson, values)
  const statement = resolveStatement({...base.doc, lesson}).text
  if (used.statements.has(statement)) throw new Error('При этих числах условие на карточке совпадает с уже имеющимся.')
  if (base.doc.statement) inspectStatement({...base.doc, lesson})
  if (Object.keys(values).length > 1) {
    // Simultaneous edits must not hide a changed premise behind another visible edit.
    for (const id of Object.keys(values)) {
      const without = varyLesson(base.doc.lesson, {...values, [id]:base.original[id]})
      if (resolveStatement({...base.doc, lesson:without}).text === statement)
        throw new Error('Одно из изменённых чисел не отражается в условии на карточке.')
    }
  }
  const solution = solve(lesson)
  if (solution.status !== 'solved') throw new Error(proofFailure[solution.status])
  if (used.answers.has(solution.answer)) throw new Error(sameAnswer)
  const warnings = [...base.warnings]
  if (methodProfile(solution, lesson) !== base.method) warnings.push(methodWarning)
  if (!balancedAnswer(base.answerForm, solution.answer)) warnings.push(formatWarning)
  if (stored.source === 'generated' && (warnings.includes(methodWarning) || warnings.includes(formatWarning)))
    throw new Error('Способ решения или сложность точного ответа отличается от исходной задачи.')
  return {values, source:stored.source, lesson, statement, answer:solution.answer, solution, warnings}
}

function remember(used:Used, card:CheckedVariant) {
  used.numbers.add(variantValuesKey(card.values))
  used.statements.add(card.statement)
  used.answers.add(card.answer)
}

function errorReason(error:unknown):string {
  return error instanceof Error && /[А-Яа-яЁё]/u.test(error.message) ? error.message : 'Эти числа не задают допустимый вариант задачи.'
}

/** Scale compatible measurements together so an inverse problem can retain its
 * rational roots. Interleave individual changes to obtain different ratios too. */
function* proposals(inputs:VariantInput[]): Generator<VariantValues> {
  const timeUnits = new Set(['s', 'min', 'h', 'd'])
  const times = inputs.filter(i => timeUnits.has(displayUnit(i.unit, 'en')))
  const quantities = inputs.filter(i => !times.includes(i))
  const byUnit = new Map<string,VariantInput[]>()
  for (const input of inputs) {
    const unit = displayUnit(input.unit, 'en')
    const group = byUnit.get(unit) ?? []
    group.push(input)
    byUnit.set(unit, group)
  }
  const groups = [inputs, times, quantities, ...byUnit.values()].filter(g => g.length >= 2)
  const pairs:VariantInput[][] = []
  for (let i = 0; i < Math.min(inputs.length, 8); i++)
    for (let j = i + 1; j < Math.min(inputs.length, 8); j++) pairs.push([inputs[i], inputs[j]])
  const factors = ['1/2','2','3/2','3/4','5/4','4/3','2/3','5/3','3','4/5','6/5','5/2','1/3','4','5','6','5/6','7/6','7/4','9/4']
  for (let pass = 0; pass < 48; pass++) {
    const factor = q(factors[pass % factors.length])
    for (const group of groups) yield scaled(group, factor)
    for (const input of inputs) {
      const current = q(input.value)
      const step = new Rational(BigInt(pass + 1), current.denominator)
      yield {[input.id]:current.add(step).toString()}
      yield {[input.id]:current.sub(step).toString()}
      yield scaled([input], factor)
    }
    for (const pair of pairs) yield scaled(pair, factor)
  }
}

function scaled(group:VariantInput[], factor:Rational):VariantValues {
  return Object.fromEntries(group.map(i => [i.id, q(i.value).mul(factor).toString()]))
}

type Report = (progress:VariantProgress, snapshot?:VariantResult)=>void
export async function executeVariants(doc:StatementSource, request:VariantRequest, report:Report, signal?:AbortSignal):Promise<VariantResult> {
  const result:VariantResult = {entries:[], added:[], invalid:[], message:'', status:'ok'}
  const requested = request.kind === 'search' ? request.count : request.kind === 'teacher' ? 1 : 0
  let attempts = 0
  const progress = (snapshot = false) => report({attempts, found:result.added.length, requested}, snapshot ? result : undefined)
  function stop():VariantResult {
    return {...result, status:'cancelled', message:'Подбор остановлен.'}
  }
  try {
    if (request.kind === 'search' && (!Number.isInteger(requested) || requested < 1 || requested > variantCount.max)) {
      return {...result, status:'rejected', message:'Для одного подбора укажите от 1 до 40 карточек.'}
    }
    const base = prepare(doc)
    const used = {numbers:new Set<string>(), answers:new Set([base.solution.answer]), statements:new Set([base.statement])}
    for (const [index, stored] of (request.existing ?? []).entries()) {
      if (signal?.aborted) return stop()
      try {
        const checked = check(base, stored, used)
        result.entries.push(checked)
        remember(used, checked)
      } catch (error) {
        result.invalid.push({index, reason:errorReason(error)})
      }
    }
    progress(true)
    if (request.kind === 'check') return result
    if (request.kind === 'teacher') {
      try {
        const checked = check(base, {values:request.values, source:'teacher'}, used)
        result.added.push(checked)
      } catch (error) {
        return {...result, status:'rejected', message:errorReason(error)}
      }
      return result
    }
    const tried = new Set(used.numbers)
    for (const excluded of request.excluded ?? []) {
      try { tried.add(variantValuesKey(canonical(base, excluded))) } catch { /* An obsolete exclusion cannot name a current candidate. */ }
    }
    for (const proposal of proposals(base.inputs)) {
      if (signal?.aborted) return stop()
      const identity = variantValuesKey(Object.fromEntries(Object.entries(proposal).filter(([id,value]) => value !== base.original[id])))
      if (tried.has(identity)) continue
      tried.add(identity)
      attempts++
      try {
        const checked = check(base, {values:proposal, source:'generated'}, used)
        result.added.push(checked)
        remember(used, checked)
        progress(true)
      } catch {
        // A candidate only joins the set after its full, independent proof.
      }
      if (result.added.length >= requested || attempts >= MAX_ATTEMPTS) break
      if (attempts % 16 === 0) {
        progress()
        // Browser calls have a dedicated worker. This also supports cancellation in headless callers.
        await new Promise<void>(resolve => setTimeout(resolve, 0))
      }
    }
    if (signal?.aborted) return stop()
    const cutoffAlreadyMatches = base.solution.steps.some(step => step.body.includes('Этот момент не входит в счёт'))
    if (!result.added.length && cutoffAlreadyMatches) return {...result, status:'short',
      message:'В исходной задаче нужное положение уже достигнуто к началу отсчёта событий. При сохранении этого шага подбор не дал карточек с другим ответом. Можно ввести свои числа.'}
    if (result.added.length < requested) return {...result, status:'short',
      message:result.added.length ? 'Подходящих вариантов найдено меньше, чем запрошено. Можно добавить свои числа.'
        : 'С проверенными числами не найдено новых карточек с другим ответом и тем же ходом решения. Можно ввести свои числа.'}
    return result
  } catch (error) {
    return {...result, status:'unavailable', message:errorReason(error)}
  }
}
