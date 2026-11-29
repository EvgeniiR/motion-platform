import { describe, expect, it } from 'vitest'
import { bankProblems } from './bank'
import { bankEnglish, fipiEnglish } from './bank.en'
import { fipiExamples } from './fipi'

describe('English publisher catalogue', () => {
  it('gives each source an English title with its original reference and keeps family filters distinct', () => {
    const families = new Map<string, string>()
    for (const entry of bankProblems) {
      const localized = bankEnglish[entry.id]
      const reference = entry.title.split(' · ').at(-1)!.replace(/^пример /u, 'example ')
      expect(localized.title, entry.id).toMatch(/^[A-Z]/u)
      expect(localized.title, entry.id).not.toMatch(/\p{Script=Cyrillic}/u)
      expect(localized.title.endsWith(' · ' + reference), entry.id).toBe(true)
      expect(localized.family, entry.id).toMatch(/^[A-Z]/u)
      expect(localized.family, entry.id).not.toMatch(/\p{Script=Cyrillic}/u)
      if (families.has(entry.family)) expect(localized.family, entry.id).toBe(families.get(entry.family))
      families.set(entry.family, localized.family)
    }
    expect(new Set(Object.values(bankEnglish).map(entry => entry.title)).size).toBe(bankProblems.length)
    expect(new Set(families.values()).size).toBe(families.size)
  })

  it('preserves all editable statement references in the FIPI models', () => {
    expect(Object.keys(fipiEnglish).sort()).toEqual(fipiExamples.map(example => example.id).sort())
    const references = /\{[\w-]+\}/gu
    for (const example of fipiExamples) {
      const localized = fipiEnglish[example.id]
      expect(localized.title, example.id).toMatch(/^[A-Z]/u)
      expect(localized.statementTemplate, example.id).not.toMatch(/\p{Script=Cyrillic}/u)
      expect(localized.statementTemplate.match(references)?.sort(), example.id)
        .toEqual(example.statementTemplate.match(references)?.sort())
    }
  })
})
