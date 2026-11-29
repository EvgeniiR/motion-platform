import { useState } from 'react'
import type { FormEvent } from 'react'
import { isMeasuredTrain } from '../domain/train'
import { isAccumulation, isCyclic, type Lesson, type Observation } from '../domain/model'
import { q } from '../domain/rational'
import { exact } from '../timeline/labels'
import { displayUnit } from '../domain/units'
import './observations.css'

type Quantity = Observation['quantity']
type Reading = Omit<Observation, 'id'>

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
    return lesson.scene.environment === 'tank' ? 'Объём воды' : 'Выполненная работа'
  }
  const actor = lesson.scene.actors.find(item => item.id === quantity.actorId)
  const metric = lesson.scene.independentStocks && quantity.kind === 'position' ? 'Количество в опыте'
    : quantity.kind === 'leftEnd' ? 'Левый конец поезда'
    : quantity.kind === 'position' && isMeasuredTrain(lesson.scene.environment, actor) ? 'Правый конец поезда'
    : quantity.kind === 'distance' ? 'Путь'
    : isCyclic(lesson.scene.environment) ? 'Развёрнутая координата' : 'Координата'
  return metric + ' · ' + (actor?.name ?? quantity.actorId)
}

function quantityOptions(lesson: Lesson): Quantity[] {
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
  const [draft, setDraft] = useState<(Reading & { id?: string })>()
  const [error, setError] = useState('')
  const choices = quantityOptions(lesson)
  if (draft && !choices.some(choice => sameQuantity(choice, draft.quantity))) choices.push(draft.quantity)

  function edit(reading: Reading & { id?: string }) {
    setError('')
    setDraft({ ...reading })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    let minutes, value
    try {
      minutes = q(draft.minutes)
      value = q(draft.value)
    } catch {
      setError('Введите время и значение числом или обыкновенной дробью.')
      return
    }
    if (minutes.cmp(0) < 0 || minutes.cmp(lesson.scene.duration) > 0) {
      setError('Введите время от 0 до ' + exact(q(lesson.scene.duration)) + ' мин.')
      return
    }
    if (draft.quantity.kind === 'distance' && value.cmp(0) < 0) {
      setError('Путь должен быть неотрицательным.')
      return
    }
    const reading = { ...draft, id: draft.id ?? crypto.randomUUID(), minutes: minutes.toString(), value: value.toString() }
    const next = draft.id === undefined ? [...observations, reading]
      : observations.map(item => item.id === draft.id ? reading : item)
    onChange(next)
    setDraft(undefined)
  }

  return <section className="mo-givens" aria-label="Измерения в условии">
    <div className="mo-givens-bar">
      <h3>Измерения в условии{observations.length > 0 && <span> · {observations.length}</span>}</h3>
      {!draft && choices.length > 0 && <button type="button" onClick={() => edit(seed ?? { quantity: choices[0], minutes: '0', value: '' })}>
        {mode === 'graph' ? 'Задать точку как дано' : 'Задать ячейку как дано'}
      </button>}
    </div>
    {draft && <form className="mo-givens-form" onSubmit={submit}>
      <label>Величина
        <select autoFocus value={choices.findIndex(choice => sameQuantity(choice, draft.quantity))} onChange={event => {
          setDraft({ ...draft, quantity: choices[Number(event.target.value)], value: '' })
        }}>
          {choices.map((choice, index) => <option key={index} value={index}>{describeQuantity(choice, lesson)}</option>)}
        </select>
      </label>
      <label>Время, мин<input required value={draft.minutes} onChange={event => setDraft({ ...draft, minutes: event.target.value })} /></label>
      <label>Значение, {unit}<input required value={draft.value} onChange={event => setDraft({ ...draft, value: event.target.value })} /></label>
      <div className="mo-givens-actions">
        <button type="submit" className="mo-givens-apply">{draft.id === undefined ? 'Добавить в условие' : 'Сохранить измерение'}</button>
        <button type="button" onClick={() => setDraft(undefined)}>Отмена</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>}
    {observations.length > 0 && <ul>{observations.map(item => {
      const name = describeQuantity(item.quantity, lesson) + ', ' + exact(q(item.minutes)) + ' мин'
      return <li key={item.id}>
        <div><strong>{name}</strong><span>{exact(q(item.value))} {unit}</span></div>
        <button type="button" aria-label={'Изменить измерение ' + name} onClick={() => edit(item)}>Изменить</button>
        <button type="button" aria-label={'Удалить измерение ' + name} onClick={() => {
          onChange(observations.filter(other => other.id !== item.id))
          if (draft?.id === item.id) setDraft(undefined)
        }}>Удалить</button>
      </li>
    })}</ul>}
  </section>
}
