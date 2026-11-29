import { describe, expect, it } from 'vitest'
import { createTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from '../solver/solve'
import { catalog, generateStatement } from './catalog'
import { generatedStatementNodes } from './generatedStatementNodes'
import { generateStatementQuestion } from './statement'
import { decodeLinkedStatement, resolveStatement, resolveStatementReference } from './statementBindings'

function lesson(id: string) {
  return structuredClone(catalog.find(entry => entry.id === id)!)
}

function linked(task: ReturnType<typeof lesson>) {
  return decodeLinkedStatement({ version: 1, nodes: generatedStatementNodes(task) })
}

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
    expect(text).toContain('Координата отметки «М» — 9 км.')
    expect(text).not.toContain('Координата отметки «М» — 6 км.')

    task.scene.landmarks.find(entry => entry.id === 'm')!.at = '11'
    expect(resolveStatement({ lesson: task, statement }).text).toContain('Координата отметки «М» — 11 км.')
  })

  it('leaves an undisclosed coordinate blank when its label just repeats the landmark', () => {
    const task = lesson('cyclist-pursuit')
    const coordinate = task.parameters.find(entry => entry.id === 'marker-m')!
    const previouslyLinked = linked(task)
    coordinate.given = false
    Object.defineProperty(coordinate, 'value', { get() { throw Error('Private coordinate accessed') } })
    const text = generateStatement(task)
    expect(text).toContain('Координата отметки «М» — ? км.')
    expect(resolveStatement({ lesson: task, statement: previouslyLinked })).toMatchObject({ text, unknown: 1 })
    expect(resolveStatement({ lesson: task, statement: linked(task) })).toMatchObject({ text, unknown: 1 })

    coordinate.label = 'xₘ'
    expect(resolveStatement({ lesson: task, statement: previouslyLinked }).text).toContain('Координата отметки «М» — xₘ км.')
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
    const question = 'Сколько времени от начала потребуется, чтобы выполнить весь заказ?'
    expect(generateStatementQuestion(task)).toBe(question)
    expect(resolveStatement({ lesson: task, statement }).text.endsWith(question)).toBe(true)

    task.question.target = '1/2'
    expect(resolveStatement({ lesson: task, statement }).text).toBe(generateStatement(task))
    expect(generateStatementQuestion(task)).toContain('выполнить 1/2 работы?')
  })

  it('tracks actor and landmark names as well as both authored stage rates', () => {
    const task = lesson('cyclist-pursuit')
    const statement = linked(task)
    expect(statement.nodes.filter(node => node.kind === 'reference' && node.reference.kind === 'stage' && node.reference.field === 'rate')).toHaveLength(2)
    task.scene.actors[0].name = 'Саша'
    task.scene.landmarks.find(entry => entry.id === 'm')!.label = 'Старый дуб'
    task.parameters.find(entry => entry.id === 'first-speed')!.value = '13'
    task.parameters.find(entry => entry.id === 'second-speed')!.value = '21'
    const result = resolveStatement({ lesson: task, statement })
    expect(result.text).toContain('Саша выезжает от отметки «А» со скоростью 13 км/ч.')
    expect(result.text).toContain('со скоростью 21 км/ч, когда первый велосипедист достигнет отметки «Старый дуб».')
  })

  it('keeps the authored units when a quantity uses a different unit than the scene', () => {
    const task = lesson('train-pole-slowdown')
    const statement = linked(task)
    expect(resolveStatement({ lesson: task, statement }).text).toContain('переходит на скорость 12 км/ч через 30 с')
    task.parameters.find(entry => entry.id === 'slowdown-time')!.value = '25'
    expect(resolveStatement({ lesson: task, statement }).text).toContain('переходит на скорость 12 км/ч через 25 с')
  })

  it('can keep a target value live separately from the author’s question wording', () => {
    const task = lesson('river-turn')
    const statement = linked(task)
    expect(generateStatementQuestion(task)).toBe('Где окажется катер через 55 мин от начала отсчёта?')
    const question = statement.nodes.find(node => node.kind === 'text' && node.text.includes('Где окажется катер'))
    if (!question || question.kind !== 'text') throw new Error('Missing question wording')
    question.text = question.text.replace('Где окажется катер', 'Укажите положение катера')
    task.parameters.find(entry => entry.id === 'observation-time')!.value = '61'
    expect(resolveStatement({ lesson: task, statement }).text).toContain('Укажите положение катера через 61 мин от начала отсчёта?')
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
    const equation = () => resolveStatement({ lesson: task, statement }).text.split('\n\n').find(paragraph => paragraph.startsWith('Дано равенство'))
    expect(equation()).toContain('t + 5')
    expect(JSON.stringify(statement)).not.toContain('t + 5')
    const delay = task.parameters.find(entry => entry.id === 'extra-time')!
    delay.given = false
    delay.value = '72345'
    delay.label = 'τ'
    expect(equation()).toContain('t + τ')
    expect(resolveStatement({ lesson: task, statement }).text).not.toContain('72345')
    expect(resolveStatement({ lesson: task, statement }).text).not.toContain('t + 5')

    delay.label = 'Разница во времени'
    expect(equation()).toContain('t + «Разница во времени»')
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
    expect(resolveStatement({ lesson: task, statement }).text).toContain('в сторону уменьшения координаты — 6 км/ч.')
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
    expect(resolveStatement({ lesson: task, statement }).text).toContain('часы показывают 3:00')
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
    expect(resolveStatement(doc).text).toContain('через 1 ч от начала отсчёта')
    const reading = doc.lesson.parameters.find(parameter => parameter.id === 'reading')!
    reading.unit = 'min'
    reading.value = '90'
    expect(resolveStatement(doc).text).toContain('через 90 мин от начала отсчёта')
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
    expect(text).toContain('по течению с неизвестной собственной скоростью')
    expect(text).toContain('курсом против течения с неизвестной собственной скоростью')
    expect(text).not.toContain('с собственной скоростью «Собственная скорость катера»')
    expect(resolveStatement({ lesson: task, statement: linked(task) }).text).toBe(text)

    delete engine.domain
    const unbounded = generateStatement(task)
    expect(unbounded).toContain('с неизвестной скоростью относительно воды')
    expect(unbounded).not.toContain('курсом против течения')
  })

  it('uses a positive unknown boat speed for both headings and retains the exact stage bindings', () => {
    const task = lesson('river-boat-from-raft')
    const engine = task.parameters.find(p => p.id === 'engine')!
    Object.defineProperty(engine, 'value', {get() {throw Error('Private speed accessed')}, configurable:true})
    const text = generateStatement(task)
    expect(text).toContain('по течению с собственной скоростью v км/ч')
    expect(text).toContain('курсом против течения с собственной скоростью v км/ч')
    const statement = linked(task)
    expect(resolveStatement({lesson:task,statement}).text).toBe(text)
    expect(statement.nodes).toContainEqual(expect.objectContaining({kind:'reference',
      reference:{kind:'stage',actorId:'boat',stageId:'turn',field:'rate',absolute:true}}))
    engine.label = 'u'
    expect(resolveStatement({lesson:task,statement}).text).toContain('курсом против течения с собственной скоростью u км/ч')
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
    expect(reflected).toContain('течения в сторону уменьшения координаты')
    expect(reflected).toContain('по течению с собственной скоростью v км/ч')
    expect(reflected).toContain('курсом против течения с собственной скоростью v км/ч')
    const engine = task.parameters.find(p => p.id === 'engine')!
    delete engine.domain
    const text = generateStatement(task)
    expect(text).toContain('с направленной скоростью относительно воды −v км/ч')
    expect(text).not.toContain('0 − v')
    expect(text).not.toContain('курсом против течения')
    expect(resolveStatement({lesson:task,statement:linked(task)}).text).toBe(text)
  })

  it('names the destination of each heading when the current may be zero', () => {
    const task = lesson('river-current-from-return')
    const text = generateStatement(task)
    expect(text).toContain('берёт курс от отметки «Набережная» к отметке «Мельница» с собственной скоростью 15 км/ч')
    expect(text).toContain('берёт курс к отметке «Набережная» с собственной скоростью 15 км/ч')
    expect(text).not.toContain('курсом против течения')
    expect(resolveStatement({lesson:task,statement:linked(task)}).text).toBe(text)
    task.scene.current = {op:'sub',left:'0',right:{param:'current'}}
    task.scene.landmarks[1].at = '-36'
    const rate = task.scene.actors[0].stages[0].rate
    task.scene.actors[0].stages[0].rate = task.scene.actors[0].stages[2].rate
    task.scene.actors[0].stages[2].rate = rate
    const reflected = generateStatement(task)
    expect(reflected).toContain('Проекция скорости течения на ось — −c км/ч')
    expect(reflected).toContain('берёт курс к отметке «Набережная» с собственной скоростью 15 км/ч')
    expect(reflected).not.toContain('против течения')
  })
})
