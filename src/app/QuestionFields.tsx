import { tr } from '../i18n/messages'
import { graphRunEnd } from '../content/statementNodes'
import { differentRouteTrials, routeTrialGroups } from '../domain/routeTrials'
import { isAccumulation, isCyclic, isLinearRoute, parameterIds, type Lesson, type Question, type Scalar } from '../domain/model'
import { q as rational } from '../domain/rational'
import { displayUnit, resolveQuantity } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { isMeasuredTrain } from '../domain/train'
import { Choice, Field, ScalarField, SceneTimeField, TransientInput, WorkTimeUnitField } from './Fields'
import { stockAnswerUnit } from '../domain/workRate'
import { ParameterTargetField } from './RelationFields'
import type { Destination } from './authoringNavigation'
import { questionPrerequisites } from './questionPrerequisites'

function questionNames(environment: Lesson['scene']['environment'], velocity: boolean): Record<Question['kind'], string> {
  return {
    speedProfile:tr('Чтение графика скорости по часам', 'Match hourly speed descriptions'),
    graphSpeed:tr('Скорость на участке ломаной', 'Speed on a graph segment'),
    trainPassage: tr('Время прохождения поезда целиком', 'Time for the whole train to pass'),
    arrival: tr('Прибытие или возвращение к отметке', 'Arrival at or return to a landmark'),
    distance: velocity ? tr('Путь по графику скорости', 'Distance from the velocity graph') : tr('Пройденный путь к заданному моменту', 'Distance travelled by a given time'),
    averageSpeed:velocity ? tr('Средняя скорость по графику', 'Average speed from the velocity graph') : tr('Средняя скорость на маршруте', 'Average speed along the route'),
    separation: tr('Расстояние между участниками в заданный момент', 'Distance between participants at a given time'),
    parameter: tr('Значение величины', 'Value of a quantity'),
    position: tr('Положение в заданный момент', 'Position at a given time'),
    catch: tr('Встреча после начала этапа', 'Meeting after a stage starts'),
    stockTarget: environment === 'tank'
      ? tr('Время до нужного объёма', 'Time to reach the target volume')
      : tr('Время на заданную работу', 'Time to complete a given amount of work'),
    firstCoincidence: environment === 'clock'
      ? tr('Когда стрелки образуют заданный угол', 'When the hands form a given angle')
      : tr('Время встречи или достижения заданного расстояния', 'Time of meeting or reaching a given separation'),
    custom: tr('Свой вопрос', 'Custom question'),
  }
}

function statedSceneQuantity(lesson: Lesson, value?: Scalar) {
  if (value === undefined || parameterIds(value).some(id => !lesson.parameters.find(p => p.id === id)?.given)) return
  try { return resolveQuantity(value, lesson.parameters, lesson.scene.unit) } catch { /* Leave invalid input for the field validator. */ }
}

function defaultArrivalMark(lesson: Lesson, actorId: string): string {
  const { actors, landmarks } = lesson.scene
  const destination = actors.flatMap(actor => actor.stages).map(stage => stage.start)
    .find(start => start.kind === 'reaches' && start.actorId === actorId && landmarks.some(mark => mark.id === start.markId))
  if (destination?.kind === 'reaches') return destination.markId

  const origin = statedSceneQuantity(lesson, actors.find(actor => actor.id === actorId)?.initial)
  const nearby = landmarks.flatMap(mark => {
    const distance = origin && statedSceneQuantity(lesson, mark.at)?.sub(origin).abs()
    return distance && distance.cmp(0) > 0 ? [{mark, distance}] : []
  }).sort((a, b) => a.distance.cmp(b.distance))
  return (nearby[0]?.mark ?? landmarks[0])?.id ?? ''
}

export function QuestionFields({ draft, selectedActorId, targetFollowsExtent, set, navigate }: {
  draft: Lesson; selectedActorId?: string; targetFollowsExtent: boolean
  set: (q: Question) => void; navigate: (destination: Destination) => void
}) {
  const actors = draft.scene.actors.map((actor): [string, string] => [actor.id, actor.name])
  const q = draft.question
  const poolCapacity = q.kind === 'stockTarget' && draft.scene.environment === 'tank' && !draft.scene.independentStocks
    ? statedSceneQuantity(draft, draft.scene.extent) : undefined
  const abovePoolCapacity = q.kind === 'stockTarget' && poolCapacity && (statedSceneQuantity(draft, q.target)?.cmp(poolCapacity) ?? 0) > 0
  const rail = draft.scene.environment === 'rail'
  const clock = draft.scene.environment === 'clock'
  const trainChoices = draft.scene.actors
    .filter(actor => isMeasuredTrain(draft.scene.environment, actor))
    .map((actor): [string, string] => [actor.id, actor.name])
  const marks = draft.scene.landmarks
  const markChoices = marks.map((mark): [string, string] => [mark.id, mark.label])
  const linear = isLinearRoute(draft.scene.environment)
  const cyclic = isCyclic(draft.scene.environment)
  const velocity = !!velocitySceneUnits(draft.scene)
  const graphStages = draft.scene.actors.flatMap(actor => actor.stages.flatMap((stage,i) => stage.graph
    ? [{actorId:actor.id, stageId:stage.id, label:tr('{{0}} · этап {{1}}', '{{0}} · stage {{1}}', actor.name, i + 1)}] : []))
  const previouslySelected = 'actorId' in q ? q.actorId : 'firstId' in q ? q.firstId : selectedActorId
  const first = actors.find(([id]) => id === previouslySelected)?.[0] ?? actors[0]?.[0] ?? ''
  const velocityRanges = velocity ? draft.scene.actors.flatMap(actor => {
    const index = actor.stages.findIndex(stage => stage.graph?.quantity === 'position')
    const start = actor.stages[index]?.start
    if (index < 0 || start.kind !== 'time' || typeof start.minutes !== 'string') return []
    const last = actor.stages[graphRunEnd(actor.stages, index)]
    return [{actorId:actor.id, from:start.minutes, to:last.graph!.endMinutes}]
  }) : []
  const distanceRanges = velocityRanges.filter(range => rational(range.from).cmp(0) === 0)
  function velocityRange(kind: 'averageSpeed' | 'distance', actorId: string) {
    const ranges = kind === 'averageSpeed' ? velocityRanges : distanceRanges
    return ranges.find(range => range.actorId === actorId) ?? ranges[0]
  }
  const graphQuestion = velocity && (q.kind === 'distance' || q.kind === 'averageSpeed')
  const actorChoices = graphQuestion ? actors.filter(([id]) => id === q.actorId ||
    (q.kind === 'distance' ? distanceRanges : velocityRanges).some(range => range.actorId === id)) : actors
  const groups = routeTrialGroups(draft.scene)
  const separateTrials = groups.length > 1
  const pairedActors = separateTrials ? groups.filter(group => group.length > 1).flat() : draft.scene.actors
  const pairChoices = pairedActors.map((actor): [string,string] => [actor.id,actor.name])
  const pairFirst = pairedActors.some(actor => actor.id === first) ? first : pairedActors[0]?.id ?? ''
  const sharedWith = (id: string, other: string) => !differentRouteTrials(draft.scene, id, other)
  const partners = pairChoices.filter(([id]) => id !== pairFirst && sharedWith(pairFirst, id))
  const second = ('secondId' in q && partners.find(([id]) => id === q.secondId)?.[0]) || partners[0]?.[0] || ''
  const minutes = 'minutes' in q ? q.minutes : draft.scene.duration
  const afterMinutes = 'afterMinutes' in q ? q.afterMinutes : '0'
  const ordinal = 'ordinal' in q ? q.ordinal : undefined
  const quantityUnit = displayUnit(draft.scene.unit)
  const angle = clock && ['°', 'turn'].includes(displayUnit(draft.scene.unit, 'en'))
  const separationLabel = cyclic
    ? (angle ? tr('Меньший угол', 'Smaller angle') : tr('Длина меньшей дуги', 'Length of the smaller arc'))
    : tr('Расстояние между участниками', 'Distance between participants')
  function defaultQuestion(kind: string) {
    if (kind === 'speedProfile' && graphStages.length) set({kind,actorId:graphStages[0].actorId})
    if (kind === 'graphSpeed') {
      const chosen = graphStages.find(s => s.actorId === first) ?? graphStages[0]
      if (chosen) set({kind,actorId:chosen.actorId,stageId:chosen.stageId})
    }
    if (kind === 'parameter') set({kind, paramId: (draft.parameters.find(p => !p.given) ?? draft.parameters[0])?.id ?? ''})
    if (kind === 'custom') set({kind, text:''})
    if (kind === 'position') set({kind, actorId:first, minutes:'minutes' in q ? q.minutes : '0'})
    if (kind === 'averageSpeed') {
      const range = velocityRange(kind, first)
      set({kind, actorId:range?.actorId ?? first, fromMinutes:range?.from ?? '0', toMinutes:range?.to ?? draft.scene.duration})
    }
    if (kind === 'distance') {
      const range = velocityRange(kind, first)
      set({kind, actorId:range?.actorId ?? first, minutes:range?.to ?? minutes})
    }
    if (kind === 'separation') set({kind, firstId:pairFirst, secondId:second, minutes})
    if (kind === 'arrival') {
      set({kind, actorId:first, markId:defaultArrivalMark(draft, first), afterMinutes, ordinal})
    }
    if (kind === 'trainPassage') {
      const entry = marks.find(mark => mark.role === 'bridgeStart') ?? marks[0]
      const exit = marks.find(mark => mark.role === 'bridgeEnd' && mark.id !== entry?.id)
        ?? marks.find(mark => mark.id !== entry?.id) ?? entry
      set({kind, actorId:trainChoices[0]?.[0] ?? '', entryMarkId:entry?.id ?? '', exitMarkId:exit?.id ?? ''})
    }
    if (kind === 'catch') set({kind, firstId:pairFirst, secondId:second, afterStageId:draft.scene.actors.find(a => a.id === second)?.stages[0]?.id ?? ''})
    if (kind === 'stockTarget') set({kind, target:draft.scene.extent})
    if (kind === 'firstCoincidence') set({kind, firstId:pairFirst, secondId:second, afterMinutes, ordinal})
  }
  const stock = isAccumulation(draft.scene.environment)
  const targetLabel = draft.scene.environment === 'tank' ? tr('Какой объём воды нужен', 'Target water volume') : tr('Сколько работы выполнить', 'Target amount of work')
  function available(kind: string) {
    if (kind === q.kind || kind === 'custom' || kind === 'parameter') return true
    if (separateTrials && !pairedActors.length && ['catch','separation','firstCoincidence'].includes(kind)) return false
    if (kind === 'stockTarget') return stock && !draft.scene.independentStocks
    if (kind === 'position' && draft.scene.independentStocks) return true
    if (stock) return false
    if (kind === 'speedProfile') return velocity && graphStages.length > 0
    if (velocity) return kind === 'distance' && distanceRanges.length > 0 || kind === 'averageSpeed' && velocityRanges.length > 0
    if (kind === 'graphSpeed') return graphStages.length > 0
    if (kind === 'trainPassage') return rail
    if (['arrival','distance','separation','averageSpeed'].includes(kind)) return linear
    return true
  }
  const routePair = linear && (q.kind === 'firstCoincidence' || q.kind === 'separation')
  const names = questionNames(draft.scene.environment, velocity)
  const prerequisites = questionPrerequisites(draft)
  const ready = (path: string) => !prerequisites.some(need => need.fields.includes(path))
  const canChoosePair = ready('question.firstId')
  const canChooseActor = ready('question.actorId')
  const separationHint = clock
    ? tr('Ноль означает совпадение стрелок. Максимум — половина оборота.', 'Zero means the hands overlap. The maximum is half a turn.')
    : cyclic ? tr('Для встречи укажите 0. Максимум — половина полного круга.', 'Use 0 for a meeting. The maximum is half a circle.')
      : tr('0 означает встречу.', 'Use 0 for a meeting.')
  return <div className="wb-fields aw-question-fields">
    <Choice path="question.kind" label={tr('Что найти', 'What to find')} value={q.kind} set={defaultQuestion}
      options={Object.entries(names).filter(([kind]) => available(kind))}/>
    {prerequisites.map(need => <div className="aw-question-prerequisite" key={need.focusPath}>
      <p className="wb-hint">{need.message}</p>
      <button className="wb-secondary" type="button" data-field={need.focusPath} onClick={() => navigate(need.destination)}>{need.action}</button>
    </div>)}
    {separateTrials && 'firstId' in q && canChoosePair && <p className="wb-hint">{tr('Выберите участников одного заезда или опыта.', 'Choose participants from the same run or trial.')}</p>}
    {q.kind === 'graphSpeed' && canChooseActor && <Choice path="question.stageId" label={tr('Участок ломаной', 'Graph segment')} value={q.stageId}
      options={graphStages.map(s => [s.stageId,s.label])} set={stageId => {
        const chosen = graphStages.find(s => s.stageId === stageId)
        if (chosen) set({...q,actorId:chosen.actorId,stageId})
      }}/>}
    {q.kind === 'parameter' && ready('question.paramId') && <ParameterTargetField lesson={draft} value={q.paramId} set={paramId => set({...q, paramId})}/>}
    {q.kind === 'custom' && <Field path="question.text" label={tr('Текст вопроса', 'Question text')}>
      <textarea rows={3} aria-label={tr('Текст вопроса', 'Question text')} value={q.text} onChange={e => set({...q,text:e.target.value})}/>
      <small>{tr('Ответ на свой вопрос можно записать в решении. Для автоматического разбора выберите готовый тип вопроса.',
        'Write an answer to a custom question in the notebook. Choose a built-in question type for a worked solution.')}</small>
    </Field>}
    {canChooseActor && (q.kind === 'speedProfile' || q.kind === 'position' || q.kind === 'distance' || q.kind === 'arrival') && <Choice path="question.actorId" label={tr('Участник', 'Participant')} value={q.actorId} options={actorChoices}
      set={actorId => set(q.kind === 'distance' && velocity ? {...q, actorId, minutes:velocityRange(q.kind,actorId)?.to ?? q.minutes} : {...q,actorId})}/>}
    {q.kind === 'averageSpeed' && <>
      {canChooseActor && <Choice path="question.actorId" label={tr('Участник', 'Participant')} value={q.actorId} options={actorChoices}
        set={actorId => {
          const range = velocityRange(q.kind,actorId)
          set({kind:q.kind, actorId, fromMinutes:range?.from ?? q.fromMinutes,
            toMinutes:range?.to ?? ('toMinutes' in q ? q.toMinutes : draft.scene.duration)})
        }}/>}
      <ScalarField path="question.fromMinutes" label={tr('Начало промежутка, мин', 'Start of interval, min')} unit="мин" value={q.fromMinutes} parameters={draft.parameters}
        set={fromMinutes => set({...q, fromMinutes})}/>
      <Choice path="question.toStageId" label={tr('До какого момента считать', 'End of the interval')} value={'toStageId' in q ? q.toStageId : ''}
        options={[['', tr('Заданное время', 'A set time')], ...(draft.scene.actors.find(a => a.id === q.actorId)?.stages ?? [])
          .map((stage, i): [string, string] => {
            const {start} = stage
            const mark = start.kind === 'reaches' ? marks.find(m => m.id === start.markId) : undefined
            return [stage.id, tr('Начало этапа {{0}}', 'Start of stage {{0}}', i + 1) + (mark ? ' · ' + mark.label : '')]
          })]}
        set={stageId => set({kind:q.kind, actorId:q.actorId, fromMinutes:q.fromMinutes,
          ...(stageId ? {toStageId:stageId} : {toMinutes:velocityRange(q.kind,q.actorId)?.to ?? draft.scene.duration})})}/>
      {'toMinutes' in q && <ScalarField path="question.toMinutes" label={tr('Конец промежутка, мин', 'End of interval, min')} unit="мин" value={q.toMinutes}
        parameters={draft.parameters} set={toMinutes => set({...q, toMinutes})}/>}
    </>}
    {q.kind === 'arrival' && <>
      {draft.scene.repeatRoute && <Choice label={tr('Что найти при прибытии', 'What to find at arrival')} value={q.answerQuantity ?? 'time'}
        options={[['time',tr('Время от старта', 'Time since start')],['cycle',tr('Номер цикла', 'Cycle number')]]} set={v => set(v === 'cycle' ? {...q, answerQuantity:'cycle',
          ordinal:undefined, afterMinutes:'0', markId:draft.scene.repeatRoute!.stopMarkId} : {...q,answerQuantity:undefined})}/>}
      {ready('question.markId') && <div>
        <Choice path="question.markId" label={tr('Отметка прибытия', 'Arrival landmark')} value={q.markId} options={q.answerQuantity ? markChoices.filter(([id]) => id === draft.scene.repeatRoute?.stopMarkId) : markChoices} set={markId => set({...q, markId})}/>
        <small>{tr('Если участник стартует с этой отметки, учитываются только возвращения.', 'If the participant starts at this landmark, count each return.')}</small>
      </div>}
    </>}
    {(q.kind === 'position' || q.kind === 'distance' || q.kind === 'separation') &&
      <SceneTimeField path="question.minutes" period={draft.scene.period} label={tr('Момент', 'Time')} value={q.minutes} parameters={draft.parameters} set={minutes => set({...q,minutes})}/>}
    {q.kind === 'trainPassage' && <>
      {canChooseActor && <Choice path="question.actorId" label={tr('Поезд', 'Train')} value={q.actorId} options={trainChoices} set={actorId => set({...q, actorId})}/>}
      {ready('question.entryMarkId') && <>
        <Choice path="question.entryMarkId" label={tr('Отметка въезда', 'Entry landmark')} value={q.entryMarkId} options={markChoices} set={entryMarkId => set({...q, entryMarkId})}/>
        <Choice path="question.exitMarkId" label={tr('Отметка выезда', 'Exit landmark')} value={q.exitMarkId} options={markChoices} set={exitMarkId => set({...q, exitMarkId})}/>
        <p className="wb-hint">{tr('Для прохода мимо одной отметки выберите её в обоих полях.', 'To time passage past one landmark, select it for both entry and exit.')}</p>
      </>}
    </>}
    {q.kind === 'stockTarget' && <>
      {targetFollowsExtent && <p className="wb-hint aw-target-hint">{draft.scene.environment === 'tank'
        ? tr('По умолчанию цель равна вместимости бассейна. Укажите другой объём, если нужно заполнить его частично.',
          'The default target is the pool capacity. Enter another volume for a partial fill.')
        : tr('По умолчанию вопрос относится ко всему заказу. Укажите другой объём, чтобы спросить о части заказа.',
          'The default question is for the whole job. Enter another amount to ask about part of the job.')}</p>}
      <ScalarField path="question.target" unit={draft.scene.unit} label={targetLabel + ', ' + quantityUnit} value={q.target} parameters={draft.parameters} set={v => set({...q,target:v})}/>
      {abovePoolCapacity && <p className="wb-hint aw-capacity-note" role="status">{tr(
        'Целевой объём превышает вместимость бассейна.',
        'The target volume exceeds the capacity of the pool.')}</p>}
      <WorkTimeUnitField label={tr('Единица ответа', 'Answer unit')} value={stockAnswerUnit(draft)}
        set={answerUnit => set({...q,answerUnit})}/>
    </>}
    {canChoosePair && (q.kind === 'catch' || q.kind === 'firstCoincidence' || q.kind === 'separation') && <>
      <Choice path="question.firstId" label={clock ? tr('Первая стрелка', 'First hand') : tr('Первый участник', 'First participant')} value={q.firstId} options={pairChoices}
        set={firstId => {
          if (separateTrials && (firstId === q.secondId || !sharedWith(firstId, q.secondId))) {
            const other = pairedActors.find(actor => actor.id !== firstId && sharedWith(firstId, actor.id))!
            const afterStageId = q.kind === 'catch' && (other.stages[0] ?? pairedActors.find(a => a.id === firstId)?.stages[0])?.id
            set({...q, firstId, secondId:other.id, ...(afterStageId && {afterStageId})})
          } else set({...q, firstId, secondId:routePair && firstId === q.secondId ? q.firstId : q.secondId})
        }}/>
      <Choice path="question.secondId" label={clock ? tr('Вторая стрелка', 'Second hand') : tr('Второй участник', 'Second participant')} value={q.secondId} options={separateTrials ? partners : actors}
        set={secondId => set({...q, secondId, firstId: routePair && secondId === q.firstId ? q.secondId : q.firstId})}/>
    </>}
    {q.kind === 'catch' && linear && <Choice path="question.answerQuantity" label={tr('Что найти при встрече', 'What to find at the meeting')}
      value={q.answerQuantity ?? 'timeAndPosition'} options={[['timeAndPosition',tr('Время и координату', 'Meeting time and position')],['position',tr('Координату встречи', 'Meeting position')]]}
      set={v => set(v === 'position' ? {...q,answerQuantity:'position'} :
        {kind:q.kind,firstId:q.firstId,secondId:q.secondId,afterStageId:q.afterStageId})}/>}
    {q.kind === 'catch' && canChoosePair && <Choice path="question.afterStageId" label={tr('После начала этапа', 'After stage starts')} value={q.afterStageId} options={draft.scene.actors.filter(actor => sharedWith(q.firstId, actor.id)).flatMap(a => a.stages.map((s,i): [string,string] => [s.id,tr('{{0}} · этап {{1}}', '{{0}} · stage {{1}}', a.name, i + 1)]))} set={v => set({...q,afterStageId:v})}/>}
    {(q.kind === 'firstCoincidence' || (q.kind === 'arrival' && !q.answerQuantity)) && <>
      {q.kind === 'firstCoincidence' && (linear || cyclic) && <div>
        <ScalarField path="question.separation" unit={draft.scene.unit} label={separationLabel + ', ' + quantityUnit}
          value={q.separation ?? '0'} parameters={draft.parameters} set={separation => set({...q, separation})}/>
        <small>{separationHint}</small>
      </div>}
      <Field path="question.ordinal" label={tr('Номер события', 'Event number')}><TransientInput key={q.kind}
        path="question.ordinal" aria-label={tr('Номер события', 'Event number')}
        errorMessage={tr('Укажите целый номер события от 1.', 'Enter a whole event number of at least 1.')}
        type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required
        defaultValue={q.ordinal ?? 1} onChange={e => {
          const ordinal = e.currentTarget.valueAsNumber
          if (Number.isSafeInteger(ordinal) && ordinal > 0) set({...q, ordinal})
        }}/><small>{tr('1 — первое событие после указанного момента.', '1 means the first event after the given time.')}</small></Field>
      <ScalarField path="question.afterMinutes" unit={'мин'} label={tr('Искать после, мин', 'Search after, min')} value={q.afterMinutes} parameters={draft.parameters} set={v => set({...q,afterMinutes:v})}/>
    </>}
  </div>
}
