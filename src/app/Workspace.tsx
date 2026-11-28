import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react'
import { generateStatement } from '../content/catalog'
import { isAccumulation, isCyclic, type Lesson, type Observation } from '../domain/model'
import { isMeasuredTrain } from '../domain/train'
import { displayUnit } from '../domain/units'
import type { Rational } from '../domain/rational'
import { compileScene, type SceneEvent, type Simulation } from '../domain/simulation'
import type { LessonDocument, NotebookStep } from '../library/storage'
import SceneView from '../scene/SceneView'
import Timeline, { type TimelineHandle } from '../timeline/Timeline'
import Views from '../timeline/Views'
import { IllustrationNotice } from './RelationFields'
import { Notebook } from './Notebook'
import { Icon } from './ui'

const panes = {statement:'Условие', graph:'График', table:'Таблица', notes:'Решение'} as const
type Pane = keyof typeof panes
type ViewsProps = ComponentProps<typeof Views>

function frameStore(simulation: Simulation) {
  let frame = simulation.stateAt(0)
  const listeners = new Set<() => void>()
  return {
    get: () => frame,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    set(time: Rational) {
      if (time.cmp(frame.time) === 0) return
      frame = simulation.stateAt(time)
      for (const fn of listeners) fn()
    },
  }
}
type Store = ReturnType<typeof frameStore>

const SceneFrame = memo(function SceneFrame({lesson, simulation, store, schematic, onSelectActor, landmarkEdit}: {
  lesson: Lesson; simulation: Simulation; store: Store; schematic: boolean; onSelectActor: (id: string) => void
  landmarkEdit?: ComponentProps<typeof SceneView>['landmarkEdit']
}) {
  const frame = useSyncExternalStore(store.subscribe,store.get)
  return <SceneView lesson={lesson} simulation={simulation} frame={frame} schematic={schematic} onSelectActor={onSelectActor} landmarkEdit={landmarkEdit}/>
})

function LinkedView({store,...props}: Omit<ViewsProps, 'frame'> & {store: Store}) {
  const frame = useSyncExternalStore(store.subscribe,store.get)
  return <Views {...props} frame={frame}/>
}

function Statement({doc, edit}: { doc: LessonDocument; edit: () => void }) {
  const statement = doc.statementOverride ?? generateStatement(doc.lesson)
  const custom = doc.lesson.question.kind === 'custom' ? doc.lesson.question.text : undefined
  let paragraphs = [statement]
  let question: string | undefined
  if (doc.statementOverride === undefined) {
    if (custom !== undefined) {
      question = custom
      const body = custom ? statement.slice(0, -custom.length) : statement
      paragraphs = body.split(/\n\n/).filter(Boolean)
    } else {
      paragraphs = statement.split(/\n\n/).filter(Boolean)
      question = paragraphs.pop()
    }
  }
  return <div className="wb-pane-body">
    <div className="wb-pane-title"><h2>Условие задачи</h2><button className="wb-icon" aria-label="Редактировать условие" onClick={edit}><Icon name="edit"/></button></div>
    <div className="wb-statement" data-testid="statement">{paragraphs.map((p,i) => <p key={i}>{p}</p>)}{question && <div className="wb-question"><strong>Вопрос</strong><p>{question}</p></div>}</div>

  </div>
}

export function Workspace({doc, paused, editActor, editStatement, editValues, changeNotes, changeObservations, changeLesson, notify}: {
  doc: LessonDocument; paused: boolean; editActor: (id:string) => void; editStatement: () => void; editValues: (id?: string) => void
  changeLesson: (lesson: Lesson) => void
  changeNotes: (value:NotebookStep[]) => void; changeObservations: (value:Observation[]) => void; notify: (message:string) => void
}) {
  const { lesson } = doc
  const [pane, setPane] = useState<Pane>('statement')
  const [schematic, setSchematic] = useState(false)
  const [expanded,setExpanded] = useState(false)
  const [illustration, setIllustration] = useState<Lesson>()
  const hidden = lesson.parameters.some(p => !p.given)
  const shown = !hidden || illustration === lesson
  const modeButton = useRef<HTMLButtonElement>(null)
  const [editingLesson, setEditingLesson] = useState<Lesson>()
  const canEditMarks = shown && lesson.scene.landmarks.length > 0 && !isCyclic(lesson.scene.environment) && !isAccumulation(lesson.scene.environment)
  const editing = canEditMarks && editingLesson === lesson && !paused
  const timeline = useRef<TimelineHandle>(null)
  function closeLandmarks() {
    setEditingLesson(undefined)
    modeButton.current?.focus({preventScroll:true})
  }
  // Recording a given in a view keeps the cursor and playback session alive.
  const simulation = useMemo(() => compileScene(lesson), [lesson.scene, lesson.parameters])
  const store = useMemo(() => frameStore(simulation), [simulation])
  const eventPresentation = useMemo(() => {
    const labels = new Map<string,string>()
    for (const event of simulation.events) {
      const actor = lesson.scene.actors.find(a => a.id === event.actorId)
      if (!actor) continue
      const stageIndex = actor.stages.findIndex(s => s.id === event.stageId)
      const rate = simulation.stateAt(event.time).actors.find(a => a.id === actor.id)?.rate
      const action = stageIndex === 0 && rate && rate.cmp(0) !== 0 ? 'Старт' : 'Этап ' + (stageIndex + 1)
      labels.set(event.id, action + ' · ' + actor.name)
    }
    return {eventLabel: (event: SceneEvent) => labels.get(event.id) ?? 'Начало этапа'}
  }, [simulation, lesson.scene.actors])
  const previousStore = useRef(store)
  useLayoutEffect(() => {
    if (previousStore.current !== store) {
      const previousTime = previousStore.current.get().time
      timeline.current?.seek(previousTime.cmp(simulation.duration) > 0 ? simulation.duration : previousTime)
      previousStore.current = store
    }
    if (paused || editing) timeline.current?.seek(store.get().time)
    if (paused || !canEditMarks) setEditingLesson(undefined)
  }, [paused, editing, canEditMarks, simulation.duration, store])
  const time = () => store.get().time.toString()
  const seek = useCallback((at: string | number | Rational) => timeline.current?.seek(at), [])
  const record: NonNullable<ViewsProps['onRecord']> = reading => {
    const actor = lesson.scene.actors.find(a => a.id === reading.actorId)?.name
    const quantity = {position: isMeasuredTrain(lesson.scene.environment, lesson.scene.actors.find(a => a.id === reading.actorId)) ? 'правый конец поезда' : 'координата', leftEnd:'левый конец поезда', distance:'путь', rate:'темп', stock:'количество'}[reading.quantity]
    const text = (actor ? actor + ', ' : '') + quantity + ' в ' + reading.time + ' мин — ' + reading.value + ' ' + reading.unit
    changeNotes([...doc.notes, { id: crypto.randomUUID(), at:reading.time, text }])
    notify('Наблюдение добавлено в своё решение')
  }
  return <div className={'wb-workspace' + (expanded ? ' wb-expanded' : '')}>
    <section className="wb-card wb-stage" aria-label="Модель и шкала времени">
      <header className="wb-stage-header"><div className="wb-section-title"><span className="wb-heading-icon"><Icon name="compass" size={21}/></span><h2>Сцена</h2></div>
        <div className="wb-stage-tools">
          {canEditMarks && <button className="mp-landmark-mode" ref={modeButton} type="button" aria-label="Редактировать отметки"
            title="Редактировать отметки" aria-pressed={editing} onClick={() => setEditingLesson(editing ? undefined : lesson)}>
            <Icon name="edit" size={16}/>Отметки</button>}
          <div className="wb-toggle" aria-label="Вид сцены">
            <button type="button" aria-pressed={!schematic} onClick={() => setSchematic(false)}><Icon name="landscape"/>Иллюстрация</button>
            <button type="button" aria-pressed={schematic} onClick={() => setSchematic(true)}><Icon name="diagram"/>Схема</button>
          </div>
          <button type="button" className="wb-icon" aria-label={expanded ? 'Свернуть сцену' : 'Развернуть сцену'} title={expanded ? 'Свернуть сцену' : 'Развернуть сцену'} onClick={() => setExpanded(v => !v)}><Icon name={expanded ? 'collapse' : 'expand'}/></button>
        </div>
      </header>
      {hidden && <div className="wb-disclosure"><div><strong>{shown ? 'Пробная сцена' : 'В условии есть неизвестные'}</strong><p>{shown ? 'Сцена и измерения используют подстановку для неизвестных.' : 'Для иллюстрации можно использовать значения из настроек сцены.'}</p></div><button className="wb-secondary" onClick={() => setIllustration(shown ? undefined : lesson)}>{shown ? 'Скрыть подстановку' : 'Показать пробную сцену'}</button></div>}
      {shown && <>
        <IllustrationNotice lesson={lesson} simulation={simulation}/>
        <SceneFrame lesson={lesson} simulation={simulation} store={store} schematic={schematic} onSelectActor={editActor}
          landmarkEdit={editing ? {apply: changeLesson, close: closeLandmarks} : undefined}/>
        {simulation.unreached.length > 0 && <details className="wb-unreached"><summary>Есть этапы без старта</summary>
          <ul>{lesson.scene.actors.flatMap(a => a.stages.flatMap((s,i) => simulation.unreached.includes(s.id) ?
            [<li key={s.id}><button className="wb-text" onClick={() => editActor(a.id)}>{a.name} · этап {i+1}</button></li>] : []))}</ul>
        </details>}
        <div className="wb-transport" hidden={editing}><Timeline {...eventPresentation} ref={timeline} simulation={simulation} onTime={store.set} events={simulation.events}/></div>
      </>}
    </section>
    <section hidden={expanded} className="wb-card wb-inspector" aria-label="Инструменты урока">
      <nav className="wb-pane-nav" aria-label="Виды урока">{(Object.keys(panes) as Pane[]).map(p => <button key={p} type="button" aria-pressed={p === pane}
        onClick={() => setPane(p)}><Icon name={p} size={18}/>{panes[p]}</button>)}</nav>
      {pane === 'statement' && <Statement doc={doc} edit={editStatement}/>}
      {(pane === 'graph' || pane === 'table') && <div className="wb-view"><LinkedView showMeasurements={shown} mode={pane} lesson={lesson} simulation={simulation} store={store} onSeek={seek} onRecord={record} onObservationsChange={changeObservations}/></div>}
      <div hidden={pane !== 'notes'}><Notebook lesson={lesson} notes={doc.notes} update={changeNotes} currentTime={time} seek={seek}
        canMeasure={shown} events={shown ? simulation.events : []} custom={doc.statementOverride !== undefined}/></div>
    </section>
    {!expanded && lesson.parameters.length > 0 && <section className="wb-card wb-quantities" aria-label="Величины задачи">
      <div className="wb-pane-title"><h2>Величины задачи</h2>
        <button type="button" className="wb-text" onClick={() => editValues()}><Icon name="sliders" size={15}/>Изменить</button>
      </div>
      <div className="wb-quantity-grid">{lesson.parameters.map(p => <button key={p.id} onClick={() => editValues(p.id)} className="wb-quantity">
        <span>{p.label}</span><strong className={p.given ? '' : 'wb-unknown'}>{p.given ?
          <>{p.value}<small>{displayUnit(p.unit)}</small></> : 'Неизвестно'}</strong>
      </button>)}</div>
    </section>}

  </div>
}
