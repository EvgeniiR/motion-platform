import type { MotionQueryable } from './database'
import { decodeLessonDocument, type LessonDocument } from '../src/library/storage'

export interface Revision {
  revision: number
  updatedAt: string
}

export interface DocumentRevision extends Revision {
  document: LessonDocument
}

export interface LessonEntry extends Revision {
  id: string
  title: string
}

type CurrentRevision = Revision & { deleted: boolean }
export type MutationResult<T> = { value: T } | { current: CurrentRevision | null }

interface RevisionRow {
  revision: number
  updated_at: Date
}

interface DocumentRow extends RevisionRow {
  document: unknown
}

interface LessonRow extends RevisionRow {
  document_key: string
  title: string
}

function revisionOf(row: RevisionRow): Revision {
  return { revision: row.revision, updatedAt: row.updated_at.toISOString() }
}

function revisionWithDocument(row: DocumentRow): DocumentRevision {
  return { ...revisionOf(row), document: decodeLessonDocument(row.document) }
}

function currentRevision(row: DocumentRow | undefined): CurrentRevision | null {
  return row ? { ...revisionOf(row), deleted: row.document === null } : null
}

export class MotionDocuments {
  constructor(private readonly db: MotionQueryable) {}

  async list(owner: string, after: string): Promise<{ lessons: LessonEntry[]; nextCursor: string | null }> {
    const pageSize = 100
    const { rows } = await this.db.query<LessonRow>(
      `select document_key, revision, updated_at, document -> 'lesson' ->> 'title' as title
       from motion.documents
       where owner_id = $1 and document_key <> 'draft' and document is not null
         and document_key > $2
       order by document_key
       limit $3`,
      [owner, after, pageSize + 1],
    )
    const lessons = rows.slice(0, pageSize).map((row) => ({
      id: row.document_key,
      title: row.title,
      ...revisionOf(row),
    }))
    const nextCursor = rows.length > pageSize ? lessons[pageSize - 1].id : null
    return { lessons, nextCursor }
  }

  async get(owner: string, key: string): Promise<DocumentRevision | null> {
    const { rows } = await this.db.query<DocumentRow>(
      `select revision, updated_at, document from motion.documents
       where owner_id = $1 and document_key = $2 and document is not null`,
      [owner, key],
    )
    const row = rows[0]
    return row ? revisionWithDocument(row) : null
  }

  async put(
    owner: string,
    key: string,
    expected: number | null,
    document: LessonDocument,
  ): Promise<MutationResult<DocumentRevision>> {
    const payload = JSON.stringify(document)
    const { rows } = expected === null
      ? await this.db.query<DocumentRow>(
        `insert into motion.documents (owner_id, document_key, revision, document)
         values ($1, $2, 1, $3::jsonb)
         on conflict (owner_id, document_key) do nothing
         returning revision, updated_at, document`,
        [owner, key, payload],
      )
      : await this.db.query<DocumentRow>(
        `update motion.documents
         set document = $3::jsonb, revision = revision + 1, updated_at = clock_timestamp()
         where owner_id = $1 and document_key = $2 and revision = $4 and document is not null
         returning revision, updated_at, document`,
        [owner, key, payload, expected],
      )

    if (rows[0]) return { value: revisionWithDocument(rows[0]) }

    const { rows: current } = await this.db.query<DocumentRow & { same_document: boolean | null }>(
      `select revision, updated_at, document, document = $3::jsonb as same_document
       from motion.documents where owner_id = $1 and document_key = $2`,
      [owner, key, payload],
    )
    const row = current[0]
    if (row?.same_document && row.revision === (expected ?? 0) + 1) {
      return { value: revisionWithDocument(row) }
    }
    return { current: currentRevision(row) }
  }

  async delete(owner: string, key: string, expected: number): Promise<MutationResult<Revision>> {
    const { rows } = await this.db.query<RevisionRow>(
      `update motion.documents
       set document = null, revision = revision + 1, updated_at = clock_timestamp()
       where owner_id = $1 and document_key = $2 and revision = $3 and document is not null
       returning revision, updated_at`,
      [owner, key, expected],
    )
    if (rows[0]) return { value: revisionOf(rows[0]) }

    const { rows: current } = await this.db.query<DocumentRow>(
      `select revision, updated_at, document from motion.documents
       where owner_id = $1 and document_key = $2`,
      [owner, key],
    )
    const row = current[0]
    if (row?.document === null && row.revision === expected + 1) {
      return { value: revisionOf(row) }
    }
    return { current: currentRevision(row) }
  }
}
