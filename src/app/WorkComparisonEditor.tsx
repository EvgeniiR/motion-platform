import { tr } from '../i18n/messages'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { periodTimeUnit, type Lesson, type Scene, type WorkComparisonFact, type WorkRun } from '../domain/model'
import { stockAnswerUnit } from '../domain/workRate'
import { displayUnit } from '../domain/units'
import { workRunChoices, workRunLabel } from '../content/workComparisonText'
import { newId } from './labels'
import { Choice, FieldIssueContext, TextField, UnitField, WorkTimeUnitField } from './Fields'
import type { Destination } from './authoringNavigation'
import { Dialog, Icon } from './ui'
import './workComparison.css'

export function newWorkComparison(lesson: Lesson): Lesson {
  const tank = lesson.scene.environment === 'tank'
  const actors = (tank ? [tr('Первая', 'First'), tr('Вторая', 'Second')] : [tr('Анна', 'Anna'), tr('Борис', 'Boris')]).map((name, i) => ({
    id:newId('actor'), name, glyph:tank ? 'inlet' as const : 'worker' as const, color:i ? '#af563c' : '#176d66', initial:'0', stages:[],
  }))
  return {...lesson, scene:{...lesson.scene, actors, initialStock: lesson.scene.initialStock ?? '0'},
    workComparison:{actorIds:[actors[0].id, actors[1].id], questionRun:'second', facts:[]},
    question:{kind:'stockTarget', target:lesson.scene.extent}}
}

type Props = {
  lesson: Lesson
  set: (next: Lesson) => void
  initialActor?: string
  initialDestination?: Destination
  onClose: () => void
  onApply: () => void
  error: string
  issueDestination?: Destination
  fresh?: boolean
  preview: ReactNode
  children?: ReactNode
  onBack?: () => void
}

type ComparisonSection = 'setup' | 'facts' | 'preview'

function comparisonSection(destination?: Destination): ComparisonSection {
  return destination?.section === 'Сцена' || destination?.section === 'Участники' || destination?.path === 'question.target'
    ? 'setup'
    : 'facts'
}

export function WorkComparisonEditor({lesson, set, initialActor, initialDestination, onClose, onApply, error, issueDestination, fresh, preview, onBack, children}: Props) {
  const [section, setSection] = useState<ComparisonSection>(initialActor || fresh ? 'setup' : comparisonSection(initialDestination))
  const [focusTarget, setFocusTarget] = useState(initialDestination)
  const body = useRef<HTMLDivElement>(null)
  const summaryError = useRef<HTMLParagraphElement>(null)
  const errorId = useId()
  useEffect(() => {
    if (!issueDestination) return
    setSection(comparisonSection(issueDestination))
    setFocusTarget(issueDestination)
  }, [issueDestination])
  useEffect(() => {
    if (!focusTarget?.path) return
    const field = Array.from(body.current?.querySelectorAll<HTMLElement>('[data-field]') ?? [])
      .find(node => node.dataset.field === focusTarget.path)
    if (field) {
      field.querySelector<HTMLElement>('input, select')?.focus({preventScroll:true})
      field.scrollIntoView({block:'nearest'})
    }
  }, [focusTarget])
  useEffect(() => {
    if (error && !issueDestination) summaryError.current?.focus()
  }, [error, issueDestination])
  const comp = lesson.workComparison!
  const scene = lesson.scene
  const tank = scene.environment === 'tank'
  const question = lesson.question
  const target = lesson.question.kind === 'stockTarget' && typeof lesson.question.target === 'string' ? lesson.question.target : ''
  const chooseRun = workRunChoices.map((run): [string,string] => [run, workRunLabel(lesson, run)])
  const setFacts = (facts: WorkComparisonFact[]) => set({...lesson,workComparison:{...comp,facts}})
  const replace = (next: WorkComparisonFact) => setFacts(comp.facts.map(fact => fact.id === next.id ? next : fact))
  const changeScene = (patch: Partial<Lesson['scene']>) => set({...lesson,scene:{...scene,...patch}})
  function add(kind: WorkComparisonFact['kind']) {
    const id = newId('measurement')
    const unit = periodTimeUnit(scene.period)
    if (kind === 'completion') {
      const run = workRunChoices.find(run => run !== comp.questionRun && !comp.facts.some(f => f.kind === 'completion' && f.run === run)) ?? 'together'
      setFacts([...comp.facts, {kind,id,run,unit,value:''}])
    } else setFacts([...comp.facts, {kind,id,longer:'second',unit,value:''}])
    setFocusTarget({section:'Равенства',path:id + '.value'})
  }
  function showSection(next: ComparisonSection) {
    body.current?.scrollTo(0, 0)
    setSection(next)
  }
  const sections = [
    ['setup',tr('Участники и объём', 'Participants and amounts')],
    ['facts',tr('Дано и вопрос', 'Givens and question')],
    ['preview',tr('Условие', 'Statement')],
  ] as const
  const fieldIssue = issueDestination?.path && error ? {path:issueDestination.path,id:errorId,message:error} : undefined
  const factNumbers = {completion:0,difference:0}
  return <Dialog wide className="wc-editor" title={fresh ? tr('Новый урок', 'New lesson') : tr('Настроить сцену', 'Scene settings')} onClose={onClose}>
    <form className="wc-form" noValidate onSubmit={e => {e.preventDefault(); onApply()}}>
      <nav aria-label={tr('Разделы сравнения опытов', 'Trial comparison sections')} className="wc-section-nav">
        <div className="wc-tabs">
          {sections.map(([id,label]) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={() => showSection(id)}>{label}</button>)}
        </div>
        <div className="wc-section-choice">
          <Choice label={tr('Раздел', 'Section')} value={section} options={sections} set={next => showSection(next as ComparisonSection)}/>
        </div>
      </nav>
      <div className="wc-body" ref={body}>
        {error && !fieldIssue && <p tabIndex={-1} ref={summaryError} role="alert" className="wb-error">{error}</p>}
        <FieldIssueContext.Provider value={fieldIssue}>
        {section === 'preview' ? preview : section === 'setup' ? <>
          <TextField path="lesson.title" label={tr('Название урока', 'Lesson title')} value={lesson.title} set={title => set({...lesson,title})}/>
          <div className="wb-fields">{comp.actorIds.map((id,i) => {
            const actor = scene.actors.find(a => a.id === id)!
            return <TextField key={id} path={id + '.name'} label={tank ? tr('Труба {{0}}', 'Pipe {{0}}', i + 1) : tr('Мастер {{0}}', 'Worker {{0}}', i + 1)} value={actor.name}
              set={name => changeScene({actors:scene.actors.map(a => a.id === id ? {...a,name} : a)})}/>
          })}</div>
          <h3>{tr('Общие условия трёх опытов', 'Setup for all three trials')}</h3>
          <p className="wb-hint">{tank
            ? tr('Каждый опыт начинают с одного уровня воды. Целевой объём может быть меньше вместимости бассейна.', 'Each trial starts at the same water level. The target volume may be below the pool capacity.')
            : tr('Каждый опыт начинают с одинаковым объёмом готовой работы. Целью может быть весь заказ или его часть.', 'Each trial starts with the same amount of work already done. The target can be the whole job or part of it.')}</p>
          <div className="wb-fields">
            <UnitField path="unit" label={tr('Единица измерения', 'Unit of measure')} value={scene.unit} set={unit => changeScene({unit})}/>
            <TextField path="extent" label={(tank ? tr('Вместимость бассейна, ', 'Pool capacity, ') : tr('Объём заказа, ', 'Total work, ')) + displayUnit(scene.unit)}
              value={String(scene.extent)} set={extent => set({...lesson,scene:{...scene,extent}, question:{...question,kind:'stockTarget',target:target === scene.extent ? extent : target}})}/>
            <TextField path="initialStock" label={tr('Начальное количество, ', 'Initial amount, ') + displayUnit(scene.unit)} value={String(scene.initialStock ?? '0')} set={initialStock => changeScene({initialStock})}/>
            <TextField path="question.target" label={tr('Целевое количество, ', 'Target amount, ') + displayUnit(scene.unit)} value={target} set={target => set({...lesson,question:{...question,kind:'stockTarget',target}})}/>
            <Choice path="period" label={tr('Единица времени в опытах', 'Time unit for trials')} value={scene.period}
              options={[['hour',tr('В часах', 'In hours')],['minute',tr('В минутах', 'In minutes')],['day',tr('В днях', 'In days')]]}
              set={period => changeScene({period:period as Scene['period']})}/>
          </div>
          {onBack && <button className="wb-text" type="button" onClick={onBack}>{tr('К выбору задачи', 'Back to problem selection')}</button>}
        </> : <>
          <h3>{tr('Данные о времени', 'Given times')}</h3>
          {comp.facts.length === 0 && <p className="wb-hint">{tr('Добавьте известное время опыта или разницу в длительности двух одиночных опытов.', 'Add a known trial time or the difference between the two solo trial times.')}</p>}
          {comp.facts.map(fact => <fieldset className="wb-group" key={fact.id}><legend>{fact.kind === 'completion'
            ? tr('Опыт {{0}}', 'Trial {{0}}', ++factNumbers.completion)
            : tr('Разность времён {{0}}', 'Time difference {{0}}', ++factNumbers.difference)}</legend>
            <div className="wc-fact-fields">
              {fact.kind === 'completion'
                ? <Choice path={fact.id + '.run'} label={tr('Кто участвует', 'Who takes part')} value={fact.run} options={chooseRun} set={run => replace({...fact,run:run as WorkRun})}/>
                : <Choice path={fact.id + '.longer'} label={tr('Чей опыт в одиночку длится дольше', 'Whose solo trial takes longer')} value={fact.longer} options={chooseRun.slice(0,2)} set={longer => replace({...fact,longer:longer as 'first'|'second'})}/>}
              <TextField path={fact.id + '.value'} label={fact.kind === 'completion' ? tr('Время до цели', 'Time to reach the target') : tr('На сколько дольше', 'How much longer')} value={fact.value} set={value => replace({...fact,value})}/>
              <WorkTimeUnitField label={tr('Единица времени', 'Time unit')} value={fact.unit} set={unit => replace({...fact,unit})}/>
            </div>
            <button type="button" className="wb-text wc-remove-fact" onClick={() => setFacts(comp.facts.filter(f => f.id !== fact.id))}><Icon name="trash"/>
              {fact.kind === 'completion' ? tr('Удалить время опыта', 'Remove trial time') : tr('Удалить разность', 'Remove time difference')}</button>
          </fieldset>)}
          <div className="wb-actions"><button type="button" className="wb-secondary" onClick={() => add('completion')}><Icon name="plus"/>{tr('Добавить время опыта', 'Add trial time')}</button>
            <button type="button" className="wb-secondary" onClick={() => add('difference')}><Icon name="plus"/>{tr('Добавить разность времён', 'Add time difference')}</button></div>
          <h3>{tr('Вопрос', 'Question')}</h3><div className="wb-fields"><Choice path="question.kind" label={tr('Для какого опыта найти время', 'Which trial to time')} value={comp.questionRun} options={chooseRun}
            set={run => set({...lesson,workComparison:{...comp,questionRun:run as WorkRun}})}/>
          {question.kind === 'stockTarget' && <WorkTimeUnitField label={tr('Единица ответа', 'Answer unit')} value={stockAnswerUnit(lesson)}
            set={answerUnit => set({...lesson, question:{...question,answerUnit}})}/>}
          </div>
        </>}
        </FieldIssueContext.Provider>
      </div>
      <footer className="wb-dialog-actions">
        <button type="button" className="wb-secondary" onClick={onClose}>{tr('Отмена', 'Cancel')}</button>
        <button type="submit" className="wb-primary">{tr('Применить', 'Apply')}</button>
      </footer>
    </form>
    {children}
  </Dialog>
}
