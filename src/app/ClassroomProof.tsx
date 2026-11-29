import { useMemo, useRef, type KeyboardEvent, type Ref } from 'react'
import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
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
import { proofMethodAvailability } from './proofMethodAvailability'
import { Icon } from './ui'
import './classroomProof.css'

// Keep a calculation together when prose wraps beside the scene.
function proofText(body: string) {
  return body.split(/([−-]?\d+(?:[.,/]\d+)*(?:\s*[+−×·÷=]\s*[−-]?\d+(?:[.,/]\d+)*)+(?:°(?:\/(?:мин|min))?)?)/u)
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
  const time = tr('{{0}} мин', '{{0}} min', exact(q(moment.minutes)))
  return <button type="button" className="cp-replay" title={moment.caption}
    aria-label={tr('Показать на сцене · {{0}} · {{1}}', 'Show in the scene · {{0}} · {{1}}', time, moment.caption)} onClick={() => show(moment)}>
    {!compact && <Icon name="compass" size={18}/>}
    {compact ? <>{moment.caption} · <strong>{time}</strong></> : <>{tr('Показать на сцене', 'Show in the scene')} · <strong>{time}</strong></>}
  </button>
}

function CaseCheck({evidence, lesson, canShow, selected, show}: {
  evidence:ProvenCase; lesson:Lesson; canShow:boolean; selected:boolean; show:(value:ProvenCase) => void
}) {
  const shownLesson = displayLesson(lesson)
  return <div className="cp-case-check">
    {evidence.checks.map(check => <div key={check.relationId}>
      {check.soloTimes.length > 0 && <>
        <p className="cp-solo-times">{check.soloTimes.every(t => t.amount === check.soloTimes[0].amount)
          ? tr('Время на {{0}} {{1}}', 'Time for {{0}} {{1}}', exact(q(check.soloTimes[0].amount)), displayUnit(lesson.scene.unit)) : tr('Время самостоятельной работы', 'Time working alone')}</p>
        <dl>{check.soloTimes.map((term, i) =>
        <div key={i}><dt>{shownLesson.scene.actors.find(actor => actor.id === term.actorId)?.name}</dt>
          <dd>{exact(q(term.duration))} {displayUnit(term.unit)}</dd></div>)}</dl></>}
      <p>{proofText(check.equation)}</p>
    </div>)}
    {canShow ? <button type="button" className="cp-replay" aria-pressed={selected} onClick={() => show(evidence)}><Icon name="compass" size={17}/>{selected ? tr('Показано на сцене', 'Shown in the scene') : tr('Проверить на сцене', 'Check in the scene')}</button>
      : <p className="cp-case-limitation">{tr('По этим значениям нельзя показать всю сцену.', 'These values only determine part of the scene.')}</p>}
  </div>
}

export function ClassroomProof({hidden, selectedCase, canShowCase, onShowCase, reading, read, headingRef, duration, custom, closeLabel, onClose, onNotes, onSeekMoment}: {
  hidden?:boolean; selectedCase?:ProvenCase; canShowCase:(value:ProvenCase) => boolean; onShowCase:(value:ProvenCase) => void
  reading: NonNullable<Automatic['visible']>; read: Automatic['read']; headingRef: Ref<HTMLHeadingElement>
  duration: string; custom: boolean; closeLabel: string; onClose: () => void; onNotes: () => void; onSeekMoment?: (moment: ProofMoment) => void
}) {
  const {result,step,method,wide,answerVisible} = reading
  const methodNames: Record<ProofMethod,string> = {
    whole:tr('Целиком', 'Full solution'), steps:tr('По шагам', 'Step by step'),
    table:tr('Таблица', 'Table'), graph:tr('График', 'Graph'),
  }
  const {steps} = result
  const current = steps[step]
  const content = useRef<HTMLElement>(null)
  const evidence = result.status === 'solved' ? result.evidence : undefined
  const available = proofMethodAvailability(evidence)
  const comparison = useMemo(() => {
    if (!reading.lesson.workComparison || result.status === 'inconsistent') return undefined
    try {
      const analysis = analyzeWorkComparison(displayLesson(reading.lesson))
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
      if (wide) read({wide:false})
      else onClose()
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
  return <section hidden={hidden} className="wb-card wb-analysis wb-proof-classroom" aria-label={tr('Автоматический разбор', 'Automatic solution')} onKeyDown={keydown}>
    <header className="cp-header"><div className="cp-heading"><Icon name="bulb" size={24}/><h2 ref={headingRef} tabIndex={-1}>{tr('Разбор задачи', 'Worked solution')}</h2></div>
      <div className="cp-methods" role="group" aria-label={tr('Способ решения', 'Solution method')}>{(Object.keys(methodNames) as ProofMethod[])
        .filter(id => id === 'whole' || (id === 'steps' && (steps.length > 1 || guided)) || (id === 'table' && (available.table || comparison)) ||
          (id === 'graph' && (available.graph || comparison)))
        .map(id => <button type="button" key={id} aria-pressed={method === id}
          onClick={() => id === 'steps' ? showStep(step) : read({method:id})}>{methodNames[id]}</button>)}</div>
      {custom && guided && <details className="cp-source">
        <summary>{tr('Решение по данным сцены', 'Solution based on scene settings')}</summary><AuthoredTextNotice/>
      </details>}
      <div className="cp-utilities"><DisplayPreferencesButton/><button type="button" className="wb-icon cp-width" aria-label={wide ? tr('Вернуть обычный вид разбора', 'Restore solution width') : tr('Развернуть разбор', 'Expand the worked solution')} title={wide ? tr('Вернуть обычный вид разбора', 'Restore solution width') : tr('Развернуть разбор', 'Expand the worked solution')} aria-pressed={wide}
        onClick={() => read({wide:!wide})}><Icon name={wide ? 'collapse' : 'expand'}/></button>
      <button type="button" className="cp-hide" onClick={onClose}>{closeLabel}</button></div>
    </header>
    {custom && !guided && <AuthoredTextNotice/>}
    {method === 'whole' && <ol className="cp-whole" aria-label={tr('Все шаги решения', 'All solution steps')}>{steps.map((entry,i) =>
      <li key={i}><span className="cp-number" aria-hidden="true">{i+1}</span>
        <article aria-label={tr('Шаг {{0}}', 'Step {{0}}', i+1)}><h3>{entry.title}</h3><p>{proofText(entry.body)}</p>
          {entry.provenCase && <CaseCheck evidence={entry.provenCase} lesson={reading.lesson} selected={selectedCase === entry.provenCase} canShow={canShowCase(entry.provenCase)} show={onShowCase}/>}</article></li>)}</ol>}
    {method === 'whole' && result.equationSteps && <details className="cp-equations">
      <summary>{tr('Решение уравнениями', 'Solution using equations')}</summary>
      <ol>{result.equationSteps.map((entry,i) => <li key={i}><strong>{entry.title}</strong><p>{proofText(entry.body)}</p></li>)}</ol>
    </details>}
    {guided && current && <>
      <div className="cp-nav" role="group" aria-label={tr('Навигация по шагам', 'Step navigation')}>
        <button type="button" className="cp-prev" aria-label={tr('Предыдущий шаг', 'Previous step')} disabled={step === 0} onClick={() => showStep(step-1)}>←</button>
        <label className="cp-progress"><span aria-hidden="true">{tr('Шаг {{0}} из {{1}}', 'Step {{0}} of {{1}}', step+1, steps.length)} ▾</span><select aria-label={tr('Перейти к шагу', 'Go to step')} value={step} onChange={event => showStep(Number(event.target.value))}>
          {steps.map((entry,i) => <option key={i} value={i}>{tr('Шаг {{0}} из {{1}}', 'Step {{0}} of {{1}}', i+1, steps.length)} · {entry.title}</option>)}</select></label>
        <button className="cp-next" type="button" aria-label={tr('Следующий шаг', 'Next step')} disabled={step === steps.length-1} onClick={() => showStep(step+1)}>{tr('Далее', 'Next')} <span aria-hidden="true">→</span></button>
      </div>
      <article className="cp-step" tabIndex={-1} ref={content} aria-label={tr('Шаг {{0}}', 'Step {{0}}', step+1)} aria-live="polite">
        <h3>{current.title}</h3><div className="cp-step-body">{stepParagraphs(current.body).map(({math,text},i) =>
          <p key={i} className={math ? 'cp-math' : undefined}>{proofText(text)}</p>)}</div>
        {current.provenCase && <CaseCheck evidence={current.provenCase} lesson={reading.lesson} selected={selectedCase === current.provenCase} canShow={canShowCase(current.provenCase)} show={onShowCase}/>}
        {current.moment && onSeekMoment && <SceneCue moment={current.moment} show={onSeekMoment}/>}
        {!current.provenCase && !current.moment && onSeekMoment && <p className="cp-no-moment">{tr('Для этого шага нет момента на шкале времени.', 'There’s no scene time for this step.')}</p>}
      </article>
    </>}
    {(method === 'table' || method === 'graph') && (comparison ?
      <WorkComparisonFigure lesson={reading.lesson} analysis={comparison} method={method} replay={onSeekMoment}/> :
      <VerifiedFigure method={method} result={result} duration={duration} onReplayProof={onSeekMoment}/>)}
    <footer className="cp-footer">
      {showAnswer && <div className="cp-answer"><h3>{check ? tr('Результат проверки', 'Check result') : tr('Ответ', 'Answer')}</h3><p data-testid="solver-answer">{result.answer}</p></div>}
      <div className="cp-actions">
        {guided && !check && <button type="button" className="cp-hide-answer" aria-expanded={answerVisible}
          onClick={() => read({answerVisible:!answerVisible})}>{answerVisible ? tr('Скрыть ответ', 'Hide answer') : tr('Показать ответ', 'Show answer')}</button>}
        {method === 'whole' && moments.length > 0 && onSeekMoment && <div className="cp-moments" role="group" aria-label={tr('Показать на сцене', 'Show in the scene')}>
          <span>{tr('Показать на сцене', 'Show in the scene')}</span>{moments.map(moment => <SceneCue key={momentKey(moment)} moment={moment} show={onSeekMoment} compact/>)}
        </div>}
        <button type="button" className="cp-notes" onClick={onNotes}><Icon name="notes" size={17}/>{tr('Своё решение', 'Your solution')}</button>
      </div>
    </footer>
  </section>
}
