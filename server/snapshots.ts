import { randomBytes } from 'node:crypto'
import { decodeTaskSnapshot, type TaskSnapshot } from '../src/sharing/snapshot'
import type { MotionQueryable } from './database'

export type SnapshotKind = 'share' | 'publication'

interface SnapshotRow {
  token: string
  created_at: Date
}

interface SnapshotContentRow extends SnapshotRow {
  snapshot: unknown
  byline: string | null
}

interface SnapshotSummaryRow extends SnapshotRow {
  title: string
  byline: string | null
}

interface OwnerSnapshotRow extends SnapshotSummaryRow {
  kind: SnapshotKind
  active: boolean
}

export interface SnapshotReceipt {
  token: string
  createdAt: string
}

interface CreateSnapshot {
  requestId: string
  snapshot: TaskSnapshot
  byline: string | null
}

function receiptOf(row: SnapshotRow): SnapshotReceipt {
  return { token: row.token, createdAt: row.created_at.toISOString() }
}

function summaryOf(row: SnapshotSummaryRow) {
  return { ...receiptOf(row), title: row.title, byline: row.byline }
}

const snapshotPageSize = 50

function snapshotPage<Row extends SnapshotRow>(rows: Row[]) {
  const page = rows.slice(0, snapshotPageSize)
  return { page, nextCursor: rows.length > snapshotPageSize ? page[snapshotPageSize - 1].token : null }
}

export class MotionSnapshots {
  constructor(private readonly db: MotionQueryable) {}

  async create(owner: string, kind: SnapshotKind, input: CreateSnapshot): Promise<(SnapshotReceipt & { active: boolean }) | null> {
    const { requestId, byline } = input
    const payload = JSON.stringify(input.snapshot)
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const token = randomBytes(24).toString('base64url')
      const inserted = await this.db.query<SnapshotRow & { active: boolean }>(
        `insert into motion.snapshots (token, owner_id, kind, request_id, snapshot, byline)
         values ($1, $2, $3, $4, $5::jsonb, $6)
         on conflict do nothing
         returning token, created_at, active`,
        [token, owner, kind, requestId, payload, byline],
      )
      const created = inserted.rows[0]
      if (created) return { ...receiptOf(created), active: created.active }

      const existing = await this.db.query<SnapshotRow & { active: boolean; same_snapshot: boolean }>(
        `select token, created_at, active,
          kind = $3 and snapshot = $4::jsonb and byline is not distinct from $5::text as same_snapshot
         from motion.snapshots
         where owner_id = $1 and request_id = $2`,
        [owner, requestId, kind, payload, byline],
      )
      const row = existing.rows[0]
      if (row) return row.same_snapshot ? { ...receiptOf(row), active: row.active } : null

      // A token collision with another request leaves our request ID free.
    }
    throw new Error('Could not allocate a Motion snapshot token')
  }

  async get(kind: SnapshotKind, token: string) {
    const { rows } = await this.db.query<SnapshotContentRow>(
      `select token, snapshot, byline, created_at from motion.snapshots
       where token = $1 and kind = $2 and (active or kind = 'publication')`,
      [token, kind],
    )
    const row = rows[0]
    return row ? { ...receiptOf(row), snapshot: decodeTaskSnapshot(row.snapshot), byline: row.byline } : null
  }

  async listPublic(after: string, search: string) {
    const { rows } = await this.db.query<SnapshotSummaryRow>(
      `select token, snapshot -> 'lesson' ->> 'title' as title, byline, created_at
       from motion.snapshots
       where kind = 'publication' and active and token > $1
         and strpos(lower(snapshot -> 'lesson' ->> 'title'), lower($2)) > 0
       order by token limit $3`,
      [after, search, snapshotPageSize + 1],
    )
    const { page, nextCursor } = snapshotPage(rows)
    return { tasks: page.map(summaryOf), nextCursor }
  }

  async listOwner(owner: string, after: string) {
    const { rows } = await this.db.query<OwnerSnapshotRow>(
      `select token, kind, active, snapshot -> 'lesson' ->> 'title' as title, byline, created_at
       from motion.snapshots
       where owner_id = $1 and token > $2
       order by token limit $3`,
      [owner, after, snapshotPageSize + 1],
    )
    const { page, nextCursor } = snapshotPage(rows)
    return {
      snapshots: page.map((row) => ({ ...summaryOf(row), kind: row.kind, active: row.active })),
      nextCursor,
    }
  }

  async deactivate(owner: string, kind: SnapshotKind, token: string): Promise<boolean> {
    const changed = await this.db.query<SnapshotRow>(
      `update motion.snapshots
       set active = false
       where owner_id = $1 and kind = $2 and token = $3 and active
       returning token`,
      [owner, kind, token],
    )
    if (changed.rows[0]) return true

    const existing = await this.db.query(
      'select token from motion.snapshots where owner_id = $1 and kind = $2 and token = $3',
      [owner, kind, token],
    )
    return existing.rows.length > 0
  }
}
