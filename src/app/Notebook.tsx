import { useState } from 'react'
import type { Lesson } from '../domain/model'
import type { SceneEvent } from '../domain/simulation'
import StudentNotebook from '../notebook/Notebook'
import type { NotebookStep } from '../library/storage'
import { solve, type Solution } from '../solver/solve'
import { Icon } from './ui'

export type ProofMethod = 'steps' | 'table' | 'graph'
interface Reading { step: number; method: ProofMethod; overview: boolean; wide: boolean }
interface Disclosure extends Reading { lesson: Lesson; result: Solution; mode: 'hidden' | 'answer' | 'proof' }

export function useAutomaticSolution(lesson: Lesson, closeReplay: () => void) {
  const [disclosure, setDisclosure] = useState<Disclosure>()
  const current = disclosure?.lesson === lesson ? disclosure : undefined
  const visible = current?.mode !== 'hidden' ? current : undefined
  function reveal(detailed: boolean) {
    setDisclosure({lesson, result: current?.result ?? solve(lesson), mode: detailed ? 'proof' : 'answer',
      step: current?.step ?? 0, method: 'steps', overview: false, wide: current?.wide ?? false})
  }
  function read(update: Partial<Reading>) {
    setDisclosure(previous => previous?.lesson === lesson ? {...previous, ...update} : previous)
  }
  function hide() {
    setDisclosure(previous => previous?.lesson === lesson ? {...previous, mode: 'hidden'} : previous)
    closeReplay()
  }
  return { visible, reveal, hide, read }
}

export type Automatic = ReturnType<typeof useAutomaticSolution>

export function AuthoredTextNotice() {
  return <p className="wb-proof-notice">Расчёт использует величины и вопрос из настроек сцены. Авторский текст хранится отдельно.</p>
}

export function Notebook({lesson, notes, update, currentTime, seek, events, custom, automatic, openProof, reading}: {
  lesson: Lesson; notes: NotebookStep[]; update: (value: NotebookStep[]) => void
  currentTime: () => string; seek: (at: string) => void; events?: readonly SceneEvent[]; custom: boolean
  automatic: Automatic; openProof: () => void; reading: boolean
}) {
  const { visible, reveal, hide } = automatic
  return <div className="wb-pane-body wb-notebook">
    <StudentNotebook lesson={lesson} notes={notes} onChange={update} events={events} currentTime={currentTime} onSeek={at => seek(at.toString())}/>
    {!reading && <section className="wb-analysis" aria-label="Автоматический разбор">
      <div className="wb-section-title"><Icon name="bulb"/><h3>Автоматический разбор</h3></div>
      {custom && <AuthoredTextNotice/>}
      {visible && <div className="wb-answer-only">
        <strong>{visible.result.status === 'solved' || visible.result.status === 'unreachable' ? 'Ответ' : 'Результат проверки'}</strong>
        <p data-testid="solver-answer">{visible.result.answer}</p>
      </div>}
      <div className="wb-actions">
        {!visible && <button type="button" className="wb-primary" onClick={() => reveal(false)}>Показать ответ</button>}
        <button type="button" data-notebook-proof className="wb-secondary" onClick={openProof}>Показать разбор</button>
        {visible && <button type="button" className="wb-text" onClick={hide}>Скрыть</button>}
      </div>
    </section>}
  </div>
}
