import { tr } from '../i18n/messages'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { isAccumulation, isLinearRoute, minutesPerPeriod } from '../domain/model'
import type { Actor, Environment, Landmark, Lesson, Scalar } from '../domain/model'
import type { StatementSource } from '../content/statementBindings'
import { displayLesson, restoreLessonWording } from '../content/builtinLocale'
import { LessonStorageError } from '../library/storage'
import { storageErrorMessage } from '../library/storageMessages'
import { compileScene } from '../domain/simulation'
import { displayUnit, sceneUnits } from '../domain/units'
import { describeDomainError, DomainError, validateLesson } from '../domain/validation'
import { Choice, FieldIssueContext, QuantityContext, ScalarField, TextField, UnitField } from './Fields'
import { ActorPlan, createActor, participantHeading } from './ActorPlan'
import { EnvironmentPicker } from './EnvironmentPicker'
import { newWorkComparison, WorkComparisonEditor } from './WorkComparisonEditor'
import { EventFactFields } from './EventFactFields'
import { SceneData } from './SceneData'
import { PreparationPreview } from './PreparationPreview'
import { addStandardClock, ClockStartField } from './ClockFields'
import { environmentLabels, landmarkAppearanceLabels, newId } from './labels'
import { GraphStageEditor, type GraphChoice } from '../graphAuthoring/GraphStageEditor'
import { projectGraphMotion } from '../domain/graphSegment'
import { QuestionFields } from './QuestionFields'
import { questionPrerequisiteForError } from './questionPrerequisites'
import { Dialog, Icon } from './ui'
import { ParameterDomainFields, RelationFields } from './RelationFields'

import { errorDestination, extentName, fieldErrorSummary, initialStockName, landmarkUses, parameterUses, sectionLabel, sections, type Destination, type Section } from './authoringNavigation'
import './authoring.css'

const headings: Record<Section, readonly [string, string]> = {
  Сцена: ['План урока', 'Lesson plan'],
  Участники: ['Участники и этапы', 'Participants and stages'],
  Отметки: ['Отметки на маршруте', 'Route landmarks'],
  Величины: ['Величины задачи', 'Problem quantities'],
  Равенства: ['Равенства задачи', 'Problem equations'],
  Вопрос: ['Вопрос задачи', 'Problem question'],
}
const sectionIcons = ['landscape','compass','diagram','sliders','layers','bulb'] as const
const defaults: Record<Environment, [string, 'hour' | 'minute', string]> = {
  road:['km','hour','30'], rail:['m','minute','1000'], river:['km','hour','30'], lake:['km','hour','30'],
  ring:['km','hour','1'], clock:['deg','minute','360'], work:['job','hour','1'], tank:['L','minute','60'],
}
const routeEnvironments = (Object.keys(environmentLabels) as Environment[]).filter(isLinearRoute)

export function blankLesson(): Lesson {
  return { id: newId('lesson'), title: tr('Новый урок', 'New lesson'), parameters: [],
    scene: { environment: 'road', unit: 'km', period: 'hour', extent: '30', duration: '120',
      landmarks: [], actors: [] }, question: {kind: 'custom', text: ''} }
}

export function Settings({ lesson, initialActor, initialSection, initialParameter, initialDestination, isNew, authoredStatement, onClose, onApply, children }: {
  lesson: Lesson; initialActor?: string; initialSection?: Section; initialParameter?: string; initialDestination?: Destination; isNew?: boolean; authoredStatement?: Omit<StatementSource, 'lesson'>; onClose: () => void; onApply: (value: Lesson) => void
  children?: ReactNode
}) {
  const [graphEdit,setGraphEdit] = useState<GraphChoice>()
  const [displayed] = useState(() => displayLesson(lesson))
  const [draft, setDraft] = useState(() => structuredClone(displayed))
  const beforeComparison = useRef<Lesson>(undefined)
  const [section, setSection] = useState<Section>(initialDestination?.section ?? (initialActor ? 'Участники' : initialSection ?? 'Сцена'))
  const [actorId, setActorId] = useState(initialDestination?.actor ?? initialActor ?? draft.scene.actors[0]?.id)
  const [unitNotice, setUnitNotice] = useState('')
  const [error, setError] = useState('')
  const [errorPath, setErrorPath] = useState<string>()
  const errorId = useId()
  const [parameterId, setParameterId] = useState(initialDestination?.parameter ?? initialParameter ?? draft.parameters[0]?.id)
  const [target, setTarget] = useState<Destination | undefined>(initialDestination ?? (initialParameter
    ? {section:'Величины', parameter:initialParameter, path:initialParameter + '.value'} : undefined))
  const [choosing, setChoosing] = useState(!!isNew)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [showSceneData, setShowSceneData] = useState(false)
  const [blockedLandmark, setBlockedLandmark] = useState<string>()
  const [targetFollowsExtent, setTargetFollowsExtent] = useState(!!isNew)
  const [focusedQuantity, setFocusedQuantity] = useState(!!initialParameter)
  const form = useRef<HTMLFormElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const editorRegion = useRef<HTMLDivElement>(null)
  const editorScroll = useRef(0)
  const pristineScale = useRef(!!isNew)
  const returnTo = useRef<Destination | undefined>(undefined)
  const currentParameter = draft.parameters.find(p => p.id === parameterId) ?? draft.parameters[0]
  function reportIncomplete(input: HTMLInputElement) {
    const path = input.closest<HTMLElement>('[data-field]')?.dataset.field
    setError(input.dataset.transient ?? '')
    setErrorPath(path)
    setPreviewOpen(false)
    setTarget({section, path})
  }
  function navigate(to: Destination, focus = true) {
    const incomplete = form.current?.querySelector<HTMLInputElement>('input[data-transient]:invalid')
    if (incomplete && section !== to.section) { reportIncomplete(incomplete); return }
    if (section !== to.section || previewOpen) {
      editorScroll.current = 0
      if (editorRegion.current) editorRegion.current.scrollTop = 0
    }
    setPreviewOpen(false)
    if (to.section !== 'Величины' || (to.path && !to.path.endsWith('.value'))) setFocusedQuantity(false)
    if (to.section !== 'Сцена') setChoosing(false)
    setSection(to.section)
    if (to.actor) setActorId(to.actor)
    if (to.parameter) {
      setShowSceneData(false)
      setParameterId(to.parameter)
    }
    setTarget(focus ? {...to} : undefined)
  }
  useLayoutEffect(() => {
    if (editorRegion.current) editorRegion.current.scrollTop = previewOpen ? 0 : editorScroll.current
  }, [previewOpen])
  useEffect(() => {
    if (!target || !body.current) return
    const field = target.path && Array.from((form.current ?? body.current).querySelectorAll<HTMLElement>('[data-field]')).find(node => node.dataset.field === target.path)
    if (!field) { body.current.querySelector<HTMLElement>('h3')?.focus(); return }
    let parent = field.closest('details')
    while (parent) { parent.open = true; parent = parent.parentElement?.closest('details') ?? null }
    const control = field.querySelector<HTMLElement>('.wb-formula input')
      ?? field.querySelector<HTMLElement>('.aw-formula-toggle')
      ?? field.querySelector<HTMLElement>('input, select, textarea, button')
      ?? field
    control.focus()
    const formulaIssue = field.querySelector<HTMLElement>(':scope > .wb-formula > .aw-field-issue')
    if (formulaIssue) formulaIssue.scrollIntoView({block:'nearest'})
    else field.scrollIntoView({block:'nearest'})
  }, [target])
  const scene = draft.scene
  const actor = scene.actors.find(a => a.id === actorId) ?? scene.actors[0]
  const units = sceneUnits(scene)
  const stock = ['work', 'tank'].includes(scene.environment)
  const blockedUses = blockedLandmark ? landmarkUses(draft, blockedLandmark) : []
  function update(edit: (next: Lesson) => void) {
    const next = structuredClone(draft)
    edit(next)
    if (next.scene.unit !== draft.scene.unit || next.parameters.some((p,i) => p.unit !== draft.parameters[i]?.unit) || unitNotice) {
      let message = ''
      try { validateLesson(next) } catch (err) { if (err instanceof DomainError && err.code === 'unit') message = describeDomainError(err) }
      setUnitNotice(message)
    }
    try { setDraft(projectGraphMotion(next)) }
    catch { setDraft(next) } // Incomplete draft fields stay editable until Apply.
    setError('')
    setErrorPath(undefined)
  }
  function editActor(edit: (a: Actor) => void) {
    update(next => edit(next.scene.actors.find(a => a.id === actor.id)!))
  }
  function scalar(path: string, label: string, value: Scalar, unit: string, set: (v: Scalar) => void) {
    return <ScalarField path={path} label={label} value={value} set={set} unit={unit} parameters={draft.parameters}/>
  }
  function environment(value: Environment, startPlan = false) {
    update(n => {
      if (pristineScale.current && !scene.actors.length && !scene.landmarks.length && !draft.parameters.length &&
          !draft.observations?.length && !draft.relations?.length && draft.question.kind === 'custom' && !draft.question.text) {
        const [unit, period, extent] = defaults[value]
        Object.assign(n.scene, {unit, period, extent})
      }
      if (n.scene.environment !== value) {
        delete n.scene.artwork
        for (const mark of n.scene.landmarks) delete mark.artwork
        for (const actor of n.scene.actors) {
          delete actor.artwork
          for (const stage of actor.stages) delete stage.artwork
        }
      }
      n.scene.environment = value
      if (!isAccumulation(value) && n.scene.period === 'day') n.scene.period = defaults[value][1]
      if (value !== 'road' && n.scene.repeatRoute) {
        delete n.scene.repeatRoute
        if (n.question.kind === 'arrival') delete n.question.answerQuantity
      }
      if (startPlan) {
        if (value === 'clock') {
          addStandardClock(n)
          const [hour, minute] = n.scene.actors
          n.question = {kind:'firstCoincidence', firstId:hour.id, secondId:minute.id, afterMinutes:'0'}
        } else {
          const first = createActor(value, 0)
          n.scene.actors.push(first)
          n.question = value === 'tank' || value === 'work' ? {kind:'stockTarget', target:n.scene.extent}
            : {kind:'position', actorId:first.id, minutes:'30'}
        }
      }
      if (value !== 'work') delete n.scene.finiteWork
      if (value !== 'tank' && value !== 'work') delete n.scene.independentStocks
      if (value !== 'river') n.scene.actors.forEach(a => delete a.current)
      if (value !== 'rail') n.scene.landmarks.forEach(mark => delete mark.role)
      if (value !== 'river' && value !== 'lake') { delete n.scene.current; n.scene.actors.forEach(a => a.stages.forEach(s => delete s.docked)) }
      if (value !== 'work' && value !== 'tank') delete n.scene.initialStock
    })
  }
  function locateError(error: unknown) {
    const prerequisite = error instanceof DomainError && questionPrerequisiteForError(draft, error)
    if (prerequisite) {
      navigate({section:'Вопрос', path:prerequisite.focusPath})
      return
    }
    const destination = errorDestination(error, draft)
    if (destination) {
      if (draft.workComparison) setTarget({...destination})
      else navigate(destination)
    }
    setErrorPath(destination?.path)
    setError(destination && error instanceof DomainError ? fieldErrorSummary(error, draft) : describeDomainError(error))
  }

  function submit() {
    if (choosing) {
      body.current?.querySelector<HTMLButtonElement>('.aw-subjects button')?.focus()
      return
    }
    const incomplete = form.current?.querySelector<HTMLInputElement>('input[data-transient]:invalid')
    if (incomplete) { reportIncomplete(incomplete); return }
    try {
      const next = projectGraphMotion(draft)
      compileScene(next)
      onApply(restoreLessonWording(lesson, displayed, next))
    } catch (err) {
      if (err instanceof LessonStorageError) {
        setErrorPath(undefined)
        setError(storageErrorMessage(err))
        return
      }
      locateError(err)
    }
  }
  const planActors = <ActorPlan draft={draft} actor={actor} select={setActorId} edit={editActor}
    openGraphQuestion={() => navigate({section:'Вопрос', path:'question.stageId'})} editGraph={choice => {
      try { compileScene(draft); setGraphEdit(choice) }
      catch (err) {setError(describeDomainError(err))}
    }}
    add={() => {
      const nextActor = createActor(scene.environment, scene.actors.length)
      update(n => n.scene.actors.push(nextActor))
      setActorId(nextActor.id)
      setTarget({section, path:nextActor.id + '.name'})
    }}
    remove={() => update(n => { n.scene.actors = n.scene.actors.filter(a => a.id !== actor?.id) })}
    focusField={path => setTarget({section, actor:actor?.id, path})}/>
  const questionFields = <QuestionFields draft={draft} selectedActorId={actor?.id} targetFollowsExtent={targetFollowsExtent}
    navigate={navigate} set={q => {
      if (q.kind !== 'stockTarget' || draft.question.kind !== 'stockTarget' || q.target !== draft.question.target)
        setTargetFollowsExtent(false)
      update(n => { n.question = q })
    }}/>
  const freshPlan = isNew && !choosing && section === 'Сцена'
  const pickingSubject = choosing && section === 'Сцена'
  const navSections = sections.filter(s => s !== 'Отметки' || !stock || scene.landmarks.length || section === s)
  const eventSettings = scene.environment === 'river' || (scene.environment === 'tank' && scene.independentStocks)
  const focusEquationField = (path: string) => navigate({section:'Равенства', path})
  const eventHeading = tr('Равенства и события', 'Equations and events')
  const navLabel = (s: Section) => {
    if (s === 'Сцена') return tr(...headings[s])
    return s === 'Равенства' && scene.environment === 'river' ? eventHeading : sectionLabel(s)
  }
  const preview = <PreparationPreview draft={draft} authored={authoredStatement}
    locate={locateError} navigate={navigate}/>
  function switchQuantityView(sceneData: boolean) {
    if (sceneData === showSceneData) return
    setShowSceneData(sceneData)
    if (body.current) body.current.scrollTop = 0
    if (editorRegion.current) editorRegion.current.scrollTop = 0
  }
  function startComparison(environment: 'tank'|'work') {
    const [unit,period,extent] = defaults[environment]
    beforeComparison.current = draft
    setDraft(newWorkComparison({...draft,scene:{...scene,environment,unit,period,extent}}))
    setChoosing(false)
  }
  if (draft.workComparison) return <WorkComparisonEditor lesson={draft} set={next => { setDraft(next); setError(''); setErrorPath(undefined) }}
    initialActor={initialActor} initialDestination={initialDestination} fresh={isNew} onClose={onClose} onApply={submit}
    error={error} issueDestination={error && errorPath ? target : undefined} preview={preview}
    onBack={beforeComparison.current ? () => {
      setDraft(beforeComparison.current!)
      beforeComparison.current = undefined
      setChoosing(true)
      setError('')
    } : undefined}>{children}</WorkComparisonEditor>
  return <Dialog wide title={isNew ? tr('Новый урок', 'New lesson') : tr('Настроить сцену', 'Scene settings')} onClose={onClose}>
    <QuantityContext.Provider value={{
      change:(id, value) => update(n => { n.parameters.find(p => p.id === id)!.value = value }),
      navigate:to => {
        const field = document.activeElement?.closest<HTMLElement>('[data-field]')
        const origin = field?.closest('.aw-side-question') ? 'Вопрос' : section
        returnTo.current = field?.dataset.field ? {section:origin, path:field.dataset.field,
          actor:actor?.id, parameter:section === 'Величины' ? parameterId : undefined} : undefined
        navigate(to)
      }, uses:id => parameterUses(draft, id),
    }}>
    <FieldIssueContext.Provider value={errorPath && error ? {path:errorPath,id:errorId,message:error} : undefined}>
    <form className={['aw-workbench', pickingSubject && 'aw-picking', focusedQuantity && 'aw-focus-quantity',
      freshPlan && 'aw-fresh', previewOpen && 'aw-reading'].filter(Boolean).join(' ')}
      ref={form} noValidate onSubmit={e => { e.preventDefault(); submit() }}>
      {!focusedQuantity && !pickingSubject && <nav className="aw-nav" aria-label={tr('Разделы настроек сцены', 'Scene settings sections')}>
        <div className="aw-nav-compact"><Choice label={tr('Раздел настройки', 'Settings section')} value={section}
          options={navSections.map(s => [s, navLabel(s)])}
          set={value => { returnTo.current = undefined; navigate({section:value as Section}, false) }}/></div>
        <div className="aw-nav-group">{navSections.map(s => <button type="button" key={s}
          aria-current={s === section ? 'page' : undefined}
          onClick={() => { returnTo.current = undefined; navigate({section:s}) }}><Icon name={sectionIcons[sections.indexOf(s)]}/>{navLabel(s)}</button>)}</div>
        <button type="button" className="wb-secondary aw-preview-toggle" aria-expanded={previewOpen}
          aria-label={previewOpen ? tr('К настройкам сцены', 'Back to scene settings') : undefined}
          onClick={() => {
            if (!previewOpen) editorScroll.current = editorRegion.current?.scrollTop ?? 0
            setPreviewOpen(!previewOpen)
          }}>
          <Icon name={previewOpen ? 'sliders' : 'statement'}/>
          {previewOpen ? <>
            <span className="aw-preview-return">{tr('К настройкам', 'Back to settings')}</span>
            <span className="aw-preview-return-short">{tr('Поля', 'Fields')}</span>
          </> : tr('Условие', 'Statement')}
        </button>
      </nav>}
      <div className="aw-editor-region" ref={editorRegion}>
      <div className="aw-body" key={section} ref={body}>
          {returnTo.current && <button type="button" className="aw-link" onClick={() => {
            const destination = returnTo.current!
            returnTo.current = undefined
            navigate(destination)
          }}>{tr('← Вернуться к полю', '← Back to field')}</button>}
        <h3 tabIndex={-1}>{pickingSubject ? tr('Где происходит действие?', 'Where does the lesson take place?') : focusedQuantity ? currentParameter?.label :
          section === 'Участники' ? participantHeading(scene.environment) : section === 'Сцена' ? environmentLabels[scene.environment] :
          section === 'Равенства' && scene.environment === 'river' ? eventHeading : tr(...headings[section])}</h3>
        {section === 'Сцена' && <>
          {pickingSubject ? <>
            <TextField path="lesson.title" label={tr('Название урока', 'Lesson title')} value={draft.title} set={v => update(n => { n.title = v })}/>
            <EnvironmentPicker compare={startComparison} choose={env => {
              if (body.current) body.current.scrollTop = 0
              if (editorRegion.current) editorRegion.current.scrollTop = 0
              environment(env, true)
              setChoosing(false)
              setTarget({section:'Сцена'})
            }}/>
          </> : <>
            <div className="wb-fields aw-basics">
              <TextField path="lesson.title" label={tr('Название урока', 'Lesson title')} value={draft.title} set={v => update(n => { n.title = v })}/>
              {scalar('extent', (scene.environment === 'tank' && scene.independentStocks ? tr('Общая вместимость ёмкостей', 'Total tank capacity') : extentName(scene)) + ', ' + displayUnit(units.quantity), scene.extent, units.quantity, v => {
                pristineScale.current = false
                update(n => {
                  n.scene.extent = v
                  if (targetFollowsExtent && n.question.kind === 'stockTarget') n.question.target = v
                })
              })}
              <ClockStartField lesson={draft} update={update}/>
              {scene.environment === 'road' && (scene.repeatRoute || (scene.actors.length === 1 &&
                scene.actors[0].stages.length === 2 && scene.landmarks.length > 0)) &&
                <label className="wb-check"><input type="checkbox" checked={!!scene.repeatRoute} onChange={e => {
                  const repeat = e.target.checked
                  update(n => {
                    if (repeat) n.scene.repeatRoute = {stopMarkId:n.scene.landmarks[0].id,returnMinutes:'1'}
                    else {
                      delete n.scene.repeatRoute
                      if (n.question.kind === 'arrival') delete n.question.answerQuantity
                    }
                  })
                }}/> {tr('Повторять движение вперёд и назад до заданной отметки', 'Repeat the outward and return legs until reaching a landmark')}</label>}
              {scene.repeatRoute && <>
                <Choice path="repeatRoute.stopMarkId" label={tr('Отметка, на которой заканчиваются повторы', 'Landmark that ends the repetitions')} value={scene.repeatRoute.stopMarkId}
                  options={scene.landmarks.map(m => [m.id,m.label])} set={id => update(n => {
                    n.scene.repeatRoute!.stopMarkId = id
                    if (n.question.kind === 'arrival' && n.question.answerQuantity === 'cycle') n.question.markId = id
                  })}/>
                {scalar('repeatRoute.returnMinutes',tr('Время на обратный путь, {{0}}', 'Time for the return leg, {{0}}', displayUnit('min')), scene.repeatRoute.returnMinutes, 'min',
                  value => update(n => { n.scene.repeatRoute!.returnMinutes = value }))}
              </>}
              {scene.environment === 'river' && scalar('current', tr('Скорость течения, ', 'Current speed, ') + displayUnit(units.rate), scene.current ?? '0', units.rate, v => update(n => { n.scene.current = v }))}
              {stock && !scene.independentStocks && scalar('initialStock', initialStockName(scene) + ', ' + displayUnit(units.quantity), scene.initialStock ?? '0', units.quantity, v => update(n => { n.scene.initialStock = v }))}
            </div>
            {freshPlan ? <section className="aw-plan-block"><h4>{participantHeading(scene.environment)}</h4>{planActors}</section> :
              scene.actors.length > 0 && <section className="aw-plan-block"><h4>{participantHeading(scene.environment)}</h4>
                <div className="aw-roster">{scene.actors.map(a => <button type="button" key={a.id}
                  onClick={() => navigate({section:'Участники', actor:a.id, path:a.id + '.name'})}>
                  <span><strong>{a.name}</strong><small>{tr('Этапов: {{0}}', a.stages.length === 1 ? '{{0}} stage' : '{{0}} stages', a.stages.length)}</small></span>
                  <Icon name="edit" size={18}/></button>)}</div>
              </section>}
            <details className="aw-details"><summary>{tr('Место действия, единицы и время показа', 'Setting, units, and playback time')}</summary>
              <div className="wb-fields">
                <div>
                  {isLinearRoute(scene.environment)
                    ? <Choice path="environment" label={tr('Место действия', 'Setting')} value={scene.environment}
                      options={routeEnvironments.map(env => [env, environmentLabels[env]])} set={v => environment(v as Environment)}/>
                    : <div className="wb-field aw-setting-value" data-field="environment" tabIndex={-1}>
                      <span>{tr('Место действия', 'Setting')}</span><strong>{environmentLabels[scene.environment]}</strong>
                    </div>}
                  <p className="wb-hint aw-setting-help">{tr('Для другого типа задачи откройте «Новый урок».',
                    'To choose a different type of problem, open New lesson.')}</p>
                </div>
                {stock && <Choice path="independentStocks" label={scene.environment === 'tank' ? tr('Подключение труб', 'Pipe connections') : tr('Распределение заказов', 'Work assignments')} value={scene.independentStocks ? 'separate' : scene.finiteWork ? 'finite' : 'shared'}
                  options={scene.environment === 'tank' ? [['shared',tr('Один общий бак', 'One shared tank')],['separate',tr('Отдельная ёмкость для каждой трубы', 'Separate tank for each pipe')]]
                    : [['shared',tr('Непрерывная работа', 'Continuous production')],['finite',tr('Один заказ с остановкой при завершении', 'One job that stops at completion')],['separate',tr('У каждого заказа отдельный объём', 'A separate amount for each job')]]}
                  set={v => update(n => {
                    if (v === 'finite') n.scene.finiteWork = true
                    else delete n.scene.finiteWork
                    if (v === 'separate') {
                      n.scene.independentStocks = true
                      if (n.question.kind === 'stockTarget') n.question = {kind:'custom',text:tr('Как сравнить результаты отдельных опытов?', 'How do the results of the separate trials compare?')}
                    } else delete n.scene.independentStocks
                  })}/>}
                <TextField path="duration" label={tr('Длительность показа, {{0}}', 'Scene duration, {{0}}', displayUnit(scene.period === 'day' ? 'd' : 'min'))}
                  scale={scene.period === 'day' ? minutesPerPeriod(scene.period) : 1} value={scene.duration} set={v => update(n => { n.scene.duration = v })}/>
                <UnitField path="unit" label={tr('Единица измерения', 'Unit of measure')} value={scene.unit} set={v => { pristineScale.current = false; update(n => { n.scene.unit = v }) }}/>
                <Choice path="period" label={stock ? (scene.environment === 'tank' ? tr('Единица времени для расхода', 'Time unit for flow rate')
                  : tr('Единица времени для производительности', 'Time unit for work rate')) : tr('Единица времени для скорости на сцене', 'Time unit for scene speed')} value={scene.period}
                  options={[['hour',tr('Час', 'Hour')],['minute',tr('Минута', 'Minute')],...(stock ? [['day',tr('День', 'Day')] as const] : [])]}
                  set={v => { pristineScale.current = false; update(n => { n.scene.period = v as typeof scene.period }) }}/>
                {scene.environment === 'lake' && scalar('current', tr('Скорость течения, ', 'Current speed, ') + displayUnit(units.rate), scene.current ?? '0', units.rate, v => update(n => { n.scene.current = v }))}
              </div>
              {stock && <button type="button" className="aw-link" onClick={() => navigate({section:'Отметки'})}>{tr('Отметки на шкале', 'Scale marks')}</button>}
            </details>
          </>}
        </>}
        {section === 'Участники' && planActors}
        {section === 'Отметки' && <>
          {scene.landmarks.length === 0 && <p className="wb-hint aw-empty">{tr(
            'Добавьте отметку, чтобы задать ориентир на сцене.',
            'Add a landmark to define a reference point on the scene.')}</p>}
          {scene.landmarks.map((m,i) => <fieldset key={m.id} className="wb-group aw-landmark"><legend>{m.label || tr('Отметка', 'Landmark')}</legend><div className="wb-fields">
            <TextField path={m.id + '.label'} label={tr('Название отметки', 'Landmark name')} value={m.label} set={v => update(n => { n.scene.landmarks[i].label=v })} />
            {scalar(m.id + '.at', tr('Координата отметки, ', 'Landmark position, ') + displayUnit(units.quantity), m.at, units.quantity, v => update(n => { n.scene.landmarks[i].at=v }))}
            {isLinearRoute(scene.environment) && !m.role && <Choice path={m.id + '.appearance'} label={tr('Вид отметки', 'Landmark appearance')} value={m.artwork ? 'artwork' : m.appearance ?? ''}
              options={[...(m.artwork ? [['artwork', tr('Рисунок задачи', 'Lesson artwork')] as const] : []),
                ['', tr('Обычная отметка', 'Standard landmark')], ...Object.entries(landmarkAppearanceLabels)]} set={v => update(n => {
                if (v === 'artwork') return
                delete n.scene.landmarks[i].artwork
                if (v) n.scene.landmarks[i].appearance = v as Landmark['appearance']
                else delete n.scene.landmarks[i].appearance
              })}/>}
            {scene.environment === 'rail' && <Choice path={m.id + '.role'} label={tr('Назначение отметки', 'Landmark role')} value={m.role ?? ''} options={[['',tr('Обычная отметка', 'Standard landmark')],['bridgeStart',tr('Начало моста', 'Start of bridge')],['bridgeEnd',tr('Конец моста', 'End of bridge')]]} set={v => update(n => {
              if (v) n.scene.landmarks[i].role = v as Landmark['role']
              else delete n.scene.landmarks[i].role
            })}/>}
          </div><button type="button" className="wb-text aw-remove" onClick={() => {
            if (landmarkUses(draft, m.id).length > 0) {
              setBlockedLandmark(m.id)
              setTarget({section, path:m.id + '.uses'})
              return
            }
            setBlockedLandmark(undefined)
            update(n => { n.scene.landmarks.splice(i,1) })
          }}><Icon name="trash"/>{tr('Удалить отметку', 'Remove landmark')}</button>
          {blockedLandmark === m.id && blockedUses.length > 0 && <div className="aw-dependency" data-field={m.id + '.uses'}>
            <p role="status">{tr('Чтобы удалить отметку, сначала выберите другую в связанных полях.',
              'To remove this landmark, first select another one in the linked fields.')}</p>
            <ul>{blockedUses.map(use => <li key={use.path}>
              <button className="aw-link" type="button" onClick={() => navigate(use)}>{use.label}</button>
            </li>)}</ul>
          </div>}</fieldset>)}
          <button type="button" className="wb-secondary" data-field="landmark.add" onClick={() => {
            const id = newId('mark')
            update(n => n.scene.landmarks.push({ id, label:tr('Отметка {{0}}', 'Landmark {{0}}', scene.landmarks.length + 1), at:'0' }))
            navigate({section:'Отметки', path:id + '.label'})
          }}><Icon name="plus"/>{tr('Добавить отметку', 'Add landmark')}</button>
        </>}
        {section === 'Величины' && <>
          {!focusedQuantity && draft.parameters.length > 0 && <div className="aw-switch" role="group" aria-label={tr('Раздел величин', 'Quantity section')}>
            <button type="button" aria-pressed={!showSceneData} onClick={() => switchQuantityView(false)}>{tr('Именованные величины', 'Named quantities')}</button>
            <button type="button" aria-pressed={showSceneData} onClick={() => switchQuantityView(true)}>{tr('Поля сцены', 'Scene fields')}</button>
          </div>}
          {!focusedQuantity && (showSceneData || !currentParameter) && <div className="aw-data"><SceneData lesson={draft} navigate={navigate}/></div>}
          <div className="wb-row" hidden={focusedQuantity || (showSceneData && !!currentParameter)}>{currentParameter && <Choice label={tr('Выбранная величина', 'Selected quantity')} value={currentParameter.id}
            options={draft.parameters.map(p => [p.id, p.label])} set={id => { returnTo.current = undefined; setParameterId(id) }}/>}
            <button type="button" className="wb-secondary" data-field="quantity.add" onClick={() => {
              const id = newId('p')
              update(n => n.parameters.push({id, label:tr('Величина {{0}}', 'Quantity {{0}}', n.parameters.length + 1), value:'1', unit:scene.unit, given:true}))
              navigate({section:'Величины', parameter:id, path:id + '.label'})
            }}><Icon name="plus"/>{tr('Добавить величину', 'Add quantity')}</button>
          </div>
          {currentParameter && (focusedQuantity || !showSceneData) && (() => {
            const p = currentParameter
            const i = draft.parameters.indexOf(p)
            const uses = parameterUses(draft, p.id)
            return <fieldset key={p.id} data-testid={'parameter-'+p.id} className="wb-group"><legend>{focusedQuantity ? (p.given ? tr('Значение', 'Value') : tr('Пробное значение', 'Trial value')) + (p.unit ? ' · ' + displayUnit(p.unit) : '') : tr('Настройки величины', 'Quantity settings')}</legend>
              {!focusedQuantity && <TextField path={p.id+'.label'} label={tr('Название величины', 'Quantity name')} value={p.label} set={v => update(n => { n.parameters[i].label=v })}/>}
              <div className="wb-fields">
                <TextField path={p.id+'.value'} label={p.given ? tr('Значение', 'Value') : tr('Пробное значение', 'Trial value')} value={p.value} set={v => update(n => { n.parameters[i].value=v })}/>
                {!focusedQuantity && <UnitField path={p.id+'.unit'} label={tr('Единица', 'Unit')} required={false} value={p.unit} set={v => update(n => { n.parameters[i].unit=v })}/>}
              </div>
              <label className="wb-check"><input type="checkbox" checked={p.given} onChange={e => update(n => { n.parameters[i].given=e.target.checked })}/>{tr('Дано в условии', 'Given in the statement')}</label>
              {uses.length > 0 && <div className="aw-uses"><strong>{tr('Где используется', 'Used in')}</strong>
                {uses.map(use => <button key={use.path} type="button" className="aw-link" onClick={() => navigate(use)}>{use.label}</button>)}
              </div>}
              {focusedQuantity && <button type="button" className="aw-link" onClick={() => {
                setFocusedQuantity(false)
                navigate({section:'Величины', parameter:p.id, path:p.id + '.value'})
              }}>{tr('Все настройки величины', 'All quantity settings')}</button>}
              {!focusedQuantity && <><details className="aw-details" open={p.role || p.domain ? true : undefined}><summary>{tr('Тип и допустимые значения', 'Quantity type and allowed values')}</summary>
                <Choice label={tr('Тип величины', 'Quantity type')} value={p.role ?? 'ordinary'}
                  options={[['ordinary',tr('Обычная величина', 'General quantity')],['duration',tr('Длительность (≥ 0)', 'Duration (≥ 0)')]]} set={role => update(n => {
                    if (role === 'duration') n.parameters[i].role = 'duration'
                    else delete n.parameters[i].role
                  })}/>
                <ParameterDomainFields parameter={p} set={domain => update(n => {
                  if (domain) n.parameters[i].domain = domain
                  else delete n.parameters[i].domain
                })}/>
              </details>
              <button type="button" className="wb-text aw-remove" onClick={() => update(n => { n.parameters.splice(i,1) })}><Icon name="trash"/>{tr('Удалить величину', 'Remove quantity')}</button></>}
            </fieldset>
          })()}
        </>}
        {section === 'Равенства' && <>
          {eventSettings && <h4 className="aw-subheading">{tr('Равенства', 'Equations')}</h4>}
          <RelationFields lesson={draft} set={relations => update(n => { n.relations = relations })} focusField={focusEquationField}/>
          {eventSettings && <EventFactFields lesson={draft} set={eventFacts => update(n => { n.eventFacts = eventFacts })} focusField={focusEquationField}/>}
        </>}
        {section === 'Вопрос' && questionFields}
      </div>
      {!pickingSubject && <aside className="aw-side">
        {freshPlan && <section className="aw-side-question"><h3>{tr(...headings.Вопрос)}</h3>{questionFields}</section>}
        {preview}
      </aside>}
      </div>
      <div className="aw-footer">{(error || unitNotice) && <div role="alert" className={error && errorPath ? 'wb-error aw-submit-error' : 'wb-error'}>{error || unitNotice}</div>}
      <div className="wb-dialog-actions">
        <button type="button" className="wb-secondary" onClick={onClose}>{tr('Отмена', 'Cancel')}</button>{!pickingSubject && <button className="wb-primary" type="submit">{tr('Применить', 'Apply')}</button>}</div></div>
    </form></FieldIssueContext.Provider></QuantityContext.Provider>
    {graphEdit && <GraphStageEditor lesson={draft} initial={graphEdit} close={() => setGraphEdit(undefined)}
      openSource={source => {setGraphEdit(undefined); navigate(source)}} apply={next => {setDraft(next); setError(''); setGraphEdit(undefined)}}/>}
    {children}
  </Dialog>
}
