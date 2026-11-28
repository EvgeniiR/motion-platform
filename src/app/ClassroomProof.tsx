import { useRef, type KeyboardEvent, type Ref } from 'react'
import { q } from '../domain/rational'
import type { ProofMoment } from '../solver/evidence'
import { exact } from '../timeline/labels'
import { DisplayPreferencesButton } from '../display/DisplayPreferences'
import { AuthoredTextNotice, type Automatic, type ProofMethod } from './Notebook'
import { VerifiedFigure } from './SolutionMethods'
import { Icon } from './ui'
import './classroomProof.css'

const methodNames = {steps:'По действиям', table:'Таблица', graph:'График'}
function StepBody({body}: {body:string}) {
  return <div className="cp-step-body">{body.split(/(?<=[.!?])\s+/u).map((line,i) =>
    <p key={i} className={line.includes('=') ? 'cp-math' : undefined}>{line}</p>)}</div>
}

export function ClassroomProof({reading, read, headingRef, duration, custom, onClose, onNotes, onSeekMoment}: {
  reading: NonNullable<Automatic['visible']>; read: Automatic['read']; headingRef: Ref<HTMLHeadingElement>
  duration: string; custom: boolean; onClose: () => void; onNotes: () => void; onSeekMoment?: (moment: ProofMoment) => void
}) {
  const {result,step,method,overview,wide} = reading
  const {steps,moment} = result
  const current = steps[step]
  const content = useRef<HTMLElement>(null)
  const evidence = result.status === 'solved' ? result.evidence : undefined
  function showStep(index: number) {
    read({step:index,method:'steps',overview:false})
    requestAnimationFrame(() => {
      const article = content.current
      if (!article) return
      article.focus({preventScroll:true})
      const top = article.getBoundingClientRect().top
      if (top < 0 || top > window.innerHeight * .65) article.scrollIntoView({block:'start'})
    })
  }
  function keydown(event: KeyboardEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('[role=dialog],dialog,[popover]')) return
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      if (overview) showStep(step)
      else onClose()
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented ||
      method !== 'steps' || overview || !steps.length || (event.target as HTMLElement).closest('[popover],input,select,textarea')) return
    let target = step
    if (event.key === 'ArrowLeft') target = Math.max(0,step-1)
    else if (event.key === 'ArrowRight') target = Math.min(steps.length-1,step+1)
    else if (event.key === 'Home') target = 0
    else if (event.key === 'End') target = steps.length-1
    else return
    event.preventDefault()
    showStep(target)
  }
  return <section className="wb-card wb-analysis wb-proof-classroom" aria-label="Автоматический разбор" onKeyDown={keydown}>
    <header className="cp-header"><div className="cp-heading"><Icon name="bulb" size={24}/><h2 ref={headingRef} tabIndex={-1}>Разбор задачи</h2></div>
      <div className="cp-utilities"><DisplayPreferencesButton/><button type="button" className="wb-icon cp-width" aria-label={wide ? 'Свернуть разбор' : 'Развернуть разбор'} title={wide ? 'Свернуть разбор' : 'Развернуть разбор'} aria-pressed={wide}
        onClick={() => read({wide:!wide})}><Icon name={wide ? 'collapse' : 'expand'}/></button>
      <button type="button" className="cp-hide" onClick={onClose}>Скрыть</button></div>
    </header>
    {custom && <AuthoredTextNotice/>}
    {evidence && <div className="cp-methods" role="group" aria-label="Способ решения">{(Object.keys(methodNames) as ProofMethod[])
      .filter(id => id !== 'graph' || evidence.kind !== 'trainPassage').map(id => <button type="button" key={id}
        aria-pressed={method === id} onClick={() => read({method:id})}>{methodNames[id]}</button>)}</div>}
    {method === 'steps' && current && <>
      <div className="cp-nav" role="group" aria-label="Навигация по шагам">
        <button type="button" className="cp-prev" aria-label="Предыдущий шаг" disabled={step === 0} onClick={() => showStep(step-1)}><span aria-hidden="true">←</span></button>
        <button className="cp-progress" type="button" aria-label="Все шаги" aria-expanded={overview} onClick={() => read({overview:!overview})}>
          Шаг {step+1} из {steps.length}<span className="cp-overview-label">{overview ? 'К шагу' : 'Все шаги'}</span>
        </button>
        <button className="cp-next" type="button" aria-label="Следующий шаг" disabled={step === steps.length-1} onClick={() => showStep(step+1)}>Далее <span aria-hidden="true">→</span></button>
      </div>
      {overview ? <ol className="cp-overview" aria-label="Все шаги решения">{steps.map((entry,i) =>
        <li key={i}><button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => showStep(i)}>
          <span className="cp-step-number">{i+1}</span><span><strong>{entry.title}</strong><span>{entry.body}</span></span></button></li>)}</ol> :
        <article className="cp-step" tabIndex={-1} ref={content} aria-label={'Шаг '+(step+1)} aria-live="polite">
          <h3>{current.title}</h3><StepBody body={current.body}/>
        </article>}
    </>}
    {method !== 'steps' && <VerifiedFigure method={method} result={result} duration={duration} onReplayProof={onSeekMoment}/>}
    <footer className="cp-footer"><div className="cp-answer">
      <h3>{result.status === 'solved' || result.status === 'unreachable' ? 'Ответ' : 'Результат проверки'}</h3>
      <p data-testid="solver-answer">{result.answer}</p></div>
      <div className="cp-actions">{moment && onSeekMoment && <button type="button" className="cp-replay" aria-label="Показать момент на сцене"
        onClick={() => onSeekMoment(moment)}><Icon name="compass" size={19}/><span>Показать момент на сцене</span><strong>{exact(q(moment.minutes))} мин</strong></button>}
        <button type="button" className="cp-notes" onClick={onNotes}><Icon name="notes" size={17}/>Своё решение</button></div>
    </footer>
  </section>
}
