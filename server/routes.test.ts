import Fastify, { type FastifyInstance, type FastifyRequest, type InjectOptions } from 'fastify'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { migrateMotion, motionRoutes, type MotionDatabase } from './index'
import type { MotionQueryable } from './database'
import type { LessonDocument } from '../src/library/storage'

const publicOrigin = 'https://mathplatform.test'
const alice = '11111111-0000-4000-8000-000000000000'
const bob = '22222222-0000-4000-8000-000000000000'
const lessonId = '00000001-0000-4000-8000-000000000000'
const simultaneousLessonId = '00000002-0000-4000-8000-000000000000'
const deletedLessonId = '00000003-0000-4000-8000-000000000000'

let database: MotionDatabase
let engine: PGlite
let app: FastifyInstance

type Connection = Pick<PGlite, 'query' | 'exec'>

function bindConnection(connection: Connection): MotionQueryable {
  return {
    async query<Row extends object>(sql: string, parameters?: readonly unknown[]) {
      const result = await connection.query<Row>(sql, parameters && [...parameters])
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length }
    },
    async exec(sql) {
      await connection.exec(sql)
    },
  }
}

const fixtureCookies = [['session=alice-test', alice], ['session=bob-test', bob], ['session=alice-second', alice]] as const
const accountsByCookie = new Map<string, string>()
const checkedRequests = new WeakSet<FastifyRequest>()

class HostError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code)
  }
}

// This fixture models the existing host's verified cookie identity and account scope contract.
async function requireFixtureSession(request: FastifyRequest): Promise<string> {
  const user = accountsByCookie.get(request.headers.cookie ?? '')
  if (!user) throw new HostError(401, 'unauthenticated')
  const expected = request.headers['x-expected-account']
  if (expected === undefined) throw new HostError(428, 'account-scope-required')
  if (expected !== user) throw new HostError(409, 'account-mismatch')
  checkedRequests.add(request)
  return user
}

function lesson(title: string): LessonDocument {
  return {
    version: 1,
    lesson: {
      id: 'road-position', title, parameters: [],
      scene: {
        environment: 'road', unit: 'км', period: 'hour', extent: '30', duration: '60',
        landmarks: [],
        actors: [{
          id: 'one', name: 'Велосипедист', glyph: 'cyclist', color: '#116b64', initial: '0',
          stages: [{ id: 'start', start: { kind: 'time', minutes: '0' }, rate: '12' }],
        }],
      },
      question: { kind: 'position', actorId: 'one', minutes: '30' },
    },
    notes: [{ id: 'private', text: 'Личная запись', at: '15/2' }],
    statementOverride: 'Где будет велосипедист через полчаса?',
  }
}

function userHeaders(user: string) {
  return {
    cookie: user === alice ? 'session=alice-test' : 'session=bob-test',
    'x-expected-account': user,
    origin: publicOrigin,
  }
}

function request(method: InjectOptions['method'], path: string, options: Partial<InjectOptions> = {}) {
  return app.inject({ method, url: '/motion/api' + path, ...options })
}

function save(path: string, user: string, document: LessonDocument, revision?: number) {
  return request('PUT', path, {
    headers: {
      ...userHeaders(user),
      ...(revision === undefined ? { 'if-none-match': '*' } : { 'if-match': `"${revision}"` }),
    },
    payload: { document },
  })
}

beforeAll(async () => {
  engine = await PGlite.create()
  database = {
    ...bindConnection(engine),
    transaction: (run) => engine.transaction((connection) => run(bindConnection(connection))),
  }
  await database.exec(`
    create table public.users (id uuid primary key, doc_seq bigint not null);
    create table public.documents (owner_id uuid not null, payload text not null);
  `)
  await database.query('insert into public.users (id, doc_seq) values ($1, 9), ($2, 10)', [alice, bob])
  await database.query("insert into public.documents (owner_id, payload) values ($1, 'existing stereometry draft')", [alice])

  app = Fastify()
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HostError) {
      return reply.status(error.status).send({ error: { code: error.code } })
    }
    const failure = error as { statusCode?: number; code?: string }
    return reply.status(failure.statusCode ?? 500).send({ error: { code: failure.code ?? 'internal' } })
  })
  await app.register(motionRoutes, {
    prefix: '/motion/api',
    db: database,
    publicOrigin,
    requireStorageSession: requireFixtureSession,
    logout: {
      cookieName: 'session',
      async destroySession(request, reply) {
        if (!checkedRequests.has(request)) throw new Error('The logout request was not scoped')
        accountsByCookie.delete(request.headers.cookie ?? '')
        reply.header('Set-Cookie', ['session=; Max-Age=0; Path=/; HttpOnly', 'layout=wide; Path=/'])
      },
    },
  })
  await app.ready()
})

beforeEach(async () => {
  accountsByCookie.clear()
  for (const [cookie, account] of fixtureCookies) accountsByCookie.set(cookie, account)
  await database.exec('delete from motion.documents')
})

afterAll(async () => {
  await app?.close()
  await engine?.close()
})

test('runs retriable migrations in their own schema', async () => {
  await Promise.all([migrateMotion(database), migrateMotion(database)])
  expect((await database.query('select version from motion.schema_migrations')).rows).toEqual([{ version: 1 }])
  expect((await database.query('select payload from public.documents')).rows).toEqual([
    { payload: 'existing stereometry draft' },
  ])
})

test('discovers the plugin without a session and enforces host identity on private endpoints', async () => {
  const capability = await request('GET', '/capabilities')
  expect(capability.statusCode).toBe(200)
  expect(capability.headers['cache-control']).toBe('private, no-store')
  expect(capability.json()).toEqual({ privateLibrary: true, scopedLogout: true })

  expect((await request('GET', '/draft')).json()).toEqual({ error: { code: 'unauthenticated' } })
  const unscoped = await request('GET', '/lessons', { headers: { cookie: 'session=alice-test' } })
  expect(unscoped.statusCode).toBe(428)
  expect(unscoped.json()).toEqual({ error: { code: 'account-scope-required' } })
  const switched = await request('PUT', '/draft', {
    headers: { ...userHeaders(alice), 'x-expected-account': bob, 'if-none-match': '*' },
    payload: { document: lesson('Old tab') },
  })
  expect(switched.statusCode).toBe(409)
  expect(switched.json()).toEqual({ error: { code: 'account-mismatch' } })
})

test('checks mutation origin before reading a document', async () => {
  const path = '/lessons/' + lessonId
  const headers = { cookie: 'session=alice-test', 'x-expected-account': alice }
  for (const originHeaders of [{}, { origin: 'https://other.test', 'sec-fetch-site': 'same-origin' }]) {
    const response = await request('PUT', path, {
      headers: { ...headers, ...originHeaders, 'if-none-match': '*', 'content-type': 'application/json' },
      payload: 'invalid JSON',
    })
    expect(response.statusCode).toBe(403)
    expect(response.json().error.code).toBe('forbidden-origin')
  }
  const sameSite = await request('PUT', path, {
    headers: { ...headers, 'sec-fetch-site': 'same-origin', 'if-none-match': '*' },
    payload: { document: { version: 99 } },
  })
  expect(sameSite.statusCode).toBe(400)
  expect(sameSite.json().error.code).toBe('invalid-document')
})

test('keeps a draft per account independent from named lessons and stereometry', async () => {
  const first = await save('/draft', alice, lesson('Alice draft'))
  expect(first.statusCode).toBe(200)
  expect(first.headers.etag).toBe('"1"')
  const empty = await request('GET', '/draft', { headers: userHeaders(bob) })
  expect(empty.statusCode).toBe(404)
  expect((await save('/draft', bob, lesson('Bob draft'))).statusCode).toBe(200)
  const named = await save('/lessons/' + lessonId, alice, lesson('Alice saved lesson'))
  expect(named.statusCode).toBe(200)

  const aliceDraft = await request('GET', '/draft', { headers: userHeaders(alice) })
  expect(aliceDraft.headers['cache-control']).toBe('private, no-store')
  expect(aliceDraft.json().document).toMatchObject({
    lesson: { title: 'Alice draft' },
    statementOverride: 'Где будет велосипедист через полчаса?',
  })
  expect(JSON.stringify(aliceDraft.json().document)).toContain('Личная запись')
  const bobDraft = await request('GET', '/draft', { headers: userHeaders(bob) })
  expect(bobDraft.json().document.lesson.title).toBe('Bob draft')

  const aliceList = await request('GET', '/lessons', { headers: userHeaders(alice) })
  expect(aliceList.json()).toEqual({
    lessons: [{ id: lessonId, title: 'Alice saved lesson', revision: 1, updatedAt: named.json().updatedAt }],
    nextCursor: null,
  })
  const bobList = await request('GET', '/lessons', { headers: userHeaders(bob) })
  expect(bobList.json()).toEqual({ lessons: [], nextCursor: null })
  const crossRead = await request('GET', '/lessons/' + lessonId, { headers: userHeaders(bob) })
  expect(crossRead.statusCode).toBe(404)
  const crossWrite = await save('/lessons/' + lessonId, bob, lesson('Different account'), 1)
  expect(crossWrite.statusCode).toBe(409)
  expect(crossWrite.json().current).toBeNull()
  const counters = await database.query('select doc_seq from public.users order by id')
  expect(counters.rows.map(({ doc_seq }) => Number(doc_seq))).toEqual([9, 10])
})

test('replays the just-applied write and refuses older revisions', async () => {
  const sameDocument = lesson('Bob draft')
  const created = await save('/draft', bob, sameDocument)
  expect(created.statusCode).toBe(200)
  const createdReplay = await save('/draft', bob, sameDocument)
  expect(createdReplay.statusCode).toBe(200)
  expect(createdReplay.json()).toEqual(created.json())

  const updated = await save('/draft', bob, lesson('Revised on this device'), 1)
  const updatedReplay = await save('/draft', bob, lesson('Revised on this device'), 1)
  expect(updatedReplay.json()).toEqual(updated.json())
  expect(updatedReplay.headers.etag).toBe('"2"')

  const conflict = await save('/draft', bob, lesson('Revised elsewhere'), 1)
  expect(conflict.statusCode).toBe(409)
  expect(conflict.json()).toMatchObject({
    error: { code: 'conflict' },
    current: { revision: 2, deleted: false },
  })
  expect(conflict.json().current).not.toHaveProperty('document')

  expect((await save('/draft', bob, lesson('New revision'), 2)).json().revision).toBe(3)
  expect((await save('/draft', bob, lesson('Revised on this device'), 1)).statusCode).toBe(409)
  expect((await save('/draft', bob, sameDocument)).statusCode).toBe(409)
})

test('lets only one concurrent revision win', async () => {
  const path = '/lessons/' + simultaneousLessonId
  expect((await save(path, alice, lesson('Baseline'))).statusCode).toBe(200)
  const responses = await Promise.all([
    save(path, alice, lesson('First device'), 1),
    save(path, alice, lesson('Second device'), 1),
  ])
  expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409])
  const winner = responses.find((response) => response.statusCode === 200)
  const current = await request('GET', path, { headers: userHeaders(alice) })
  expect(current.json()).toEqual(winner?.json())
  expect(current.json().revision).toBe(2)
})

test('deletes with a revision, replays the deletion, and rejects a delayed creation', async () => {
  const path = '/lessons/' + deletedLessonId
  expect((await save(path, alice, lesson('Keep until confirmed'))).statusCode).toBe(200)
  const mismatched = await request('DELETE', path, { headers: { ...userHeaders(alice), 'if-match': '"2"' } })
  expect(mismatched.statusCode).toBe(409)
  expect(mismatched.json().current).toMatchObject({ revision: 1, deleted: false })
  const deletionHeaders = { ...userHeaders(alice), 'if-match': '"1"' }
  const deletion = await request('DELETE', path, { headers: deletionHeaders })
  const replay = await request('DELETE', path, { headers: deletionHeaders })
  expect(deletion.statusCode).toBe(200)
  expect(replay.json()).toEqual(deletion.json())
  expect(replay.headers.etag).toBe('"2"')
  expect((await request('GET', path, { headers: userHeaders(alice) })).statusCode).toBe(404)
  expect((await request('GET', '/lessons', { headers: userHeaders(alice) })).json().lessons).toEqual([])

  const lateCreation = await save(path, alice, lesson('Keep until confirmed'))
  expect(lateCreation.statusCode).toBe(409)
  expect(lateCreation.json().current).toMatchObject({ revision: 2, deleted: true })
  expect((await database.query('select document from motion.documents where document_key = $1', [deletedLessonId])).rows)
    .toEqual([{ document: null }])
})

test('validates conditional writes and lesson IDs', async () => {
  const path = '/lessons/' + lessonId
  const payload = { document: lesson('Validation sample') }
  const missing = await request('PUT', path, { headers: userHeaders(alice), payload })
  expect(missing.statusCode).toBe(428)
  expect(missing.json().error.code).toBe('missing-precondition')
  const malformed = await request('PUT', path, {
    headers: { ...userHeaders(alice), 'if-match': 'W/"1"', 'if-none-match': '*' },
    payload,
  })
  expect(malformed.statusCode).toBe(400)
  expect(malformed.json().error.code).toBe('invalid-precondition')
  expect((await request('GET', '/lessons/' + lessonId + '%0A', { headers: userHeaders(alice) })).statusCode).toBe(400)
})

test('pages the private library by stable ID without draft or deleted records', async () => {
  await database.query(`
    insert into motion.documents (owner_id, document_key, revision, document)
    select $1, '33333333-0000-4000-8000-' || lpad(n::text, 12, '0'), 1, $2::jsonb
    from generate_series(1, 101) as n
  `, [bob, JSON.stringify(lesson('Catalog entry'))])

  const first = (await request('GET', '/lessons', { headers: userHeaders(bob) })).json()
  expect(first.lessons).toHaveLength(100)
  expect(first.nextCursor).toBe(first.lessons.at(-1).id)
  const last = (await request('GET', '/lessons?after=' + first.nextCursor, { headers: userHeaders(bob) })).json()
  expect(last.lessons.map(({ id }: { id: string }) => id)).toEqual(['33333333-0000-4000-8000-000000000101'])
  expect(last.nextCursor).toBeNull()
})

test('preserves the draft when a replacement exceeds the body limit or cannot be stored', async () => {
  const original = await save('/draft', alice, lesson('Keep this draft'))
  expect(original.statusCode).toBe(200)
  const tooLong = lesson('New title')
  tooLong.statementOverride = 'x'.repeat(1_048_576)
  const oversized = await save('/draft', alice, tooLong, 1)
  expect(oversized.statusCode).toBe(413)
  for (const invalidText of ['Embedded\0null', 'Unpaired\ud800surrogate']) {
    const broken = await save('/draft', alice, lesson(invalidText), 1)
    expect(broken.statusCode).toBe(400)
    expect(broken.json().error.code).toBe('invalid-document')
  }
  expect((await request('GET', '/draft', { headers: userHeaders(alice) })).json()).toEqual(original.json())
})

test('only revokes the session on a same-origin logout for the expected account', async () => {
  const wrongOrigin = await request('POST', '/logout', {
    headers: { ...userHeaders(alice), origin: 'https://other.test' },
  })
  expect(wrongOrigin.statusCode).toBe(403)
  const switched = await request('POST', '/logout', {
    headers: { ...userHeaders(bob), 'x-expected-account': alice },
  })
  expect(switched.statusCode).toBe(409)
  expect(switched.json().error.code).toBe('account-mismatch')
  expect(switched.headers['set-cookie']).toBeUndefined()
  expect((await request('GET', '/lessons', { headers: userHeaders(bob) })).statusCode).toBe(200)

  const signedOut = await request('POST', '/logout', { headers: userHeaders(alice) })
  expect(signedOut.statusCode).toBe(204)
  expect(signedOut.body).toBe('')
  expect([signedOut.headers['set-cookie']].flat()).toEqual(['layout=wide; Path=/'])
  expect((await request('GET', '/lessons', { headers: userHeaders(alice) })).statusCode).toBe(401)
  expect((await request('GET', '/lessons', {
    headers: { ...userHeaders(alice), cookie: 'session=alice-second' },
  })).statusCode).toBe(200)
})

test('a library-only host advertises only the private library', async () => {
  const storageHost = Fastify()
  try {
    await storageHost.register(motionRoutes, {
      prefix: '/motion/api',
      db: database,
      publicOrigin,
      requireStorageSession: requireFixtureSession,
    })
    const capability = await storageHost.inject('/motion/api/capabilities')
    expect(capability.json()).toEqual({ privateLibrary: true })
    const logout = await storageHost.inject({
      method: 'POST', url: '/motion/api/logout', headers: userHeaders(alice),
    })
    expect(logout.statusCode).toBe(404)
  } finally {
    await storageHost.close()
  }
})
