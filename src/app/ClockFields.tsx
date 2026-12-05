import { tr } from '../i18n/messages'
import { clockStartField, clockTimePattern, setClockStart } from '../domain/clock'
import type { Lesson } from '../domain/model'
import { Field, TransientInput } from './Fields'
import { glyphLabels, newId } from './labels'

type Change = (edit: (draft: Lesson) => void) => void

export function addStandardClock({scene}: Lesson) {
  scene.extent = '360'
  scene.unit = 'deg'
  scene.period = 'minute'
  scene.actors = (['hourHand','minuteHand'] as const).map(glyph => ({
    id: newId('actor'), name: glyphLabels[glyph], glyph,
    color: glyph === 'hourHand' ? '#116b64' : '#b7583b',
    initial: '0', stages: [{id: newId('stage'), start:{kind:'time',minutes:'0'}, rate:glyph==='hourHand' ? '1/2' : '6'}],
  }))
}

export function ClockStartField({ lesson, update }: { lesson: Lesson; update: Change }) {
  if (lesson.scene.environment !== 'clock') return null
  if (!lesson.scene.actors.length && !lesson.scene.landmarks.length) {
    return <div><button type="button" className="wb-secondary" onClick={() => update(addStandardClock)}>{tr('Добавить обычные часы', 'Add a standard clock')}</button></div>
  }
  const clock = clockStartField(lesson)
  if (!clock) return null
  return <Field path="clockStart" label={tr('Начальное время на часах', 'Initial clock time')}>
    <TransientInput path="clockStart" errorMessage={tr('Укажите часы и минуты в формате 3:25.', 'Enter hours and minutes in the format 3:25.')}
      defaultValue={clock.time} readOnly={!clock.editable} required placeholder="3:25"
      pattern={clockTimePattern} aria-label={tr('Начальное время на часах', 'Initial clock time')}
      onChange={e => { const value = e.target.value; if (e.currentTarget.validity.valid) update(n => { setClockStart(n,value) }) }}/>
    <small>{clock.editable ? tr('Часы и минуты, например 3:25.', 'Enter hours and minutes, for example 3:25.') : tr('Начальные положения заданы величинами или формулами. Их можно изменить в разделе «Участники».', 'To change starting positions defined by quantities or formulas, open Participants.')}</small>
  </Field>
}
