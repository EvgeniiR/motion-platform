import { describe, expect, it } from 'vitest'
import { q } from '../../domain/rational'
import { appLocale, setAppLocale, withAppLocale } from '../../i18n/locale'
import { openVariantDocument } from '../../library/storage'
import { createTaskSnapshot, openTaskCopy } from '../../sharing/snapshot'
import { solve } from '../../solver/solve'
import { runVariants } from '../../variants/engine'
import { defaultVariantSettings, newVariantSet, variantBasis } from '../../variants/model'
import { documentForIndependentCopy } from '../builtinLocale'
import { boundStatement } from '../builtinStatement'
import { catalog } from '../catalog'
import { resolveStatement } from '../statementBindings'
import { builtinDocument } from '../taskbookMetadata'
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

  it.each([
    ['ege-road-opposite-delay-03', 'скорость первой группы велосипедистов', 'the speed of the first group of cyclists'],
    ['ege-river-leg-times-04', 'собственную скорость моторной баржи', 'the still-water speed of the motor barge'],
    ['ege-work-together-difference-01', 'вторая бригада самостоятельно закончит работу', 'the second crew need to finish the job alone'],
    ['ege-ring-pursuit-03', 'первый велосипедист в третий раз догонит второго', 'catch up with Cyclist 2 for the third time'],
  ])('publishes the complete school exercise for %s', (id, ru, en) => withAppLocale(locale, () => {
    const doc = builtinDocument(catalog.find(lesson => lesson.id === id)!)
    const statement = resolveStatement(doc).text
    expect(statement).toContain(locale === 'ru' ? ru : en)
    const publicIllustrations = Object.fromEntries(doc.lesson.parameters.filter(p => !p.given).map(p => [p.id, p.value]))
    const snapshot = createTaskSnapshot(documentForIndependentCopy(doc), {publicIllustrations})
    const copy = openTaskCopy(JSON.parse(JSON.stringify(snapshot)))
    expect(resolveStatement(copy).text).toBe(statement)
    expect(solve(copy.lesson).answer).toBe(solve(doc.lesson).answer)
    copy.lesson.question = {kind:'custom', text:'The teacher’s question?'}
    if (copy.lesson.workComparison) delete copy.lesson.workComparison
    expect(resolveStatement(copy).text).toContain('The teacher’s question?')
    expect(resolveStatement(openTaskCopy(snapshot)).text).toBe(statement)
  }))

  it('keeps an authored name for the quantity the question asks for', () => withAppLocale(locale, () => {
    const doc = builtinDocument(structuredClone(catalog.find(lesson => lesson.id === 'ege-road-opposite-delay-03')!))
    doc.lesson.parameters.find(p => p.id === 'firstSpeed')!.label = 'Скорость группы Маши'
    expect(resolveStatement(doc).text).toContain('Скорость группы Маши')
  }))

  it.each([
    ['ege-work-pairs-01', 'один комплект', 'one set'],
    ['ege-work-pairs-02', 'один комплект', 'one set'],
    ['ege-work-pairs-03', 'один комплект', 'one set'],
    ['ege-work-pairs-04', 'один ряд стеллажей', 'one row'],
    ['ege-work-pairs-05', 'одну партию', 'one batch'],
  ])('names the work unit and follows the live target for %s', (id, russian, english) => withAppLocale(locale, () => {
    const doc = builtinDocument(structuredClone(catalog.find(row => row.id === id)!))
    const quantity = locale === 'ru' ? `За единицу работы примем ${russian}.` : `Take ${english} as one unit of work.`
    const first = resolveStatement(doc).text
    expect(first).toContain(quantity)
    expect(first).toContain(locale === 'ru' ? 'одну единицу работы втроём' : 'complete one unit of work together')
    const question = doc.lesson.question
    expect(question.kind).toBe('stockTarget')
    if (question.kind !== 'stockTarget') throw new Error('Expected an editable work target')
    question.target = '2'
    const twice = resolveStatement(doc).text
    expect(twice).toContain(quantity)
    expect(twice).toContain(locale === 'ru' ? '2 ед. работы' : '2 jobs')
    const solution = solve(doc.lesson)
    expect(solution.status).toBe('solved')
    const oneUnit = practice.find(row => row.id === id)!.answer.value
    expect(q(solution.answer.split(' ')[0].replace(',', '.')).toString()).toBe(q(oneUnit).mul(2).toString())
  }))

  it.each(['ege-work-solo-to-together-01', 'ege-work-solo-to-together-05'])(
    'asks when the pair will finish the work in %s', id => withAppLocale(locale, () => {
      const doc = builtinDocument(catalog.find(row => row.id === id)!)
      expect(resolveStatement(doc).text).toContain(locale === 'ru' ? 'закончить эту работу?' : 'finish the work?')
    }),
  )

  it('keeps the scene-based variant question when it opens as an independent lesson', async () => {
    const previousLocale = appLocale()
    setAppLocale(locale)
    try {
      const lesson = catalog.find(row => row.id === 'ege-road-opposite-delay-03')!
      const doc = builtinDocument(lesson)
      const request = {kind:'teacher', values:{'parameter:distance':'25'}} as const
      const checked = await runVariants({lesson}, request)
      expect(checked.status).toBe('ok')
      const [card] = checked.added
      const source = {...doc, classVariants:newVariantSet(variantBasis({lesson}, 'scene'), defaultVariantSettings, [card])}
      const view = documentForIndependentCopy({...source, lesson:card.lesson})
      const copy = openVariantDocument(view, view.lesson)
      expect(resolveStatement(copy).text).toBe(card.statement)
      expect(copy.lesson.id).toMatch(/^variant-/u)
      expect(solve(copy.lesson).answer).toBe(card.answer)
    } finally {
      setAppLocale(previousLocale)
    }
  })
})
