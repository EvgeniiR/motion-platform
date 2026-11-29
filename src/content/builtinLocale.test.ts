import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { catalog } from './catalog'
import { displayBuiltinTitle, displayDocument, displayLesson, displayTrialName, restoreLessonWording } from './builtinLocale'
import { mathTopicsFor } from './catalogTopics'
import { bankProblems, builtinDocument, difficultyLabel, taskbookMetadataFor } from './taskbookMetadata'

const cyrillic = /[а-яё]/iu
const english = <T>(run: () => T) => withAppLocale('en', run)
const byId = (id: string) => catalog.find(lesson => lesson.id === id)!

describe('viewer wording for built-in documents', () => {
  it('provides English for every field, linked paragraph, topic and catalog source', () => english(() => {
    for (const lesson of catalog) {
      const canonical = builtinDocument(lesson)
      const snapshot = JSON.stringify(canonical)
      const view = displayDocument(canonical)
      const visible = [
        view.lesson.title, ...view.lesson.parameters.map(p => p.label),
        ...view.lesson.scene.actors.flatMap(a => [a.name, displayTrialName(view.lesson, a)]),
        ...view.lesson.scene.landmarks.map(m => m.label), ...(view.lesson.relations ?? []).map(r => r.label),
        ...(view.statement?.nodes ?? []).flatMap(n => n.kind === 'text' ? [n.text] : []),
        ...mathTopicsFor(lesson.id).map(topic => topic.label),
      ]
      const metadata = taskbookMetadataFor(lesson.id)
      if (metadata) visible.push(metadata.family, difficultyLabel(metadata.difficulty),
        metadata.attribution, ...metadata.sources.map(source => source.label))
      expect(visible.filter(value => value && cyrillic.test(value)), lesson.id).toEqual([])
      expect(displayLesson(lesson)).toBe(view.lesson)
      expect(displayDocument(view)).toBe(view)
      expect(JSON.stringify(canonical)).toBe(snapshot)
    }
    for (const row of bankProblems) {
      expect([row.title, row.family, row.publisher, row.level].filter(v => cyrillic.test(v)), row.id).toEqual([])
    }
  }))

  it('translates only an exact built-in field, even if an edit matches another built-in label', () => english(() => {
    const doc = structuredClone(builtinDocument(byId('cyclist-pursuit')))
    doc.lesson.title = 'Слив'
    doc.lesson.parameters[0].value = '17'
    doc.lesson.scene.actors[0].name = 'Поезд'
    doc.lesson.scene.landmarks.push({id:'teacher-mark', label:'М', at:'19'})
    doc.notes = [{id:'teacher-note', text:'Погоня велосипедистов'}]
    const view = displayDocument(doc)
    expect(view.lesson).toMatchObject({title:'Слив'})
    expect(view.lesson.parameters[0]).toMatchObject({label:'Coordinate of marker M', value:'17'})
    expect(view.lesson.scene.actors.map(a => a.name)).toEqual(['Поезд', 'Second cyclist'])
    expect(view.lesson.scene.landmarks.map(m => m.label)).toEqual(['A', 'M', 'М'])
    expect(view.notes).toBe(doc.notes)
    doc.lesson.parameters[0].value = '21'
    expect(displayLesson(doc.lesson).parameters[0].value).toBe('21')
    doc.lesson.id = 'independent-copy'
    expect(displayDocument(doc)).toBe(doc)
    expect(displayBuiltinTitle(doc.lesson.id, 'Погоня велосипедистов')).toBe('Погоня велосипедистов')
  }))

  it('preserves the complete text and references of an edited paragraph', () => english(() => {
    const doc = structuredClone(builtinDocument(byId('ege-road-average-time-01')))
    const text = doc.statement!.nodes.find(node => node.kind === 'text')!
    text.text = 'Своя задача. '
    expect(displayDocument(doc).statement).toBe(doc.statement)
    delete doc.statement
    doc.statementOverride = 'Своя задача.'
    expect(displayDocument(doc).statementOverride).toBe('Своя задача.')
  }))

  it('restores untouched displayed fields and keeps explicit edits when rows move', () => english(() => {
    const raw = structuredClone(byId('cyclist-pursuit'))
    const view = displayLesson(raw)
    const edited = structuredClone(view)
    edited.scene.actors.reverse()
    edited.scene.actors[0].name = 'Train'
    edited.scene.landmarks[0].at = '3'
    edited.parameters[0].value = '9'
    const result = restoreLessonWording(raw, view, edited)
    expect(result.title).toBe(raw.title)
    expect(result.scene.actors.map(a => a.name)).toEqual(['Train', raw.scene.actors[0].name])
    expect(result.scene.landmarks[0]).toEqual({...raw.scene.landmarks[0], at:'3'})
    expect(result.parameters[0]).toEqual({...raw.parameters[0], value:'9'})
  }))

  it('can translate labels without consulting the private trial value', () => english(() => {
    const lesson = structuredClone(byId('fipi-mr2026-basic-20.1'))
    const parameter = lesson.parameters.find(p => !p.given)!
    Object.defineProperty(parameter, 'value', {get:() => { throw new Error('Private trial value read') }})
    expect(displayLesson(lesson).parameters.find(p => p.id === parameter.id)?.label).not.toMatch(cyrillic)
  }))
})
