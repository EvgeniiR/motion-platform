import { expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { decodeLessonFile, encodeLessonFile } from '../library/lessonFile'
import type { LessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot } from '../sharing/snapshot'
import { decodeNotebook, type NotebookObservation } from './model'

const observation:NotebookObservation = {view:'graph', metric:'distance', environment:'road', basis:'absolute',
  time:'60', value:'12', unit:'km', actorId:'rider', actorName:'Ира'}
const note = {id:'measurement', text:'Сравним путь.', at:'60', observation}
const doc:LessonDocument = {version:5,lesson:catalog.find(lesson => lesson.id === 'road-graph-cyclist')!,notes:[note]}

it('round-trips the independent reading in a private file, including when a bookmark was edited later', async () => {
  const changed = {...doc,notes:[{...note,at:'0',text:'Наше объяснение.'}]}
  const wire = JSON.parse(await encodeLessonFile(changed).text())
  expect(decodeLessonFile(wire).notes).toEqual(changed.notes)
  expect(decodeNotebook([{id:'old',text:'Старая запись.',at:'60'}])).toEqual([{id:'old',text:'Старая запись.',at:'60'}])
})

it('exports only the authored text when notes are explicitly included in a public snapshot', () => {
  expect(createTaskSnapshot(doc).notes).toBeUndefined()
  const snapshot = createTaskSnapshot(doc,{includeNotes:true})
  expect(snapshot.notes).toEqual([{id:note.id,text:note.text}])
  expect(() => decodeTaskSnapshot({...snapshot,notes:[note]})).toThrow()
})

it.each([{time:'-1'}, {value:'1/0'}, {view:'notes'}, {basis:'relative'}, {actorId:''}])('rejects invalid observation metadata %o', change => {
  expect(() => decodeNotebook([{...note,observation:{...observation,...change}}])).toThrow()
})
