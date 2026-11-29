import type { FastifyInstance, FastifyRequest, RouteShorthandOptions } from 'fastify'
import { decodeTaskSnapshot, type TaskSnapshot } from '../src/sharing/snapshot'
import { isLowercaseUuid, maxDocumentBodyBytes, MotionApiError } from './http'
import { MotionSnapshots, type SnapshotKind } from './snapshots'

const resources = [
  { path: '/shares', kind: 'share' },
  { path: '/publications', kind: 'publication' },
] as const

function redactRequestAddress(url: string) {
  return {
    childLoggerFactory(logger, bindings, options, request) {
      return logger.child(bindings, {
        ...options,
        serializers: { ...options.serializers, req: () => ({ method: request.method, url }) },
      })
    },
  } satisfies RouteShorthandOptions
}

function isToken(value: unknown): value is string {
  return typeof value === 'string' && value.length === 32 && /^[A-Za-z0-9_-]+$/.test(value)
}

function snapshotNotFound(): MotionApiError {
  return new MotionApiError(404, 'not-found', 'This link is unavailable.', 'Эта ссылка недоступна.')
}

function readToken(value: unknown): string {
  if (!isToken(value)) throw snapshotNotFound()
  return value
}

function readCursor(value: unknown): string {
  if (value === undefined) return ''
  if (!isToken(value)) throw new MotionApiError(400, 'invalid-cursor', 'The snapshot cursor is invalid.', 'Не удалось определить, с какой копии продолжить список.')
  return value
}

function readSearch(value: unknown): string {
  if (value === undefined) return ''
  if (typeof value !== 'string' || Array.from(value).length > 200 || value.includes('\0')) {
    throw new MotionApiError(400, 'invalid-search', 'Use a search query of up to 200 characters.', 'Введите запрос длиной не более 200 знаков.')
  }
  return value.trim()
}

function invalidSnapshot(): MotionApiError {
  return new MotionApiError(400, 'invalid-snapshot', 'Couldn’t read the data for this lesson copy.', 'Не удалось прочитать данные копии урока.')
}

function readCreation(body: unknown, kind: SnapshotKind) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidSnapshot()
  const fields = body as Record<string, unknown>
  if (Object.keys(fields).some((key) => key !== 'requestId' && key !== 'snapshot' && key !== 'byline')) {
    throw invalidSnapshot()
  }
  if (!isLowercaseUuid(fields.requestId)) {
    throw new MotionApiError(400, 'invalid-request-id', 'Send a lowercase UUID as the request ID.', 'Укажите идентификатор запроса в формате UUID строчными буквами.')
  }

  const byline = typeof fields.byline === 'string' ? fields.byline.trim() : null
  if (fields.byline !== undefined && (
    kind !== 'publication' || !byline || Array.from(byline).length > 100 || byline.includes('\0')
  )) {
    throw new MotionApiError(400, 'invalid-byline', 'A publication byline can contain up to 100 characters.', 'Имя автора может содержать не более 100 знаков.')
  }

  let snapshot: TaskSnapshot
  try {
    snapshot = decodeTaskSnapshot(fields.snapshot)
  } catch {
    throw invalidSnapshot()
  }
  if (Array.from(snapshot.lesson.title).length > 160) {
    throw new MotionApiError(400, 'invalid-title', 'Enter a problem title of up to 160 characters.', 'Введите название задачи длиной не более 160 знаков.')
  }
  return { requestId: fields.requestId, snapshot, byline }
}

type TokenParams = { Params: { token: string } }

export function registerSnapshotReaders(app: FastifyInstance, snapshots: MotionSnapshots): void {
  app.get<{ Querystring: { after?: string; q?: string } }>('/taskbook', (request) =>
    snapshots.listPublic(readCursor(request.query.after), readSearch(request.query.q)),
  )

  for (const { path, kind } of resources) {
    const logging = kind === 'share' ? redactRequestAddress('/motion/api/shares/:token') : {}
    app.get<TokenParams>(path + '/:token', logging, async (request) => {
      const snapshot = await snapshots.get(kind, readToken(request.params.token))
      if (!snapshot) throw snapshotNotFound()
      return snapshot
    })
  }
}

export function registerSnapshotOwners(
  app: FastifyInstance,
  snapshots: MotionSnapshots,
  accountId: (request: FastifyRequest) => string,
): void {
  app.get<{ Querystring: { after?: string } }>('/my-snapshots', redactRequestAddress('/motion/api/my-snapshots'), (request) =>
    snapshots.listOwner(accountId(request), readCursor(request.query.after)),
  )

  for (const { path, kind } of resources) {
    app.post(path, { bodyLimit: maxDocumentBodyBytes }, async (request) => {
      const input = readCreation(request.body, kind)
      const receipt = await snapshots.create(accountId(request), kind, input).catch((error: unknown) => {
        const code = (error as { code?: string } | null)?.code
        if (code === '22P05' || code === '22P02') throw invalidSnapshot()
        throw error
      })
      if (!receipt) {
        throw new MotionApiError(409, 'request-id-conflict', 'This request ID belongs to a different snapshot.', 'Этот идентификатор запроса уже использован для другой копии.')
      }
      return receipt
    })

    const logging = kind === 'share' ? redactRequestAddress('/motion/api/shares/:token') : {}
    app.delete<TokenParams>(path + '/:token', logging, async (request, reply) => {
      const token = readToken(request.params.token)
      const found = await snapshots.deactivate(accountId(request), kind, token)
      if (!found) throw snapshotNotFound()
      return reply.status(204).send()
    })
  }
}
