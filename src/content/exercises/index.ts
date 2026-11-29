import { buildExercise } from './model'
import { motionFamilies } from './motion'
import { workFamilies } from './work'
import { completeScene } from './specialScenes'

export const exercises = [...motionFamilies,...workFamilies].flatMap(({model,entries}) =>
  entries.map(entry => completeScene(buildExercise(model,entry))))
export const exerciseById = new Map(exercises.map(exercise => [exercise.id,exercise]))
