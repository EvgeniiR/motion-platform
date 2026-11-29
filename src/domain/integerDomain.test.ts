import {describe, expect, it} from 'vitest'
import {generateStatement} from '../content/statement'
import {decodeLessonDocument, requiredLessonDocumentVersion} from '../library/storage'
import {createTaskSnapshot, decodeTaskSnapshot} from '../sharing/snapshot'
import {solve} from '../solver/solve'
import {type Lesson, type ParameterDomain} from './model'
import {validateLesson} from './validation'

function sample(domain: ParameterDomain): Lesson {
  return {id:'integer-interval',title:'Interval',parameters:[{id:'n',label:'n',unit:'1',given:false,value:'2',domain}],
    scene:{environment:'work',unit:'item',period:'hour',extent:'10',duration:'60',actors:[],landmarks:[]},
    question:{kind:'parameter',paramId:'n'}}
}

describe('whole-number premises in the original unit', () => {
  it('recognizes singleton intervals, open endpoints, empty intervals, and alternatives', () => {
    expect(solve(sample({integer:true,min:'-5/2',max:'-1',maxExclusive:true})).answer).toMatch(/[-−]2/)
    expect(solve(sample({integer:true,min:'1',max:'2',minExclusive:true,maxExclusive:true})).status).toBe('inconsistent')
    expect(solve(sample({integer:true,min:'4/3',max:'3'})).status).toBe('underdetermined')
    expect(solve(sample({min:'4/3',max:'3'})).status).toBe('underdetermined')
  })
  it('states, preserves and versions the choice through a lesson and a public copy', () => {
    const lesson = sample({integer:true})
    const doc = {version:9 as const,lesson,notes:[]}
    expect(generateStatement(lesson)).toContain('целые значения')
    expect(requiredLessonDocumentVersion(doc)).toBe(9)
    expect(decodeLessonDocument(doc).lesson).toEqual(lesson)
    expect(() => decodeLessonDocument({...doc,version:8})).toThrow()
    const snapshot = createTaskSnapshot(doc, {publicIllustrations:{n:'3'}})
    expect(snapshot.version).toBe(7)
    expect(decodeTaskSnapshot(snapshot).lesson.parameters[0].domain?.integer).toBe(true)
    expect(() => decodeTaskSnapshot({...snapshot,version:6})).toThrow()
    lesson.parameters[0].domain = {integer:false} as unknown as ParameterDomain
    expect(() => validateLesson(lesson)).toThrow()
  })
})
