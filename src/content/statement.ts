import { conventionalClockStart } from '../domain/clock'
import { meetingOrdinal } from '../domain/meeting'
import {
  isAccumulation, parameterDomain, parameterIds,
  type Actor, type Lesson, type Observation, type Parameter, type Scalar, type Stage, type Trigger,
} from '../domain/model'
import { isMeasuredTrain } from '../domain/train'
import { q, type Rational } from '../domain/rational'
import { displayUnit, normalizeScalar, resolveQuantity, sceneUnits } from '../domain/units'

const operations = { add: '+', sub: '−', mul: '·', div: '/' } as const

function withUnit(value: string, unit: string): string {
  const label = displayUnit(unit)
  const separator = label === '°' || label === '%' || !label ? '' : ' '
  return value + separator + label
}

function numberText(value: Rational): string {
  return value.toString().replace('-', '−')
}

function quote(value: string): string {
  return '«' + value + '»'
}

function symbolFor(label: string): string {
  return /\s/u.test(label) ? quote(label) : label
}

function line(value: string): string {
  return value.endsWith('.') ? value : value + '.'
}

/** Compose the condition from problem data. Values chosen to illustrate an unknown
 * are available to the scene, but never read by this presentation path. */
export function generateStatement(lesson: Lesson): string {
  const { scene, parameters, question } = lesson
  const units = sceneUnits(scene)
  const param = (id: string) => parameters.find(entry => entry.id === id)
  const actor = (id: string) => scene.actors.find(entry => entry.id === id)
  const name = (id: string) => quote(actor(id)?.name ?? 'участник не указан')

  function known(value: Scalar, unit: string): Rational | undefined {
    return parameterIds(value).every(id => param(id)?.given) ? resolveQuantity(value, parameters, unit) : undefined
  }

  function expression(value: Scalar, nested = false): string {
    if (typeof value === 'string') return numberText(q(value))
    if ('param' in value) {
      const entry = param(value.param)
      if (!entry) return '?'
      return entry.given ? numberText(q(entry.value)) : symbolFor(entry.label)
    }
    const symbol = operations[value.op]
    const text = expression(value.left, true) + ' ' + symbol + ' ' + expression(value.right, true)
    return nested ? '(' + text + ')' : text
  }

  function amount(value: Scalar, unit: string, absolute = false): string {
    if (typeof value === 'object' && 'param' in value) {
      const entry = param(value.param)
      if (!entry) return withUnit('?', unit)
      const printed = entry.given
        ? numberText(absolute ? q(entry.value).abs() : q(entry.value))
        : symbolFor(entry.label)
      return withUnit(printed, entry.unit || unit)
    }
    const magnitude = known(value, unit)
    if (magnitude) return withUnit(numberText(absolute ? magnitude.abs() : magnitude), unit)
    const normalized = normalizeScalar(value, parameters, unit)
    return withUnit('(' + expression(normalized) + ')', unit)
  }

  function equals(first: Scalar, second: Scalar, unit: string): boolean {
    if (typeof first === 'object' && 'param' in first && typeof second === 'object' && 'param' in second) {
      if (first.param === second.param) return true
    }
    const a = known(first, unit)
    const b = known(second, unit)
    return a !== undefined && b !== undefined && a.cmp(b) === 0
  }

  function location(at: Scalar): string {
    const mark = scene.landmarks.find(point => equals(at, point.at, units.quantity))
    if (mark) return 'у отметки ' + quote(mark.label)
    const coordinate = scene.environment === 'clock' ? 'на угле ' : 'в точке с координатой '
    return coordinate + amount(at, units.quantity)
  }

  function trigger(start: Trigger, subjectId?: string): string {
    if (start.kind === 'time') {
      return known(start.minutes, units.time)?.cmp(0) === 0
        ? 'в начале отсчёта'
        : 'через ' + amount(start.minutes, units.time) + ' от начала отсчёта'
    }
    if (start.kind === 'distance') {
      return 'в момент, когда участник ' + name(start.actorId) + ' пройдёт суммарно ' + amount(start.distance, units.quantity)
    }
    const mark = scene.landmarks.find(point => point.id === start.markId)
    const markLabel = quote(mark?.label ?? 'не указана')
    if (start.actorId === subjectId) return 'по достижении отметки ' + markLabel
    const dependency = actor(start.actorId)
    if (subjectId && hasSameDirectionCyclists && dependency === first && dependency?.name === 'Первый велосипедист') {
      return 'когда первый велосипедист достигнет отметки ' + markLabel
    }
    return 'в момент, когда участник ' + name(start.actorId) + ' достигнет отметки ' + markLabel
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

  function trainNameSuffix(subject: Actor): string {
    return subject.name === 'Поезд' ? '' : ' ' + quote(subject.name)
  }

  function context(): string {
    const origin = scene.landmarks.find(point => known(point.at, units.quantity)?.cmp(0) === 0)
    const points = scene.landmarks.map(point => point === origin
      ? 'Начало отсчёта — отметка ' + quote(point.label) + '.'
      : line('Координата отметки ' + quote(point.label) + ' — ' + amount(point.at, units.quantity)))
    const data = points.join(' ')
    switch (scene.environment) {
      case 'road': {
        const intro = hasSameDirectionCyclists ? 'Велосипедисты едут по прямой дороге в одном направлении.'
          : twoCyclists ? 'Два велосипедиста движутся по прямой дороге.' : 'Движение происходит по прямой дороге.'
        return [intro, data].filter(Boolean).join(' ')
      }
      case 'rail':
        return data || 'Движение происходит по прямому железнодорожному пути.'
      case 'river': {
        const flow = scene.current ?? '0'
        const sign = known(flow, units.rate)?.cmp(0)
        const direction = sign === 1 ? ' в сторону роста координаты' : sign === -1 ? ' в сторону уменьшения координаты' : ''
        const current = sign === 0 ? 'Скорость течения равна нулю.' : line('Скорость течения' + direction + ' — ' + amount(flow, units.rate, sign !== undefined))
        return [data, current].filter(Boolean).join(' ')
      }
      case 'lake':
        return ['На озере вода неподвижна.', data].filter(Boolean).join(' ')
      case 'ring':
        return [line('Длина круговой трассы — ' + amount(scene.extent, units.quantity)), data].filter(Boolean).join(' ')
      case 'clock':
        return ['Углы отсчитываются от отметки «12» по часовой стрелке.', line('Полный оборот — ' + amount(scene.extent, units.quantity)), data].filter(Boolean).join(' ')
      case 'work':
        return known(scene.initialStock ?? '0', units.quantity)?.cmp(0) === 0
          ? 'Работу начинают с нуля.'
          : line('К началу выполнено ' + amount(scene.initialStock ?? '0', units.quantity))
      case 'tank':
        return line('В баке вместимостью ' + amount(scene.extent, units.quantity) + ' изначально ' + amount(scene.initialStock ?? '0', units.quantity) + ' воды') + ' При переполнении лишняя вода переливается через край.'
    }
  }

  function accumulationAction(subject: Actor, stage: Stage, isFirst: boolean): string {
    const sign = known(stage.rate, units.rate)?.cmp(0)
    const speed = amount(stage.rate, units.rate, sign !== undefined)
    if (sign === 0) {
      if (scene.environment === 'tank' && (subject.glyph === 'inlet' || subject.glyph === 'outlet')) return 'закрывается'
      return isFirst ? 'не работает' : 'прекращает работу'
    }
    if (scene.environment === 'tank') {
      if (sign === 1) return 'подаёт воду с расходом ' + speed
      if (sign === -1) return 'отводит воду с расходом ' + speed
      return 'работает с расходом ' + speed + ' (положительный знак означает приток)'
    }
    if (sign === -1) return 'уменьшает выполненный объём с темпом ' + speed
    return (isFirst ? 'приступает к работе с производительностью ' : 'работает с производительностью ') + speed
  }

  function motionAction(subject: Actor, stage: Stage, isFirst: boolean): string {
    const sign = known(stage.rate, units.rate)?.cmp(0)
    const initial = isFirst ? ' ' + location(subject.initial) : ''
    if (stage.docked) return (isFirst ? 'остаётся' + initial + ' без движения относительно берега' : 'останавливается относительно берега')
    if (sign === 0 && (scene.environment !== 'river' || known(scene.current ?? '0', units.rate)?.cmp(0) === 0)) {
      return (isFirst ? 'находится' + initial + ' без движения' : 'останавливается')
    }
    const verb = subject.glyph === 'cyclist' && isFirst ? 'выезжает' : isFirst ? 'начинает движение' : 'движется'
    const departure = initial.replace(/^ у отметки /u, ' от отметки ')
    const base = verb + departure
    const speed = amount(stage.rate, units.rate, sign !== undefined)
    if (scene.environment === 'river') {
      if (sign === 0) return 'дрейфует' + departure + ' вместе с водой'
      const flow = known(scene.current ?? '0', units.rate)?.cmp(0)
      const directedSpeed = sign !== undefined && flow
        ? (sign === flow ? ' по течению' : ' курсом против течения') + ' с собственной скоростью ' + speed
        : ' с направленной скоростью относительно воды ' + amount(stage.rate, units.rate)
      return base + directedSpeed
    }
    if (scene.environment === 'clock') {
      const direction = sign === -1 ? ' против часовой стрелки' : sign === 1 ? ' по часовой стрелке' : ''
      const starts = isFirst ? 'в начале находится' + initial + ' и движется' : 'движется'
      return starts + direction + ' с угловой скоростью ' + speed
    }
    if (sign === undefined) return base + ' с направленной скоростью ' + speed
    if (!isFirst && sign === 1 && isMeasuredTrain(scene.environment, subject)) return 'переходит на скорость ' + speed
    const direction = sign === -1 ? ' в сторону уменьшения координаты' : ''
    return base + direction + ' со скоростью ' + speed
  }

  function actorFacts(subject: Actor): string {
    const startsAtZero = (start: Trigger) => start.kind === 'time' && known(start.minutes, units.time)?.cmp(0) === 0
    const facts = subject.stages.map((stage, index) => {
      const action = isAccumulation(scene.environment)
        ? accumulationAction(subject, stage, index === 0)
        : motionAction(subject, stage, index === 0)
      const when = startsAtZero(stage.start) ? '' : trigger(stage.start, subject.id)
      const separator = !when ? '' : when.startsWith('когда ') ? ', ' : ' '
      return line(subject.name + ' ' + action + separator + when)
    })
    if (subject.stages.length === 0 && !isAccumulation(scene.environment)) {
      facts.push(line(subject.name + ' находится ' + location(subject.initial)))
    }
    if (subject.length !== undefined) {
      const kind = subject.glyph === 'train' ? 'поезда ' : 'участника '
      const label = subject.name === 'Поезд' && subject.glyph === 'train' ? '' : quote(subject.name) + ' '
      facts.push(line('Длина ' + kind + label + '— ' + amount(subject.length, units.quantity)))
    }
    if (isMeasuredTrain(scene.environment, subject)) facts.push('Координата поезда' + trainNameSuffix(subject) + ' задаёт положение его правого на схеме конца.')
    return facts.join(' ')
  }

  function observationText(observation: Observation): string {
    const { minutes, quantity, value } = observation
    let what: string
    switch (quantity.kind) {
      case 'stock':
        what = scene.environment === 'tank' ? 'объём воды в баке' : 'выполненный объём работы'
        break
      case 'position': {
        const subject = actor(quantity.actorId)
        what = isMeasuredTrain(scene.environment, subject)
          ? 'координата правого конца поезда' + trainNameSuffix(subject)
          : 'координата участника ' + name(quantity.actorId)
        break
      }
      case 'leftEnd': {
        const subject = actor(quantity.actorId)
        what = 'координата левого конца поезда' + (subject ? trainNameSuffix(subject) : '')
        break
      }
      case 'distance':
        what = 'путь, пройденный участником ' + name(quantity.actorId)
        break
    }
    return line('Через ' + amount(minutes, units.time) + ' от начала ' + what + ' — ' + amount(value, units.quantity))
  }

  function domainText(entry: Parameter): string {
    const domain = parameterDomain(entry)
    if (!domain) return ''
    const label = symbolFor(entry.label)
    const min = domain.min !== undefined
      ? line(label + (domain.minExclusive ? ' > ' : ' ≥ ') + amount(domain.min, entry.unit))
      : ''
    const max = domain.max !== undefined
      ? line(label + (domain.maxExclusive ? ' < ' : ' ≤ ') + amount(domain.max, entry.unit))
      : ''
    return [min, max].filter(Boolean).join(' ')
  }

  function relationText(relation: NonNullable<Lesson['relations']>[number]): string {
    function formula(value: Scalar): string {
      const normalized = normalizeScalar(value, parameters, relation.unit)
      return expression(normalized)
    }
    const unit = displayUnit(relation.unit)
    return line('Дано равенство ' + formula(relation.left) + ' = ' + formula(relation.right) + (unit ? ' (единицы «' + unit + '»)' : ''))
  }

  function ask(): string {
    switch (question.kind) {
      case 'custom':
        return question.text
      case 'catch': {
        const leader = actor(question.firstId)
        const follower = actor(question.secondId)
        const selected = scene.actors
          .flatMap(subject => subject.stages.map(stage => ({ stage, subject })))
          .find(({ stage }) => stage.id === question.afterStageId)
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
        const bound = selected
          ? 'начала этапа ' + quote(selected.subject.name) + ', который наступает ' + trigger(selected.stage.start)
          : 'начала выбранного этапа'
        return 'Когда и где участники ' + name(question.firstId) + ' и ' + name(question.secondId) + ' впервые встретятся после ' + bound + '? Время укажите от начала отсчёта.'
      }
      case 'stockTarget': {
        if (scene.environment === 'tank') {
          if (known(question.target, units.quantity)?.cmp(0) === 0) return 'Через сколько времени от начала бак опустеет?'
          return equals(question.target, scene.extent, units.quantity)
            ? 'Через сколько времени от начала бак заполнится полностью?'
            : 'Через сколько времени от начала объём воды впервые достигнет ' + amount(question.target, units.quantity) + '?'
        }
        return 'Сколько времени от начала потребуется, чтобы выполнить ' + amount(question.target, units.quantity) + '?'
      }
      case 'parameter': {
        const entry = param(question.paramId)
        if (!entry) return 'Найдите значение выбранной величины.'
        const unit = displayUnit(entry.unit)
        const train = scene.actors.find(subject => subject.glyph === 'train' &&
          subject.length && typeof subject.length === 'object' && 'param' in subject.length && subject.length.param === entry.id)
        if (train) return 'Найдите длину поезда' + trainNameSuffix(train) + (unit ? ' (' + unit + ')' : '') + '.'
        const quantity = entry.role === 'duration' ? 'время ' : ''
        return 'Найдите ' + quantity + symbolFor(entry.label) + (unit ? ' (' + unit + ')' : '') + '.'
      }
      case 'position': {
        const subject = actor(question.actorId)
        const time = amount(question.minutes, units.time)
        if (subject?.glyph === 'boat' && (subject.name === 'Катер' || subject.name === 'Лодка')) {
          return 'Где окажется ' + subject.name.toLowerCase() + ' через ' + time + ' от начала отсчёта?'
        }
        const reference = isMeasuredTrain(scene.environment, subject)
          ? (trainMovesForward(subject) ? 'переднего' : 'правого') + ' конца поезда' + trainNameSuffix(subject)
          : 'участника ' + name(question.actorId)
        return 'Какой будет координата ' + reference + ' через ' + time + ' от начала отсчёта?'
      }
      case 'trainPassage': {
        const subject = actor(question.actorId)
        const marks = scene.landmarks
        const entry = quote(marks.find(mark => mark.id === question.entryMarkId)?.label ?? 'не указана')
        const exit = quote(marks.find(mark => mark.id === question.exitMarkId)?.label ?? 'не указана')
        const train = 'поезда' + (subject ? trainNameSuffix(subject) : '')
        if (question.entryMarkId === question.exitMarkId) {
          return 'Сколько времени займёт первый полный проход ' + train + ' мимо отметки ' + entry + '? ' +
            'Считайте от прохождения отметки передним по ходу концом до её прохождения задним.'
        }
        return 'Сколько времени займёт первый полный проход ' + train + ' от отметки ' + entry + ' до отметки ' + exit + '? ' +
          'Считайте от достижения первой отметки передним по ходу концом до достижения второй задним.'
      }
      case 'firstCoincidence': {
        const ordinal = meetingOrdinal(question.ordinal)
        const occurrence = ['впервые', 'во второй раз', 'в третий раз'][ordinal - 1] ?? 'в ' + ordinal + '-й раз'
        const separation = question.separation ?? '0'
        const distance = known(separation, units.quantity)?.cmp(0) === 0 ? undefined : amount(separation, units.quantity)
        const extended = ordinal > 1 || distance !== undefined
        const bound = known(question.afterMinutes, units.time)?.cmp(0) === 0
          ? 'начала отсчёта'
          : 'момента ' + amount(question.afterMinutes, units.time) + ' от начала отсчёта'
        const after = (extended ? ' строго после ' : ' после ') + bound + '?' +
          (extended ? ' Время укажите в минутах от начала отсчёта.' : '')
        const subjects = name(question.firstId) + ' и ' + name(question.secondId)
        if (scene.environment === 'clock') {
          const hands = [actor(question.firstId), actor(question.secondId)]
          const conventionalNames = hands.every(hand => hand && isConventionalHand(hand)) && hands[0]?.glyph !== hands[1]?.glyph
          if (distance !== undefined) {
            const angle = conventionalNames ? 'часовой и минутной стрелками' : 'стрелками ' + subjects
            return 'Когда меньший угол между ' + angle + ' ' + occurrence + ' будет равен ' + distance + after
          }
          const labels = conventionalNames ? 'часовая и минутная стрелки' : 'стрелки ' + subjects
          return 'Когда ' + labels + ' ' + occurrence + ' совпадут' + after
        }
        if (scene.environment === 'ring') {
          if (distance !== undefined) {
            return 'Когда длина меньшей дуги между участниками ' + subjects + ' ' + occurrence + ' будет равна ' + distance + after
          }
          return 'Когда участники ' + subjects + ' ' + occurrence + ' окажутся в одной точке трассы' + after
        }
        return 'Когда участники ' + subjects + ' ' + occurrence + ' встретятся' + after
      }
    }
  }

  const observations = lesson.observations?.map(observationText).join(' ')
  const bounds = parameters.map(domainText).filter(Boolean).join(' ')
  const relations = lesson.relations?.map(relationText).join(' ')
  const clock = !scene.landmarks.length && scene.actors.every(isConventionalHand) && conventionalClockStart(lesson)
  const sceneFacts = clock
    ? ['В начале отсчёта часы показывают ' + clock + '. Стрелки движутся равномерно.']
    : [context(), scene.actors.map(actorFacts).join(' ')]
  return [...sceneFacts, observations, bounds, relations, ask()].filter(Boolean).join('\n\n')
}
