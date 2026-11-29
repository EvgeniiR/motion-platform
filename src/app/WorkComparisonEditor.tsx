import { tr } from '../i18n/messages'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Lesson, WorkComparisonFact, WorkRun } from '../domain/model'
import { stockAnswerUnit } from '../domain/workRate'
import { displayUnit } from '../domain/units'
import { workRunChoices, workRunLabel } from '../content/workComparisonText'
import { newId } from './labels'
import { Choice, TextField, UnitField } from './Fields'
import type { Destination } from './authoringNavigation'
import { Dialog } from './ui'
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
  fresh?: boolean
  preview: ReactNode
  onBack?: () => void
}

export function WorkComparisonEditor({lesson, set, initialActor, initialDestination, onClose, onApply, error, fresh, preview, onBack}: Props) {
  const [section, setSection] = useState<'setup'|'facts'|'preview'>(initialActor || fresh || initialDestination?.section === 'Сцена' || initialDestination?.section === 'Участники' ? 'setup' : 'facts')
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const field = Array.from(body.current?.querySelectorAll<HTMLElement>('[data-field]') ?? [])
      .find(node => node.dataset.field === initialDestination?.path)
    field?.querySelector<HTMLElement>('input, select')?.focus()
  }, [initialDestination])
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
    const unit = scene.period === 'hour' ? 'h' : 'min'
    if (kind === 'completion') {
      const run = workRunChoices.find(run => run !== comp.questionRun && !comp.facts.some(f => f.kind === 'completion' && f.run === run)) ?? 'together'
      setFacts([...comp.facts, {kind,id,run,unit,value:''}])
    } else setFacts([...comp.facts, {kind,id,longer:'second',unit,value:''}])
  }
  return <Dialog wide title={fresh ? tr('Новый урок', 'New lesson') : tr('Настроить сцену', 'Scene settings')} onClose={onClose}>
    <form className="wc-form" onSubmit={e => {e.preventDefault(); onApply()}}>
      <div className="wc-tabs" role="group" aria-label={tr('Сравнение опытов', 'Compare trials')}>
        <button type="button" aria-pressed={section === 'setup'} onClick={() => setSection('setup')}>{tr('Участники и объём', 'Participants and amounts')}</button>
        <button type="button" aria-pressed={section === 'facts'} onClick={() => setSection('facts')}>{tr('Дано и вопрос', 'Givens and question')}</button>
        <button type="button" aria-pressed={section === 'preview'} onClick={() => setSection('preview')}>{tr('Условие', 'Statement')}</button>
      </div>
      <div className="wc-body" ref={body}>
        {section === 'preview' ? preview : section === 'setup' ? <>
          <TextField label={tr('Название урока', 'Lesson title')} value={lesson.title} set={title => set({...lesson,title})}/>
          <div className="wb-fields">{comp.actorIds.map((id,i) => {
            const actor = scene.actors.find(a => a.id === id)!
            return <TextField key={id} path={id + '.name'} label={tank ? tr('Труба {{0}}', 'Pipe {{0}}', i + 1) : tr('Мастер {{0}}', 'Worker {{0}}', i + 1)} value={actor.name}
              set={name => changeScene({actors:scene.actors.map(a => a.id === id ? {...a,name} : a)})}/>
          })}</div>
          <h3>{tr('Общие условия трёх опытов', 'Setup for all three trials')}</h3>
          <p className="wb-hint">{tank ? tr('Каждый опыт начинают с одного и того же уровня воды.', 'Each trial starts at the same water level.') : tr('Каждый опыт начинают с одинаковым объёмом готовой работы.', 'Each trial starts with the same amount of work already done.')}</p>
          <div className="wb-fields">
            <UnitField label={tr('Единица измерения', 'Unit of measure')} value={scene.unit} set={unit => changeScene({unit})}/>
            <TextField path="extent" label={(tank ? tr('Вместимость бассейна, ', 'Pool capacity, ') : tr('Объём заказа, ', 'Total work, ')) + displayUnit(scene.unit)}
              value={String(scene.extent)} set={extent => set({...lesson,scene:{...scene,extent}, question:{...question,kind:'stockTarget',target:target === scene.extent ? extent : target}})}/>
            <TextField path="initialStock" label={tr('Начальное количество, ', 'Initial amount, ') + displayUnit(scene.unit)} value={String(scene.initialStock ?? '0')} set={initialStock => changeScene({initialStock})}/>
            <TextField label={tr('Целевое количество, ', 'Target amount, ') + displayUnit(scene.unit)} value={target} set={target => set({...lesson,question:{...question,kind:'stockTarget',target}})}/>
            <Choice label={tr('Единица времени в опытах', 'Time unit for trials')} value={scene.period} options={[['hour',tr('В часах', 'In hours')],['minute',tr('В минутах', 'In minutes')]]}
              set={period => changeScene({period:period as 'hour'|'minute'})}/>
          </div>
          {onBack && <button className="wb-text" type="button" onClick={onBack}>{tr('К выбору задачи', 'Back to problem selection')}</button>}
        </> : <>
          <h3>{tr('Данные о времени', 'Given times')}</h3>
          {comp.facts.map((fact, i) => <fieldset className="wb-group" key={fact.id}><legend>{fact.kind === 'completion' ? tr('Опыт {{0}}', 'Trial {{0}}', i + 1) : tr('Разность времён {{0}}', 'Time difference {{0}}', i + 1)}</legend>
            <div className="wc-fact-fields">
              {fact.kind === 'completion'
                ? <Choice label={tr('Кто участвует', 'Who takes part')} value={fact.run} options={chooseRun} set={run => replace({...fact,run:run as WorkRun})}/>
                : <Choice label={tr('Чей опыт в одиночку длится дольше', 'Whose solo trial takes longer')} value={fact.longer} options={chooseRun.slice(0,2)} set={longer => replace({...fact,longer:longer as 'first'|'second'})}/>}
              <TextField path={fact.id + '.value'} label={fact.kind === 'completion' ? tr('Время до цели', 'Time to reach the target') : tr('На сколько дольше', 'How much longer')} value={fact.value} set={value => replace({...fact,value})}/>
              <Choice label={tr('Единица времени', 'Time unit')} value={fact.unit} options={[['min',tr('Минуты', 'Minutes')],['h',tr('Часы', 'Hours')]]} set={unit => replace({...fact,unit:unit as 'min'|'h'})}/>
            </div>
            <button type="button" className="wb-text" onClick={() => setFacts(comp.facts.filter(f => f.id !== fact.id))}>{tr('Удалить измерение', 'Remove measurement')}</button>
          </fieldset>)}
          <div className="wb-actions"><button type="button" className="wb-secondary" onClick={() => add('completion')}>{tr('Добавить время опыта', 'Add trial time')}</button>
            <button type="button" className="wb-secondary" onClick={() => add('difference')}>{tr('Добавить разность времён', 'Add time difference')}</button></div>
          <h3>{tr('Вопрос', 'Question')}</h3><Choice path="question.kind" label={tr('Для какого опыта найти время', 'Which trial to time')} value={comp.questionRun} options={chooseRun}
            set={run => set({...lesson,workComparison:{...comp,questionRun:run as WorkRun}})}/>
          {question.kind === 'stockTarget' && <Choice label={tr('Единица ответа', 'Answer unit')} value={stockAnswerUnit(lesson)}
            options={[['min',tr('Минуты', 'Minutes')],['h',tr('Часы', 'Hours')]]}
            set={unit => set({...lesson, question:{...question,answerUnit:unit === 'h' ? 'h' : 'min'}})}/>}
        </>}
      </div>
      <footer className="wb-dialog-actions">{error && <p role="alert" className="wb-error">{error}</p>}
        <button type="button" className="wb-secondary" onClick={onClose}>{tr('Отмена', 'Cancel')}</button>
        <button type="submit" className="wb-primary">{tr('Применить', 'Apply')}</button>
      </footer>
    </form>
  </Dialog>
}
