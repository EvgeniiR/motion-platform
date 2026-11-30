import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { routeTrialGroups } from '../domain/routeTrials'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { openVariantDocument } from '../library/storage'
import { catalog } from './catalog'
import { withReleasedStatementWording } from './statementWording'
import { resolveStatement } from './statementBindings'
import { generateStatementQuestion } from './statement'
import { displayBuiltinTitle, displayDocument, displayLesson, displayTrialName, documentForIndependentCopy, restoreLessonWording, withCanonicalCatalogWording } from './builtinLocale'
import { variantBasis } from '../variants/model'
import { mathTopicsFor } from './catalogTopics'
import { builtinDocument, taskbookMetadataFor } from './taskbookMetadata'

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
      if (metadata) visible.push(metadata.family, metadata.alternativeTitle)
      expect(visible.filter(value => value && cyrillic.test(value)), lesson.id).toEqual([])
      expect(displayLesson(lesson)).toBe(view.lesson)
      expect(displayDocument(view)).toBe(view)
      expect(JSON.stringify(canonical)).toBe(snapshot)
    }
  }))

  it('revises the same catalog field in both languages and keeps the stored wording and variant basis', () => {
    const original = builtinDocument(byId('shared-order'))
    const doc = structuredClone(original)
    const basis = variantBasis(doc)
    for (const [locale, title, label, originalTitle, originalLabel] of [
      ['ru', 'Алексей и Нина выполняют один заказ', 'Производительность Нины', 'Заказ в мастерской', 'Темп Нины'],
      ['en', 'Alexei and Nina work on the same order', 'When Nina starts work', 'An order at the workshop', 'Time when Nina joins'],
    ] as const) withAppLocale(locale, () => {
      expect(displayBuiltinTitle(doc.lesson.id, doc.lesson.title)).toBe(title)
      const field = locale === 'ru' ? 'nina-rate' : 'join-time'
      const view = displayDocument(doc)
      expect(view.lesson.title).toBe(title)
      expect(view.lesson.parameters.find(parameter => parameter.id === field)?.label).toBe(label)
      const copy = documentForIndependentCopy(doc)
      expect(copy.lesson.title).toBe(title)
      const legacy = withCanonicalCatalogWording(() => displayDocument(doc))
      expect(legacy.lesson.title).toBe(originalTitle)
      expect(legacy.lesson.parameters.find(parameter => parameter.id === field)?.label).toBe(originalLabel)
      expect(variantBasis(doc)).toBe(basis)
      expect(doc).toEqual(original)
    })
  })

  it('preserves released catalog views and exact author edits under the pupil projection', () => {
    const doc = builtinDocument(byId('fipi-mr2026-profile-10.3'))
    const raw = JSON.stringify(doc)
    for (const [locale,label] of [
      ['ru', 'Скорость велосипедиста во время движения на обратном пути'],
      ['en', 'Cyclist’s speed while riding back'],
    ] as const) withAppLocale(locale, () => {
      const released = withReleasedStatementWording(() => displayDocument(doc))
      const current = displayDocument(doc)
      expect(current.lesson.parameters.find(p => p.id === 'returnSpeed')?.label).toBe(label)
      expect(released.lesson.parameters.find(p => p.id === 'returnSpeed')?.label).not.toBe(label)
      expect(current.statement).not.toEqual(released.statement)
      expect(withReleasedStatementWording(() => displayDocument(doc))).toEqual(released)
      expect(displayDocument(doc)).toEqual(current)
      const edited = structuredClone(doc)
      edited.lesson.parameters.find(p => p.id === 'returnSpeed')!.label = 'Teacher’s own  question'
      expect(displayDocument(edited).lesson.parameters.find(p => p.id === 'returnSpeed')?.label)
        .toBe('Teacher’s own  question')
      expect(JSON.stringify(doc)).toBe(raw)
    })
  })

  it('states the constant speeds in both midpoint train conditions in each language', () => {
    for (const [locale,constantSpeed] of [['ru','с постоянной скоростью'], ['en','at a constant speed']] as const) {
      withAppLocale(locale, () => {
        for (const id of ['practice-route-rail-midpoint','exercise-midpoint-trains']) {
          const doc = builtinDocument(byId(id))
          expect(resolveStatement(doc)).toMatchObject({text:expect.stringContaining(constantSpeed),missing:0,unknown:0})
          expect(withReleasedStatementWording(() => resolveStatement(doc)).text).not.toContain(constantSpeed)
        }
      })
    }
  })

  it('reads released public-copy labels after the catalog label changes', () => {
    const doc = builtinDocument(byId('fipi-mr2026-profile-10.3'))
    const publicIllustrations = Object.fromEntries(doc.lesson.parameters.filter(p => !p.given).map(p => [p.id,p.value]))
    for (const locale of ['ru', 'en'] as const) withAppLocale(locale, () => {
      const released = withReleasedStatementWording(() => documentForIndependentCopy(doc))
      const snapshot = createTaskSnapshot(released, {publicIllustrations})
      const raw = JSON.stringify(snapshot)
      const first = openTaskCopy(decodeTaskSnapshot(JSON.parse(raw)))
      const next = openTaskCopy(createTaskSnapshot(first, {publicIllustrations}))
      const expected = withReleasedStatementWording(() => generateStatementQuestion(first.lesson))
      expect(expected).not.toMatch(/[«“]/u)
      expect(generateStatementQuestion(first.lesson)).toBe(expected)
      expect(generateStatementQuestion(next.lesson)).toBe(expected)
      const ownLabel = locale === 'ru' ? 'Своя скорость  — М' : 'My own rate  — M'
      next.lesson.parameters.find(p => p.id === 'returnSpeed')!.label = ownLabel
      expect(generateStatementQuestion(next.lesson)).toContain(ownLabel)
      expect(next.lesson.parameters.find(p => p.id === 'returnSpeed')?.label).toBe(ownLabel)
      expect(JSON.stringify(snapshot)).toBe(raw)
    })
  })

  it('keeps every linked quantity in the edited conditions and leaves edited text as authored', () => {
    function references(doc: ReturnType<typeof builtinDocument>) {
      return doc.statement?.nodes.flatMap(node => node.kind === 'reference' ? [JSON.stringify(node.reference)] : []).sort()
    }
    for (const locale of ['ru', 'en'] as const) withAppLocale(locale, () => {
      for (const lesson of catalog) {
        const doc = builtinDocument(lesson)
        expect(references(displayDocument(doc)), lesson.id).toEqual(references(doc))
      }
      const doc = structuredClone(builtinDocument(byId('fipi-mr2026-basic-20.2')))
      const original = JSON.stringify(doc)
      expect(displayDocument(doc).statement).not.toEqual(doc.statement)
      expect(JSON.stringify(doc)).toBe(original)
      const first = doc.statement?.nodes[0]
      if (first?.kind !== 'text') throw new Error('Expected an editable text node')
      first.text = 'Мой текст. '
      doc.lesson.title = 'Моя задача'
      expect(displayDocument(doc).statement).toBe(doc.statement)
      expect(displayDocument(doc).lesson.title).toBe('Моя задача')
    })
  })

  it('translates only an exact built-in field, even if an edit matches another built-in label', () => english(() => {
    const doc = structuredClone(builtinDocument(byId('cyclist-pursuit')))
    doc.lesson.title = 'Слив'
    doc.lesson.parameters[0].value = '17'
    doc.lesson.scene.actors[0].name = 'Поезд'
    doc.lesson.scene.landmarks.push({id:'teacher-mark', label:'М', at:'19'})
    doc.notes = [{id:'teacher-note', text:'Погоня велосипедистов'}]
    const view = displayDocument(doc)
    expect(view.lesson).toMatchObject({title:'Слив'})
    expect(view.lesson.parameters[0]).toMatchObject({label:'Coordinate of landmark M', value:'17'})
    expect(view.lesson.scene.actors.map(a => a.name)).toEqual(['Поезд', 'Cyclist 2'])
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

  it('retains the displayed trial captions and groups in detached variants and published copies', () => english(() => {
    const grouped = catalog.filter(lesson => lesson.scene.actors.some(actor => actor.trialId !== undefined))
    expect(grouped.map(row => row.id)).toContain('fipi-mr2026-profile-10.3')
    for (const lesson of grouped) {
      const doc = builtinDocument(lesson)
      const raw = lesson.scene.actors.map(a => a.trialId)
      const shown = lesson.scene.actors.map(a => displayTrialName(lesson, a))
      expect(shown.filter(label => label && cyrillic.test(label))).toEqual([])
      const copy = documentForIndependentCopy(doc)
      const publicIllustrations = Object.fromEntries(lesson.parameters.filter(p => !p.given).map(p => [p.id, p.value]))
      const snapshot = createTaskSnapshot(copy, {publicIllustrations})
      const published = openTaskCopy(decodeTaskSnapshot(JSON.parse(JSON.stringify(snapshot))))
      const variant = openVariantDocument(copy, copy.lesson)
      for (const detached of [published, variant]) {
        expect(detached.lesson.id).not.toBe(lesson.id)
        expect(detached.lesson.scene.actors.map(a => a.trialId)).toEqual(shown)
        expect(routeTrialGroups(detached.lesson.scene).map(group => group.map(a => a.id))).toEqual(
          routeTrialGroups(lesson.scene).map(group => group.map(a => a.id)))
        expect(withAppLocale('ru', () => displayDocument(detached))).toBe(detached)
      }
      expect(lesson.scene.actors.map(a => a.trialId)).toEqual(raw)
      expect(withAppLocale('ru', () => documentForIndependentCopy(doc))).toEqual(withAppLocale('ru', () => displayDocument(doc)))
    }
  }))

  it('preserves teacher trial names and distinguishes a catalog group with the same English caption', () => english(() => {
    const doc = structuredClone(builtinDocument(byId('fipi-mr2026-profile-10.3')))
    const [dayOne, dayTwo] = doc.lesson.scene.actors
    const added = {...dayOne, id:'teacher', trialId:'Day one'}
    doc.lesson.scene.actors.push(added, {...added, id:'teacher-two', trialId:'Day one (2)'})
    dayTwo.trialId = 'План'
    const detached = documentForIndependentCopy(doc)
    expect(detached.lesson.scene.actors.map(a => a.trialId)).toEqual(['Day one (3)', 'План', 'Day one', 'Day one (2)'])
    expect(doc.lesson.scene.actors.map(a => displayTrialName(doc.lesson, a))).toEqual(
      detached.lesson.scene.actors.map(a => a.trialId))
    added.trialId = dayOne.trialId!
    expect(documentForIndependentCopy(doc).lesson.scene.actors.map(a => a.trialId)).toEqual([
      'Day one', 'План', 'Day one', 'Day one (2)',
    ])
    doc.lesson.scene.actors.shift()
    expect(documentForIndependentCopy(doc).lesson.scene.actors[1].trialId).toBe('Первый день')
    doc.lesson.id = 'private'
    expect(documentForIndependentCopy(doc)).toBe(doc)
  }))

  it('can translate labels without consulting the private trial value', () => english(() => {
    const lesson = structuredClone(byId('fipi-mr2026-basic-20.1'))
    const parameter = lesson.parameters.find(p => !p.given)!
    Object.defineProperty(parameter, 'value', {get:() => { throw new Error('Private trial value read') }})
    expect(displayLesson(lesson).parameters.find(p => p.id === parameter.id)?.label).not.toMatch(cyrillic)
  }))
})
