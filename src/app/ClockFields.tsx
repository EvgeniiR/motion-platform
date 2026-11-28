import { clockStartField, clockTimePattern, setClockStart } from '../domain/clock'
import type { Lesson } from '../domain/model'
import { Field } from './Fields'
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
