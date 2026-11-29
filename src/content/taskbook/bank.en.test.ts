import { describe, expect, it } from 'vitest'
import { fipiEnglish } from './bank.en'
import { fipiExamples } from './fipi'

describe('English publisher catalogue', () => {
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
