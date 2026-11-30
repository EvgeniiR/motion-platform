import { exerciseById } from './exercises'
import { type Actor, type Lesson } from '../domain/model'
import { appLocale } from '../i18n/locale'
import { registerActorProseName } from './actorProseName'
import { catalog } from './catalog'
import type { LinkedStatement } from './statementNodes'
import { boundStatement, builtinTemplate } from './builtinStatement'
import { usesCurrentStatementWording, usesWorkAndRouteStoryWording } from './statementWording'
import { additionalEnglish, classroomTitlesEnglish } from './taskbook/classroom.en'
import { fipiEnglish } from './taskbook/bank.en'
import { practiceEnglish, practiceLabelsEnglish } from './taskbook/practice.en'
import { lessonLabelsEnglish } from './taskbook/lessonLabels.en'
import { classroomCopyEnglish, classroomCopyRussian, classroomLabelsEnglish, classroomLabelsRussian } from './taskbook/classroomCopy'
import { practiceEnglishEdits, practiceLabelsEnglishEdits } from './taskbook/practiceCopy.en'
import { practiceRussian, practiceLabelsRussian } from './taskbook/practice.ru'
import { practiceFieldWording } from './taskbook/practiceFieldWording'
import { curatedPupilCopyEnglish, curatedPupilCopyRussian } from './taskbook/curatedPupilCopy'
import { pupilPracticeCopyEnglish, pupilPracticeCopyRussian } from './taskbook/pupilPracticeCopy'

let originals: Map<string, Lesson> | undefined

function originalLesson(id: string): Lesson | undefined {
  originals ??= new Map(catalog.map(lesson => [lesson.id, lesson]))
  return originals.get(id)
}

export type CatalogWording = 'canonical' | 'english' | 'editedRussian' | 'editedEnglish' | 'pupilRussian' | 'pupilEnglish' | 'currentRussian' | 'currentEnglish'

function pupilRussian(mode: CatalogWording): boolean { return mode === 'pupilRussian' || mode === 'currentRussian' }
function pupilEnglish(mode: CatalogWording): boolean { return mode === 'pupilEnglish' || mode === 'currentEnglish' }
function editedRussian(mode:CatalogWording):boolean { return mode === 'editedRussian' || pupilRussian(mode) }
function editedEnglish(mode:CatalogWording):boolean { return mode === 'editedEnglish' || pupilEnglish(mode) }

let applyEditorialWording = true

/** Use the pre-editorial catalog wording for checking previously saved variant sets. */
export function withCanonicalCatalogWording<T>(run: () => T): T {
  const previous = applyEditorialWording
  applyEditorialWording = false
  try { return run() } finally { applyEditorialWording = previous }
}

export function catalogWording(): CatalogWording {
  const russian = appLocale() === 'ru'
  if (!applyEditorialWording) return russian ? 'canonical' : 'english'
  if (usesWorkAndRouteStoryWording()) return russian ? 'currentRussian' : 'currentEnglish'
  if (usesCurrentStatementWording()) return russian ? 'pupilRussian' : 'pupilEnglish'
  return russian ? 'editedRussian' : 'editedEnglish'
}

function originalEnglish(id: string) {
  const exercise = exerciseById.get(id)
  if (exercise) return {title:exercise.englishTitle,statementTemplate:exercise.statement[1]}
  return practiceEnglish[id] ?? additionalEnglish[id] ?? fipiEnglish[id]
}

function editorialRecord(id: string, mode: CatalogWording) {
  if (editedRussian(mode)) return practiceRussian[id] ?? classroomCopyRussian[id]
  if (editedEnglish(mode)) return practiceEnglishEdits[id] ?? classroomCopyEnglish[id]
}

function pupilRecord(id:string, mode:CatalogWording) {
  if (pupilRussian(mode)) return {...pupilPracticeCopyRussian[id], ...curatedPupilCopyRussian[id]}
  if (pupilEnglish(mode)) return {...pupilPracticeCopyEnglish[id], ...curatedPupilCopyEnglish[id]}
}

function translatedLabel(label: string, mode: CatalogWording): string {
  if (editedRussian(mode)) return practiceLabelsRussian[label] ?? classroomLabelsRussian[label] ?? label
  if (mode === 'canonical') return label
  if (editedEnglish(mode)) {
    const edited = practiceLabelsEnglishEdits[label] ?? classroomLabelsEnglish[label]
    if (edited !== undefined) return edited
  }
  return practiceLabelsEnglish[label] ?? lessonLabelsEnglish[label] ?? label
}

function localizedTitle(id: string, title: string, mode: CatalogWording): string {
  return pupilRecord(id, mode)?.title ?? editorialRecord(id, mode)?.title ??
    ((mode === 'english' || editedEnglish(mode)) ? classroomTitlesEnglish[id] ?? originalEnglish(id)?.title : undefined) ??
    title
}

export function displayBuiltinTitle(id: string, title: string): string {
  return originalLesson(id)?.title === title ? localizedTitle(id, title, catalogWording()) : title
}

/** The stored name identifies a whole trial. An original member anchors a catalog group even after others join. */
function trialCaptions(lesson: Lesson, original: Lesson, mode: CatalogWording): Map<string, string> {
  const captions = new Map<string, string>()
  for (const actor of lesson.scene.actors) {
    const name = actor.trialId
    if (name === undefined) continue
    const owner = original.scene.actors.find(row => row.id === actor.id)
    if (owner?.trialId === name) captions.set(name, ((mode === 'english' || editedEnglish(mode)) ? exerciseById.get(lesson.id)?.labels[name] : undefined) ?? translatedLabel(name, mode))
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
  return original ? trialCaptions(lesson, original, catalogWording()).get(name) ?? name : name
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
const views = {
  english:new WeakMap<Lesson, Lesson>(),
  editedRussian:new WeakMap<Lesson, Lesson>(),
  editedEnglish:new WeakMap<Lesson, Lesson>(),
  pupilRussian:new WeakMap<Lesson, Lesson>(),
  pupilEnglish:new WeakMap<Lesson, Lesson>(),
  currentRussian:new WeakMap<Lesson, Lesson>(),
  currentEnglish:new WeakMap<Lesson, Lesson>(),
}

/** View of product wording. A saved field must still match its own catalog field by ID and text. */
export function displayLesson(lesson: Lesson): Lesson {
  return lessonWithCatalogWording(lesson, catalogWording())
}

export function lessonWithCatalogWording(lesson: Lesson, mode: CatalogWording): Lesson {
  if (mode === 'canonical') return lesson
  const localized = views[mode]
  const cached = localized.get(lesson)
  if (cached) return cached
  const original = originalLesson(lesson.id)
  if (!original) return lesson
  let fields = originalWording.get(original)
  if (!fields) {
    fields = wording(original)
    originalWording.set(original, fields)
  }
  const changes = new Map<string, string>()
  const pupil = pupilRecord(lesson.id, mode)
  const fieldEdition = mode === 'currentRussian' || mode === 'currentEnglish' ? 'current'
    : pupilRussian(mode) || pupilEnglish(mode) ? 'pupil' : 'edited'
  for (const [path, current] of wording(lesson)) {
    if (fields.get(path) !== current) continue
    const [field,id] = path.split('/',2)
    const pupilLabel = field === 'parameter' ? pupil?.parameterLabels?.[id]
      : field === 'actor' ? pupil?.actorNames?.[id] : undefined
    const editedField = editedRussian(mode) || editedEnglish(mode)
      ? practiceFieldWording(lesson.id, path, editedRussian(mode) ? 'ru' : 'en', fieldEdition) : undefined
    const next = path === 'title' ? localizedTitle(lesson.id, current, mode) : pupilLabel ?? editedField ?? ((mode === 'english' || editedEnglish(mode)) ? exerciseById.get(lesson.id)?.labels[current] : undefined) ?? translatedLabel(current, mode)
    if (next !== current) changes.set(path, next)
  }
  if (!changes.size) return lesson
  const displayed = applyWording(lesson, (path, current) => changes.get(path) ?? current)
  displayed.scene.actors.forEach((actor, index) => {
    if (actor !== lesson.scene.actors[index]) registerActorProseName(actor)
  })
  if (lesson === original) localized.set(original, displayed)
  localized.set(displayed, displayed)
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
    if (other.kind !== 'reference' || node.form !== other.form) return false
    const keys = Object.keys(node.reference)
    return keys.length === Object.keys(other.reference).length &&
      keys.every(key => Reflect.get(node.reference, key) === Reflect.get(other.reference, key))
  })
}

type StatementSource = {lesson:Lesson; statement?:LinkedStatement}
const templateCache = new Map<string, LinkedStatement>()

function cachedTemplate(template: string): LinkedStatement {
  let statement = templateCache.get(template)
  if (!statement) {
    statement = boundStatement(template)
    templateCache.set(template, statement)
  }
  return statement
}

/** Linked catalog paragraphs may reorder references in translation. Treat the paragraph as one field. */
export function displayDocument<T extends StatementSource>(doc: T): T {
  const lesson = displayLesson(doc.lesson)
  const mode = catalogWording()
  if (!doc.statement) return lesson === doc.lesson ? doc : {...doc, lesson}
  const id = lesson.id
  const original = builtinTemplate(id)
  const translated = pupilRecord(id, mode)?.statementTemplate ?? editorialRecord(id, mode)?.statementTemplate ??
    ((mode === 'english' || editedEnglish(mode)) ? originalEnglish(id)?.statementTemplate : undefined)
  const statement = original && translated && sameStatement(doc.statement, cachedTemplate(original))
    ? cachedTemplate(translated) : doc.statement
  return lesson === doc.lesson && statement === doc.statement ? doc : {...doc, lesson, statement}
}

/** Freeze the visible wording before a publication or variant receives an independent identity. */
export function documentForIndependentCopy<T extends StatementSource>(doc: T): T {
  const view = displayDocument(doc)
  if (appLocale() === 'ru' || !view.lesson.scene.actors.some(actor => actor.trialId !== undefined)) return view
  const original = originalLesson(doc.lesson.id)
  if (!original) return view
  const captions = trialCaptions(view.lesson, original, catalogWording())
  const scene = view.lesson.scene
  const actors = scene.actors.map(actor => {
    const caption = actor.trialId === undefined ? undefined : captions.get(actor.trialId)
    return caption === undefined || caption === actor.trialId ? actor : {...actor, trialId:caption}
  })
  return {...view, lesson:{...view.lesson, scene:{...scene, actors}}}
}
