import { useEffect, useMemo, useState } from 'react'
import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import { appLocale } from '../i18n/locale'
import type { Lesson, WorkRun } from '../domain/model'
import type { SceneEvent } from '../domain/simulation'
import StudentNotebook from '../notebook/Notebook'
import type { NotebookReading } from '../notebook/NotebookPresentation'
import type { NotebookProps } from '../notebook/Notebook'
import type { NotebookStep } from '../library/storage'
import { solve, type Solution } from '../solver/solve'
import { Icon } from './ui'

export type ProofMethod = 'whole' | 'steps' | 'table' | 'graph'
interface Reading { step: number; method: ProofMethod; wide: boolean; answerVisible: boolean }
interface Disclosure extends Reading { lesson: Lesson; mode: 'hidden' | 'answer' | 'proof' }

export function useAutomaticSolution(lesson: Lesson, closeReplay: () => void) {
  const locale = appLocale()
  const getResult = useMemo(() => {
    let result: Solution | undefined
    return () => result ??= solve(displayLesson(lesson))
  }, [lesson, locale])
  const [disclosure, setDisclosure] = useState<Disclosure>()
  useEffect(() => {
    setDisclosure(previous => previous?.lesson === lesson ? previous : undefined)
  }, [lesson])
  const current = disclosure?.lesson === lesson ? disclosure : undefined
  const visible = useMemo(() => current && current.mode !== 'hidden'
    ? {...current, result: getResult()} : undefined, [current, getResult])
  function reveal(detailed: boolean, method?: 'steps'|'whole') {
    setDisclosure({lesson, mode: detailed ? 'proof' : 'answer',
      step: method === 'steps' ? 0 : current?.step ?? 0, method: method ?? current?.method ?? 'whole', wide: current?.wide ?? false,
      answerVisible: !detailed || (method !== 'steps' && (current?.answerVisible ?? false))})
  }
  function read(update: Partial<Reading>) {
    setDisclosure(previous => previous?.lesson === lesson ? {...previous, ...update} : previous)
  }
  function hide() {
    setDisclosure(undefined)
    closeReplay()
  }
  function fold() {
    setDisclosure(previous => previous?.lesson === lesson
      ? {...previous, mode:'hidden'} : previous)
  }
  return { visible, reveal, hide, read, fold, getResult }
}

export type Automatic = ReturnType<typeof useAutomaticSolution>

export function AuthoredTextNotice() {
  return <p className="wb-proof-notice">{tr('Разбор опирается на величины и вопрос из настроек сцены. Сверьте их с авторским условием.', 'The worked solution uses the quantities and question from the scene settings. Check them against the written problem statement.')}</p>
}

export function Notebook({lesson, notes, update, currentTime, seek, openObservation, events, custom, automatic, openProof, reading, run, presentation, onPresentationChange, loadComparison}: {
  loadComparison?: NotebookProps['loadComparison']
  openObservation?: (step:NotebookStep) => void
  lesson: Lesson; notes: NotebookStep[]; update: (value: NotebookStep[]) => void
  run?: WorkRun; currentTime: () => string; seek: (at: string, run?: WorkRun) => void; events?: readonly SceneEvent[]; custom: boolean
  automatic: Automatic; openProof: () => void; reading: boolean
  presentation?: NotebookReading; onPresentationChange: (reading?:NotebookReading) => void
}) {
  const { visible, reveal, hide } = automatic
  return <div className="wb-pane-body wb-notebook">
    <StudentNotebook loadComparison={loadComparison} presentation={presentation} onPresentationChange={onPresentationChange} lesson={lesson} notes={notes} onChange={update} events={events} onOpenObservation={openObservation} currentTime={currentTime} run={run} onSeek={(at, run) => seek(at.toString(), run)}/>
    {!reading && !presentation && lesson.question.kind !== 'custom' && <section className="wb-analysis wb-notebook-analysis" aria-label={tr('Автоматический разбор', 'Automatic solution')}>
      <div className="wb-section-title"><Icon name="bulb"/><h3>{tr('Автоматический разбор', 'Automatic solution')}</h3></div>
      {custom && <AuthoredTextNotice/>}
      {visible && <div className="wb-answer-only">
        <strong>{visible.result.status === 'solved' || visible.result.status === 'unreachable' || visible.result.steps.some(step => step.provenCase) ? tr('Ответ', 'Answer') : tr('Результат проверки', 'Check result')}</strong>
        <p data-testid="solver-answer">{visible.result.answer}</p>
      </div>}
      <div className="wb-actions">
        {!visible && <button type="button" className="wb-text" onClick={() => reveal(false)}>{tr('Показать ответ', 'Show answer')}</button>}
        <button type="button" data-notebook-proof className="wb-secondary" onClick={openProof}>{tr('Показать разбор', 'Show solution')}</button>
        {visible && <button type="button" className="wb-text" onClick={hide}>{tr('Скрыть', 'Hide')}</button>}
      </div>
    </section>}
  </div>
}
