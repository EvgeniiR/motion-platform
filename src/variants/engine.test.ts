import { afterEach, describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { documentForIndependentCopy } from '../content/builtinLocale'
import { builtinDocument } from '../content/taskbookMetadata'
import { withPreSceneStoryWording, withReleasedStatementWording } from '../content/statementWording'
import { decodeLessonDocument, openVariantDocument } from '../library/storage'
import { isDetachedCatalogVariantCondition } from './catalogVariantStatement'
import { generatedStatementNodes } from '../content/statement'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import { withClassroomStatementWording } from '../content/statementWording'
import { q } from '../domain/rational'
import { compileScene } from '../domain/simulation'
import { variantInputs } from './sources'
import { format } from '../solver/facts'
import { solve } from '../solver/solve'
import { approximateVariantAnswer, runVariants, type VariantRequest } from './engine'
import { setAppLocale, withAppLocale } from '../i18n/locale'
import { decodeClassVariantSet, defaultVariantSettings, newVariantSet, variantBasis, type VariantValues } from './model'

afterEach(() => setAppLocale('ru'))

function subject(id:string):StatementSource {
  return {lesson:structuredClone(catalog.find(l => l.id === id)!)}
}
function teacher(id:string, values:VariantValues) {
  return runVariants(subject(id), {kind:'teacher', values})
}

describe('individual checked problems', () => {
  it.each(['distance', 'averageSpeed'] as const)('rechecks a changed velocity vertex for a %s question', async kind => {
    const doc = subject('exercise-speed-chart')
    doc.lesson.question = kind === 'distance'
      ? {kind, actorId:'speed', minutes:'300'}
      : {kind, actorId:'speed', fromMinutes:'0', toMinutes:'300'}
    // Raising the peak by 20 km/h adds a triangle with a one-hour base.
    const result = await runVariants(doc, {kind:'teacher', values:{'graph:leg-7:to':'100'}})
    expect(result.added[0]?.answer, result.message).toBe(kind === 'distance' ? '160 км' : '32 км/ч')
  })

  it('keeps checking a saved pursuit condition from before the scene stories revision', async () => {
    const doc = subject('cyclist-pursuit')
    doc.lesson.id = 'saved-pursuit'
    doc.lesson.scene.landmarks.push({id:'stop', label:'Остановка', at:'25'})
    doc.statement = {version:1,nodes:withPreSceneStoryWording(() => generatedStatementNodes(doc.lesson))}
    const savedText = resolveStatement(doc).text
    expect(savedText).toContain('Остановка')
    expect(resolveStatement({lesson:doc.lesson}).text).not.toContain('Остановка')

    const changed = await runVariants(doc, {kind:'teacher', values:{'parameter:marker-m':'9'}})
    expect(changed.added[0]?.solution.answerKey, changed.message).toBe('135,27')
    expect(changed.added[0].statement).toContain('Остановка')
    expect(resolveStatement(doc).text).toBe(savedText)
  })

  it.each([['47','330'],['49','342']])('keeps the shared item premise for an order of %s', async (size,minutes) => {
    const result = await teacher('shared-order', {'parameter:order-size':size})
    expect(result.added[0]?.statement, result.message).toContain('При совместной работе их производительности складываются.')
    expect(result.added[0].solution.answerKey).toBe(minutes)
  })

  it('rechecks older linked workshop wording without replacing the authored statement', async () => {
    const doc = subject('shared-order')
    doc.lesson.id = 'saved-workshop'
    doc.lesson.parameters.find(parameter => parameter.id === 'order-size')!.value = '32'
    doc.statement = {version:1,nodes:withClassroomStatementWording(() => generatedStatementNodes(doc.lesson))}
    const result = await runVariants(doc, {kind:'teacher',values:{'parameter:order-size':'47'}})
    expect(result.added[0]?.solution.answerKey, result.message).toBe('330')
    expect(result.added[0].authoredStatement).toBe(true)
    expect(result.added[0].statement).not.toContain('работать вдвоём над одним изделием')
  })

  it('reconstructs every printed pursuit from its release landmark and speeds', async () => {
    const doc = subject('cyclist-pursuit')
    const original = structuredClone(doc)
    const request = {kind:'search', count:40} as const
    const many = await runVariants(doc, request)
    expect(many.added).toHaveLength(40)
    expect(new Set(many.added.map(v => v.answer)).size).toBe(40)
    const four = await runVariants(doc, {...request, count:4})
    expect(many.added.slice(0,4)).toEqual(four.added)
    for (const {lesson, answer, statement, values} of many.added) {
      const applied = {...Object.fromEntries(variantInputs(original.lesson).map(i => [i.id,i.value])), ...values}
      const marker = q(applied['parameter:marker-m'])
      const first = q(applied['parameter:first-speed'])
      const second = q(applied['parameter:second-speed'])
      const hours = marker.div(first).add(marker.div(second.sub(first)))
      expect(answer).toBe(format(hours.mul(60)) + ' мин от начала, на отметке ' + format(first.mul(hours)) + ' км')
      expect(statement).toBe(resolveStatement({lesson}).text)
      expect(answer).not.toBe('90 мин от начала, на отметке 18 км')
    }
    expect(doc).toEqual(original)
  })

  it('rechecks existing rows, excludes removed numbers and reports invalid indexes without backfilling', async () => {
    const doc = subject('cyclist-pursuit')
    const batch = (await runVariants(doc, {kind:'search', count:5})).added
    const restored = await runVariants(doc, {kind:'check', existing:[
      {...batch[0], answer:'cached wrong answer'} as typeof batch[number],
      {source:'teacher', values:{'parameter:first-speed':'100'}}, batch[1],
      {source:'teacher', values:{'parameter:marker-m':'6.0'}}, batch[1],
    ]})
    expect(restored.invalid.map(r => r.index)).toEqual([1,3,4])
    expect(restored.entries).toEqual(batch.slice(0,2))
    const next = await runVariants(doc, {kind:'search', count:1, existing:restored.entries, excluded:[batch[2].values]})
    expect(next.added).toEqual([batch[3]])
  })

  it('rechecks saved variants from the original bridge model and varies the rear reading in the revised lesson', async () => {
    const modern = builtinDocument(subject('train-length-observation').lesson)
    const legacy = structuredClone(modern)
    legacy.lesson.scene.landmarks.push({id:'exit', label:'Конец моста', at:'450', role:'bridgeEnd'})
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      expect(resolveStatement(modern).text).toBe(resolveStatement(legacy).text)
      expect(solve(modern.lesson)).toEqual(solve(legacy.lesson))
    })
    legacy.classVariants = newVariantSet(variantBasis(legacy), defaultVariantSettings, [
      {source:'teacher', values:{'parameter:train-speed':'324/5'}},
      {source:'teacher', values:{'observation:left-end-at-exit:minutes':'2/3'}},
    ])
    legacy.version = 7
    const restored = decodeLessonDocument(JSON.parse(JSON.stringify(legacy)))
    expect(restored).toEqual(legacy)
    expect(variantBasis(restored)).toBe(legacy.classVariants.basis)
    const checked = await runVariants(restored, {kind:'check', existing:restored.classVariants!.variants})
    expect(checked.invalid).toEqual([])
    expect(checked.entries.map(row => row.answer)).toEqual(['360 м', '150 м'])

    const input = 'observation:left-end-at-exit:value'
    const varied = await runVariants(modern, {kind:'teacher', values:{[input]:'502'}})
    expect(varied.added[0]?.statement, varied.message).toContain('Через 45 с хвост поезда был в 502 м от начала моста')
    expect(varied.added[0].answer).toBe('173 м')
    expect(varied.added[0].lesson.scene.landmarks.map(mark => mark.role)).toEqual(['bridgeStart'])
    const invalid = await runVariants(modern, {kind:'teacher', values:{[input]:'900'}})
    expect(invalid.status).toBe('rejected')
  })

  it('uses a rational inverse calculation independently of the private current sample', async () => {
    const doc = subject('river-current-from-return')
    const req:VariantRequest = {kind:'teacher', values:{'parameter:voyage':'364'}}
    const checked = await runVariants(doc, req)
    expect(checked.added[0].answer).toBe('5 км/ч')
    // 36/20 h downstream + 36/10 h upstream + 40 minutes.
    expect(q(36).div(20).add(q(36).div(10)).mul(60).add(40).toString()).toBe('364')
    doc.lesson.parameters.find(p => p.id === 'current')!.value = '9991'
    const trial = (await runVariants(doc, req)).added[0]
    expect(trial.statement).toBe(checked.added[0].statement)
    expect(trial.solution).toEqual(checked.added[0].solution)
    expect(trial.statement).not.toContain('9991')
    expect((await runVariants(doc, {kind:'teacher', values:{'parameter:current':'4'}})).status).toBe('rejected')
  })

  it.each([
    ['road-graph-cyclist', {'graph:out:to':'7'}, '30 км/ч'], // (7−2) km / (10/60) h.
    ['clock-hands', {'clock:start':'240'}, '240/11 мин от начала'], // 120 degrees / (11/2 degrees/min).
    ['inverse-shared-order', {'parameter:extra-time':'10','parameter:together-time':'12'}, '20 ч'], // 1/20 + 1/30 = 1/12.
    ['train-pole-slowdown', {'parameter:train-length':'100'}, '27 с (0,45 мин)'],
    // Reshu EGE 99618: 1/(216 min) − 1/(6 h) = 1/(540 min).
    ['tank-compared-inlets', {'work:north-alone:value':'6','work:both-inlets:value':'216'}, '540 мин'],
  ] as [string,VariantValues,string][])('proves %s for teacher-supplied numbers', async (id, values, answer) => {
    const result = await teacher(id, values)
    expect(result.added[0]?.answer, result.message).toBe(answer)
  })

  it('warns about a valid change of solution branch or a different exact answer format', async () => {
    const noSlowdownDuringPass = await teacher('train-pole-slowdown', {'parameter:slowdown-time':'20'})
    expect(noSlowdownDuringPass.added[0].answer).toBe('36 с (0,6 мин)')
    expect(noSlowdownDuringPass.added[0].warnings.join()).toContain('ход решения')
    const reading = await teacher('lake-crossing', {'question:minutes':'30'})
    expect(reading.added[0].answer).toBe('7 км')
    expect(reading.added[0].warnings.join()).toContain('ход решения')
    const decimals = await teacher('cyclist-pursuit', {'parameter:marker-m':'25/7'})
    expect(decimals.added[0].answer).toBe('375/7 мин от начала, на отметке 75/7 км')
    expect(decimals.added[0].warnings.join()).toContain('сложности')
    expect(approximateVariantAnswer(decimals.added[0].answer)).toBe('53,571 мин от начала, на отметке 10,714 км')
    expect(approximateVariantAnswer('36 с (0,6 мин)')).toBeUndefined()
    const auto = await runVariants(subject('train-pole-slowdown'), {kind:'check', existing:[{...noSlowdownDuringPass.added[0],source:'generated'}]})
    expect(auto.invalid[0].index).toBe(0)
  })

  it.each([
    ['105/2', '6,5 км'],
    ['55', '7 км'],
    ['95', '7 км'],
  ])('counts a teacher-entered kayak trip through minute %s', async (reading, answer) => {
    const values = {'landmark:buoy:at':'11/2', 'parameter:restart':'75/2', 'parameter:reading':reading}
    const request = {kind:'teacher', values} as const
    const subjectDoc = subject('lake-paddling-distance')
    const ru = await runVariants(subjectDoc, request)
    const row = ru.added[0]
    expect(row?.statement, ru.message).toContain('Через 37,5 мин')
    expect(row.statement).toContain('По возвращении к лодочной станции байдарка останавливается.')
    expect(row.answer).toBe(answer)
    const scene = compileScene(row.lesson)
    expect(scene.events.find(event => event.stageId === 'kayak-finish')?.time.toString()).toBe('55')
    for (const minute of [55, 95]) {
      const frame = scene.stateAt(minute).actors[0]
      expect([frame.position.toString(),frame.distance.toString(),frame.waterMotion]).toEqual(['2','7','moored'])
    }
    if (reading === '95') expect(row.solution.steps).toEqual(expect.arrayContaining([
      expect.objectContaining({moment:expect.objectContaining({minutes:'55',markId:'base'}),body:expect.stringContaining('37,5 + 17,5 = 55 мин')}),
      expect.objectContaining({body:expect.stringContaining('3,5 + 3,5 = 7 км')}),
    ]))
    setAppLocale('en')
    const en = await runVariants(subjectDoc, {kind:'check', existing:[row]})
    expect(en.entries[0]?.statement).toContain('On returning to the boathouse, the kayak stops.')
    expect(en.entries[0]?.answer).toBe(answer.replace(',', '.').replace('км','km'))
  })

  it('preserves a complete return trip for both manual and automatically picked routes', async () => {
    const doc = subject('lake-paddling-distance')
    const blocked = await runVariants(doc, {kind:'teacher', values:{'landmark:buoy:at':'1'}})
    expect(blocked).toMatchObject({status:'rejected',message:'При этих данных судно не возвращается к исходной отметке.'})
    const earlyDeparture = await runVariants(doc, {kind:'teacher', values:{'parameter:restart':'59'}})
    expect(earlyDeparture.status).toBe('rejected')
    const batch = await runVariants(doc, {kind:'search', count:4})
    expect(batch.added).toHaveLength(4)
    for (const row of batch.added) {
      const voyage = row.lesson
      const span = q(voyage.scene.landmarks[1].at as string).sub(2)
      const value = (id:string) => q(voyage.parameters.find(p => p.id === id)!.value)
      const back = value('reading').sub(value('restart')).mul(value('inbound')).div(60)
      expect(value('restart').cmp(span.mul(60).div(value('outbound')))).toBeGreaterThan(0)
      expect(back.cmp(0)).toBeGreaterThan(0)
      expect(back.cmp(span)).toBeLessThan(0)
      expect(row.answer).toBe(format(span.add(back)) + ' км')
      expect(row.statement).toContain('По возвращении к лодочной станции байдарка останавливается.')
    }
  })

  it('reads the original coordinate after the analogous lake boat has returned', async () => {
    const result = await teacher('lake-return-stop', {'parameter:return-speed':'36'})
    expect(result.added[0]?.answer, result.message).toBe('0 км')
    expect(result.added[0]?.statement).toContain('По возвращении в А лодка останавливается.')
  })

  it.each([
    ['tank-compared-inlets', {'work:north-alone:value':'1'}],
    ['tank-valves', {'parameter:outflow':'-9'}],
    ['river-turn', {'parameter:flow':'45'}],
    ['river-raft-gap', {'parameter:current':'14'}],
    ['river-raft-meeting', {'parameter:boat-speed':'1'}],
    ['train-pole-slowdown', {'parameter:reduced-speed':'24'}],
    ['ring-repeated-meetings', {'scene:extent':'1500','stage:first-start:rate':'300','stage:second-start:rate':'-200','question:afterMinutes':'6'}],
  ] as [string,VariantValues][])('identifies a different event count or rate regime in %s', async (id, values) => {
    const result = await teacher(id, values)
    expect(result.added[0]?.warnings, result.message).toContain('Изменился ход решения. Сравните этапы разбора с исходной задачей.')
    const stored = await runVariants(subject(id), {kind:'check', existing:[{values,source:'generated'}]})
    expect(stored.invalid).toHaveLength(1)
  })

  it('declines unsolved sources, unchanged givens, duplicate answers and inconsistent measurements', async () => {
    const hidden = subject('lake-crossing')
    hidden.lesson.observations = []
    expect((await runVariants(hidden, {kind:'check', existing:[]})).status).toBe('unavailable')
    expect((await teacher('tank-compared-inlets', {'work:both-inlets:value':'100'})).status).toBe('rejected')
    expect((await teacher('river-current-from-return', {'parameter:voyage':'500'})).status).toBe('rejected')
    for (const number of ['6,000', '6/0', 'NaN', '1e4001']) {
      expect((await teacher('cyclist-pursuit', {'parameter:marker-m':number})).status).toBe('rejected')
    }
    const fixed = subject('cyclist-pursuit')
    fixed.lesson.question = {kind:'parameter', paramId:'first-speed'}
    expect((await runVariants(fixed, {kind:'search', count:4})).status).toBe('short')
  })

  it('keeps formatting on a verified linked card and rejects missing or swapped premises and static text', async () => {
    const doc = subject('cyclist-pursuit')
    doc.statement = {version:1, nodes:[{id:'layout',kind:'text',text:'\n\n'}, ...generatedStatementNodes(doc.lesson)]}
    const own = await runVariants(doc, {kind:'teacher',values:{'parameter:marker-m':'25/7'}})
    expect(own.added[0]?.statement, own.message).toMatch(/^\n\n/u)
    expect(own.added[0].statement).toContain('25/7')
    const rateNodes = doc.statement.nodes.filter(n => n.kind === 'reference' && n.reference.kind === 'stage' && n.reference.field === 'rate')
    const [a,b] = rateNodes
    if (a.kind !== 'reference' || b.kind !== 'reference') throw new Error('Missing stage rates')
    const previous = a.reference
    a.reference = b.reference
    b.reference = previous
    expect((await runVariants(doc, {kind:'teacher',values:{'parameter:marker-m':'8'}})).status).toBe('unavailable')
    doc.statement.nodes = doc.statement.nodes.filter(n => n.kind !== 'reference' || n.reference.kind !== 'stage')
    expect((await runVariants(doc, {kind:'search',count:4})).status).toBe('unavailable')
    delete doc.statement
    doc.statementOverride = 'Велосипедист едет 12 км/ч.'
    expect((await runVariants(doc, {kind:'search',count:4})).status).toBe('unavailable')
  })

  it('requires a deliberate scene-only input when arbitrary author framing or added premises cannot be verified', async () => {
    const doc = subject('cyclist-pursuit')
    const nodes = generatedStatementNodes(doc.lesson)
    const request = {kind:'teacher', values:{'parameter:marker-m':'8'}} as const
    for (const text of [' Для 8 класса.', ' Обсудим на доске.', ' Первый велосипедист едет 0 км/ч.',
      ' Первый велосипедист стоит.', ' Второй не едет.', ' Его скорость равна нулю.']) {
      doc.statement = {version:1, nodes:[...nodes, {id:'extra',kind:'text',text}]}
      expect((await runVariants(doc, request)).status).toBe('unavailable')
    }
    const sceneOnly = await runVariants({lesson:doc.lesson}, request)
    expect(sceneOnly.added[0]?.answer).toBe('120 мин от начала, на отметке 24 км')
    expect(sceneOnly.added[0]?.statement).not.toContain('равна нулю')
    expect(doc.statement?.nodes.at(-1)).toMatchObject({text:' Его скорость равна нулю.'})
  })

  it('stores only edited numbers even when a large lesson has more than 64 sources', async () => {
    const doc = subject('cyclist-pursuit')
    for (let i = 0; i < 68; i++) {
      doc.lesson.scene.actors.push({id:'observer' + i, name:'Гость ' + i, glyph:'runner', color:'#006644', initial:'0',
        stages:[{id:'walk' + i, start:{kind:'time',minutes:'0'},rate:String(3 + i)}]})
    }
    expect(variantInputs(doc.lesson).length).toBeGreaterThan(64)
    const result = await runVariants(doc, {kind:'teacher', values:{'parameter:marker-m':'8', 'parameter:first-speed':'12.0'}})
    expect(result.added[0]?.answer, result.message).toBe('120 мин от начала, на отметке 24 км')
    expect(result.added[0].values).toEqual({'parameter:marker-m':'8'})
  })

  it('retains the partial collection on cancellation and explains a special-case shortage', async () => {
    const controller = new AbortController()
    const run = await runVariants(subject('cyclist-pursuit'), {kind:'search',count:40}, {
      signal:controller.signal, onProgress(p) {if (p.found === 2) controller.abort()},
    })
    expect(run.status).toBe('cancelled')
    expect(run.added).toHaveLength(2)
    const scarcity = await runVariants(subject('clock-right-angle'), {kind:'search',count:4})
    expect(scarcity.status).toBe('short')
    expect(scarcity.added).toEqual([])
    expect(scarcity.message).toContain('другим ответом')
  })
})


describe('variants from declared speed profiles', () => {
  it('keeps authored wording, checks distinct codes, and reopens the displayed graph as a fresh lesson', async () => {
    const doc = builtinDocument(catalog.find(lesson => lesson.id === 'exercise-speed-chart')!)
    const original = structuredClone(doc)
    const sourceStatement = resolveStatement(doc).text
    const originalAnswer = '1342'
    const result = await runVariants(doc, {kind:'search', count:4})
    expect(result.status).toBe('ok')
    expect(result.added).toHaveLength(4)
    const answers = result.added.map(row => row.answer)
    expect(new Set(answers).size).toBe(4)
    expect(answers).not.toContain(originalAnswer)
    for (const row of result.added) {
      expect(row.statement).toBe(sourceStatement)
      expect(solve(row.lesson)).toMatchObject({status:'solved', answer:row.answer})
      expect(row.lesson.scene.actors[0].stages).not.toEqual(doc.lesson.scene.actors[0].stages)
      expect(row.warnings).toEqual([])
    }
    expect(doc).toEqual(original)

    const existing = result.added.map(({values, source}) => ({values, source}))
    setAppLocale('en')
    const reopened = await runVariants(doc, {kind:'check', existing})
    expect(reopened.invalid).toEqual([])
    expect(reopened.entries.map(row => row.answer)).toEqual(answers)
    expect(reopened.entries.every(row => row.statement === resolveStatement(doc).text)).toBe(true)

    const varied = {...doc, lesson:reopened.entries[0].lesson}
    const view = documentForIndependentCopy(varied)
    const independent = openVariantDocument(view, view.lesson)
    expect(isDetachedCatalogVariantCondition(independent)).toBe(true)
    expect((await runVariants(independent, {kind:'search', count:2})).status).toBe('ok')
  })

  it('requires a teacher to choose scene wording after editing the original graph description', async () => {
    const doc = builtinDocument(catalog.find(lesson => lesson.id === 'exercise-speed-chart')!)
    const authored = {...doc, statement:{version:1 as const, nodes:[
      {id:'claim', kind:'text' as const, text:'Наибольшая скорость автомобиля — 80 км/ч. '},
      {id:'ask', kind:'reference' as const, reference:{kind:'question' as const}},
    ]}}
    const result = await runVariants(authored, {kind:'search', count:4})
    expect(result.status).toBe('unavailable')
    expect(result.added).toEqual([])
  })
})

describe('variant languages', () => {
  it('keeps the legacy basis and checked rows while regenerating translated answers', async () => {
    const doc = subject('cyclist-pursuit')
    const original = structuredClone(doc)
    const request = {kind:'search', count:6} as const
    const russian = await runVariants(doc, request)
    const teacherRow = {source:'teacher', values:{'parameter:marker-m':'25/7'}} as const
    const saved = newVariantSet(variantBasis(doc), defaultVariantSettings, [...russian.added, teacherRow])
    const json = JSON.stringify(saved)

    setAppLocale('en')
    const restored = decodeClassVariantSet(JSON.parse(json))
    expect(variantBasis(doc)).toBe(saved.basis)
    const english = await runVariants(doc, {kind:'check', existing:restored.variants})
    expect(english.status).toBe('ok')
    expect(english.invalid).toEqual([])
    expect(english.entries.map(row => row.values)).toEqual(restored.variants.map(row => row.values))
    expect((await runVariants(doc, request)).added.map(row => row.values)).toEqual(russian.added.map(row => row.values))
    const card = english.entries.at(-1)!
    expect(card.answer).toContain('375/7 min')
    expect(card.answer).toContain('75/7 km')
    expect(approximateVariantAnswer(card.answer)).toContain('53.571 min')
    expect(card.solution.answer).toBe(card.answer)
    expect([card.statement, ...card.solution.steps.map(s => s.body)].join(' ')).not.toMatch(/[А-Яа-яЁё]/u)
    expect(card.lesson.scene.actors).toEqual(original.lesson.scene.actors)
    expect(JSON.stringify(restored)).toBe(json)
    expect(doc).toEqual(original)
    const invalid = await runVariants(doc, {kind:'teacher', values:{'parameter:marker-m':'-2'}})
    expect(invalid.message).toContain('Invalid value')
    expect(invalid.message).not.toMatch(/[А-Яа-яЁё]/u)
  })

  it('reopens archived clock variants phrased in dial marks or clockwise angles', async () => {
    const scene = subject('clock-hands')
    const linked: StatementSource = {...scene, statement:{version:1, nodes:[
      {id:'generated-1', kind:'text', text:'В начале отсчёта часы показывают '},
      {id:'generated-2', kind:'reference', reference:{kind:'clockStart'}},
      {id:'generated-3', kind:'text', text:'. Стрелки движутся равномерно.\n\nКогда часовая и минутная стрелки впервые совпадут после начала отсчёта?'},
    ]}}
    for (const doc of [scene, linked]) {
      const saved = newVariantSet(variantBasis(doc), defaultVariantSettings, [
        {source:'generated', values:{'clock:start':'181'}},
        {source:'generated', values:{'clock:start':'182'}},
      ])
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale)
        const checked = await runVariants(doc, {kind:'check', existing:[
          ...saved.variants, {source:'generated', values:{'clock:start':'0'}},
        ]})
        expect(checked.entries.map(row => row.solution.answerKey)).toEqual(['169/11', '158/11'])
        expect(checked.invalid.map(row => row.index)).toEqual([2])
        expect(variantBasis(doc)).toBe(saved.basis)
      }
    }
    linked.statement!.nodes.push({id:'extra', kind:'text', text:' Часовая стрелка неподвижна.'})
    expect((await runVariants(linked, {kind:'check', existing:[]})).status).toBe('unavailable')
  })

  it('rechecks released linked wording on an independently named teacher lesson', async () => {
    const {lesson} = subject('road-graph-cyclist')
    lesson.id = 'teacher-graph-class-7'
    lesson.title = 'Teacher’s graph  #7'
    lesson.scene.actors[0].name = 'Mira'
    const statement: NonNullable<StatementSource['statement']> = {version:1, nodes:[
      {id:'generated-1', kind:'text', text:'On a straight road, '},
      {id:'generated-2', kind:'reference', reference:{kind:'actor', actorId:'rider'}, form:'indefinite'},
      {id:'generated-3', kind:'text', text:' travels as shown on the graph and then stops.\n\n'},
      {id:'generated-4', kind:'reference', reference:{kind:'stage', actorId:'rider', stageId:'out', field:'graph', untilStageId:'finish'}},
      {id:'generated-5', kind:'text', text:'\n\n'},
      {id:'generated-6', kind:'reference', reference:{kind:'question'}},
    ]}
    const doc = {lesson,statement}
    const saved = newVariantSet(variantBasis(doc), defaultVariantSettings, [
      {source:'generated', values:{'graph:out:minutes':'5', 'graph:out:to':'5/2'}},
      {source:'generated', values:{'graph:out:minutes':'9'}},
    ])
    const authored = JSON.stringify(doc)
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale)
      const checked = await runVariants(doc, {kind:'check', existing:saved.variants})
      expect(checked.status).toBe('ok')
      expect(checked.invalid).toEqual([])
      expect(checked.entries.map(row => row.solution.answerKey)).toEqual(['6', '20'])
      expect(checked.entries.every(row => row.statement.startsWith('On a straight road, Mira'))).toBe(true)
      expect(variantBasis(doc)).toBe(saved.basis)
      expect(JSON.stringify(doc)).toBe(authored)
    }

    statement.nodes[2] = {id:'generated-3', kind:'text', text:' stays still throughout.\n\n'}
    expect((await runVariants(doc, {kind:'check', existing:saved.variants})).status).toBe('unavailable')
  })

  it('rechecks a saved linked graph condition from the previous release', async () => {
    const doc = subject('road-graph-cyclist')
    doc.lesson.id = 'a-teachers-graph'
    doc.lesson.title = 'График для 7Б'
    doc.statement = {version:1, nodes:[
      {id:'generated-1', kind:'text', text:'Движение происходит по прямой дороге.\n\n'},
      {id:'generated-2', kind:'reference', reference:{kind:'stage', actorId:'rider', stageId:'out', field:'graph', untilStageId:'finish'}},
      {id:'generated-3', kind:'text', text:' '},
      {id:'generated-4', kind:'reference', reference:{kind:'actor', actorId:'rider'}},
      {id:'generated-5', kind:'text', text:' останавливается '},
      {id:'generated-6', kind:'reference', reference:{kind:'stage', actorId:'rider', stageId:'finish', field:'start'}},
      {id:'generated-7', kind:'text', text:'.\n\n'},
      {id:'generated-8', kind:'reference', reference:{kind:'question'}},
    ]}
    const saved = newVariantSet(variantBasis(doc), defaultVariantSettings, [
      {source:'generated', values:{'graph:out:minutes':'5', 'graph:out:to':'5/2'}},
      {source:'generated', values:{'graph:out:minutes':'9'}},
    ])
    const original = structuredClone(doc)
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale)
      const checked = await runVariants(doc, {kind:'check', existing:saved.variants})
      expect(checked.status).toBe('ok')
      expect(checked.invalid).toEqual([])
      expect(checked.entries.map(row => row.solution.answerKey)).toEqual(['6', '20'])
      expect(checked.entries[0].statement).toContain('Движение происходит по прямой дороге.')
      expect(doc).toEqual(original)
      expect(variantBasis(doc)).toBe(saved.basis)
    }

    doc.statement.nodes.push({id:'extra', kind:'text', text:' Скорость равна нулю.'})
    const rejected = await runVariants(doc, {kind:'check', existing:saved.variants})
    expect(rejected.status).toBe('unavailable')
    expect(rejected.entries).toEqual([])
  })

  it('rechecks author-language linked fields without rewriting the author’s wording', async () => {
    const doc = subject('cyclist-pursuit')
    doc.statement = {version:1,nodes:generatedStatementNodes(doc.lesson)}
    const source = structuredClone(doc)
    const request = {kind:'search', count:2} as const
    const russian = await runVariants(doc, request)
    expect(russian.added).toHaveLength(2)
    setAppLocale('en')
    const restored = await runVariants(doc, {kind:'check', existing:russian.added})
    expect(restored.status).toBe('ok')
    expect(restored.invalid).toEqual([])
    expect(restored.entries).toHaveLength(2)
    expect(doc).toEqual(source)
    doc.statement.nodes.push({id:'mine',kind:'text',text:' Это моё уточнение.'})
    const changed = await runVariants(doc, request)
    expect(changed.status).toBe('unavailable')
    expect(changed.message).toContain('matches the scene data')
    expect(doc.statement.nodes.at(-1)).toMatchObject({text:' Это моё уточнение.'})
  })
})


describe('editorial catalogue variants', () => {
  it.each(['ru','en'] as const)('reopens an exercise variant with old or current wording in %s', async locale => {
    setAppLocale(locale)
    const doc = builtinDocument(subject('exercise-walking-gap').lesson)
    const result = await runVariants(doc, {kind:'teacher',values:{'parameter:metres':'400'}})
    const row = result.added[0]!
    expect(row?.solution.answerKey,result.message).toBe('16')
    const varied = {...doc,lesson:row.lesson}
    const view = documentForIndependentCopy(varied)
    const oldView = withReleasedStatementWording(() => documentForIndependentCopy(varied))
    expect(oldView.statement).not.toEqual(view.statement)
    for (const source of [view,oldView]) {
      const independent = openVariantDocument(source,source.lesson)
      expect(isDetachedCatalogVariantCondition(independent)).toBe(true)
    }
  })

  it.each(['ru','en'] as const)('prints and reopens the catalog wording in %s', async locale => {
    setAppLocale(locale)
    const lesson = subject('fipi-mr2026-basic-20.1').lesson
    const doc = builtinDocument(lesson)
    const result = await runVariants(doc, {kind:'search',count:4})
    expect(result.added).toHaveLength(4)
    for (const row of result.added) {
      const varied = {...doc,lesson:row.lesson}
      expect(row.statement).toBe(resolveStatement(varied).text)
      expect(row.statement).toMatch(locale === 'ru' ? /яхт.*самол[её]т/iu : /yacht.*plane/iu)
      const view = documentForIndependentCopy(varied)
      const independent = openVariantDocument(view,view.lesson)
      expect(resolveStatement(independent).text).toBe(row.statement)
      expect(isDetachedCatalogVariantCondition(independent)).toBe(true)
      const modified = structuredClone(independent)
      modified.statement!.nodes.unshift({id:'added',kind:'text',text:'The yacht stops.'})
      expect(isDetachedCatalogVariantCondition(modified)).toBe(false)
      const modifiedScene = structuredClone(independent)
      modifiedScene.lesson.scene.actors[0].stages[0].rate = '25000'
      expect(isDetachedCatalogVariantCondition(modifiedScene)).toBe(false)
    }
  })

  it('keeps the later events asserted by the catalogue wording', async () => {
    const doc = builtinDocument(subject('ege-work-stagger-01').lesson)
    // At 20 items per hour, the first worker finishes this batch before the
    // second joins after two hours. The written condition promises both work.
    const request = {kind:'teacher', values:{'parameter:target':'1'}} as const
    expect((await runVariants({lesson:doc.lesson}, request)).status).toBe('ok')
    const result = await runVariants(doc, request)
    expect(result.status).toBe('rejected')
    expect(result.added).toHaveLength(0)
  })

  it('holds quantities that are absent from the written condition fixed', async () => {
    const doc = builtinDocument(subject('ege-road-average-time-01').lesson)
    const scene = await runVariants({lesson:doc.lesson}, {kind:'search',count:4})
    expect(scene.added.some(row => Object.hasOwn(row.values,'relation:equation-1:right'))).toBe(true)
    expect((await runVariants(doc,{kind:'check',existing:scene.added})).invalid).not.toHaveLength(0)
    const authored = await runVariants(doc, {kind:'search',count:4})
    expect(authored.added).toHaveLength(4)
    expect(authored.added.every(row => !Object.hasOwn(row.values,'relation:equation-1:right'))).toBe(true)
    const changedSource = structuredClone(doc)
    changedSource.lesson.scene.actors[0].stages[0].rate = '100'
    expect((await runVariants(changedSource,{kind:'search',count:4})).status).toBe('unavailable')
  })
})
