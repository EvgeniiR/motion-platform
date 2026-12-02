import {describe,expect,it} from 'vitest'
import {solve} from '../../solver/solve'
import {resolveScene} from '../../solver/sceneInference'
import {compileScene} from '../../domain/simulation'
import {validateLesson} from '../../domain/validation'
import {workRelationCases} from './workRelations'
import {requiredLessonDocumentVersion, decodeLessonDocument} from '../../library/storage'
import {createTaskSnapshot, decodeTaskSnapshot} from '../../sharing/snapshot'
import type {Lesson} from '../../domain/model'
import {withAppLocale} from '../../i18n/locale'

const [equal,volume,joint,team,swap] = workRelationCases
const set = (lesson: Lesson,id: string,value: string) => {lesson.parameters.find(p => p.id === id)!.value = value}

describe('editable work relations', () => {
  it.each(workRelationCases)('proves $id and preserves the native scene in private and public copies', item => {
    const lesson = item.build()
    validateLesson(lesson)
    const result = solve(lesson)
    expect(result.status, JSON.stringify(result.steps)).toBe('solved')
    const version = requiredLessonDocumentVersion({lesson,notes:[]})
    const doc = {version,lesson,notes:[]}
    expect(decodeLessonDocument(doc).lesson).toEqual(lesson)
    const publicIllustrations = Object.fromEntries(lesson.parameters.filter(p => !p.given).map(p=>[p.id,p.value]))
    const published = decodeTaskSnapshot(createTaskSnapshot(doc,{publicIllustrations}))
    expect(solve(published.lesson).answer).toBe(result.answer)
    expect(published.lesson.relations).toEqual(lesson.relations)
  })
  it('uses each contribution and the separate solo scene', () => {
    const lesson = equal.build()
    expect(solve(lesson).answer).toBe('10 ч от начала')
    lesson.question = {kind:'stockTarget',target:{param:'batch'},answerUnit:'min'}
    expect(solve(lesson).steps.at(-1)?.body).toContain('10 ч = 600 мин')
    lesson.question.answerUnit = 'h'
    set(lesson,'annaRate','9')
    set(lesson,'joint','9')
    expect(solve(lesson).answer).toBe('15 ч от начала')
    set(lesson,'secondTime','0')
    expect(solve(lesson).status).toBe('inconsistent')
  })
  it('compares equal contributions in days, with an exact solo finish on the minute clock', () => {
    const lesson = equal.build()
    lesson.scene.period = 'day'
    lesson.scene.duration = '30240'
    lesson.question = {kind:'stockTarget',target:{param:'batch'},answerUnit:'d'}
    for (const parameter of lesson.parameters) {
      if (parameter.unit === 'h') parameter.unit = 'd'
      if (parameter.unit === 'item/h') parameter.unit = 'item/d'
    }
    set(lesson,'joint','9')
    set(lesson,'firstTime','4')
    set(lesson,'secondTime','3')
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answer:'21 день от начала',answerKey:'30240'})
    expect(result.steps[0].model?.rows.map(row => row.values)).toEqual([['4','3'],['3','4']])
    expect(result.steps[0].model?.columns.join(' ')).toContain('сут')
    expect(result.steps.at(-1)?.moment?.minutes).toBe('30240')
    expect(withAppLocale('en',() => solve(lesson).answer)).toBe('21 days from the start')
    lesson.question.answerUnit = 'h'
    expect(solve(lesson).answer).toBe('504 ч от начала')
  })
  it('proves each of two print runs independently of the private illustration', () => {
    const lesson = volume.build()
    set(lesson,'sheets','300')
    expect(solve(lesson).answer).toBe('48 шт.')
    set(lesson,'gap','60')
    expect(solve(lesson).answer).toBe('60 шт.')
    set(lesson,'fast','10')
    expect(solve(lesson).status).toBe('inconsistent')
  })
  it('uses the workshop arithmetic only for the corresponding schedules and equations', () => {
    const examples = [
      [equal,'Как делится общая выработка',[['2','3'],['3','2']]],
      [volume,'Время печати одного листа',[['12','60 ÷ 12 = 5'],['15','60 ÷ 15 = 4']]],
      [team,'Опережение второй бригады',[['8','14'],['8 + 5 = 13','14 − 5 = 9']]],
      [swap,'Сравним время двух этапов',[['2','2','2 × 2 = 4'],['1','1','1']]],
    ] as const
    for (const [source,title,rows] of examples) {
      const lesson = source.build()
      lesson.id = 'teachers-copy'
      lesson.scene.actors.reverse()
      for (const p of lesson.parameters.filter(p => !p.given)) p.value = '111'
      const result = solve(lesson)
      expect(result.steps[0].title).toBe(title)
      expect(result.steps.find(step => step.model)?.model?.rows.map(row => row.values)).toEqual(rows)
      lesson.scene.actors[0].stages[0].start = {kind:'time',minutes:'1'}
      expect(solve(lesson).steps[0].title).not.toBe(title)
    }
  })

  it('rejects a positive noninteger root and keeps both possibilities if the premise is removed', () => {
    const lesson = joint.build()
    set(lesson,'slow','400')
    expect(solve(lesson).answer).toBe('2,5 ч от начала')
    expect(solve(lesson).steps.some(s=>s.body.includes('должно быть целым'))).toBe(true)
    set(lesson,'target','30')
    expect(solve(lesson).answer).toBe('5 ч от начала')
    delete lesson.parameters.find(p => p.id === 'slow')!.domain!.integer
    expect(solve(lesson).status).toBe('underdetermined')
  })
  it('distinguishes two positive whole rates from two irrational rates under the whole-number premise', () => {
    const lesson = joint.build()
    set(lesson,'batch','36')
    expect(solve(lesson).status).toBe('underdetermined')
    set(lesson,'batch','37')
    const result = solve(lesson)
    expect(result.status).toBe('inconsistent')
    expect(result.steps.map(step => step.body).join(' ')).toContain('по условию требуется целое значение')
    delete lesson.parameters.find(p => p.id === 'slow')!.domain!.integer
    expect(solve(lesson).status).toBe('unsupported')
  })
  it('moves workers at the same instant and balances separate worker-hour totals', () => {
    const lesson = team.build()
    set(lesson,'after','2')
    expect(solve(lesson).answer).toBe('10 ч')
    const display = resolveScene(lesson)
    expect(display.kind).toBe('absolute')
    if (display.kind === 'absolute') {
      expect(display.simulation.stateAt(240).actors.map(a=>a.position.toString())).toEqual(['32','56'])
      expect(display.simulation.stateAt(600).actors.map(a=>a.position.toString())).toEqual(['110','110'])
    }
    set(lesson,'moved','6')
    expect(solve(lesson).answer).toBe('8 ч')
    set(lesson,'moved','14')
    expect(solve(lesson).status).toBe('inconsistent')
    set(lesson,'moved','2')
    expect(solve(lesson).status).toBe('inconsistent')
  })
  it('derives the shares without supplying an absolute clock or pooling the two orders', () => {
    const lesson = swap.build()
    set(lesson,'later','11/7')
    expect(solve(lesson).answer).toBe('64 шт.')
    expect(resolveScene(lesson).kind).toBe('underdetermined')
    set(lesson,'later','1')
    expect(compileScene(lesson).stateAt(120).actors.map(a=>a.position.toString())).toEqual(['80','50'])
    expect(compileScene(lesson).stateAt(180).actors.map(a=>a.position.toString())).toEqual(['100','100'])
    set(lesson,'factor','3')
    expect(solve(lesson).answer).toBe('72 шт.')
    set(lesson,'sheets','81')
    expect(solve(lesson).status).toBe('inconsistent')
  })
})
