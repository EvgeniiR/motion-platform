import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { decodeLessonDocument } from '../src/library/storage'
import type { MotionDatabase } from './database'
import { MotionDocuments, type MutationResult, type Revision } from './documents'
import { migrateMotion } from './migrations'
import { isLowercaseUuid, maxDocumentBodyBytes, MotionApiError, requestLocale } from './http'
import { registerSnapshotOwners, registerSnapshotReaders } from './publishing'
import { MotionSnapshots } from './snapshots'

export type { MotionDatabase, MotionQueryable } from './database'
export { migrateMotion } from './migrations'

export interface MotionRouteOptions {
  db: MotionDatabase
  publicOrigin: string
  requireStorageSession(request: FastifyRequest): Promise<string>
  logout?: {
    cookieName: string
    destroySession(request: FastifyRequest, reply: FastifyReply): Promise<void>
  }
}

const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function parseId(id: unknown): string {
  if (!isLowercaseUuid(id)) {
    throw new MotionApiError(400, 'invalid-lesson-id', 'Use a lowercase UUID for the lesson ID.', 'Укажите идентификатор урока в формате UUID строчными буквами.')
  }
  return id
}

function parsePrecondition(request: FastifyRequest, allowCreate: false): number
function parsePrecondition(request: FastifyRequest, allowCreate: true): number | null
function parsePrecondition(request: FastifyRequest, allowCreate: boolean): number | null {
  const match = request.headers['if-match']
  const noneMatch = request.headers['if-none-match']
  if (match === undefined && noneMatch === undefined) {
    throw new MotionApiError(428, 'missing-precondition', 'Send a revision precondition.', 'Укажите ожидаемую версию урока.')
  }
  if (match === undefined && allowCreate && noneMatch === '*') return null
  if (noneMatch === undefined && typeof match === 'string' && /^"[1-9]\d{0,9}"$/.test(match)) {
    const revision = Number(match.slice(1, -1))
    if (revision <= 2_147_483_647) return revision
  }
  throw new MotionApiError(400, 'invalid-precondition', 'The revision precondition is invalid.', 'Указана недопустимая версия урока.')
}

function documentFromBody(body: unknown) {
  try {
    if (!body || typeof body !== 'object' || !Object.hasOwn(body, 'document')) throw new Error()
    return decodeLessonDocument((body as { document: unknown }).document)
  } catch {
    throw new MotionApiError(400, 'invalid-document', 'The lesson document could not be read.', 'Не удалось прочитать документ урока.')
  }
}

function sendRevision<T extends Revision>(reply: FastifyReply, value: T): T {
  reply.header('ETag', `"${value.revision}"`)
  return value
}

function sendMutation<T extends Revision>(reply: FastifyReply, result: MutationResult<T>): T {
  if ('current' in result) {
    throw new MotionApiError(409, 'conflict', 'The lesson version in your account has changed.', 'Версия урока в аккаунте изменилась.', result.current)
  }
  return sendRevision(reply, result.value)
}

function requestIsSameOrigin(request: FastifyRequest, publicOrigin: string): boolean {
  const origin = request.headers.origin
  return origin === undefined
    ? request.headers['sec-fetch-site'] === 'same-origin'
    : origin === publicOrigin
}

function preserveBrowserSessionCookie(reply: FastifyReply, cookieName: string): void {
  const header = reply.getHeader('Set-Cookie')
  if (header === undefined) return
  const cookies = Array.isArray(header) ? header : [String(header)]
  const otherCookies = cookies.filter((cookie) => !cookie.startsWith(cookieName + '='))
  if (otherCookies.length === cookies.length) return

  reply.removeHeader('Set-Cookie')
  if (otherCookies.length) reply.header('Set-Cookie', otherCookies)
}

export const motionRoutes: FastifyPluginAsync<MotionRouteOptions> = async (app, options) => {
  const { db, publicOrigin, requireStorageSession, logout } = options
  const origin = new URL(publicOrigin)
  if (!['https:', 'http:'].includes(origin.protocol) || origin.origin !== publicOrigin) {
    throw new Error('Motion requires an HTTP(S) public origin')
  }
  if (typeof requireStorageSession !== 'function') {
    throw new Error('Motion requires the shared storage session hook')
  }

  await migrateMotion(db)
  const documents = new MotionDocuments(db)
  const snapshots = new MotionSnapshots(db)

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (mutatingMethods.has(request.method) && !requestIsSameOrigin(request, publicOrigin)) {
      throw new MotionApiError(403, 'forbidden-origin', 'Open the lesson on Math Platform and try again.', 'Откройте урок на сайте Math Platform и повторите действие.')
    }
  })

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof MotionApiError) {
      const locale = requestLocale(request)
      reply.header('Content-Language', locale)
      reply.header('Vary', 'Accept-Language')
      return reply.code(error.status).send({
        error: { code: error.code, message: locale === 'ru' ? error.russianMessage : error.message },
        ...(error.current !== undefined && { current: error.current }),
      })
    }
    // The host owns shared-session, request parser, and unexpected errors.
    throw error
  })

  app.get('/capabilities', async () => ({
    privateLibrary: true,
    snapshots: true,
    taskbook: true,
    ...(logout && { scopedLogout: true }),
  }))

  registerSnapshotReaders(app, snapshots)

  await app.register(async (privateApp) => {
    const accountIds = new WeakMap<FastifyRequest, string>()
    privateApp.addHook('onRequest', async (request) => {
      accountIds.set(request, await requireStorageSession(request))
    })
    function accountId(request: FastifyRequest): string {
      const account = accountIds.get(request)
      if (!account) throw new Error('The Motion storage session did not identify the account')
      return account
    }

    async function read(request: FastifyRequest, reply: FastifyReply, key: string) {
      const value = await documents.get(accountId(request), key)
      if (!value) throw new MotionApiError(404, 'not-found', 'The lesson was not found.', 'Урок не найден.')
      return sendRevision(reply, value)
    }

    async function write(request: FastifyRequest, reply: FastifyReply, key: string) {
      const expected = parsePrecondition(request, true)
      const document = documentFromBody(request.body)
      const result = await documents.put(accountId(request), key, expected, document).catch((error: unknown) => {
        // PostgreSQL JSONB rejects embedded NUL and unpaired Unicode surrogates.
        const code = (error as { code?: string } | null)?.code
        if (code === '22P05' || code === '22P02') {
          throw new MotionApiError(400, 'invalid-document', 'The lesson contains invalid Unicode text.', 'Текст урока содержит недопустимые символы.')
        }
        throw error
      })
      return sendMutation(reply, result)
    }

    registerSnapshotOwners(privateApp, snapshots, accountId)

    if (logout) {
      privateApp.post('/logout', {
        // The host emits its cookie header in onSend. A delayed response must not replace
        // a newer browser session selected in another tab.
        onSend: async (_request, reply, payload) => {
          preserveBrowserSessionCookie(reply, logout.cookieName)
          return payload
        },
      }, async (request, reply) => {
        await logout.destroySession(request, reply)
        return reply.status(204).send()
      })
    }

    privateApp.get('/draft', (request, reply) => read(request, reply, 'draft'))
    privateApp.put('/draft', { bodyLimit: maxDocumentBodyBytes }, (request, reply) => write(request, reply, 'draft'))

    privateApp.get<{ Querystring: { after?: string } }>('/lessons', (request) => {
      const after = request.query.after === undefined ? '' : parseId(request.query.after)
      return documents.list(accountId(request), after)
    })

    type LessonParams = { Params: { id: string } }
    privateApp.get<LessonParams>('/lessons/:id', (request, reply) =>
      read(request, reply, parseId(request.params.id)),
    )
    privateApp.put<LessonParams>('/lessons/:id', { bodyLimit: maxDocumentBodyBytes }, (request, reply) =>
      write(request, reply, parseId(request.params.id)),
    )
    privateApp.delete<LessonParams>('/lessons/:id', async (request, reply) => {
      const id = parseId(request.params.id)
      const expected = parsePrecondition(request, false)
      const result = await documents.delete(accountId(request), id, expected)
      return sendMutation(reply, result)
    })
  })
}
