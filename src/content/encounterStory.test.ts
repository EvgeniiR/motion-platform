import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { decodeLessonDocument, serializeLessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { displayLesson } from './builtinLocale'
import { generatedStatementNodes, generateStatement, generateStatementQuestion } from './statement'
import { decodeLinkedStatement, resolveStatement } from './statementBindings'
import { withFirstSceneStoryWording, withPreSceneStoryWording } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

const raftLesson = () => structuredClone(catalog.find(task => task.id === 'river-raft-meeting')!)
const pursuitLesson = () => structuredClone(catalog.find(task => task.id === 'cyclist-pursuit')!)

describe('inverse road encounters from a stated departure clock', () => {
  const roads = catalog.filter(lesson => /^ege-road-(delayed-catch|opposite-delay)-/u.test(lesson.id))
  it.each(roads.map(lesson => [lesson.id,lesson] as const))('renders both locales and keeps the catalog question for %s', (_id,lesson) => {
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const doc = builtinDocument(lesson)
      const archived = withFirstSceneStoryWording(() => resolveStatement(doc)).text
      const text = generateStatement(lesson)
      const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
      expect(text).not.toContain(displayLesson(lesson).scene.landmarks.find(mark => mark.id === 'meeting-point')!.label)
      const clock = lesson.id === 'ege-road-delayed-catch-01'
        ? (locale === 'ru' ? 'от выезда человека на электросамокате' : 'scooter rider setting off')
        : (locale === 'ru' ? 'второго выезда' : 'second departure')
      expect(text).toContain(clock)
      expect(withFirstSceneStoryWording(() => generateStatement(lesson))).not.toBe(text)
      expect(resolveStatement({lesson,statement})).toMatchObject({text,missing:0,unknown:0})
      expect(resolveStatement(doc).text).toBe(archived)
    })
  })

  it('links a measured duration and protects a private speed in a teacher-created scene', () => {
    const lesson = structuredClone(roads.find(entry => entry.id === 'ege-road-delayed-catch-02')!)
    lesson.id = 'teacher-encounter'
    lesson.scene.actors[0].name = 'Лена'
    lesson.scene.actors[1].name = 'Глеб'
    lesson.scene.actors.reverse()
    lesson.scene.landmarks = lesson.scene.landmarks.filter(mark => mark.id === 'meeting-point')
    const speed = lesson.parameters.find(entry => entry.id === 'secondSpeed')!
    Object.defineProperty(speed,'value',{get(){throw Error('Private speed accessed')}})
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    expect(generateStatement(lesson)).toContain('Лена выезжает от общей точки старта')
    expect(generateStatement(lesson)).toContain('Через 24 мин после второго выезда они встретились.')
    expect(generateStatementQuestion(lesson)).toBe('Найдите скорость того, кто выехал вторым. Ответ дайте в км/ч.')
    lesson.parameters.find(entry => entry.id === 'catchAfterMinutes')!.value = '30'
    expect(resolveStatement({lesson,statement}).text).toContain('Через 30 мин после второго выезда они встретились.')
    expect(resolveStatement({lesson,statement}).text).toBe(generateStatement(lesson))
  })

  it('attaches the later starting point to the second traveller and keeps the literal delay live', () => {
    const lesson = structuredClone(roads.find(entry => entry.id === 'ege-road-opposite-delay-01')!)
    lesson.id = 'teacher-opposite-riders'
    const [first,second] = lesson.scene.actors
    first.name = 'Ира'
    second.name = 'Павел'
    lesson.scene.landmarks.find(mark => mark.id === 'start')!.label = 'А'
    lesson.scene.landmarks.find(mark => mark.id === 'other')!.label = 'Б'
    second.stages[0].start = {kind:'time',minutes:'20'}
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}

    expect(generateStatement(lesson)).toContain('Через 20 мин после старта Павел выезжает из пункта Б в сторону пункта А')
    second.stages[0].start.minutes = '25'
    expect(resolveStatement({lesson,statement}).text).toContain('Через 25 мин после старта Павел выезжает из пункта Б')
  })

  it('retains a literal fact reference and does not assume that a timed arrival is a meeting', () => {
    const lesson = structuredClone(roads.find(entry => entry.id === 'ege-road-delayed-catch-02')!)
    lesson.id = 'teacher-timed-arrival'
    const [fact] = lesson.eventFacts!
    if (fact.kind !== 'elapsed') throw Error('Expected an elapsed event fact')
    fact.minutes = '24'
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    expect(statement.nodes).toContainEqual(expect.objectContaining({reference:{kind:'eventFact',factId:fact.id}}))
    expect(generateStatement(lesson)).toContain('Они встретились у отметки')
    fact.minutes = '30'
    lesson.parameters.find(entry => entry.id === 'catchAfterMinutes')!.value = '30'
    expect(resolveStatement({lesson,statement}).text).toContain('прошло 30 мин.')
    lesson.scene.landmarks.find(entry => entry.id === 'meeting-point')!.at = '2'
    const fallback = generateStatement(lesson)
    expect(fallback).toContain('Координата отметки')
    expect(fallback).not.toContain('Они встретились у отметки')
  })
})

describe('road pursuit from the stated release', () => {
  it.each(['ru','en'] as const)('keeps an unused landmark out of the current story in %s', locale => withAppLocale(locale, () => {
    const lesson = pursuitLesson()
    const condition = generateStatement(lesson)
    const before = solve(lesson)
    const mark = 'Side road'
    lesson.scene.landmarks.push({id:'side-road',label:mark,at:'25'})

    expect(generateStatement(lesson)).toBe(condition)
    expect(withPreSceneStoryWording(() => generateStatement(lesson))).toContain(mark)
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:before.answerKey})
  }))

  it('uses a shared starting point when there is only a release mark', () => {
    const lesson = pursuitLesson()
    lesson.id = 'teacher-pursuit'
    lesson.scene.landmarks = lesson.scene.landmarks.filter(mark => mark.id !== 'a')
    const condition = generateStatement(lesson)
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}

    expect(condition).toContain('выезжает от общей точки старта')
    expect(condition).toContain('Пункт М находится на отметке 6 км, считая от места старта по ходу движения.')
    expect(condition).toContain('от общей точки старта в том же направлении выезжает')
    expect(condition).toContain('после старта первого велосипедиста')
    expect(resolveStatement({lesson,statement})).toMatchObject({text:condition,missing:0})
  })

  it('describes a delayed start at a separate point and keeps the named places and delay live', () => {
    const lesson = pursuitLesson()
    const [leader,follower] = lesson.scene.actors
    leader.name = 'Дина'
    follower.name = 'Илья'
    leader.initial = '6'
    follower.stages[0].start = {kind:'time',minutes:{param:'delay'}}
    lesson.scene.landmarks[1].at = '6'
    lesson.parameters.push({id:'delay',label:'Задержка выезда',value:'15',given:true,unit:'min'})
    const text = generateStatement(lesson)
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}

    expect(text).toContain('Дина выезжает из пункта М по прямой дороге со скоростью 12 км/ч.')
    expect(text).toContain('По ходу движения координата увеличивается.')
    expect(text).toContain('Через 15 мин после старта из пункта А в том же направлении выезжает Илья')
    expect(text).toContain('Когда они впервые встретятся после начала движения второго участника? Укажите время в минутах от первого старта и отметку встречи.')
    expect(resolveStatement({lesson,statement})).toMatchObject({text,missing:0})
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'105,27'})
    lesson.parameters.find(param => param.id === 'delay')!.value = '20'
    lesson.scene.landmarks[0].label = 'Б'
    expect(resolveStatement({lesson,statement}).text).toBe(generateStatement(lesson))
    expect(generateStatement(lesson)).toContain('Через 20 мин после старта из пункта Б')
    expect(withPreSceneStoryWording(() => generateStatement(lesson))).toContain('Начало отсчёта — отметка «Б».')
  })

  it('uses a stated distance to release the second rider while keeping the coordinate direction', () => {
    const lesson = pursuitLesson()
    lesson.scene.landmarks.splice(1)
    lesson.parameters.find(param => param.id === 'first-speed')!.value = '-12'
    lesson.parameters.find(param => param.id === 'second-speed')!.value = '-18'
    lesson.scene.actors[1].stages[0].start = {kind:'distance', actorId:'first',distance:'6'}
    if (lesson.question.kind !== 'catch') throw new Error('Expected a pursuit')
    lesson.question.answerQuantity = 'position'
    const text = generateStatement(lesson)

    expect(text).toContain('По ходу движения координата уменьшается.')
    expect(text).toContain('Когда первый велосипедист пройдёт в общей сложности 6 км, из пункта А в том же направлении')
    expect(generateStatementQuestion(lesson)).toBe('На какой отметке они впервые встретятся после второго старта?')
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'-18'})
    lesson.parameters.find(param => param.id === 'second-speed')!.value = '18'
    expect(generateStatement(lesson)).not.toContain('в том же направлении')
  })
})

describe('story from the stated departures', () => {
  it('distinguishes a heading against the current from travelling towards the raft', () => {
    const task = raftLesson()
    expect(generateStatement(task)).toContain('навстречу плоту выходит катер')
    task.parameters.find(p => p.id === 'boat-speed')!.value = '2'
    expect(generateStatement(task)).toContain('держит курс против течения')
    expect(generateStatement(task)).not.toContain('навстречу')
    task.parameters.find(p => p.id === 'boat-speed')!.value = '12'
    task.scene.landmarks[1].at = task.scene.actors[1].initial = '1/2'
    expect(generateStatement(task)).not.toContain('навстречу')
    expect(generateStatement(task)).toContain('после отправления плота')
  })

  it('orders departures by their stated time and reverses the river geography with the current', () => {
    const task = raftLesson()
    task.scene.actors.reverse()
    task.parameters.find(p => p.id === 'flow')!.value = '-3'
    expect(generateStatement(task)).toContain('выше пункта А по течению')
    task.scene.actors[0].stages[0].start = {kind:'time',minutes:'0'}
    task.scene.actors[1].stages[0].start = {kind:'time',minutes:'25'}
    const text = generateStatement(task)
    expect(text.indexOf('выходит катер')).toBeLessThan(text.indexOf('отправляется плот'))
    expect(text).toContain('Через 25 мин')
    expect(text).not.toContain('после отправления плота')
  })

  it('keeps two independently editable nonzero starting positions on the same distance scale', () => {
    const task = raftLesson()
    task.scene.landmarks[0].at = task.scene.actors[0].initial = '3'
    const linked = {version:1 as const, nodes:generatedStatementNodes(task)}
    const text = resolveStatement({lesson:task,statement:linked}).text
    expect(text).toContain('пункту А соответствует отметка 3 км, а пункту Б — 12 км')
    task.scene.landmarks[1].at = '16'
    expect(resolveStatement({lesson:task,statement:linked}).text).toContain('пункту Б — 16 км')
    expect(generateStatement(task)).toContain('в точке с координатой 12 км')
  })

  it('keeps a private coordinate unread even while composing the direction of travel', () => {
    const task = raftLesson()
    const param = {id:'private-start',label:'x',unit:'km',value:'37',given:false}
    task.parameters.push(param)
    task.scene.landmarks[1].at = task.scene.actors[1].initial = {param:param.id}
    Object.defineProperty(param,'value',{get(){throw Error('Illustration read')}})
    expect(generateStatement(task)).toContain('x км')
    expect(generateStatement(task)).not.toContain('навстречу')
  })

  it.each(['ru','en'] as const)('round-trips grammatical links and literal renames in %s', locale => withAppLocale(locale, () => {
    const lesson = structuredClone(displayLesson(raftLesson()))
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const doc = serializeLessonDocument({version:3,lesson,statement,notes:[]})
    expect(doc.version).toBe(11)
    expect(decodeLessonDocument(doc)).toEqual(doc)
    expect(() => decodeLessonDocument({...doc,version:10})).toThrow('version 11')
    const snap = createTaskSnapshot(doc)
    expect(snap.version).toBe(8)
    expect(() => decodeTaskSnapshot({...snap,version:7})).toThrow()
    const copy = openTaskCopy(snap)
    expect(copy.statement).toEqual(statement)
    expect(resolveStatement(copy).text).toBe(generateStatement(lesson))
    copy.lesson.scene.actors[1].name = 'rIVER {{0}} — Моя лодка'
    expect(resolveStatement(copy).text).toContain('rIVER {{0}} — Моя лодка')
    expect(resolveStatement(copy).text).not.toContain('a rIVER')
    const edited = {id:'authored',kind:'text' as const,text:'  q\n  '}
    copy.statement!.nodes.unshift(edited)
    expect(openTaskCopy(createTaskSnapshot(copy)).statement?.nodes[0]).toEqual(edited)
    const actor = {id:'a',kind:'reference',reference:{kind:'actor',actorId:'boat'}}
    expect(() => decodeLinkedStatement({version:1,nodes:[{...actor,form:'place'}]})).toThrow()
    expect(() => decodeLinkedStatement({version:1,nodes:[{...actor,form:'secret'}]})).toThrow()
  }))
})
