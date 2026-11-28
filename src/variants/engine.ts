import type { StatementSource } from '../content/statementBindings'
import type { Lesson } from '../domain/model'
import type { Solution } from '../solver/solve'
import type { StoredVariant, VariantValues } from './model'
import { executeVariants } from './search'

export type VariantRequest =
  | {kind:'search'; count:number; existing?:StoredVariant[]; excluded?:VariantValues[]}
  | {kind:'teacher'; values:VariantValues; existing?:StoredVariant[]}
  | {kind:'check'; existing:StoredVariant[]}

export interface CheckedVariant extends StoredVariant {
  lesson: Lesson
  statement: string
  answer: string
  solution: Solution
  warnings: string[]
}

export interface VariantResult {
  entries: CheckedVariant[]
  added: CheckedVariant[]
  invalid: {index:number; reason:string}[]
  status: 'ok' | 'unavailable' | 'short' | 'cancelled' | 'rejected'
  message: string
}

export interface VariantProgress { attempts:number; found:number; requested:number }
export interface VariantOptions {signal?:AbortSignal; onProgress?:(progress:VariantProgress)=>void}
export type WorkerUpdate = {result:VariantResult} | {progress:VariantProgress; snapshot?:VariantResult}

export { approximateVariantAnswer } from './search'

function cancelled(result?:VariantResult): VariantResult {
  return {...(result ?? {entries:[], added:[], invalid:[]}), status:'cancelled', message:'Подбор остановлен.'}
}

export async function runVariants(doc:StatementSource, request:VariantRequest, options:VariantOptions = {}): Promise<VariantResult> {
  if (options.signal?.aborted) return cancelled()
  const subject = {lesson:doc.lesson, statement:doc.statement, statementOverride:doc.statementOverride}
  if (typeof Worker === 'undefined') {
    return executeVariants(subject, request, progress => options.onProgress?.(progress), options.signal)
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {type:'module'})
    let latest:VariantResult | undefined
    function finish() {
      worker.terminate()
      options.signal?.removeEventListener('abort', abort)
    }
    function abort() {
      finish()
      resolve(cancelled(latest))
    }
    options.signal?.addEventListener('abort', abort, {once:true})
    worker.onmessage = ({data}:{data:WorkerUpdate}) => {
      if ('result' in data) {
        finish()
        resolve(data.result)
      } else {
        if (data.snapshot) latest = data.snapshot
        options.onProgress?.(data.progress)
      }
    }
    worker.onerror = event => {
      finish()
      reject(new Error(event.message || 'Не удалось запустить проверку вариантов.'))
    }
    worker.postMessage({doc:subject, request})
  })
}
