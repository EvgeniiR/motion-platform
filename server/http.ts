import type { FastifyRequest } from 'fastify'
import type { AppLocale } from '../src/i18n/locale'

const lowercaseUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

export const maxDocumentBodyBytes = 1_048_576

export function isLowercaseUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && lowercaseUuid.test(value)
}

/** Existing Motion API callers receive English when they send no supported language. */
export function requestLocale(request: Pick<FastifyRequest, 'headers'>): AppLocale {
  const header = request.headers['accept-language']
  if (typeof header !== 'string') return 'en'
  const supported = header.split(',')
    .map((part, order) => {
      const [tag, ...parameters] = part.split(';')
      const weight = parameters.find(parameter => parameter.trim().startsWith('q='))
      return {
        language: tag.trim().toLowerCase().split('-')[0],
        quality: weight ? Number(weight.trim().slice(2)) : 1,
        order,
      }
    })
    .filter(({ language, quality }) => (language === 'ru' || language === 'en') && quality > 0 && quality <= 1)
    .sort((a, b) => b.quality - a.quality || a.order - b.order)
  return supported[0]?.language === 'ru' ? 'ru' : 'en'
}

export class MotionApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly russianMessage: string,
    readonly current?: unknown,
  ) {
    super(message)
  }
}
