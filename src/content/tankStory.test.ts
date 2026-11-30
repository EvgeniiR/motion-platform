import { expect, it } from 'vitest'
import type { Lesson } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement } from './statementBindings'
import { withPreSceneStoryWording } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const tank = (id: string) => structuredClone(catalog.find(lesson => lesson.id === id)!)

it('writes a classroom question for a fresh tank with one pipe', () => {
  const lesson: Lesson = {
    id: 'fresh-tank', title: 'Бак', parameters: [],
    scene: {
      environment: 'tank', unit: 'L', period: 'minute', extent: '10', duration: '120', landmarks: [],
      actors: [{id: 'pipe', name: 'Труба 1', color: '#123456', glyph: 'inlet', initial: '0',
        stages: [{id: 'start', start: {kind: 'time', minutes: '0'}, rate: '1'}]}],
    },
    question: {kind: 'stockTarget', target: '10'},
  }
  expect(generateStatement(lesson)).toBe([
    'В баке вместимостью 10 л сначала 0 л воды.',
    'Труба 1 пропускает в бак 1 л/мин с начала отсчёта.',
    'Через сколько времени ёмкость заполнится доверху?',
  ].join('\n\n'))
})

it('keeps the common switch and the overflow rule in a fill-and-drain problem', () => {
  const lesson = tank('tank-fill-and-drain')
  const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
  expect(resolveStatement({lesson, statement}).text).toBe(generateStatement(lesson))
  expect(generateStatement(lesson)).toContain('Подающая труба закрывается через 5 мин от начала отсчёта. Слив открывается в тот же момент и отводит из бака 5 л/мин.')
  expect(generateStatement(lesson)).toContain('лишняя вода перельётся через край')

  lesson.parameters.find(parameter => parameter.id === 'switch-time')!.value = '7'
  lesson.parameters.find(parameter => parameter.id === 'drain-rate')!.value = '4'
  const updated = resolveStatement({lesson, statement}).text
  expect(updated).toContain('Подающая труба закрывается через 7 мин от начала отсчёта. Слив открывается в тот же момент и отводит из бака 4 л/мин.')
  expect(updated).toContain('Через сколько времени после открытия подающей трубы бак опустеет?')
})

it('keeps distinct starts and chronological flow, even when the rate sign differs from the glyph', () => {
  const lesson = tank('tank-valves')
  lesson.id = 'teacher-tank'
  const [inlet, outlet] = lesson.scene.actors
  outlet.glyph = 'inlet'
  outlet.stages[0].start = {kind: 'time', minutes: '1'}
  inlet.stages.push({id: 'inlet-slow', start: {kind: 'time', minutes: '3'}, rate: '6'})
  outlet.stages.push({id: 'outlet-reopen', start: {kind: 'afterPrevious', minutes: '2'}, rate: '-2'})
  lesson.scene.actors.reverse()
  const prose = generateStatement(lesson)
  expect(prose.indexOf('Слив открывается через 1 мин')).toBeLessThan(prose.indexOf('Подающая труба через 3 мин'))
  expect(prose).toContain('Слив открывается через 2 мин после начала предыдущего этапа для этой трубы и отводит из бака 2 л/мин.')
  expect(prose).toContain('Подача воды продолжается с прежним расходом.')
  const nodes = generatedStatementNodes(lesson)
  expect(nodes).toContainEqual(expect.objectContaining({kind: 'reference', reference: {
    kind: 'stage', actorId: outlet.id, stageId: 'outlet-reopen', field: 'start',
  }}))
  expect(nodes).toContainEqual(expect.objectContaining({kind: 'reference', reference: {
    kind: 'stage', actorId: outlet.id, stageId: outlet.stages[0].id, field: 'rate', absolute: true,
  }}))
})

it('explains the dry boundary when a drain runs before filling and preserves the target in English', () => {
  const lesson = tank('tank-valves')
  lesson.scene.initialStock = '0'
  lesson.scene.actors[0].stages[0].start = {kind: 'time', minutes: '4'}
  lesson.question = {kind: 'stockTarget', target: '22', answerUnit: 'h'}
  expect(generateStatement(lesson)).toContain('Из пустого бака может вытекать только вода, которая в него поступает.')
  withAppLocale('en', () => {
    const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
    const prose = generateStatement(lesson)
    expect(prose).toContain('How many hours after the start will the volume of water first reach 22 L?')
    expect(resolveStatement({lesson, statement}).text).toBe(prose)
  })
})

it('leaves explicit bounds in the statement and does not inspect a hidden rate for direction', () => {
  const lesson = tank('tank-valves')
  const flow = lesson.parameters.find(parameter => parameter.id === 'outflow')!
  flow.given = false
  flow.domain = {min: '-10', max: '10', integer: true}
  Object.defineProperty(flow, 'value', {get() { throw new Error('Read the illustration sample') }})
  const prose = generateStatement(lesson)
  expect(prose).toContain('целое число')
  expect(prose).toContain('Слив работает с неизвестным расходом')
})

it('retains the earlier view for rechecking saved linked statements', () => {
  const lesson = tank('tank-valves')
  const legacy = withPreSceneStoryWording(() => generateStatement(lesson))
  expect(legacy).toContain('Обе трубы открывают одновременно.')
  expect(legacy).toContain('после открытия обеих труб бак наполнится?')
  expect(generateStatement(lesson)).not.toBe(legacy)
})

it('retains the edited conditions and their question wording in both languages', () => {
  for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
    for (const lesson of catalog.filter(entry => entry.scene.environment === 'tank')) {
      const doc = builtinDocument(lesson)
      if (!doc.statement) continue
      const previous = withPreSceneStoryWording(() => resolveStatement(doc).text)
      expect(resolveStatement(doc).text, lesson.id).toBe(previous)
    }
  })
})
