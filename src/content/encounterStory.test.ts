import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { decodeLessonDocument, serializeLessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { catalog } from './catalog'
import { displayLesson } from './builtinLocale'
import { generatedStatementNodes, generateStatement } from './statement'
import { decodeLinkedStatement, resolveStatement } from './statementBindings'

const raftLesson = () => structuredClone(catalog.find(task => task.id === 'river-raft-meeting')!)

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
