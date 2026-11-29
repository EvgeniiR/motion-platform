import { describe, expect, test } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { generatedStatementNodes } from './statement'
import type { Lesson } from '../domain/model'
import { decodeLessonDocument, type LessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { generateStatement, generateStatementQuestion } from './statement'
import {
  decodeLinkedStatement, resolveStatement, resolveStatementReference,
  statementReferenceNode, statementReferenceOptions, statementTextNode,
  type LinkedStatement,
} from './statementBindings'

function lesson(): Lesson {
  return {
    id: 'route-lesson',
    title: 'Движение по прямой',
    parameters: [
      { id: 'm', label: 'Расстояние', value: '6', unit: 'км', given: true },
      { id: 'v', label: 'v', value: '12', unit: 'км/ч', given: true },
    ],
    scene: {
      environment: 'road', unit: 'км', period: 'hour', extent: '30', duration: '60',
      landmarks: [
        { id: 'mark', label: 'М', at: { param: 'm' } },
        { id: 'finish', label: 'Финиш', at: '20' },
      ],
      actors: [{
        id: 'rider', name: 'Велосипедист', glyph: 'cyclist', color: '#116b64', initial: '0',
        stages: [{ id: 'ride', start: { kind: 'time', minutes: '3/2' }, rate: { param: 'v' } }],
      }],
    },
    question: { kind: 'position', actorId: 'rider', minutes: '2' },
  }
}

function linked(): LinkedStatement {
  return {
    version: 1,
    nodes: [
      statementTextNode('  Отметка '),
      statementReferenceNode({ kind: 'landmark', markId: 'mark', field: 'name' }),
      statementTextNode(' имеет координату '),
      statementReferenceNode({ kind: 'landmark', markId: 'mark', field: 'coordinate' }),
      statementTextNode('.\n'),
      statementReferenceNode({ kind: 'actor', actorId: 'rider' }),
      statementTextNode(' едет со скоростью '),
      statementReferenceNode({ kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'rate' }),
      statementTextNode('  '),
    ],
  }
}

describe('resolved statements', () => {
  test('binds names, exact numbers and authored units while preserving literal whitespace', () => {
    const source = { lesson: lesson(), statement: linked() }
    const nodeIds = source.statement.nodes.map((node) => node.id)
    expect(resolveStatement(source)).toEqual({
      text: '  Отметка М имеет координату 6 км.\nВелосипедист едет со скоростью 12 км/ч  ',
      mode: 'linked', missing: 0, unknown: 0,
    })
    source.lesson.scene.landmarks[0].label = 'Поворот'
    source.lesson.scene.actors[0].name = 'Гонщик'
    Object.assign(source.lesson.parameters[0], { value: '9000', unit: 'm' })
    Object.assign(source.lesson.parameters[1], { value: '7/3', unit: 'm/s' })
    expect(resolveStatement(source).text)
      .toBe('  Отметка Поворот имеет координату 9000 м.\nГонщик едет со скоростью 7/3 м/с  ')
    expect(source.statement.nodes.map((node) => node.id)).toEqual(nodeIds)
  })

  test('formats signed rates, exact times, and the model question without reading playback', () => {
    const current = lesson()
    const stage = current.scene.actors[0].stages[0]
    stage.rate = '-5/2'
    expect(resolveStatementReference(current, { kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'rate' }))
      .toEqual({ text: '−5/2 км/ч', status: 'resolved' })
    expect(resolveStatementReference(current, { kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'rate', absolute: true }))
      .toEqual({ text: '5/2 км/ч', status: 'resolved' })
    expect(resolveStatementReference(current, { kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'start' }))
      .toEqual({ text: 'через 3/2 мин от начала отсчёта', status: 'resolved' })
    stage.start = { kind: 'reaches', actorId: 'rider', markId: 'mark' }
    expect(resolveStatementReference(current, { kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'start' }).text)
      .toBe('в момент, когда участник «Велосипедист» достигнет отметки «М»')
    const question = 'Какой будет координата участника «Велосипедист» через 2 мин от начала отсчёта?'
    expect(resolveStatementReference(current, { kind: 'question' }).text).toBe(question)
    expect(generateStatementQuestion(current)).toBe(question)
  })

  test('uses symbolic hidden quantities and does not consult any illustrative values', () => {
    const current = lesson()
    Object.assign(current.parameters[1], { given: false, value: '987654321' })
    current.scene.actors[0].stages[0].rate = { op: 'add', left: { param: 'v' }, right: '2' }
    const statement: LinkedStatement = {
      version: 1,
      nodes: [
        statementReferenceNode({ kind: 'parameter', paramId: 'v', field: 'value' }),
        statementTextNode('; '),
        statementReferenceNode({ kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'rate' }),
      ],
    }
    const result = resolveStatement({ lesson: current, statement })
    expect(result).toEqual({ text: 'v км/ч; (v + 2) км/ч', mode: 'linked', missing: 0, unknown: 2 })
    Object.defineProperty(current.parameters[1], 'value', {
      get() { throw new Error('An illustrative value must not be read') },
    })
    expect(resolveStatement({ lesson: current, statement })).toEqual(result)
    expect(resolveStatementReference(current, { kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'rate', absolute: true }).text)
      .toBe('|v + 2| км/ч')
    expect(resolveStatementReference(current, { kind: 'parameter', paramId: 'v', field: 'value', absolute: true }).text)
      .toBe('|v| км/ч')
  })

  test('keeps generated equality values linked when a parameter becomes unknown', () => {
    const current = lesson()
    current.relations = [{ id: 'eq', left: { param: 'v' }, right: '12', unit: 'км/ч' }]
    const ref = { kind: 'relation', relationId: 'eq' } as const
    expect(resolveStatementReference(current, ref)).toEqual({
      text: 'Дано равенство 12 = 12 (единицы «км/ч»).', status: 'resolved',
    })
    current.parameters[1].given = false
    Object.defineProperty(current.parameters[1], 'value', {
      get() { throw new Error('An illustrative equality term must not be read') },
    })
    expect(resolveStatementReference(current, ref)).toEqual({
      text: 'Дано равенство v = 12 (единицы «км/ч»).', status: 'unknown',
    })
    current.relations = []
    expect(resolveStatementReference(current, ref).status).toBe('missing')
  })

  test('surfaces missing source IDs while preserving the reference for repair', () => {
    const current = lesson()
    const node = statementReferenceNode({ kind: 'landmark', markId: 'finish', field: 'coordinate' })
    const source = { lesson: current, statement: { version: 1 as const, nodes: [node] } }
    current.scene.landmarks = current.scene.landmarks.filter(({ id }) => id !== 'finish')
    expect(resolveStatement(source)).toEqual({
      text: '[ссылка недоступна]', mode: 'linked', missing: 1, unknown: 0,
    })
    expect(decodeLinkedStatement(JSON.parse(JSON.stringify(source.statement))).nodes).toEqual([node])
    expect(statementReferenceOptions(current).some(({ label }) => label === 'М — координата')).toBe(true)
    expect(statementReferenceOptions(current).some(({ label }) => label.startsWith('Финиш'))).toBe(false)
  })

  test('uses only model text for automatic statements and preserves plain strings exactly', () => {
    const current = lesson()
    for (const statementOverride of ['', '  Своё условие.\nУзнайте x.  ']) {
      expect(resolveStatement({ lesson: current, statementOverride }))
        .toEqual({ text: statementOverride, mode: 'plain', missing: 0, unknown: 0 })
    }
    expect(resolveStatement({ lesson: current }))
      .toEqual({ text: generateStatement(current), mode: 'automatic', missing: 0, unknown: 0 })
  })
})

describe('statement document and public snapshot formats', () => {
  test('protects linked documents with version 3 and reads v1/v2 authored words verbatim', () => {
    const statementOverride = '  Авторский текст.\n'
    for (const version of [1, 2]) {
      expect(decodeLessonDocument({ version, lesson: lesson(), notes: [], statementOverride }))
        .toMatchObject({ version: 2, statementOverride })
    }

    const doc: LessonDocument = { version: 3, lesson: lesson(), notes: [], statement: linked() }
    expect(decodeLessonDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
    expect(() => decodeLessonDocument({ ...doc, version: 2 })).toThrow()
    expect(() => decodeLessonDocument({ ...doc, statementOverride })).toThrow()
    expect(() => decodeLessonDocument({ ...doc, statement: undefined })).toThrow()
    expect(decodeLessonDocument({ ...doc, version: 2, statement: undefined })).toMatchObject({ version: 2 })
  })

  test('rejects malformed or augmented statement nodes at the private and public boundaries', () => {
    const doc: LessonDocument = { version: 3, lesson: lesson(), notes: [], statement: linked() }
    const publicCopy = createTaskSnapshot(doc)
    const node = statementReferenceNode({ kind: 'parameter', paramId: 'v', field: 'value' })
    for (const nodes of [
      [node, node],
      [{ ...node, trial: 'private-sample' }],
      [{ ...node, reference: { ...node.reference, sampleValue: 'private-sample' } }],
      [{ ...node, reference: { kind: 'parameter', paramId: '', field: 'value' } }],
      [{ ...node, reference: { kind: 'parameter', paramId: 'v', field: 'sample' } }],
      [{ ...node, reference: { kind: 'stage', actorId: 'rider', stageId: 'ride', field: 'start', absolute: true } }],
    ]) {
      const statement = { version: 1, nodes }
      expect(() => decodeLessonDocument({ ...doc, statement })).toThrow()
      expect(() => decodeTaskSnapshot({ ...publicCopy, statement })).toThrow()
    }
  })

  test('keeps old immutable snapshots and round trips linked snapshots independently', () => {
    const legacy: LessonDocument = { version: 2, lesson: lesson(), notes: [], statementOverride: '  Было условие\n' }
    const oldShare = JSON.parse(JSON.stringify(createTaskSnapshot(legacy)))
    expect(oldShare.version).toBe(1)
    expect(decodeTaskSnapshot(oldShare).statementOverride).toBe(legacy.statementOverride)
    expect(openTaskCopy(oldShare).statementOverride).toBe(legacy.statementOverride)

    const doc: LessonDocument = { version: 3, lesson: lesson(), notes: [], statement: linked() }
    Object.assign(doc.lesson.parameters[1], { given: false, value: '987654321' })
    const snapshot = createTaskSnapshot(doc, { publicIllustrations: { v: '18' } })
    expect(snapshot.version).toBe(2)
    expect(snapshot.statement).toEqual(doc.statement)
    expect(JSON.stringify(snapshot)).not.toContain('987654321')
    expect(resolveStatement(snapshot).text).toContain('v км/ч')
    expect(resolveStatement(snapshot).text).not.toContain('18')
    expect(() => decodeTaskSnapshot({ ...snapshot, version: 1 })).toThrow()
    expect(() => decodeTaskSnapshot({ ...snapshot, statement: undefined })).toThrow()

    const copy = openTaskCopy(decodeTaskSnapshot(JSON.parse(JSON.stringify(snapshot))))
    expect(copy.version).toBe(3)
    expect(copy.lesson.id).not.toBe(doc.lesson.id)
    expect(copy.statement).toEqual(doc.statement)
    copy.lesson.parameters[0].value = '9'
    expect(resolveStatement(copy).text).toContain('9 км')
    expect(resolveStatement(snapshot).text).toContain('6 км')
    expect(Object.isFrozen(doc.statement?.nodes)).toBe(false)
  })
})

describe('English statement presentation', () => {
  test('keeps exact givens and live references when an English condition is edited and reopened', () => {
    const current = lesson()
    current.scene.actors[0].name = 'Rider {{1}}'
    current.scene.landmarks[1].label = 'Finish'
    current.question = {kind:'arrival', actorId:'rider', markId:'finish', afterMinutes:'4', ordinal:21}
    withAppLocale('en', () => {
      const statement = {version: 1 as const, nodes: generatedStatementNodes(current)}
      const source = {version:3 as const, lesson:current, notes:[], statement}
      expect(resolveStatement(source).text).toBe(generateStatement(current))
      expect(generateStatementQuestion(current)).toBe('How many minutes after the start does “Rider {{1}}” reach marker “Finish” for the 21st time? Count only arrivals strictly after 4 min.')
      expect(resolveStatement(source).text).toContain('3/2 min after the start')

      statement.nodes.unshift(statementTextNode('Мои заметки {{0}}.\n'))
      const saved = decodeLessonDocument(JSON.parse(JSON.stringify(source)))
      saved.lesson.parameters[1].value = '13/2'
      expect(resolveStatement(saved).text).toContain('13/2 km/h')
      expect(resolveStatement(saved).text).toContain('Мои заметки {{0}}.\n')
      expect(resolveStatementReference(current, {kind:'actor', actorId:'gone'})).toEqual({
        text:'[missing reference]', status:'missing',
      })
      expect(statementReferenceOptions(current)).toContainEqual(expect.objectContaining({group:'Stages', label:'Rider {{1}} · stage 1 — start'}))
    })
  })

  test('loads a Russian authored statement without translating its literal text or changing its stored values', () => {
    const current = lesson()
    const statement = linked()
    const doc = decodeLessonDocument({version:3, lesson:current, notes:[], statement})
    const original = JSON.stringify(doc)
    const russian = resolveStatement(doc)
    withAppLocale('en', () => {
      expect(resolveStatement(doc).text).toBe('  Отметка М имеет координату 6 km.\nВелосипедист едет со скоростью 12 km/h  ')
      const legacy = decodeLessonDocument({version:2, lesson:current, notes:[], statementOverride:'Вместе {{0}}.\n'})
      expect(resolveStatement(legacy).text).toBe('Вместе {{0}}.\n')
    })
    expect(resolveStatement(doc)).toEqual(russian)
    expect(JSON.stringify(doc)).toBe(original)
  })
})
