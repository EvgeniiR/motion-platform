import { tr } from '../i18n/messages'
import { displayTrialName } from '../content/builtinLocale'
import { resolveStatementAtom, resolveStatementQuantity } from '../content/statementNodes'
import { differentRouteTrials, routeTrialGroups } from '../domain/routeTrials'
import type { GraphChoice } from '../graphAuthoring/GraphStageEditor'
import { useId, useState, type ReactNode } from 'react'
import type { Actor, Environment, Glyph, Lesson, Scalar, Stage, Trigger } from '../domain/model'
import { isAccumulation, isLinearRoute, vesselStyle } from '../domain/model'
import { velocitySceneUnits } from '../domain/velocityScene'
import { displayUnit, sceneUnits } from '../domain/units'
import { Choice, Field, ScalarField, SceneTimeField, TextField } from './Fields'
import { defaultGlyph, glyphLabels, vesselLabels, newId } from './labels'
import { elapsedLabel, timedStopStages } from './timedStop'
import { Icon } from './ui'
import './actorPlan.css'

function triggerNames(): Record<Trigger['kind'], string> {
  return {
    afterPrevious: tr('Через указанное время после начала предыдущего этапа', 'A set time after the previous stage starts'),
    time: tr('В заданный момент', 'At a set time'),
    reaches: tr('При достижении отметки', 'When a participant reaches a landmark'),
    distance: tr('Когда участник пройдёт заданный путь', 'When a participant has traveled a set distance'),
  }
}
export function createActor(env: Environment, index: number): Actor {
  const name = env === 'clock' ? tr('Стрелка', 'Hand') : env === 'tank' ? tr('Труба', 'Pipe') : glyphLabels[defaultGlyph[env]]
  return { id: newId('actor'), name: name + ' ' + (index + 1), glyph: defaultGlyph[env],
    color: ['#18786e', '#ba593f', '#625695', '#b07923'][index % 4], initial: '0',
    stages: [{id: newId('stage'), start: {kind:'time', minutes:'0'}, rate:'1'}] }
}

export function participantHeading(env: Environment) {
  if (env === 'tank') return tr('Трубы и расход', 'Pipes and flow')
  if (env === 'work') return tr('Участники и производительность', 'Workers and work rates')
  if (env === 'clock') return tr('Движение стрелок', 'Clock hand motion')
  return tr('Участники и движение', 'Participants and motion')
}

interface ActorPlanProps {
  draft: Lesson
  actor?: Actor
  select: (id: string) => void
  add: () => void
  remove: () => void
  edit: (change: (actor: Actor) => void) => void
  focusField: (path: string) => void
  openGraphQuestion: () => void
  editGraph:(choice:GraphChoice) => void
}

export function ActorPlan({draft, actor, select, add, remove, edit, focusField, openGraphQuestion, editGraph}: ActorPlanProps) {
  const scene = draft.scene
  const env = scene.environment
  const stock = isAccumulation(env)
  const water = env === 'river' || env === 'lake'
  const units = sceneUnits(scene)
  const velocity = !!velocitySceneUnits(scene)
  const rateName = env === 'tank' ? tr('Расход: + приток, − слив', 'Flow rate (+ inflow, − outflow)')
    : stock ? tr('Производительность', 'Work rate')
    : water ? tr('Скорость относительно воды', 'Velocity relative to the water')
    : velocity ? tr('Ускорение', 'Acceleration') : tr('Скорость со знаком', 'Signed velocity')
  const pauseAction = env === 'tank' ? tr('Закрыть трубу', 'Close pipe')
    : env === 'work' ? tr('Прервать работу', 'Pause work')
    : water ? tr('Причалить к берегу', 'Moor at the bank')
    : tr('Остановка до следующего этапа', 'Stop until the next stage')
  const changeAction = env === 'tank' ? tr('Изменить расход', 'Change flow rate')
    : env === 'work' ? tr('Изменить производительность', 'Change work rate') : velocity ? tr('Изменить ускорение', 'Change acceleration') : tr('Изменить скорость', 'Change speed')
  const addAction = env === 'tank' ? tr('Добавить трубу', 'Add pipe')
    : env === 'work' ? tr('Добавить исполнителя', 'Add worker') : tr('Добавить участника', 'Add participant')
  const removeAction = env === 'tank' ? tr('Удалить трубу', 'Remove pipe')
    : env === 'work' ? tr('Удалить исполнителя', 'Remove worker') : tr('Удалить участника', 'Remove participant')
  const choices = scene.actors.map(a => [a.id, a.name] as const)
  function scalar(path: string, label: string, value: Scalar, unit: string, set: (v: Scalar) => void) {
    return <ScalarField {...{path, label, value, unit, set}} parameters={draft.parameters}/>
  }
  function addStage(stopped: boolean) {
    const id = newId('stage')
    edit(a => a.stages.push({id, start:{kind:'time', minutes:''}, rate:stopped ? '0' : '', ...(stopped && water ? {docked:true} : {})}))
    focusField(id + '.minutes')
  }
  function addTimedStop(index: number) {
    const previous = actor?.stages[index]
    if (!previous) return
    const [stop, resume] = timedStopStages(previous, env)
    edit(a => a.stages.splice(index + 1, 0, stop, resume))
    focusField(stop.id + '.start')
  }
  const firstStage = actor?.stages[0]
  const initialGraph = firstStage?.graph?.quantity === 'position' && typeof actor?.initial === 'string'
  const quantityUnit = displayUnit(units.quantity)
  const initialLabel = env === 'work' && scene.independentStocks
    ? tr('Выполнено в начале, {{0}}', 'Work completed at the start, {{0}}', quantityUnit)
    : velocity ? tr('Начальная скорость, {{0}}', 'Initial velocity, {{0}}', quantityUnit) : tr('Начальное положение, {{0}}', 'Initial position, {{0}}', quantityUnit)
  const position = actor && initialGraph && firstStage ? <div className="wb-field" data-field={actor.id+'.initial'}>
    <span>{initialLabel}</span>
    <button type="button" className="wb-secondary" onClick={() => editGraph({actorId:actor.id,stageId:firstStage.id,quantity:'position'})}>
      {tr('{{0}} · Первая вершина графика', '{{0}} · First graph vertex', firstStage.graph!.from)}</button>
    </div> : actor && scalar(actor.id + '.initial', initialLabel, actor.initial, units.quantity, v => edit(a => { a.initial = v }))
  const addButton = <button type="button" className="wb-secondary ap-add-actor" data-field="actor.add" onClick={add}><Icon name="plus"/>{addAction}</button>
  return <div className="aw-actor-plan">
    {choices.length !== 1 && <div className="aw-participants">
      {choices.length > 1 && <Choice label={env === 'tank' ? tr('Труба', 'Pipe') : env === 'work' ? tr('Исполнитель', 'Worker') : tr('Участник', 'Participant')}
        value={actor?.id ?? ''} options={choices} set={select}/>}
      {addButton}
    </div>}
    {actor && <div key={actor.id}>
      <div className={'wb-fields' + (choices.length === 1 ? ' ap-one-actor' : '')}>
        <TextField path={actor.id + '.name'} label={env === 'tank' ? tr('Название трубы', 'Pipe name') : env === 'work' ? tr('Имя исполнителя', 'Worker name') : tr('Имя участника', 'Participant name')} value={actor.name} set={v => edit(a => { a.name = v })}/>
        {!stock && position}
        {(actor.glyph === 'train' || actor.length !== undefined) && scalar(actor.id + '.length', actor.glyph === 'train' ? tr('Длина поезда, {{0}}', 'Train length, {{0}}', quantityUnit)
          : tr('Длина участника, {{0}}', 'Participant length, {{0}}', quantityUnit), actor.length ?? '0', units.quantity, v => edit(a => { a.length = v }))}
        {choices.length === 1 && addButton}
      </div>
      <ActorStages {...{actor, draft, edit, rateName, addTimedStop, editGraph, focusField, openGraphQuestion}}/>
      <div className="ap-add-stage">
        <h5>{tr('Добавить этап', 'Add a stage')}</h5>
        <div className="wb-actions">
          <button type="button" className="wb-secondary" onClick={() => addStage(false)}>{changeAction}</button>
          {!velocity && <button type="button" className="wb-secondary" onClick={() => addStage(true)}>{pauseAction}</button>}
          {!velocity && actor.stages.length > 0 && <button type="button" className="wb-secondary" onClick={() => addTimedStop(actor.stages.length - 1)}>{stock ? tr('Перерыв на время', 'Timed break') : tr('Остановка на время', 'Timed stop')}</button>}
        </div>
      </div>
      <details className="aw-details"><summary>{tr('Оформление и другие настройки', 'Appearance and other settings')}</summary>
        <div className="wb-fields">
          <Choice label={tr('Значок', 'Icon')} value={actor.artwork || actor.stages.some(stage => stage.artwork) ? 'artwork' : vesselStyle(actor) ?? actor.glyph}
            options={[...(actor.artwork || actor.stages.some(stage => stage.artwork) ? [['artwork', tr('Рисунок задачи', 'Lesson artwork')] as const] : []),
              ...Object.entries(water || actor.vessel ? {...glyphLabels, ...vesselLabels} : glyphLabels)]}
            set={v => edit(a => {
              if (v === 'artwork') return
              delete a.artwork
              for (const stage of a.stages) delete stage.artwork
              if (v === 'barge' || v === 'ship') { a.glyph = 'boat'; a.vessel = v }
              else { a.glyph = v as Glyph; delete a.vessel }
            })}/>
          <Field label={tr('Цвет участника', 'Participant color')}><input type="color" value={actor.color} onChange={e => edit(a => { a.color = e.target.value })}/></Field>
          {stock && position}
        </div>
        {env === 'river' && <label className="wb-check"><input type="checkbox" checked={actor.current !== undefined}
          onChange={event => edit(a => { if (event.target.checked) { a.current = scene.current ?? '0'; delete a.trialId } else delete a.current })}/>{tr('Задать течение для отдельного опыта', 'Set the current for a separate trial')}</label>}
        {env === 'river' && actor.current !== undefined && scalar(actor.id + '.current', tr('Скорость течения в этом опыте, {{0}}', 'Current speed in this trial, {{0}}', displayUnit(units.rate)),
          actor.current, units.rate, v => edit(a => { a.current = v }))}
        {isLinearRoute(env) && actor.current === undefined && <ParticipantTrialField {...{draft, actor, edit}}/>}
        <button type="button" className="wb-text ap-remove" onClick={remove}><Icon name="trash"/>{removeAction}</button>
      </details>
    </div>}
  </div>
}


function ParticipantTrialField({draft, actor, edit}: {
  draft: Lesson; actor: Actor; edit: ActorPlanProps['edit']
}) {
  const [typedName, setTypedName] = useState<string>()
  // A visible caption can equal a teacher's new name. Select existing groups by their stored IDs.
  const trials = routeTrialGroups(draft.scene).flatMap(([member]) => member.trialId === undefined ? []
    : [[member.trialId, displayTrialName(draft, member) ?? member.trialId] as const])
  const hasNamedPeers = draft.scene.actors.some(peer => peer.id !== actor.id && peer.trialId !== undefined)
  const caption = trials.find(([id]) => id === actor.trialId)?.[1]
  const label = tr('Название заезда или опыта', 'Run or trial name')

  function assignTrial(name: string) {
    edit(a => {
      if (name.trim()) a.trialId = name
      else delete a.trialId
    })
  }

  return <div>
    <Field path={actor.id + '.trialId'} label={label}>
      <input aria-label={label} value={typedName ?? caption ?? ''} placeholder={tr('Общий заезд', 'Shared trial')}
        onChange={event => {
          const name = event.target.value
          setTypedName(name)
          assignTrial(name)
        }}
        onBlur={() => setTypedName(undefined)}/>
      <small>{tr('Дайте участникам одинаковое название заезда или опыта, чтобы они могли встретиться. Пустое поле оставляет участника в общем заезде.',
        'Use the same run or trial name for participants who can meet. Leave the field blank to use the shared run.')}</small>
    </Field>
    {hasNamedPeers && <Choice label={tr('Существующий заезд', 'Existing trial')}
      value={actor.trialId ?? ''} options={trials} set={assignTrial}/>}
  </div>
}

type StageProps = Pick<ActorPlanProps, 'draft' | 'edit' | 'editGraph' | 'focusField' | 'openGraphQuestion'> & {
  actor: Actor; rateName: string; addTimedStop: (index: number) => void
}

function ActorStages({actor, ...props}: StageProps) {
  const [initiallyCollapsed] = useState(() => new Set(actor.stages.length > 2 ? actor.stages.slice(1).map(s => s.id) : []))
  return <>
    <h4 className="ap-stage-heading">{tr('Этапы', 'Stages')}</h4>
    {actor.stages.map((stage, index) => <StageFields key={stage.id} {...props} actor={actor} s={stage} i={index}
      foldable={initiallyCollapsed.size > 0} initiallyCollapsed={initiallyCollapsed.has(stage.id)}/>)}
  </>
}

function stageTitle(stage: Stage, index: number, environment: Environment, velocity: boolean) {
  if (stage.graph) return tr('Участок ломаной', 'Graph segment')
  if (velocity) return stage.rate === '0' ? tr('Ускорение равно нулю', 'Zero acceleration') : tr('Постоянное ускорение', 'Constant acceleration')
  if (stage.rate === '0') {
    if (environment === 'tank') return tr('Труба закрыта', 'Pipe closed')
    if (environment === 'work') return tr('Перерыв', 'Break')
    if (environment === 'river' || environment === 'lake') return stage.docked ? tr('Стоянка у берега', 'Moored at the bank') : tr('Дрейф', 'Drift')
    return tr('Остановка', 'Stop')
  }
  if (environment === 'tank') return tr('Подача или слив воды', 'Inflow or outflow')
  if (environment === 'work') return index === 0 ? tr('Начало работы', 'Start of work') : tr('Новая производительность', 'New work rate')
  return index === 0 ? tr('Начало движения', 'Start of motion') : tr('Новая скорость', 'New speed')
}

function stageOverview(lesson: Lesson, actor: Actor, stage: Stage) {
  const units = sceneUnits(lesson.scene)
  if (stage.graph && stage.start.kind === 'time' && typeof stage.start.minutes === 'string') {
    const {graph} = stage
    return tr('{{0}}–{{1}} мин · {{2}} → {{3}} {{4}}', '{{0}}–{{1}} min · {{2}} → {{3}} {{4}}',
      stage.start.minutes, graph.endMinutes, graph.from, graph.to, displayUnit(units.quantity))
  }
  try {
    const start = resolveStatementAtom(lesson, {kind:'stage', actorId:actor.id, stageId:stage.id, field:'start'})
    const rate = stage.rate === '0' ? undefined : resolveStatementQuantity(lesson, stage.rate, units.rate)
    if (start.status !== 'missing' && rate?.status !== 'missing') return [start.text, rate?.text].filter(Boolean).join(' · ')
  } catch { /* The open stage still exposes invalid fields for repair. */ }
  return tr('Проверьте данные этапа', 'Check the stage settings')
}

function StageFields({s, i, actor, draft, edit, rateName, addTimedStop, editGraph, focusField, openGraphQuestion, foldable, initiallyCollapsed}: StageProps & {
  s: Stage; i: number; foldable: boolean; initiallyCollapsed: boolean
}) {
  const scene = draft.scene
  const env = scene.environment
  const water = env === 'river' || env === 'lake'
  const units = sceneUnits(scene)
  const velocity = !!velocitySceneUnits(scene)
  const choices = scene.actors.filter(other => !differentRouteTrials(scene, actor.id, other.id)).map(a => [a.id, a.name] as const)
  function scalar(path: string, label: string, value: Scalar, unit: string, set: (v: Scalar) => void) {
    return <ScalarField {...{path, label, value, unit, set}} parameters={draft.parameters}/>
  }
  const start = s.start
  const fromStart = start.kind === 'time' && start.minutes === '0'
  const [hideTime] = useState(fromStart)
  const [hideRate] = useState(i > 0 && s.rate === '0')
  const [blockedConversion, setBlockedConversion] = useState(false)
  const title = tr('Этап {{0}} · {{1}}', 'Stage {{0}} · {{1}}', i + 1, stageTitle(s, i, env, velocity))
  const stageNameId = useId()
  function stage(fields: ReactNode) {
    if (!foldable) return <fieldset className="aw-stage ap-stage"><legend>{title}</legend>{fields}</fieldset>
    return <details className={'ap-stage-entry' + (s.graph ? ' ap-stage-graph' : '')} open={!initiallyCollapsed}>
      <summary>
        <Icon name="chevron" size={16}/>
        <span id={stageNameId}>{title}</span>
        <small>{stageOverview(draft, actor, s)}</small>
      </summary>
      <fieldset className="aw-stage ap-stage" aria-labelledby={stageNameId}>{fields}</fieldset>
    </details>
  }
  if (s.graph && start.kind === 'time' && typeof start.minutes === 'string') {
    const graph = s.graph
    const {question} = draft
    const questionUsesGraph = question.kind === 'graphSpeed' && question.actorId === actor.id && question.stageId === s.id
    const source = () => editGraph({actorId:actor.id,stageId:s.id,quantity:graph.quantity})
    return stage(<>
      <div className="ap-graph-segment" data-field={s.id+'.start'}><span data-field={s.id+'.minutes'}>{tr('{{0}}–{{1}} мин', '{{0}}–{{1}} min', start.minutes, graph.endMinutes)}</span>
        <span>{graph.quantity === 'position'
          ? velocity ? tr('Скорость', 'Velocity') : tr('Координата', 'Position')
          : velocity ? tr('Суммарное изменение скорости', 'Total variation in velocity') : tr('Путь', 'Distance traveled')}: {graph.from} → {graph.to} {displayUnit(units.quantity)}</span></div>
      <div className="wb-actions" data-field={s.id+'.rate'}><button type="button" className="wb-secondary" onClick={source}>{tr('Изменить вершины', 'Edit vertices')}</button>
        <button type="button" className="wb-text" onClick={() => {
          if (questionUsesGraph) {
            setBlockedConversion(true)
            focusField(s.id + '.questionUse')
          } else edit(a => {delete a.stages[i].graph})
        }}>{velocity ? tr('Задать ускорение', 'Set acceleration directly') : tr('Задать скорость', 'Set velocity directly')}</button></div>
      {blockedConversion && questionUsesGraph && <div className="aw-dependency" data-field={s.id + '.questionUse'}>
        <p role="status">{tr('Вопрос требует прочитать этот участок ломаной. Сначала измените вопрос или выберите в нём другой участок.',
          'The question uses this graph segment. First change the question or select a different segment.')}</p>
        <button type="button" className="aw-link" onClick={openGraphQuestion}>{tr('К вопросу', 'Go to question')}</button>
      </div>}
    </>)
  }
  function changeTrigger(value: Trigger) { edit(a => { a.stages[i].start = value }) }
  const trigger = <Choice path={s.id + '.start'} label={tr('Когда начинается этап', 'When the stage starts')} value={start.kind} options={Object.entries(triggerNames()).filter(([kind]) => i > 0 || kind !== 'afterPrevious')} set={v => {
    if (v === 'time') changeTrigger({kind:'time', minutes:'0'})
    else if (v === 'afterPrevious') changeTrigger({kind:'afterPrevious', minutes:'5'})
    else if (v === 'distance') changeTrigger({kind:'distance', actorId:actor.id, distance:'1'})
    else changeTrigger({kind:'reaches', actorId:actor.id, markId:scene.landmarks[0]?.id ?? ''})
    focusField(s.id + '.start')
  }}/>
  const timeField = 'minutes' in start && <SceneTimeField path={s.id + '.minutes'} period={scene.period}
    label={start.kind === 'time' ? tr('Время начала', 'Start time') : elapsedLabel(actor.stages[i-1], env)}
    value={start.minutes} parameters={draft.parameters} set={minutes => changeTrigger({...start, minutes})}/>
  const rate = scalar(s.id + '.rate', rateName + ', ' + displayUnit(units.rate), s.rate, units.rate, v => edit(a => { a.stages[i].rate = v }))
  return stage(<>
    {start.kind !== 'time' && <div className="aw-trigger">
      {trigger}
      <div className="wb-fields">
        {start.kind === 'afterPrevious' && timeField}
        {start.kind !== 'afterPrevious' && <Choice path={s.id + '.actorId'} label={tr('Чьё движение задаёт начало этапа', 'Whose motion starts the stage')} value={start.actorId} options={choices} set={v => changeTrigger({...start, actorId:v})}/>}
        {start.kind === 'reaches' && <Choice path={s.id + '.markId'} label={tr('Отметка', 'Landmark')} value={start.markId} options={scene.landmarks.map(m => [m.id, m.label])} set={markId => changeTrigger({...start, markId})}/>}
        {start.kind === 'distance' && scalar(s.id + '.distance', tr('Пройденный путь', 'Distance traveled'), start.distance, units.quantity, v => changeTrigger({...start, distance:v}))}
      </div>
    </div>}
    <div className="wb-fields">
      {start.kind === 'time' && !hideTime && timeField}
      {!hideRate && rate}
    </div>
    <details className="ap-stage-details"><summary>{hideTime && fromStart ? tr('Настройки этапа · со старта', 'Stage settings · from the start') : tr('Настройки этапа', 'Stage settings')}</summary>
      <div className="wb-fields">
        {start.kind === 'time' && trigger}
        {start.kind === 'time' && hideTime && timeField}
        {hideRate && rate}
        {water && <label className="wb-check"><input type="checkbox" checked={!!s.docked} onChange={e => edit(a => { a.stages[i].docked = e.target.checked })}/>{tr('Стоит у берега', 'Moored at the bank')}</label>}
      </div>
      <div className="wb-actions">
        {!velocity && i < actor.stages.length - 1 && <button type="button" className="wb-secondary" onClick={() => addTimedStop(i)}>
          {isAccumulation(env) ? tr('Вставить перерыв на время', 'Insert timed break') : tr('Вставить остановку на время', 'Insert timed stop')}
        </button>}
        <button type="button" className="wb-text ap-remove" onClick={() => edit(a => { a.stages.splice(i,1) })}><Icon name="trash"/>{tr('Удалить этап', 'Remove stage')}</button>
      </div>
    </details>
  </>)
}
