import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../../i18n/locale'
import { createTaskSnapshot, openTaskCopy } from '../../sharing/snapshot'
import { q } from '../../domain/rational'
import { solve } from '../../solver/solve'
import { boundStatement } from '../builtinStatement'
import { displayDocument } from '../builtinLocale'
import { catalog } from '../catalog'
import { resolveStatement, resolveStatementReference } from '../statementBindings'
import { withPreviousStatementWording, withReleasedStatementWording } from '../statementWording'
import { builtinDocument } from '../taskbookMetadata'
import { practiceEnglishEdits } from './practiceCopy.en'
import { practiceRussian } from './practice.ru'
import { pupilPracticeCopyEnglish, pupilPracticeCopyRussian } from './pupilPracticeCopy'
import { practice } from './practice'

const editions = [
  { locale: 'ru', current: pupilPracticeCopyRussian, released: practiceRussian },
  { locale: 'en', current: pupilPracticeCopyEnglish, released: practiceEnglishEdits },
] as const

function story(id: string, statementTemplate: string) {
  const lesson = structuredClone(catalog.find(row => row.id === id)!)
  return {...displayDocument(builtinDocument(lesson)), statement: boundStatement(statementTemplate)}
}

function bindings(template: string | undefined) {
  return template?.match(/\{[\w-]+\}/gu)?.sort()
}

describe.each(editions)('Pupil practice wording in $locale', ({locale, current, released}) => {
  it('keeps the givens bound and the notebook answer correct', () => withAppLocale(locale, () => {
    for (const [id, entry] of Object.entries(current)) {
      const task = practice.find(p => p.id === id)!
      expect(task, id).toBeDefined()
      if (!entry.statementTemplate) continue
      expect(bindings(entry.statementTemplate), id).toEqual(bindings(released[id]?.statementTemplate))
      const doc = story(id, entry.statementTemplate)
      const resolved = resolveStatement(doc)
      expect(resolved, id).toMatchObject({mode:'linked', missing:0, unknown:0})
      expect(resolved.text, id).not.toMatch(/шт\.\.|undefined/u)
      expect(q(solve(doc.lesson).answer.split(' ')[0].replace(',', '.').replace('−', '-')).toString(), id)
        .toBe(q(task.answer.value).toString())
    }
  }))

  it('ends the museum route at its second linked distance', () => withAppLocale(locale, () => {
    const id = 'ege-road-average-distance-01'
    const doc = story(id, current[id].statementTemplate!)
    const remains = locale === 'ru' ? 'оставшиеся' : 'the remaining'
    expect(resolveStatement(doc).text).toContain(`${remains} 16 ${locale === 'ru' ? 'км' : 'km'}`)
    expect(q(solve(doc.lesson).answer.split(' ')[0]).toString()).toBe('32')
    doc.lesson.parameters.find(p => p.id === 'distances1')!.value = '20'
    expect(resolveStatement(doc).text).toContain(`${remains} 20 ${locale === 'ru' ? 'км' : 'km'}`)
    expect(q(solve(doc.lesson).answer.split(' ')[0]).toString()).toBe('432/13')
  }))

  it('identifies the whole second leg and the two consecutive passes by the later starter', () => withAppLocale(locale, () => {
    for (const row of practice) {
      if (row.family !== 'road-equal-arrival' && row.family !== 'ring-observed-overtakes') continue
      const doc = story(row.id, current[row.id].statementTemplate!)
      const {text} = resolveStatement(doc)
      if (row.family === 'road-equal-arrival') {
        expect(text).toContain(locale === 'ru' ? 'На оставшихся' : 'the final')
      } else if (locale === 'ru') {
        expect(text).toMatch(/Второй впервые обогнал первого.*после своего старта\. Следующий его обгон/u)
      } else {
        expect(text).toMatch(/The second overtakes the first for the first time.*after their own start\. The second’s next overtake/u)
      }
    }
  }))

  it('uses the same passenger boat in the condition, question and scene', () => withAppLocale(locale, () => {
    const lesson = catalog.find(row => row.id === 'ege-river-return-dwell-01')!
    const doc = builtinDocument(lesson)
    const resolved = resolveStatement(doc)
    const boat = locale === 'ru' ? 'Пассажирский катер' : 'Passenger boat'
    expect(resolved.text).toContain(locale === 'ru' ? boat : 'A passenger boat')
    expect(resolved.text).toContain(locale === 'ru'
      ? 'Найдите собственную скорость пассажирского катера (км/ч).'
      : 'Find the still-water speed of the passenger boat (km/h).')
    expect(displayDocument(doc).lesson.scene.actors.find(actor => actor.id === 'boat')?.name).toBe(boat)
    expect(withReleasedStatementWording(() => displayDocument(doc).lesson.scene.actors[0].name)).not.toBe(boat)
    if (locale === 'ru') {
      const archived = withReleasedStatementWording(() => resolveStatement(doc).text)
      expect(archived).toContain('Транспортный катер')
      expect(archived).toContain('скорость транспортного катера')
    }
    expect(solve(lesson).answer).toBe(locale === 'ru' ? '10 км/ч' : '10 km/h')
  }))

  it('displays a terminating duration exactly, preserves the historical rendering and keeps the source editable', () => withAppLocale(locale, () => {
    const id = 'ege-river-return-dwell-02'
    const doc = story(id, current[id].statementTemplate!)
    const source = doc.lesson.parameters.find(p => p.id === 'elapsedMinutes')!
    const initial = locale === 'ru' ? '317,5 мин' : '317.5 min'
    const legacy = locale === 'ru' ? '635/2 мин' : '635/2 min'
    expect(resolveStatement(doc).text).toContain(initial)
    expect(withReleasedStatementWording(() => resolveStatement(doc).text)).toContain(legacy)
    expect(withPreviousStatementWording(() => resolveStatement(doc).text)).toContain(legacy)
    expect(source.value).toBe('635/2')

    const publicIllustrations = Object.fromEntries(doc.lesson.parameters.filter(p => !p.given).map(p => [p.id, p.value]))
    const saved = createTaskSnapshot(doc, {publicIllustrations})
    const copy = openTaskCopy(JSON.parse(JSON.stringify(saved)))
    expect(copy.lesson.parameters.find(p => p.id === source.id)?.value).toBe('635/2')
    expect(resolveStatement(copy).text).toBe(resolveStatement(doc).text)

    source.value = '637/4'
    expect(resolveStatement(doc).text).toContain(locale === 'ru' ? '159,25 мин' : '159.25 min')
    source.value = '958/3'
    expect(resolveStatement(doc).text).toContain(locale === 'ru' ? '958/3 мин' : '958/3 min')
  }))

  it('uses a short exact decimal for a measured linear speed while an archived reference keeps the fraction', () => withAppLocale(locale, () => {
    const lesson = structuredClone(catalog.find(row => row.id === 'ege-road-average-time-01')!)
    const speed = lesson.parameters.find(p => p.id === 'speeds0')!
    const ref = {kind:'parameter', paramId:speed.id, field:'value'} as const
    speed.value = '9/4'
    expect(resolveStatementReference(lesson, ref).text).toBe(locale === 'ru' ? '2,25 км/ч' : '2.25 km/h')
    expect(withReleasedStatementWording(() => resolveStatementReference(lesson, ref).text))
      .toBe(locale === 'ru' ? '9/4 км/ч' : '9/4 km/h')
    expect(speed.value).toBe('9/4')
  }))

})
