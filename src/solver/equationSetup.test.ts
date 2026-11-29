import { describe, expect, it } from 'vitest'
import { displayLesson, documentForIndependentCopy } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { builtinDocument } from '../content/taskbookMetadata'
import { withAppLocale } from '../i18n/locale'
import { openVariantDocument } from '../library/storage'
import { runVariants } from '../variants/engine'
import { solve } from './solve'

const lesson = (id: string) => structuredClone(displayLesson(catalog.find(item=>item.id===id)!))

describe('deriving an equation from its physical premises', () => {
  it('adds times over equal distances without using the illustrative route length', () => {
    for (const lang of ['ru', 'en'] as const) withAppLocale(lang, () => {
      const source = lesson('exercise-sea-flight')
      source.id = 'copied-journey'
      source.parameters.find(p=>p.id==='span')!.value = '999999'
      const relation = source.relations![0]
      const {left,right} = relation
      relation.left = right
      relation.right = left
      const result = solve(source)
      expect(result).toMatchObject({status:'solved',answerKey:'192/5'})
      expect(result.steps[0]).toMatchObject({methodKey:'equal-distance-average'})
      expect(result.steps[0].body).toContain('d/20 + d/480')
      expect(result.steps[0].body).toContain('1/20 + 1/480 = 2/x')
      expect(result.steps[0].body).not.toContain('999999')
    })
  })

  it('uses the time from the first departure for both cars only when their stages match', () => {
    const source = lesson('exercise-meeting-position-1')
    const original = solve(source)
    expect(original.steps[0]).toMatchObject({methodKey:'meeting-distance-time'})
    expect(original.steps[0].body).toContain('x/60 = 1 + (435 − x)/65')
    source.scene.actors[1].stages[0].start = {kind:'time',minutes:'25'}
    expect(solve(source).steps.some(step=>step.methodKey==='meeting-distance-time')).toBe(false)
  })

  it('uses the individual speed bounds even when the equality has an authored caption', () => {
    const source = lesson('exercise-worker-different-fast')
    source.relations![0].label = 'Мой заголовок'
    const result = solve(source)
    expect(result).toMatchObject({status:'solved',answerKey:'25'})
    expect(result.steps[0]).toMatchObject({title:'Мой заголовок'})
    expect(result.steps[0].body).toContain('550 шт.')
    expect(result.steps[1].body).toContain('x − 3 > 0')
    expect(result.steps[1].body).toContain('x > 3')
    expect(result.steps.find(s=>s.title==='Исключаем корень −9,5')?.body).toContain('x > 3')
  })

  it('makes the first pass and fractional polynomial coefficients readable', () => {
    const result = solve(lesson('exercise-race-finishes-2'))
    expect(result).toMatchObject({status:'solved',answerKey:'108'})
    expect(result.steps[0]).toMatchObject({methodKey:'race-finish-gap'})
    expect(result.steps[0].body).toContain('99 × 4 = 396 км')
    expect(result.steps[1].body).toContain('(11/30)·x²')
  })

  it('rebuilds the primary proof for a checked variant opened as a new lesson', async () => {
    const canonical = catalog.find(item=>item.id==='exercise-pool-second-pipe')!
    const doc = builtinDocument(canonical)
    doc.notes.push({id:'teacher-method',text:'Compare the two given rates.'})
    const saved = structuredClone(doc)
    const checked = await runVariants(doc,{kind:'teacher',values:{'parameter:joint':'4'}})
    expect(checked.status,checked.message).toBe('ok')
    const view = documentForIndependentCopy({...doc,lesson:checked.added[0].lesson})
    const independent = openVariantDocument(view,view.lesson)
    const result = solve(independent.lesson)
    expect(independent.lesson.id).not.toEqual(canonical.id)
    expect(result).toMatchObject({status:'solved',answerKey:'12'})
    expect(result.steps[0].body).toContain('1/x = 1/4 − 1/6')
    expect(doc).toEqual(saved)
  })
})

