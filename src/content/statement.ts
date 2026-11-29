import { routeTrialGroups } from '../domain/routeTrials'
import { questionInteractionIssue } from '../domain/experimentInteractions'
import { eventActorName } from './eventStage'
import { comparisonQuestionText, isWholeOrder } from './workComparisonText'
import { conventionalClockStart } from '../domain/clock'
import { meetingOrdinal } from '../domain/meeting'
import {
  riverCurrent,
  isAccumulation, isLinearRoute, parameterDomain, parameterIds,
  type Actor, type Lesson, type Observation, type Parameter, type Scalar, type Stage,
} from '../domain/model'
import { isMeasuredTrain } from '../domain/train'
import { q, type Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sameGivenQuantity, sceneUnits } from '../domain/units'
import { graphRunEnd, isUndisclosedDescription, resolveStatementAtom, resolveStatementQuantity, statementDirection, type StatementAtom, type StatementNode, type StatementReference } from './statementNodes'

interface AtomPart {
  reference: StatementReference
  text: string
}

type Part = string | AtomPart
type Phrase = string | Part[]

function parts(value: Phrase): Part[] {
  return typeof value === 'string' ? [value] : value
}

function text(value: Phrase): string {
  return parts(value).map(part => typeof part === 'string' ? part : part.text).join('')
}

function phrase(template: TemplateStringsArray, ...values: Phrase[]): Part[] {
  const result: Part[] = []
  for (let index = 0; index < template.length; index++) {
    result.push(template[index])
    if (index < values.length) result.push(...parts(values[index]))
  }
  return result
}

function join(phrases: Phrase[], separator: string): Part[] {
  const result: Part[] = []
  for (const value of phrases) {
    if (!text(value)) continue
    if (result.length) result.push(separator)
    result.push(...parts(value))
  }
  return result
}

function quote(value: Phrase): Phrase {
  return phrase`«${value}»`
}

function line(value: Phrase): Phrase {
  return text(value).endsWith('.') ? value : phrase`${value}.`
}

export function generateStatement(lesson: Lesson): string {
  return text(composeStatement(lesson))
}

export function generateStatementQuestion(lesson: Lesson): string {
  return text(composeStatement(lesson, true))
}

export function generatedStatementNodes(lesson: Lesson): StatementNode[] {
  const nodes: StatementNode[] = []
  for (const part of parts(composeStatement(lesson))) {
    if (part === '') continue
    const id = 'generated-' + (nodes.length + 1)
    if (typeof part === 'string') {
      const previous = nodes.at(-1)
      if (previous?.kind === 'text') previous.text += part
      else nodes.push({ id, kind: 'text', text: part })
    } else {
      nodes.push({ id, kind: 'reference', reference: part.reference })
    }
  }
  return nodes
}

/** Compose the condition from problem data. Values chosen to illustrate an unknown
 * are available to the scene, but never read by this presentation path. */
function composeStatement(lesson: Lesson, questionOnly = false): Phrase {
  const { scene, parameters, question } = lesson
  const units = sceneUnits(scene)
  const param = (id: string) => parameters.find(entry => entry.id === id)
  const actor = (id: string) => scene.actors.find(entry => entry.id === id)
  const landmark = (id: string) => scene.landmarks.find(entry => entry.id === id)

  function bind(reference: StatementAtom, original?: string): Phrase {
    const resolved = resolveStatementAtom(lesson, reference)
    // The caller chooses the source. This check only preserves its wording when
    // the live field cannot represent the exact quantity displayed in that phrase.
    return resolved.status !== 'missing' && (original === undefined || resolved.text === original)
      ? [{ reference, text: resolved.text }]
      : original ?? resolved.text
  }

  const actorName = (subject: Actor) => bind({ kind: 'actor', actorId: subject.id }, subject.name)
  const name = (id: string) => {
    const subject = actor(id)
    return quote(subject ? actorName(subject) : 'участник не указан')
  }
  const markName = (id: string, fallback: string) => {
    const mark = landmark(id)
    return quote(mark ? bind({ kind: 'landmark', markId: id, field: 'name' }, mark.label) : fallback)
  }
  const parameterLabel = (entry: Parameter) => {
    const label = bind({ kind: 'parameter', paramId: entry.id, field: 'label' }, entry.label)
    return /\s/u.test(entry.label) ? quote(label) : label
  }

  function known(value: Scalar, unit: string): Rational | undefined {
    return parameterIds(value).every(id => param(id)?.given) ? resolveQuantity(value, parameters, unit) : undefined
  }

  function amount(value: Scalar, unit: string, absolute = false, reference?: StatementAtom): Phrase {
    const original = resolveStatementQuantity(lesson, value, unit, absolute).text
    if (reference) {
      const field = bind(reference, original)
      if (typeof field !== 'string') return field
    }
    // A parameter in its authored units can still be bound when a field normalizes
    // its display. Compound math stays as the exact phrase the source displays.
    return typeof value === 'object' && 'param' in value
      ? bind({ kind: 'parameter', paramId: value.param, field: 'value', ...(absolute && { absolute: true as const }) }, original)
      : original
  }

  function equals(first: Scalar, second: Scalar, unit: string): boolean {
    return sameGivenQuantity(first, second, parameters, unit)
  }

  function location(at: Scalar, departure = false): Phrase {
    const mark = scene.landmarks.find(point => equals(at, point.at, units.quantity))
    if (mark) return phrase`${departure ? 'от' : 'у'} отметки ${markName(mark.id, 'не указана')}`
    const coordinate = scene.environment === 'clock' ? 'на угле ' : 'в точке с координатой '
    return phrase`${coordinate}${amount(at, units.quantity)}`
  }

  function trigger(stage: Stage, subject: Actor): Phrase {
    const { start } = stage
    function bindStart(original: Phrase): Phrase {
      const field = bind({ kind: 'stage', actorId: subject.id, stageId: stage.id, field: 'start' }, text(original))
      return typeof field === 'string' ? original : field
    }
    if (start.kind === 'afterPrevious') return bind({kind:'stage', actorId:subject.id, stageId:stage.id, field:'start'})
    if (start.kind === 'time') {
      if (known(start.minutes, units.time)?.cmp(0) === 0) return 'в начале отсчёта'
      return bindStart(phrase`через ${amount(start.minutes, units.time)} от начала отсчёта`)
    }
    if (start.kind === 'distance') {
      return bindStart(phrase`в момент, когда участник ${name(start.actorId)} пройдёт суммарно ${amount(start.distance, units.quantity)}`)
    }
    const mark = markName(start.markId, 'не указана')
    if (start.actorId === subject.id) return phrase`по достижении отметки ${mark}`
    const dependency = actor(start.actorId)
    if (hasSameDirectionCyclists && dependency === first && dependency?.name === 'Первый велосипедист') {
      return phrase`когда первый велосипедист достигнет отметки ${mark}`
    }
    return phrase`в момент, когда участник ${name(start.actorId)} достигнет отметки ${mark}`
  }

  function sameDirectionCyclists(first: Actor, second: Actor): boolean {
    return first.stages.length === 1 && second.stages.length === 1 &&
      !first.stages[0].docked && !second.stages[0].docked &&
      known(first.stages[0].rate, units.rate)?.cmp(0) === 1 &&
      known(second.stages[0].rate, units.rate)?.cmp(0) === 1
  }

  const [first, second] = scene.actors
  const twoCyclists = scene.environment === 'road' && scene.actors.length === 2 &&
    scene.actors.every(subject => subject.glyph === 'cyclist')
  const hasSameDirectionCyclists = twoCyclists && sameDirectionCyclists(first, second)

  function isConventionalHand(subject: Actor): boolean {
    return (subject.glyph === 'hourHand' && subject.name === 'Часовая стрелка') ||
      (subject.glyph === 'minuteHand' && subject.name === 'Минутная стрелка')
  }

  function trainMovesForward(subject: Actor): boolean {
    const signs = subject.stages.map(stage => known(stage.rate, units.rate)?.cmp(0))
    return signs.includes(1) && signs.every(sign => sign === 0 || sign === 1)
  }

  function trainNameSuffix(subject: Actor): Phrase {
    return subject.name === 'Поезд' ? '' : phrase` ${quote(actorName(subject))}`
  }

  function context(): Phrase {
    const origin = scene.landmarks.find(point => known(point.at, units.quantity)?.cmp(0) === 0)
    const points = scene.landmarks.map(point => {
      const mark = markName(point.id, 'не указана')
      if (point === origin) return phrase`Начало отсчёта — отметка ${mark}.`
      const coordinate = bind({ kind: 'landmark', markId: point.id, field: 'coordinate' })
      return line(phrase`Координата отметки ${mark} — ${coordinate}`)
    })
    const data = join(points, ' ')
    switch (scene.environment) {
      case 'road': {
        const intro = hasSameDirectionCyclists ? 'Велосипедисты едут по прямой дороге в одном направлении.'
          : twoCyclists ? 'Два велосипедиста движутся по прямой дороге.' : 'Движение происходит по прямой дороге.'
        return join([intro, data], ' ')
      }
      case 'rail':
        return data.length ? data : 'Движение происходит по прямому железнодорожному пути.'
      case 'river': {
        if (scene.actors.some(actor => actor.current !== undefined)) {
          const currents = routeTrialGroups(scene).map(group => {
            const [first] = group
            const label = first.current !== undefined ? quote(actorName(first)) : first.trialId ? quote(first.trialId)
              : phrase`участников ${join(group.map(actorName), ', ')}`
            return line(phrase`В опыте ${label} направленная скорость течения — ${amount(riverCurrent(scene, first), units.rate)}`)
          })
          return join([data, ...currents], ' ')
        }
        const flow = scene.current ?? '0'
        const sign = statementDirection(lesson, flow, units.rate)
        const direction = sign === 1 ? ' в сторону роста координаты' : sign === -1 ? ' в сторону уменьшения координаты' : ''
        const quantity = sign === undefined ? 'Проекция скорости течения на ось' : 'Скорость течения'
        const current = sign === 0 ? 'Скорость течения равна нулю.'
          : line(phrase`${quantity}${direction} — ${amount(flow, units.rate, sign !== undefined, {
            kind: 'scene', field: 'current', ...(sign !== undefined && { absolute: true as const }),
          })}`)
        return join([data, current], ' ')
      }
      case 'lake':
        return join(['На озере вода неподвижна.', data], ' ')
      case 'ring':
        return join([line(phrase`Длина круговой трассы — ${amount(scene.extent, units.quantity, false, { kind: 'scene', field: 'extent' })}`), data], ' ')
      case 'clock':
        return join(['Углы отсчитываются от отметки «12» по часовой стрелке.', line(phrase`Полный оборот — ${amount(scene.extent, units.quantity, false, { kind: 'scene', field: 'extent' })}`), data], ' ')
      case 'work':
        if (scene.independentStocks) return 'Объём выполненной работы учитывают отдельно для каждого заказа.'
        return known(scene.initialStock ?? '0', units.quantity)?.cmp(0) === 0
          ? 'Работу начинают с нуля.'
          : line(phrase`К началу выполнено ${amount(scene.initialStock ?? '0', units.quantity, false, { kind: 'scene', field: 'initialStock' })}`)
      case 'tank': {
        if (scene.independentStocks) return 'В каждом опыте отдельная труба наполняет свою пустую ёмкость. Время отсчитывают от открытия каждой трубы.'
        const capacity = amount(scene.extent, units.quantity, false, { kind: 'scene', field: 'extent' })
        const stock = amount(scene.initialStock ?? '0', units.quantity, false, { kind: 'scene', field: 'initialStock' })
        return phrase`${line(phrase`Вместимость — ${capacity}. В начале в ёмкости ${stock} воды`)} При переполнении лишняя вода переливается через край.`
      }
    }
  }

  function stageRate(subject: Actor, stage: Stage, absolute = false): Phrase {
    return amount(stage.rate, units.rate, absolute, {
      kind: 'stage', actorId: subject.id, stageId: stage.id, field: 'rate', ...(absolute && { absolute: true as const }),
    })
  }

  function describeStageRate(
    subject: Actor, stage: Stage, absolute: boolean, label: string, unknown: string, suffix = '',
  ): Phrase {
    if (isUndisclosedDescription(lesson, stage.rate)) return unknown
    return phrase`${label} ${stageRate(subject, stage, absolute)}${suffix}`
  }

  function accumulationAction(subject: Actor, stage: Stage, isFirst: boolean): Phrase {
    const sign = known(stage.rate, units.rate)?.cmp(0)
    if (sign === 0) {
      if (scene.environment === 'tank' && (subject.glyph === 'inlet' || subject.glyph === 'outlet')) return 'закрывается'
      return isFirst ? 'не работает' : 'прекращает работу'
    }
    if (scene.environment === 'tank') {
      if (sign === 1) return phrase`подаёт воду с расходом ${stageRate(subject, stage, true)}`
      if (sign === -1) return phrase`отводит воду с расходом ${stageRate(subject, stage, true)}`
      return describeStageRate(subject, stage, false, 'работает с расходом', 'работает с неизвестным расходом',
        ' (положительный знак означает приток)')
    }
    if (sign === -1) return phrase`уменьшает выполненный объём с темпом ${stageRate(subject, stage, true)}`
    const action = isFirst ? 'приступает к работе' : 'работает'
    const productivity = describeStageRate(subject, stage, sign !== undefined, 'с производительностью', 'с неизвестной производительностью')
    return phrase`${action} ${productivity}`
  }

  function riverCourse(subject: Actor, stage: Stage, sign: number): Phrase {
    const index = subject.stages.indexOf(stage)
    const next = subject.stages[index + 1]?.start
    if (next?.kind === 'reaches' && next.actorId === subject.id) {
      const target = landmark(next.markId)
      const previous = subject.stages[index - 1]
      const anchor = stage.start.kind === 'afterPrevious' && previous?.docked ? previous.start : stage.start
      const origin = index === 0 ? subject.initial : anchor.kind === 'reaches' && anchor.actorId === subject.id
        ? landmark(anchor.markId)?.at : undefined
      const from = origin !== undefined ? known(origin, units.quantity) : undefined
      const to = target && known(target.at, units.quantity)
      if (from && to && to.cmp(from) === sign) return phrase`к отметке ${markName(next.markId, 'не указана')}`
    }
    return sign === 1 ? 'в сторону роста координаты' : 'в сторону уменьшения координаты'
  }

  function routeDirection(stage: Stage): -1 | 0 | 1 | undefined {
    return stage.docked ? 0 : statementDirection(lesson, stage.rate, units.rate)
  }

  function motionAction(subject: Actor, stage: Stage, index: number): Phrase {
    const isFirst = index === 0
    const river = scene.environment === 'river'
    const sign = river ? statementDirection(lesson, stage.rate, units.rate) : known(stage.rate, units.rate)?.cmp(0)
    const flow = river ? statementDirection(lesson, riverCurrent(scene, subject), units.rate) : undefined
    const initial = isFirst ? phrase` ${location(subject.initial)}` : ''
    if (stage.docked) return isFirst ? phrase`остаётся${initial} без движения относительно берега` : 'останавливается относительно берега'
    if (sign === 0 && (!river || flow === 0)) {
      return isFirst ? phrase`находится${initial} без движения` : 'останавливается'
    }
    const verb = subject.glyph === 'cyclist' && isFirst ? 'выезжает' : isFirst ? 'начинает движение' : 'движется'
    const departure = isFirst ? phrase` ${location(subject.initial, true)}` : ''
    const base = phrase`${verb}${departure}`
    if (scene.environment === 'river') {
      if (sign === 0) return phrase`дрейфует${departure} вместе с водой`
      if (sign === undefined) {
        const speed = describeStageRate(subject, stage, false,
          'с направленной скоростью относительно воды', 'с неизвестной скоростью относительно воды')
        return phrase`${base} ${speed}`
      }
      const speed = describeStageRate(subject, stage, true, 'с собственной скоростью', 'с неизвестной собственной скоростью')
      if (flow) {
        const direction = sign === flow ? ' по течению' : ' курсом против течения'
        return phrase`${base}${direction} ${speed}`
      }
      return phrase`берёт курс${departure} ${riverCourse(subject, stage, sign)} ${speed}`
    }
    if (scene.environment === 'clock') {
      const direction = sign === -1 ? ' против часовой стрелки' : sign === 1 ? ' по часовой стрелке' : ''
      const starts = isFirst ? phrase`в начале находится${initial} и движется` : 'движется'
      const speed = describeStageRate(subject, stage, sign !== undefined, 'с угловой скоростью', 'с неизвестной угловой скоростью')
      return phrase`${starts}${direction} ${speed}`
    }
    const previous = subject.stages[index - 1]
    const previousSign = previous && routeDirection(previous)
    const hadMotion = previousSign === 0 && subject.stages.slice(0, index - 1).some(earlier => {
      const direction = routeDirection(earlier)
      return direction === 1 || direction === -1
    })
    const restart = previousSign === 0 ? (hadMotion ? 'возобновляет движение' : 'начинает движение') : undefined
    if (sign === undefined) {
      const speed = describeStageRate(subject, stage, false, 'с направленной скоростью', 'с неизвестной скоростью')
      return phrase`${restart ?? base} ${speed}`
    }
    const speed = stageRate(subject, stage, true)
    if (sign === 1 && previousSign === 1 && isMeasuredTrain(scene.environment, subject)) return phrase`переходит на скорость ${speed}`
    const movement = restart ?? (previousSign === -sign ? 'разворачивается и движется'
      : previousSign === sign ? 'продолжает движение' : base)
    const direction = sign === -1 ? ' в сторону уменьшения координаты' : isFirst ? '' : ' в сторону роста координаты'
    return phrase`${movement}${direction} со скоростью ${speed}`
  }

  function actorFacts(subject: Actor): Phrase {
    const facts:Phrase[] = []
    for (let index=0; index<subject.stages.length; index++) {
      const stage = subject.stages[index]
      if (stage.graph) {
        const end = graphRunEnd(subject.stages,index)
        facts.push(bind({kind:'stage', actorId:subject.id, stageId:stage.id, field:'graph', untilStageId:subject.stages[end+1]?.id}))
        index = end
        continue
      }
      const action = isAccumulation(scene.environment)
        ? accumulationAction(subject, stage, index === 0)
        : motionAction(subject, stage, index)
      const startsAtZero = stage.start.kind === 'time' && known(stage.start.minutes, units.time)?.cmp(0) === 0
      const when = startsAtZero ? '' : trigger(stage, subject)
      const separator = !when ? '' : text(when).startsWith('когда ') ? ', ' : ' '
      facts.push(line(phrase`${actorName(subject)} ${action}${separator}${when}`))
    }
    if (subject.stages[0]?.graph?.quantity === 'distance') {
      facts.unshift(line(phrase`В начале отсчёта ${actorName(subject)} находится ${location(subject.initial)}`))
    }
    if (subject.stages.length === 0 && !isAccumulation(scene.environment)) {
      facts.push(line(phrase`${actorName(subject)} находится ${location(subject.initial)}`))
    }
    if (subject.length !== undefined) {
      const kind = subject.glyph === 'train' ? 'поезда ' : 'участника '
      const label = subject.name === 'Поезд' && subject.glyph === 'train' ? '' : phrase`${quote(actorName(subject))} `
      facts.push(line(phrase`Длина ${kind}${label}— ${amount(subject.length, units.quantity)}`))
    }
    if (isMeasuredTrain(scene.environment, subject)) {
      facts.push(phrase`Координата поезда${trainNameSuffix(subject)} задаёт положение его правого на схеме конца.`)
    }
    if (scene.repeatRoute) facts.push(phrase`Возврат длится ${amount(scene.repeatRoute.returnMinutes,units.time)}. Оба этапа повторяются до первого касания отметки ${markName(scene.repeatRoute.stopMarkId,'не указана')}, где участник сразу останавливается.`)
    return join(facts, ' ')
  }

  function observationText(observation: Observation): Phrase {
    const { minutes, quantity, value } = observation
    let what: Phrase
    switch (quantity.kind) {
      case 'stock':
        what = scene.environment === 'tank' ? 'объём воды в ёмкости' : 'выполненный объём работы'
        break
      case 'position': {
        const subject = actor(quantity.actorId)
        what = scene.independentStocks ? (scene.environment === 'work'
          ? phrase`выполненная работа для «${name(quantity.actorId)}»` : phrase`объём в отдельном опыте ${name(quantity.actorId)}`) : isMeasuredTrain(scene.environment, subject)
          ? phrase`координата правого конца поезда${trainNameSuffix(subject)}`
          : phrase`координата участника ${name(quantity.actorId)}`
        break
      }
      case 'leftEnd': {
        const subject = actor(quantity.actorId)
        what = phrase`координата левого конца поезда${subject ? trainNameSuffix(subject) : ''}`
        break
      }
      case 'distance':
        what = phrase`путь, пройденный участником ${name(quantity.actorId)}`
        break
    }
    return line(phrase`Через ${amount(minutes, units.time)} от начала ${what} — ${amount(value, units.quantity)}`)
  }

  function domainText(entry: Parameter): Phrase {
    const domain = parameterDomain(entry)
    if (!domain) return ''
    const label = parameterLabel(entry)
    const min = domain.min !== undefined
      ? line(phrase`${label}${domain.minExclusive ? ' > ' : ' ≥ '}${amount(domain.min, entry.unit)}`)
      : ''
    const max = domain.max !== undefined
      ? line(phrase`${label}${domain.maxExclusive ? ' < ' : ' ≤ '}${amount(domain.max, entry.unit)}`)
      : ''
    const integer = domain.integer ? bind({kind:'parameter', paramId:entry.id, field:'integer'}) : ''
    return join([min, max, integer], ' ')
  }

  function separationOf(firstId: string, secondId: string): Phrase {
    const point = (id: string) => {
      const subject = actor(id)
      return isMeasuredTrain(scene.environment, subject)
        ? phrase`правым концом поезда${trainNameSuffix(subject)}` : phrase`участником ${name(id)}`
    }
    return [firstId, secondId].some(id => isMeasuredTrain(scene.environment, actor(id)))
      ? phrase`между ${point(firstId)} и ${point(secondId)}`
      : phrase`между участниками ${name(firstId)} и ${name(secondId)}`
  }

  function occurrenceLabel(value?: number): string {
    const ordinal = meetingOrdinal(value)
    return ['впервые', 'во второй раз', 'в третий раз'][ordinal - 1] ?? 'в ' + ordinal + '-й раз'
  }

  function ask(): Phrase {
    if (questionInteractionIssue(lesson)) return 'Выберите участников и этап одного опыта для вопроса об их взаимном положении.'
    switch (question.kind) {
      case 'custom':
        return question.text
      case 'catch': {
        const leader = actor(question.firstId)
        const follower = actor(question.secondId)
        const selected = scene.actors
          .flatMap(subject => subject.stages.map(stage => ({ stage, subject })))
          .find(({ stage }) => stage.id === question.afterStageId)
        if (question.answerQuantity === 'position') {
          const anchor = selected?.stage.start
          const fromStart = anchor?.kind === 'time' && known(anchor.minutes, units.time)?.cmp(0) === 0
          const from = fromStart ? 'после старта' : selected
            ? phrase`после начала этапа, который наступает ${trigger(selected.stage, selected.subject)}` : 'после начала выбранного этапа'
          return phrase`На какой отметке участники ${name(question.firstId)} и ${name(question.secondId)} впервые встретятся ${from}? Ответ дайте в ${displayUnit(units.quantity)}.`
        }
        if (hasSameDirectionCyclists && leader === first && follower === second && selected?.subject === follower) {
          const leaderStage = leader?.stages[0]
          const leaderStartsAtZero = leaderStage?.start.kind === 'time' && known(leaderStage.start.minutes, units.time)?.cmp(0) === 0
          const start = selected?.stage.start
          const isChase = leaderStartsAtZero && start?.kind === 'reaches' && start.actorId === leader.id &&
            equals(leader.initial, follower.initial, units.quantity)
          if (isChase && leader.name === 'Первый велосипедист' && follower.name === 'Второй велосипедист') {
            return 'Через сколько минут от старта первого велосипедиста второй впервые догонит его после своего выезда? Где это произойдёт?'
          }
        }
        let bound: Phrase = 'начала выбранного этапа'
        if (selected) {
          const { subject, stage } = selected
          const index = subject.stages.indexOf(stage)
          const participant = subject === leader ? 'первого участника'
            : subject === follower ? 'второго участника' : phrase`участника ${quote(actorName(subject))}`
          const rate = known(stage.rate, units.rate)
          const current = scene.environment === 'river' ? known(riverCurrent(scene, subject), units.rate) : q(0)
          const moves = rate && current && rate.add(current).cmp(0) !== 0
          const departs = index === 0 && !stage.docked && isLinearRoute(scene.environment) && moves
          bound = departs ? phrase`начала движения ${participant}` : phrase`начала этапа № ${String(index + 1)} ${participant}`
        }
        return phrase`Когда и где участники ${name(question.firstId)} и ${name(question.secondId)} впервые встретятся после ${bound}? Время укажите от начала отсчёта.`
      }
      case 'stockTarget': {
        const duration = question.answerUnit === 'h' ? 'часов' : question.answerUnit === 'min' ? 'минут' : 'времени'
        const target = known(question.target, units.quantity)
        if (scene.environment === 'tank') {
          if (target?.cmp(0) === 0) return phrase`Через сколько ${duration} от начала ёмкость опустеет?`
          return equals(question.target, scene.extent, units.quantity)
            ? phrase`Через сколько ${duration} от начала ёмкость заполнится полностью?`
            : phrase`Через сколько ${duration} от начала объём воды впервые достигнет ${amount(question.target, units.quantity)}?`
        }
        if (scene.environment === 'work' &&
            isWholeOrder(units.quantity, target, known(scene.extent, units.quantity))) {
          return [{ reference: { kind: 'question' }, text: `Сколько ${duration} от начала потребуется, чтобы выполнить весь заказ?` }]
        }
        return phrase`Сколько ${duration} от начала потребуется, чтобы выполнить ${amount(question.target, units.quantity)}?`
      }
      case 'parameter': {
        const entry = param(question.paramId)
        if (!entry) return 'Найдите значение выбранной величины.'
        const unit = displayUnit(entry.unit)
        const unitSuffix = unit ? phrase` (${bind({ kind: 'parameter', paramId: entry.id, field: 'unit' }, unit)})` : ''
        if (scene.environment === 'river' && lesson.eventFacts?.length) {
          const usesTarget = (value?: Scalar) => typeof value === 'object' && 'param' in value && value.param === entry.id
          const lower = parameterDomain(entry)?.min
          const magnitude = entry.given ? q(entry.value).cmp(0) >= 0 : lower !== undefined && q(lower).cmp(0) >= 0
          if (usesTarget(scene.current)) {
            const quantity = magnitude ? 'скорость течения' : 'направленную скорость течения'
            return phrase`Найдите ${quantity} ${parameterLabel(entry)}${unitSuffix}.`
          }
          const boats = scene.actors.filter(a => a.glyph === 'boat' && a.stages.some(stage => usesTarget(stage.rate)))
          if (magnitude && boats.length === 1) return phrase`Найдите собственную скорость ${eventActorName(boats[0])} ${parameterLabel(entry)}${unitSuffix}.`
        }
        const train = scene.actors.find(subject => subject.glyph === 'train' &&
          subject.length && typeof subject.length === 'object' && 'param' in subject.length && subject.length.param === entry.id)
        if (train) return phrase`Найдите длину поезда${trainNameSuffix(train)}${unitSuffix}.`
        const quantity = entry.role === 'duration' ? 'время ' : ''
        return phrase`Найдите ${quantity}${parameterLabel(entry)}${unitSuffix}.`
      }
      case 'arrival': {
        const subject = actor(question.actorId)
        const mark = landmark(question.markId)
        const returns = subject && mark && equals(subject.initial, mark.at, units.quantity)
        const target = markName(question.markId, 'не указана')
        if (question.answerQuantity === 'cycle') return phrase`В каком по счёту цикле участник ${name(question.actorId)} впервые достигнет отметки ${target}?`
        const action = returns ? phrase`вернётся к отметке ${target}` : phrase`достигнет отметки ${target}`
        const traveller = isMeasuredTrain(scene.environment, subject)
          ? phrase`правый конец поезда${trainNameSuffix(subject)}` : phrase`участник ${name(question.actorId)}`
        const occurrence = occurrenceLabel(question.ordinal)
        const cutoff = known(question.afterMinutes, units.time)?.cmp(0) === 0 ? ''
          : phrase` Учитывайте только прибытия строго после момента ${amount(question.afterMinutes, units.time)}.`
        return phrase`Через сколько минут от начала отсчёта ${traveller} ${occurrence} ${action}?${cutoff}`
      }
      case 'averageSpeed': {
        const subject = actor(question.actorId)
        const stage = 'toStageId' in question ? subject?.stages.find(s => s.id === question.toStageId) : undefined
        const from = known(question.fromMinutes, units.time)?.cmp(0) === 0 ? 'с начала отсчёта' : phrase`с момента ${amount(question.fromMinutes, units.time)}`
        const finalStop = stage && subject?.stages.at(-1) === stage && (stage.docked ||
          (scene.environment !== 'river' && known(stage.rate, units.rate)?.cmp(0) === 0))
        const end = 'toMinutes' in question ? phrase`до момента ${amount(question.toMinutes, units.time)}`
          : finalStop ? (stage.start.kind === 'reaches' ? phrase`до конечной остановки у отметки ${markName(stage.start.markId, 'финиш')}` : 'до конечной остановки')
          : subject && stage ? phrase`до начала этапа ${String(subject.stages.indexOf(stage) + 1)} (${trigger(stage, subject)})` : 'до начала выбранного этапа'
        const frame = scene.environment === 'river' || scene.environment === 'lake' ? ' относительно берега' : ''
        return phrase`Найдите среднюю скорость участника ${name(question.actorId)}${frame} ${from} ${end}. Ответ дайте в ${displayUnit(units.rate)}.`
      }
      case 'distance':
        return phrase`Какой путь пройдёт участник ${name(question.actorId)} с начала отсчёта до момента ${amount(question.minutes, units.time)}?`
      case 'separation':
        return phrase`Каким будет расстояние ${separationOf(question.firstId, question.secondId)} через ${amount(question.minutes, units.time)} от начала отсчёта?`
      case 'graphSpeed': {
        const stage = actor(question.actorId)?.stages.find(s => s.id === question.stageId)
        const span = stage?.graph && stage.start.kind === 'time'
          ? phrase` от ${amount(stage.start.minutes, units.time)} до ${amount(stage.graph.endMinutes, units.time)}` : ''
        const frame = scene.environment === 'river' || scene.environment === 'lake' ? ' относительно берега' : ''
        return phrase`Чему равен модуль скорости участника ${name(question.actorId)}${frame} на участке графика${span}? Ответ дайте в ${displayUnit(units.rate)}.`
      }
      case 'position': {
        const subject = actor(question.actorId)
        const time = amount(question.minutes, units.time)
        if (scene.independentStocks) return phrase`Какое количество накопится в опыте ${name(question.actorId)} через ${time}?`
        if (subject?.glyph === 'boat' && (subject.name === 'Катер' || subject.name === 'Лодка')) {
          return phrase`Где окажется ${subject.name.toLowerCase()} через ${time} от начала отсчёта?`
        }
        const reference = isMeasuredTrain(scene.environment, subject)
          ? phrase`${trainMovesForward(subject) ? 'переднего' : 'правого'} конца поезда${trainNameSuffix(subject)}`
          : phrase`участника ${name(question.actorId)}`
        return phrase`Какой будет координата ${reference} через ${time} от начала отсчёта?`
      }
      case 'trainPassage': {
        const subject = actor(question.actorId)
        const entry = markName(question.entryMarkId, 'не указана')
        const exit = markName(question.exitMarkId, 'не указана')
        const train = phrase`поезда${subject ? trainNameSuffix(subject) : ''}`
        if (question.entryMarkId === question.exitMarkId) {
          return phrase`Сколько времени займёт первый полный проход ${train} мимо отметки ${entry}? Считайте от прохождения отметки передним по ходу концом до её прохождения задним.`
        }
        return phrase`Сколько времени займёт первый полный проход ${train} от отметки ${entry} до отметки ${exit}? Считайте от достижения первой отметки передним по ходу концом до достижения второй задним.`
      }
      case 'firstCoincidence': {
        const ordinal = meetingOrdinal(question.ordinal)
        const occurrence = occurrenceLabel(ordinal)
        const separation = question.separation ?? '0'
        const distance = known(separation, units.quantity)?.cmp(0) === 0 ? undefined : amount(separation, units.quantity)
        const extended = ordinal > 1 || distance !== undefined
        const bound = known(question.afterMinutes, units.time)?.cmp(0) === 0
          ? 'начала отсчёта'
          : phrase`момента ${amount(question.afterMinutes, units.time)} от начала отсчёта`
        const after = phrase`${extended ? ' строго после ' : ' после '}${bound}?${extended ? ' Время укажите в минутах от начала отсчёта.' : ''}`
        const subjects = phrase`${name(question.firstId)} и ${name(question.secondId)}`
        if (scene.environment === 'clock') {
          const hands = [actor(question.firstId), actor(question.secondId)]
          const conventionalNames = hands.every(hand => hand && isConventionalHand(hand)) && hands[0]?.glyph !== hands[1]?.glyph
          if (distance !== undefined) {
            const angle = conventionalNames ? 'часовой и минутной стрелками' : phrase`стрелками ${subjects}`
            return phrase`Когда меньший угол между ${angle} ${occurrence} будет равен ${distance}${after}`
          }
          const labels = conventionalNames ? 'часовая и минутная стрелки' : phrase`стрелки ${subjects}`
          return phrase`Когда ${labels} ${occurrence} совпадут${after}`
        }
        if (scene.environment === 'ring') {
          if (distance !== undefined) {
            return phrase`Когда длина меньшей дуги между участниками ${subjects} ${occurrence} будет равна ${distance}${after}`
          }
          return phrase`Когда участники ${subjects} ${occurrence} окажутся в одной точке трассы${after}`
        }
        if (isLinearRoute(scene.environment) && distance !== undefined) {
          return phrase`Когда расстояние ${separationOf(question.firstId, question.secondId)} ${occurrence} будет равно ${distance}${after}`
        }
        return phrase`Когда участники ${subjects} ${occurrence} встретятся${after}`
      }
    }
  }

  if (lesson.workComparison) {
    const text = comparisonQuestionText(lesson)
    if (questionOnly) return text
    const question: Phrase = [{reference: {kind:'question'}, text}]
    return join([bind({kind:'workComparisonSetup'}), ...lesson.workComparison.facts.map(fact =>
      bind({kind:'workComparisonFact', factId:fact.id})), question], '\n\n')
  }
  if (questionOnly) return ask()
  const observations = join(lesson.observations?.map(observationText) ?? [], ' ')
  const bounds = join(parameters.map(domainText), ' ')
  const eventFacts = join(lesson.eventFacts?.map(fact => bind({kind: 'eventFact', factId: fact.id})) ?? [], ' ')
  const relations = join(lesson.relations?.map(relation => bind({ kind: 'relation', relationId: relation.id })) ?? [], ' ')
  const clock = !scene.landmarks.length && scene.actors.every(isConventionalHand) && conventionalClockStart(lesson)
  const trials = scene.actors.some(actor => actor.trialId !== undefined) ? routeTrialGroups(scene) : []
  const runSetup = trials.length > 1 ? join([
    'Время в каждом опыте отсчитывают от его собственного начала.',
    ...trials.map(group => {
      const [first] = group
      if (group.length === 1 && (!first.trialId || first.trialId === first.name))
        return line(phrase`В отдельном опыте движется ${quote(actorName(first))}`)
      const label = first.trialId ? quote(first.trialId) : 'с общим стартом отсчёта'
      return line(phrase`Состав опыта ${label} — ${join(group.map(actor => quote(actorName(actor))), ', ')}`)
    }),
  ], ' ') : ''
  const sceneFacts = clock
    ? [phrase`В начале отсчёта часы показывают ${bind({ kind: 'clockStart' }, clock)}. Стрелки движутся равномерно.`]
    : [context(), join(scene.actors.map(actorFacts), ' ')]
  // Keeping a generated question together preserves its ordinal, cutoff, pair and target
  // when the teacher edits the surrounding prose and later changes the question.
  const linkedQuestion = (question.kind === 'stockTarget' && question.answerUnit !== undefined) ||
    question.kind === 'averageSpeed' || question.kind === 'catch' || question.kind === 'graphSpeed' ||
    question.kind === 'distance' || question.kind === 'arrival' || question.kind === 'separation' ||
    (question.kind === 'parameter' && Boolean(lesson.eventFacts?.length)) ||
    (question.kind === 'firstCoincidence' && question.separation !== undefined && isLinearRoute(scene.environment))
  const wording = ask()
  const finalQuestion: Phrase = linkedQuestion ? [{ reference: { kind: 'question' }, text: text(wording) }] : wording
  return join([runSetup, ...sceneFacts, observations, eventFacts, bounds, relations, finalQuestion], '\n\n')
}
