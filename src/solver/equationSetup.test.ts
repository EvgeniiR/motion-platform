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
      expect(result.steps[0].model?.rows.at(-1)).toMatchObject({values:['—','2d','d/20 + d/480']})
      expect(result.steps[0].model?.followup).toContain('1/20 + 1/480 = 2/x')
      expect(JSON.stringify(result.steps[0])).not.toContain('999999')
    })
  })

  it('uses the time from the first departure for both cars only when their stages match', () => {
    const source = lesson('exercise-meeting-position-1')
    const original = solve(source)
    expect(original.steps[0]).toMatchObject({methodKey:'meeting-distance-time'})
    expect(original.steps[0].model?.rows.map(row => row.values)).toEqual([['60','x','x/60'], ['65','435 − x','(435 − x)/65']])
    expect(original.steps[0].model?.followup).toContain('x/60 = 1 + (435 − x)/65')
    source.scene.actors[1].stages[0].start = {kind:'time',minutes:'25'}
    expect(solve(source).steps.some(step=>step.methodKey==='meeting-distance-time')).toBe(false)
  })

  it('uses the individual speed bounds even when the equality has an authored caption', () => {
    const source = lesson('exercise-worker-different-fast')
    source.relations![0].label = 'Мой заголовок'
    const result = solve(source)
    expect(result).toMatchObject({status:'solved',answerKey:'25'})
    expect(result.steps[0]).toMatchObject({title:'Мой заголовок'})
    expect(result.steps[0].model?.columns).toContain('Объём, шт.')
    expect(result.steps[0].model?.rows.flatMap(row => row.values)).toContain('550')
    expect(result.steps[1].body).toContain('x − 3 > 0')
    expect(result.steps[1].body).toContain('x > 3')
    expect(result.steps.find(s=>s.title==='Исключаем корень −9,5')?.body).toContain('x > 3')
  })

  it('uses the first lap gain and the exact finish-time difference in the race equation', () => {
    const result = solve(lesson('exercise-race-finishes-2'))
    expect(result).toMatchObject({status:'solved',answerKey:'108'})
    expect(result.steps[0]).toMatchObject({methodKey:'race-finish-gap'})
    expect(result.steps[0].body).toContain('99 × 4 = 396 км')
    expect(result.steps[1].body).toContain('396/x − 396/(x + 12) = 11/30')
    expect(result.steps[2].body).toContain('(x + 6)² = 12960 + 36 = 12996')
    expect(result.steps[3].body).toContain('220 − 198 = 22 мин')
  })

  it('rejects the root beyond the exact stopping time after edited braking givens', () => {
    const source = lesson('exercise-braking-time')
    const result = solve(source)
    expect(result).toMatchObject({answerKey:'6',steps:[
      {body:expect.stringMatching(/24 ÷ 3 = 8 с.+24 × 8 − 3 × 8²\/2 = 96 м.+0 < t < 8/su)},
      {body:expect.stringContaining('24t − 3t²/2 = 90')},
      {body:expect.stringMatching(/t² − 16t \+ 60 = 0.+\(t − 10\)\(t − 6\) = 0.+автомобиль уже остановился/su)},
      {moment:{minutes:'1/10'},body:expect.stringContaining('24 × 6 − 3 × 6²/2 = 90 м')},
    ],equationSteps:[{body:expect.stringContaining('t² − 16t + 60 = 0')}]})
    source.parameters.find(p => p.id === 'brake')!.value = '2'
    source.parameters.find(p => p.id === 'metres')!.value = '108'
    const edited = solve(source)
    expect(edited.answerKey).toBe('6')
    expect(edited.steps[0].body).toContain('24 ÷ 2 = 12 с')
    expect(edited.steps[0].body).toContain('24 × 12 − 2 × 12²/2 = 144 м')
    expect(edited.steps[0].body).toContain('0 < t < 12')
    expect(edited.steps[2].body).toContain('К моменту 18 с автомобиль уже остановился')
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
    expect(result.steps[0].model?.followup).toContain('1/x = 1/4 − 1/6')
    expect(doc).toEqual(saved)
  })
})
