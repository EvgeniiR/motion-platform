import { useRef, useState } from 'react'
import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import { usePendingLanguageEdit } from '../display/DisplayPreferences'
import type { FormEvent } from 'react'
import { isMeasuredTrain } from '../domain/train'
import { isAccumulation, isCyclic, type Lesson, type Observation } from '../domain/model'
import { q } from '../domain/rational'
import { editableTimeUnit, exact, minutesFromTimeUnit, sceneTimeReading, sceneTimeUnit, timeInUnit } from '../timeline/labels'
import { velocityObservationLabel, velocitySceneUnits } from '../domain/velocityScene'
import { displayUnit } from '../domain/units'
import './observations.css'

type Quantity = Observation['quantity']
type Reading = Omit<Observation, 'id'>
type ObservationDraft = Omit<Reading, 'minutes'> & { id?: string; time: string; timeUnit: 'min' | 'd' }

interface Props {
  lesson: Lesson
  mode: 'graph' | 'table'
  seed?: Reading
  onChange: (observations: Observation[]) => void
}

function sameQuantity(a: Quantity, b: Quantity) {
  return a.kind === b.kind && (a.kind === 'stock' || (b.kind !== 'stock' && a.actorId === b.actorId))
}

function describeQuantity(quantity: Quantity, lesson: Lesson) {
  if (quantity.kind === 'stock') {
    return lesson.scene.environment === 'tank' ? tr('Объём воды', 'Water volume') : tr('Выполненная работа', 'Work completed')
  }
  const actor = lesson.scene.actors.find(item => item.id === quantity.actorId)
  const metric = velocityObservationLabel(lesson.scene, quantity.kind) ?? (
    lesson.scene.independentStocks && quantity.kind === 'position' ? (lesson.scene.environment === 'tank' ? tr('Объём воды в ёмкости', 'Volume in the tank') : tr('Выполненная часть заказа', 'Work completed on this job'))
    : quantity.kind === 'leftEnd' ? tr('Левый конец поезда', 'Left end of the train')
    : quantity.kind === 'position' && isMeasuredTrain(lesson.scene.environment, actor) ? tr('Правый конец поезда', 'Right end of the train')
    : quantity.kind === 'distance' ? tr('Путь', 'Distance traveled')
    : isCyclic(lesson.scene.environment) ? tr('Развёрнутая координата', 'Unwrapped position') : tr('Координата', 'Position'))
  return metric + ' · ' + (actor?.name ?? quantity.actorId)
}

function quantityOptions(lesson: Lesson): Quantity[] {
  if (velocitySceneUnits(lesson.scene)) return lesson.scene.actors.map(actor => ({kind:'position',actorId:actor.id}))
  if (lesson.scene.independentStocks) return lesson.scene.actors.map(actor => ({kind:'position' as const,actorId:actor.id}))
  if (isAccumulation(lesson.scene.environment)) return [{ kind: 'stock' }]
  return lesson.scene.actors.flatMap(actor => {
    const choices: Quantity[] = [{kind:'position',actorId:actor.id},{kind:'distance',actorId:actor.id}]
    if (isMeasuredTrain(lesson.scene.environment, actor)) choices.push({kind:'leftEnd',actorId:actor.id})
    return choices
  })
}

export default function ObservationEditor({ lesson, mode, seed, onChange }: Props) {
  const observations = lesson.observations ?? []
  const unit = displayUnit(lesson.scene.unit)
  const timeUnit = editableTimeUnit(sceneTimeUnit(lesson))
  const [draft, setDraft] = useState<ObservationDraft>()
  const [error, setError] = useState('')
  const initialReading = useRef<ObservationDraft>(undefined)
  const original = initialReading.current
  usePendingLanguageEdit(Boolean(draft && original &&
    (!sameQuantity(draft.quantity, original.quantity) || draft.time !== original.time || draft.value !== original.value)))
  const shown = displayLesson(lesson)
  const choices = quantityOptions(lesson)
  if (draft && !choices.some(choice => sameQuantity(choice, draft.quantity))) choices.push(draft.quantity)

  function edit({ minutes, ...reading }: Reading & { id?: string }) {
    const next = { ...reading, time: timeInUnit(q(minutes), timeUnit).toString(), timeUnit }
    initialReading.current = next
    setError('')
    setDraft(next)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    let minutes, value
    try {
      minutes = minutesFromTimeUnit(q(draft.time), draft.timeUnit)
      value = q(draft.value)
    } catch {
      setError(tr('Введите время и значение числом или обыкновенной дробью.', 'Enter the time and value as numbers or fractions.'))
      return
    }
    if (minutes.cmp(0) < 0 || minutes.cmp(lesson.scene.duration) > 0) {
      setError(tr('Введите время от 0 до {{0}}.', 'Enter a time between 0 and {{0}}.', sceneTimeReading(lesson.scene.duration, draft.timeUnit)))
      return
    }
    if (draft.quantity.kind === 'distance' && value.cmp(0) < 0) {
      setError(tr('Путь должен быть неотрицательным.', 'Distance traveled must be non-negative.'))
      return
    }
    const reading = { quantity: draft.quantity, id: draft.id ?? crypto.randomUUID(), minutes: minutes.toString(), value: value.toString() }
    const next = draft.id === undefined ? [...observations, reading]
      : observations.map(item => item.id === draft.id ? reading : item)
    onChange(next)
    setDraft(undefined)
  }

  return <section className="mo-givens" aria-label={tr('Измерения в условии', 'Measurements given in the problem')}>
    <div className="mo-givens-bar">
      <h3>{tr('Измерения в условии', 'Measurements given in the problem')}{observations.length > 0 && <span> · {observations.length}</span>}</h3>
      {!draft && choices.length > 0 && <button type="button" onClick={() => edit(seed ?? { quantity: choices[0], minutes: '0', value: '' })}>
        {mode === 'graph' ? tr('Добавить точку в условие', 'Add point to the givens') : tr('Добавить значение из таблицы в условие', 'Add table value to the givens')}
      </button>}
    </div>
    {draft && <form className="mo-givens-form" onSubmit={submit}>
      <label>{tr('Величина', 'Quantity')}
        <select autoFocus value={choices.findIndex(choice => sameQuantity(choice, draft.quantity))} onChange={event => {
          setDraft({ ...draft, quantity: choices[Number(event.target.value)], value: '' })
        }}>
          {choices.map((choice, index) => <option key={index} value={index}>{describeQuantity(choice, shown)}</option>)}
        </select>
      </label>
      <label>{tr('Время, {{0}}', 'Time, {{0}}', displayUnit(draft.timeUnit))}<input required value={draft.time} onChange={event => setDraft({ ...draft, time: event.target.value })} /></label>
      <label>{tr('Значение, {{0}}', 'Value, {{0}}', unit)}<input required value={draft.value} onChange={event => setDraft({ ...draft, value: event.target.value })} /></label>
      <div className="mo-givens-actions">
        <button type="submit" className="mo-givens-apply">{draft.id === undefined ? tr('Добавить в условие', 'Add to the problem') : tr('Сохранить измерение', 'Save measurement')}</button>
        <button type="button" onClick={() => setDraft(undefined)}>{tr('Отмена', 'Cancel')}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>}
    {observations.length > 0 && <ul>{observations.map(item => {
      const name = describeQuantity(item.quantity, shown) + ', ' + sceneTimeReading(item.minutes, timeUnit)
      return <li key={item.id}>
        <div><strong>{name}</strong><span>{exact(q(item.value))} {unit}</span></div>
        <button type="button" aria-label={tr('Изменить измерение {{0}}', 'Edit measurement {{0}}', name)} onClick={() => edit(item)}>{tr('Изменить', 'Edit')}</button>
        <button type="button" aria-label={tr('Удалить измерение {{0}}', 'Delete measurement {{0}}', name)} onClick={() => {
          onChange(observations.filter(other => other.id !== item.id))
          if (draft?.id === item.id) setDraft(undefined)
        }}>{tr('Удалить', 'Delete')}</button>
      </li>
    })}</ul>}
  </section>
}
