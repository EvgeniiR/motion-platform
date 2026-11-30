import { describe, expect, it } from 'vitest'
import { solve } from '../solver/solve'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { catalog } from './catalog'
import { generatedStatementNodes, generateStatement, generateStatementQuestion } from './statement'
import { resolveStatement } from './statementBindings'
import { withClassroomStatementWording, withPreSceneStoryWording, withPreviousStatementWording, withReleasedStatementWording } from './statementWording'

function example(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

describe('classroom journey narratives', () => {
  it('keeps both nonzero map readings and both speed references live when a pupil edits the journey', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example('lake-paddling-distance')
      const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
      const read = () => resolveStatement({lesson, statement}).text
      expect(read()).toBe(generateStatement(lesson))
      expect(read()).toContain(locale === 'ru' ? 'от лодочной станции' : 'from the boathouse')
      lesson.scene.landmarks[0].label = 'X {{0}}'
      lesson.scene.landmarks[1].at = '19'
      lesson.parameters.find(p => p.id === 'inbound')!.value = '17'
      expect(read()).toContain('X {{0}}')
      expect(read()).toContain(locale === 'ru' ? '19 км' : '19 km')
      expect(read()).toContain(locale === 'ru' ? '17 км/ч' : '17 km/h')
    })
  })

  it('keeps the answer a speed when the selected line segment slopes down', () => {
    const lesson = example('road-graph-cyclist')
    lesson.question = {kind:'graphSpeed',actorId:'rider',stageId:'back'}
    expect(generateStatementQuestion(lesson)).toContain('скорость на участке от 20 мин до 30 мин')
    expect(withAppLocale('en', () => generateStatementQuestion(lesson))).toContain('speed from 20 min to 30 min')
    lesson.scene.actors[0].name = 'Нина'
    expect(generateStatement(lesson)).toContain('Нина')
  })

  it('preserves a saved speed question without requesting acceleration units after a unit edit', () => {
    const lesson = example('road-graph-cyclist')
    lesson.question = {kind:'graphSpeed',actorId:'rider',stageId:'back'}
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const unitPrompt = locale === 'ru' ? 'Ответ дайте в' : 'Give your answer in'
      lesson.scene.unit = 'km'
      expect(generateStatementQuestion(lesson)).toContain(unitPrompt)
      lesson.scene.unit = 'km/h'
      const question = generateStatementQuestion(lesson)
      expect(question).toContain(locale === 'ru' ? 'скорость на участке' : 'speed from')
      expect(question).not.toContain(unitPrompt)
      expect(generateStatement(lesson)).not.toContain(locale === 'ru' ? 'движение прекращается' : 'then stops')
      lesson.scene.landmarks.push({id:'mark',at:'2',label:'X'})
      expect(generateStatementQuestion(lesson)).not.toContain(unitPrompt)
      lesson.scene.landmarks.pop()
    })
  })

  it('retains other observations when a special lake story no longer applies', () => {
    const lesson = example('lake-crossing')
    lesson.observations!.push({id:'s', minutes:'40', value:'8',quantity:{kind:'distance',actorId:'boat'}})
    expect(generateStatement(lesson)).toContain('путь, пройденный')
    expect(generateStatement(lesson)).toContain('8 км')
  })

  it('states the map coordinates in kilometres and allows a separate origin from the departure point', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const condition = generateStatement(example('lake-crossing'))
      expect(condition).toContain(locale === 'ru' ? 'Направление движения остаётся тем же.' : 'at a constant speed and in the same direction')
      expect(condition).toContain(locale === 'ru' ? 'координатная ось с делениями в километрах' : 'coordinate axis along this line, marked in kilometres')
      expect(condition).toContain(locale === 'ru' ? 'Ноль оси выбран произвольно.' : 'The zero point can be anywhere on the line.')
    })
  })

  it('states the modeled last stage of a water journey without changing saved authored prose', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example('lake-paddling-distance')
      const authored = 'Условие учителя.'
      const terminal = locale === 'ru' ? 'По возвращении к лодочной станции байдарка останавливается.' : 'On returning to the boathouse, the kayak stops.'
      const continues = locale === 'ru' ? 'проходит исходную отметку без остановки.' : 'passes the starting mark without stopping.'
      expect(generateStatement(lesson)).toContain(terminal)
      lesson.scene.actors[0].stages.pop()
      expect(generateStatement(lesson)).toContain(continues)
      expect(resolveStatement({lesson, statementOverride:authored}).text).toBe(authored)
    })
  })

  it('keeps a course with unknown signed speed and rejects an unsupported change of direction', () => {
    const lesson = example('track-lap')
    Object.defineProperty(lesson.parameters.find(p => p.id === 'pace')!, 'value', {get() {throw Error('Read hidden example speed')}})
    expect(generateStatement(lesson)).toContain('Знак плюс означает движение в выбранную сторону, знак минус — в обратную')
    expect(generateStatement(lesson)).not.toContain('едут в одну сторону')
    lesson.scene.actors[1].stages.push({id:'later',start:{kind:'time',minutes:'25'},rate:'-5'})
    expect(generateStatement(lesson)).toContain('25 мин')
  })

  it('keeps a zero-degree clock question separate from the cut-off time', () => {
    const lesson = example('clock-right-angle')
    if (lesson.question.kind !== 'firstCoincidence') throw new Error('Expected a clock')
    lesson.question.separation = '0'
    expect(generateStatementQuestion(lesson)).toContain('во второй раз совпадут')
    lesson.question.afterMinutes = '5'
    expect(generateStatementQuestion(lesson)).toContain('после 5 мин')
  })

  it('describes only a confirmed outward passage beyond the live checkpoint', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example('road-second-checkpoint')
      const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
      const read = () => resolveStatement({lesson,statement}).text
      const passage = locale === 'ru' ? 'и едет дальше' : 'continues along the road'
      expect(read()).toContain(passage)
      const rest = lesson.parameters.find(p => p.id === 'rest')!
      rest.value = '15' // The cyclist stops exactly at the checkpoint.
      expect(read()).not.toContain(passage)
      rest.value = '10'
      expect(read()).not.toContain(passage)
      rest.value = '16'
      expect(read()).toContain(passage)
      lesson.scene.landmarks[1].at = '5000'
      expect(read()).not.toContain(passage)
    })
  })

  it('treats a checkpoint as a direction marker when the teacher asks for a return to camp', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example('road-second-checkpoint')
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      lesson.question = {kind:'arrival',actorId:'rider',markId:'camp',afterMinutes:'15'}
      expect(resolveStatement({lesson,statement}).text).toContain(locale === 'ru'
        ? 'в сторону контрольного пункта' : 'in the direction of the checkpoint')
      expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'60'})
    })
  })

  it('removes the terminal-stop premise when a cyclist starts riding again', () => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const lesson = example('road-meeting-stop')
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      const read = () => resolveStatement({lesson,statement}).text
      const waits = locale === 'ru' ? 'остаётся на месте' : 'stays in the same place'
      expect(read()).toContain(waits)
      expect(solve(lesson).answer).toMatch(/^30\s/u)
      lesson.scene.actors[0].stages.push({id:'again',start:{kind:'time',minutes:'25'},rate:{param:'first-speed'}})
      expect(read()).not.toContain(waits)
      expect(generateStatement(lesson)).toContain(locale === 'ru' ? 'в том же направлении' : 'in the same direction')
      expect(solve(lesson).answer).toMatch(/^28\s/u)
    })
  })

  it('retains stronger bounds on the walking speed without repeating its implicit positivity', () => {
    const lesson = example('road-walking-gap')
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const read = () => resolveStatement({lesson,statement}).text
    expect(read()).toContain('на 2,25 км/ч быстрее')
    expect(read()).not.toContain('v > 0')
    expect(withReleasedStatementWording(() => generateStatement(lesson))).toContain('v > 0 км/ч.')
    lesson.parameters[0].domain = {min:'2',minExclusive:true,max:'7',integer:true}
    expect(read()).toContain('v > 2 км/ч.')
    expect(read()).toContain('v ≤ 7 км/ч.')
    expect(read()).toContain('целое число')
  })

  it('measures the scooter pursuit from the second departure', () => {
    const lesson = example('ege-road-delayed-catch-01')
    expect(generateStatementQuestion(lesson)).toContain('от выезда человека на электросамокате')
    expect(withAppLocale('en', () => generateStatementQuestion(lesson))).toContain('scooter')
    expect(solve(lesson).answer).toMatch(/^20\s/u)
    expect(withReleasedStatementWording(() => generateStatementQuestion(lesson))).not.toContain('от выезда человека на электросамокате')
  })

  it('orders independent lake readings by observation time', () => {
    const lesson = example('lake-crossing')
    lesson.observations![0].minutes = '40'
    const words = generateStatement(lesson)
    expect(words.indexOf('Через 30 мин')).toBeLessThan(words.indexOf('Через 40 мин'))
    expect(lesson.observations![0].minutes).toBe('40')
  })

  it('keeps the same shared item premise for both whole and fractional shares', () => {
    const lesson = example('shared-order')
    expect(generateStatement(lesson)).toContain('работать вдвоём над одним изделием')
    const extent = lesson.scene.extent
    if (typeof extent === 'string' || !('param' in extent)) throw new Error('Expected a bound order size')
    lesson.parameters.find(p => p.id === extent.param)!.value = '32'
    expect(generateStatement(lesson)).toContain('работать вдвоём над одним изделием')
    expect(withClassroomStatementWording(() => generateStatement(lesson))).not.toContain('работать вдвоём над одним изделием')
    lesson.parameters.find(p => p.id === extent.param)!.value = '6'
    expect(generateStatement(lesson)).toContain('если заказ ещё не готов')
  })

  it('asks for the signed coordinate from the named pier and uses departure as the time origin', () => {
    const lesson = example('river-turn')
    expect(generateStatementQuestion(lesson)).toBe('Какова координата судна через 55 мин после отправления из А?')
    expect(withAppLocale('en', () => generateStatementQuestion(lesson))).toContain('coordinate 55 min after leaving')
    lesson.parameters.find(parameter => parameter.id === 'pier-b')!.value = '6'
    expect(generateStatement(lesson)).toContain('Положение отсчитывайте от А в сторону Б.')
    expect(solve(lesson).answerKey).toBe('-1')
  })

  it('retains the former linked wording when checking a saved journey', () => {
    const lesson = example('river-current-from-return')
    expect(generateStatement(lesson)).toContain('Весь рейс')
    const old = withPreviousStatementWording(() => generateStatement(lesson))
    expect(old).toContain('От начала первого этапа катера')
    expect(old).not.toContain('Весь рейс')
  })

  it.each(catalog.filter(l => /^ege-river-(return-dwell|raft-return)-/u.test(l.id)).map(l => l.id))(
    'states the shared still-water speed on both legs of %s', id => {
      for (const locale of ['ru', 'en'] as const) withAppLocale(locale, () => {
        const lesson = example(id)
        const condition = generateStatement(lesson)
        const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
        expect(condition).toContain(locale === 'ru' ? 'собственная скорость судна одинакова' : 'the same still-water speed on both legs')
        expect(condition).not.toContain(locale === 'ru' ? 'Начало отсчёта — отметка' : 'is the origin')
        expect(withPreSceneStoryWording(() => generateStatement(lesson))).not.toBe(condition)
        expect(resolveStatement({lesson,statement}).text).toBe(condition)
        const printed = readPrintPremises(lesson,condition)
        expect(printed?.has({kind:'scene',field:'current',absolute:true})).toBe(true)
        expect(printed?.has({kind:'landmark',markId:lesson.scene.landmarks[1].id,field:'coordinate'})).toBe(true)
        expect(printed?.has({kind:'eventFact',factId:lesson.eventFacts![0].id})).toBe(true)
      })
    },
  )

  it('retains live timing, position, current and return measurements after copying to the editor', () => {
    const lesson = example('ege-river-raft-return-01')
    const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
    const set = (id:string,value:string) => { lesson.parameters.find(p => p.id === id)!.value = value }
    set('delayMinutes','27')
    set('raftDistance','13')
    set('current','3')
    lesson.scene.landmarks[1].at = '28'
    const reading = resolveStatement({lesson,statement}).text
    expect(reading).toContain('Через 27 мин после этого')
    expect(reading).toContain('28 км')
    expect(reading).toContain('3 км/ч')
    expect(reading).toContain('13 км')
  })

  it('uses the observed return and keeps stronger authored bounds without reading the trial speed', () => {
    const lesson = example('ege-river-return-dwell-01')
    lesson.id = 'teacher-river-return'
    const speed = lesson.parameters.find(p => p.id === 'boatSpeed')!
    speed.label = 'Собственная скорость катера'
    speed.domain = {min:'3', minExclusive:true, max:'18'}
    Object.defineProperty(speed, 'value', {get() { throw Error('Read hidden trial speed') }})
    const condition = generateStatement(lesson)
    expect(condition).toContain('собственная скорость судна одинакова')
    expect(condition).toContain('> 3 км/ч')
    expect(condition).toContain('≤ 18 км/ч')
    expect(condition).toContain('15 мин')
    expect(condition).toContain('315 мин')
    delete lesson.eventFacts
    expect(generateStatement(lesson)).not.toContain('собственная скорость судна одинакова')
  })

  it('keeps other stage and observation premises when they cannot share the round-trip wording', () => {
    const lesson = example('ege-river-return-dwell-01')
    lesson.observations = [{id:'survey', minutes:'10', quantity:{kind:'position',actorId:'boat'}, value:'2'}]
    const condition = generateStatement(lesson)
    expect(condition).not.toContain('собственная скорость судна одинакова')
    expect(condition).toContain('10 мин')
    expect(condition).toContain('2 км')
    expect(condition).toContain('315 мин')
  })
})
