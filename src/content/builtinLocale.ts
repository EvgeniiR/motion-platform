import { type Actor, type Lesson } from '../domain/model'
import { appLocale } from '../i18n/locale'
import { registerActorProseName } from './actorProseName'
import { catalog } from './catalog'
import type { LinkedStatement } from './statementNodes'
import { boundStatement, builtinTemplate } from './builtinStatement'
import { additionalEnglish, classroomTitlesEnglish } from './taskbook/classroom.en'
import { fipiEnglish } from './taskbook/bank.en'
import { practiceEnglish, practiceLabelsEnglish } from './taskbook/practice.en'
import { lessonLabelsEnglish } from './taskbook/lessonLabels.en'

let originals: Map<string, Lesson> | undefined

function originalLesson(id: string): Lesson | undefined {
  originals ??= new Map(catalog.map(lesson => [lesson.id, lesson]))
  return originals.get(id)
}

function translatedRecord(id: string) {
  return practiceEnglish[id] ?? additionalEnglish[id] ?? fipiEnglish[id]
}

function translatedLabel(label: string) {
  return practiceLabelsEnglish[label] ?? lessonLabelsEnglish[label] ?? label
}

export function displayBuiltinTitle(id: string, title: string): string {
  if (appLocale() === 'ru' || originalLesson(id)?.title !== title) return title
  return classroomTitlesEnglish[id] ?? translatedRecord(id)?.title ?? title
}

/** The stored name identifies a whole trial. An original member anchors a catalog group even after others join. */
function trialCaptions(lesson: Lesson, original: Lesson): Map<string, string> {
  const captions = new Map<string, string>()
  for (const actor of lesson.scene.actors) {
    const name = actor.trialId
    if (name === undefined) continue
    const owner = original.scene.actors.find(row => row.id === actor.id)
    if (owner?.trialId === name) captions.set(name, translatedLabel(name))
    else if (!captions.has(name)) captions.set(name, name)
  }
  const used = new Set([...captions].filter(([name, caption]) => name === caption).map(([name]) => name))
  for (const [name, caption] of captions) {
    if (name === caption) continue
    let unique = caption
    let index = 2
    while (used.has(unique)) unique = caption + ' (' + index++ + ')'
    captions.set(name, unique)
    used.add(unique)
  }
  return captions
}

export function displayTrialName(lesson: Lesson, actor: Actor): string | undefined {
  const name = actor.trialId
  if (name === undefined || appLocale() === 'ru') return name
  const original = originalLesson(lesson.id)
  return original ? trialCaptions(lesson, original).get(name) ?? name : name
}

function wording(lesson: Lesson) {
  const fields = new Map<string, string>([['title', lesson.title]])
  for (const p of lesson.parameters) fields.set('parameter/' + p.id, p.label)
  for (const r of lesson.relations ?? []) if (r.label !== undefined) fields.set('relation/' + r.id, r.label)
  for (const a of lesson.scene.actors) fields.set('actor/' + a.id, a.name)
  for (const m of lesson.scene.landmarks) fields.set('landmark/' + m.id, m.label)
  if (lesson.question.kind === 'custom') fields.set('question', lesson.question.text)
  return fields
}

// Copy the descriptor for private numerical fields without evaluating their illustration values.
function relabel<T extends {id:string}, K extends keyof T>(rows: T[], key: K, field: string,
  label: (path:string, current:string) => string): T[] {
  return rows.map(row => {
    const current = row[key]
    if (typeof current !== 'string') return row
    const next = label(field + '/' + row.id, current)
    if (next === current) return row
    return Object.create(Object.getPrototypeOf(row), {
      ...Object.getOwnPropertyDescriptors(row),
      [key]:{value:next, writable:true, enumerable:true, configurable:true},
    }) as T
  })
}

function applyWording(lesson: Lesson, label: (path:string, current:string) => string): Lesson {
  return {
    ...lesson, title:label('title', lesson.title),
    parameters:relabel(lesson.parameters, 'label', 'parameter', label),
    ...(lesson.relations && {relations:relabel(lesson.relations, 'label', 'relation', label)}),
    scene:{
      ...lesson.scene,
      actors:relabel(lesson.scene.actors, 'name', 'actor', label),
      landmarks:relabel(lesson.scene.landmarks, 'label', 'landmark', label),
    },
    question:lesson.question.kind === 'custom'
      ? {...lesson.question, text:label('question', lesson.question.text)} : lesson.question,
  }
}

const originalWording = new WeakMap<Lesson, Map<string, string>>()
// Only cache catalog originals and our read-only outputs. Editors can mutate their own drafts.
const englishViews = new WeakMap<Lesson, Lesson>()

/** View of product wording. A saved field must still match its own catalog field by ID and text. */
export function displayLesson(lesson: Lesson): Lesson {
  if (appLocale() === 'ru') return lesson
  const cached = englishViews.get(lesson)
  if (cached) return cached
  const original = originalLesson(lesson.id)
  if (!original) return lesson
  let fields = originalWording.get(original)
  if (!fields) {
    fields = wording(original)
    originalWording.set(original, fields)
  }
  const baseline = fields
  const displayed = applyWording(lesson, (path, current) => {
    if (baseline.get(path) !== current) return current
    return path === 'title' ? displayBuiltinTitle(lesson.id, current) : translatedLabel(current)
  })
  displayed.scene.actors.forEach((actor, index) => {
    if (actor !== lesson.scene.actors[index]) registerActorProseName(actor)
  })
  if (lesson === original) englishViews.set(original, displayed)
  englishViews.set(displayed, displayed)
  return displayed
}

/** Commit an explicitly edited view while retaining stored wording for every untouched field. */
export function restoreLessonWording(original: Lesson, displayed: Lesson, edited: Lesson): Lesson {
  if (original === displayed || original.id !== edited.id) return edited
  const before = wording(original)
  const shown = wording(displayed)
  return applyWording(edited, (path, current) => shown.get(path) === current ? before.get(path) ?? current : current)
}

function sameStatement(left: LinkedStatement, right: LinkedStatement): boolean {
  return left.nodes.length === right.nodes.length && left.nodes.every((node, i) => {
    const other = right.nodes[i]
    if (node.id !== other.id || node.kind !== other.kind) return false
    if (node.kind === 'text') return other.kind === 'text' && other.text === node.text
    if (other.kind !== 'reference') return false
    const keys = Object.keys(node.reference)
    return keys.length === Object.keys(other.reference).length &&
      keys.every(key => Reflect.get(node.reference, key) === Reflect.get(other.reference, key))
  })
}

type StatementSource = {lesson:Lesson; statement?:LinkedStatement}
const templateCache = new Map<string, {original:LinkedStatement; english:LinkedStatement}>()

/** Linked catalog paragraphs may reorder references in translation. Treat the paragraph as one field. */
export function displayDocument<T extends StatementSource>(doc: T): T {
  const lesson = displayLesson(doc.lesson)
  if (appLocale() === 'ru' || !originalLesson(lesson.id)) return doc
  if (!doc.statement) return lesson === doc.lesson ? doc : {...doc, lesson}
  const id = lesson.id
  let templates = templateCache.get(id)
  if (!templates) {
    const ru = builtinTemplate(id)
    const en = translatedRecord(id)?.statementTemplate
    if (ru && en) {
      templates = {original:boundStatement(ru), english:boundStatement(en)}
      templateCache.set(id, templates)
    }
  }
  const statement = templates && sameStatement(doc.statement, templates.original)
    ? templates.english : doc.statement
  return lesson === doc.lesson && statement === doc.statement ? doc : {...doc, lesson, statement}
}

/** Freeze the visible wording before a publication or variant receives an independent identity. */
export function documentForIndependentCopy<T extends StatementSource>(doc: T): T {
  const view = displayDocument(doc)
  if (appLocale() === 'ru' || !view.lesson.scene.actors.some(actor => actor.trialId !== undefined)) return view
  const original = originalLesson(doc.lesson.id)
  if (!original) return view
  const captions = trialCaptions(view.lesson, original)
  const scene = view.lesson.scene
  const actors = scene.actors.map(actor => {
    const caption = actor.trialId === undefined ? undefined : captions.get(actor.trialId)
    return caption === undefined || caption === actor.trialId ? actor : {...actor, trialId:caption}
  })
  return {...view, lesson:{...view.lesson, scene:{...scene, actors}}}
}
