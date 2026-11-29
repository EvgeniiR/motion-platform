import { describe, expect, it } from 'vitest'
import { displayLesson, documentForIndependentCopy } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import type { Lesson } from '../domain/model'
import { q } from '../domain/rational'
import { setAppLocale } from '../i18n/locale'
import { decodeLessonDocument, openVariantDocument } from '../library/storage'
import { solve } from '../solver/solve'
import { runVariants } from './engine'

function problem(id: string) {
  return builtinDocument(structuredClone(catalog.find(lesson => lesson.id === id)!))
}

describe('whole-number variant facts', () => {
  it.each([
    ['ege-work-rate-compare-01', ['firstVolume', 'secondVolume']],
    ['exercise-worker-different-slow', ['slow', 'fast']],
    ['exercise-gosha-problems', ['count', 'target', 'adv']],
    ['exercise-team-transfer', ['one', 'two', 'move']],
    ['exercise-clock-coincidences-1', ['n']],
    ['exercise-race-finishes-2', ['count']],
  ] as const)('keeps the discrete amounts of %s whole across automatic cards', async (id, ids) => {
    const result = await runVariants(problem(id), {kind:'search', count:4})
    expect(result.added, result.message).toHaveLength(4)
    for (const row of result.added) {
      for (const id of ids)
        expect(q(row.lesson.parameters.find(p => p.id === id)!.value).denominator).toBe(1n)
    }
  })

  it('rechecks older saved rows with fractional counts and permits fractional rates', async () => {
    const doc = problem('ege-work-rate-compare-01')
    const values = {'parameter:firstVolume':'45/2'}
    expect((await runVariants(doc, {kind:'teacher', values})).status).toBe('rejected')
    const restored = await runVariants(doc, {kind:'check', existing:[{source:'generated', values}]})
    expect(restored.entries).toHaveLength(0)
    expect(restored.invalid.map(row => row.index)).toEqual([0])
    const allowed = await runVariants(doc, {kind:'teacher', values:{
      'parameter:rateDifference':'3/2', 'parameter:timeDifferenceHours':'4',
    }})
    expect(allowed.added[0]?.solution.answerKey, allowed.message).toBe('6')
    const wholeHourlyOutput = await runVariants(problem('exercise-gosha-problems'), {kind:'teacher', values:{
      'parameter:adv':'1/2', 'parameter:gap':'440/287',
    }})
    expect(wholeHourlyOutput.message).toContain('целое число')
  })

  it('keeps both teams working after a transfer and before their common finish', async () => {
    const doc = problem('exercise-team-transfer')
    for (const [key, value] of [['move','0'], ['move','25'], ['move','26'], ['one','25']]) {
      const values = {['parameter:' + key]: value}
      expect((await runVariants(doc, {kind:'teacher', values})).status).toBe('rejected')
      expect((await runVariants({lesson:doc.lesson}, {kind:'teacher', values})).status).toBe('rejected')
    }
    const accepted = await runVariants(doc, {kind:'teacher', values:{'parameter:two':'30'}})
    expect(accepted.added[0]?.answer, accepted.message).toMatch(/^56\b/u)
    const view = documentForIndependentCopy({...doc, lesson:accepted.added[0].lesson})
    const detached = openVariantDocument(view, view.lesson)
    expect((await runVariants(detached, {kind:'teacher', values:{'parameter:move':'30'}})).message).toContain('остаться')
  })

  it('requires an exact whole-number count when the question asks for one', async () => {
    const doc = problem('exercise-bear-cookies')
    const fractions = await runVariants(doc, {kind:'teacher', values:{'parameter:total':'121'}})
    expect(fractions.status).toBe('rejected')
    const whole = await runVariants(doc, {kind:'teacher', values:{'parameter:total':'130'}})
    expect(whole.added[0]?.solution.answerKey, whole.message).toBe('117')
  })

  it('rejects a fractional ordinal while preserving the initial clock reading', async () => {
    const doc = problem('exercise-clock-coincidences-1')
    const fractional = await runVariants(doc, {kind:'teacher', values:{'parameter:n':'9/2'}})
    expect(fractional.message).toContain('целое число')
    const changedClock = await runVariants(doc, {kind:'teacher', values:{'parameter:start':'13'}})
    expect(changedClock.status).toBe('rejected')
  })

  it('preserves partial progress measured in items in version-2 custom lessons', async () => {
    const lesson: Lesson = {
      id:'custom-work', title:'Progress on small parts',
      parameters:[{id:'done', label:'Initial work completed', unit:'item', value:'1/2', given:true}],
      scene:{environment:'work', unit:'item', period:'minute', extent:'20', duration:'60', initialStock:{param:'done'},
        landmarks:[], actors:[{
          id:'worker', name:'Worker', glyph:'worker', color:'#116b64', initial:'0',
          stages:[{id:'start', start:{kind:'time', minutes:'0'}, rate:'1'}],
        }]},
      question:{kind:'stockTarget', target:'4'},
    }
    const saved = decodeLessonDocument({version:2, lesson, notes:[]})
    expect(solve(saved.lesson).answerKey).toBe('7/2')
    const fraction = {kind:'teacher', values:{'question:target':'25/2'}} as const
    expect((await runVariants(saved, fraction)).added[0]?.solution.answerKey).toBe('12')
    const rate = {kind:'teacher', values:{'stage:start:rate':'1/2'}} as const
    expect((await runVariants(saved, rate)).added[0]?.solution.answerKey).toBe('7')

    const counted: Lesson = {
      ...lesson,
      parameters:[...lesson.parameters, {id:'finished', label:'Number of finished parts',
        value:'4', given:true, unit:'item', domain:{integer:true, min:'1'}}],
      question:{kind:'stockTarget', target:{param:'finished'}},
    }
    const declared = decodeLessonDocument({version:9, lesson:counted, notes:[]})
    const invalid = await runVariants(declared, {kind:'teacher', values:{'parameter:finished':'5/2'}})
    expect(invalid.status).toBe('rejected')
    const valid = await runVariants(declared, {kind:'teacher', values:{'parameter:finished':'5'}})
    expect(valid.added[0]?.solution.answerKey, valid.message).toBe('9/2')
  })
})

describe('catalog variant titles', () => {
  it('uses a shared worksheet title for changed numbers and keeps authored titles', async () => {
    const doc = problem('exercise-race-winner')
    const request = {kind:'teacher', values:{'parameter:d':'120', 'parameter:g':'1/2'}} as const
    try {
      for (const [locale, title] of [['ru', 'Скорость победителя велогонки'], ['en', 'Speed of the cycle race winner']] as const) {
        setAppLocale(locale)
        const result = await runVariants(doc, request)
        const row = result.added[0]
        expect(row, result.message).toBeDefined()
        expect(displayLesson(row.lesson).title).toBe(title)
        expect(displayLesson(doc.lesson).title).toContain('240')
        const view = documentForIndependentCopy({...doc, lesson:row.lesson})
        const opened = openVariantDocument(view, view.lesson)
        expect(opened.lesson.title).toBe(title)
        expect(resolveStatement(opened).text).toBe(row.statement)
        expect(row.statement).toContain('120')
      }
      const renamed = {...doc, lesson:{...doc.lesson, title:'Class VII · Friday'}}
      expect((await runVariants(renamed, request)).added[0]?.lesson.title).toBe('Class VII · Friday')
    } finally {
      setAppLocale('ru')
    }
  })
})
