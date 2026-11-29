import { displayLesson } from '../content/builtinLocale'
import { usePendingLanguageEdit } from '../display/DisplayPreferences'
import { tr } from '../i18n/messages'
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

function errorMessage(reason: LandmarkEditError['reason']) {
  switch (reason) {
    case 'read-only': return tr('Измените источник координаты в настройках сцены.', 'Change the source of this coordinate in scene settings.')
    case 'number': return tr('Введите число или дробь, например 3/2.', 'Enter a number or a fraction such as 3/2.')
    case 'bounds': return tr('Значение выходит за заданные границы величины.', 'This value is outside the allowed range.')
  }
}

export function LandmarkEditor({actions, ...plate}: LinearPlateProps & {actions: EditLandmarks}) {
  const lesson = actions.authoredLesson
  const display = displayLesson(lesson)
  const marks = display.scene.landmarks
  const [choice,setChoice] = useState(marks[0].id)
  const selected = marks.find(m => m.id === choice) ?? marks[0]
  const source = landmarkSource(display, selected)
  const [entry,setEntry] = useState<string>()
  usePendingLanguageEdit(source.editable && entry !== undefined && entry !== source.value)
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
    } catch (e) { setError(e instanceof LandmarkEditError ? errorMessage(e.reason) : describeDomainError(e)) }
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
    <form className="mp-landmark-editor" aria-label={tr('Перемещение отметки', 'Move landmark')} onSubmit={e => { e.preventDefault(); save(selected.id, text) }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); actions.close() } }}>
      <label>{tr('Выбранная отметка', 'Selected landmark')}<select aria-label={tr('Выбранная отметка', 'Selected landmark')} value={selected.id} onChange={e => select(e.target.value)}>
        {marks.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select></label>
      {source.editable && <label>{tr('Координата,', 'Position,')} {displayUnit(source.unit)}<input ref={input} value={text} onChange={e => {
        setEntry(e.target.value)
        setError('')
      }} autoComplete="off" spellCheck={false}/></label>}
      <div className="mp-landmark-actions">
        {source.editable && <button type="submit" className="wb-primary">{tr('Применить', 'Apply')}</button>}
        <button type="button" className="wb-secondary" onClick={actions.close}>{tr('Отмена', 'Cancel')}</button>
      </div>
      {!source.editable && <p className="mp-landmark-reading" aria-live="polite">
        <strong>{selected.label}</strong>{' · '}{resolveStatementQuantity(display, selected.at, display.scene.unit).text}
      </p>}
      <p>{source.editable ?
        (entry !== undefined ? tr('Предпросмотр. Отпустите отметку или нажмите «Применить», чтобы пересчитать сцену.', 'Preview. Release the landmark or select Apply to recalculate the scene.') :
          (source.parameterLabel ? tr('Связанная величина «{{0}}». ', 'Linked quantity “{{0}}”. ', source.parameterLabel) : '') + tr('Перетащите отметку или введите точную координату.', 'Drag the landmark or enter its exact position.')) :
        source.reason === 'formula' ? tr('Координата вычисляется по формуле. Измените её в настройках сцены.', 'A formula determines this position. Edit it in scene settings.') :
          tr('Координата зависит от неизвестной величины. Её источник доступен в настройках сцены.', 'This position depends on an unknown quantity. Open scene settings to see its source.')}</p>
      {error && <p role="alert" className="wb-error">{error}</p>}
    </form>
    <div className="mp-landmark-canvas"><LinearPlate {...plate} authoredLesson={lesson} controls={{selected: selected.id, preview, select,
      change: (id,at) => fromScene(id,at,false), commit: (id,at) => fromScene(id,at,true), cancel: actions.close}}/></div>
  </>
}
