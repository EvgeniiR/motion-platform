import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { catalog } from '../content/catalog'
import { decodeLessonFile, encodeLessonFile } from '../library/lessonFile'
import { decodeLessonDocument, serializeLessonDocument, type LessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot } from '../sharing/snapshot'
import { resolveScene } from '../solver/sceneInference'
import { comparePrediction, newPrediction, predictionAxes, predictionHeading } from './prediction'

it('retains prediction data in private lesson documents and omits only private predictions from public copies', async () => {
  const lesson = catalog[0]
  const prediction = newPrediction({
    quantity:{kind:'distance',actorId:lesson.scene.actors[0].id},
    yAxis:{label:'Путь',unit:'км'}, duration:'60', statedValues:[],
  })
  prediction.text = 'Личная гипотеза'
  prediction.graph.points.push({id:'point-1',x:'20',y:'6'})
  prediction.graph.caption = 'Вариант ученика'
  expect(predictionHeading(prediction.graph,lesson)).toEqual({
    label:'Прогноз пути · '+lesson.scene.actors[0].name, caption:'Вариант ученика',
  })
  const privateDocument: LessonDocument = {version:2,lesson,notes:[{id:'old',text:'Обычная запись'},prediction]}
  const serialized = serializeLessonDocument(privateDocument)
  expect(serialized.version).toBe(10)
  expect(decodeLessonDocument(JSON.parse(JSON.stringify(serialized)))).toEqual(serialized)
  const file = encodeLessonFile(serialized)
  expect(decodeLessonFile(JSON.parse(await file.text()))).toEqual(serialized)
  expect(() => decodeLessonDocument({...serialized,version:9})).toThrow('requires document version 10')
  const publicCopy = createTaskSnapshot(serialized,{includeNotes:true})
  expect(publicCopy.version).toBe(1)
  expect(publicCopy.notes).toEqual([{id:'old',text:'Обычная запись'}])
  expect(() => decodeTaskSnapshot({...publicCopy,notes:serialized.notes})).toThrow()
})

it('localizes a saved prediction without rewriting its caption, axes or exact comparison', () => {
  const lesson = catalog[0]
  const { graph } = newPrediction({
    quantity:{kind:'distance',actorId:lesson.scene.actors[0].id},
    yAxis:{label:'Путь',unit:'км'}, duration:lesson.scene.duration, statedValues:[],
  })
  graph.caption = 'Мой график'
  const before = structuredClone(graph)
  const proof = resolveScene(lesson)
  const comparison = comparePrediction(graph, lesson, proof)
  expect(comparison?.length).toBeGreaterThan(1)

  withAppLocale('en', () => {
    expect(predictionAxes(graph, lesson)).toEqual({
      xAxis:{label:'Time', unit:'min'}, yAxis:{label:'Distance traveled', unit:'km'},
    })
    expect(predictionHeading(graph, lesson)).toMatchObject({
      label:expect.stringMatching(/^Prediction: Distance traveled · /u), caption:'Мой график',
    })
    expect(comparePrediction(graph, lesson, proof)).toEqual(comparison)
    expect(graph).toEqual(before)
  })
})

it('keeps daily prediction points and comparison on the saved time axis', () => {
  const lesson = catalog.find(item => item.id === 'exercise-team-transfer')!
  const seed = {
    quantity:{kind:'position' as const, actorId:lesson.scene.actors[0].id},
    yAxis:{label:'Работа',unit:lesson.scene.unit}, duration:lesson.scene.duration, statedValues:[],
  }
  const note = newPrediction(seed, 'd')
  const {graph} = note
  expect(graph.xAxis.unit).toBe('сут')
  expect(graph.prediction?.bounds.xMax).toBe('16')
  const proof = resolveScene(lesson)
  expect(comparePrediction(graph, lesson, proof)?.map(point => point.x)).toEqual(['0','7','16'])
  const stored = serializeLessonDocument({version:2,lesson,notes:[note]})
  expect(decodeLessonDocument(stored).notes).toEqual([note])
  expect(() => decodeLessonDocument({...stored,version:13})).toThrow('requires document version 14')
  // Older predictions in this same lesson retain the original minute calibration.
  const earlier = newPrediction(seed)
  expect(comparePrediction(earlier.graph, lesson, proof)?.map(point => point.x)).toEqual(['0','10080','23040'])
})
