import { differentRouteTrials } from '../domain/routeTrials'
import type { GraphChoice } from '../graphAuthoring/GraphStageEditor'
import { useState } from 'react'
import type { Actor, Environment, Glyph, Lesson, Scalar, Stage, Trigger } from '../domain/model'
import { isAccumulation, isLinearRoute, vesselStyle } from '../domain/model'
import { displayUnit, sceneUnits } from '../domain/units'
import { Choice, Field, ScalarField, TextField } from './Fields'
import { defaultGlyph, glyphLabels, vesselLabels, newId } from './labels'
import { elapsedLabel, timedStopStages } from './timedStop'
import { Icon } from './ui'

const triggerNames: Record<Trigger['kind'], string> = {
  afterPrevious: 'По длительности предыдущего этапа', time: 'В заданный момент', reaches: 'При достижении отметки', distance: 'После пройденного пути',
}
const actorNames: Record<Environment, string> = {
  road: 'Велосипедист', rail: 'Поезд', river: 'Лодка', lake: 'Лодка', ring: 'Бегун',
  clock: 'Стрелка', tank: 'Труба', work: 'Исполнитель',
}

export function createActor(env: Environment, index: number): Actor {
  return { id: newId('actor'), name: actorNames[env] + ' ' + (index + 1), glyph: defaultGlyph[env],
    color: ['#18786e', '#ba593f', '#625695', '#b07923'][index % 4], initial: '0',
    stages: [{id: newId('stage'), start: {kind:'time', minutes:'0'}, rate:'1'}] }
}

export function participantHeading(env: Environment) {
  if (env === 'tank') return 'Трубы и расход'
  if (env === 'work') return 'Исполнители и работа'
  if (env === 'clock') return 'Движение стрелок'
  return 'Участники и движение'
}

interface ActorPlanProps {
  draft: Lesson
  actor?: Actor
  select: (id: string) => void
  add: () => void
  remove: () => void
  edit: (change: (actor: Actor) => void) => void
  focusField: (path: string) => void
  editGraph:(choice:GraphChoice) => void
}

export function ActorPlan({draft, actor, select, add, remove, edit, focusField, editGraph}: ActorPlanProps) {
  const scene = draft.scene
  const env = scene.environment
  const stock = isAccumulation(env)
  const water = env === 'river' || env === 'lake'
  const units = sceneUnits(scene)
  const rateName = env === 'tank' ? 'Расход: + приток, − слив' : stock ? 'Производительность' : water ? 'Скорость относительно воды' : 'Скорость со знаком'
  const pauseAction = env === 'tank' ? 'Закрыть трубу' : env === 'work' ? 'Прервать работу' : water ? 'Причалить к берегу' : 'Добавить остановку'
  const changeAction = env === 'tank' ? 'Изменить расход' : env === 'work' ? 'Изменить темп' : 'Изменить скорость'
  const addAction = env === 'tank' ? 'Добавить трубу' : env === 'work' ? 'Добавить исполнителя' : 'Добавить участника'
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
  const position = actor && initialGraph && firstStage ? <div className="wb-field" data-field={actor.id+'.initial'}>
    <span>Начальное положение, {displayUnit(units.quantity)}</span>
    <button type="button" className="wb-secondary" onClick={() => editGraph({actorId:actor.id,stageId:firstStage.id,quantity:'position'})}>
      {firstStage.graph!.from} · Первая вершина графика</button>
    </div> : actor && scalar(actor.id + '.initial', (env === 'work' && scene.independentStocks ? 'Выполнено в начале, ' : 'Начальное положение, ') + displayUnit(units.quantity), actor.initial, units.quantity, v => edit(a => { a.initial = v }))
  return <div className="aw-actor-plan">
    <div className="aw-participants">
      {choices.length > 1 && <Choice label="Выбранный участник" value={actor?.id ?? ''} options={choices} set={select}/>}
      <button type="button" className="wb-secondary" onClick={add}><Icon name="plus"/>{addAction}</button>
    </div>
    {actor && <div key={actor.id}>
      <div className="wb-fields">
        <TextField path={actor.id + '.name'} label={env === 'tank' ? 'Название трубы' : env === 'work' ? 'Имя исполнителя' : 'Имя участника'} value={actor.name} set={v => edit(a => { a.name = v })}/>
        {!stock && position}
        {env === 'river' && <label><input type="checkbox" checked={actor.current !== undefined}
          onChange={event => edit(a => { if (event.target.checked) { a.current = scene.current ?? '0'; delete a.trialId } else delete a.current })}/>Отдельный опыт со своим течением</label>}
        {env === 'river' && actor.current !== undefined && scalar(actor.id + '.current', 'Течение опыта, ' + displayUnit(units.rate),
          actor.current, units.rate, v => edit(a => { a.current = v }))}
        {(actor.glyph === 'train' || actor.length !== undefined) && scalar(actor.id + '.length', 'Длина участника, ' + displayUnit(units.quantity), actor.length ?? '0', units.quantity, v => edit(a => { a.length = v }))}
      </div>
      {actor.stages.map((s,i) => <StageFields key={s.id} {...{s, i, actor, draft, edit, rateName, changeAction, addTimedStop, editGraph}}/>)}
      <div className="wb-actions"><button type="button" className="wb-secondary" onClick={() => addStage(false)}><Icon name="plus"/>{changeAction}</button>
        <button type="button" className="wb-secondary" onClick={() => addStage(true)}>{pauseAction}</button>
        {actor.stages.length > 0 && <button type="button" className="wb-secondary" onClick={() => addTimedStop(actor.stages.length - 1)}>{stock ? 'Перерыв на время' : 'Остановка на время'}</button>}
      </div>
      <details className="aw-details"><summary>{stock ? 'Другие настройки' : 'Оформление и удаление'}</summary>
        <div className="wb-fields">
          {isLinearRoute(env) && actor.current === undefined && <Field path={actor.id + '.trialId'} label="Заезд или опыт участника">
            <input aria-label="Заезд или опыт участника" value={actor.trialId ?? ''} placeholder="Общий заезд" list="route-trial-names"
              onChange={event => edit(a => { const name = event.target.value; if (name.trim()) a.trialId = name; else delete a.trialId })}
              onBlur={() => edit(a => { if (a.trialId) a.trialId = a.trialId.trim() })}/>
            <datalist id="route-trial-names">{[...new Set(scene.actors.flatMap(a => a.trialId ? [a.trialId] : []))]
              .map(name => <option key={name} value={name}/>)}</datalist>
            <small>Участники одного заезда могут встретиться. Для нового заезда введите другое название.</small>
          </Field>}
          <Choice label="Значок" value={vesselStyle(actor) ?? actor.glyph}
            options={Object.entries(water || actor.vessel ? {...glyphLabels, ...vesselLabels} : glyphLabels)}
            set={v => edit(a => {
              if (v === 'barge' || v === 'ship') { a.glyph = 'boat'; a.vessel = v }
              else { a.glyph = v as Glyph; delete a.vessel }
            })}/>
          <Field label="Цвет участника"><input type="color" value={actor.color} onChange={e => edit(a => { a.color = e.target.value })}/></Field>
          {stock && position}
        </div>
        <button type="button" className="wb-text" onClick={remove}><Icon name="trash"/>Удалить участника</button>
      </details>
    </div>}
  </div>
}


function StageFields({s, i, actor, draft, edit, rateName, changeAction, addTimedStop, editGraph}: {
  editGraph:ActorPlanProps['editGraph']; s: Stage; i: number; actor: Actor; draft: Lesson; edit: ActorPlanProps['edit']; rateName: string; changeAction: string; addTimedStop: (index: number) => void
}) {
  const scene = draft.scene
  const env = scene.environment
  const water = env === 'river' || env === 'lake'
  const units = sceneUnits(scene)
  const choices = scene.actors.filter(other => !differentRouteTrials(scene, actor.id, other.id)).map(a => [a.id, a.name] as const)
  function scalar(path: string, label: string, value: Scalar, unit: string, set: (v: Scalar) => void) {
    return <ScalarField {...{path, label, value, unit, set}} parameters={draft.parameters}/>
  }
  const tr = s.start
  const fromStart = tr.kind === 'time' && tr.minutes === '0'
  const [hideTime] = useState(fromStart)
  const [hideRate] = useState(i > 0 && s.rate === '0')
  const label = s.rate === '0' ? (env === 'tank' ? 'Закрытие трубы' : env === 'work' ? 'Перерыв' : water && !s.docked ? 'Дрейф' : 'Остановка') :
    i === 0 ? (env === 'tank' ? 'Подача или слив воды' : env === 'work' ? 'Начало работы' : 'Начало движения') : changeAction
  if (s.graph && tr.kind === 'time' && typeof tr.minutes === 'string') {
    const graph = s.graph
    const source = () => editGraph({actorId:actor.id,stageId:s.id,quantity:graph.quantity})
    return <fieldset className="aw-stage"><legend>Этап {i+1} · Участок ломаной</legend>
      <div data-field={s.id+'.start'}><span data-field={s.id+'.minutes'}>{tr.minutes}–{graph.endMinutes} мин</span>
        <p>{graph.quantity === 'position' ? 'Координата' : 'Путь'}: {graph.from} → {graph.to} {displayUnit(units.quantity)}</p></div>
      <div className="wb-actions" data-field={s.id+'.rate'}><button type="button" className="wb-secondary" onClick={source}>Изменить вершины</button>
        <button type="button" className="wb-text" onClick={() => edit(a => {delete a.stages[i].graph})}>Задать скоростью</button></div>
    </fieldset>
  }
  function changeTrigger(value: Trigger) { edit(a => { a.stages[i].start = value }) }
  const trigger = <Choice path={s.id + '.start'} label="Начало этапа" value={tr.kind} options={Object.entries(triggerNames).filter(([kind]) => i > 0 || kind !== 'afterPrevious')} set={v => {
    if (v === 'time') changeTrigger({kind:'time', minutes:'0'})
    else if (v === 'afterPrevious') changeTrigger({kind:'afterPrevious', minutes:'5'})
    else if (v === 'distance') changeTrigger({kind:'distance', actorId:actor.id, distance:'1'})
    else changeTrigger({kind:'reaches', actorId:actor.id, markId:scene.landmarks[0]?.id ?? ''})
  }}/>
  const minute = tr.kind === 'time' && scalar(s.id + '.minutes', 'Время начала, мин', tr.minutes, units.time, v => changeTrigger({...tr, minutes:v}))
  const rate = scalar(s.id + '.rate', rateName + ', ' + displayUnit(units.rate), s.rate, units.rate, v => edit(a => { a.stages[i].rate = v }))
  return <fieldset className="aw-stage" key={s.id}><legend>Этап {i + 1} · {label}</legend>
    {tr.kind !== 'time' && <div className="aw-trigger">
      {trigger}
      <div className="wb-fields">
        {tr.kind === 'afterPrevious' && scalar(s.id + '.minutes', elapsedLabel(actor.stages[i-1], env), tr.minutes, units.time, v => changeTrigger({...tr, minutes:v}))}
        {tr.kind !== 'afterPrevious' && <Choice path={s.id + '.actorId'} label="Чьё движение отслеживать" value={tr.actorId} options={choices} set={v => changeTrigger({...tr, actorId:v})}/>}
        {tr.kind === 'reaches' && <Choice path={s.id + '.markId'} label="Отметка" value={tr.markId} options={scene.landmarks.map(m => [m.id, m.label])} set={markId => changeTrigger({...tr, markId})}/>}
        {tr.kind === 'distance' && scalar(s.id + '.distance', 'Пройденный путь', tr.distance, units.quantity, v => changeTrigger({...tr, distance:v}))}
      </div>
    </div>}
    <div className="wb-fields">
      {tr.kind === 'time' && !hideTime && minute}
      {!hideRate && rate}
    </div>
    <details className="aw-stage-details"><summary>{fromStart ? 'С начала отсчёта · изменить' : 'Правило этапа'}</summary>
      <div className="wb-fields">
        {tr.kind === 'time' && trigger}
        {hideTime && minute}
        {hideRate && rate}
        {water && <label className="wb-check"><input type="checkbox" checked={!!s.docked} onChange={e => edit(a => { a.stages[i].docked = e.target.checked })}/>Стоит у берега</label>}
      </div>
      {i < actor.stages.length - 1 && <button type="button" className="wb-secondary" onClick={() => addTimedStop(i)}>
        {isAccumulation(env) ? 'Вставить перерыв на время' : 'Вставить остановку на время'}
      </button>}
      <button type="button" className="wb-text" onClick={() => edit(a => { a.stages.splice(i,1) })}><Icon name="trash"/>Удалить этап</button>
    </details>
  </fieldset>
}
