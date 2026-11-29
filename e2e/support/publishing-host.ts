import { PGlite } from '@electric-sql/pglite'
import Fastify, { type FastifyRequest } from 'fastify'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import { motionRoutes, type MotionDatabase, type MotionQueryable } from '../../server/index'

const hostname = '127.0.0.1'
const cookieName = 'publishing_demo_session'

export const teacher = { uid: '11111111-0000-4000-8000-000000000000', email: 'teacher@example.test' }
export const colleague = { uid: '22222222-0000-4000-8000-000000000000', email: 'colleague@example.test' }
export const demoPassword = 'motion-classroom-demo'

function bind(connection: Pick<PGlite, 'query' | 'exec'>): MotionQueryable {
  return {
    async query<Row extends object>(sql: string, parameters?: readonly unknown[]) {
      const result = await connection.query<Row>(sql, parameters && [...parameters])
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length }
    },
    async exec(sql: string) {
      await connection.exec(sql)
    },
  }
}

class SessionError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code)
  }
}

const mediaTypes: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
}

async function readFrontend(buildDirectory: string) {
  const index = await readFile(join(buildDirectory, 'index.html'), 'utf8')
  const files = await readdir(join(buildDirectory, 'assets'), { withFileTypes: true })
  const assets = new Map(await Promise.all(files.filter(file => file.isFile()).map(async file => [
    file.name,
    { mediaType: mediaTypes[extname(file.name)] ?? 'application/octet-stream', bytes: await readFile(join(buildDirectory, 'assets', file.name)) },
  ] as const)))
  return { index, assets }
}

export async function startPublishingHost({
  port = 0, buildDirectory = resolve('dist'), databaseDirectory,
}: { port?: number; buildDirectory?: string; databaseDirectory?: string } = {}) {
  const frontend = await readFrontend(buildDirectory)
  const databaseEngine = await PGlite.create({ dataDir: databaseDirectory })
  const db: MotionDatabase = {
    ...bind(databaseEngine),
    transaction: run => databaseEngine.transaction(connection => run(bind(connection))),
  }
  const server = createServer()
  try {
    await db.exec('create table if not exists public.users (id uuid primary key)')
    await db.query('insert into public.users (id) values ($1), ($2) on conflict do nothing', [teacher.uid, colleague.uid])
    await new Promise<void>((accept, reject) => {
      server.once('error', reject)
      server.listen(port, hostname, () => {
        server.off('error', reject)
        accept()
      })
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Required a loopback TCP address')
    const origin = 'http://' + hostname + ':' + address.port
    const host = Fastify({
      serverFactory(handler) {
        server.on('request', handler)
        return server
      },
    })
    const users = new Map([['teacher-local', teacher], ['colleague-local', colleague]])
    function identity(request: FastifyRequest) {
      const cookie = request.headers.cookie?.split(';').map(value => value.trim())
        .find(value => value.startsWith(cookieName + '='))
      return cookie === undefined ? undefined : users.get(cookie.slice(cookieName.length + 1))
    }

    host.addHook('onRequest', async (_request, reply) => {
      reply.header('Cache-Control', 'no-store')
    })
    host.setErrorHandler((error, _request, reply) => {
      if (error instanceof SessionError) return reply.code(error.status).send({ error: { code: error.code } })
      const failure = error as { statusCode?: number; code?: string }
      return reply.code(failure.statusCode ?? 500).send({ error: { code: failure.code ?? 'internal' } })
    })
    host.get('/api/auth/me', (request, reply) => {
      const account = identity(request)
      return account ?? reply.code(401).send({ error: { code: 'unauthenticated' } })
    })
    host.post<{ Body: { email?: string; password?: string } }>('/api/auth/login', (request, reply) => {
      const account = [...users.entries()].find(([, value]) => value.email === request.body?.email)
      if (request.body?.password !== demoPassword || !account) throw new SessionError(401, 'invalid-credentials')
      return reply.header('Set-Cookie', cookieName + '=' + account[0] + '; Path=/; HttpOnly; SameSite=Lax')
        .header('X-Auth-Account', account[1].uid).code(204).send()
    })
    await host.register(motionRoutes, {
      prefix: '/motion/api',
      db,
      publicOrigin: origin,
      requireStorageSession: async request => {
        const account = identity(request)
        if (!account) throw new SessionError(401, 'unauthenticated')
        const expected = request.headers['x-expected-account']
        if (!expected) throw new SessionError(428, 'account-scope-required')
        if (expected !== account.uid) throw new SessionError(409, 'account-mismatch')
        return account.uid
      },
    })
    host.get('/motion/', (_request, reply) => reply.type('text/html; charset=utf-8').send(frontend.index))
    host.get<{ Params: { name: string } }>('/motion/assets/:name', (request, reply) => {
      const asset = frontend.assets.get(request.params.name)
      return asset ? reply.type(asset.mediaType).send(asset.bytes) : reply.code(404).send()
    })
    await host.ready()
    let shutdown: Promise<void> | undefined
    async function stop() {
      try {
        await host.close()
        if (server.listening) await new Promise<void>((done, reject) => {
        server.close(error => error ? reject(error) : done())
        // Drop fixture connections to simulate a complete host restart.
        server.closeAllConnections()
      })
      } finally {
        await databaseEngine.close()
      }
    }
    return { origin, address: origin + '/motion/', port: address.port, close: () => shutdown ??= stop() }
  } catch (error) {
    if (server.listening) server.close()
    await databaseEngine.close()
    throw error
  }
}
