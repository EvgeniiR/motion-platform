import { legacyExercises } from '../content/exercises/legacy'

const selectors = ['lesson', 'task', 'copy'] as const

type SelectionKind = (typeof selectors)[number]

export function readLessonLink(url: URL): { kind: SelectionKind; value?: string } | undefined {
  const entries = selectors.flatMap(kind => url.searchParams.getAll(kind).map(value => ({kind, value})))
  const first = entries[0]
  if (!first) return undefined
  // An ambiguous link has one owner. A built-in selector takes it to the local library.
  return entries.length === 1 ? first : {kind: first.kind}
}

export function lessonLinkUrl(kind: SelectionKind, value: string, origin: string): string {
  const url = new URL(import.meta.env.BASE_URL, origin)
  url.searchParams.set(kind, kind === 'lesson' ? legacyExercises.get(value)?.slug ?? value : value)
  return url.href
}

export function withoutLessonLink(url: URL): string {
  const remaining = new URL(url)
  selectors.forEach(key => remaining.searchParams.delete(key))
  return remaining.pathname + remaining.search + remaining.hash
}
