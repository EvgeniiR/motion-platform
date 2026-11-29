import { useEffect, useMemo, useState } from 'react'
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
interface Disclosure extends Reading { lesson: Lesson; result: Solution; mode: 'hidden' | 'answer' | 'proof' }

export function useAutomaticSolution(lesson: Lesson, closeReplay: () => void) {
  const getResult = useMemo(() => {
    let result: Solution | undefined
    return () => result ??= solve(lesson)
  }, [lesson])
  const [disclosure, setDisclosure] = useState<Disclosure>()
  useEffect(() => {
    setDisclosure(previous => previous?.lesson === lesson ? previous : undefined)
  }, [lesson])
  const current = disclosure?.lesson === lesson ? disclosure : undefined
  const visible = current?.mode !== 'hidden' ? current : undefined
  function reveal(detailed: boolean, method?: 'steps'|'whole') {
    setDisclosure({lesson, result: getResult(), mode: detailed ? 'proof' : 'answer',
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
  return <p className="wb-proof-notice">Расчёт использует величины и вопрос из настроек сцены. Авторский текст хранится отдельно.</p>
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
    {!reading && !presentation && lesson.question.kind !== 'custom' && <section className="wb-analysis wb-notebook-analysis" aria-label="Автоматический разбор">
      <div className="wb-section-title"><Icon name="bulb"/><h3>Автоматический разбор</h3></div>
      {custom && <AuthoredTextNotice/>}
      {visible && <div className="wb-answer-only">
        <strong>{visible.result.status === 'solved' || visible.result.status === 'unreachable' || visible.result.steps.some(step => step.provenCase) ? 'Ответ' : 'Результат проверки'}</strong>
        <p data-testid="solver-answer">{visible.result.answer}</p>
      </div>}
      <div className="wb-actions">
        {!visible && <button type="button" className="wb-text" onClick={() => reveal(false)}>Показать ответ</button>}
        <button type="button" data-notebook-proof className="wb-secondary" onClick={openProof}>Показать разбор</button>
        {visible && <button type="button" className="wb-text" onClick={hide}>Скрыть</button>}
      </div>
    </section>}
  </div>
}
