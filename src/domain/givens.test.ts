import { describe, expect, it } from 'vitest'
import { containsParameterValue, parameterDomain, type Lesson, type Scalar } from './model'
import { illustrationIssues } from './illustration'
import { q } from './rational'
import { compileScene } from './simulation'
import { validateLesson } from './validation'

function workLesson(): Lesson {
  const job = {param:'job'}
  const t = {param:'t'}
  const rate = (time: Scalar): Scalar => ({op:'div', left:job, right:time})
  return {
    id: 'work-trial', title:'Work trial',
    parameters: [
      {id:'t', label:'t', value:'10', unit:'h', given:false, domain:{min:'0',minExclusive:true}},
      {id:'gap', label:'Extra time', value:'300', unit:'min', given:true},
      {id:'job', label:'Order', value:'1', unit:'job', given:true},
      {id:'together', label:'Time together', value:'6', unit:'h', given:true},
    ],
    scene:{environment:'work',actors:[],landmarks:[],period:'hour',unit:'job',extent:'1',duration:'360'},
    relations:[{id:'both',unit:'job/h',
      left:{op:'add', left: rate(t), right:rate({op:'add',left:t,right:{param:'gap'}})},
      right:rate({param:'together'}),
    }],
    question:{kind:'parameter',paramId:'t'},
  }
}

describe('authored algebraic givens', () => {
  it('preserves a dimensioned joint work equation through JSON and evaluates only its selected illustration', () => {
    const lesson = workLesson()
    const saved: unknown = JSON.parse(JSON.stringify(lesson))
    validateLesson(saved)
    expect(saved).toEqual(lesson)
    expect(illustrationIssues(saved,compileScene(saved))).toEqual([])
    saved.parameters[0].value = '5'
    validateLesson(saved)
    expect(illustrationIssues(saved,compileScene(saved))).toEqual([{kind:'relation',id:'both'}])
    saved.parameters[0].value = '-3' // A root outside the stated physical domain.
    expect(illustrationIssues(saved,compileScene(saved))).toEqual([{kind:'domain',id:'t'}])
    saved.parameters[0].value = '0'
    expect(illustrationIssues(saved,compileScene(saved))).toEqual([{kind:'domain',id:'t'},{kind:'undefinedRelation',id:'both'}])
  })

  it('enforces a typed duration independently of its unit, label, explicit bounds and trial value', () => {
    const doc = workLesson()
    const p = doc.parameters[0]
    delete p.domain
    p.value = '-3' // signed algebraic solution to the two-worker equality
    expect(illustrationIssues(doc, compileScene(doc))).toEqual([])
    p.role = 'duration'
    expect(containsParameterValue(parameterDomain(p), q('-3'))).toBe(false)
    expect(containsParameterValue(parameterDomain(p), q('0'))).toBe(true)
    expect(illustrationIssues(doc, compileScene(doc))).toEqual([{kind:'domain', id:'t'}])
    p.domain = {min:'0', minExclusive:true}
    expect(containsParameterValue(parameterDomain(p), q('0'))).toBe(false)
    p.domain = {min:'-2', minExclusive:true, max:'1/2', maxExclusive:true}
    expect(parameterDomain(p)).toEqual({min:'0', minExclusive:false, max:'1/2', maxExclusive:true})
    p.domain = {max:'-1'}
    validateLesson(doc) // Conflicting premises remain available to the solver.
    expect(containsParameterValue(parameterDomain(p), q('0'))).toBe(false)
    expect(parameterDomain(JSON.parse(JSON.stringify(p)))).toEqual({min:'0', minExclusive:false, max:'-1'})
    // Validation checks the role even when the parameter is unused elsewhere.
    doc.relations = []
    for (const valid of ['h','min','s','сутки']) {
      p.unit = valid
      validateLesson(doc)
    }
    for (const invalid of ['km','km/h','1','']) {
      p.unit = invalid
      expect(() => validateLesson(doc)).toThrow(/unit/i)
    }
    delete p.role
    p.unit = 'h'
    p.label = 'Duration'
    delete p.domain
    expect(containsParameterValue(parameterDomain(p), q('-20'))).toBe(true)
  })

  it('rejects bad references, duplicate relation IDs and incompatible dimensions', () => {
    const doc = workLesson()
    doc.question = {kind:'parameter',paramId:'lost'}
    expect(() => validateLesson(doc)).toThrow(/lost/)
    doc.question.paramId = 't'
    const relation = doc.relations![0]
    relation.unit = 'km/h'
    expect(() => validateLesson(doc)).toThrow(/unit/i)
    relation.unit = 'job/h'
    relation.right = {param:'missing'}
    expect(() => validateLesson(doc)).toThrow(/missing/)
    relation.right = '1/6'
    doc.relations!.push(relation)
    expect(() => validateLesson(doc)).toThrow(/Duplicate/)
  })

  it('accepts contradictory factual premises while diagnosing the example independently', () => {
    const doc = workLesson()
    doc.relations!.push({id:'another',left:{param:'t'},right:'12',unit:'h'})
    doc.observations = [{id:'stock',quantity:{kind:'stock'},minutes:'60',value:'1/2'}]
    validateLesson(doc)
    expect(illustrationIssues(doc, compileScene(doc))).toEqual([
      {kind:'relation',id:'another'}, {kind:'observation',id:'stock'},
    ])
  })

  it('compares open and closed endpoints exactly in authored units', () => {
    const doc = workLesson()
    const p = doc.parameters[0]
    expect(containsParameterValue(undefined,q('-99'))).toBe(true)
    p.domain = {min:'1/3', max:'0.5', maxExclusive:true}
    expect(containsParameterValue(p.domain,q('1/3'))).toBe(true)
    expect(containsParameterValue(p.domain,q('1/2'))).toBe(false)
    expect(containsParameterValue(p.domain,q('7/15'))).toBe(true)
    for (const bad of [{min:'2',max:'1'}, {min:'1',max:'1',minExclusive:true}, {minExclusive:true}, {max:'abc'}]) {
      p.domain = bad
      expect(() => validateLesson(doc)).toThrow()
    }
    p.domain = {min:'1',max:'1'}
    validateLesson(doc)
    p.given = true
    validateLesson(doc)
    expect(illustrationIssues(doc, compileScene(doc))).toContainEqual({kind:'domain',id:'t'})
  })
})
