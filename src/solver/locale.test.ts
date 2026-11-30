import { afterEach, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { displayLesson } from '../content/builtinLocale'
import type { Lesson } from '../domain/model'
import { setAppLocale } from '../i18n/locale'
import { solve } from './solve'

afterEach(() => setAppLocale('ru'))

it('changes the language of the pursuit proof while preserving authored labels, positions and exact times', () => {
  const lesson = structuredClone(catalog.find(item => item.id === 'cyclist-pursuit')!)
  lesson.scene.actors[0].name = 'Ира {{0}}'
  const original = structuredClone(lesson)
  const russian = solve(lesson)
  setAppLocale('en')
  const english = solve(lesson)
  expect(russian.answer).toBe('90 мин от начала, на отметке 18 км')
  expect(english.answer).toBe('90 min from the start, at 18 km')
  expect(english.answerKey).toBe('90,18')
  expect(english.answerKey).toBe(russian.answerKey)
  expect(english.steps.at(-1)?.body).toContain('Ира {{0}} covers 12 × 1 = 12 km in 1 h')
  expect(english.steps.at(-1)?.body).toContain('6 + 12 = 18 km')
  expect(english.steps[1].body).toContain('18 − 12 = 6 km/h')
  expect(english.steps.map(step => step.moment?.minutes)).toEqual(russian.steps.map(step => step.moment?.minutes))
  expect(english.evidence?.kind).toBe('catch')
  expect(english.evidence?.kind === 'catch' && english.evidence.rows)
    .toEqual(russian.evidence?.kind === 'catch' && russian.evidence.rows)
  setAppLocale('ru')
  expect(solve(lesson)).toEqual(russian)
  expect(lesson).toEqual(original)
})

it('localizes decimal notation, evidence labels and explanations of an unreachable target', () => {
  const lesson = structuredClone(catalog.find(item => item.id === 'tank-valves')!)
  setAppLocale('en')
  const result = solve(lesson)
  expect(result.answer).toBe('7.5 min from the start')
  expect(result.evidence).toMatchObject({kind:'stock', series:[{name:'Water volume'}]})
  expect(result.steps[2]).toMatchObject({title:'The drain stops', body:'Water flows in at 8 L/min.'})
  expect(result.steps.at(-1)?.body).toContain('4 + 3.5 = 7.5 min')
  lesson.question = {kind:'stockTarget', target:'61'}
  expect(solve(lesson)).toMatchObject({status:'unreachable', answer:'The tank cannot hold 61 L.'})
})

it('retains exact fractions and authored mathematical symbols in English', () => {
  const lesson = structuredClone(catalog[0])
  lesson.parameters.push({id:'custom', label:'Я₂', unit:'мерки', given:true, value:'5/7'})
  lesson.question = {kind:'parameter', paramId:'custom'}
  setAppLocale('en')
  const result = solve(lesson)
  expect(result.answer).toBe('5/7 мерки')
  expect(result.steps.at(-1)).toMatchObject({title:'Requested quantity', body:'Я₂ = 5/7 мерки.'})
})

it('explains multiple roots, irrational roots and contradictions with the authored variable', () => {
  const parameter = {id:'offset', label:'z', given:false, value:'99', unit:'h'}
  const variable = {param:parameter.id}
  const lesson: Lesson = {
    id:'square', title:'Time offset', parameters:[parameter],
    scene:{environment:'work', unit:'job', period:'hour', extent:'1', duration:'60', landmarks:[], actors:[]},
    question:{kind:'parameter', paramId:parameter.id},
    relations:[{id:'square', unit:'h*h', left:{op:'mul', left:variable, right:variable}, right:'1/9'}],
  }
  setAppLocale('en')
  const result = solve(lesson)
  expect(result.status).toBe('underdetermined')
  const cases = result.steps.flatMap(step => step.provenCase?.bindings ?? [])
  expect(cases.map(binding => binding.value).sort()).toEqual(['-1/3', '1/3'])
  expect(result.steps.map(step => step.body).join(' ')).toContain('z²')
  lesson.relations![0].right = '2'
  const unsupported = solve(lesson)
  expect(unsupported.status).toBe('unsupported')
  expect(unsupported.steps[0].body).toContain('irrational')
  lesson.relations![0].right = '-1'
  const inconsistent = solve(lesson)
  expect(inconsistent.status).toBe('inconsistent')
  expect(inconsistent.steps[0].body).toContain('no real roots')
})

it('uses role names in sentences while keeping legend labels and authored names intact', () => {
  const chase = catalog.find(lesson => lesson.id === 'cyclist-pursuit')!
  setAppLocale('en')
  const view = displayLesson(chase)
  const proof = solve(view)
  const [first, second] = view.scene.actors.map(actor => actor.name)
  expect(proof.steps[0].body).toMatch(/^(?:The first cyclist|Cyclist 1) travels 6 km to reach M\./)
  expect(proof.steps[0].body).toMatch(/(?:The second cyclist|Cyclist 2) starts moving at this time\./)
  expect(proof.steps.at(-1)?.body).toMatch(/^(?:The first cyclist|Cyclist 1) covers 12 × 1 = 12 km in 1 h\./)
  expect(proof.evidence).toMatchObject({series:[{name:first}, {name:second}]})
  const clock = displayLesson(catalog.find(lesson => lesson.id === 'clock-hands')!)
  expect(solve(clock).steps[1].body).toContain('the minute hand turns 360° ÷ 60 = 6° and the hour hand turns 360° ÷ 720 = 0.5°')
  const authored = structuredClone(chase)
  authored.scene.actors[0].name = 'Boat'
  expect(solve(displayLesson(authored)).steps[0].body).toMatch(/^Boat travels 6 km/)
})

it.each([false, true])('gives positive closing speeds for the raft under either axis orientation (reversed %s)', reverseAxis => {
  const lesson = structuredClone(catalog.find(item => item.id === 'river-raft-meeting')!)
  if (reverseAxis) {
    lesson.scene.actors[0].initial = '12'
    lesson.scene.actors[1].initial = '0'
    lesson.scene.current = '-3'
    lesson.scene.actors[1].stages[0].rate = '12'
  }
  for (const [firstId, secondId] of [['raft','boat'], ['boat','raft']]) {
    lesson.question = {kind:'firstCoincidence', firstId, secondId, afterMinutes:'0'}
    for (const locale of ['ru','en'] as const) {
      setAppLocale(locale)
      const result = solve(lesson)
      expect(result.answerKey).toBe('75')
      const closing = result.steps.slice(0,2)
      expect(closing.map(step => step.moment?.minutes)).toEqual(['0','20'])
      expect(closing[0].body).toContain(locale === 'ru' ? 'со скоростью 3 км/ч' : 'at 3 km/h')
      expect(closing[1].body).toContain(locale === 'ru' ? '9 + 3 = 12 км/ч' : '9 + 3 = 12 km/h')
    }
  }
})

it('keeps each unknown identifiable throughout a multi-step proof', () => {
  const hike = solve(catalog.find(item => item.id === 'road-saddle-descent')!)
  expect(hike.steps[0]).toMatchObject({title:'Время подъёма',body:expect.stringContaining('5 − 2 = 3 ч')})
  expect(hike.steps[2]).toMatchObject({title:'Скорость на спуске',body:expect.stringContaining('= 5 км/ч')})
})
