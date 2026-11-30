import { useMemo, type KeyboardEvent, type Ref } from 'react'
import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import type { Lesson } from '../domain/model'
import { displayUnit } from '../domain/units'
import type { ProvenCase } from '../solver/facts'
import { q } from '../domain/rational'
import { type ProofMoment } from '../solver/evidence'
import { exact, sceneTimeReading, sceneTimeUnit, type SceneTimeUnit } from '../timeline/labels'
import { DisplayPreferencesButton } from '../display/DisplayPreferences'
import { AuthoredTextNotice, type Automatic, type ProofMethod } from './Notebook'
import { analyzeWorkComparison } from '../solver/workComparison'
import { WorkComparisonFigure } from './WorkComparisonFigure'
import { routeScheme } from '../solver/routeScheme'
import { RouteSchemeReader } from './RouteSchemeReader'
import { VerifiedFigure } from './SolutionMethods'
import { proofMethodAvailability } from './proofMethodAvailability'
import { ProofText } from './ProofText'
import { ModelTableView } from './ModelTableView'
import { Icon } from './ui'
import './classroomProof.css'

function SceneCue({moment, show, timeUnit}: {moment:ProofMoment; show:(moment:ProofMoment) => void; timeUnit:SceneTimeUnit}) {
  const time = sceneTimeReading(moment.minutes, timeUnit)
  return <button type="button" className="cp-replay cp-step-cue" title={moment.caption}
    aria-label={tr('Показать на сцене · {{0}} · {{1}}', 'Show in the scene · {{0}} · {{1}}', time, moment.caption)} onClick={() => show(moment)}>
    <span>{tr('На сцене', 'Show in scene')}</span><span>{time}</span>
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
      <p><ProofText text={check.equation}/></p>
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
  const {result,method,wide} = reading
  const timeUnit = sceneTimeUnit(reading.lesson)
  const scheme = useMemo(() => routeScheme(displayLesson(reading.lesson), result), [reading.lesson, result])
  const {steps} = result
  const evidence = result.status === 'solved' ? result.evidence : undefined
  const available = proofMethodAvailability(evidence)
  const comparison = useMemo(() => {
    if (!reading.lesson.workComparison || result.status === 'inconsistent') return undefined
    try {
      const analysis = analyzeWorkComparison(displayLesson(reading.lesson))
      return Object.keys(analysis.durations).length ? analysis : undefined
    } catch { return undefined }
  }, [reading.lesson,result.status])
  const tableName = comparison?.soloEquation ? tr('Подбор времени', 'Try completion times')
    : comparison ? tr('Сравнение опытов', 'Compare trials') : tr('По моментам', 'By time')
  const methodNames: Record<ProofMethod,string> = {
    whole:tr('Решение', 'Solution'), scheme:tr('По схеме', 'Diagram'),
    table:tableName, graph:tr('График', 'Graph'),
  }
  const check = result.status !== 'solved' && result.status !== 'unreachable' && !steps.some(entry => entry.provenCase)
  const methods = (Object.keys(methodNames) as ProofMethod[]).filter(id =>
    id === 'whole' || (id === 'scheme' && scheme) || (id === 'table' && (available.table || comparison)) || (id === 'graph' && (available.graph || comparison)))
  const answerMoment = result.moment
  const separateAnswerCue = answerMoment && !steps.some(({moment}) => moment && moment.workRun === answerMoment.workRun &&
    q(moment.minutes).cmp(answerMoment.minutes) === 0 && moment.caption === answerMoment.caption &&
    moment.markId === answerMoment.markId && moment.separation?.distance === answerMoment.separation?.distance &&
    moment.separation?.firstId === answerMoment.separation?.firstId && moment.separation?.secondId === answerMoment.separation?.secondId)
  function keydown(event: KeyboardEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('[role=dialog],dialog,[popover]')) return
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      if (wide) read({wide:false})
      else onClose()
    }
  }
  return <section hidden={hidden} className="wb-card wb-analysis wb-proof-classroom" aria-label={tr('Автоматический разбор', 'Automatic solution')} onKeyDown={keydown}>
    <header className="cp-header"><div className="cp-heading"><Icon name="bulb" size={24}/><h2 ref={headingRef} tabIndex={-1}>{tr('Разбор задачи', 'Worked solution')}</h2></div>
      {methods.length > 1 && <div className="cp-methods" role="group" aria-label={tr('Вид разбора', 'Solution view')}>
        {methods.map(id => <button type="button" key={id} aria-pressed={method === id}
          onClick={() => read({method:id})}>{methodNames[id]}</button>)}</div>}
      <div className="cp-utilities"><DisplayPreferencesButton/><button type="button" className="wb-icon cp-width" aria-label={wide ? tr('Вернуть обычный вид разбора', 'Restore solution width') : tr('Развернуть разбор', 'Expand the worked solution')} title={wide ? tr('Вернуть обычный вид разбора', 'Restore solution width') : tr('Развернуть разбор', 'Expand the worked solution')} aria-pressed={wide}
        onClick={() => read({wide:!wide})}><Icon name={wide ? 'collapse' : 'expand'}/></button>
      <button type="button" className="cp-hide" onClick={onClose}>{closeLabel}</button></div>
    </header>
    {custom && <AuthoredTextNotice/>}
    {method === 'whole' && <ol className="cp-whole" aria-label={tr('Все шаги решения', 'All solution steps')}>{steps.map((entry,i) =>
      <li key={i}><span className="cp-number" aria-hidden="true">{i+1}</span>
        <article aria-label={tr('Шаг {{0}}', 'Step {{0}}', i+1)}>{entry.moment && onSeekMoment && <SceneCue moment={entry.moment} show={onSeekMoment} timeUnit={timeUnit}/>}
          <h3>{entry.title}</h3>{entry.body && <p><ProofText text={entry.body}/></p>}
          {entry.model && <ModelTableView model={entry.model} timeUnit={timeUnit} onSeekMoment={onSeekMoment}/>}
          {entry.provenCase && <CaseCheck evidence={entry.provenCase} lesson={reading.lesson} selected={selectedCase === entry.provenCase} canShow={canShowCase(entry.provenCase)} show={onShowCase}/>}</article></li>)}</ol>}
    {method === 'whole' && result.equationSteps && <details className="cp-equations">
      <summary>{result.equationAlternative ? tr('Решение уравнениями', 'Solution using equations')
        : tr('Преобразования уравнения', 'Equation steps')}</summary>
      <ol>{result.equationSteps.map((entry,i) => <li key={i}><strong>{entry.title}</strong>{entry.body && <p><ProofText text={entry.body}/></p>}
        {entry.model && <ModelTableView model={entry.model} timeUnit={timeUnit} onSeekMoment={onSeekMoment}/>}</li>)}</ol>
    </details>}
    {method === 'scheme' && scheme && <RouteSchemeReader scheme={scheme} onSeekMoment={onSeekMoment}/>}
    {(method === 'table' || method === 'graph') && (comparison ?
      <WorkComparisonFigure lesson={reading.lesson} analysis={comparison} method={method} replay={onSeekMoment}/> :
      <VerifiedFigure method={method} result={result} duration={duration} onReplayProof={onSeekMoment}/>)}
    <footer className="cp-footer">
      <div className="cp-answer"><h3>{check ? tr('Результат проверки', 'Check result') : tr('Ответ', 'Answer')}</h3><p data-testid="solver-answer">{method === 'scheme' && scheme ? scheme.answer : result.answer}</p>
        {method === 'whole' && separateAnswerCue && onSeekMoment && <SceneCue moment={answerMoment} show={onSeekMoment} timeUnit={timeUnit}/>}
      </div>
      <div className="cp-actions">
        <button type="button" className="cp-notes" onClick={onNotes}><Icon name="notes" size={17}/>{tr('Своё решение', 'Your solution')}</button>
      </div>
    </footer>
  </section>
}
