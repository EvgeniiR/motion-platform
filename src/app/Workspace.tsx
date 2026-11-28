import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react'
import { generateStatement } from '../content/catalog'
import { isAccumulation, isCyclic, type Lesson, type Observation } from '../domain/model'
import { isMeasuredTrain } from '../domain/train'
import { displayUnit } from '../domain/units'
import { q, type Rational } from '../domain/rational'
import { type SceneEvent, type Simulation } from '../domain/simulation'
import type { LessonDocument, NotebookStep } from '../library/storage'
import SceneView from '../scene/SceneView'
import Timeline, { type TimelineHandle } from '../timeline/Timeline'
import Views from '../timeline/Views'
import { IllustrationNotice } from './RelationFields'
import { Notebook, useAutomaticSolution } from './Notebook'
import { SceneBasis } from './SceneBasis'
import { presentScene } from './scenePresentation'
import { useProofPlayback } from './proofPlayback'
import type { ProofMoment } from '../solver/evidence'
import { resolveScene } from '../solver/sceneInference'
import ObservationEditor from '../observations/ObservationEditor'
import './workspaceBasis.css'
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

const SceneFrame = memo(function SceneFrame({lesson, simulation, store, schematic, onSelectActor, landmarkEdit, relative, proofMoment}: {
  lesson: Lesson; simulation: Simulation; store: Store; schematic: boolean; onSelectActor: (id: string) => void
  relative: boolean; proofMoment?: ProofMoment; landmarkEdit?: ComponentProps<typeof SceneView>['landmarkEdit']
}) {
  const frame = useSyncExternalStore(store.subscribe,store.get,store.get)
  return <SceneView lesson={lesson} simulation={simulation} frame={frame} schematic={schematic} relative={relative} proofMoment={proofMoment} onSelectActor={onSelectActor} landmarkEdit={landmarkEdit}/>
})

function LinkedView({store,...props}: Omit<ViewsProps, 'frame'> & {store: Store}) {
  const frame = useSyncExternalStore(store.subscribe,store.get,store.get)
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
  const stageRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!expanded || paused) return
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) setExpanded(false)
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [expanded, paused])
  const [illustration, setIllustration] = useState<Lesson>()
  const playback = useProofPlayback(lesson)
  const proof = useMemo(() => resolveScene(playback.viewSource), [playback.viewSource])
  const extended = playback.viewSource.scene.duration !== lesson.scene.duration
  const trial = illustration === lesson
  const display = useMemo(() => presentScene(lesson, proof, trial), [lesson, proof, trial])
  const { simulation, basis } = display
  const shown = basis === 'absolute' || basis === 'relative' || basis === 'trial'
  const relative = basis === 'relative'
  const reference = relative && proof.kind === 'relative'
    ? lesson.scene.actors.find(actor => actor.id === proof.referenceActorId)?.name : undefined
  const events = useMemo(() => relative ? [] : simulation.events, [relative, simulation])
  const notebookEvents = useMemo(() => basis === 'absolute'
    ? events.filter(event => event.time.cmp(lesson.scene.duration) <= 0) : undefined, [basis, events, lesson.scene.duration])
  const canSeekProof = basis === 'absolute' || relative
  const automatic = useAutomaticSolution(lesson, playback.reset)
  const inferred = automatic.visible && !trial && (proof.kind === 'absolute' || proof.kind === 'relative')
    ? proof.inferred : undefined
  const analysisHeading = useRef<HTMLHeadingElement>(null)
  function openAnalysis() {
    automatic.reveal(true)
    setPane('notes')
    requestAnimationFrame(() => analysisHeading.current?.focus({preventScroll: true}))
  }
  const modeButton = useRef<HTMLButtonElement>(null)
  const [editingLesson, setEditingLesson] = useState<Lesson>()
  const canEditMarks = shown && lesson.scene.landmarks.length > 0 && !isCyclic(lesson.scene.environment) && !isAccumulation(lesson.scene.environment)
  const editing = canEditMarks && editingLesson === lesson && !paused
  const timeline = useRef<TimelineHandle>(null)
  function closeLandmarks() {
    setEditingLesson(undefined)
    modeButton.current?.focus({preventScroll:true})
  }
  const store = useMemo(() => frameStore(simulation), [simulation])
  const eventPresentation = useMemo(() => {
    const labels = new Map<string,string>()
    for (const event of events) {
      const actor = lesson.scene.actors.find(a => a.id === event.actorId)
      if (!actor) continue
      const stageIndex = actor.stages.findIndex(s => s.id === event.stageId)
      const rate = simulation.stateAt(event.time).actors.find(a => a.id === actor.id)?.rate
      const action = stageIndex === 0 && rate && rate.cmp(0) !== 0 ? 'Старт' : 'Этап ' + (stageIndex + 1)
      labels.set(event.id, action + ' · ' + actor.name)
    }
    return {eventLabel: (event: SceneEvent) => labels.get(event.id) ?? 'Начало этапа'}
  }, [events, simulation, lesson.scene.actors])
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
  useLayoutEffect(() => {
    if (!playback.moment) return
    const target = playback.takePending()
    if (!target) return
    if (canSeekProof) {
      timeline.current?.seek(target.minutes)
      const stage = stageRef.current
      const bounds = stage?.getBoundingClientRect()
      if (bounds && (bounds.bottom < window.innerHeight / 4 || bounds.top > window.innerHeight * 3 / 4)) {
        stage?.scrollIntoView({block: 'start'})
      }
    } else {
      playback.reset()
      notify('Для этого момента не удалось определить положение участников по условию.')
    }
  }, [playback, canSeekProof, store, notify])
  const time = () => store.get().time.toString()
  const seek = useCallback((at: string | number | Rational) => timeline.current?.seek(at), [])
  const record: NonNullable<ViewsProps['onRecord']> = reading => {
    const actor = lesson.scene.actors.find(a => a.id === reading.actorId)?.name
    const quantity = {position: isMeasuredTrain(lesson.scene.environment, lesson.scene.actors.find(a => a.id === reading.actorId)) ? 'правый конец поезда' : 'координата', leftEnd:'левый конец поезда', distance:'путь', rate:'темп', stock:'количество'}[reading.quantity]
    const frameLabel = reference ? 'Относительно участника «' + reference + '». ' : trial ? 'Пробная подстановка. ' : ''
    const text = frameLabel + (actor ? actor + ', ' : '') + quantity + ' в ' + reading.time + ' мин — ' + reading.value + ' ' + reading.unit
    const anchor = q(reading.time).cmp(lesson.scene.duration) <= 0 ? { at: reading.time } : {}
    changeNotes([...doc.notes, { id: crypto.randomUUID(), ...anchor, text }])
    notify('Наблюдение добавлено в своё решение')
  }
  return <div className={'wb-workspace' + (expanded ? ' wb-expanded' : '')}>
    <section ref={stageRef} className="wb-card wb-stage" data-scene-basis={basis} aria-label="Модель и шкала времени">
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
      <SceneBasis lesson={lesson} proof={proof} trial={trial} toggle={() => { playback.reset(); setIllustration(trial ? undefined : lesson) }}/>
      {shown && <>
        {trial && <IllustrationNotice lesson={lesson} simulation={simulation}/>}
        <SceneFrame relative={relative} proofMoment={canSeekProof ? playback.moment : undefined} lesson={display.lesson} simulation={simulation} store={store} schematic={schematic} onSelectActor={editActor}
          landmarkEdit={editing ? {authoredLesson: lesson, apply: changeLesson, close: closeLandmarks} : undefined}/>
        {!relative && simulation.unreached.length > 0 && <details className="wb-unreached"><summary>Есть этапы без старта</summary>
          <ul>{lesson.scene.actors.flatMap(a => a.stages.flatMap((s,i) => simulation.unreached.includes(s.id) ?
            [<li key={s.id}><button className="wb-text" onClick={() => editActor(a.id)}>{a.name} · этап {i+1}</button></li>] : []))}</ul>
        </details>}
      </>}
      {extended && <div className="wb-proof-window" role="status"><span>Шкала продлена до {simulation.duration.toString()} мин для разбора.</span>
        <button type="button" className="wb-text" onClick={playback.reset}>Вернуть шкалу урока</button></div>}
      <div className="wb-transport" hidden={editing}><Timeline {...eventPresentation} ref={timeline} simulation={simulation} onTime={store.set} events={events}/></div>
    </section>
    <section hidden={expanded} className="wb-card wb-inspector" aria-label="Инструменты урока">
      <nav className="wb-pane-nav" aria-label="Виды урока">{(Object.keys(panes) as Pane[]).map(p => <button key={p} type="button" aria-pressed={p === pane}
        onClick={() => setPane(p)}><Icon name={p} size={18}/>{panes[p]}</button>)}</nav>
      {pane === 'statement' && <>
        <div className="wb-analysis-entry"><button type="button" className="wb-primary" onClick={openAnalysis}><Icon name="bulb"/>Разобрать задачу</button></div>
        <Statement doc={doc} edit={editStatement}/>
      </>}
      {(pane === 'graph' || pane === 'table') && <div className="wb-view">
        {trial && <p className="wb-reading-basis">Измерения при пробной подстановке</p>}
        {reference && <p className="wb-reading-basis">В системе отсчёта участника «{reference}»</p>}
        <LinkedView showMeasurements={shown} mode={pane} lesson={relative ? display.lesson : lesson} simulation={simulation}
          store={store} onSeek={seek} onRecord={record} relative={relative} seedMeasurements={!trial}
          onObservationsChange={relative ? undefined : changeObservations}/>
        {relative && <details className="wb-absolute-readings"><summary>Абсолютные измерения в условии</summary>
          <ObservationEditor lesson={lesson} mode={pane} onChange={changeObservations}/>
        </details>}
      </div>}
      <div hidden={pane !== 'notes'}><Notebook lesson={lesson} notes={doc.notes} update={changeNotes} currentTime={time} seek={seek}
        canSeekProof={canSeekProof} onReplayProof={canSeekProof ? playback.replay : undefined} events={notebookEvents} automatic={automatic} headingRef={analysisHeading}
        custom={doc.statementOverride !== undefined || ('statement' in doc && doc.statement !== undefined)}/></div>
    </section>
    {!expanded && lesson.parameters.length > 0 && <section className="wb-card wb-quantities" aria-label="Величины задачи">
      <div className="wb-pane-title"><h2>Величины задачи</h2>
        <button type="button" className="wb-text" onClick={() => editValues()}><Icon name="sliders" size={15}/>Изменить</button>
      </div>
      <div className="wb-quantity-grid">{lesson.parameters.map(p => <button key={p.id} onClick={() => editValues(p.id)} className="wb-quantity">
        <span>{p.label}</span><strong className={p.given ? '' : 'wb-unknown'}>{p.given ?
          <>{p.value}<small>{displayUnit(p.unit)}</small></> :
            inferred && Object.hasOwn(inferred, p.id) ? <>{inferred[p.id]}<small>{displayUnit(p.unit)} · из условия</small></> : 'Неизвестно'}</strong>
      </button>)}</div>
    </section>}

  </div>
}
