const lowercaseUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

export const maxDocumentBodyBytes = 1_048_576

export function isLowercaseUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && lowercaseUuid.test(value)
}

export class MotionApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly current?: unknown,
  ) {
    super(message)
  }
}
