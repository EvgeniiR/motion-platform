import { pathToFileURL } from 'node:url'
import cookie from '@fastify/cookie'
import Fastify, { type FastifyServerOptions } from 'fastify'
import pg from 'pg'
import {
  destroySession, registerSessionRefresh, requireStorageSession, SESSION_COOKIE,
} from '@math-platform/server/auth/session'
import { loadConfig, REQUEST_BODY_MAX_BYTES, type ServerConfig } from '@math-platform/server/config'
import type { Database } from '@math-platform/server/db/database'
import { PgDatabase } from '@math-platform/server/db/pgDatabase'
import { registerErrorHandling } from '@math-platform/server/errors'
import { motionRoutes } from '../server/index'

export async function createMotionApp(
  db: Database,
  config: ServerConfig,
  logger: FastifyServerOptions['logger'] = { level: config.logLevel },
) {
  const app = Fastify({
    logger,
    // Failure responses may contain unlisted token paths on otherwise unknown routes.
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    bodyLimit: REQUEST_BODY_MAX_BYTES,
  })
  try {
    registerErrorHandling(app)
    await app.register(cookie)
    registerSessionRefresh(app, new URL(config.publicOrigin).protocol === 'https:')

    app.get('/motion/api/health', async (_request, reply) => {
      reply.header('Cache-Control', 'no-store')
      await db.query('select 1 from motion.documents limit 0')
      return { status: 'ok' }
    })

    await app.register(motionRoutes, {
      prefix: '/motion/api',
      db,
      publicOrigin: config.publicOrigin,
      requireStorageSession: (request) => requireStorageSession(db, request),
      logout: {
        cookieName: SESSION_COOKIE,
        destroySession: (request, reply) => destroySession(db, request, reply),
      },
    })
    await app.ready()
    return app
  } catch (error) {
    await app.close()
    throw error
  }
}

async function main(): Promise<void> {
  const config = loadConfig()
  const db = new PgDatabase(new pg.Pool({
    connectionString: config.databaseUrl,
    max: 3,
    connectionTimeoutMillis: 5_000,
  }))
  try {
    const app = await createMotionApp(db, config)
    try {
      await app.listen({ host: config.host, port: config.port })
    } catch (error) {
      await app.close()
      throw error
    }

    async function shutdown() {
      try {
        await app.close()
      } finally {
        await db.close()
      }
    }

    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.once(signal, () => { void shutdown() })
    }
  } catch (error) {
    await db.close()
    throw error
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main()
