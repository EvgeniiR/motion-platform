import { describe, expect, it } from 'vitest'
import { lessonLinkUrl, withoutLessonLink } from '../app/lessonLinks'
import { catalog } from '../content/catalog'
import { builtinDocument } from '../content/taskbookMetadata'
import { resolveStatement } from '../content/statementBindings'
import { parseTaskLink } from '../taskbook/links'
import { isOriginalBuiltin, isOriginalBuiltinCondition, parseBuiltinLink } from './builtinLinks'

const origin = 'https://mathplatform.test'
const builtIn = catalog[0]
const token = 'A'.repeat(32)
const url = (query: string) => new URL(`/motion/${query}`, origin)

describe('lesson navigation', () => {
  it('links only to the original catalog ID on the same application origin', () => {
    const link = new URL(lessonLinkUrl('lesson', builtIn.id, origin))
    expect(link.origin).toBe(origin)
    expect(link.pathname).toBe(import.meta.env.BASE_URL)
    expect([...link.searchParams]).toEqual([['lesson', builtIn.id]])
    expect(parseBuiltinLink(link, catalog)).toEqual({kind:'found', lesson:builtIn})
    expect(parseTaskLink(link)).toBeUndefined()
  })

  it.each(['?lesson', '?lesson=not-in-the-catalog', `?lesson=${builtIn.id}&lesson=${builtIn.id}`])(
    'routes invalid built-in links to one library error (%s)', (query) => {
      expect(parseBuiltinLink(url(query), catalog)).toEqual({kind:'invalid'})
      expect(parseTaskLink(url(query))).toBeUndefined()
    },
  )

  it.each(['task', 'copy'] as const)('keeps %s links distinct from built-ins', (kind) => {
    const source = url(`?${kind}=${token}`)
    expect(parseBuiltinLink(source, catalog)).toBeUndefined()
    expect(parseTaskLink(source)).toEqual({kind, token})
    const mixed = url(`?${kind}=${token}&lesson=${builtIn.id}&mode=class#section`)
    expect(parseBuiltinLink(mixed, catalog)).toEqual({kind:'invalid'})
    expect(parseTaskLink(mixed)).toBeUndefined()
    expect(withoutLessonLink(mixed)).toBe('/motion/?mode=class#section')
  })

  it('continues rejecting conflicting snapshot selectors', () => {
    expect(parseTaskLink(url(`?task=${token}&copy=${token}`))).toBe('invalid')
    expect(parseTaskLink(url(`?copy=${token}&copy=${token}`))).toBe('invalid')
    expect(parseBuiltinLink(url(''), catalog)).toBeUndefined()
  })
})

it('distinguishes a pristine old catalog document from teacher changes', () => {
  const previous = { version:1 as const, lesson:structuredClone(builtIn), notes:[] }
  expect(isOriginalBuiltin(previous, catalog)).toBe(true)
  expect(isOriginalBuiltin({...previous, statementOverride:''}, catalog)).toBe(false)
  expect(isOriginalBuiltin({...previous, notes:[{id:'first', text:'My solution'}]}, catalog)).toBe(false)
  expect(isOriginalBuiltin({...previous, lesson:{...builtIn, title:'My lesson'}}, catalog)).toBe(false)
})

it('checks the whole catalogue condition and scene independently of notebook edits', () => {
  const lesson = catalog.find(item => item.id === 'fipi-mr2026-basic-20.3')!
  const original = builtinDocument(lesson)
  const withNotes = {...original, notes:[{id:'first',text:'My solution'}]}
  expect(isOriginalBuiltinCondition(withNotes, catalog)).toBe(true)
  expect(isOriginalBuiltin(withNotes, catalog)).toBe(false)

  const edited = structuredClone(withNotes)
  edited.lesson.scene.actors[1].stages[0].start = {kind:'time',minutes:'15'}
  expect(resolveStatement(edited).text).toContain('одновременно')
  expect(isOriginalBuiltinCondition(edited, catalog)).toBe(false)

  const rewritten = structuredClone(original)
  rewritten.statement!.nodes.unshift({id:'my-opening',kind:'text',text:'Мой  текст.'})
  expect(isOriginalBuiltinCondition(rewritten, catalog)).toBe(false)
  expect(isOriginalBuiltinCondition({...original, statementOverride:''}, catalog)).toBe(false)
  expect(isOriginalBuiltinCondition({...original, lesson:{...lesson,id:'copy-1-2-3-4'}}, catalog)).toBe(false)
  const automatic = builtinDocument(builtIn)
  expect(automatic.version).toBe(2)
  const linked = {...automatic, statement:{version:1 as const, nodes:[
    {id:'teacher-question',kind:'reference' as const,reference:{kind:'question' as const}},
  ]}}
  expect(isOriginalBuiltinCondition(linked, catalog)).toBe(false)
})
