import { clockStartField, clockTimePattern, setClockStart } from '../domain/clock'
import { isCyclic, type Lesson, type Question } from '../domain/model'
import { displayUnit } from '../domain/units'
import { Field, ScalarField } from './Fields'
import { glyphLabels, newId } from './labels'

type Change = (edit: (draft: Lesson) => void) => void

export function ClockStartField({ lesson, update }: { lesson: Lesson; update: Change }) {
  if (lesson.scene.environment !== 'clock') return null
  if (!lesson.scene.actors.length && !lesson.scene.landmarks.length) {
    function addStandardClock() {
      update(({ scene }) => {
        scene.extent = '360'
        scene.unit = 'deg'
        scene.period = 'minute'
        scene.actors = (['hourHand','minuteHand'] as const).map(glyph => ({
          id: newId('actor'), name: glyphLabels[glyph], glyph,
          color: glyph === 'hourHand' ? '#116b64' : '#b7583b',
          initial: '0', stages: [{id: newId('stage'), start:{kind:'time',minutes:'0'}, rate:glyph==='hourHand' ? '1/2' : '6'}],
        }))
      })
    }
    return <div><button type="button" className="wb-secondary" onClick={addStandardClock}>Добавить обычные часы</button></div>
  }
  const clock = clockStartField(lesson)
  if (!clock) return null
  return <Field label="Начальное время на часах">
    <input data-transient defaultValue={clock.time} readOnly={!clock.editable} required placeholder="3:25"
      pattern={clockTimePattern} aria-label="Начальное время на часах"
      onChange={e => { const value = e.target.value; if (e.currentTarget.validity.valid) update(n => { setClockStart(n,value) }) }}/>
    <small>{clock.editable ? 'Часы и минуты, например 3:25.' : 'Начальные положения заданы величинами или формулами. Их можно изменить в разделе «Участники».'}</small>
  </Field>
}

export function CyclicQuestionFields({ lesson, question, set }: {
  lesson: Lesson
  question: Extract<Question, {kind:'firstCoincidence'}>
  set: (q: Question) => void
}) {
  const unit = displayUnit(lesson.scene.unit, 'en')
  const angular = lesson.scene.environment === 'clock' && (unit === '°' || unit === 'turn')
  return <>
    <Field path="question.ordinal" label="Номер события"><input data-transient type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required
      defaultValue={question.ordinal ?? 1} onChange={e => {
        const ordinal = e.currentTarget.valueAsNumber
        if (Number.isSafeInteger(ordinal) && ordinal > 0) set({...question, ordinal})
      }}/></Field>
    {isCyclic(lesson.scene.environment) && <div><ScalarField path="question.separation" unit={lesson.scene.unit} label={(angular ? 'Меньший угол, ' : 'Длина меньшей дуги, ') + displayUnit(lesson.scene.unit)}
      value={question.separation ?? '0'} parameters={lesson.parameters} set={separation => set({...question, separation})}/>
      <small>0 означает совпадение. Наибольшее значение — половина оборота.</small></div>}
  </>
}
