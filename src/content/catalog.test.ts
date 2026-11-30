import { parameterDomain } from '../domain/model'
import { describe, expect, it } from 'vitest'
import { environments } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { generatedStatementNodes } from './generatedStatementNodes'
import { resolveStatement, resolveStatementReference } from './statementBindings'
import { decodeLessonFile, encodeLessonFile } from '../library/lessonFile'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from '../solver/solve'
import { catalog, generateStatement } from './catalog'

function lesson(id: string) {
  return structuredClone(catalog.find(entry => entry.id === id)!)
}

describe('the classroom problem book', () => {
  it('contains multiple uniquely named lessons in every supported environment', () => {
    expect(new Set(catalog.map(entry => entry.id)).size).toBe(catalog.length)
    expect(new Set(catalog.map(entry => entry.title)).size).toBe(catalog.length)
    for (const environment of environments) {
      expect(catalog.filter(entry => entry.scene.environment === environment).length).toBeGreaterThanOrEqual(2)
    }
  })

  it('moves the physical turning pier without tying the river calculation to the artwork', async () => {
    const river = lesson('river-turn')
    const boat = river.scene.actors[0]
    const pier = river.scene.landmarks.find(mark => mark.id === 'b')!
    boat.vessel = 'barge'
    pier.label = 'Б'
    expect(solve(river)).toMatchObject({status:'solved', answer:'4 км'})
    const turn = () => compileScene(river).events.find(event => event.stageId === 'boat-turn')!.time.toString()
    expect(turn()).toBe('30')
    river.parameters.find(p => p.id === 'pier-b')!.value = '6'
    expect(turn()).toBe('20')
    expect(compileScene(river).stateAt('55').actors[0].position.toString()).toBe('-1')
    expect(solve(river)).toMatchObject({status:'solved', answer:'-1 км'})

    const doc = {version:2 as const, lesson:river, notes:[]}
    const file = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text()))
    const snapshot = createTaskSnapshot(file)
    expect(snapshot.version).toBe(5)
    const copy = openTaskCopy(decodeTaskSnapshot(JSON.parse(JSON.stringify(snapshot))))
    expect(copy.version).toBe(2)
    expect(copy.lesson.scene).toEqual(river.scene)
    expect(() => decodeTaskSnapshot({...snapshot, version:1})).toThrow()

    delete pier.appearance
    // An earlier editor can change the canonical glyph while retaining an unfamiliar field.
    boat.glyph = 'raft'
    const fallback = createTaskSnapshot(doc)
    expect(fallback.version).toBe(1)
    expect(fallback.lesson.scene.actors[0].vessel).toBeUndefined()
  })

  it.each([
    ['road-graph-cyclist', '18 км/ч'],
    ['cyclist-pursuit', '90 мин от начала, на отметке 18 км'],
    ['tank-valves', '7,5 мин от начала'],
    ['shared-order', '336 мин от начала'],
    ['river-turn', '4 км'],
    ['lake-crossing', '11 км'],
    ['track-lap', '20 мин от начала'],
    ['ring-repeated-meetings', '12 мин от начала'],
    ['clock-hands', '180/11 мин от начала'],
    ['clock-right-angle', '720/11 мин от начала'],
    ['train-bridge', '72 с (1,2 мин)'],
    ['train-length-observation', '225 м'],
    ['inverse-shared-order', '10 ч'],
    ['road-second-checkpoint', '48 мин от начала'],
    ['river-pier-return', '195 мин от начала'],
    ['lake-paddling-distance', '13 км'],
    ['road-walking-gap', '12 мин от начала'],
    ['river-raft-gap', '7,5 км'],
    ['road-meeting-stop', '30 мин от начала'],
    ['river-raft-meeting', '75 мин от начала'],
    ['lake-return-stop', '3,5 км'],
    ['tank-fill-and-drain', '13 мин от начала'],
    ['train-pole-slowdown', '33 с (0,55 мин)'],
  ])('has a valid scene and the authored answer for %s', (id, answer) => {
    const task = lesson(id)
    expect(() => compileScene(task)).not.toThrow()
    expect(solve(task)).toMatchObject({ status: 'solved', answer })
  })

  it('restores the graphic cycling problem and vertex-derived answer from a file and a public copy', async () => {
    const original = lesson('road-graph-cyclist')
    const doc = {version:2 as const, lesson:original, notes:[]}
    const file = decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text())).lesson
    const snapshot = decodeTaskSnapshot(JSON.parse(JSON.stringify(createTaskSnapshot(doc)))).lesson
    for (const restored of [file,snapshot]) {
      expect(restored.scene.actors[0].stages).toEqual(original.scene.actors[0].stages)
      expect(restored.question).toEqual(original.question)
      expect(generateStatement(restored)).toEqual(generateStatement(original))
      expect(solve(restored).answer).toBe('18 км/ч')
    }
  })

  it('preserves grouped vertex bindings and existing single-stage and handwritten conditions', async () => {
    const original = lesson('road-graph-cyclist')
    const rider = original.scene.actors[0]
    const [first,middle,final] = rider.stages
    const legacy = resolveStatementReference(original,{kind:'stage',actorId:rider.id,stageId:first.id,field:'graph'})
    expect(legacy.text).toBe('График x(t) участника «Велосипедист» (координата) — отрезок с вершинами (0 мин, 2 км) и (10 мин, 5 км).')
    expect(resolveStatement({lesson:original,statementOverride:'Моё условие.'}).text).toBe('Моё условие.')

    const doc = {version:3 as const, lesson:original, statement:{version:1 as const,nodes:generatedStatementNodes(original)}, notes:[]}
    for (const restored of [decodeLessonFile(JSON.parse(await encodeLessonFile(doc).text())),decodeTaskSnapshot(createTaskSnapshot(doc))]) {
      expect(resolveStatement(restored).text).toBe(generateStatement(original))
    }
    // Inserting a vertex in the final edge retains the original terminal point.
    const inserted = structuredClone(final)
    inserted.id = 'return-remaining'
    inserted.start = {kind:'time',minutes:'25'}
    inserted.graph!.from = '2'
    final.graph!.endMinutes = '25'
    final.graph!.to = '2'
    rider.stages.splice(3,0,inserted)
    expect(resolveStatement(doc).text).toContain('(25 мин, 2 км) и (30 мин, −1 км)')
    delete middle.graph
    expect(generateStatement(original).match(/График координаты/g)).toHaveLength(2)
    expect(resolveStatement(doc).missing).toBe(1)
    middle.graph = {quantity:'distance',from:'3',to:'3',endMinutes:'20'}
    const mixed = generateStatement(original)
    expect(mixed.match(/График координаты/g)).toHaveLength(2)
    expect(mixed.match(/График пути/g)).toHaveLength(1)

    const other = structuredClone(rider)
    other.id = 'walker'
    other.name = 'Марина'
    other.stages = other.stages.map(s => ({...s,id:'walker-'+s.id}))
    original.scene.actors.push(other)
    expect(generateStatement(original)).toContain('График пути s(t) участника «Марина»')
    middle.graph = {quantity:'distance',from:'3',to:'4',endMinutes:'20',direction:-1}
    expect(generateStatement(original)).toContain('С 10 до 20 мин координата убывает.')
  })

  it('follows edited landmark, rate, name, and delayed-start event data', () => {
    const task = lesson('cyclist-pursuit')
    expect(generateStatement(task)).toContain('после старта первого велосипедиста')
    expect(generateStatement(task)).toContain('второй его догонит')
    task.scene.landmarks[1].label = 'Поворот'
    task.parameters.find(entry => entry.id === 'marker-m')!.value = '9'
    task.parameters.find(entry => entry.id === 'second-speed')!.value = '21'
    task.scene.actors[0].name = 'Лена'
    const statement = generateStatement(task)
    expect(statement).toContain('Пункт «Поворот» находится на отметке 9 км')
    expect(statement).toContain('Когда Лена окажется в пункте «Поворот»')
    expect(statement).toContain('21 км/ч')
    expect(statement).toContain('впервые встретятся после начала движения второго участника')
    const event = compileScene(task).events.find(entry => entry.stageId === 'second-departure')
    expect(event?.time.toString()).toBe('45')
  })

  it('leaves the animated sample invisible in both a direct fact and an arithmetic expression', () => {
    const task = lesson('track-lap')
    const original = generateStatement(task)
    expect(original).toContain('(v + 21) км/ч')
    expect(original).not.toContain('42')
    task.parameters.find(entry => entry.id === 'pace')!.value = '77'
    expect(generateStatement(task)).toBe(original)
    expect(solve(task).answer).toBe('20 мин от начала')
  })

  it('states observations as givens while leaving hidden samples untouched by edits', () => {
    const task = lesson('lake-crossing')
    expect(generateStatement(task)).toContain('Через 30 мин после выхода судно было у отметки 7 км')
    task.observations![1].value = '8'
    const statement = generateStatement(task)
    expect(statement).toContain('Через 30 мин после выхода судно было у отметки 8 км')
    expect(statement).toContain('вдоль прямой линии с постоянной скоростью')
    expect(statement).not.toContain('12 км/ч')
    expect(solve(task).answer).toBe('13 км')
  })

  it('states train length, mixed rate units, and both endpoints of a full passage', () => {
    const task = lesson('train-bridge')
    const statement = generateStatement(task)
    expect(statement).toContain('36 км/ч')
    expect(statement).toContain('Поезд длиной 180 м')
    expect(statement).toContain('мост длиной 540 м с постоянной скоростью')
    expect(statement).toContain('после въезда головы поезда на мост последний вагон полностью сойдёт с моста')
    expect(statement).not.toContain('72 с')

    task.question = { kind: 'trainPassage', actorId: 'train', entryMarkId: 'entry', exitMarkId: 'entry' }
    expect(generateStatement(task)).toContain('мимо отметки «Начало моста»')
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '18 с (0,3 мин)' })
  })

  it('keeps the coordinate on the same end when a train reverses', () => {
    const task = lesson('train-bridge')
    task.question = { kind: 'position', actorId: 'train', minutes: '1' }
    expect(generateStatement(task)).toContain('координата переднего конца поезда через 1 мин')
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '600 м' })

    task.scene.actors[0].initial = '720'
    task.parameters.find(entry => entry.id === 'train-speed')!.value = '-36'
    expect(generateStatement(task)).toContain('координата правого конца поезда через 1 мин')
    expect(generateStatement(task)).not.toContain('координата переднего конца')
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '120 м' })

    task.question = { kind: 'trainPassage', actorId: 'train', entryMarkId: 'exit', exitMarkId: 'entry' }
    expect(generateStatement(task)).toContain('от отметки «Конец моста» до отметки «Начало моста»')
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '72 с (1,2 мин)' })
  })

  it('uses the observed left endpoint to find length independently of the illustrative train', () => {
    const task = lesson('train-length-observation')
    const original = generateStatement(task)
    expect(original).toContain('голова поезда въехала на мост')
    expect(original).toContain('Через 45 с хвост поезда был в 450 м от начала моста')
    expect(original).toContain('Какова длина поезда?')
    expect(original).not.toContain('180 м')
    task.parameters.find(entry => entry.id === 'train-length')!.value = '125'
    expect(generateStatement(task)).toBe(original)
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '225 м' })

    task.observations![0].minutes = '2/3'
    expect(generateStatement(task)).toContain('Через 40 с хвост поезда был в 450 м от начала моста')
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '150 м' })
  })

  it('generates the ordinal, smaller angle and strict cutoff from the clock question', () => {
    const task = lesson('clock-right-angle')
    expect(generateStatement(task)).toContain('во второй раз образуют прямой угол? Начальный момент 3:00 не учитывайте')
    task.parameters.push({ id: 'angle', label: 'α', value: '135', unit: 'deg', given: false })
    task.question = {
      kind: 'firstCoincidence', firstId: 'hour-hand', secondId: 'minute-hand',
      afterMinutes: '10', ordinal: 5, separation: { param: 'angle' },
    }
    task.scene.actors[0].name = 'Короткая стрелка'
    const statement = generateStatement(task)
    expect(statement).toContain('меньший угол между стрелками «Короткая стрелка» и «Минутная стрелка» в 5-й раз')
    expect(statement).toContain('α°? Учитывайте только моменты после 10 мин')
    expect(statement).not.toContain('135°')
  })

  it('distinguishes encounter count from a shorter arc between runners', () => {
    const task = lesson('ring-repeated-meetings')
    expect(generateStatement(task)).toContain('Считайте только встречи, которые произойдут строго позже чем через 3 мин после старта. Сколько минут пройдёт от старта до третьей из этих встреч')
    task.question = {
      kind: 'firstCoincidence', firstId: 'first', secondId: 'second',
      afterMinutes: '3', ordinal: 3, separation: '375',
    }
    expect(generateStatement(task)).toContain('длина меньшей дуги между участниками')
    expect(generateStatement(task)).toContain('в третий раз будет равна 375 м? Учитывайте только моменты после 3 мин')
  })

  it('regenerates signed directions and the strict lower bound for head-on motion', () => {
    const task = lesson('cyclist-pursuit')
    task.scene.actors[1].initial = '25'
    task.scene.actors[1].stages[0].start = { kind: 'time', minutes: '0' }
    task.scene.actors[1].stages[0].rate = '-18'
    task.question = { kind: 'firstCoincidence', firstId: 'first', secondId: 'second', afterMinutes: '2' }
    const statement = generateStatement(task)
    expect(statement).toContain('в сторону уменьшения координаты со скоростью 18 км/ч')
    expect(statement).toContain('впервые встретятся после 2 мин')
  })

  it('renders the inverse lesson’s premises while a changed sample leaves its answer intact', () => {
    const task = lesson('inverse-shared-order')
    const statement = generateStatement(task)
    expect(statement).not.toContain('1/t')
    expect(statement).toContain('на 5 ч больше времени, чем Алексей')
    expect(statement).toContain('Вместе они выполняют весь заказ за 6 ч.')
    expect(statement).toContain('За сколько часов Алексей выполнит этот заказ самостоятельно?')
    expect(statement).not.toContain('10 ч')
    task.parameters.find(entry => entry.id === 'solo-time')!.value = '12'
    expect(generateStatement(task)).toBe(statement)
    expect(solve(task).answer).toBe('10 ч')
    task.parameters.find(entry => entry.id === 'extra-time')!.value = '0'
    expect(generateStatement(task)).toContain('на 0 ч больше времени')
    expect(solve(task).answer).toBe('12 ч')
  })

  it('retains the physical duration bound after the explicit bound is removed', () => {
    const task = lesson('inverse-shared-order')
    const duration = task.parameters.find(entry => entry.id === 'solo-time')!
    delete duration.domain
    const statement = generateStatement(task)
    expect(parameterDomain(duration)).toMatchObject({min:'0'})
    expect(statement).toContain('За сколько часов Алексей выполнит этот заказ самостоятельно?')
    duration.value = '-3'
    expect(generateStatement(task)).toBe(statement)
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '10 ч' })
  })

  it('states standard clock readings from known hands only', () => {
    const task = lesson('clock-hands')
    expect(generateStatement(task)).toContain('На часах 3:00')
    expect(generateStatement(task)).toContain('часовая и минутная стрелки впервые совпадут')
    task.parameters.push({ id: 'hidden-angle', label: 'α', value: '90', unit: 'deg', given: false })
    task.scene.actors[0].initial = { param: 'hidden-angle' }
    const statement = generateStatement(task)
    expect(statement).not.toContain('3:00')
    expect(statement).not.toContain('90°')
    expect(statement).toContain('α°')
  })

  it('checks the meeting against the stop before applying the closing speed', () => {
    const task = lesson('road-meeting-stop')
    const simulation = compileScene(task)
    const atStop = simulation.stateAt(20)
    expect(atStop.actors.map(actor => actor.position.toString())).toEqual(['4', '7'])
    expect(simulation.stateAt(30).actors.map(actor => actor.position.toString())).toEqual(['4', '4'])
    const statement = generateStatement(task)
    expect(statement).toContain('Через 20 мин после выезда из пункта А Надя останавливается.')
    expect(statement).toContain('Через 10 мин после старта из пункта Б выезжает Илья и движется в сторону пункта А со скоростью 18 км/ч')

    task.parameters.find(entry => entry.id === 'stop-time')!.value = '30'
    expect(solve(task).answer).toBe('26 мин от начала')
  })

  it('lets the raft drift while the delayed boat waits at its starting point', () => {
    const task = lesson('river-raft-meeting')
    const simulation = compileScene(task)
    expect(simulation.stateAt(20).actors.map(actor => actor.position.toString())).toEqual(['1', '12'])
    expect(simulation.stateAt(75).actors.map(actor => actor.position.toString())).toEqual(['15/4', '15/4'])
    const statement = generateStatement(task)
    expect(statement).toContain('Из пункта А вниз по течению отправляется плот')
    expect(statement).toContain('Через 20 мин после старта из пункта Б навстречу плоту выходит катер')

    task.parameters.find(entry => entry.id === 'flow')!.value = '0'
    expect(generateStatement(task)).toContain('Плот находится у отметки «А» без движения')
    expect(solve(task).answer).toBe('80 мин от начала')
  })

  it('keeps the lake boat at its turning point until the scheduled return', () => {
    const task = lesson('lake-return-stop')
    const simulation = compileScene(task)
    expect(simulation.events.find(event => event.stageId === 'boat-stop')?.time.toString()).toBe('40')
    expect(simulation.stateAt(50).actors[0].position.toString()).toBe('8')
    expect(simulation.stateAt(70).actors[0].position.toString()).toBe('7/2')
    expect(generateStatement(task)).toContain('лодка останавливается в Б.')

    task.parameters.find(entry => entry.id === 'return-start')!.value = '60'
    expect(solve(task).answer).toBe('5 км')
  })

  it('uses the tank capacity as the stock available to drain after the switch', () => {
    const task = lesson('tank-fill-and-drain')
    const simulation = compileScene(task)
    expect(simulation.stateAt(3).stock?.toString()).toBe('40')
    expect(simulation.stateAt(5).stock?.toString()).toBe('40')
    expect(simulation.stateAt(13).stock?.toString()).toBe('0')
    const statement = generateStatement(task)
    expect(statement).toContain('лишняя вода перельётся через край')
    expect(statement).toContain('Подающая труба закрывается через 5 мин')
    expect(statement).toContain('бак опустеет')

    task.parameters.find(entry => entry.id === 'tank-volume')!.value = '56'
    expect(solve(task).answer).toBe('16,2 мин от начала')
  })

  it('times a crossing of one pole across the speed change', () => {
    const task = lesson('train-pole-slowdown')
    const simulation = compileScene(task)
    expect(simulation.stateAt('9/20').actors[0].position.toString()).toBe('180')
    expect(simulation.stateAt('1/2').actors[0].position.toString()).toBe('200')
    expect(simulation.stateAt('1').actors[0].position.toString()).toBe('300')
    const statement = generateStatement(task)
    expect(statement).toContain('от головы поезда до столба остаётся 180 м')
    expect(statement).toContain('Эта скорость сохраняется первые 30 с наблюдения. Затем поезд движется с постоянной скоростью 12 км/ч')

    task.parameters.find(entry => entry.id === 'slowdown-time')!.value = '20'
    expect(solve(task).answer).toBe('36 с (0,6 мин)')
  })

  it('preserves a custom question verbatim, including multiple lines', () => {
    const task = lesson('lake-crossing')
    const text = 'Почему расстояния различаются?\n\nЗапишите свой ответ. '
    task.question = { kind: 'custom', text }
    expect(generateStatement(task).endsWith(text)).toBe(true)
  })
})
