import { useMemo, useState } from 'react'
import type { Lesson } from '../domain/model'
import { compileScene, type SceneEvent } from '../domain/simulation'
import { illustrationIssues } from '../domain/illustration'
import StudentNotebook from '../notebook/Notebook'
import type { NotebookStep } from '../library/storage'
import { solve } from '../solver/solve'
import { Icon } from './ui'
import { SolutionMethods } from './SolutionMethods'

type Result = ReturnType<typeof solve>

export function Notebook({lesson, notes, update, currentTime, seek, canMeasure, events, custom}: {
  lesson: Lesson; notes: NotebookStep[]; update: (value: NotebookStep[]) => void
  currentTime: () => string; seek: (at: string) => void; canMeasure: boolean; events: readonly SceneEvent[]; custom: boolean
}) {
  const [disclosure, setDisclosure] = useState<{lesson: Lesson; result: Result; detailed: boolean}>()
  const visible = disclosure?.lesson === lesson ? disclosure : undefined
  const canSeekProof = useMemo(() => {
    if (!canMeasure || !visible?.detailed) return false
    if (visible.result.evidence?.kind !== 'trainPassage' || lesson.parameters.every(p => p.given)) return true
    return illustrationIssues(lesson, compileScene(lesson)).length === 0
  }, [lesson, visible, canMeasure])
  function reveal(detailed: boolean) {
    setDisclosure({lesson, result: visible?.result ?? solve(lesson), detailed})
  }
  return <div className="wb-pane-body wb-notebook">
    <StudentNotebook lesson={lesson} notes={notes} onChange={update} events={events} currentTime={canMeasure ? currentTime : undefined} onSeek={at => seek(at.toString())}/>
    <section className="wb-analysis">
      <div className="wb-section-title"><Icon name="bulb"/><h3>Разбор задачи</h3></div>
      {custom && <p className="wb-hint">Расчёт использует величины и вопрос из настроек сцены. Авторский текст хранится отдельно.</p>}
      {!visible ? <div className="wb-actions"><button className="wb-primary" onClick={() => reveal(false)}>Показать ответ</button>
        <button className="wb-secondary" onClick={() => reveal(true)}>Показать разбор</button></div> :
        <div className="wb-result">
          <strong>{visible.result.status === 'solved' || visible.result.status === 'unreachable' ? 'Ответ' : 'Результат проверки'}</strong>
          <p data-testid="solver-answer">{visible.result.answer}</p>
          {visible.detailed && <SolutionMethods result={visible.result} duration={lesson.scene.duration} onSeek={canSeekProof ? seek : undefined}/>}
          <div className="wb-actions">{!visible.detailed && <button className="wb-text" onClick={() => reveal(true)}>Показать разбор</button>}
            <button className="wb-text" onClick={() => setDisclosure(undefined)}>Скрыть</button></div>
        </div>}
    </section>
  </div>
}
