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
  const actors = (tank ? ['Первая', 'Вторая'] : ['Анна', 'Борис']).map((name, i) => ({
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
  return <Dialog wide title={fresh ? 'Новый урок' : 'Настроить сцену'} onClose={onClose}>
    <form className="wc-form" onSubmit={e => {e.preventDefault(); onApply()}}>
      <div className="wc-tabs" role="group" aria-label="Сравнение опытов">
        <button type="button" aria-pressed={section === 'setup'} onClick={() => setSection('setup')}>Участники и объём</button>
        <button type="button" aria-pressed={section === 'facts'} onClick={() => setSection('facts')}>Дано и вопрос</button>
        <button type="button" aria-pressed={section === 'preview'} onClick={() => setSection('preview')}>Условие</button>
      </div>
      <div className="wc-body" ref={body}>
        {section === 'preview' ? preview : section === 'setup' ? <>
          <TextField label="Название урока" value={lesson.title} set={title => set({...lesson,title})}/>
          <div className="wb-fields">{comp.actorIds.map((id,i) => {
            const actor = scene.actors.find(a => a.id === id)!
            return <TextField key={id} path={id + '.name'} label={(tank ? 'Труба ' : 'Мастер ') + (i + 1)} value={actor.name}
              set={name => changeScene({actors:scene.actors.map(a => a.id === id ? {...a,name} : a)})}/>
          })}</div>
          <h3>Общие условия трёх опытов</h3>
          <p className="wb-hint">{tank ? 'Каждый опыт начинают с одного и того же уровня воды.' : 'Каждый опыт начинают с одинаковым объёмом готовой работы.'}</p>
          <div className="wb-fields">
            <UnitField label="Единица количества" value={scene.unit} set={unit => changeScene({unit})}/>
            <TextField path="extent" label={(tank ? 'Вместимость бассейна, ' : 'Размер заказа, ') + displayUnit(scene.unit)}
              value={String(scene.extent)} set={extent => set({...lesson,scene:{...scene,extent}, question:{...question,kind:'stockTarget',target:target === scene.extent ? extent : target}})}/>
            <TextField path="initialStock" label={'Начальное количество, ' + displayUnit(scene.unit)} value={String(scene.initialStock ?? '0')} set={initialStock => changeScene({initialStock})}/>
            <TextField label={'Целевое количество, ' + displayUnit(scene.unit)} value={target} set={target => set({...lesson,question:{...question,kind:'stockTarget',target}})}/>
            <Choice label="В чём дать ответ" value={scene.period} options={[['hour','В часах'],['minute','В минутах']]}
              set={period => changeScene({period:period as 'hour'|'minute'})}/>
          </div>
          {onBack && <button className="wb-text" type="button" onClick={onBack}>К выбору задачи</button>}
        </> : <>
          <h3>Известные времена</h3>
          {comp.facts.map((fact, i) => <fieldset className="wb-group" key={fact.id}><legend>{fact.kind === 'completion' ? 'Опыт' : 'Разность времён'} {i+1}</legend>
            <div className="wc-fact-fields">
              {fact.kind === 'completion'
                ? <Choice label="Кто участвует" value={fact.run} options={chooseRun} set={run => replace({...fact,run:run as WorkRun})}/>
                : <Choice label="Чей отдельный опыт длится дольше" value={fact.longer} options={chooseRun.slice(0,2)} set={longer => replace({...fact,longer:longer as 'first'|'second'})}/>}
              <TextField path={fact.id + '.value'} label={fact.kind === 'completion' ? 'Время до цели' : 'На сколько дольше'} value={fact.value} set={value => replace({...fact,value})}/>
              <Choice label="Единица времени" value={fact.unit} options={[['min','Минуты'],['h','Часы']]} set={unit => replace({...fact,unit:unit as 'min'|'h'})}/>
            </div>
            <button type="button" className="wb-text" onClick={() => setFacts(comp.facts.filter(f => f.id !== fact.id))}>Удалить измерение</button>
          </fieldset>)}
          <div className="wb-actions"><button type="button" className="wb-secondary" onClick={() => add('completion')}>Добавить время опыта</button>
            <button type="button" className="wb-secondary" onClick={() => add('difference')}>Добавить разность времён</button></div>
          <h3>Вопрос</h3><Choice path="question.kind" label="Время какого опыта найти" value={comp.questionRun} options={chooseRun}
            set={run => set({...lesson,workComparison:{...comp,questionRun:run as WorkRun}})}/>
          {question.kind === 'stockTarget' && <Choice label="Единица ответа" value={stockAnswerUnit(lesson)}
            options={[['min','Минуты'],['h','Часы']]}
            set={unit => set({...lesson, question:{...question,answerUnit:unit === 'h' ? 'h' : 'min'}})}/>}
        </>}
      </div>
      <footer className="wb-dialog-actions">{error && <p role="alert" className="wb-error">{error}</p>}
        <button type="button" className="wb-secondary" onClick={onClose}>Отмена</button>
        <button type="submit" className="wb-primary">Применить</button>
      </footer>
    </form>
  </Dialog>
}
