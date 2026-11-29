import { withAppLocale, type AppLocale } from '../i18n/locale'
import { displayLesson, withCanonicalCatalogWording } from '../content/builtinLocale'
import { tr } from '../i18n/messages'
import { generateStatement, generateStatementQuestion } from '../content/statement'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import { withClassroomStatementWording, withPreviousStatementWording, withReleasedStatementWording, type StatementEdition } from '../content/statementWording'
import { withVariantTitle } from '../content/variantTitles'
import { isAccumulation, type Lesson } from '../domain/model'
import { describeDomainError, DomainError } from '../domain/errors'
import { q, Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { at } from '../solver/answers'
import { excludedCyclicMatches } from '../solver/cyclic'
import { number, project, reader, type Linear } from '../solver/facts'
import { premises, type Premises } from '../solver/intervals'
import { analyzeWorkComparison } from '../solver/workComparison'
import { solve, type Solution } from '../solver/solve'
import { VariantValueError, variantInputs, varyLesson, type VariantInput } from './sources'
import { catalogStatementLocales, catalogVariantSource, catalogWordingInputs, catalogWordingUsesSpeedProfileFigure } from './catalogVariantStatement'
import { checkCountAnswer, checkCountFacts } from './countFacts'
import { speedProfileFigureValues, speedProfileProposals } from './speedProfileVariants'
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
    return (scaled !== 0n && value.numerator < 0n ? '−' : '') + String(scaled / scale) + (decimals ? tr(',', '.') + decimals : '')
  })
  return changed ? rounded : undefined
}

const proofFailure = () => ({
  unsupported: tr('Для этой задачи приложение пока не находит точный ответ.', 'The app can’t find an exact answer for this problem yet.'),
  inconsistent: tr('Указанные данные противоречат друг другу.', 'The givens contradict one another.'),
  unreachable: tr('При этих данных событие, о котором спрашивается в задаче, не произойдёт.', 'The event in the question does not occur with these givens.'),
  underdetermined: tr('Указанных данных недостаточно для единственного ответа.', 'The givens do not determine a unique answer.'),
})
const sameNumbers = () => tr('Эти числа уже есть в исходной задаче или в подборке.', 'These numbers already appear in the source problem or this set.')
const sameAnswer = () => tr('Такой ответ уже есть в исходной задаче или в подборке.', 'This answer already appears in the source problem or this set.')
const methodWarning = () => tr('Изменился ход решения. Сравните этапы разбора с исходной задачей.', 'The solution method has changed. Compare the steps with the source problem.')
const formatWarning = () => tr('Точный ответ отличается от исходного по форме записи или сложности.', 'The exact answer differs from the original in form or complexity.')
const fixedNumberWarning = () => tr('Числа, введённые в условие вручную, сохранятся на карточках. Проверьте их перед печатью.', 'Numbers typed directly into the statement stay the same on the cards. Check them before printing.')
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

function reachesTerminalReturn(lesson:Lesson, proof:Premises, read:ReturnType<typeof reader>) {
  const {question, scene} = lesson
  if ((scene.environment !== 'lake' && scene.environment !== 'river') ||
      (question.kind !== 'position' && question.kind !== 'distance')) return false
  const actor = scene.actors.find(candidate => candidate.id === question.actorId)
  const finish = actor?.stages.at(-1)
  if (!actor || actor.stages.length < 3 || finish?.start.kind !== 'reaches' || finish.start.actorId !== actor.id) return false
  const arrival = proof.starts.get(finish.id)
  const motion = proof.intervals.at(-1)?.actors.get(actor.id)
  return arrival !== undefined && arrival.time.cmp(0) > 0 && motion !== undefined &&
    knownSign(motion.rate) === 0 && knownSign(motion.position.minus(read(actor.initial, scene.unit))) === 0
}

function physicalProfile(lesson:Lesson, solution:Solution) {
  if (lesson.workComparison) {
    const {rates} = analyzeWorkComparison(lesson)
    return {features:[rates.first && rates.second && rates.first.cmp(rates.second)]}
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
    return {features:[changes, ordering(bounds), regimes, skipped], terminalReturn:reachesTerminalReturn(lesson, proof, read)}
  } catch {
    // Inverse measurements can establish the answer before an absolute
    // trajectory is known. The proved steps and evidence still define its method.
    return {features:[changes]}
  }
}

/** The solver exposes proof events, rejected roots, branch-specific explanations and
 * evidence rows. Compare these, including the named participants and runs, in order. */
function methodProfile(solution:Solution, lesson:Lesson): {key:string; terminalReturn?:boolean} {
  const graphs = lesson.scene.actors.map(a => a.stages.map(s => s.graph &&
    [s.graph.quantity, q(s.graph.to).cmp(s.graph.from), s.graph.direction]))
  // The description order is the speed-profile answer. Compare the shape of the given trace.
  if (lesson.question.kind === 'speedProfile') return {key:JSON.stringify([lesson.question.kind, graphs])}
  const ev = solution.evidence
  const evidence = ev?.kind === 'route' ? [ev.kind, ev.quantity, ev.rows.map(r => numberPattern(r.caption))]
    : ev?.kind === 'trainPassage' ? [ev.kind, ev.direction, ev.origin, ev.rows.map(r => r.reason)]
    : ev?.kind === 'graphSpeed' ? [ev.kind, ev.quantity]
    : ev?.kind === 'encounterParameter' ? [ev.kind, ev.reading.kind, ev.reading.seriesIndex, ev.rows.map(r => r.reason)]
    : ev && [ev.kind, ev.rows.map(r => r.reason)]
  const steps = solution.steps.map(s => [
    numberPattern(s.title), s.established?.parameterId, s.moment?.workRun, s.moment?.markId,
    s.moment && numberPattern(s.moment.caption), s.methodKey ?? wordPattern(s.body),
  ])
  const {features, terminalReturn} = physicalProfile(lesson, solution)
  return {key:JSON.stringify([lesson.question.kind, evidence, steps, graphs, measurementProfile(lesson), features, wordPattern(generateStatementQuestion(lesson))]), terminalReturn}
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

function verificationWording<T>(locale:AppLocale, edition:StatementEdition, render:() => T):T {
  return withAppLocale(locale, () => {
    if (edition === 'original') return withCanonicalCatalogWording(() => withPreviousStatementWording(render))
    if (edition === 'released') return withReleasedStatementWording(render)
    if (edition === 'classroom') return withClassroomStatementWording(render)
    return render()
  })
}

type StatementRendering = {edition:StatementEdition; locale:AppLocale}
const statementRenderings = (['current', 'classroom', 'released', 'original'] as const).flatMap(edition =>
  (['ru', 'en'] as const).map(locale => ({edition, locale})))

function unverifiedStatement() {
  return new VariantValueError(tr('Не удалось проверить, что ваше условие совпадает с данными сцены. Для карточек можно использовать условие по сцене.', 'Couldn’t verify that your statement matches the scene data. You can use the statement from the scene for the cards.'))
}

function displayedStatementForCheck(doc:StatementSource):string {
  const rendered = verificationWording('ru', 'current', () => resolveStatement(doc))
  if (rendered.mode === 'plain') throw new VariantValueError(tr('Числа в вашем условии не связаны с данными сцены. Используйте условие по сцене или вставьте в свой текст ссылки на данные.', 'The numbers in your statement aren’t linked to the scene data. Use the statement from the scene or insert links to the givens in your text.'))
  if (rendered.missing) throw new VariantValueError(tr('В условии есть ссылки на данные, которых уже нет. Исправьте ссылки, чтобы подготовить варианты.', 'Your statement refers to data that’s no longer available. Fix those references to prepare variants.'))
  return rendered.text
}

function matchesGeneratedStatement(doc:StatementSource, {locale, edition}:StatementRendering):boolean {
  return verificationWording(locale, edition, () => {
    const actual = resolveStatement(doc)
    return !actual.missing && normalizeCondition(actual.text) === normalizeCondition(generateStatement(doc.lesson))
  })
}

function approvedRenderings(doc:StatementSource):StatementRendering[] {
  if (!doc.statement) return []
  if (!doc.statement.nodes.some(node => node.kind === 'reference')) throw unverifiedStatement()
  const matches = statementRenderings.filter(rendering => matchesGeneratedStatement(doc, rendering))
  if (!matches.length) throw unverifiedStatement()
  return matches
}

interface Basis {
  doc:StatementSource
  inputs:VariantInput[]
  original:VariantValues
  statement:string
  renderings:readonly StatementRendering[]
  sourceId?:string
  catalogWording:boolean
  figureValues:VariantValues
  solution:Solution
  method:ReturnType<typeof methodProfile>
  answerForm:ReturnType<typeof answerProfile>
  warnings:string[]
}

function prepare(doc:StatementSource):Basis {
  const statement = displayedStatementForCheck(doc)
  const sourceId = catalogVariantSource(doc)
  const catalogWording = doc.statement !== undefined && sourceId !== undefined
  const renderings = catalogWording ? [] : approvedRenderings(doc)
  checkCountFacts(doc.lesson, sourceId)
  const solution = verificationWording('ru', 'original', () => solve(doc.lesson))
  if (solution.status !== 'solved') throw new VariantValueError(proofFailure()[solution.status])
  checkCountAnswer(doc.lesson, sourceId, solution.answerKey)
  const inputs = catalogWording ? catalogWordingInputs(doc) : variantInputs(doc.lesson)
  if (!inputs.length) throw new VariantValueError(tr('В условии нет числовых данных, которые можно менять в вариантах.', 'The statement has no numerical givens that can vary.'))
  const original = Object.fromEntries(inputs.map(i => [i.id, i.value]))
  if (variantBasis(doc).length > variantStorageLimits.basisLength)
    throw new VariantValueError(tr('В условии слишком много изменяемых величин для сохранения набора.', 'The problem has too many editable quantities to save a set of variants.'))
  const figureValues = (!catalogWording || catalogWordingUsesSpeedProfileFigure(doc))
    ? speedProfileFigureValues(doc.lesson) : {}
  return {doc, inputs, original, statement, renderings, sourceId, catalogWording, figureValues, solution,
    method:verificationWording('ru', 'original', () => methodProfile(solution, doc.lesson)), answerForm:answerProfile(solution.answer),
    warnings:!catalogWording && doc.statement?.nodes.some(n => n.kind === 'text' && /\d/u.test(n.text)) ? [fixedNumberWarning()] : []}
}

function canonical(base:Basis, patch:VariantValues):VariantValues {
  const values:VariantValues = {}
  for (const [id, raw] of Object.entries(patch)) {
    if (!Object.hasOwn(base.original, id)) throw new VariantValueError(tr('Одно из значений в наборе относится к величине, которую нельзя менять.', 'One of the values in this set belongs to a quantity that can’t be changed.'))
    try {
      if (typeof raw !== 'string' || raw.length > 128 || /e/i.test(raw)) throw new Error()
      const value = q(raw.replace('−', '-')).toString()
      if (value !== base.original[id]) values[id] = value
    } catch {
      throw new VariantValueError(tr('Введите целое число, десятичную или обыкновенную дробь.', 'Enter a whole number, decimal, or fraction.'))
    }
  }
  if (!Object.keys(values).length) throw new VariantValueError(sameNumbers())
  if (!fitsVariantValues(values)) throw new VariantValueError(tr('Запись числа слишком длинная для карточки.', 'This number is too long for a card.'))
  return values
}

interface Used { numbers:Set<string>; conditions:Set<string>; answers:Set<string> }

function sourceOnly(base:Basis): Used {
  return {numbers:new Set(), answers:new Set([base.solution.answer]),
    conditions:new Set([conditionKey(base.statement, base.figureValues)])}
}

/** Recheck one exact patch without searching for other numbers. */
export function isAdmissibleAutomaticVariant(lesson:Lesson, values:VariantValues): boolean {
  try {
    const base = prepare({lesson})
    check(base, {values,source:'teacher'}, sourceOnly(base))
    return true
  } catch {
    return false
  }
}

function conditionKey(statement:string, figureValues:VariantValues) {
  return Object.keys(figureValues).length ? JSON.stringify([statement, variantValuesKey(figureValues)]) : statement
}

function check(base:Basis, stored:StoredVariant, used:Used):CheckedVariant {
  const values = canonical(base, stored.values)
  if (used.numbers.has(variantValuesKey(values))) throw new VariantValueError(sameNumbers())
  const lesson = varyLesson(base.doc.lesson, values)
  checkCountFacts(lesson, base.sourceId)
  const doc = {...base.doc, lesson}
  const statement = displayedStatementForCheck(doc)
  // Teacher-authored prose must still match a complete generated condition.
  if (doc.statement && !base.catalogWording && !base.renderings.some(rendering => matchesGeneratedStatement(doc, rendering))) {
    throw unverifiedStatement()
  }
  const figureValues = Object.keys(base.figureValues).length ? speedProfileFigureValues(lesson) : {}
  const condition = conditionKey(statement, figureValues)
  if (used.conditions.has(condition)) throw new VariantValueError(tr('При этих числах условие на карточке совпадает с уже имеющимся.', 'These numbers produce a problem statement already in the set.'))
  const locales: readonly AppLocale[] = base.catalogWording ? catalogStatementLocales : ['ru']
  const rendered = locales.map(locale => withAppLocale(locale, () => resolveStatement(doc)))
  if (base.catalogWording && rendered.some(condition => condition.missing || condition.unknown)) throw unverifiedStatement()
  if (base.catalogWording || Object.keys(values).length > 1) {
    // Simultaneous edits must not hide a changed premise behind another visible edit.
    for (const id of Object.keys(values)) {
      // The exact shared vertex is visible in the required graph. Separately
      // undoing one coordinated edit can put two vertices out of time order.
      if (base.figureValues[id] !== undefined && figureValues[id] === values[id] && figureValues[id] !== base.figureValues[id]) continue
      const without = varyLesson(base.doc.lesson, {...values, [id]:base.original[id]})
      if (locales.some((locale, i) => withAppLocale(locale, () =>
        resolveStatement({...base.doc, lesson:without}).text === rendered[i].text)))
        throw new VariantValueError(tr('Одно из изменённых чисел не отражается в условии на карточке.', 'One of the changed numbers has no effect on the printed problem.'))
    }
  }
  const solution = verificationWording('ru', 'original', () => solve(lesson))
  if (solution.status !== 'solved') throw new VariantValueError(proofFailure()[solution.status])
  checkCountAnswer(lesson, base.sourceId, solution.answerKey)
  if (used.answers.has(solution.answer)) throw new VariantValueError(sameAnswer())
  const method = verificationWording('ru', 'original', () => methodProfile(solution, lesson))
  if (base.method.terminalReturn && !method.terminalReturn) throw new VariantValueError(tr(
    'При этих данных судно не возвращается к исходной отметке.',
    'With these givens, the vessel does not return to its starting point.'))
  const changedMethod = method.key !== base.method.key
  const changedForm = !balancedAnswer(base.answerForm, solution.answer)
  // Editorial prose can state that a later phase happens. A new solution
  // branch could make that claim false even with every number linked.
  if (base.catalogWording && changedMethod) {
    throw new VariantValueError(tr(
      'При этих данных меняется ход задачи, описанный в условии из каталога.',
      'These numbers change the events described in the catalogue statement.'))
  }
  if (stored.source === 'generated' && (changedMethod || changedForm))
    throw new VariantValueError(tr('Способ решения или сложность точного ответа отличается от исходной задачи.', 'The solution method or the complexity of the exact answer differs from the source problem.'))
  const warnings = [...base.warnings]
  if (changedMethod) warnings.push(methodWarning())
  if (changedForm) warnings.push(formatWarning())
  // Render the accepted card for the current reader. The saved lesson and
  // the source's exact statement comparison retain their own wording.
  const proof = solve(displayLesson(lesson))
  if (proof.status !== 'solved') throw new VariantValueError(proofFailure()[proof.status])
  const text = resolveStatement(doc).text
  used.numbers.add(variantValuesKey(values))
  used.conditions.add(condition)
  used.answers.add(solution.answer)
  const verifiedStatement = base.catalogWording ? doc.statement : undefined
  return {values, source:stored.source, lesson:withVariantTitle(lesson), statement:text, ...(doc.statement && {authoredStatement:true}),
    ...(verifiedStatement && {verifiedStatement}), ...(base.sourceId && {verifiedCatalogId:base.sourceId}),
    answer:proof.answer, solution:proof, warnings}
}

function errorReason(error:unknown):string {
  if (error instanceof DomainError) return describeDomainError(error)
  return error instanceof VariantValueError ? error.message : tr('Эти числа не задают допустимый вариант задачи.', 'These numbers do not produce a valid variant.')
}

/** Scale compatible measurements together so an inverse problem can retain its
 * rational roots. Interleave individual changes to obtain different ratios too. */
function* proposals(base:Basis): Generator<VariantValues> {
  const { doc, figureValues, inputs } = base
  if (Object.keys(figureValues).length) yield* speedProfileProposals(doc.lesson, inputs)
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
    return {...result, status:'cancelled', message:tr('Подбор остановлен.', 'Search stopped.')}
  }
  try {
    if (request.kind === 'search' && (!Number.isInteger(requested) || requested < 1 || requested > variantCount.max)) {
      return {...result, status:'rejected', message:tr('Для одного подбора укажите от 1 до 40 карточек.', 'Choose between 1 and 40 cards per search.')}
    }
    const base = prepare(doc)
    const used = sourceOnly(base)
    for (const [index, stored] of (request.existing ?? []).entries()) {
      if (signal?.aborted) return stop()
      try {
        const checked = check(base, stored, used)
        result.entries.push(checked)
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
    for (const proposal of proposals(base)) {
      if (signal?.aborted) return stop()
      const identity = variantValuesKey(Object.fromEntries(Object.entries(proposal).filter(([id,value]) => value !== base.original[id])))
      if (tried.has(identity)) continue
      tried.add(identity)
      attempts++
      try {
        const checked = check(base, {values:proposal, source:'generated'}, used)
        result.added.push(checked)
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
      message:tr('В исходной задаче нужное положение уже достигнуто к началу отсчёта событий. При сохранении этого шага подбор не дал карточек с другим ответом. Можно ввести свои числа.', 'In the source problem, the required position is already reached when counting begins. Keeping this step produced no variants with a different answer. You can enter your own numbers.')}
    if (result.added.length < requested) return {...result, status:'short',
      message:result.added.length ? tr('Подходящих вариантов найдено меньше, чем запрошено. Можно добавить свои числа.', 'Fewer variants were found than requested. You can add your own numbers.')
        : tr('Подбор не нашёл новых карточек с другим ответом и тем же способом решения. Можно ввести свои числа.', 'The search found no new cards with a different answer and the same solution method. You can enter your own numbers.')}
    return result
  } catch (error) {
    return {...result, status:'unavailable', message:errorReason(error)}
  }
}
