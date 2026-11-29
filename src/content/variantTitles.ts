import type { Lesson } from '../domain/model'
import { tr } from '../i18n/messages'
import { exerciseById } from './exercises'

const catalogTitles: Readonly<Record<string, readonly [russian: string, english: string]>> = {
  'exercise-race-winner': ['Скорость победителя велогонки', 'Speed of the cycle race winner'],
  'exercise-delayed-meeting-speed-2': ['Встреча машин при разном времени старта', 'Oncoming cars with staggered starts'],
  'exercise-delayed-meeting-speed-3': ['Встреча машин при разном времени старта', 'Oncoming cars with staggered starts'],
  'exercise-walking-gap': ['Когда пешеходы окажутся на заданном расстоянии?', 'When will the walkers be the given distance apart?'],
  'exercise-walk-to-woods-3': ['Встреча на тропе к лесу', 'Where do the hikers meet on the trail to the woods?'],
  'exercise-hillside-2': ['Скорость на спуске', 'Downhill speed on a hike'],
  'exercise-clock-coincidences-1': ['Время до указанного совпадения стрелок часов', 'Time to the specified clock-hand coincidence'],
  'exercise-clock-coincidences-2': ['Время до указанного совпадения стрелок часов', 'Time to the specified clock-hand coincidence'],
  'exercise-river-time-boat-2': ['Скорость лодки в стоячей воде', 'Still-water speed of a boat'],
  'exercise-ship-current-3': ['Скорость течения по времени рейса', 'Current speed from the ship’s travel time'],
  'exercise-grasshopper': ['В скольких точках может оказаться кузнечик?', 'How many endpoints can the grasshopper reach?'],
  'exercise-braking-time': ['Время прохождения заданного пути при торможении', 'Time to travel the given distance while braking'],
}

/** The worksheet and key share one title across different numerical givens.
 * A title written by the teacher belongs to the lesson copy. */
export function withVariantTitle(lesson: Lesson): Lesson {
  const titles = catalogTitles[lesson.id]
  if (!titles || exerciseById.get(lesson.id)?.title !== lesson.title) return lesson
  return {...lesson, title:tr(...titles)}
}
