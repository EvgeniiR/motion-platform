import { useRef, useState } from 'react'
import { resolveStatementQuantity } from '../content/statementNodes'
import { q, type Rational } from '../domain/rational'
import { displayUnit } from '../domain/units'
import { describeDomainError } from '../domain/validation'
import { LinearPlate, type LinearPlateProps } from './LinearPlate'
import { LandmarkEditError, landmarkSource, moveLandmark } from './landmarkEditing'
import './landmarkEditor.css'

export interface EditLandmarks {
  authoredLesson: LinearPlateProps['lesson']
  apply: (lesson: LinearPlateProps['lesson']) => void
  close: () => void
}

const errors = { 'read-only': 'Измените источник координаты в настройках сцены.', number: 'Введите число или дробь, например 3/2.', bounds: 'Значение выходит за заданные границы величины.' }

export function LandmarkEditor({actions, ...plate}: LinearPlateProps & {actions: EditLandmarks}) {
  const lesson = actions.authoredLesson
  const marks = lesson.scene.landmarks
  const [choice,setChoice] = useState(marks[0].id)
  const selected = marks.find(m => m.id === choice) ?? marks[0]
  const source = landmarkSource(lesson, selected)
  const [entry,setEntry] = useState<string>()
  const [error,setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const text = entry ?? (source.editable ? source.value : '')
  function select(id: string, focusInput = false) {
    setChoice(id)
    setEntry(undefined)
    setError('')
    if (focusInput) requestAnimationFrame(() => input.current?.focus())
  }
  function save(id: string, amount: string) {
    try {
      const next = moveLandmark(lesson, id, amount)
      if (next !== lesson) actions.apply(next)
      actions.close()
    } catch (e) { setError(e instanceof LandmarkEditError ? errors[e.reason] : describeDomainError(e)) }
  }
  function fromScene(id: string, coordinate: Rational, commit: boolean) {
    const mark = marks.find(m => m.id === id)
    if (!mark) return
    const target = landmarkSource(lesson, mark)
    if (!target.editable) return
    const amount = coordinate.div(target.scenePerUnit).toString()
    setChoice(id)
    setEntry(amount)
    setError('')
    if (commit) save(id, amount)
  }
  let preview: Rational | undefined
  if (source.editable && entry !== undefined) {
    try { preview = q(entry).mul(source.scenePerUnit) } catch { /* The field may contain an unfinished fraction. */ }
  }
  return <>
    <form className="mp-landmark-editor" aria-label="Перемещение отметки" onSubmit={e => { e.preventDefault(); save(selected.id, text) }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); actions.close() } }}>
      <label>Выбранная отметка<select aria-label="Выбранная отметка" value={selected.id} onChange={e => select(e.target.value)}>
        {marks.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select></label>
      {source.editable && <label>Координата, {displayUnit(source.unit)}<input ref={input} value={text} onChange={e => {
        setEntry(e.target.value)
        setError('')
      }} autoComplete="off" spellCheck={false}/></label>}
      <div className="mp-landmark-actions">
        {source.editable && <button type="submit" className="wb-primary">Применить</button>}
        <button type="button" className="wb-secondary" onClick={actions.close}>Отмена</button>
      </div>
      {!source.editable && <p className="mp-landmark-reading" aria-live="polite">
        <strong>{selected.label}</strong>{' · '}{resolveStatementQuantity(lesson, selected.at, lesson.scene.unit).text}
      </p>}
      <p>{source.editable ?
        (entry !== undefined ? 'Предпросмотр. Отпустите отметку или нажмите «Применить», чтобы пересчитать сцену.' :
          (source.parameterLabel ? 'Связанная величина «' + source.parameterLabel + '». ' : '') + 'Перетащите отметку или введите точную координату.') :
        source.reason === 'formula' ? 'Координата вычисляется по формуле. Измените её в настройках сцены.' :
          'Координата зависит от неизвестной величины. Её источник доступен в настройках сцены.'}</p>
      {error && <p role="alert" className="wb-error">{error}</p>}
    </form>
    <div className="mp-landmark-canvas"><LinearPlate {...plate} authoredLesson={lesson} controls={{selected: selected.id, preview, select,
      change: (id,at) => fromScene(id,at,false), commit: (id,at) => fromScene(id,at,true), cancel: actions.close}}/></div>
  </>
}
