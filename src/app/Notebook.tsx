import { useState, type Ref } from 'react'
import type { Lesson } from '../domain/model'
import type { SceneEvent } from '../domain/simulation'
import StudentNotebook from '../notebook/Notebook'
import type { NotebookStep } from '../library/storage'
import { solve } from '../solver/solve'
import type { ProofMoment } from '../solver/evidence'
import { Icon } from './ui'
import { SolutionMethods } from './SolutionMethods'

type Result = ReturnType<typeof solve>

export function useAutomaticSolution(lesson: Lesson, closeReplay: () => void) {
  const [disclosure, setDisclosure] = useState<{lesson: Lesson; result: Result; detailed: boolean; revision: number}>()
  const visible = disclosure?.lesson === lesson ? disclosure : undefined
  function reveal(detailed: boolean) {
    setDisclosure({lesson, result: visible?.result ?? solve(lesson), detailed, revision: (visible?.revision ?? 0) + 1})
  }
  function hide() {
    setDisclosure(undefined)
    closeReplay()
  }
  return { visible, reveal, hide }
}

export function Notebook({lesson, notes, update, currentTime, seek, events, custom, automatic, canSeekProof, onReplayProof, headingRef}: {
  lesson: Lesson; notes: NotebookStep[]; update: (value: NotebookStep[]) => void
  currentTime: () => string; seek: (at: string) => void; events?: readonly SceneEvent[]; custom: boolean
  headingRef: Ref<HTMLHeadingElement>
  automatic: ReturnType<typeof useAutomaticSolution>; canSeekProof: boolean; onReplayProof?: (target: ProofMoment) => void
}) {
  const { visible, reveal, hide } = automatic
  return <div className="wb-pane-body wb-notebook">
    <section className="wb-analysis" aria-label="Автоматический разбор">
      <div className="wb-section-title"><Icon name="bulb"/><h3 ref={headingRef} tabIndex={-1}>Автоматический разбор</h3></div>
      {custom && <p className="wb-hint">Расчёт использует величины и вопрос из настроек сцены. Авторский текст хранится отдельно.</p>}
      {!visible ? <div className="wb-actions"><button className="wb-primary" onClick={() => reveal(false)}>Показать ответ</button>
        <button className="wb-secondary" onClick={() => reveal(true)}>Показать разбор</button></div> :
        <div className="wb-result">
          <strong>{visible.result.status === 'solved' || visible.result.status === 'unreachable' ? 'Ответ' : 'Результат проверки'}</strong>
          <p data-testid="solver-answer">{visible.result.answer}</p>
          {visible.detailed && <SolutionMethods key={visible.revision} result={visible.result} duration={lesson.scene.duration} onSeek={canSeekProof ? seek : undefined} onReplayProof={onReplayProof}/>}
          <div className="wb-actions">{!visible.detailed && <button className="wb-text" onClick={() => reveal(true)}>Показать разбор</button>}
            <button className="wb-text" onClick={hide}>Скрыть</button></div>
        </div>}
    </section>
    <StudentNotebook lesson={lesson} notes={notes} onChange={update} events={events} currentTime={currentTime} onSeek={at => seek(at.toString())}/>
  </div>
}
