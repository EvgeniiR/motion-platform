import { useMemo, useRef, type KeyboardEvent, type Ref } from 'react'
import type { Lesson } from '../domain/model'
import { displayUnit } from '../domain/units'
import type { ProvenCase } from '../solver/facts'
import { q } from '../domain/rational'
import { proofMoments, type ProofMoment } from '../solver/evidence'
import { exact } from '../timeline/labels'
import { DisplayPreferencesButton } from '../display/DisplayPreferences'
import { AuthoredTextNotice, type Automatic, type ProofMethod } from './Notebook'
import { analyzeWorkComparison } from '../solver/workComparison'
import { WorkComparisonFigure } from './WorkComparisonFigure'
import { VerifiedFigure } from './SolutionMethods'
import { Icon } from './ui'
import './classroomProof.css'

const methodNames: Record<ProofMethod,string> = {whole:'Целиком', steps:'По шагам', table:'Таблица', graph:'График'}

// Keep a calculation together when prose wraps beside the scene.
function proofText(body: string) {
  return body.split(/([−-]?\d+(?:[.,/]\d+)*(?:\s*[+−×·÷=]\s*[−-]?\d+(?:[.,/]\d+)*)+(?:°(?:\/мин)?)?)/u)
    .map((part,i) => i % 2 ? <span key={i} className="cp-expression">{part}</span> : part)
}

function stepParagraphs(body:string) {
  const paragraphs:{math:boolean; text:string}[] = []
  for (const sentence of body.split(/(?<=[.!?])\s+/u)) {
    const math = sentence.includes('=')
    const previous = paragraphs.at(-1)
    if (previous && !previous.math && !math) previous.text += ' ' + sentence
    else paragraphs.push({math,text:sentence})
  }
  return paragraphs
}

function momentKey(moment: ProofMoment) {
  return (moment.workRun ?? '') + '/' + moment.minutes
}

function SceneCue({moment, show, compact = false}: {moment:ProofMoment; show:(moment:ProofMoment) => void; compact?:boolean}) {
  const time = exact(q(moment.minutes)) + ' мин'
  return <button type="button" className="cp-replay" title={moment.caption}
    aria-label={'Показать на сцене · ' + time + ' · ' + moment.caption} onClick={() => show(moment)}>
    {!compact && <Icon name="compass" size={18}/>}
    {compact ? <>{moment.caption} · <strong>{time}</strong></> : <>Показать на сцене · <strong>{time}</strong></>}
  </button>
}

function CaseCheck({evidence, lesson, canShow, selected, show}: {
  evidence:ProvenCase; lesson:Lesson; canShow:boolean; selected:boolean; show:(value:ProvenCase) => void
}) {
  return <div className="cp-case-check">
    {evidence.checks.map(check => <div key={check.relationId}>
      {check.soloTimes.length > 0 && <>
        <p className="cp-solo-times">{check.soloTimes.every(t => t.amount === check.soloTimes[0].amount)
          ? 'Время на ' + exact(q(check.soloTimes[0].amount)) + ' ' + displayUnit(lesson.scene.unit) : 'Время самостоятельной работы'}</p>
        <dl>{check.soloTimes.map((term, i) =>
        <div key={i}><dt>{lesson.scene.actors.find(actor => actor.id === term.actorId)?.name}</dt>
          <dd>{exact(q(term.duration))} {displayUnit(term.unit)}</dd></div>)}</dl></>}
      <p>{proofText(check.equation)}</p>
    </div>)}
    {canShow ? <button type="button" className="cp-replay" aria-pressed={selected} onClick={() => show(evidence)}><Icon name="compass" size={17}/>{selected ? 'Показано на сцене' : 'Проверить на сцене'}</button>
      : <p className="cp-case-limitation">Этой подстановки недостаточно, чтобы восстановить всю сцену.</p>}
  </div>
}

export function ClassroomProof({selectedCase, canShowCase, onShowCase, reading, read, headingRef, duration, custom, onClose, onNotes, onSeekMoment}: {
  selectedCase?:ProvenCase; canShowCase:(value:ProvenCase) => boolean; onShowCase:(value:ProvenCase) => void
  reading: NonNullable<Automatic['visible']>; read: Automatic['read']; headingRef: Ref<HTMLHeadingElement>
  duration: string; custom: boolean; onClose: () => void; onNotes: () => void; onSeekMoment?: (moment: ProofMoment) => void
}) {
  const {result,step,method,wide,answerVisible} = reading
  const {steps} = result
  const current = steps[step]
  const content = useRef<HTMLElement>(null)
  const evidence = result.status === 'solved' ? result.evidence : undefined
  const comparison = useMemo(() => {
    if (!reading.lesson.workComparison || result.status === 'inconsistent') return undefined
    try {
      const analysis = analyzeWorkComparison(reading.lesson)
      return Object.keys(analysis.durations).length ? analysis : undefined
    } catch { return undefined }
  }, [reading.lesson,result.status])
  const guided = method === 'steps'
  const check = result.status !== 'solved' && result.status !== 'unreachable' && !steps.some(entry => entry.provenCase)
  const showAnswer = !guided || answerVisible || check
  const moments = proofMoments(result)
  function showStep(index: number) {
    read({step:index,method:'steps'})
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
      onClose()
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented ||
      !guided || !steps.length || (event.target as HTMLElement).closest('input,select,textarea')) return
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
      <div className="cp-methods" role="group" aria-label="Способ решения">{(Object.keys(methodNames) as ProofMethod[])
        .filter(id => id === 'whole' || (id === 'steps' && (steps.length > 1 || guided)) || (id === 'table' && (evidence || comparison)) ||
          (id === 'graph' && (comparison || evidence && evidence.kind !== 'trainPassage' && evidence.rows.length > 1)))
        .map(id => <button type="button" key={id} aria-pressed={method === id}
          onClick={() => id === 'steps' ? showStep(step) : read({method:id})}>{methodNames[id]}</button>)}</div>
      {custom && guided && <details className="cp-source">
        <summary>По данным сцены</summary><AuthoredTextNotice/>
      </details>}
      <div className="cp-utilities"><DisplayPreferencesButton/>{(guided || method === 'whole') && <button type="button" className="wb-icon cp-width" aria-label={wide ? 'Свернуть разбор' : 'Развернуть разбор'} title={wide ? 'Свернуть разбор' : 'Развернуть разбор'} aria-pressed={wide}
        onClick={() => read({wide:!wide})}><Icon name={wide ? 'collapse' : 'expand'}/></button>}
      <button type="button" className="cp-hide" onClick={onClose}>Скрыть</button></div>
    </header>
    {custom && !guided && <AuthoredTextNotice/>}
    {method === 'whole' && <ol className="cp-whole" aria-label="Все шаги решения">{steps.map((entry,i) =>
      <li key={i}><span className="cp-number" aria-hidden="true">{i+1}</span>
        <article aria-label={'Шаг ' + (i+1)}><h3>{entry.title}</h3><p>{proofText(entry.body)}</p>
          {entry.provenCase && <CaseCheck evidence={entry.provenCase} lesson={reading.lesson} selected={selectedCase === entry.provenCase} canShow={canShowCase(entry.provenCase)} show={onShowCase}/>}</article></li>)}</ol>}
    {method === 'whole' && result.equationSteps && <details className="cp-equations">
      <summary>Решение уравнениями</summary>
      <ol>{result.equationSteps.map((entry,i) => <li key={i}><strong>{entry.title}</strong><p>{proofText(entry.body)}</p></li>)}</ol>
    </details>}
    {guided && current && <>
      <div className="cp-nav" role="group" aria-label="Навигация по шагам">
        <button type="button" className="cp-prev" aria-label="Предыдущий шаг" disabled={step === 0} onClick={() => showStep(step-1)}>←</button>
        <label className="cp-progress"><span aria-hidden="true">Шаг {step+1} из {steps.length} ▾</span><select aria-label="Перейти к шагу" value={step} onChange={event => showStep(Number(event.target.value))}>
          {steps.map((entry,i) => <option key={i} value={i}>Шаг {i+1} из {steps.length} · {entry.title}</option>)}</select></label>
        <button className="cp-next" type="button" aria-label="Следующий шаг" disabled={step === steps.length-1} onClick={() => showStep(step+1)}>Далее <span aria-hidden="true">→</span></button>
      </div>
      <article className="cp-step" tabIndex={-1} ref={content} aria-label={'Шаг '+(step+1)} aria-live="polite">
        <h3>{current.title}</h3><div className="cp-step-body">{stepParagraphs(current.body).map(({math,text},i) =>
          <p key={i} className={math ? 'cp-math' : undefined}>{proofText(text)}</p>)}</div>
        {current.provenCase && <CaseCheck evidence={current.provenCase} lesson={reading.lesson} selected={selectedCase === current.provenCase} canShow={canShowCase(current.provenCase)} show={onShowCase}/>}
        {current.moment && onSeekMoment && <SceneCue moment={current.moment} show={onSeekMoment}/>}
        {!current.provenCase && !current.moment && onSeekMoment && <p className="cp-no-moment">Этот шаг не привязан ко времени.</p>}
      </article>
    </>}
    {(method === 'table' || method === 'graph') && (comparison ?
      <WorkComparisonFigure lesson={reading.lesson} analysis={comparison} method={method} replay={onSeekMoment}/> :
      <VerifiedFigure method={method} result={result} duration={duration} onReplayProof={onSeekMoment}/>)}
    <footer className="cp-footer">
      {showAnswer && <div className="cp-answer"><h3>{check ? 'Результат проверки' : 'Ответ'}</h3><p data-testid="solver-answer">{result.answer}</p></div>}
      <div className="cp-actions">
        {guided && !check && <button type="button" className="cp-hide-answer" aria-expanded={answerVisible}
          onClick={() => read({answerVisible:!answerVisible})}>{answerVisible ? 'Скрыть ответ' : 'Показать ответ'}</button>}
        {method === 'whole' && moments.length > 0 && onSeekMoment && <div className="cp-moments" role="group" aria-label="Показать на сцене">
          <span>Показать на сцене</span>{moments.map(moment => <SceneCue key={momentKey(moment)} moment={moment} show={onSeekMoment} compact/>)}
        </div>}
        <button type="button" className="cp-notes" onClick={onNotes}><Icon name="notes" size={17}/>Своё решение</button>
      </div>
    </footer>
  </section>
}
