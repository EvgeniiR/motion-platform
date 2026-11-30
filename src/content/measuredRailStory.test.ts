import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withFirstSceneStoryWording } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const rail = (id: string) => structuredClone(catalog.find(lesson => lesson.id === id)!)
const measured = catalog.filter(lesson => /^ege-rail-(?:passage|two-crossings|train-crossing)-|^exercise-train-(?:pole|wood|overtake|crossing)$/u.test(lesson.id))

it('uses timed passages for all matching catalog models and preserves the linked conditions', () => {
  expect(measured).toHaveLength(19)
  for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
    for (const lesson of measured) {
      const sceneOnly = resolveStatement({lesson}).text
      expect(sceneOnly, lesson.id).not.toBe(withFirstSceneStoryWording(() => resolveStatement({lesson}).text))
      expect(sceneOnly, lesson.id).not.toMatch(/Координата отметки|right-hand end|По условию|We are given/u)
      const doc = builtinDocument(lesson)
      expect(resolveStatement(doc).text, lesson.id).toBe(withFirstSceneStoryWording(() => resolveStatement(doc).text))
    }
  })
})

it('keeps relative geometry and live measurements for a train travelling in the opposite direction', () => {
  const lesson = rail('ege-rail-passage-02')
  lesson.id = 'teacher-mirrored-section'
  const [train] = lesson.scene.actors
  train.initial = {op:'sub', left:train.length!, right:train.initial}
  train.stages[0].rate = {op:'sub', left:'0', right:train.stages[0].rate}
  for (const mark of lesson.scene.landmarks) mark.at = {op:'sub', left:'0', right:mark.at}
  const length = lesson.parameters.find(parameter => parameter.id === 'trainLength')!
  Object.defineProperty(length, 'value', {get() { throw new Error('Read a hidden length') }})
  const linked = {version:1 as const, nodes:generatedStatementNodes(lesson)}
  expect(resolveStatement({lesson,statement:linked}).text).toBe(generateStatement(lesson))
  expect(generateStatement(lesson)).toContain('с постоянной скоростью 72 км/ч')
  expect(generateStatement(lesson)).toContain('Участок длиной 480 м поезд проходит полностью за 43 с.')
  lesson.parameters.find(parameter => parameter.id === 'seconds')!.value = '45'
  lesson.parameters.find(parameter => parameter.id === 'lengthObstruction')!.value = '500'
  expect(resolveStatement({lesson,statement:linked}).text).toContain('Участок длиной 500 м поезд проходит полностью за 45 с.')
})

it('keeps section order when relations are reordered and preserves extra bounds and captions', () => {
  const lesson = rail('ege-rail-two-crossings-01')
  lesson.id = 'teacher-two-sections'
  lesson.relations![0].label = 'Измерение в первой зоне'
  lesson.relations!.reverse()
  lesson.parameters.find(parameter => parameter.id === 'trainLength')!.domain!.max = '950'
  const prose = generateStatement(lesson)
  expect(prose).toContain('Участок длиной 160 м поезд проходит полностью за 30 с. Участок длиной 520 м поезд проходит полностью за 54 с.')
  expect(prose).toContain('950 м')
  expect(prose).toContain('Измерение в первой зоне')
  expect(prose).not.toContain('Координата отметки')
})

it('uses head and tail contacts for overtaking and falls back after moving a train', () => {
  const lesson = rail('ege-rail-train-crossing-02')
  lesson.id = 'teacher-train-overtake'
  withAppLocale('en', () => {
    const prose = generateStatement(lesson)
    expect(prose).toContain('in the same direction')
    expect(prose).toContain('when the front of the faster train reaches the rear of the slower train')
    expect(prose).toContain('when its rear clears the front of the slower train')
    lesson.scene.actors[1].initial = '2000'
    const edited = generateStatement(lesson)
    expect(edited).not.toContain('The overtake takes')
    expect(edited).toContain('We are given')
  })
})
