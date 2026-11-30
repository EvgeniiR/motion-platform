import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import type { Lesson } from '../domain/model'
import { createTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from '../solver/solve'
import { builtinDocument } from './taskbookMetadata'
import { documentForIndependentCopy } from './builtinLocale'
import { catalog, generateStatement } from './catalog'
import { generatedStatementNodes } from './generatedStatementNodes'
import { generateStatementQuestion } from './statement'
import { withClassroomStatementWording } from './statementWording'
import { decodeLinkedStatement, resolveStatement, resolveStatementReference, statementReferenceNode, statementTextNode } from './statementBindings'

function lesson(id: string) {
  return structuredClone(catalog.find(entry => entry.id === id)!)
}

function linked(task: ReturnType<typeof lesson>) {
  return decodeLinkedStatement({ version: 1, nodes: generatedStatementNodes(task) })
}

function stagedRoad(lastRate: string): Lesson {
  return {
    id: 'staged-road', title: 'Поездка двух спортсменов', parameters: [],
    scene: {
      environment: 'road', unit: 'km', period: 'hour', extent: '20', duration: '75', landmarks: [],
      actors: [
        { id: 'm', name: 'Маша', glyph: 'cyclist', color: '#316c8f', initial: '10', stages: [
          { id: 'start', start: { kind: 'time', minutes: '0' }, rate: '-30' },
          { id: 'change', start: { kind: 'time', minutes: '24' }, rate: lastRate },
        ] },
        { id: 'b', name: 'Boris', glyph: 'runner', color: '#b33f28', initial: '0', stages: [
          { id: 'run', start: { kind: 'time', minutes: '0' }, rate: '10' },
        ] },
      ],
    },
    question: { kind: 'firstCoincidence', firstId: 'm', secondId: 'b', afterMinutes: '0', ordinal: 3, separation: '4' },
  }
}

describe('generated changes of direction', () => {
  it.each([
    ['20', 'разворачивается и движется в сторону роста координаты', '36 мин от начала'],
    ['-20', 'продолжает движение в сторону уменьшения координаты', 'Расстояние 4 км № 3 после 0 мин не наступит.'],
  ])('preserves the direction and its mathematical result for a second rate of %s', (rate, movement, answer) => {
    const task = stagedRoad(rate)
    const text = generateStatement(task)
    expect(text).toContain('Маша ' + movement + ' со скоростью 20 км/ч через 24 мин от начала отсчёта.')
    expect(text).toContain('Boris начинает движение')
    expect(resolveStatement({ lesson: task, statement: linked(task) }).text).toBe(text)
    expect(solve(task).answer).toBe(answer)
  })

  it('distinguishes the first movement from resuming after a stop', () => {
    const task = stagedRoad('20')
    const rider = task.scene.actors[0]
    rider.stages.splice(1, 0, { id: 'pause', start: { kind: 'time', minutes: '19' }, rate: '0' })
    const text = generateStatement(task)
    expect(text).toContain('Маша останавливается через 19 мин от начала отсчёта.')
    expect(text).toContain('Маша возобновляет движение в сторону роста координаты со скоростью 20 км/ч через 24 мин')
    rider.stages.shift()
    expect(generateStatement(task)).toContain('Маша начинает движение в сторону роста координаты со скоростью 20 км/ч через 24 мин')
  })

  it('states the next direction even if a previous signed parameter has an unknown sign', () => {
    const task = stagedRoad('20')
    const rate = { id: 'pace', label: 'v', unit: 'm/s', value: '15', given: false, domain: { min: '0', minExclusive: true } }
    task.parameters.push(rate)
    task.scene.actors[0].stages[0].rate = { op: 'sub', left: '0', right: { param: 'pace' } }
    Object.defineProperty(rate, 'value', { get() { throw Error('Private rate accessed') } })
    const text = generateStatement(task)
    expect(text).toContain('с направленной скоростью −v м/с')
    expect(text).toContain('разворачивается и движется в сторону роста координаты')

    delete task.parameters[0].domain
    const unbounded = generateStatement(task)
    expect(unbounded).toContain('Маша движется в сторону роста координаты со скоростью 20 км/ч')
    expect(unbounded).not.toContain('разворачивается')
  })

  it('leaves an authored statement and an explicit signed stage reference as written', () => {
    const task = stagedRoad('-20')
    const authored = 'Через 24 минуты Маша сбавляет скорость.\n'
    expect(resolveStatement({ lesson: task, statementOverride: authored }).text).toBe(authored)
    expect(resolveStatementReference(task, { kind: 'stage', actorId: 'm', stageId: 'change', field: 'rate' }).text).toBe('−20 км/ч')
  })
})

describe('editing an automatic statement', () => {
  it.each(catalog.map(task => [task.id, task] as const))('preserves the generated wording and punctuation for %s', (_id, task) => {
    expect(resolveStatement({ lesson: task, statement: linked(task) })).toMatchObject({
      mode: 'linked', missing: 0, text: generateStatement(task),
    })
  })

  it('keeps the coordinate of M live while unrelated authored numerals stay literal', () => {
    const task = lesson('cyclist-pursuit')
    const statement = linked(task)
    expect(statement.nodes).toContainEqual(expect.objectContaining({
      kind: 'reference', reference: { kind: 'landmark', markId: 'm', field: 'coordinate' },
    }))
    statement.nodes.unshift({ id: 'teacher-note', kind: 'text', text: 'Возьмите 6 карточек.\n  Перед началом обсудите рисунок.\n\n' })
    task.parameters.find(entry => entry.id === 'marker-m')!.value = '9'
    const { text } = resolveStatement({ lesson: task, statement })
    expect(text).toContain('Возьмите 6 карточек.\n  Перед началом обсудите рисунок.')
    expect(text).toContain('Пункт М находится на отметке 9 км,')
    expect(text).not.toContain('Пункт М находится на отметке 6 км,')

    task.scene.landmarks.find(entry => entry.id === 'm')!.at = '11'
    expect(resolveStatement({ lesson: task, statement }).text).toContain('Пункт М находится на отметке 11 км,')
  })

  it('leaves an undisclosed coordinate blank when its label just repeats the landmark', () => {
    const task = lesson('cyclist-pursuit')
    const coordinate = task.parameters.find(entry => entry.id === 'marker-m')!
    const previouslyLinked = linked(task)
    coordinate.given = false
    Object.defineProperty(coordinate, 'value', { get() { throw Error('Private coordinate accessed') } })
    const text = generateStatement(task)
    expect(text).toContain('Пункт М находится на отметке ? км,')
    expect(resolveStatement({ lesson: task, statement: previouslyLinked })).toMatchObject({ text, unknown: 1 })
    expect(resolveStatement({ lesson: task, statement: linked(task) })).toMatchObject({ text, unknown: 1 })

    coordinate.label = 'xₘ'
    expect(resolveStatement({ lesson: task, statement: previouslyLinked }).text).toContain('Пункт М находится на отметке xₘ км,')
  })

  it('states the pursuit cutoff once and follows a later change to the selected stage', () => {
    const task = lesson('cyclist-pursuit')
    task.scene.actors[0].stages.push({ id: 'stop', start: {kind: 'afterPrevious', minutes: '5'}, rate: '0' })
    if (task.question.kind !== 'catch') throw new Error('Expected a pursuit')
    const statement = linked(task)
    const question = 'Когда и где участники «Первый велосипедист» и «Второй велосипедист» впервые встретятся после начала движения второго участника? Время укажите от начала отсчёта.'
    expect(generateStatementQuestion(task)).toBe(question)
    expect(resolveStatement({ lesson: task, statement }).text.endsWith(question)).toBe(true)
    task.question.afterStageId = 'stop'
    expect(resolveStatement({ lesson: task, statement }).text).toContain('после начала этапа № 2 первого участника?')
  })

  it('asks for the whole order while the normalized target is the full job', () => {
    const task = lesson('inverse-shared-order')
    task.question = { kind: 'stockTarget', target: { param: 'whole-order' } }
    const statement = linked(task)
    const question = 'Сколько времени потребуется на весь заказ?'
    expect(generateStatementQuestion(task)).toBe(question)
    expect(resolveStatement({ lesson: task, statement }).text.endsWith(question)).toBe(true)

    task.question.target = '1/2'
    expect(resolveStatement({ lesson: task, statement }).text).toBe(generateStatement(task))
    expect(generateStatementQuestion(task)).toContain('объём выполненной работы достигнет 1/2 работы?')
  })

  it.each([
    ['ru','5/2 шт. в пересчёте на целые изделия','будет готово 5 шт.'],
    ['en','the equivalent of 5/2 items','will 5 items be ready'],
  ] as const)('words fractional continuous work as an equivalent amount in %s', (locale,fractional,whole) => withAppLocale(locale, () => {
    const task = lesson('shared-order')
    delete task.scene.finiteWork
    task.question = {kind:'stockTarget',target:'5/2'}
    expect(generateStatementQuestion(task)).toContain(fractional)
    const oldQuestion = withClassroomStatementWording(() => generateStatementQuestion(task))
    expect(oldQuestion).not.toContain(fractional)
    const statement = linked(task)
    expect(resolveStatement({lesson:task,statement}).text).toContain(fractional)
    const authored = 'Measure partial progress however you prefer.'
    expect(resolveStatement({lesson:task,statementOverride:authored}).text).toBe(authored)
    expect(solve(task)).toMatchObject({status:'solved',answerKey:'25'})

    task.question.target = '5'
    expect(generateStatementQuestion(task)).toContain(whole)
    expect(resolveStatement({lesson:task,statement}).text).toContain(whole)
  }))

  it('tracks actor and landmark names as well as both authored stage rates', () => {
    const task = lesson('cyclist-pursuit')
    const statement = linked(task)
    expect(statement.nodes.filter(node => node.kind === 'reference' && node.reference.kind === 'stage' && node.reference.field === 'rate')).toHaveLength(2)
    task.scene.actors[0].name = 'Саша'
    task.scene.landmarks.find(entry => entry.id === 'm')!.label = 'Старый дуб'
    task.parameters.find(entry => entry.id === 'first-speed')!.value = '13'
    task.parameters.find(entry => entry.id === 'second-speed')!.value = '21'
    const result = resolveStatement({ lesson: task, statement })
    expect(result.text).toContain('Саша выезжает из пункта А по прямой дороге со скоростью 13 км/ч.')
    expect(result.text).toContain('Когда Саша окажется в пункте «Старый дуб»,')
    expect(result.text).toContain('второй велосипедист со скоростью 21 км/ч.')
  })

  it('keeps the authored units when a quantity uses a different unit than the scene', () => {
    const task = lesson('train-pole-slowdown')
    const statement = linked(task)
    expect(resolveStatement({ lesson: task, statement }).text).toContain('Эта скорость сохраняется первые 30 с наблюдения. Затем поезд движется с постоянной скоростью 12 км/ч')
    task.parameters.find(entry => entry.id === 'slowdown-time')!.value = '25'
    expect(resolveStatement({ lesson: task, statement }).text).toContain('Эта скорость сохраняется первые 25 с наблюдения. Затем поезд движется с постоянной скоростью 12 км/ч')
  })

  it('can keep a target value live separately from the author’s question wording', () => {
    const task = lesson('river-turn')
    const statement = linked(task)
    expect(generateStatementQuestion(task)).toBe('Какова координата судна через 55 мин после отправления из А?')
    const question = statement.nodes.findIndex(node => node.kind === 'reference' && node.reference.kind === 'question')
    expect(question).toBeGreaterThanOrEqual(0)
    statement.nodes.splice(question, 1,
      statementTextNode('Укажите положение катера через '),
      statementReferenceNode({kind:'parameter',paramId:'observation-time',field:'value'}),
      statementTextNode(' после отправления из А?'),
    )
    task.parameters.find(entry => entry.id === 'observation-time')!.value = '61'
    expect(resolveStatement({ lesson: task, statement }).text).toContain('Укажите положение катера через 61 мин после отправления из А?')
  })

  it('keeps an unknown rate symbolic and responds to author disclosure', () => {
    const task = lesson('cyclist-pursuit')
    const speed = task.parameters.find(entry => entry.id === 'first-speed')!
    speed.label = 'v₁'
    speed.given = false
    speed.value = '1234'
    const statement = linked(task)
    const hidden = resolveStatement({ lesson: task, statement })
    expect(hidden.unknown).toBe(1)
    expect(hidden.text).toContain('v₁ км/ч')
    expect(hidden.text).not.toContain('1234')
    speed.value = '5678'
    expect(resolveStatement({ lesson: task, statement }).text).toBe(hidden.text)
    speed.given = true
    expect(resolveStatement({ lesson: task, statement }).text).toContain('5678 км/ч')
  })

  it.each([['first', 'Первый велосипедист'], ['second', 'Второй велосипедист']])(
    'describes an undisclosed rate for the %s rider while preserving authored links',
    (id, actor) => {
      const task = lesson('cyclist-pursuit')
      const speed = task.parameters.find(entry => entry.id === id + '-speed')!
      speed.given = false
      speed.unit = 'm/s'
      Object.defineProperty(speed, 'value', { get() { throw Error('Private speed accessed') } })
      const stage = task.scene.actors.find(entry => entry.id === id)!.stages[0]
      const authored = { kind: 'stage', actorId: id, stageId: stage.id, field: 'rate' } as const
      const wording = generateStatement(task)
      expect(wording).toContain(actor + ' выезжает от отметки «А» с неизвестной скоростью')
      expect(wording).not.toContain(speed.label)
      expect(resolveStatement({ lesson: task, statement: linked(task) }).text).toBe(wording)
      expect(resolveStatementReference(task, authored)).toEqual({ text: '«' + speed.label + '» м/с', status: 'unknown' })
      const authoredStatement = 'Скорости обозначим сами.\n'
      expect(resolveStatement({ lesson: task, statementOverride: authoredStatement }).text).toBe(authoredStatement)

      speed.label = 'v₂'
      expect(generateStatement(task)).toContain('с направленной скоростью v₂ м/с')
    },
  )

  it('preserves the symbolic formula built from a hidden speed and an explicit offset', () => {
    const task = lesson('track-lap')
    const text = generateStatement(task)
    expect(text).toContain('v км/ч')
    expect(text).toContain('(v + 21) км/ч')
    expect(resolveStatement({ lesson: task, statement: linked(task) }).text).toBe(text)
  })

  it('refreshes equation values and labels without retaining previously given numbers', () => {
    const task = lesson('inverse-shared-order')
    const statement = linked(task)
    expect(statement.nodes).toContainEqual(expect.objectContaining({
      kind: 'reference', reference: { kind: 'relation', relationId: 'shared-duration' },
    }))
    const wording = () => resolveStatement({lesson: task, statement}).text
    expect(wording()).toContain('больше времени, чем Алексей')
    expect(wording()).toContain('Вместе они выполняют весь заказ за 6 ч.')
    expect(wording()).not.toContain('1/t')
    task.relations![0].right = '7/10'
    expect(wording()).toContain('За 6 ч совместной работы они выполняют 7/10 работы.')
    expect(JSON.stringify(statement)).not.toContain('t + 5')
    const delay = task.parameters.find(entry => entry.id === 'extra-time')!
    delay.given = false
    delay.value = '72345'
    delay.label = 'τ'
    expect(wording()).toContain('τ ч')
    expect(resolveStatement({ lesson: task, statement }).text).not.toContain('72345')
    expect(resolveStatement({ lesson: task, statement }).text).not.toContain('t + 5')

    delay.label = 'Разница во времени'
    expect(wording()).toContain('Разница во времени')
    task.relations = []
    expect(resolveStatement({ lesson: task, statement })).toMatchObject({ missing: 1 })
    expect(resolveStatement({ lesson: task, statement }).text).toContain('[ссылка недоступна]')
  })

  it('keeps a negative, calculated current bound when one given becomes unknown', () => {
    const task = lesson('river-turn')
    const flow = task.parameters.find(entry => entry.id === 'flow')!
    flow.value = '-7'
    flow.label = 'u'
    task.scene.current = { op: 'add', left: { param: 'flow' }, right: '1' }
    const statement = linked(task)
    expect(statement.nodes).toContainEqual(expect.objectContaining({
      kind: 'reference', reference: { kind: 'scene', field: 'current', absolute: true },
    }))
    expect(resolveStatement({ lesson: task, statement }).text).toContain('Скорость течения — 6 км/ч.')
    flow.given = false
    flow.value = '-923'
    const { text } = resolveStatement({ lesson: task, statement })
    expect(text).toContain('|u + 1| км/ч')
    expect(text).not.toContain('— 6 км/ч')
    expect(text).not.toContain('923')
  })

  it('does not keep a previously derived clock reading when a hand becomes unknown', () => {
    const task = lesson('clock-hands')
    task.scene.actors[0].initial = { param: 'opening-angle' }
    const opening = { id: 'opening-angle', label: 'α', value: '90', unit: 'deg', given: true }
    task.parameters.push(opening)
    const statement = linked(task)
    expect(resolveStatement({ lesson: task, statement }).text).toContain('На часах 3:00')
    opening.given = false
    opening.value = '199'
    const result = resolveStatement({ lesson: task, statement })
    expect(result.missing).toBe(1)
    expect(result.text).toContain('[ссылка недоступна]')
    expect(result.text).not.toContain('3:00')
    expect(result.text).not.toContain('199')
  })

  it('retains the question through a public copy, unit changes and a change of target', () => {
    const task = lesson('river-raft-gap')
    const statement = linked(task)
    const doc = openTaskCopy(createTaskSnapshot({version: 3, lesson: task, statement, notes: []}))
    expect(doc.statement?.nodes.at(-1)).toMatchObject({kind: 'reference', reference: {kind: 'question'}})
    expect(resolveStatement(doc).text).toContain('через 1 ч после отправления плота')
    const reading = doc.lesson.parameters.find(parameter => parameter.id === 'reading')!
    reading.unit = 'min'
    reading.value = '90'
    expect(resolveStatement(doc).text).toContain('через 90 мин после отправления плота')
    expect(solve(doc.lesson)).toMatchObject({status: 'solved', answer: '4 км'})
    doc.lesson.question = {kind: 'arrival', actorId: 'boat', markId: 'upper', afterMinutes: '10'}
    expect(resolveStatement(doc).text).toContain('достигнет отметки «Верхняя пристань»')
    expect(resolveStatement(doc).text).toContain('строго после момента 10 мин')
  })

  it('keeps custom question text and its whitespace verbatim', () => {
    const task = lesson('road-meeting-stop')
    const authoredQuestion = ' Запишите условия.\n\nСравните ответы.  '
    task.question = { kind: 'custom', text: authoredQuestion }
    const statement = linked(task)
    expect(generateStatementQuestion(task)).toBe(authoredQuestion)
    expect(resolveStatement({ lesson: task, statement }).text.endsWith(authoredQuestion)).toBe(true)
  })
})

describe('river headings from disclosed speeds and bounds', () => {
  it('keeps each heading when a descriptive private rate has a known sign', () => {
    const task = lesson('river-boat-from-raft')
    const engine = task.parameters.find(p => p.id === 'engine')!
    engine.label = 'Собственная скорость катера'
    Object.defineProperty(engine, 'value', { get() { throw Error('Private boat speed accessed') } })
    const text = generateStatement(task)
    expect(text).toContain('по течению к парому')
    expect(text).toContain('идёт обратно против течения')
    expect(text).toContain('собственная скорость судна одинакова')
    expect(text).not.toContain('с собственной скоростью «Собственная скорость катера»')
    expect(resolveStatement({ lesson: task, statement: linked(task) }).text).toBe(text)

    delete engine.domain
    const unbounded = generateStatement(task)
    expect(unbounded).toContain('с неизвестной скоростью относительно воды')
    expect(unbounded).not.toContain('курс против течения')
  })

  it('uses a positive unknown boat speed for both headings and retains the exact stage bindings', () => {
    const task = lesson('river-boat-from-raft')
    const engine = task.parameters.find(p => p.id === 'engine')!
    Object.defineProperty(engine, 'value', {get() {throw Error('Private speed accessed')}, configurable:true})
    const text = generateStatement(task)
    expect(text).toContain('по течению к парому со скоростью v км/ч относительно воды')
    expect(text).toContain('идёт обратно со скоростью v км/ч относительно воды')
    const statement = linked(task)
    expect(resolveStatement({lesson:task,statement}).text).toBe(text)
    expect(statement.nodes).toContainEqual(expect.objectContaining({kind:'reference',
      reference:{kind:'stage',actorId:'boat',stageId:'turn',field:'rate',absolute:true}}))
    engine.label = 'u'
    expect(resolveStatement({lesson:task,statement}).text).toContain('идёт обратно со скоростью u км/ч относительно воды')
    expect(resolveStatement({lesson:task,statementOverride:'Условие учителя: 0 − v'}).text).toBe('Условие учителя: 0 − v')
  })

  it('reflects coordinates and headings together; unconstrained signs still use a signed velocity', () => {
    const task = lesson('river-boat-from-raft')
    const boat = task.scene.actors[0]
    const speed = boat.stages[0].rate
    boat.stages[0].rate = boat.stages[1].rate
    boat.stages[1].rate = speed
    task.parameters.find(p => p.id === 'current')!.value = '-2'
    task.scene.landmarks[1].at = '-24'
    const reflected = generateStatement(task)
    expect(reflected).toContain('у парома — −24 км')
    expect(reflected).toContain('идёт по течению от лесной пристани')
    expect(reflected).toContain('идёт обратно со скоростью v км/ч относительно воды')
    const engine = task.parameters.find(p => p.id === 'engine')!
    delete engine.domain
    const text = generateStatement(task)
    expect(text).toContain('с направленной скоростью относительно воды −v км/ч')
    expect(text).not.toContain('0 − v')
    expect(text).not.toContain('курс против течения')
    expect(resolveStatement({lesson:task,statement:linked(task)}).text).toBe(text)
  })

  it('names the destination of each heading when the current may be zero', () => {
    const task = lesson('river-current-from-return')
    const text = generateStatement(task)
    expect(text).toContain('от набережной к мельнице со скоростью 15 км/ч относительно воды')
    expect(text).toContain('отправляется обратно со скоростью 15 км/ч относительно воды')
    expect(text).not.toContain('курс против течения')
    expect(resolveStatement({lesson:task,statement:linked(task)}).text).toBe(text)
    task.scene.current = {op:'sub',left:'0',right:{param:'current'}}
    task.scene.landmarks[1].at = '-36'
    const rate = task.scene.actors[0].stages[0].rate
    task.scene.actors[0].stages[0].rate = task.scene.actors[0].stages[2].rate
    task.scene.actors[0].stages[2].rate = rate
    const reflected = generateStatement(task)
    expect(reflected).toContain('Проекция скорости течения на ось — −c км/ч')
    expect(reflected).toContain('берёт курс к отметке «Набережная» со скоростью 15 км/ч относительно воды')
    expect(reflected).not.toContain('против течения')
  })
})

it('keeps the English wording and reference values when any built-in condition is opened for editing', () => {
  withAppLocale('en', () => {
    for (const task of catalog) {
      const original = JSON.stringify(task)
      const automatic = generateStatement(task)
      const resolved = resolveStatement({lesson:task, statement:linked(task)})
      expect(resolved, task.id).toMatchObject({mode:'linked', missing:0, text:automatic})
      expect(JSON.stringify(task), task.id).toBe(original)
    }
  })
})

it('reads the pursuit with live names and landmarks without changing its stored or public form', () => {
  const task = lesson('cyclist-pursuit')
  const doc = {version:2 as const, lesson:task, notes:[]}
  const raw = JSON.stringify(doc)
  const publicCopy = JSON.stringify(createTaskSnapshot(doc))
  withAppLocale('en', () => {
    const statement = linked(task)
    const read = () => resolveStatement({lesson:task, statement}).text
    expect(read()).toContain('Cyclist 1 sets off from point A along a straight road at 12 km/h.')
    expect(read()).toContain('When Cyclist 1 reaches point M')
    expect(read()).toContain('after Cyclist 1 sets off does Cyclist 2 first catch up')
    expect(JSON.stringify(doc)).toBe(raw)
    expect(JSON.stringify(createTaskSnapshot(doc))).toBe(publicCopy)
    const edited = structuredClone({version:3 as const, lesson:task, notes:[], statement})
    edited.lesson.scene.actors[0].name = 'rIVER {{0}}'
    edited.lesson.scene.landmarks[0].label = 'A · Один'
    const text = resolveStatement(edited).text
    expect(text).toContain('rIVER {{0}} sets off from point “A · Один”')
    expect(text).toContain('When rIVER {{0}} reaches point M')
    expect(text).toContain('after rIVER {{0}} sets off does Cyclist 2 first catch up')
    expect(openTaskCopy(createTaskSnapshot(edited)).statement).toEqual(edited.statement)
  })
})


it.each(['ru','en'] as const)('retains the visible catalog wording when published and reopened in %s', locale => {
  withAppLocale(locale, () => {
    for (const task of catalog) {
      const doc = builtinDocument(task)
      const visible = resolveStatement(doc).text
      const publicIllustrations = Object.fromEntries(task.parameters.filter(p => !p.given).map(p => [p.id, p.value]))
      const snapshot = createTaskSnapshot(documentForIndependentCopy(doc), {publicIllustrations})
      expect(resolveStatement(openTaskCopy(snapshot)).text, task.id).toBe(visible)
    }
  })
})

it('describes the volume flowing through a pipe and follows a renamed pipe', () => {
  const task = lesson('practice-flow-matching-cisterns')
  const ref = linked(task)
  const pipe = task.scene.actors[0]
  pipe.name = 'A → B {{0}}'
  expect(resolveStatement({lesson:task, statement:ref}).text).toContain('когда через «A → B {{0}}» пройдёт 144 л воды')
  expect(withAppLocale('en', () => generateStatement(task))).toContain('when a total of 144 L of water has flowed through A → B {{0}}')
})
