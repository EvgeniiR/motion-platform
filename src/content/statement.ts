import {speedProfileQuestion} from '../solver/speedProfile'
import { statementWording, usesCurrentStatementWording, usesExpandedSceneStoryWording, usesPreviousStatementWording, usesRevisedStatementWording, usesSceneStoryWording, usesWorkAndRouteStoryWording } from './statementWording'
import { catalogLandmarkLabel, catalogQuantityLabel, statementSubjectName } from './statementNames'
import { displayLesson, displayTrialName } from './builtinLocale'
import { appLocale, tr } from '../i18n/messages'
import { routeTrialGroups } from '../domain/routeTrials'
import { questionInteractionIssue } from '../domain/experimentInteractions'
import { eventActorName } from './eventStage'
import { comparisonQuestionText, isWholeOrder } from './workComparisonText'
import { stockQuestionDuration } from './durationQuestionUnit'
import { stockAnswerUnit } from '../domain/workRate'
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
import { velocityObservationLabel, velocitySceneUnits } from '../domain/velocityScene'
import { graphRunEnd, isUndisclosedDescription, resolveStatementAtom, resolveStatementQuantity, statementDirection, type StatementAtom, type StatementForm, type StatementNode } from './statementNodes'

import { encounterStory } from './encounterStory'
import { pairedTrialStory } from './pairedTrialStory'
import { routeAverageStory } from './routeAverageStory'
import { ringTrainingStory } from './ringTrainingStory'
import { roadArrivalStory } from './roadArrivalStory'
import { roadContactStory } from './roadContactStory'
import { workRateStory } from './workRateStory'
import { waterMeasurementsStory } from './waterMeasurementsStory'
import { ringFinishStory } from './ringFinishStory'
import { vehicleSpeedStory } from './vehicleSpeedStory'
import { unitJumpStory } from './unitJumpStory'
import { shortestRingDistanceStory } from './shortestRingDistanceStory'
import { workStageStory } from './workStageStory'
import { marinePassageStory } from './marinePassageStory'
import { railWorkStory } from './railWorkStory'
import { routeStory } from './routeStory'
import { parts, text, phrase, localPhrase, join, line, type Phrase, type StoryContext, type StatementStory } from './statementStory'

function quote(value: Phrase): Phrase {
  return localPhrase('«{{0}}»', '“{{0}}”', value)
}

function proseName(value: Phrase): Phrase {
  return appLocale() === 'en' ? value : quote(value)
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
      nodes.push({ id, kind: 'reference', reference: part.reference, ...(part.form && {form:part.form}) })
    }
  }
  return nodes
}

/** Compose the condition from problem data. Values chosen to illustrate an unknown
 * are available to the scene, but never read by this presentation path. */
function composeStatement(source: Lesson, questionOnly = false): Phrase {
  const previousWording = usesPreviousStatementWording()
  const lesson = displayLesson(source)
  const { scene, parameters, question } = lesson
  const units = sceneUnits(scene)
  const velocityGraph = usesWorkAndRouteStoryWording() && (question.kind === 'distance' || question.kind === 'averageSpeed')
    ? velocitySceneUnits(scene) : undefined
  const param = (id: string) => parameters.find(entry => entry.id === id)
  const actor = (id: string) => scene.actors.find(entry => entry.id === id)
  const landmark = (id: string) => scene.landmarks.find(entry => entry.id === id)
  // A linked cycle question supplies the starting position to both authored and automatic prose.
  const cycleQuestionActor = usesCurrentStatementWording() && question.kind === 'arrival' &&
    question.answerQuantity === 'cycle' && scene.repeatRoute?.stopMarkId === question.markId
    ? actor(question.actorId) : undefined

  function bind(reference: StatementAtom, original?: string, form?: StatementForm): Phrase {
    const resolved = resolveStatementAtom(lesson, reference, form)
    // The caller chooses the source. This check only preserves its wording when
    // the live field cannot represent the exact quantity displayed in that phrase.
    return resolved.status !== 'missing' && (original === undefined || resolved.text === original)
      ? [{ reference, text: resolved.text, ...(form && {form}) }]
      : original ?? resolved.text
  }

  const actorName = (subject: Actor) => bind({ kind: 'actor', actorId: subject.id }, subject.name)
  const name = (id: string) => {
    const subject = actor(id)
    return proseName(subject ? actorName(subject) : tr('участник не указан', 'unspecified participant'))
  }
  const markName = (id: string, fallback = tr('не указана', 'unspecified')) => {
    const mark = landmark(id)
    return proseName(mark ? bind({ kind: 'landmark', markId: id, field: 'name' }, mark.label) : fallback)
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
    if (mark) return localPhrase('{{0}} отметки {{1}}', '{{0}} landmark {{1}}', departure ? tr('от', 'from') : tr('у', 'at'), markName(mark.id))
    const coordinate = scene.environment === 'clock' ? tr(...statementWording(['на угле ', 'at an angle of '], ['под углом ', 'at an angle of '])) : tr('в точке с координатой ', 'at coordinate ')
    return phrase`${coordinate}${amount(at, units.quantity)}`
  }

  const subjectName = (id: string) => {
    const subject = actor(id)
    return subject ? statementSubjectName(lesson, subject) : tr('участник', 'the participant')
  }

  function trigger(stage: Stage, subject: Actor): Phrase {
    const { start } = stage
    function bindStart(original: Phrase): Phrase {
      const field = bind({ kind: 'stage', actorId: subject.id, stageId: stage.id, field: 'start' }, text(original))
      return typeof field === 'string' ? original : field
    }
    if (start.kind === 'afterPrevious') return bind({kind:'stage', actorId:subject.id, stageId:stage.id, field:'start'})
    if (start.kind === 'time') {
      if (known(start.minutes, units.time)?.cmp(0) === 0) return tr('в начале отсчёта', 'at the start')
      return bindStart(localPhrase('через {{0}} от начала отсчёта', '{{0}} after the start', amount(start.minutes, units.time)))
    }
    if (start.kind === 'distance') {
      if (previousWording) {
        return bindStart(localPhrase(
          'в момент, когда участник {{0}} пройдёт суммарно {{1}}',
          'when {{0}} has travelled a total of {{1}}',
          name(start.actorId), amount(start.distance, units.quantity)))
      }
      return bind({ kind: 'stage', actorId: subject.id, stageId: stage.id, field: 'start' })
    }
    const mark = markName(start.markId)
    if (start.actorId === subject.id) return localPhrase(...statementWording(
      ['по достижении отметки {{0}}', 'on reaching landmark {{0}}'],
      ['при прибытии к отметке {{0}}', 'on reaching landmark {{0}}'],
    ), mark)
    if (previousWording) {
      const dependency = actor(start.actorId)
      if (appLocale() === 'ru' && hasSameDirectionCyclists && dependency === first && dependency?.name === 'Первый велосипедист') {
        return phrase`когда первый велосипедист достигнет отметки ${mark}`
      }
      return localPhrase('в момент, когда участник {{0}} достигнет отметки {{1}}', 'when {{0}} reaches landmark {{1}}', name(start.actorId), mark)
    }
    return bind({ kind: 'stage', actorId: subject.id, stageId: stage.id, field: 'start' })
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

  function conventionalName(subject: Actor, russian: string, english: string): boolean {
    return appLocale() === 'ru' ? subject.name === russian : subject.name === english && statementSubjectName(lesson, subject) !== subject.name
  }

  function isConventionalHand(subject: Actor): boolean {
    return (subject.glyph === 'hourHand' && conventionalName(subject, 'Часовая стрелка', 'Hour hand')) ||
      (subject.glyph === 'minuteHand' && conventionalName(subject, 'Минутная стрелка', 'Minute hand'))
  }

  function trainMovesForward(subject: Actor): boolean {
    const signs = subject.stages.map(stage => known(stage.rate, units.rate)?.cmp(0))
    return signs.includes(1) && signs.every(sign => sign === 0 || sign === 1)
  }

  function trainNameSuffix(subject: Actor): Phrase {
    return conventionalName(subject, 'Поезд', 'Train') ? '' : phrase` ${proseName(actorName(subject))}`
  }

  function context(): Phrase {
    const origin = scene.landmarks.find(point => known(point.at, units.quantity)?.cmp(0) === 0)
    const points = scene.landmarks.map(point => {
      const mark = markName(point.id)
      if (point === origin) return localPhrase('Начало отсчёта — отметка {{0}}.', 'Landmark {{0}} is the origin.', mark)
      const coordinate = bind({ kind: 'landmark', markId: point.id, field: 'coordinate' })
      return line(localPhrase('Координата отметки {{0}} — {{1}}', 'Landmark {{0}} is at {{1}}', mark, coordinate))
    })
    const data = join(points, ' ')
    switch (scene.environment) {
      case 'road': {
        const intro = hasSameDirectionCyclists ? tr('Велосипедисты едут по прямой дороге в одном направлении.', 'Two cyclists ride in the same direction along a straight road.')
          : twoCyclists ? tr('Два велосипедиста движутся по прямой дороге.', 'Two cyclists ride along a straight road.') : tr(...statementWording(['Движение происходит по прямой дороге.', 'The route follows a straight road.'], ['Дорога прямая.', 'The road is straight.']))
        return join([intro, data], ' ')
      }
      case 'rail':
        return data.length ? data : tr(...statementWording(
          ['Движение происходит по прямому железнодорожному пути.', 'The route follows a straight railway track.'],
          ['Железнодорожный путь прямой.', 'The railway track is straight.'],
        ))
      case 'river': {
        if (scene.actors.some(actor => actor.current !== undefined)) {
          const currents = routeTrialGroups(scene).map(group => {
            const [first] = group
            const trial = displayTrialName(lesson, first)
            const label = first.current !== undefined ? proseName(actorName(first)) : trial ? quote(trial)
              : localPhrase('участников {{0}}', 'with {{0}}', join(group.map(actorName), ', '))
            return line(localPhrase(
              ...statementWording(
                ['В опыте {{0}} направленная скорость течения — {{1}}', 'In the trial {{0}}, the signed velocity of the current is {{1}}'],
                ['В опыте {{0}} проекция скорости течения на ось равна {{1}}', 'In the trial {{0}}, the signed velocity of the current is {{1}}'],
              ),
              label, amount(riverCurrent(scene, first), units.rate)))
          })
          return join([data, ...currents], ' ')
        }
        const flow = scene.current ?? '0'
        const sign = statementDirection(lesson, flow, units.rate)
        const direction = sign === 1 ? tr(' в сторону роста координаты', ' in the positive direction') : sign === -1 ? tr(' в сторону уменьшения координаты', ' in the negative direction') : ''
        const quantity = sign === undefined ? tr('Проекция скорости течения на ось', 'The signed velocity of the current') : tr('Скорость течения', 'The speed of the current')
        const current = sign === 0 ? tr('Скорость течения равна нулю.', 'There is no current.')
          : line(localPhrase('{{0}}{{1}} — {{2}}', '{{0}}{{1}} is {{2}}', quantity, direction,
            amount(flow, units.rate, sign !== undefined, {
              kind: 'scene', field: 'current', ...(sign !== undefined && { absolute: true as const }),
            })))
        return join([data, current], ' ')
      }
      case 'lake':
        return join([tr(...statementWording(
          ['На озере вода неподвижна.', 'The lake water is still.'],
          ['На озере нет течения.', 'There is no current in the lake.'],
        )), data], ' ')
      case 'ring':
        return join([line(localPhrase(
          'Длина круговой трассы — {{0}}',
          'The circular track is {{0}} long',
          amount(scene.extent, units.quantity, false, { kind: 'scene', field: 'extent' }))), data], ' ')
      case 'clock':
        return join([tr('Углы отсчитываются от отметки «12» по часовой стрелке.', 'Angles are measured clockwise from 12 o’clock.'), line(localPhrase(
          'Полный оборот — {{0}}',
          'One full turn is {{0}}',
          amount(scene.extent, units.quantity, false, { kind: 'scene', field: 'extent' }))), data], ' ')
      case 'work': {
        if (scene.independentStocks) return tr('Объём выполненной работы учитывают отдельно для каждого заказа.', 'Work is recorded separately for each job.')
        const batch = !previousWording && displayUnit(units.quantity, 'en') === 'item' && question.kind === 'stockTarget' && equals(question.target, scene.extent, units.quantity)
          ? line(localPhrase('Размер партии — {{0}}', 'The batch contains {{0}}', amount(scene.extent, units.quantity, false, {kind:'scene', field:'extent'}))) : ''
        const initial = known(scene.initialStock ?? '0', units.quantity)?.cmp(0) === 0
          ? tr('Работу начинают с нуля.', 'No work has been completed at the start.')
          : line(localPhrase(
            'К началу выполнено {{0}}',
            'The amount of work already completed at the start is {{0}}',
            amount(scene.initialStock ?? '0', units.quantity, false, { kind: 'scene', field: 'initialStock' })))
        const stop = scene.finiteWork && !previousWording
          ? line(localPhrase('Работа прекращается, когда выполнено {{0}}', 'Work stops after completing {{0}}',
            amount(scene.extent, units.quantity, false, {kind:'scene', field:'extent'}))) : ''
        return join([batch, initial, stop], ' ')
      }
      case 'tank': {
        if (scene.independentStocks) return tr('В каждом опыте отдельная труба наполняет свою пустую ёмкость. Время отсчитывают от открытия каждой трубы.', 'In each trial a separate pipe fills an empty tank. Time is measured from the moment that pipe opens.')
        const capacity = amount(scene.extent, units.quantity, false, { kind: 'scene', field: 'extent' })
        const stock = amount(scene.initialStock ?? '0', units.quantity, false, { kind: 'scene', field: 'initialStock' })
        if (previousWording) {
          return localPhrase(
            '{{0}} При переполнении лишняя вода переливается через край.',
            '{{0}} Any excess water spills over the rim.',
            line(localPhrase('Вместимость — {{0}}. В начале в ёмкости {{1}} воды', 'The tank holds {{0}}. It initially contains {{1}} of water', capacity, stock)))
        }
        return localPhrase(
          'Ёмкость рассчитана на {{0}}. Вначале в ней {{1}} воды. Избыток воды переливается через край.',
          'The tank holds {{0}} and starts with {{1}} of water. Any excess water spills over the rim.',
          capacity, stock)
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
      if (scene.environment === 'tank' && (subject.glyph === 'inlet' || subject.glyph === 'outlet')) return tr('закрывается', 'closes')
      return isFirst ? tr('не работает', 'is idle') : tr('прекращает работу', 'stops working')
    }
    if (scene.environment === 'tank') {
      if (sign === 1) return localPhrase(...statementWording(['подаёт воду с расходом {{0}}', 'supplies water at {{0}}'], ['наполняет ёмкость со скоростью {{0}}', 'fills the tank at {{0}}']), stageRate(subject, stage, true))
      if (sign === -1) return localPhrase(...statementWording(['отводит воду с расходом {{0}}', 'removes water at {{0}}'], ['отводит воду со скоростью {{0}}', 'drains water at {{0}}']), stageRate(subject, stage, true))
      return describeStageRate(subject, stage, false, tr('работает с расходом', 'has a flow rate of'), tr('работает с неизвестным расходом', 'has an unknown flow rate'),
        tr(' (положительный знак означает приток)', ' (positive values indicate inflow)'))
    }
    if (sign === -1) return localPhrase(
      ...statementWording(
        ['уменьшает выполненный объём с темпом {{0}}', 'reduces the amount of completed work at a rate of {{0}}'],
        ['уменьшает объём готовой работы со скоростью {{0}}', 'reduces the amount of completed work at a rate of {{0}}'],
      ),
      stageRate(subject, stage, true))
    const action = isFirst ? tr('приступает к работе', 'starts work') : tr('работает', 'works')
    const productivity = describeStageRate(subject, stage, sign !== undefined, tr('с производительностью', 'at a rate of'), tr('с неизвестной производительностью', 'at an unknown rate'))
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
      if (from && to && to.cmp(from) === sign) return localPhrase('к отметке {{0}}', 'towards landmark {{0}}', markName(next.markId))
    }
    return sign === 1 ? tr('в сторону роста координаты', 'in the positive direction') : tr('в сторону уменьшения координаты', 'in the negative direction')
  }

  function routeDirection(stage: Stage): -1 | 0 | 1 | undefined {
    return stage.docked ? 0 : statementDirection(lesson, stage.rate, units.rate)
  }

  function motionAction(subject: Actor, stage: Stage, index: number): Phrase {
    const isFirst = index === 0
    const river = scene.environment === 'river'
    const sign = river ? statementDirection(lesson, stage.rate, units.rate) : known(stage.rate, units.rate)?.cmp(0)
    const flow = river ? statementDirection(lesson, riverCurrent(scene, subject), units.rate) : undefined
    const stateStartingPosition = isFirst && subject !== cycleQuestionActor
    const initial = stateStartingPosition ? phrase` ${location(subject.initial)}` : ''
    if (stage.docked) return isFirst ? localPhrase('остаётся{{0}} без движения относительно берега', 'remains stationary relative to the bank{{0}}', initial) : tr('останавливается относительно берега', 'comes to rest relative to the bank')
    if (sign === 0 && (!river || flow === 0)) {
      return isFirst ? localPhrase('находится{{0}} без движения', 'remains stationary{{0}}', initial) : tr('останавливается', 'stops')
    }
    const verb = subject.glyph === 'cyclist' && isFirst ? tr('выезжает', 'sets off') : isFirst ? tr('начинает движение', 'starts moving') : tr('движется', 'moves')
    const departure = stateStartingPosition ? phrase` ${location(subject.initial, true)}` : ''
    const base = phrase`${verb}${departure}`
    if (scene.environment === 'river') {
      if (sign === 0) return localPhrase('дрейфует{{0}} вместе с водой', 'drifts with the current{{0}}', departure)
      if (sign === undefined) {
        const speed = describeStageRate(subject, stage, false,
          tr('с направленной скоростью относительно воды', 'with a signed velocity relative to the water of'), tr('с неизвестной скоростью относительно воды', 'at an unknown speed relative to the water'))
        return phrase`${base} ${speed}`
      }
      const speed = describeStageRate(subject, stage, true,
        tr(...statementWording(['с собственной скоростью', 'at a still-water speed of'], ['со скоростью', 'at'])),
        tr(...statementWording(['с неизвестной собственной скоростью', 'at an unknown still-water speed'],
          ['с неизвестной скоростью относительно воды', 'at an unknown still-water speed'])),
        previousWording ? '' : tr(' относительно воды', ' relative to the water'))
      if (flow) {
        if (previousWording) {
          const direction = sign === flow ? tr(' по течению', ' downstream') : tr(' курсом против течения', ' on an upstream heading')
          return phrase`${base}${direction} ${speed}`
        }
        if (sign === flow) return localPhrase('{{0}} по течению {{1}}', '{{0}} downstream {{1}}', base, speed)
        const turns = index > 0 && routeDirection(subject.stages[index - 1]) === -sign
        return turns ? localPhrase('разворачивается и берёт курс против течения {{0}}', 'turns and heads upstream {{0}}', speed)
          : localPhrase('держит курс против течения{{0}} {{1}}', 'heads upstream{{0}} {{1}}', departure, speed)
      }
      return localPhrase('берёт курс{{0}} {{1}} {{2}}', 'sets off{{0}} {{1}} {{2}}', departure, riverCourse(subject, stage, sign), speed)
    }
    if (scene.environment === 'clock') {
      const direction = sign === -1 ? tr(' против часовой стрелки', ' counterclockwise') : sign === 1 ? tr(' по часовой стрелке', ' clockwise') : ''
      const starts = isFirst ? localPhrase(...statementWording(
        ['в начале находится{{0}} и движется', 'starts{{0}} and moves'],
        ['находится{{0}} и начинает двигаться', 'starts{{0}} and moves'],
      ), initial) : tr('движется', 'moves')
      const speed = describeStageRate(subject, stage, sign !== undefined, tr('с угловой скоростью', 'at an angular speed of'), tr('с неизвестной угловой скоростью', 'at an unknown angular speed'))
      return phrase`${starts}${direction} ${speed}`
    }
    const previous = subject.stages[index - 1]
    const previousSign = previous && routeDirection(previous)
    const hadMotion = previousSign === 0 && subject.stages.slice(0, index - 1).some(earlier => {
      const direction = routeDirection(earlier)
      return direction === 1 || direction === -1
    })
    const restart = previousSign === 0 ? (hadMotion ? tr('возобновляет движение', 'resumes moving') : tr('начинает движение', 'starts moving')) : undefined
    if (sign === undefined) {
      const speed = describeStageRate(subject, stage, false, tr('с направленной скоростью', 'with velocity'), tr('с неизвестной скоростью', 'at an unknown speed'))
      return phrase`${restart ?? base} ${speed}`
    }
    const speed = stageRate(subject, stage, true)
    if (sign === 1 && previousSign === 1 && isMeasuredTrain(scene.environment, subject)) return localPhrase('переходит на скорость {{0}}', 'changes speed to {{0}}', speed)
    const movement = restart ?? (previousSign === -sign ? tr('разворачивается и движется', 'turns back and moves')
      : previousSign === sign ? tr('продолжает движение', 'continues') : base)
    if (usesCurrentStatementWording() && scene.environment === 'road' && scene.landmarks.length && index > 0) {
      const lastDirection = subject.stages.slice(0,index).reverse().map(routeDirection).find(d => d !== 0)
      if (lastDirection === sign || lastDirection === -sign) {
        if (restart) return lastDirection === sign
          ? localPhrase('после остановки продолжает путь в том же направлении со скоростью {{0}}', 'continues in the same direction after the stop at {{0}}', speed)
          : localPhrase('после остановки едет обратно со скоростью {{0}}', 'travels back after the stop at {{0}}', speed)
        return localPhrase('{{0}} со скоростью {{1}}', '{{0}} at {{1}}',movement,speed)
      }
    }
    const direction = sign === -1 ? tr(' в сторону уменьшения координаты', ' in the negative direction') : isFirst ? '' : tr(' в сторону роста координаты', ' in the positive direction')
    return localPhrase('{{0}}{{1}} со скоростью {{2}}', '{{0}}{{1}} at {{2}}', movement, direction, speed)
  }

  function actorFacts(subject: Actor): Phrase {
    const facts:Phrase[] = []
    const subjectLabel = actorName(subject)
    if (velocityGraph && subject.stages[0]?.graph?.quantity !== 'position') {
      facts.push(localPhrase('Начальное значение скорости на графике {{0}} равно {{1}}.',
        'The initial velocity on the graph {{0}} is {{1}}.', quote(subjectLabel), amount(subject.initial, velocityGraph.speed)))
    }
    for (let index=0; index<subject.stages.length; index++) {
      const stage = subject.stages[index]
      if (stage.graph) {
        const end = graphRunEnd(subject.stages,index)
        facts.push(bind({kind:'stage', actorId:subject.id, stageId:stage.id, field:'graph', untilStageId:subject.stages[end+1]?.id}))
        index = end
        continue
      }
      if (velocityGraph) {
        const acceleration: Scalar = stage.docked ? '0' : scene.environment === 'river'
          ? {op:'add',left:stage.rate,right:riverCurrent(scene,subject)} : stage.rate
        facts.push(localPhrase('На графике {{0}} этап {{1}} начинается {{2}}. Ускорение на этом этапе равно {{3}}.',
          'On the graph {{0}}, stage {{1}} begins {{2}}. The acceleration during this stage is {{3}}.',
          quote(subjectLabel), String(index + 1), trigger(stage, subject), amount(acceleration, velocityGraph.acceleration)))
        continue
      }
      const action = isAccumulation(scene.environment)
        ? accumulationAction(subject, stage, index === 0)
        : motionAction(subject, stage, index)
      const startsAtZero = stage.start.kind === 'time' && known(stage.start.minutes, units.time)?.cmp(0) === 0
      const when = startsAtZero ? '' : trigger(stage, subject)
      if (previousWording && when && stage.start.kind === 'time') {
        facts.push(line(localPhrase('{{0}} {{1}} {{2}}', 'At {{2}}, {{0}} {{1}}', subjectLabel, action, when)))
      } else if (!previousWording && stage.start.kind === 'reaches' && stage.start.actorId === subject.id) {
        facts.push(line(localPhrase('{{0}} у отметки {{1}} {{2}}', '{{0}} {{2}} on reaching landmark {{1}}',
          subjectLabel, markName(stage.start.markId), action)))
      } else {
        const separator = !when ? '' : text(when).startsWith(tr('когда ', 'when ')) ? tr(', ', ' ') : ' '
        facts.push(line(phrase`${subjectLabel} ${action}${separator}${when}`))
      }
    }
    if (!velocityGraph && subject.stages[0]?.graph?.quantity === 'distance') {
      facts.unshift(line(localPhrase('В начале отсчёта {{0}} находится {{1}}', 'At the start, {{0}} is {{1}}', subjectLabel, location(subject.initial))))
    }
    if (!velocityGraph && subject.stages.length === 0 && !isAccumulation(scene.environment)) {
      facts.push(line(localPhrase('{{0}} находится {{1}}', '{{0}} is {{1}}', subjectLabel, location(subject.initial))))
    }
    if (subject.length !== undefined) {
      const kind = subject.glyph === 'train' ? tr('поезда ', 'the train ') : tr('участника ', 'the participant ')
      const label = conventionalName(subject, 'Поезд', 'Train') && subject.glyph === 'train' ? '' : phrase`${proseName(actorName(subject))} `
      facts.push(line(localPhrase('Длина {{0}}{{1}}— {{2}}', 'The length of {{0}}{{1}}is {{2}}', kind, label, amount(subject.length, units.quantity))))
    }
    if (isMeasuredTrain(scene.environment, subject)) {
      facts.push(localPhrase(
        ...statementWording(
          ['Координата поезда{{0}} задаёт положение его правого на схеме конца.', 'The coordinate of the train{{0}} gives the position of its right-hand end in the diagram.'],
          ['Положение поезда{{0}} отсчитывают по его правому концу на схеме.', 'On the diagram, the position of the train{{0}} is measured at its right-hand end.'],
        ),
        trainNameSuffix(subject)))
    }
    if (scene.repeatRoute) facts.push(localPhrase(
      ...statementWording(
        ['Возврат длится {{0}}. Оба этапа повторяются до первого касания отметки {{1}}, где участник сразу останавливается.', 'The return leg takes {{0}}. Both stages repeat until the participant first reaches landmark {{1}} and stops immediately.'],
        ['Обратный путь занимает {{0}}. Оба этапа повторяются, пока участник впервые не достигнет отметки {{1}}. Там он сразу останавливается.', 'The return leg takes {{0}}. Both stages repeat until the participant first reaches landmark {{1}} and stops immediately.'],
      ),
      amount(scene.repeatRoute.returnMinutes,units.time), markName(scene.repeatRoute.stopMarkId)))
    return join(facts, ' ')
  }

  function observationText(observation: Observation): Phrase {
    const { minutes, quantity, value } = observation
    let what: Phrase
    const velocity = usesWorkAndRouteStoryWording() && velocityObservationLabel(scene, quantity.kind)
    if (velocity && 'actorId' in quantity) {
      const series = actor(quantity.actorId)
      const graph = scene.actors.length > 1 && series
        ? localPhrase(' на графике {{0}}', ' on the graph {{0}}', quote(actorName(series))) : ''
      what = localPhrase('{{0}}{{1}}', 'the {{0}}{{1}}', velocity.toLowerCase(), graph)
    } else switch (quantity.kind) {
      case 'stock':
        what = scene.environment === 'tank' ? tr('объём воды в ёмкости', 'the volume of water in the tank') : tr('выполненный объём работы', 'the amount of work completed')
        break
      case 'position': {
        const subject = actor(quantity.actorId)
        what = scene.independentStocks ? (scene.environment === 'work'
          ? localPhrase(...statementWording(['выполненная работа для «{{0}}»', 'the amount of work completed for {{0}}'], ['объём работы в заказе {{0}}', 'the amount completed on the job for {{0}}']), name(quantity.actorId)) : localPhrase('объём в отдельном опыте {{0}}', 'the volume in the separate trial for {{0}}', name(quantity.actorId))) : isMeasuredTrain(scene.environment, subject)
          ? localPhrase('координата правого конца поезда{{0}}', 'the coordinate of the right-hand end of the train{{0}}', trainNameSuffix(subject))
          : !previousWording && subject && ['boat', 'raft'].includes(subject.glyph) && statementSubjectName(lesson, subject) !== subject.name
            ? localPhrase('координата {{0}}', 'the coordinate of {{0}}', eventActorName(subject, lesson))
            : localPhrase('координата участника {{0}}', 'the coordinate of {{0}}', name(quantity.actorId))
        break
      }
      case 'leftEnd': {
        const subject = actor(quantity.actorId)
        what = localPhrase(
          'координата левого конца поезда{{0}}',
          'the coordinate of the left-hand end of the train{{0}}',
          subject ? trainNameSuffix(subject) : '')
        break
      }
      case 'distance':
        what = localPhrase('путь, пройденный участником {{0}}', 'the distance travelled by {{0}}', name(quantity.actorId))
        break
    }
    return line(localPhrase(
      ...statementWording(
        ['Через {{0}} от начала {{1}} — {{2}}', 'At {{0}} after the start, {{1}} is {{2}}'],
        ['Через {{0}} после начала отсчёта {{1}} — {{2}}', '{{0}} after the start, {{1}} is {{2}}'],
      ),
      amount(minutes, units.time), what, amount(value, units.quantity)))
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
    const pair = [actor(firstId), actor(secondId)]
    if (!previousWording &&
        pair.some(subject => subject?.glyph === 'car' && conventionalName(subject, 'Автобус', 'Bus')) &&
        pair.some(subject => subject?.glyph === 'car' && conventionalName(subject, 'Фургон', 'Van')))
      return tr('между автобусом и фургоном', 'between the bus and the van')
    const point = (id: string) => {
      const subject = actor(id)
      return isMeasuredTrain(scene.environment, subject)
        ? localPhrase('правым концом поезда{{0}}', 'the right-hand end of the train{{0}}', trainNameSuffix(subject)) : localPhrase('участником {{0}}', '{{0}}', name(id))
    }
    return [firstId, secondId].some(id => isMeasuredTrain(scene.environment, actor(id)))
      ? localPhrase('между {{0}} и {{1}}', 'between {{0}} and {{1}}', point(firstId), point(secondId))
      : localPhrase('между участниками {{0}} и {{1}}', 'between {{0}} and {{1}}', name(firstId), name(secondId))
  }

  function occurrenceLabel(value?: number): string {
    const ordinal = meetingOrdinal(value)
    const firstThree = [tr('впервые', 'for the first time'), tr('во второй раз', 'for the second time'), tr('в третий раз', 'for the third time')]
    if (ordinal <= 3) return firstThree[ordinal - 1]
    const suffix = new Intl.PluralRules('en', { type: 'ordinal' }).select(ordinal)
    const ending = suffix === 'one' ? 'st' : suffix === 'two' ? 'nd' : suffix === 'few' ? 'rd' : 'th'
    return tr('в {{0}}-й раз', 'for the {{0}}{{1}} time', ordinal, ending)
  }

  function ask(): Phrase {
    if (questionInteractionIssue(lesson)) return tr('Выберите участников и этап одного опыта для вопроса об их взаимном положении.', 'Select participants and a stage from the same trial to ask about their relative positions.')
    if (velocityGraph && (question.kind === 'distance' || question.kind === 'averageSpeed')) {
      const subject = actor(question.actorId)
      const graph = scene.actors.length > 1 && subject ? phrase` ${quote(actorName(subject))}` : ''
      if (question.kind === 'distance') return localPhrase(
        'По графику{{0}} определите путь за первые {{1}}. Ответ дайте в {{2}}.',
        'Use the graph{{0}} to find the distance travelled in the first {{1}}. Give your answer in {{2}}.',
        graph, amount(question.minutes, units.time), displayUnit(velocityGraph.distance))
      const stage = 'toStageId' in question ? subject?.stages.find(s => s.id === question.toStageId) : undefined
      const end = 'toMinutes' in question ? amount(question.toMinutes, units.time) :
        stage?.start.kind === 'time' ? amount(stage.start.minutes, units.time) :
        stage && subject ? localPhrase('начала этапа {{0}}', 'the start of stage {{0}}', String(subject.stages.indexOf(stage) + 1)) :
        tr('начала выбранного этапа', 'the start of the selected stage')
      return localPhrase(
        'По графику{{0}} определите среднюю скорость от {{1}} до {{2}}. Ответ дайте в {{3}}.',
        'Use the graph{{0}} to find the average speed from {{1}} to {{2}}. Give your answer in {{3}}.',
        graph, amount(question.fromMinutes, units.time), end, displayUnit(velocityGraph.speed))
    }
    switch (question.kind) {
      case 'speedProfile': return speedProfileQuestion()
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
          if (!previousWording && fromStart && leader?.glyph === 'runner' && follower?.glyph === 'runner' &&
              leader.name === tr('Первый пешеход', 'Walker 1') && follower.name === tr('Второй пешеход', 'Walker 2') &&
              equals(leader.initial, '0', units.quantity) && equals(follower.initial, '0', units.quantity))
            return localPhrase('На каком расстоянии от места старта пешеходы встретятся снова? Ответ дайте в {{0}}.',
              'How far from the starting point do the walkers next meet? Give your answer in {{0}}.', displayUnit(units.quantity))
          const from = fromStart ? tr('после старта', 'after the start') : selected && previousWording
            ? localPhrase('после начала этапа, который наступает {{0}}', 'after the start of the stage that begins {{0}}',
              trigger(selected.stage, selected.subject)) : selected
              ? localPhrase(
              'после начала этапа № {{0}} у участника {{1}}',
              'after {{1}} begins stage {{0}}',
              String(selected.subject.stages.indexOf(selected.stage) + 1), name(selected.subject.id)) : tr('после начала выбранного этапа', 'after the selected stage begins')
          return localPhrase(
            'На какой отметке участники {{0}} и {{1}} впервые встретятся {{2}}? Ответ дайте в {{3}}.',
            'At what coordinate do {{0}} and {{1}} first meet {{2}}? Give your answer in {{3}}.',
            name(question.firstId), name(question.secondId), from, displayUnit(units.quantity))
        }
        if (hasSameDirectionCyclists && leader === first && follower === second && selected?.subject === follower) {
          const leaderStage = leader?.stages[0]
          const leaderStartsAtZero = leaderStage?.start.kind === 'time' && known(leaderStage.start.minutes, units.time)?.cmp(0) === 0
          const start = selected?.stage.start
          const isChase = leaderStartsAtZero && start?.kind === 'reaches' && start.actorId === leader.id &&
            equals(leader.initial, follower.initial, units.quantity)
          if (isChase && (appLocale() === 'en' ||
              (leader.name === 'Первый велосипедист' && follower.name === 'Второй велосипедист'))) {
            return localPhrase(
              ...statementWording(
                ['Через сколько минут от старта первого велосипедиста второй впервые догонит его после своего выезда? Где это произойдёт?', 'How many minutes after {{0}} sets off does {{1}} first catch up? Where does this happen?'],
                ['Через сколько минут после старта первого велосипедиста второй его догонит? Где они встретятся?', 'How many minutes after {{0}} sets off does {{1}} first catch up? Where does this happen?'],
              ),
              actorName(leader), actorName(follower))
          }
        }
        let bound: Phrase = tr('начала выбранного этапа', 'the selected stage begins')
        if (selected) {
          const { subject, stage } = selected
          const index = subject.stages.indexOf(stage)
          const participant = subject === leader ? tr('первого участника', 'the first participant')
            : subject === follower ? tr('второго участника', 'the second participant') : localPhrase('участника {{0}}', '{{0}}', proseName(actorName(subject)))
          const rate = known(stage.rate, units.rate)
          const current = scene.environment === 'river' ? known(riverCurrent(scene, subject), units.rate) : q(0)
          const moves = rate && current && rate.add(current).cmp(0) !== 0
          const departs = index === 0 && !stage.docked && isLinearRoute(scene.environment) && moves
          bound = departs ? localPhrase('начала движения {{0}}', '{{0}} starts moving', participant) : localPhrase('начала этапа № {{0}} {{1}}', '{{1}} begins stage {{0}}', String(index + 1), participant)
        }
        return localPhrase(
          'Когда и где участники {{0}} и {{1}} впервые встретятся после {{2}}? Время укажите от начала отсчёта.',
          'When and where do {{0}} and {{1}} first meet after {{2}}? Measure time from the start.',
          name(question.firstId), name(question.secondId), bound)
      }
      case 'stockTarget': {
        const duration = stockQuestionDuration(question.answerUnit || scene.period === 'day' ? stockAnswerUnit(lesson) : undefined)
        const target = known(question.target, units.quantity)
        const allStartTogether = (glyph: Actor['glyph']) => scene.actors.every(subject => {
          const start = subject.stages[0]?.start
          return subject.glyph === glyph && subject.stages.length === 1 &&
            start?.kind === 'time' && known(start.minutes, units.time)?.cmp(0) === 0
        })
        const currentEdition = usesCurrentStatementWording()
        const activeAtStart = !currentEdition ? [] : scene.actors.filter(a => {
          const stage = a.stages[0]
          if (stage?.start.kind !== 'time' || known(stage.start.minutes,units.time)?.cmp(0) !== 0) return false
          return Boolean(known(stage.rate,units.rate)?.cmp(0))
        })
        if (scene.environment === 'tank') {
          if (currentEdition && scene.actors.length === 2 && !scene.independentStocks &&
            scene.actors.every(a => a.glyph === 'inlet' || a.glyph === 'outlet') && activeAtStart.length &&
            scene.actors.some(a => a.stages.length > 1)) {
            const both = activeAtStart.length === 2
            const inlet = !both && activeAtStart[0].glyph === 'inlet' && known(activeAtStart[0].stages[0].rate,units.rate)?.cmp(0) === 1
            const opening = both ? tr('после открытия обеих труб', 'after both pipes were opened') :
              inlet ? tr('после открытия подающей трубы', 'after the inlet was opened') : undefined
            if (opening && (target?.cmp(0) === 0 || equals(question.target,scene.extent,units.quantity))) {
              return target?.cmp(0) === 0
                ? localPhrase('Через сколько {{0}} {{1}} бак опустеет?', 'How {{0}} {{1}} will the tank be empty?', duration,opening)
                : localPhrase('Через сколько {{0}} {{1}} бак наполнится?', 'How {{0}} {{1}} will the tank be full?', duration,opening)
            }
          }
          if (!previousWording && question.answerUnit === 'min' && target?.cmp(0) === 1 &&
              typeof question.target === 'object' && 'param' in question.target && question.target.param === 'volume' &&
              !scene.independentStocks && equals(scene.initialStock ?? '0', '0', units.quantity) &&
              scene.actors.length > 1 && allStartTogether('inlet'))
            return localPhrase('За сколько минут они вместе подадут {{0}} воды?',
              'How many minutes will they take to supply {{0}} of water together?', amount(question.target, units.quantity))
          if (target?.cmp(0) === 0) return localPhrase(...statementWording(
            ['Через сколько {{0}} от начала ёмкость опустеет?', 'How {{0}} after the start will the tank be empty?'],
            ['Через сколько {{0}} ёмкость опустеет?', 'How {{0}} after the start will the tank be empty?'],
          ), duration)
          return equals(question.target, scene.extent, units.quantity)
            ? localPhrase(...statementWording(
              ['Через сколько {{0}} от начала ёмкость заполнится полностью?', 'How {{0}} after the start will the tank be full?'],
              ['Через сколько {{0}} ёмкость заполнится доверху?', 'How {{0}} after the start will the tank be full?'],
            ), duration)
            : localPhrase(
              ...statementWording(
                ['Через сколько {{0}} от начала объём воды впервые достигнет {{1}}?', 'How {{0}} after the start will the volume of water first reach {{1}}?'],
                ['Через сколько {{0}} в ёмкости впервые будет {{1}} воды?', 'How {{0}} after the start will the volume of water first reach {{1}}?'],
              ),
              duration, amount(question.target, units.quantity))
        }
        if (usesRevisedStatementWording() && scene.environment === 'work' && !scene.finiteWork && !scene.independentStocks &&
            displayUnit(units.quantity, 'en') === 'item' && target && target.denominator !== 1n)
          return localPhrase(
            'Через сколько {{0}} от начала объём выполненной работы достигнет {{1}} в пересчёте на целые изделия?',
            'How {{0}} after the start will the amount of work completed reach the equivalent of {{1}}?',
            duration, amount(question.target, units.quantity))
        if (scene.environment === 'work' &&
            isWholeOrder(units.quantity, target, known(scene.extent, units.quantity))) {
          if (!previousWording && scene.actors.length === 3 && allStartTogether('worker') &&
              ['firstSecondHours', 'firstThirdHours', 'secondThirdHours'].every(id => param(id)?.given)) {
            return localPhrase('За сколько {{0}} они выполнят одну единицу работы втроём?',
              'How {{0}} will all three take to complete one unit of work together?', duration)
          }
          if (!previousWording && scene.actors.length === 3 && allStartTogether('worker'))
            return [{ reference: { kind: 'question' }, text: tr('За сколько {{0}} они выполнят всю работу втроём?',
              'How {{0}} will all three take to finish the job together?', duration) }]
          return [{ reference: { kind: 'question' }, text: tr(...statementWording(
            ['Сколько {{0}} от начала потребуется, чтобы выполнить весь заказ?', 'How {{0}} will it take to complete the whole job?'],
            scene.actors.length === 2 && param('soloHours0')?.given && param('soloHours1')?.given
              ? ['Сколько {{0}} потребуется, чтобы закончить эту работу?', 'How {{0}} will it take to finish the work?']
              : ['Сколько {{0}} потребуется на весь заказ?', 'How {{0}} will it take to complete the whole job?'],
          ), duration) }]
        }
        if (!previousWording && displayUnit(units.quantity, 'en') === 'item' && equals(question.target, scene.extent, units.quantity)) {
          if (currentEdition && activeAtStart.length === 1 && scene.actors.length === 2 && scene.actors.every(a => {
            const stage = a.stages[0]
            return a.glyph === 'worker' && a.stages.length === 1 && stage.start.kind === 'time' &&
              known(stage.start.minutes,units.time) !== undefined && known(stage.rate,units.rate)?.cmp(0) === 1
          })) {
            const firstWorker = statementSubjectName(lesson,activeAtStart[0])
            return localPhrase('Через сколько {{0}} будет готова партия из {{2}}, если считать с момента, когда {{1}} приступит к работе?',
              'How {{0}} after {{1}} starts work will the batch of {{2}} be ready?',duration,firstWorker,amount(question.target,units.quantity))
          }
          const worker = scene.actors.length === 1 && scene.actors[0].glyph === 'worker' ? scene.actors[0] : undefined
          const name = worker?.name.match(/^(Анна|Лада) одна$|^(Anna|Lada) alone$/u)
          if (currentEdition) {
            const orderSize = amount(question.target,units.quantity)
            return name
              ? localPhrase('За сколько {{0}} {{1}} изготовит {{2}}, если будет работать самостоятельно?', 'How {{0}} will {{1}} take to make {{2}} alone?',duration,name[1] ?? name[2],orderSize)
              : localPhrase('Через сколько {{0}} при таком режиме работы будет готова партия из {{1}}?', 'How {{0}} will it take to make the batch of {{1}}?',duration,orderSize)
          }
          if (name) return localPhrase('За сколько {{0}} {{1}} выполнит заказ самостоятельно?',
            'How {{0}} will {{1}} take to complete the order alone?', duration, name[1] ?? name[2])
          return localPhrase('Через сколько {{0}} будет готова вся партия?', 'How {{0}} will it take to finish the batch?', duration)
        }
        if (!previousWording && displayUnit(units.quantity, 'en') === 'item') return localPhrase(
          'Сколько {{0}} пройдёт с начала отсчёта, прежде чем будет готово {{1}}?',
          'How {{0}} after the start will {{1}} be ready?', duration, amount(question.target, units.quantity))
        return localPhrase(
          ...statementWording(
            ['Сколько {{0}} от начала потребуется, чтобы выполнить {{1}}?', 'How {{0}} will it take to complete {{1}}?'],
            ['Через сколько {{0}} объём выполненной работы достигнет {{1}}?', 'How {{0}} will it take for the amount of work completed to reach {{1}}?'],
          ),
          duration, amount(question.target, units.quantity))
      }
      case 'parameter': {
        const entry = param(question.paramId)
        if (!entry) return tr('Найдите значение выбранной величины.', 'Find the value of the selected quantity.')
        const unit = displayUnit(entry.unit)
        const unitSuffix = unit && (previousWording || unit !== '1') ? phrase` (${bind({ kind: 'parameter', paramId: entry.id, field: 'unit' }, unit)})` : ''
        const catalogLabel = !previousWording && catalogQuantityLabel(lesson, entry.id, entry.label)
        if (catalogLabel) {
          if (scene.environment === 'road' && entry.id === 'actualSpeed' &&
              scene.actors.some(subject => subject.id === 'actual' &&
                subject.stages.some(({rate}) => typeof rate === 'object' && 'param' in rate && rate.param === entry.id))) {
            return localPhrase(
              'С какой скоростью пришлось ехать, чтобы прибыть вовремя? Ответ дайте в {{0}}.',
              'What speed was needed to arrive on time? Give your answer in {{0}}.',
              bind({ kind: 'parameter', paramId: entry.id, field: 'unit' }, unit))
          }
          if (scene.environment === 'road' && entry.id === 'minutesSinceSecondStart' && unit === displayUnit('min')) {
            const rider = first && conventionalName(first, 'Велосипедист', 'Cyclist')
            const scooter = second && conventionalName(second, 'Электросамокат', 'Electric scooter rider')
            const firstRate = first?.stages[0] && known(first.stages[0].rate, units.rate)
            const secondRate = second?.stages[0] && known(second.stages[0].rate, units.rate)
            if (rider && scooter && firstRate?.cmp(0) === 1 && secondRate?.cmp(firstRate) === 1 && usesCurrentStatementWording())
              return tr('Сколько минут прошло от выезда человека на электросамокате до того момента, когда он догнал велосипедиста?',
                'How many minutes passed between the scooter rider setting off and catching up with the cyclist?')
            if (rider && scooter && firstRate?.cmp(0) === 1 && secondRate?.cmp(firstRate) === 1)
              return tr('Через сколько минут после выезда человек на самокате догнал велосипедиста?',
                'How many minutes after setting off did the scooter rider catch up with the cyclist?')
            return tr('Через сколько минут после второго выезда они встретились?',
              'How many minutes after the second departure did they meet?')
          }
          if (/^Собственная скорость /u.test(entry.label)) return localPhrase(
            'Найдите собственную скорость {{0}}{{1}}.', 'Find the still-water speed of {{0}}{{1}}.', entry.label.slice('Собственная скорость '.length), unitSuffix)
          if (/^Still-water speed /u.test(entry.label)) return phrase`Find the ${entry.label[0].toLowerCase() + entry.label.slice(1)}${unitSuffix}.`
        }
        if (scene.environment === 'river' && lesson.eventFacts?.length) {
          const usesTarget = (value?: Scalar) => typeof value === 'object' && 'param' in value && value.param === entry.id
          const lower = parameterDomain(entry)?.min
          const magnitude = entry.given ? q(entry.value).cmp(0) >= 0 : lower !== undefined && q(lower).cmp(0) >= 0
          if (usesTarget(scene.current)) {
            const quantity = magnitude ? tr('скорость течения', 'current speed') : tr('направленную скорость течения', 'signed velocity of the current')
            if (catalogLabel && magnitude && entry.label === 'c') return localPhrase(
              'Найдите {{0}}{{1}}.', 'Find the {{0}}{{1}}.', quantity, unitSuffix)
            return localPhrase('Найдите {{0}} {{1}}{{2}}.', 'Find the {{0}} {{1}}{{2}}.', quantity, parameterLabel(entry), unitSuffix)
          }
          const boats = scene.actors.filter(a => a.glyph === 'boat' && a.stages.some(stage => usesTarget(stage.rate)))
          if (magnitude && boats.length === 1) {
            const boat = boats[0]
            const genitiveName = eventActorName(boat, lesson)
            if (catalogLabel && entry.label === 'v') return localPhrase(
              'Найдите собственную скорость {{0}}{{1}}.', 'Find the still-water speed of {{0}}{{1}}.', genitiveName, unitSuffix)
            return localPhrase(
              'Найдите собственную скорость {{0}} {{1}}{{2}}.',
              'Find the still-water speed of {{0}}, {{1}}{{2}}.',
              genitiveName, parameterLabel(entry), unitSuffix)
          }
        }
        const train = scene.actors.find(subject => subject.glyph === 'train' &&
          subject.length && typeof subject.length === 'object' && 'param' in subject.length && subject.length.param === entry.id)
        if (!previousWording && train && /^(Первый|Второй|Третий) поезд$/u.test(train.name) && catalogQuantityLabel(lesson, entry.id, entry.label) && statementSubjectName(lesson, train) !== train.name) {
          const ordinal = train.name === 'Первый поезд' ? 'первого' : train.name === 'Второй поезд' ? 'второго' : 'третьего'
          return localPhrase('Найдите длину {{0}} поезда{{1}}.', 'Find the length of train {{0}}{{1}}.', ordinal, unitSuffix)
        }
        if (!previousWording && train && appLocale() === 'en' && /^Train [1-3]$/u.test(train.name))
          return localPhrase('Найдите длину {{0}}{{1}}.', 'Find the length of {{0}}{{1}}.', actorName(train), unitSuffix)
        if (train) return localPhrase('Найдите длину поезда{{0}}{{1}}.', 'Find the length of the train{{0}}{{1}}.', trainNameSuffix(train), unitSuffix)
        if (catalogLabel) {
          const {label} = entry
          const lowerInitial = label[0].toLowerCase() + label.slice(1)
          if (usesCurrentStatementWording() && appLocale() === 'ru') {
            const solo = /^Время работы по отдельности — (вторая труба|второй фильтр|первый принтер)$/u.exec(label)
            const names: Record<string, string> = {'вторая труба':'второй трубы','второй фильтр':'второго фильтра','первый принтер':'первого принтера'}
            if (solo) return phrase`Найдите время самостоятельной работы ${names[solo[1]]}${unitSuffix}.`
            const description = lowerInitial.replace(/^средняя скорость /u, 'среднюю скорость ')
              .replace(/^плановая выработка /u, 'плановую выработку ')
            if (/^(?:среднюю скорость|плановую выработку|полное время|кратчайший путь|путь к моменту) /u.test(description))
              return phrase`Найдите ${description}${unitSuffix}.`
          }
          if (/^(скорость|длина|длину|разность|число|количество|объём|время|длительность|расход|производительность|расстояние) /iu.test(label)) {
            const description = lowerInitial.startsWith('длина ') ? 'длину ' + lowerInitial.slice('длина '.length) : lowerInitial
            return localPhrase('Найдите {{0}}{{1}}.', 'Find {{0}}{{1}}.', description, unitSuffix)
          }
          if (appLocale() === 'en' && /\s/u.test(label)) {
            const descriptive = /^(speed |train speed|downhill speed|spring current speed|current speed|time |length |distance |work rate |rate |flow |volume |number |amount |difference |duration |barge speed|freight train’s speed|van’s speed|cyclist’s |old motorboat’s |green team’s |winning cyclist’s )/iu
            const revised = usesCurrentStatementWording() && /^(?:average speed|driving speed|still-water speed|motorcyclist’s speed|yacht speed|total distance|total time|elapsed time|elapsed braking time|output rate|solo time|joint pumping time|planned daily output|delay before|shortest road distance|cookies eaten)\b/iu.test(label)
            const description = /^(Sheets in one |Cards completed by )/u.test(label) || (revised && label.startsWith('Cookies eaten ')) ? 'the number of ' + lowerInitial
              : descriptive.test(label) || revised ? 'the ' + lowerInitial : label
            return phrase`Find ${description}${unitSuffix}.`
          }
        }
        const quantity = entry.role === 'duration' ? tr('время ', 'time ') : ''
        return localPhrase('Найдите {{0}}{{1}}{{2}}.', 'Find {{0}}{{1}}{{2}}.', quantity, parameterLabel(entry), unitSuffix)
      }
      case 'arrival': {
        const subject = actor(question.actorId)
        const mark = landmark(question.markId)
        const returns = subject && mark && equals(subject.initial, mark.at, units.quantity)
        const target = markName(question.markId)
        if (question.answerQuantity === 'cycle') {
          const inspection = !previousWording &&
            subject?.name === tr('Тележка для проверки шва', 'Trolley for inspecting the seam') &&
            mark?.label === tr('Сигнальная метка', 'Signal marker')
          const cycleQuestion = inspection
            ? tr('В каком по счёту цикле тележка впервые достигнет сигнальной метки?',
              'On which cycle does the trolley first reach the signal marker?')
            : localPhrase('В каком по счёту цикле участник {{0}} впервые достигнет отметки {{1}}?',
              'During which cycle does {{0}} first reach landmark {{1}}?', name(question.actorId), target)
          if (cycleQuestionActor) return localPhrase('Начальная координата — {{0}}. {{1}}', 'The starting position is {{0}}. {{1}}',
            amount(cycleQuestionActor.initial, units.quantity), cycleQuestion)
          return cycleQuestion
        }
        const action = returns ? localPhrase('вернётся к отметке {{0}}', 'return to landmark {{0}}', target) : localPhrase('достигнет отметки {{0}}', 'reach landmark {{0}}', target)
        const traveller = isMeasuredTrain(scene.environment, subject)
          ? localPhrase('правый конец поезда{{0}}', 'the right-hand end of the train{{0}}', trainNameSuffix(subject)) : previousWording ? localPhrase('участник {{0}}', '{{0}}', name(question.actorId)) : subjectName(question.actorId)
        const occurrence = occurrenceLabel(question.ordinal)
        const cutoff = known(question.afterMinutes, units.time)?.cmp(0) === 0 ? ''
          : localPhrase(
            ' Учитывайте только прибытия строго после момента {{0}}.',
            ' Count only arrivals strictly after {{0}}.',
            amount(question.afterMinutes, units.time))
        return localPhrase(
          'Через сколько минут от начала отсчёта {{0}} {{1}} {{2}}?{{3}}',
          'How many minutes after the start does {{0}} {{2}} {{1}}?{{3}}',
          traveller, occurrence, action, cutoff)
      }
      case 'averageSpeed': {
        const subject = actor(question.actorId)
        const stage = 'toStageId' in question ? subject?.stages.find(s => s.id === question.toStageId) : undefined
        const from = known(question.fromMinutes, units.time)?.cmp(0) === 0 ? tr('с начала отсчёта', 'from the start') : localPhrase('с момента {{0}}', 'from time {{0}}', amount(question.fromMinutes, units.time))
        const finalStop = stage && subject?.stages.at(-1) === stage && (stage.docked ||
          (scene.environment !== 'river' && known(stage.rate, units.rate)?.cmp(0) === 0))
        const beginsAtZero = (value: Scalar) => known(value, units.time)?.cmp(0) === 0
        const firstStart = subject?.stages[0]?.start
        const frame = scene.environment === 'river' || scene.environment === 'lake' ? tr(' относительно берега', ' relative to the bank') : ''
        if (!previousWording && scene.actors.length === 1 && subject && finalStop && beginsAtZero(question.fromMinutes) &&
            firstStart?.kind === 'time' && beginsAtZero(firstStart.minutes)) {
          const hasStop = subject.stages.slice(0, -1).some(s => s.docked ||
            (scene.environment !== 'river' && known(s.rate, units.rate)?.cmp(0) === 0))
          const finish = stage.start.kind === 'reaches' ? landmark(stage.start.markId) : undefined
          const namedFinish = finish && !catalogLandmarkLabel(lesson, finish)
            ? localPhrase(' до отметки {{0}}', ' ending at landmark {{0}}', markName(finish.id)) : ''
          return localPhrase('Найдите среднюю скорость{{0}} за весь путь{{3}}{{1}}. Ответ дайте в {{2}}.',
            'Find the average speed{{0}} for the whole trip{{3}}{{1}}. Give your answer in {{2}}.',
            subject.glyph === 'marker' ? '' : frame,
            hasStop ? tr(' с учётом остановок', ', including time spent at stops') : '', displayUnit(units.rate), namedFinish)
        }
        const end = 'toMinutes' in question ? localPhrase('до момента {{0}}', 'to time {{0}}', amount(question.toMinutes, units.time))
          : finalStop ? (stage.start.kind === 'reaches' ? localPhrase(
            'до конечной остановки у отметки {{0}}',
            'until the final stop at landmark {{0}}',
            markName(stage.start.markId, tr('финиш', 'finish'))) : tr('до конечной остановки', 'until the final stop'))
          : subject && stage ? localPhrase(
            'до начала этапа {{0}} ({{1}})',
            'until the start of stage {{0}} ({{1}})',
            String(subject.stages.indexOf(stage) + 1), trigger(stage, subject)) : tr('до начала выбранного этапа', 'until the selected stage begins')
        return localPhrase(
          'Найдите среднюю скорость участника {{0}}{{1}} {{2}} {{3}}. Ответ дайте в {{4}}.',
          'Find the average speed of {{0}}{{1}} {{2}} {{3}}. Give your answer in {{4}}.',
          name(question.actorId), frame, from, end, displayUnit(units.rate))
      }
      case 'distance':
        if (previousWording) {
          return localPhrase('Какой путь пройдёт участник {{0}} с начала отсчёта до момента {{1}}?',
            'How far does {{0}} travel in the first {{1}}?', name(question.actorId), amount(question.minutes, units.time))
        }
        return localPhrase(
          'Какой путь пройдёт {{0}} за первые {{1}}?',
          'How far does {{0}} travel in the first {{1}}?',
          subjectName(question.actorId), amount(question.minutes, units.time))
      case 'separation':
        return localPhrase(
          ...statementWording(
            ['Каким будет расстояние {{0}} через {{1}} от начала отсчёта?', 'What is the distance {{0}} at {{1}} after the start?'],
            ['Чему будет равно расстояние {{0}} через {{1}} после начала отсчёта?', 'What is the distance {{0}} {{1}} after the start?'],
          ),
          separationOf(question.firstId, question.secondId), amount(question.minutes, units.time))
      case 'graphSpeed': {
        const stage = actor(question.actorId)?.stages.find(s => s.id === question.stageId)
        const span = stage?.graph && stage.start.kind === 'time'
          ? localPhrase(
            ' от {{0}} до {{1}}',
            ' from {{0}} to {{1}}',
            amount(stage.start.minutes, units.time), amount(stage.graph.endMinutes, units.time)) : ''
        const frame = scene.environment === 'river' || scene.environment === 'lake' ? tr(' относительно берега', ' relative to the bank') : ''
        return localPhrase(
          'Чему равен модуль скорости участника {{0}}{{1}} на участке графика{{2}}?{{3}}',
          'What is the speed of {{0}}{{1}} on the graph segment{{2}}?{{3}}',
          name(question.actorId), frame, span, velocitySceneUnits(scene) ? '' :
            localPhrase(' Ответ дайте в {{0}}.', ' Give your answer in {{0}}.', displayUnit(units.rate)))
      }
      case 'position': {
        const subject = actor(question.actorId)
        const time = amount(question.minutes, units.time)
        if (scene.independentStocks && previousWording) return localPhrase(
          'Какое количество накопится в опыте {{0}} через {{1}}?',
          'How much has accumulated in the trial for {{0}} after {{1}}?', name(question.actorId), time)
        if (scene.independentStocks) return localPhrase(
          scene.environment === 'tank' ? 'Сколько воды будет в ёмкости через {{1}} в опыте {{0}}?' : 'Сколько работы будет выполнено через {{1}} в заказе {{0}}?',
          scene.environment === 'tank' ? 'How much water is in the tank for {{0}} after {{1}}?' : 'How much of the job for {{0}} is complete after {{1}}?',
          name(question.actorId), time)
        if (subject?.glyph === 'boat' && (appLocale() === 'en' || subject.name === 'Катер' || subject.name === 'Лодка')) {
          return localPhrase(
            'Где окажется {{0}} через {{1}} от начала отсчёта?',
            'Where will {{0}} be {{1}} after the start?',
            appLocale() === 'en' ? statementSubjectName(lesson, subject) : subject.name.toLowerCase(), time)
        }
        const reference = isMeasuredTrain(scene.environment, subject)
          ? localPhrase(
            '{{0}} конца поезда{{1}}',
            'the {{0}} end of the train{{1}}',
            trainMovesForward(subject) ? tr('переднего', 'front') : tr('правого', 'right-hand'), trainNameSuffix(subject))
          : localPhrase('участника {{0}}', '{{0}}', name(question.actorId))
        return localPhrase(
          'Какой будет координата {{0}} через {{1}} от начала отсчёта?',
          'What is the coordinate of {{0}} at {{1}} after the start?',
          reference, time)
      }
      case 'trainPassage': {
        const subject = actor(question.actorId)
        const entry = markName(question.entryMarkId)
        const exit = markName(question.exitMarkId)
        const train = localPhrase('поезда{{0}}', 'the train{{0}}', subject ? trainNameSuffix(subject) : '')
        if (question.entryMarkId === question.exitMarkId) {
          return localPhrase(
            ...statementWording(
              ['Сколько времени займёт первый полный проход {{0}} мимо отметки {{1}}? Считайте от прохождения отметки передним по ходу концом до её прохождения задним.', 'How long does it take {{0}} to pass landmark {{1}} completely for the first time? Time the passage from when the front reaches the landmark until the rear passes it.'],
              ['Сколько времени займёт первый полный проход {{0}} мимо отметки {{1}}? Начните отсчёт, когда передний конец поезда достигнет отметки, и закончите, когда задний её пройдёт.', 'On its first complete passage past landmark {{1}}, how long does it take from the moment the front of {{0}} reaches the landmark until the rear passes it?'],
            ),
            train, entry)
        }
        return localPhrase(
          ...statementWording(
            ['Сколько времени займёт первый полный проход {{0}} от отметки {{1}} до отметки {{2}}? Считайте от достижения первой отметки передним по ходу концом до достижения второй задним.', 'How long does it take {{0}} to pass from landmark {{1}} to landmark {{2}} completely for the first time? Time the passage from when the front reaches the first landmark until the rear reaches the second.'],
            ['Сколько времени займёт первый полный проход {{0}} от отметки {{1}} до отметки {{2}}? Начните отсчёт, когда передний конец поезда достигнет первой отметки, и закончите, когда задний достигнет второй.', 'On the first complete passage of {{0}} from landmark {{1}} to landmark {{2}}, how long does it take from the moment the front reaches the first landmark until the rear reaches the second?'],
          ),
          train, entry, exit)
      }
      case 'firstCoincidence': {
        const ordinal = meetingOrdinal(question.ordinal)
        const occurrence = occurrenceLabel(ordinal)
        const separation = question.separation ?? '0'
        const distance = known(separation, units.quantity)?.cmp(0) === 0 ? undefined : amount(separation, units.quantity)
        const extended = ordinal > 1 || distance !== undefined
        const bound = known(question.afterMinutes, units.time)?.cmp(0) === 0
          ? tr('начала отсчёта', 'the start')
          : localPhrase(...statementWording(
            ['момента {{0}} от начала отсчёта', '{{0}} from the start'],
            ['{{0}} от начала отсчёта', '{{0}} from the start'],
          ), amount(question.afterMinutes, units.time))
        const after = previousWording ? phrase`${extended ? tr(' строго после ', ' strictly after ') : tr(' после ', ' after ')}${bound}?${extended ? tr(' Время укажите в минутах от начала отсчёта.', ' Give the time in minutes from the start.') : ''}` : extended ? localPhrase(
          '? Учитывайте только моменты после {{0}}. Ответ дайте в минутах от начала отсчёта.',
          '? Count only times after {{0}}. Give your answer in minutes from the start.', bound)
          : localPhrase(' после {{0}}?', ' after {{0}}?', bound)
        const quotedSubjects = () => localPhrase('{{0}} и {{1}}', '{{0}} and {{1}}', name(question.firstId), name(question.secondId))
        const subjects = previousWording ? quotedSubjects()
          : localPhrase('{{0}} и {{1}}', '{{0}} and {{1}}', subjectName(question.firstId), subjectName(question.secondId))
        if (scene.environment === 'clock') {
          const hands = [actor(question.firstId), actor(question.secondId)]
          const conventionalNames = hands.every(hand => hand && isConventionalHand(hand)) && hands[0]?.glyph !== hands[1]?.glyph
          if (distance !== undefined) {
            const angle = conventionalNames ? tr('часовой и минутной стрелками', 'the hour and minute hands') : previousWording ? localPhrase('стрелками {{0}}', 'the hands {{0}}', subjects) : localPhrase('стрелками {{0}} и {{1}}', 'the hands {{0}} and {{1}}', name(question.firstId), name(question.secondId))
            return localPhrase(
              'Когда меньший угол между {{0}} {{1}} будет равен {{2}}{{3}}',
              'When will the smaller angle between {{0}} equal {{2}} {{1}}{{3}}',
              angle, occurrence, distance, after)
          }
          const labels = conventionalNames ? tr('часовая и минутная стрелки', 'the hour and minute hands') : previousWording ? localPhrase('стрелки {{0}}', 'the hands {{0}}', subjects) : localPhrase('стрелки {{0}} и {{1}}', 'the hands {{0}} and {{1}}', name(question.firstId), name(question.secondId))
          return localPhrase('Когда {{0}} {{1}} совпадут{{2}}', 'When will {{0}} coincide {{1}}{{2}}', labels, occurrence, after)
        }
        if (scene.environment === 'ring') {
          const riders = [actor(question.firstId), actor(question.secondId)]
          const [firstRate, secondRate] = riders.map(rider =>
            rider?.stages.length === 1 && rider.stages[0].start.kind === 'time' &&
              known(rider.stages[0].start.minutes, units.time)?.cmp(0) === 0
              ? known(rider.stages[0].rate, units.rate) : undefined)
          if (!previousWording && !distance && firstRate && secondRate &&
              firstRate.cmp(0) !== 0 && firstRate.cmp(0) === secondRate.cmp(0) &&
              firstRate.abs().cmp(secondRate.abs()) !== 0 &&
              known(question.afterMinutes, units.time)?.cmp(0) === 0) {
            const fasterIndex = firstRate.abs().cmp(secondRate.abs()) > 0 ? 0 : 1
            const faster = riders[fasterIndex]!
            const slower = riders[1 - fasterIndex]!
            const paired = /^(Первый|Второй) (.+)$/u.exec(faster.name)
            const other = /^(Первый|Второй) (.+)$/u.exec(slower.name)
            const fasterName = paired && other && paired[2] === other[2]
              ? statementSubjectName(lesson, faster) : subjectName(faster.id)
            const slowerName = paired && other && paired[2] === other[2] && fasterName !== faster.name
              ? tr(other[1] === 'Первый' ? 'первого' : 'второго', '') : subjectName(slower.id)
            return localPhrase(
              'Через сколько минут после старта {{0}} {{2}} догонит {{1}}?',
              'How many minutes after the start will {{0}} catch up with {{1}} {{2}}?',
              fasterName, slowerName, occurrence)
          }
          if (!previousWording && !distance && scene.actors.length === 2 && firstRate && secondRate &&
              firstRate.cmp(0) * secondRate.cmp(0) === -1 && known(question.afterMinutes, units.time)?.cmp(0) === 0) {
            return localPhrase('Через сколько минут после старта они {{0}} встретятся?',
              'How many minutes after the start will they meet {{0}}?', occurrence)
          }
          if (distance !== undefined) {
            return localPhrase(
              'Когда длина меньшей дуги между участниками {{0}} {{1}} будет равна {{2}}{{3}}',
              'When will the shorter arc between {{0}} have length {{2}} {{1}}{{3}}',
              quotedSubjects(), occurrence, distance, after)
          }
          return localPhrase(
            ...statementWording(
              ['Когда участники {{0}} {{1}} окажутся в одной точке трассы{{2}}', 'When will {{0}} be at the same point on the track {{1}}{{2}}'],
              ['Когда {{0}} {{1}} встретятся на трассе{{2}}', 'When will {{0}} be at the same point on the track {{1}}{{2}}'],
            ),
            subjects, occurrence, after)
        }
        if (!previousWording && scene.environment === 'river' && scene.actors.length === 2 && !distance &&
            known(question.afterMinutes, units.time)?.cmp(0) === 0 &&
            [actor(question.firstId), actor(question.secondId)].every(subject => {
              const stage = subject?.stages[0]
              return subject?.glyph === 'boat' && stage?.start.kind === 'time' && !stage.docked &&
                known(stage.start.minutes, units.time)?.cmp(0) === 0
            })) {
          return localPhrase('Через сколько минут после отправления суда {{0}} встретятся?',
            'How many minutes after setting off will the boats meet {{0}}?', occurrence)
        }
        if (isLinearRoute(scene.environment) && distance !== undefined) {
          return localPhrase(
            'Когда расстояние {{0}} {{1}} будет равно {{2}}{{3}}',
            'When will the distance {{0}} equal {{2}} {{1}}{{3}}',
            separationOf(question.firstId, question.secondId), occurrence, distance, after)
        }
        return localPhrase(...statementWording(
          ['Когда участники {{0}} {{1}} встретятся{{2}}', 'When will {{0}} meet {{1}}{{2}}'],
          ['Когда {{0}} {{1}} встретятся{{2}}', 'When will {{0}} meet {{1}}{{2}}'],
        ), subjects, occurrence, after)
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
  const ctx: StoryContext = { lesson, units, bind, amount, known, equals, actorName, stageRate, domainText }
  const story: StatementStory | undefined = usesPreviousStatementWording() ? undefined
    : (usesWorkAndRouteStoryWording()
      ? unitJumpStory(ctx) ?? shortestRingDistanceStory(ctx) ?? workRateStory(ctx) ?? workStageStory(ctx)
        ?? roadContactStory(ctx) ?? marinePassageStory(ctx) ?? waterMeasurementsStory(ctx)
        ?? ringFinishStory(ctx) ?? vehicleSpeedStory(ctx)
      : undefined)
      ?? (usesExpandedSceneStoryWording() ? ringTrainingStory(ctx) ?? roadArrivalStory(ctx) : undefined)
      ?? (usesSceneStoryWording() ? pairedTrialStory(ctx) ?? routeAverageStory(ctx) : undefined)
      ?? encounterStory(ctx) ?? railWorkStory(ctx) ?? routeStory(ctx)
  if (questionOnly) return story?.question ?? ask()
  const observations = join(lesson.observations?.map(observationText) ?? [], ' ')
  const bounds = join(parameters.map(domainText), ' ')
  const eventFacts = join(lesson.eventFacts?.map(fact => bind({kind: 'eventFact', factId: fact.id})) ?? [], ' ')
  const relations = join(lesson.relations?.map(relation => bind({ kind: 'relation', relationId: relation.id })) ?? [], ' ')
  const clock = !scene.landmarks.length && scene.actors.every(isConventionalHand) && conventionalClockStart(lesson)
  const trials = scene.actors.some(actor => actor.trialId !== undefined) ? routeTrialGroups(scene) : []
  const runSetup = trials.length > 1 ? join([
    tr(...statementWording(
      ['Время в каждом опыте отсчитывают от его собственного начала.', 'Time is measured from the start of each trial.'],
      ['В каждом опыте время отсчитывают заново.', 'Each trial has its own starting time.'],
    )),
    ...trials.map(group => {
      const [first] = group
      const trial = displayTrialName(lesson, first)
      if (group.length === 1 && (!trial || trial === first.name))
        return line(localPhrase('В отдельном опыте движется {{0}}', '{{0}} moves in a separate trial', proseName(actorName(first))))
      const label = trial ? quote(trial) : tr('с общим стартом отсчёта', 'with a common start time')
      return line(localPhrase(
        previousWording ? 'Состав опыта {{0}} — {{1}}' : group.length === 1 ? 'В опыте {{0}} участвует {{1}}' : 'В опыте {{0}} участвуют {{1}}',
        'The trial {{0}} includes {{1}}',
        label, join(group.map(actor => proseName(actorName(actor))), ', ')))
    }),
  ], ' ') : ''
  const sceneFacts = story?.facts ?? (clock
    ? [localPhrase(
      'В начале отсчёта часы показывают {{0}}. Стрелки движутся равномерно.',
      'At the start the clock reads {{0}}. Both hands move at constant speeds.',
      bind({ kind: 'clockStart' }, clock))]
    : [context(), join(scene.actors.map(actorFacts), ' ')])
  // Keeping a generated question together preserves its ordinal, cutoff, pair and target
  // when the teacher edits the surrounding prose and later changes the question.
  const linkedQuestion = question.kind === 'stockTarget' ||
    (appLocale() === 'en' && question.kind === 'position' && actor(question.actorId)?.glyph === 'boat') ||
    question.kind === 'averageSpeed' || question.kind === 'catch' || question.kind === 'graphSpeed' ||
    question.kind === 'distance' || question.kind === 'arrival' || question.kind === 'separation' ||
    question.kind === 'parameter' ||
    question.kind === 'firstCoincidence'
  const wording = story?.question ?? ask()
  const finalQuestion: Phrase = story?.question || linkedQuestion ? [{ reference: { kind: 'question' }, text: text(wording) }] : wording
  return join([story?.includesRunSetup ? '' : runSetup, ...sceneFacts, story?.includesObservations ? '' : observations,
    story?.includesEventFacts ? '' : eventFacts, story?.includesBounds ? '' : bounds,
    story?.includesRelations ? '' : relations, finalQuestion], '\n\n')
}
