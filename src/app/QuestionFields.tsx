import { tr } from '../i18n/messages'
import { graphRunEnd } from '../content/statementNodes'
import { differentRouteTrials, routeTrialGroups } from '../domain/routeTrials'
import { isAccumulation, isCyclic, isLinearRoute, parameterIds, type Lesson, type Question, type Scalar } from '../domain/model'
import { q as rational } from '../domain/rational'
import { displayUnit, resolveQuantity } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { Choice, Field, ScalarField, SceneTimeField, WorkTimeUnitField } from './Fields'
import { stockAnswerUnit } from '../domain/workRate'
import { ParameterTargetField } from './RelationFields'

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
    firstCoincidence: tr('Время встречи или достижения заданного расстояния', 'Time of meeting or reaching a given separation'),
    custom: tr('Свой вопрос', 'Custom question'),
  }
}

function defaultArrivalMark(lesson: Lesson, actorId: string): string {
  const { actors, landmarks, unit } = lesson.scene
  const destination = actors.flatMap(actor => actor.stages).map(stage => stage.start)
    .find(start => start.kind === 'reaches' && start.actorId === actorId && landmarks.some(mark => mark.id === start.markId))
  if (destination?.kind === 'reaches') return destination.markId

  function coordinate(value?: Scalar) {
    if (value === undefined || parameterIds(value).some(id => !lesson.parameters.find(p => p.id === id)?.given)) return
    try { return resolveQuantity(value, lesson.parameters, unit) } catch { /* A draft may contain an unfinished coordinate. */ }
  }
  const origin = coordinate(actors.find(actor => actor.id === actorId)?.initial)
  const nearby = landmarks.flatMap(mark => {
    const distance = origin && coordinate(mark.at)?.sub(origin).abs()
    return distance && distance.cmp(0) > 0 ? [{mark, distance}] : []
  }).sort((a, b) => a.distance.cmp(b.distance))
  return (nearby[0]?.mark ?? landmarks[0])?.id ?? ''
}

export function QuestionFields({ draft, selectedActorId, set }: { draft: Lesson; selectedActorId?: string; set: (q: Question) => void }) {
  const actors = draft.scene.actors.map((actor): [string, string] => [actor.id, actor.name])
  const q = draft.question
  const rail = draft.scene.environment === 'rail'
  const trainChoices = draft.scene.actors
    .filter(actor => actor.glyph === 'train' && actor.length !== undefined)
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
  const angle = draft.scene.environment === 'clock' && ['°', 'turn'].includes(displayUnit(draft.scene.unit, 'en'))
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
  return <div className="wb-fields aw-question-fields">
    <Choice path="question.kind" label={tr('Что найти', 'What to find')} value={q.kind} set={defaultQuestion}
      options={Object.entries(names).filter(([kind]) => available(kind))}/>
    {separateTrials && <p className="wb-hint">{tr('Для вопроса о встрече или расстоянии выберите участников одного заезда или опыта.', 'For a meeting or separation question, choose participants in the same run or trial.')}</p>}
    {q.kind === 'graphSpeed' && <Choice path="question.stageId" label={tr('Участок ломаной', 'Graph segment')} value={q.stageId}
      options={graphStages.map(s => [s.stageId,s.label])} set={stageId => {
        const chosen = graphStages.find(s => s.stageId === stageId)
        if (chosen) set({...q,actorId:chosen.actorId,stageId})
      }}/>}
    {q.kind === 'parameter' && <ParameterTargetField lesson={draft} value={q.paramId} set={paramId => set({...q, paramId})}/>}
    {q.kind === 'custom' && <Field label={tr('Текст вопроса', 'Question text')}><textarea rows={3} value={q.text} onChange={e => set({...q,text:e.target.value})}/></Field>}
    {(q.kind === 'speedProfile' || q.kind === 'position' || q.kind === 'distance' || q.kind === 'arrival') && <Choice path="question.actorId" label={tr('Участник', 'Participant')} value={q.actorId} options={actorChoices}
      set={actorId => set(q.kind === 'distance' && velocity ? {...q, actorId, minutes:velocityRange(q.kind,actorId)?.to ?? q.minutes} : {...q,actorId})}/>}
    {q.kind === 'averageSpeed' && <>
      <Choice path="question.actorId" label={tr('Участник', 'Participant')} value={q.actorId} options={actorChoices}
        set={actorId => {
          const range = velocityRange(q.kind,actorId)
          set({kind:q.kind, actorId, fromMinutes:range?.from ?? q.fromMinutes,
            toMinutes:range?.to ?? ('toMinutes' in q ? q.toMinutes : draft.scene.duration)})
        }}/>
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
      <div>
        <Choice path="question.markId" label={tr('Отметка прибытия', 'Arrival landmark')} value={q.markId} options={q.answerQuantity ? markChoices.filter(([id]) => id === draft.scene.repeatRoute?.stopMarkId) : markChoices} set={markId => set({...q, markId})}/>
        <small>{marks.length ? tr('Если участник стартует с этой отметки, учитываются только возвращения.', 'If the participant starts at this landmark, count each return.') : tr('Добавьте отметку в разделе «Отметки».', 'Add a landmark in Landmarks.')}</small>
      </div>
    </>}
    {(q.kind === 'position' || q.kind === 'distance' || q.kind === 'separation') &&
      <SceneTimeField path="question.minutes" period={draft.scene.period} label={tr('Момент', 'Time')} value={q.minutes} parameters={draft.parameters} set={minutes => set({...q,minutes})}/>}
    {q.kind === 'trainPassage' && <>
      <Choice path="question.actorId" label={tr('Поезд', 'Train')} value={q.actorId} options={trainChoices} set={actorId => set({...q, actorId})}/>
      <Choice path="question.entryMarkId" label={tr('Отметка въезда', 'Entry landmark')} value={q.entryMarkId} options={markChoices} set={entryMarkId => set({...q, entryMarkId})}/>
      <Choice path="question.exitMarkId" label={tr('Отметка выезда', 'Exit landmark')} value={q.exitMarkId} options={markChoices} set={exitMarkId => set({...q, exitMarkId})}/>
      {!rail && <p className="wb-hint">{tr('Для этой задачи выберите окружение «Железная дорога».', 'Choose Railway for this problem.')}</p>}
      {rail && trainChoices.length === 0 && <p className="wb-hint">{tr('Задайте длину поезда в разделе «Участники».', 'Set the train length in Participants.')}</p>}
      {rail && markChoices.length === 0 && <p className="wb-hint">{tr('Добавьте хотя бы одну отметку в разделе «Отметки».', 'Add at least one landmark in Landmarks.')}</p>}
      {rail && markChoices.length > 0 && <p className="wb-hint">{tr('Для прохода мимо одной отметки выберите её в обоих полях.', 'To time passage past one landmark, select it for both entry and exit.')}</p>}
    </>}
    {q.kind === 'stockTarget' && <>
      <ScalarField path="question.target" unit={draft.scene.unit} label={targetLabel + ', ' + quantityUnit} value={q.target} parameters={draft.parameters} set={v => set({...q,target:v})}/>
      <WorkTimeUnitField label={tr('Единица ответа', 'Answer unit')} value={stockAnswerUnit(draft)}
        set={answerUnit => set({...q,answerUnit})}/>
    </>}
    {(q.kind === 'catch' || q.kind === 'firstCoincidence' || q.kind === 'separation') && <>
      <Choice path="question.firstId" label={tr('Первый участник', 'First participant')} value={q.firstId} options={pairChoices}
        set={firstId => {
          if (separateTrials && (firstId === q.secondId || !sharedWith(firstId, q.secondId))) {
            const other = pairedActors.find(actor => actor.id !== firstId && sharedWith(firstId, actor.id))!
            const afterStageId = q.kind === 'catch' && (other.stages[0] ?? pairedActors.find(a => a.id === firstId)?.stages[0])?.id
            set({...q, firstId, secondId:other.id, ...(afterStageId && {afterStageId})})
          } else set({...q, firstId, secondId:routePair && firstId === q.secondId ? q.firstId : q.secondId})
        }}/>
      <Choice path="question.secondId" label={tr('Второй участник', 'Second participant')} value={q.secondId} options={separateTrials ? partners : actors}
        set={secondId => set({...q, secondId, firstId: routePair && secondId === q.firstId ? q.secondId : q.firstId})}/>
      {routePair && actors.length < 2 && <p className="wb-hint">{actors.length === 1 ? tr('Добавьте ещё одного участника.', 'Add one more participant.') : tr('Добавьте двух участников.', 'Add two participants.')}</p>}
    </>}
    {q.kind === 'catch' && linear && <Choice path="question.answerQuantity" label={tr('Что найти при встрече', 'What to find at the meeting')}
      value={q.answerQuantity ?? 'timeAndPosition'} options={[['timeAndPosition',tr('Время и координату', 'Meeting time and position')],['position',tr('Координату встречи', 'Meeting position')]]}
      set={v => set(v === 'position' ? {...q,answerQuantity:'position'} :
        {kind:q.kind,firstId:q.firstId,secondId:q.secondId,afterStageId:q.afterStageId})}/>}
    {q.kind === 'catch' && <Choice path="question.afterStageId" label={tr('После начала этапа', 'After stage starts')} value={q.afterStageId} options={draft.scene.actors.filter(actor => sharedWith(q.firstId, actor.id)).flatMap(a => a.stages.map((s,i): [string,string] => [s.id,tr('{{0}} · этап {{1}}', '{{0}} · stage {{1}}', a.name, i + 1)]))} set={v => set({...q,afterStageId:v})}/>}
    {(q.kind === 'firstCoincidence' || (q.kind === 'arrival' && !q.answerQuantity)) && <>
      {q.kind === 'firstCoincidence' && (linear || cyclic) && <div>
        <ScalarField path="question.separation" unit={draft.scene.unit} label={separationLabel + ', ' + quantityUnit}
          value={q.separation ?? '0'} parameters={draft.parameters} set={separation => set({...q, separation})}/>
        <small>{cyclic ? tr('Для встречи укажите 0. Максимум — половина полного круга.', 'Use 0 for a meeting. The maximum is half a circle.') : tr('0 означает встречу.', 'Use 0 for a meeting.')}</small>
      </div>}
      <Field path="question.ordinal" label={tr('Номер события', 'Event number')}><input key={q.kind} data-transient type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required
        defaultValue={q.ordinal ?? 1} onChange={e => {
          const ordinal = e.currentTarget.valueAsNumber
          if (Number.isSafeInteger(ordinal) && ordinal > 0) set({...q, ordinal})
        }}/></Field>
      <ScalarField path="question.afterMinutes" unit={'мин'} label={tr('Искать события после этого момента, мин', 'Look for events strictly after this time, min')} value={q.afterMinutes} parameters={draft.parameters} set={v => set({...q,afterMinutes:v})}/>
    </>}
  </div>
}
