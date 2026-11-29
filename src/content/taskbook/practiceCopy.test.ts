import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../../i18n/locale'
import { boundStatement } from '../builtinStatement'
import { catalog } from '../catalog'
import { resolveStatement } from '../statementBindings'
import { practice } from './practice'
import { practiceEnglish } from './practice.en'
import { practiceRussian } from './practice.ru'
import { practiceEnglishEdits } from './practiceCopy.en'

const editions = [
  {locale:'ru', wording:practiceRussian},
  {locale:'en', wording:practiceEnglishEdits},
] as const

function references(template: string) {
  return template.match(/\{[\w-]+\}/gu)?.sort() ?? []
}

describe.each(editions)('Editorial practice wording ($locale)', ({locale, wording}) => {
  it('covers all practice conditions and keeps every title distinct', () => {
    expect(Object.keys(wording).sort()).toEqual(practice.map(row => row.id).sort())
    const titles = practice.map(row => wording[row.id]?.title ??
      (locale === 'ru' ? row.title : practiceEnglish[row.id].title))
    expect(new Set(titles).size).toBe(practice.length)
  })

  it.each(practice)('retains the live question and givens for $id', row => withAppLocale(locale, () => {
    const lesson = catalog.find(lesson => lesson.id === row.id)!
    const template = wording[row.id]?.statementTemplate
    expect(template).toBeDefined()
    expect(references(template!)).toEqual(references(row.statementTemplate))

    const result = resolveStatement({lesson, statement:boundStatement(template!)})
    expect(result).toMatchObject({mode:'linked', missing:0, unknown:0})
    expect(result.text).not.toContain('шт..')
  }))
})
