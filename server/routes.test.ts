import Fastify, { type FastifyInstance, type FastifyRequest, type InjectOptions } from 'fastify'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { migrateMotion, motionRoutes, type MotionDatabase } from './index'
import type { MotionQueryable } from './database'
import type { LessonDocument } from '../src/library/storage'
import { defaultVariantSettings, newVariantSet, removeVariant, variantBasis } from '../src/variants/model'
import { createTaskSnapshot, openTaskCopy, type TaskSnapshot } from '../src/sharing/snapshot'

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
  await database.exec('delete from motion.snapshots; delete from motion.documents')
})

afterAll(async () => {
  await app?.close()
  await engine?.close()
})

test('runs retriable migrations in their own schema', async () => {
  await Promise.all([migrateMotion(database), migrateMotion(database)])
  expect((await database.query('select version from motion.schema_migrations')).rows).toEqual([{ version: 1 }, { version: 2 }])
  expect((await database.query('select payload from public.documents')).rows).toEqual([
    { payload: 'existing stereometry draft' },
  ])
})

test('migrates an owned schema without database-wide CREATE and can reopen it', async () => {
  const limited = await PGlite.create()
  const isolated = {
    ...bindConnection(limited),
    transaction: <T>(run: (connection: MotionQueryable) => Promise<T>) =>
      limited.transaction((connection) => run(bindConnection(connection))),
  }
  try {
    await limited.exec(`
      create table public.users (id uuid primary key);
      create role mathplatform_motion;
      create schema motion authorization mathplatform_motion;
      grant references (id) on public.users to mathplatform_motion;
      set role mathplatform_motion;
    `)
    await expect(limited.exec('create schema other_subject')).rejects.toMatchObject({ code: '42501' })
    await migrateMotion(isolated)
    await migrateMotion(isolated)
    expect((await isolated.query('select version from motion.schema_migrations order by version')).rows)
      .toEqual([{ version: 1 }, { version: 2 }])
    await expect(limited.query('select id from public.users')).rejects.toMatchObject({ code: '42501' })
  } finally {
    await limited.close()
  }
})

test('discovers the plugin without a session and enforces host identity on private endpoints', async () => {
  const capability = await request('GET', '/capabilities')
  expect(capability.statusCode).toBe(200)
  expect(capability.headers['cache-control']).toBe('private, no-store')
  expect(capability.json()).toEqual({ privateLibrary: true, scopedLogout: true, snapshots: true, taskbook: true })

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

test('selects Motion error language independently for guest and account requests', async () => {
  const [guestEn, guestRu, accountRu, legacy] = await Promise.all([
    request('GET', '/shares/invalid-token', { headers: { 'accept-language': 'en' } }),
    request('GET', '/shares/invalid-token', { headers: { 'accept-language': 'fr, en;q=0.3, ru-RU;q=0.9' } }),
    request('GET', '/draft', { headers: { ...userHeaders(alice), 'accept-language': 'ru' } }),
    request('GET', '/draft', { headers: userHeaders(alice) }),
  ])
  for (const response of [guestEn, guestRu, accountRu, legacy]) {
    expect(response.statusCode).toBe(404)
    expect(response.headers.vary).toBe('Accept-Language')
    expect(response.json().error.code).toBe('not-found')
  }
  expect(guestEn.headers['content-language']).toBe('en')
  expect(guestEn.json().error.message).toBe('This link is unavailable.')
  expect(guestRu.headers['content-language']).toBe('ru')
  expect(guestRu.json().error.message).toBe('Эта ссылка недоступна.')
  expect(accountRu.json().error.message).toBe('Урок не найден.')
  expect(legacy.json().error.message).toBe('The lesson was not found.')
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

test('a host without logout advertises its storage and publishing capabilities', async () => {
  const storageHost = Fastify()
  try {
    await storageHost.register(motionRoutes, {
      prefix: '/motion/api',
      db: database,
      publicOrigin,
      requireStorageSession: requireFixtureSession,
    })
    const capability = await storageHost.inject('/motion/api/capabilities')
    expect(capability.json()).toEqual({ privateLibrary: true, snapshots: true, taskbook: true })
    const logout = await storageHost.inject({
      method: 'POST', url: '/motion/api/logout', headers: userHeaders(alice),
    })
    expect(logout.statusCode).toBe(404)
  } finally {
    await storageHost.close()
  }
})

function requestId(number: number) {
  return '40000000-0000-4000-8000-' + String(number).padStart(12, '0')
}

function snapshot(title: string): TaskSnapshot {
  return createTaskSnapshot(lesson(title))
}

function postSnapshot(path: '/shares' | '/publications', owner: string, id: string, document: TaskSnapshot, byline?: string) {
  return request('POST', path, {
    headers: userHeaders(owner),
    payload: { requestId: id, snapshot: document, ...(byline === undefined ? {} : { byline }) },
  })
}

test('publishing migrates a private-store database without losing its draft', async () => {
  const saved = await save('/draft', alice, lesson('Saved before taskbook'))
  expect(saved.statusCode).toBe(200)
  await database.exec(`
    drop table motion.snapshots;
    drop function motion.keep_snapshot_content();
    delete from motion.schema_migrations where version = 2;
  `)
  await migrateMotion(database)
  expect((await request('GET', '/draft', { headers: userHeaders(alice) })).json()).toEqual(saved.json())
  expect((await database.query('select version from motion.schema_migrations order by version')).rows)
    .toEqual([{ version: 1 }, { version: 2 }])
})

test('publishing requires the same scoped account and origin as private writes', async () => {
  const payload = { requestId: requestId(101), snapshot: snapshot('Scoped public task') }
  const noSession = await request('POST', '/publications', { headers: { origin: publicOrigin }, payload })
  expect(noSession.statusCode).toBe(401)
  const foreignOrigin = await request('POST', '/shares', {
    headers: { ...userHeaders(alice), origin: 'https://another.test' },
    payload,
  })
  expect(foreignOrigin.statusCode).toBe(403)
  const mismatch = await request('POST', '/publications', {
    headers: { ...userHeaders(bob), 'x-expected-account': alice },
    payload,
  })
  expect(mismatch.statusCode).toBe(409)
  expect(mismatch.json().error.code).toBe('account-mismatch')
  expect((await request('GET', '/my-snapshots')).statusCode).toBe(401)
  expect((await request('GET', '/taskbook')).json()).toEqual({ tasks: [], nextCursor: null })
})

test('guest reads use public snapshots and the taskbook lists only explicit publications', async () => {
  await save('/draft', alice, lesson('Private draft'))
  await save('/lessons/' + lessonId, alice, lesson('Private named lesson'))
  const linked = await postSnapshot('/shares', alice, requestId(102), snapshot('Unlisted vector lesson'))
  const listed = await postSnapshot('/publications', alice, requestId(103), snapshot('Круговое движение'), '  Ms. Reader  ')
  expect(linked.statusCode).toBe(200)
  expect(listed.statusCode).toBe(200)
  const { active: shareActive, ...share } = linked.json()
  const { active: publicationActive, ...publication } = listed.json()
  expect(shareActive).toBe(true)
  expect(publicationActive).toBe(true)
  expect(share.token).toMatch(/^[A-Za-z0-9_-]{32}$/)
  expect(publication.token).toMatch(/^[A-Za-z0-9_-]{32}$/)
  expect(publication.token).not.toBe(share.token)
  expect(await request('GET', '/publications/' + share.token)).toHaveProperty('statusCode', 404)
  expect(await request('GET', '/shares/' + publication.token)).toHaveProperty('statusCode', 404)

  const guest = await request('GET', '/shares/' + share.token)
  expect(guest.statusCode).toBe(200)
  expect(guest.headers['cache-control']).toBe('private, no-store')
  expect(guest.json()).toEqual({ ...share, snapshot: snapshot('Unlisted vector lesson'), byline: null })
  expect(guest.json().snapshot).not.toHaveProperty('notes')
  expect(guest.json().snapshot.lesson.id).toBe('shared-task')
  const publicContent = await request('GET', '/publications/' + publication.token)
  expect(publicContent.json()).toEqual({ ...publication, snapshot: snapshot('Круговое движение'), byline: 'Ms. Reader' })
  expect((await request('GET', '/taskbook?q=' + encodeURIComponent('ДВИЖЕНИЕ'))).json()).toEqual({
    tasks: [{ ...publication, title: 'Круговое движение', byline: 'Ms. Reader' }],
    nextCursor: null,
  })
  expect((await request('GET', '/taskbook?q=%25')).json().tasks).toEqual([])

  const ownerRows = (await request('GET', '/my-snapshots', { headers: userHeaders(alice) })).json().snapshots
  expect(ownerRows).toEqual(expect.arrayContaining([
    { ...publication, kind: 'publication', active: true, title: 'Круговое движение', byline: 'Ms. Reader' },
    { ...share, kind: 'share', active: true, title: 'Unlisted vector lesson', byline: null },
  ]))
  expect((await request('GET', '/my-snapshots', { headers: userHeaders(bob) })).json()).toEqual({
    snapshots: [], nextCursor: null,
  })
})

test('retries the same creation once and detects changed request IDs and bylines', async () => {
  const document = snapshot('Discovery and retry')
  const id = requestId(104)
  const [first, retry] = await Promise.all([
    postSnapshot('/publications', alice, id, document, 'Independent byline'),
    postSnapshot('/publications', alice, id, document, 'Independent byline'),
  ])
  expect(first.statusCode).toBe(200)
  expect(retry.statusCode).toBe(200)
  expect(retry.json()).toEqual(first.json())
  for (const attempt of [
    postSnapshot('/shares', alice, id, document),
    postSnapshot('/publications', alice, id, snapshot('Different title'), 'Independent byline'),
    postSnapshot('/publications', alice, id, document, 'A changed byline'),
  ]) {
    const conflict = await attempt
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json()).toMatchObject({ error: { code: 'request-id-conflict' } })
  }
  const otherAccount = await postSnapshot('/shares', bob, id, document)
  expect(otherAccount.statusCode).toBe(200)
  expect(otherAccount.json().token).not.toBe(first.json().token)
  expect((await request('GET', '/taskbook')).json().tasks).toHaveLength(1)
})

test('unlists only the owner publication and preserves the immutable direct link and local copies', async () => {
  const original = lesson('Seasonal public task')
  expect((await save('/lessons/' + lessonId, alice, original)).statusCode).toBe(200)
  const approvedSnapshot = createTaskSnapshot(original, { includeNotes: true })
  const post = await postSnapshot('/publications', alice, requestId(105), approvedSnapshot)
  expect(post.statusCode).toBe(200)
  const path = '/publications/' + post.json().token
  const firstGuest = await request('GET', path)
  expect(firstGuest.statusCode).toBe(200)
  const openedCopy = openTaskCopy(firstGuest.json().snapshot)
  expect(openedCopy.lesson.id).not.toBe(original.lesson.id)
  expect(JSON.stringify(openedCopy.notes)).toContain('Личная запись')
  expect(JSON.stringify(firstGuest.json().snapshot.notes)).not.toContain('"at"')
  expect((await request('GET', '/taskbook?q=seasonal')).json().tasks).toHaveLength(1)

  const wrongOwner = await request('DELETE', path, { headers: userHeaders(bob) })
  expect(wrongOwner.statusCode).toBe(404)
  const wrongPath = await request('DELETE', '/shares/' + post.json().token, { headers: userHeaders(alice) })
  expect(wrongPath.statusCode).toBe(404)
  expect((await request('GET', '/taskbook')).json().tasks).toHaveLength(1)
  const firstDelete = await request('DELETE', path, { headers: userHeaders(alice) })
  const repeatedDelete = await request('DELETE', path, { headers: userHeaders(alice) })
  expect(firstDelete.statusCode).toBe(204)
  expect(repeatedDelete.statusCode).toBe(204)
  expect((await request('GET', '/taskbook')).json()).toEqual({ tasks: [], nextCursor: null })
  expect((await request('GET', '/taskbook?q=seasonal')).json().tasks).toEqual([])

  const updated = await save('/lessons/' + lessonId, alice, lesson('Private title changed'), 1)
  expect(updated.statusCode).toBe(200)
  expect((await request('DELETE', '/lessons/' + lessonId, {
    headers: { ...userHeaders(alice), 'if-match': '"2"' },
  })).statusCode).toBe(200)
  await expect(database.query('update motion.snapshots set byline = $1 where token = $2', ['new', post.json().token]))
    .rejects.toThrow('immutable')
  const afterGuest = await request('GET', path)
  expect(afterGuest.statusCode).toBe(200)
  expect(afterGuest.json()).toEqual(firstGuest.json())
  expect(openedCopy.lesson.title).toBe(original.lesson.title)
  const records = (await request('GET', '/my-snapshots', { headers: userHeaders(alice) })).json()
  expect(records.snapshots).toMatchObject([{ kind: 'publication', active: false }])
  expect((await postSnapshot('/publications', alice, requestId(105), approvedSnapshot)).json()).toEqual({ ...post.json(), active: false })
  expect((await request('GET', '/taskbook')).json().tasks).toEqual([])
})

test('revokes the owner share and retains retries without reactivating guest access', async () => {
  const outgoing = snapshot('Link copy')
  const requestKey = requestId(106)
  const post = await postSnapshot('/shares', alice, requestKey, outgoing)
  const path = '/shares/' + post.json().token
  expect((await request('DELETE', path, { headers: userHeaders(bob) })).statusCode).toBe(404)
  expect((await request('GET', path)).statusCode).toBe(200)
  expect((await request('DELETE', path, { headers: userHeaders(alice) })).statusCode).toBe(204)
  expect((await request('DELETE', path, { headers: userHeaders(alice) })).statusCode).toBe(204)
  const replay = await postSnapshot('/shares', alice, requestKey, outgoing)
  expect(replay.json()).toEqual({ ...post.json(), active: false })
  const guest = await request('GET', path)
  expect(guest.statusCode).toBe(404)
  expect(guest.json()).toMatchObject({ error: { code: 'not-found' } })
  const owner = await request('GET', '/my-snapshots', { headers: userHeaders(alice) })
  expect(owner.json().snapshots).toMatchObject([{ kind: 'share', active: false }])
})

test('rejects private nested snapshot data and storage metadata without echoing them', async () => {
  const intact = snapshot('Safe projection')
  const privateMetadata = 'teacher-private-data-987'
  const injected = structuredClone(intact)
  Object.assign(injected.lesson.scene.actors[0], { privateMetadata })
  const unsafePayloads = [
    { requestId: requestId(107), snapshot: injected },
    { requestId: requestId(107), snapshot: intact, privateMetadata },
  ]
  for (const payload of unsafePayloads) {
    const refused = await request('POST', '/publications', { headers: userHeaders(alice), payload })
    expect(refused.statusCode).toBe(400)
    expect(refused.json()).toMatchObject({ error: { code: 'invalid-snapshot' } })
    expect(refused.body).not.toContain(privateMetadata)
  }
  const byline = await postSnapshot('/shares', alice, requestId(107), intact, 'Public Name')
  expect(byline.statusCode).toBe(400)
  expect(byline.json().error.code).toBe('invalid-byline')
  const titleTooLong = await postSnapshot('/publications', alice, requestId(107), snapshot('🎓'.repeat(161)))
  expect(titleTooLong.statusCode).toBe(400)
  expect(titleTooLong.json().error.code).toBe('invalid-title')
  const title = 'Public taskbook entry'
  expect((await postSnapshot('/publications', alice, requestId(107), snapshot(title))).statusCode).toBe(200)
  expect((await request('GET', '/taskbook')).json().tasks).toMatchObject([{ title, byline: null }])
})

test('pages taskbook results and removes account-owned snapshots when the host deletes an account', async () => {
  const retiredOwner = '77777777-0000-4000-8000-000000000000'
  await database.query('insert into public.users (id, doc_seq) values ($1, 0)', [retiredOwner])
  await database.query(`
    insert into motion.snapshots (token, owner_id, kind, request_id, snapshot)
    select lpad(n::text, 32, '0'), $1, 'publication',
           ('40000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, $2::jsonb
    from generate_series(1, 51) as n
  `, [retiredOwner, JSON.stringify(snapshot('Paged original'))])
  const firstPage = (await request('GET', '/taskbook')).json()
  expect(firstPage.tasks).toHaveLength(50)
  expect(firstPage.nextCursor).toBe(firstPage.tasks.at(-1).token)
  const secondPage = (await request('GET', '/taskbook?after=' + firstPage.nextCursor)).json()
  expect(secondPage.tasks).toHaveLength(1)
  expect(secondPage.nextCursor).toBeNull()
  const direct = '/publications/' + secondPage.tasks[0].token
  expect((await request('GET', direct)).statusCode).toBe(200)

  await database.query('delete from public.users where id = $1', [retiredOwner])
  expect((await request('GET', direct)).statusCode).toBe(404)
  expect((await request('GET', '/taskbook')).json()).toEqual({ tasks: [], nextCursor: null })
})

test('redacts unlisted bearer tokens and owner cursors from Fastify request logs', async () => {
  const lines: string[] = []
  const loggingHost = Fastify({
    logger: { stream: { write(line: string) { lines.push(line) } } },
  })
  try {
    await loggingHost.register(motionRoutes, {
      prefix: '/motion/api',
      db: database,
      publicOrigin,
      requireStorageSession: requireFixtureSession,
    })
    const created = await postSnapshot('/shares', alice, requestId(108), snapshot('Unlisted test'))
    expect(created.statusCode).toBe(200)
    const token = created.json().token
    const url = '/motion/api/shares/' + token
    expect((await loggingHost.inject({ url })).statusCode).toBe(200)
    expect((await loggingHost.inject({
      url: '/motion/api/my-snapshots?after=' + token, headers: userHeaders(alice),
    })).statusCode).toBe(200)
    expect((await loggingHost.inject({ method: 'DELETE', url, headers: userHeaders(alice) })).statusCode).toBe(204)
    const logs = lines.join('\n')
    expect(logs).not.toContain(token)
    expect(logs).toContain('/motion/api/shares/:token')
    expect(logs).toContain('/motion/api/my-snapshots')
  } finally {
    await loggingHost.close()
  }
})

test('preserves linked statements in cloud documents and public links', async () => {
  const source = lesson('Linked statement');
  const { statementOverride, ...base } = source;
  expect(statementOverride).toBeTypeOf('string');
  const linked: LessonDocument = {
    ...base, version: 3,
    statement: {
      version: 1,
      nodes: [
        { id: 'sentence', kind: 'text', text: '  Участник: ' },
        { id: 'actor', kind: 'reference', reference: { kind: 'actor', actorId: 'one' } },
        { id: 'break', kind: 'text', text: '\n ' },
      ],
    },
  };
  const saved = await save('/draft', alice, linked);
  expect(saved.statusCode).toBe(200);
  expect(saved.json().document).toMatchObject({ version: 3, statement: linked.statement });
  const load = await request('GET', '/draft', { headers: userHeaders(alice) });
  expect(load.json()).toEqual(saved.json());
  const invalidLegacy = await save('/draft', alice, { ...linked, version: 2 }, 1);
  expect(invalidLegacy.statusCode).toBe(400);
  expect((await request('GET', '/draft', { headers: userHeaders(alice) })).json()).toEqual(saved.json());

  const publicCopy = createTaskSnapshot(linked);
  const created = await postSnapshot('/shares', alice, requestId(120), publicCopy);
  expect(created.statusCode).toBe(200);
  const link = '/shares/' + created.json().token;
  const guest = await request('GET', link);
  expect(guest.json().snapshot).toEqual(publicCopy);
  expect(openTaskCopy(guest.json().snapshot)).toMatchObject({ version: 3, statement: linked.statement });

  expect((await save('/draft', alice, lesson('Plain replacement'), 1)).statusCode).toBe(200);
  expect((await request('GET', link)).json()).toEqual(guest.json());
});

test('saves grammatical links with their minimum private and public versions', async () => {
  const {statementOverride, ...base} = lesson('Editable names')
  const document: LessonDocument = {
    ...base, version:11, statement:{version:1, nodes:[
      {id:'literal', kind:'text', text:statementOverride!},
      {id:'actor', kind:'reference', reference:{kind:'actor',actorId:'one'}, form:'subject'},
    ]},
  }
  const saved = await save('/draft',alice,document)
  expect(saved.statusCode).toBe(200)
  expect((await request('GET','/draft',{headers:userHeaders(alice)})).json().document).toEqual(document)
  expect((await save('/draft',alice,{...document,version:10},1)).statusCode).toBe(400)
  const snapshot = createTaskSnapshot(document)
  expect(snapshot.version).toBe(8)
  expect((await postSnapshot('/shares',alice,requestId(127),{...snapshot,version:7})).statusCode).toBe(400)
  const created = await postSnapshot('/shares',alice,requestId(128),snapshot)
  expect(created.statusCode).toBe(200)
  const guest = await request('GET','/shares/' + created.json().token)
  expect(guest.json().snapshot).toEqual(snapshot)
  expect(openTaskCopy(guest.json().snapshot).statement).toEqual(document.statement)
})

test('keeps problem variants in private drafts and named lessons across revisions and hides them from guest snapshots', async () => {
  const base: LessonDocument = { ...lesson('Prepared class set'), version: 2 }
  const classVariants = removeVariant(newVariantSet(variantBasis(base), { ...defaultVariantSettings, print: 'both', decimals: true }, [
    { values: { 'stage:rate': '15' }, source: 'generated' },
    { values: { 'stage:rate': '17/3' }, source: 'teacher' },
  ]), 0)
  const document: LessonDocument = { ...base, version: 7, classVariants }
  const namedPath = '/lessons/' + lessonId
  for (const address of ['/draft', namedPath]) {
    const saved = await save(address, alice, document)
    expect(saved.statusCode).toBe(200)
    expect(saved.json().document).toEqual(document)
    expect((await save(address, alice, document)).json()).toEqual(saved.json())
    expect((await request('GET', address, { headers: userHeaders(alice) })).json()).toEqual(saved.json())
    expect((await request('GET', address, { headers: userHeaders(bob) })).statusCode).toBe(404)
    const malformed = { ...document, classVariants: { ...classVariants, count: 41 } }
    expect((await save(address, alice, malformed, 1)).statusCode).toBe(400)
    expect((await request('GET', address, { headers: userHeaders(alice) })).json()).toEqual(saved.json())
  }

  const unchanged = JSON.stringify(createTaskSnapshot(base))
  const snapshot = createTaskSnapshot(document)
  expect(JSON.stringify(snapshot)).toBe(unchanged)
  for (const [address, path, id] of [
    ['/shares', '/shares/', 141],
    ['/publications', '/publications/', 142],
  ] as const) {
    const created = await postSnapshot(address, alice, requestId(id), snapshot)
    expect(created.statusCode).toBe(200)
    const guest = await request('GET', path + created.json().token)
    expect(guest.statusCode).toBe(200)
    expect(guest.json().snapshot).toEqual(snapshot)
    const detached = openTaskCopy(guest.json().snapshot)
    expect(detached.notes).toEqual([])
    expect(Object.hasOwn(detached, 'classVariants')).toBe(false)
  }
})
