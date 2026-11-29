import { describe, expect, it } from 'vitest'
import families from './families.json'
import { familyEnglish, practiceEnglish, practiceLabelsEnglish } from './practice.en'
import { practice } from './practice'

function placeholders(template: string) {
  return template.match(/\{[\w-]+\}/gu)?.sort() ?? []
}

describe('English practice collection', () => {
  it('covers every authored practice lesson and family', () => {
    expect(Object.keys(practiceEnglish).sort()).toEqual(practice.map(row => row.id).sort())
    expect(Object.keys(familyEnglish).sort()).toEqual(families.map(family => family.id).sort())
    for (const title of Object.values(familyEnglish)) {
      expect(title).toMatch(/^[\p{Script=Latin}]/u)
      expect(title).not.toMatch(/\p{Script=Cyrillic}/u)
    }
  })

  it.each(practice)('preserves the editable statement references for $id', row => {
    const translation = practiceEnglish[row.id]
    expect(translation.title).toMatch(/^[\p{Script=Latin}]/u)
    expect(translation.title).not.toMatch(/\p{Script=Cyrillic}/u)
    expect(translation.statementTemplate).not.toMatch(/\p{Script=Cyrillic}/u)
    expect(placeholders(translation.statementTemplate)).toEqual(placeholders(row.statementTemplate))
  })

  it('covers all practice-specific actor names', () => {
    const names = new Set(practice.flatMap(row => [
      ...Object.values(row.actors ?? {}),
      ...row.participants ?? [],
      ...(row.family === 'road-recover-delay' && row.actors?.traveller
        ? [row.actors.traveller + ' по расписанию', row.actors.traveller + ' фактически']
        : []),
    ]))
    for (const name of names) {
      expect(practiceLabelsEnglish[name], name).toMatch(/^[\p{Script=Latin}]/u)
      expect(practiceLabelsEnglish[name], name).not.toMatch(/\p{Script=Cyrillic}/u)
    }
  })
})
