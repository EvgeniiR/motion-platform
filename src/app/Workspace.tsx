import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import { appLocale } from '../i18n/locale'
import { Fragment, memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type MouseEventHandler } from 'react'
import { isAccumulation, isCyclic, type Lesson, type Observation, type WorkRun } from '../domain/model'
import { workRunChoices, workRunLabel } from '../content/workComparisonText'
import { CustomQuestionPrompt, Statement } from './Statement'
import { GivenMotionFigures, hasGivenMotionGraph } from '../graphAuthoring/GivenMotionFigures'
import { GraphTimeControl } from '../graphAuthoring/GraphTimeControl'
import { generateStatementQuestion } from '../content/statement'
import { resolveStatement } from '../content/statementBindings'
import { isMeasuredTrain } from '../domain/train'
import { displayUnit, sceneUnits } from '../domain/units'
import { q, type Rational } from '../domain/rational'
import { type SceneEvent, type Simulation } from '../domain/simulation'
import type { LessonDocument, NotebookStep } from '../library/storage'
import SceneView from '../scene/SceneView'
import Timeline, { type TimelineHandle } from '../timeline/Timeline'
import Views from '../timeline/Views'
import { pausedReading } from '../timeline/readings'
import { compact } from '../timeline/labels'
import { GraphStageEditor, type GraphChoice } from '../graphAuthoring/GraphStageEditor'
import { quantityCardLabel, type Destination } from './authoringNavigation'
import { IllustrationNotice } from './RelationFields'
import { comparePrediction, newPrediction, type PredictionSeed } from '../notebook/prediction'
import { Notebook, useAutomaticSolution } from './Notebook'
import { CaseSceneControls } from './CaseSceneControls'
import type { NotebookReading } from '../notebook/NotebookPresentation'
import { ClassroomProof } from './ClassroomProof'
import { ReadingChoice } from './ReadingChoice'
import { SceneBasis } from './SceneBasis'
import { statedStageEvents } from '../scene/statedEvents'
import { relativeSource } from '../scene/relativeReadings'
import { offersReadingChoice, statedReadings, type StatedReadings } from '../scene/statedReadings'
import { presentScene } from './scenePresentation'
import { extendForProof, useProofPlayback } from './proofPlayback'
import { proofMoments, type ProofMoment } from '../solver/evidence'
import type { ProvenCase } from '../solver/facts'
import { resolveScene } from '../solver/sceneInference'
import ObservationEditor from '../observations/ObservationEditor'
import './workspaceBasis.css'
import { Icon } from './ui'

const panes = {statement:tr('Условие', 'Problem'), graph:tr('График', 'Graph'), table:tr('Таблица', 'Table'), notes:tr('Решение', 'Solution')}
type Pane = keyof typeof panes
type ViewsProps = ComponentProps<typeof Views>

function frameStore(simulation: Simulation) {
  let frame = {...simulation.stateAt(0), playing:false}
  const listeners = new Set<() => void>()
  return {
    get: () => frame,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    set(time: Rational, playing = false) {
      if (time.cmp(frame.time) === 0 && playing === frame.playing) return
      frame = {...simulation.stateAt(time), playing}
      for (const fn of listeners) fn()
    },
  }
}
type Store = ReturnType<typeof frameStore>

const SceneFrame = memo(function SceneFrame({lesson, simulation, store, schematic, projected, onSelectActor, landmarkEdit, relative, departures, proofMoment, givens, trialActorId}: {
  lesson: Lesson; simulation: Simulation; store: Store; schematic: boolean; projected: boolean; onSelectActor: (id: string) => void
  givens?: StatedReadings; trialActorId?: string
  relative: boolean; departures?: ComponentProps<typeof SceneView>['departures']; proofMoment?: ProofMoment; landmarkEdit?: ComponentProps<typeof SceneView>['landmarkEdit']
}) {
  const frame = useSyncExternalStore(store.subscribe,store.get,store.get)
  return <SceneView trialActorId={trialActorId} projected={projected} departures={departures} givens={givens} lesson={lesson} simulation={simulation} frame={frame} playing={frame.playing} schematic={schematic} relative={relative} proofMoment={proofMoment} onSelectActor={onSelectActor} landmarkEdit={landmarkEdit}/>
})

function WorkTotalReading({store, unit}: {store:Store; unit:string}) {
  const {stock, playing} = useSyncExternalStore(store.subscribe, store.get, store.get)
  return <p className="wb-work-total" aria-label={tr('Объём общей работы к выбранному моменту', 'Work completed together by the selected time')}><span>{tr('Выполнено вместе', 'Work completed together')}</span>
    <strong>{stock ? (playing ? '≈' + compact(stock) : pausedReading(stock)) + ' ' + displayUnit(unit, appLocale()) : tr('Недостаточно данных', 'Insufficient information')}</strong></p>
}

function LinkedView({store,...props}: Omit<ViewsProps, 'frame'> & {store: Store}) {
  const frame = useSyncExternalStore(store.subscribe,store.get,store.get)
  return <Views {...props} frame={frame} playing={frame.playing}/>
}

function ProjectedGraphCursor({store,...props}: Omit<ComponentProps<typeof GraphTimeControl>, 'time'|'playing'> & {store:Store}) {
  const {time,playing} = useSyncExternalStore(store.subscribe,store.get,store.get)
  return <GraphTimeControl {...props} time={time} playing={playing}/>
}

export function Workspace({doc, paused, editActor, editStatement, openVariants, editValues, editSource, changeNotes, changeObservations, changeLesson, notify}: {
  openVariants?: MouseEventHandler<HTMLButtonElement>
  doc: LessonDocument; paused: boolean; editActor: (id:string) => void; editStatement: () => void; editValues: (id?: string) => void
  editSource: (source: Destination) => void
  changeLesson: (lesson: Lesson, message?: string) => void
  changeNotes: (value:NotebookStep[]) => void; changeObservations: (value:Observation[]) => void; notify: (message:string) => void
}) {
  const { lesson } = doc
  const visibleLesson = useMemo(() => displayLesson(lesson), [lesson])
  const [transportLayout, setTransportLayout] = useState<'phone'|'shortDesktop'|'regular'>('regular')
  useLayoutEffect(() => {
    const phone = window.matchMedia('(max-width:600px)')
    const desktop = window.matchMedia('(min-width:1101px) and (max-height:820px)')
    const update = () => setTransportLayout(phone.matches ? 'phone' : desktop.matches ? 'shortDesktop' : 'regular')
    update()
    for (const match of [phone,desktop]) match.addEventListener('change', update)
    return () => { for (const match of [phone,desktop]) match.removeEventListener('change', update) }
  }, [])
  const [pane, setPane] = useState<Pane>('statement')
  const [readingStatement, setReadingStatement] = useState(false)
  const [reviewId, setReviewId] = useState<string>()
  const reviewIndex = reviewId === undefined ? -1 : doc.notes.findIndex(note => note.id === reviewId)
  const snapshot = doc.notes[reviewIndex]?.observation
  const reviewing = snapshot?.view === pane ? snapshot : undefined
  const [presentedNotebook, setPresentedNotebook] = useState<{lessonId: string; reading: NotebookReading}>()
  const notePresentation = presentedNotebook?.lessonId === lesson.id ? presentedNotebook.reading : undefined
  function setNotePresentation(reading?: NotebookReading) {
    setPresentedNotebook(reading ? {lessonId: lesson.id, reading} : undefined)
  }
  const [graphEditor,setGraphEditor] = useState<GraphChoice>()
  const [stageView, setStageView] = useState<'illustration'|'schematic'|'graph'>('illustration')
  const hasGraph = hasGivenMotionGraph(lesson)
  const graphOnStage = hasGraph && stageView === 'graph'
  const lastPlate = useRef<'illustration'|'schematic'>('illustration')
  const graphSwitch = useRef<HTMLButtonElement>(null)
  function selectPlate(view: 'illustration'|'schematic') {
    lastPlate.current = view
    setStageView(view)
  }
  const preProjectionView = useRef<typeof stageView>(undefined)
  const preProofView = useRef<typeof stageView>(undefined)
  const [expanded,setExpanded] = useState(false)
  const stageRef = useRef<HTMLElement>(null)
  const inspector = useRef<HTMLElement>(null)
  const sceneShortcut = useRef<HTMLButtonElement | null>(null)
  const expandButton = useRef<HTMLButtonElement>(null)
  const returnScroll = useRef<number | undefined>(undefined)
  const [wideTool, setWideTool] = useState(false)
  const toolWidthButton = useRef<HTMLButtonElement>(null)
  const toolScroll = useRef(0)
  const collapseStage = useCallback(() => {
    if (preProjectionView.current) {
      setStageView(preProjectionView.current)
      preProjectionView.current = undefined
    }
    setExpanded(false)
  }, [])
  useLayoutEffect(() => {
    if (returnScroll.current !== undefined) {
      if (expanded) {
        expandButton.current?.focus({preventScroll:true})
        window.scrollTo(0, 0)
      } else {
        if (sceneShortcut.current?.isConnected) sceneShortcut.current.focus({preventScroll:true})
        else analysisHeading.current?.focus({preventScroll:true})
        window.scrollTo(0, returnScroll.current)
        returnScroll.current = undefined
      }
    }
  }, [expanded])
  const restoreToolWidth = useCallback(() => {
    setWideTool(false)
    requestAnimationFrame(() => {
      toolWidthButton.current?.focus({preventScroll:true})
      window.scrollTo(0, toolScroll.current)
    })
  }, [])
  const [illustration, setIllustration] = useState<Lesson>()
  const questionRun = lesson.workComparison?.questionRun
  const [runChoice, setRunChoice] = useState<{question:WorkRun; selected:WorkRun}>()
  const run = questionRun && (runChoice?.question === questionRun ? runChoice.selected : questionRun)
  function setSelectedRun(selected: WorkRun) {
    if (questionRun) setRunChoice({question:questionRun, selected})
  }
  const runTimes = useRef(new Map<WorkRun,string>())
  const pendingNotebookTime = useRef<string | undefined>(undefined)
  const playback = useProofPlayback(lesson)
  const automatic = useAutomaticSolution(lesson, playback.reset)
  const disclosed = automatic.visible && (automatic.visible.mode === 'answer' || automatic.visible.method !== 'steps' || automatic.visible.answerVisible)
  const proofOpen = !!disclosed || (automatic.visible?.mode === 'proof' && !!playback.moment)
  const [readingChoice, setReadingChoice] = useState<{lesson: Lesson; proofOpen: boolean; measured: boolean}>()
  const measured = readingChoice?.lesson === lesson && readingChoice.proofOpen === proofOpen
    ? readingChoice.measured : proofOpen
  const viewSource = useMemo(() => run ? lesson : reviewing ? extendForProof(playback.viewSource, reviewing.time) : playback.viewSource,
    [lesson, playback.viewSource, reviewing, run])
  const comparisonWindow = run && !measured && !reviewing ? 'stated' : 'completion'
  const reading = automatic.visible?.mode === 'proof' ? automatic.visible : undefined
  const [requestedCase, setRequestedCase] = useState<{source:Lesson; evidence:ProvenCase}>()
  const retained = requestedCase?.source === lesson ? requestedCase.evidence : undefined
  useEffect(() => {
    setRequestedCase(previous => previous?.source === lesson ? previous : undefined)
  }, [lesson])
  const caseResult = reading?.result ?? (retained && automatic.getResult())
  const caseOptions = useMemo(() => (caseResult?.steps ?? []).flatMap((step, index) => {
    const evidence = step.provenCase
    if (!evidence) return []
    const projection = resolveScene(lesson, run, {bindings:evidence.bindings})
    return projection.kind === 'absolute' ? [{evidence, projection, index}] : []
  }), [caseResult, lesson, run])
  const selectedCase = caseOptions.find(option => option.evidence === retained)
  const caseProof = useMemo(() => {
    if (!selectedCase) return undefined
    return viewSource === lesson ? selectedCase.projection : resolveScene(viewSource, run, {bindings:selectedCase.evidence.bindings})
  }, [selectedCase, viewSource, lesson, run])
  const ordinaryProof = useMemo(() => resolveScene(viewSource, run, {comparisonWindow}), [viewSource, run, comparisonWindow])
  const proof = caseProof ?? ordinaryProof
  const extended = !run && playback.viewSource.scene.duration !== lesson.scene.duration
  const trial = !selectedCase && !run && illustration === lesson
  const display = useMemo(() => presentScene(reviewing ? viewSource : lesson, proof, trial), [reviewing, viewSource, lesson, proof, trial])
  const { simulation, basis, totalThrough } = display
  const visibleScene = useMemo(() => displayLesson(display.lesson), [display.lesson])
  const departures = useMemo(() => display.departures?.map(mark => ({
    ...mark, label: visibleLesson.scene.landmarks.find(visible => visible.id === mark.id)?.label ?? mark.label,
  })), [display.departures, visibleLesson.scene.landmarks])
  const shown = basis === 'absolute' || basis === 'relative' || basis === 'trial'
  const relative = basis === 'relative'
  const referenceActorId = relative && proof.kind === 'relative' ? proof.referenceActorId : undefined
  const reference = visibleLesson.scene.actors.find(actor => actor.id === referenceActorId)?.name
  const canSeekProof = basis === 'absolute' || relative
  const inferred = disclosed && !selectedCase && !trial && (proof.kind === 'absolute' || proof.kind === 'relative')
    ? proof.inferred : undefined
  const relativeData = useMemo(() => referenceActorId ? relativeSource(lesson,referenceActorId) : undefined, [lesson,referenceActorId])
  const canChooseReadings = !selectedCase && !trial && (!!totalThrough || offersReadingChoice(lesson, proof, relativeData))
  const hasUnresolvedEvents = !shown && basis !== 'inconsistent' && !!lesson.eventFacts?.length
  const stated = useMemo(() => canChooseReadings || hasUnresolvedEvents
    ? statedReadings(visibleLesson, simulation, run, shown, relativeData) : undefined,
    [canChooseReadings, hasUnresolvedEvents, visibleLesson, simulation, run, shown, relativeData])
  const givens = measured && !hasUnresolvedEvents ? undefined : stated
  const readingSwitch = canChooseReadings && <ReadingChoice measured={measured}
    change={value => setReadingChoice({lesson, proofOpen, measured:value})}/>
  const events = useMemo(() => relative ? stated?.events ?? [] : (totalThrough ? stated : givens)?.events ?? simulation.events, [relative, simulation, givens, totalThrough, stated])
  const [eventChoice, setEventChoice] = useState<{lesson:Lesson; enabled:boolean}>()
  const guidedStep = automatic.visible?.mode === 'proof' && automatic.visible.method === 'steps' && !automatic.visible.answerVisible
    ? automatic.visible.step : undefined
  const canShowMoments = !selectedCase && canSeekProof && !givens && lesson.question.kind !== 'custom'
  const showMoments = canShowMoments && (eventChoice?.lesson === lesson ? eventChoice.enabled
    : !!disclosed || guidedStep !== undefined || (canChooseReadings && measured))
  const timelineMoments = useMemo(() => {
    if (!showMoments) return []
    const result = automatic.getResult()
    return result.status === 'solved' ? proofMoments(result, guidedStep).filter(moment => moment.workRun === run) : []
  }, [showMoments, automatic.getResult, guidedStep, run])
  const statedEventIds = useMemo(() => new Set(
    (stated?.events ?? statedStageEvents(lesson, simulation, shown)).map(event => event.id)
  ), [stated, lesson, simulation, shown])
  const notebookEvents = useMemo(() => basis === 'absolute'
    ? simulation.events.filter(event => event.time.cmp(lesson.scene.duration) <= 0) : undefined, [basis, simulation, lesson.scene.duration])
  const analysisHeading = useRef<HTMLHeadingElement>(null)
  const proofEntry = useRef<'whole'|'steps'|'notes'>('whole')
  const workspace = useRef<HTMLDivElement>(null)
  const autoMoment = reading?.method === 'steps' ? reading.result.steps[reading.step] : undefined
  const scrollToMoment = useRef(false)
  const followStep = useEffectEvent((moment?:ProofMoment) => {
    if (moment && (canSeekProof || moment.workRun)) {
      scrollToMoment.current = false
      if (moment.workRun && questionRun) setRunChoice({question:questionRun, selected:moment.workRun})
      playback.replay(moment)
    } else playback.reset()
  })
  useLayoutEffect(() => {
    if (autoMoment) followStep(autoMoment.moment)
  }, [autoMoment])
  function returnToProof() {
    analysisHeading.current?.focus({preventScroll:true})
    workspace.current?.scrollIntoView({block:'start'})
  }
  function openOwnWork(reading?: NotebookReading) {
    timeline.current?.seek(store.get().time)
    setNotePresentation(reading)
    setPane('notes')
    requestAnimationFrame(() => {
      const target = inspector.current?.querySelector<HTMLElement>('.wb-notebook-prompt, [data-note-entry]')
      target?.focus({preventScroll:true})
      inspector.current?.scrollIntoView({block:'start'})
    })
  }
  function openAnalysis(method?: 'steps'|'whole') {
    proofEntry.current = method ?? 'notes'
    setExpanded(false)
    if (hasGraph && !selectedCase) {
      preProofView.current = stageView
      setStageView('graph')
    }
    setEditingLesson(undefined)
    timeline.current?.seek(store.get().time)
    if (method === 'steps') {
      setRequestedCase(undefined)
      playback.reset()
    }
    automatic.reveal(true, method)
    requestAnimationFrame(returnToProof)
  }
  function projectSceneFromProof() {
    const stage = stageRef.current?.getBoundingClientRect()
    const reader = analysisHeading.current?.closest('section')?.getBoundingClientRect()
    if (reading?.wide || (stage && reader && stage.left < reader.right && reader.left < stage.right)) {
      sceneShortcut.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null
      returnScroll.current = window.scrollY
      setExpanded(true)
    }
  }
  function showCase(evidence: ProvenCase, focusScene = false) {
    playback.reset()
    setIllustration(undefined)
    selectPlate(lastPlate.current)
    setRequestedCase({source:lesson,evidence})
    if (!focusScene) return
    projectSceneFromProof()
    requestAnimationFrame(() => {
      stageRef.current?.querySelector<HTMLElement>('[data-case-picker]')?.focus({preventScroll:true})
      stageRef.current?.scrollIntoView({block:'start'})
    })
  }
  function leaveProof(notes = false, releaseCase = false) {
    if (releaseCase) {
      setRequestedCase(undefined)
      playback.reset()
      setExpanded(false)
    }
    if (preProofView.current) {
      if (!selectedCase || releaseCase) setStageView(preProofView.current)
      preProofView.current = undefined
    }
    if (releaseCase) automatic.hide()
    else automatic.fold()
    const destination = notes || proofEntry.current === 'notes' ? 'notes' : 'statement'
    setReadingStatement(destination === 'statement')
    setPane(destination)
    requestAnimationFrame(() => {
      const selector = notes ? (workspace.current?.querySelector('[data-note-entry]') ? '[data-note-entry]' : '.notebook-heading button') : destination === 'notes' ? '[data-notebook-proof]' : `[data-open-proof="${proofEntry.current}"]`
      const controls = workspace.current?.querySelectorAll<HTMLButtonElement>(selector)
      const target = controls && Array.from(controls).find(button => button.getClientRects().length)
      if (destination === 'statement') inspector.current?.scrollIntoView({block:'nearest'})
      target?.focus()
    })
  }
  const modeButton = useRef<HTMLButtonElement>(null)
  const [editingLesson, setEditingLesson] = useState<Lesson>()
  const canEditMarks = !selectedCase && shown && lesson.scene.landmarks.length > 0 && !isCyclic(lesson.scene.environment) && !isAccumulation(lesson.scene.environment)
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
      const actor = visibleScene.scene.actors.find(a => a.id === event.actorId)
      if (!actor) continue
      const stageIndex = actor.stages.findIndex(s => s.id === event.stageId)
      const rate = simulation.stateAt(event.time).actors.find(a => a.id === actor.id)?.rate
      const action = stageIndex === 0 && rate && rate.cmp(0) !== 0 && (!display.lesson.scene.repeatRoute || event.time.cmp(0) === 0) ? tr('Старт', 'Start') : tr('Этап {{0}}', 'Stage {{0}}', stageIndex + 1)
      labels.set(event.id, action + ' · ' + actor.name)
    }
    return {eventLabel: (event: SceneEvent) => stated?.eventLabels.get(event.id) ?? labels.get(event.id) ?? tr('Начало этапа', 'Stage start')}
  }, [events, simulation, visibleScene.scene.actors, stated])
  const previousStore = useRef(store)
  const previousRun = useRef(run)
  useLayoutEffect(() => {
    if (previousStore.current !== store) {
      let time = previousStore.current.get().time
      if (previousRun.current !== run) {
        if (previousRun.current) runTimes.current.set(previousRun.current, time.toString())
        time = q(pendingNotebookTime.current ?? (run && runTimes.current.get(run)) ?? '0')
        pendingNotebookTime.current = undefined
        previousRun.current = run
      }
      timeline.current?.seek(time.cmp(simulation.duration) > 0 ? simulation.duration : time)
      previousStore.current = store
    }
    if (paused || editing) timeline.current?.seek(store.get().time)
    if (paused || !canEditMarks) setEditingLesson(undefined)
  }, [paused, editing, canEditMarks, simulation.duration, store, run])
  useLayoutEffect(() => {
    if (!playback.moment) return
    const target = playback.takePending()
    if (!target) return
    if (canSeekProof) {
      timeline.current?.seek(target.minutes)
      const stage = stageRef.current
      const bounds = stage?.getBoundingClientRect()
      if (scrollToMoment.current && bounds && (bounds.bottom < window.innerHeight / 4 || bounds.top > window.innerHeight * 3 / 4)) {
        stage?.scrollIntoView({block: 'start'})
      }
    } else {
      playback.reset()
      notify(tr('Для этого момента не удалось определить положение участников по условию.', 'The givens do not determine the participants’ positions at this time.'))
    }
  }, [playback, canSeekProof, store, notify])
  const time = () => store.get().time.toString()
  const seek = useCallback((at: string | number | Rational) => timeline.current?.seek(at), [])
  function replayProof(moment: ProofMoment) {
    setRequestedCase(undefined)
    scrollToMoment.current = true
    if (run && moment.workRun) setSelectedRun(moment.workRun)
    playback.replay(moment)
  }
  function seekBookmark(at: string, targetRun?: WorkRun) {
    if (targetRun && targetRun !== run) {
      if (!lesson.workComparison) return
      playback.reset()
      pendingNotebookTime.current = at
      setSelectedRun(targetRun)
    } else seek(at)
  }
  useLayoutEffect(() => {
    if (!reviewing) return
    timeline.current?.seek(reviewing.time)
    inspector.current?.querySelector<HTMLElement>('.mv-review h3')?.focus()
  }, [reviewing, store])

  function openObservation(step:NotebookStep) {
    const observation = step.observation
    if (!observation) return
    setReviewId(step.id)
    if (selectedCase) playback.reset()
    setRequestedCase(undefined)
    setExpanded(false)
    setPane(observation.view)
    if (observation.basis !== 'trial') setIllustration(undefined)
    if (observation.workRun && questionRun) setSelectedRun(observation.workRun)
  }
  function returnToObservation() {
    setReviewId(undefined)
    setPane('notes')
    requestAnimationFrame(() => {
      const controls = inspector.current?.querySelectorAll<HTMLButtonElement>('[data-review-observation]')
      const origin = controls && Array.from(controls).find(button => button.dataset.reviewObservation === reviewId && button.getClientRects().length)
      origin?.focus()
    })
  }

  function openPrediction(seed: PredictionSeed) {
    const existing = doc.notes.find(step => step.kind === 'graph' && step.graph.prediction &&
      JSON.stringify(step.graph.prediction.quantity) === JSON.stringify(seed.quantity))
    const step = existing ?? newPrediction(seed)
    if (!existing) changeNotes([...doc.notes, step])
    automatic.fold()
    playback.reset()
    timeline.current?.seek(store.get().time)
    setIllustration(undefined)
    setReadingChoice(undefined)
    if (hasGraph) setStageView('graph')
    setReviewId(undefined)
    setNotePresentation(undefined)
    setPane('notes')
    requestAnimationFrame(() => {
      const editor = inspector.current?.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(step.id)}"] .notebook-prediction`)
      editor?.focus({preventScroll:true})
      editor?.scrollIntoView({block:'start'})
    })
  }
  const record: NonNullable<ViewsProps['onRecord']> = reading => {
    const actor = visibleScene.scene.actors.find(a => a.id === reading.actorId)?.name
    const train = isMeasuredTrain(lesson.scene.environment, lesson.scene.actors.find(a => a.id === reading.actorId))
    const quantity = {
      position: train ? tr('правый конец поезда', 'right end of the train') : tr('координата', 'position'),
      leftEnd: tr('левый конец поезда', 'left end of the train'),
      distance: tr('путь', 'distance traveled'),
      rate: tr('темп', 'rate'),
      stock: tr('количество', 'quantity'),
    }[reading.quantity]
    const frameLabel = selectedCase ? tr('При {{0}}. ', 'For {{0}}. ', selectedCase.evidence.label)
      : run ? tr('Опыт «{{0}}». ', 'Trial “{{0}}”. ', workRunLabel(visibleLesson, run))
      : reference ? tr('Относительно участника «{{0}}». ', 'Relative to “{{0}}”. ', reference)
      : trial ? tr('Пробная подстановка. ', 'Trial values. ') : ''
    const text = frameLabel + (actor ? actor + ', ' : '') + tr('{{0}} в {{1}} мин — {{2}} {{3}}', '{{0}} at {{1}} min — {{2}} {{3}}', quantity, reading.time, reading.value, reading.unit)
    const anchor = !selectedCase && q(reading.time).cmp(run ? simulation.duration : lesson.scene.duration) <= 0 ? { at: reading.time, ...(run && {workRun:run}) } : {}
    const observationBasis = totalThrough && reading.quantity === 'stock' ? 'absolute' : basis
    if (observationBasis !== 'absolute' && observationBasis !== 'relative' && observationBasis !== 'trial') return
    const units = sceneUnits(lesson.scene)
    const observation = {view:reading.view, metric:reading.quantity, time:reading.time, value:reading.value,
      environment:lesson.scene.environment, unit:reading.quantity === 'rate' ? units.rate : units.quantity, basis:observationBasis,
      ...(reading.actorId && {actorId:reading.actorId, actorName:actor}),
      ...(referenceActorId && {referenceActorId}), ...(run && {workRun:run})}
    changeNotes([...doc.notes, { id: crypto.randomUUID(), ...anchor, text, ...(!selectedCase && {observation}) }])
    notify(tr('Наблюдение записано в решение', 'Observation added to your solution'))
  }
  const custom = doc.statementOverride !== undefined || ('statement' in doc && doc.statement !== undefined)
  const entry = lesson.question.kind === 'custom' ? <div className="cp-entry-actions">
    <button type="button" className="wb-primary" onClick={() => openOwnWork()}><Icon name="notes"/>{tr('Открыть своё решение', 'Open my solution')}</button>
    {doc.notes.length > 0 && <>
      <button type="button" className="wb-text" onClick={() => openOwnWork({mode:'whole'})}>{tr('Показать классу', 'Present to class')}</button>
      <button type="button" className="wb-text" aria-label={tr('Показать своё решение по шагам', 'Present your solution step by step')}
        onClick={() => openOwnWork({mode:'steps'})}>{tr('По шагам', 'Step by step')}</button>
    </>}
  </div> : <div className="cp-entry-actions"><button type="button" className="wb-primary" data-open-proof="whole" onClick={() => openAnalysis('whole')}><Icon name="bulb"/>{tr('Разобрать задачу', 'Show solution')}</button>
    <button type="button" className="wb-text" data-open-proof="steps" onClick={() => openAnalysis('steps')}>{tr('По шагам', 'Step by step')}</button></div>
  const proofOnScreen = expanded ? undefined : reading
  const graphOnWorkbench = graphOnStage && !expanded && !reading
  const graphBesideStatement = graphOnWorkbench && pane === 'statement'
  const condition = graphOnStage && resolveStatement(doc)
  const graphPrompt = condition && (condition.mode === 'automatic' ? generateStatementQuestion(lesson) : !graphOnWorkbench && condition.text)
  function projectGraph(source: HTMLButtonElement) {
    preProjectionView.current = stageView
    sceneShortcut.current = source
    returnScroll.current = window.scrollY
    setEditingLesson(undefined)
    setStageView('graph')
    setExpanded(true)
  }
  const toolPane = pane !== 'statement' && !reading
  const caseControls = selectedCase && <CaseSceneControls selected={selectedCase}
    choices={reading?.method === 'steps' ? [selectedCase] : caseOptions} select={showCase}
    close={() => { proofEntry.current = 'whole'; setWideTool(false); leaveProof(false,true) }}
    source={lesson} replay={playback.replay}/>
  const returnLabel = pane === 'notes' ? tr('К решению', 'Back to solution') : pane === 'graph' ? tr('К графику', 'Back to graph') : tr('К таблице', 'Back to table')
  const toolOnly = toolPane && wideTool && !expanded
  useEffect(() => {
    if ((!expanded && !toolOnly) || paused) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return
      if (expanded) collapseStage()
      else restoreToolWidth()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [expanded, toolOnly, paused, collapseStage, restoreToolWidth])
  function toggleToolWidth() {
    if (wideTool) return restoreToolWidth()
    toolScroll.current = window.scrollY
    setWideTool(true)
    requestAnimationFrame(() => {
      toolWidthButton.current?.focus({preventScroll:true})
      inspector.current?.scrollIntoView({block:'start'})
    })
  }
  const toolWidthLabel = wideTool ? tr('Показать вместе со сценой', 'Show alongside the scene')
    : pane === 'graph' ? tr('Развернуть график', 'Expand graph')
    : pane === 'table' ? tr('Развернуть таблицу', 'Expand table') : tr('Развернуть своё решение', 'Expand my solution')
  const sceneAction = expanded && reading ? tr('К разбору', 'Back to the worked solution') : expanded ? toolPane ? returnLabel : tr('Свернуть сцену', 'Collapse scene') : graphOnStage ? tr('Развернуть график условия', 'Expand the given graph') : tr('Развернуть сцену', 'Expand scene')
  const runSwitch = run && <div className="wc-runs" role="group" aria-label={tr('Выбрать опыт', 'Choose a trial')}><strong>{tr('Опыт', 'Trial')}</strong>
        {workRunChoices.map(value => <button type="button" key={value} aria-pressed={run === value} onClick={() => {
          if (value !== run) { playback.reset(); setSelectedRun(value) }
        }}>{workRunLabel(visibleLesson, value)}</button>)}
      </div>
  const controlsFirst = !graphOnStage && (transportLayout === 'phone' ||
    (transportLayout === 'shortDesktop' && isCyclic(lesson.scene.environment) && !expanded))
  const transport = <div key="transport" className="wb-transport" hidden={editing}><Timeline graphTimeControl={graphOnStage} {...eventPresentation} ref={timeline} simulation={simulation} onTime={store.set} events={events}
    stageOrigin={event => statedEventIds.has(event.id) ? tr('Из условия', 'Given in the problem') : trial ? tr('Пробная сцена', 'Trial scene') : tr('По расчёту', 'Calculated')}
    proofMoments={timelineMoments} onMoment={replayProof}
    eventChoice={canShowMoments && <><label className="mt-event-choice"><input type="checkbox" checked={showMoments}
      onChange={e => setEventChoice({lesson,enabled:e.target.checked})}/>{tr('События из разбора', 'Events from the worked solution')}</label>
      {showMoments && !timelineMoments.length && <p>{tr('В разборе пока нет событий для показа на шкале.', 'The worked solution has no events to show on the timeline.')}</p>}</>}/></div>
  const sceneMoment = canSeekProof && !givens && (reading || showMoments) ? playback.moment : undefined
  const picture = <Fragment key="picture">
    {graphOnStage ? <div className="wb-projected-graph">
      {graphPrompt && <p className="wb-graph-question">{graphPrompt}</p>}
      <GivenMotionFigures lesson={visibleLesson} cursor={(axis, intervals, name) => <ProjectedGraphCursor axis={axis} store={store}
        intervals={intervals} name={name} duration={simulation.duration} cueTime={sceneMoment?.minutes}
        seek={seek} step={(direction,bounds) => timeline.current?.stepBy(direction,bounds)}/>}/>
    </div> : totalThrough && measured ? <WorkTotalReading store={store} unit={lesson.scene.unit}/> : shown && <>
      {trial && <IllustrationNotice lesson={visibleLesson} simulation={simulation}/>}
      <SceneFrame trialActorId={'firstId' in lesson.question ? lesson.question.firstId :
        'actorId' in lesson.question ? lesson.question.actorId : undefined}
        projected={expanded} departures={departures} givens={givens} relative={relative} proofMoment={sceneMoment}
        lesson={visibleScene} simulation={simulation} store={store} schematic={stageView === 'schematic'} onSelectActor={editActor}
        landmarkEdit={editing ? {authoredLesson: lesson, apply: changeLesson, close: closeLandmarks} : undefined}/>
      {!relative && simulation.unreached.length > 0 && <details className="wb-unreached"><summary>{tr('Некоторые этапы не начались', 'Some stages haven’t started')}</summary>
        <ul>{visibleLesson.scene.actors.flatMap(a => a.stages.flatMap((s,i) => simulation.unreached.includes(s.id) ?
          [<li key={s.id}><button className="wb-text" onClick={() => editActor(a.id)}>{tr('{{0}} · этап {{1}}', '{{0}} · Stage {{1}}', a.name, i + 1)}</button></li>] : []))}</ul>
      </details>}
    </>}
    {extended && <div className="wb-proof-window" role="status"><span>{tr('Для разбора шкала продлена до {{0}} мин.', 'The timeline is extended to {{0}} min for the worked solution.', simulation.duration.toString())}</span>
      <button type="button" className="wb-text" onClick={playback.reset}>{tr('Вернуть шкалу урока', 'Restore lesson timeline')}</button></div>}
  </Fragment>
  return <div ref={workspace} className={'wb-workspace' + (toolPane && !expanded ? ' wb-tools-open' : '') + (expanded ? ' wb-expanded' : '') + (readingStatement ? ' wb-reading-statement' : '') + (proofOnScreen ? ' cp-open' : '') + (toolOnly ? ' wb-tool-only' : '') + (proofOnScreen?.wide ? ' cp-wide' : '')}>
    {!reading && !expanded && !toolOnly && <div className="cp-mobile-entry">{pane === 'statement' && !readingStatement ? entry :
      <div className="cp-entry-actions"><button type="button" className="wb-secondary" onClick={() => {
        inspector.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({preventScroll:true})
        inspector.current?.scrollIntoView({block:'start'})
      }}><Icon name={pane}/>{pane === 'statement' ? tr('Перейти к условию', 'Go to the problem') : pane === 'graph' ? tr('Перейти к графику', 'Go to graph') : pane === 'table' ? tr('Перейти к таблице', 'Go to table') : tr('Перейти к своему решению', 'Go to my solution')}</button></div>}</div>}
    {reading && <ClassroomProof hidden={expanded} reading={reading} read={update => {
      if (selectedCase && update.method === 'steps' && (update.step ?? reading?.step) !== selectedCase.index) {
        setRequestedCase(undefined)
        playback.reset()
      }
      automatic.read(update)
    }} headingRef={analysisHeading} duration={lesson.scene.duration}
      custom={custom} selectedCase={selectedCase?.evidence} canShowCase={value => caseOptions.some(option => option.evidence === value)} onShowCase={evidence => showCase(evidence,true)}
      closeLabel={proofEntry.current === 'notes' ? tr('Вернуться к своему решению', 'Back to my solution') : tr('Вернуться к условию', 'Back to the problem')}
      onClose={() => leaveProof()} onNotes={() => leaveProof(true)} onSeekMoment={canSeekProof || run ? moment => {
        projectSceneFromProof()
        replayProof(moment)
      } : undefined}/>}
    <section ref={stageRef} hidden={toolOnly} className="wb-card wb-stage" data-scene-basis={selectedCase ? 'case' : basis} aria-label={tr('Сцена и шкала времени', 'Scene and timeline')}>
      <header className="wb-stage-header"><div className="wb-section-title"><span className="wb-heading-icon"><Icon name={graphOnWorkbench ? 'graph' : 'compass'} size={21}/></span><h2>{graphOnWorkbench ? tr('График условия', 'Given graph') : tr('Сцена', 'Scene')}</h2></div>
        <div className="wb-stage-tools">
          {canEditMarks && !reading && !graphOnStage && <button className="mp-landmark-mode" ref={modeButton} type="button" aria-label={tr('Редактировать отметки', 'Edit landmarks')}
            title={tr('Редактировать отметки', 'Edit landmarks')} aria-pressed={editing} onClick={() => setEditingLesson(editing ? undefined : lesson)}>
            <Icon name="edit" size={16}/>{tr('Отметки', 'Landmarks')}</button>}
          {graphOnWorkbench ? <button ref={graphSwitch} type="button" className="wb-secondary" onClick={() => {
            selectPlate(lastPlate.current)
            requestAnimationFrame(() => graphSwitch.current?.focus({preventScroll:true}))
          }}>
            <Icon name="compass" size={17}/>{tr('К сцене', 'Back to scene')}
          </button> : <div className="wb-toggle" aria-label={tr('Вид сцены', 'Scene view')}>
            <button type="button" aria-pressed={stageView !== 'schematic' && !graphOnStage} onClick={() => selectPlate('illustration')}><Icon name="landscape"/>{tr('Иллюстрация', 'Illustration')}</button>
            <button type="button" aria-pressed={stageView === 'schematic'} onClick={() => selectPlate('schematic')}><Icon name="diagram"/>{tr('Схема', 'Diagram')}</button>
            {hasGraph && !selectedCase && <button ref={graphSwitch} type="button" aria-pressed={graphOnStage} onClick={() => {
              setEditingLesson(undefined)
              setStageView('graph')
              requestAnimationFrame(() => graphSwitch.current?.focus({preventScroll:true}))
            }}><Icon name="graph"/>{tr('График условия', 'Given graph')}</button>}
          </div>}
          <button ref={expandButton} type="button" className={expanded && (reading || toolPane) ? 'wb-secondary' : 'wb-icon'}
            aria-label={sceneAction} title={sceneAction} onClick={event => {
              if (expanded) collapseStage()
              else {
                sceneShortcut.current = event.currentTarget
                returnScroll.current = window.scrollY
                setExpanded(true)
              }
            }}>
            <Icon name={expanded ? 'collapse' : 'expand'}/>{expanded && (reading || toolPane) && sceneAction}</button>
        </div>
      </header>
      {!toolOnly && runSwitch}
      {!toolOnly && caseControls}
      {!selectedCase && !graphOnStage && <SceneBasis readingChoice={(!reviewing || relative) && readingSwitch} lesson={lesson} proof={proof} trial={trial} toggle={() => { playback.reset(); setIllustration(trial ? undefined : lesson) }}/>}
      {controlsFirst ? [transport, picture] : [picture, transport]}
    </section>
    <section ref={inspector} hidden={expanded || !!reading} className="wb-card wb-inspector" aria-label={tr('Инструменты урока', 'Lesson tools')}>
      <div className="wb-pane-navigation">
        <nav className="wb-pane-nav" aria-label={tr('Разделы урока', 'Lesson views')}>
          {(Object.keys(panes) as Pane[]).map(p => <button key={p} type="button" aria-pressed={p === pane} onClick={() => {
            setReviewId(undefined)
            if (p === 'statement') {
              setWideTool(false)
              setReadingStatement(true)
            }
            setPane(p)
          }}><Icon name={p} size={18}/>{panes[p]}</button>)}
        </nav>
        {toolPane && <div className="wb-tool-width">
          <button type="button" className="wb-text wb-to-stage" onClick={event => {
            sceneShortcut.current = event.currentTarget
            returnScroll.current = window.scrollY
            setExpanded(true)
          }}><Icon name="compass" size={18}/>{graphOnStage ? tr('К графику условия', 'Go to the given graph') : tr('К сцене', 'Back to scene')}</button>
          <button type="button" ref={toolWidthButton} className="wb-text" aria-pressed={wideTool}
          onClick={toggleToolWidth}><Icon name={wideTool ? 'collapse' : 'expand'}/>{toolWidthLabel}</button></div>}
      </div>
      {pane === 'statement' && !reading && <>
        <div className="wb-analysis-entry">{entry}</div>
        <Statement doc={doc} edit={editStatement} variants={openVariants} graphProjected={graphBesideStatement} projectGraph={hasGraph && !selectedCase ? projectGraph : undefined}/>
      </>}
      {toolOnly && <>{caseControls}{runSwitch}</>}
      {(pane === 'graph' || pane === 'table') && <div className="wb-view">
        {(toolOnly || graphOnStage) && (!reviewing || relative) && readingSwitch}
        {trial && <p className="wb-reading-basis">{tr('Измерения при пробной подстановке', 'Measurements with trial values')}</p>}
        {reference && <p className="wb-reading-basis">{tr('В системе отсчёта участника «{{0}}»', 'In the frame of reference of “{{0}}”', reference)}</p>}
        {totalThrough && <p className="wb-reading-basis">
          {totalThrough.cmp(simulation.duration) < 0
            ? tr('Данных достаточно для расчёта общей работы до {{0}} мин включительно.', 'Combined output can be calculated through {{0}} min.', pausedReading(totalThrough))
            : tr('Данных достаточно для расчёта общей работы.', 'Combined output can be calculated.')}</p>}
        <LinkedView totalThrough={totalThrough} showMeasurements={totalThrough ? measured : shown && !givens} stated={stated} mode={pane} lesson={selectedCase || relative || run ? visibleScene : visibleLesson} simulation={simulation}
          comparison={reviewing ? {snapshot:reviewing,stepNumber:reviewIndex + 1,basis,run,back:returnToObservation} : undefined}
          store={store} onSeek={seek} onStep={dir => timeline.current?.stepBy(dir)} onRecord={record} referenceActorId={referenceActorId} seedMeasurements={!trial}
          onPredict={!selectedCase && !reviewing && !run && !relative && !lesson.scene.repeatRoute ? openPrediction : undefined}
          onEditGraph={!selectedCase && !relative && !isCyclic(lesson.scene.environment) && !isAccumulation(lesson.scene.environment) ? choice => {
            seek(store.get().time)
            setGraphEditor(choice)
          } : undefined}
          onObservationsChange={selectedCase || relative || run ? undefined : changeObservations}/>
        {relative && <details className="wb-absolute-readings"><summary>{tr('Данные в неподвижной системе отсчёта', 'Givens in the fixed frame of reference')}</summary>
          <ObservationEditor lesson={visibleLesson} mode={pane} onChange={changeObservations}/>
        </details>}
      </div>}
      <div hidden={pane !== 'notes'}>
        {pane === 'notes' && <CustomQuestionPrompt doc={doc}/>}
        <Notebook presentation={notePresentation} onPresentationChange={setNotePresentation} lesson={run ? {...lesson,scene:{...lesson.scene,duration:simulation.duration.toString()}} : lesson} notes={doc.notes} update={changeNotes} currentTime={time} seek={seekBookmark} openObservation={openObservation} run={run}
        events={selectedCase || run ? undefined : notebookEvents} automatic={automatic} openProof={() => openAnalysis()} reading={!!reading}
        loadComparison={graph => selectedCase ? undefined : comparePrediction(graph, lesson, proof)} custom={custom}/></div>
    </section>
    {graphEditor && <GraphStageEditor lesson={lesson} initial={graphEditor} close={() => setGraphEditor(undefined)}
      apply={next => {changeLesson(next,tr('График движения сохранён', 'Motion graph saved')); setGraphEditor(undefined)}}
      openSource={source => {setGraphEditor(undefined); editSource(source)}}/>}
    {!expanded && !toolOnly && lesson.parameters.length > 0 && <section className="wb-card wb-quantities" aria-label={tr('Величины задачи', 'Problem quantities')}>
      <div className="wb-pane-title"><h2>{tr('Величины задачи', 'Problem quantities')}</h2>
        <button type="button" className="wb-text" onClick={() => editValues()}><Icon name="sliders" size={15}/>{tr('Изменить', 'Edit')}</button>
      </div>
      <div className="wb-quantity-grid">{visibleLesson.parameters.map(p => <button key={p.id} onClick={() => editValues(p.id)} className="wb-quantity">
        <span>{quantityCardLabel(visibleLesson, p)}</span><strong className={p.given ? '' : 'wb-unknown'}>{p.given ?
          <>{p.value}<small>{displayUnit(p.unit, appLocale())}</small></> :
            inferred && Object.hasOwn(inferred, p.id) ? <>{inferred[p.id]}<small>{tr('{{0}} · вычислено', '{{0}} · calculated', displayUnit(p.unit, appLocale()))}</small></> : tr('Неизвестно', 'Unknown')}</strong>
      </button>)}</div>
    </section>}

  </div>
}
