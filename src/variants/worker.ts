import { setAppLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import type { VariantWorkerRequest, WorkerUpdate } from './engine'

self.onmessage = async ({data}:{data:VariantWorkerRequest}) => {
  setAppLocale(data.locale)
  const send = (message:WorkerUpdate) => self.postMessage(message)
  try {
    const { executeVariants } = await import('./search')
    // Crossing the worker boundary clones a whole lesson. Transfer each new
    // card once during progress so a class set of forty has linear traffic.
    const result = await executeVariants(data.doc, data.request, (progress, snapshot) => {
      if (!snapshot || data.request.kind !== 'search') return send({progress})
      if (progress.found) send({progress, accepted:snapshot.added[progress.found - 1]})
      else send({progress, existing:{entries:snapshot.entries, invalid:snapshot.invalid}})
    })
    send({result})
  } catch {
    send({failure:tr('Не удалось проверить варианты. Повторите попытку.', 'Could not check the variants. Please try again.')})
  }
}
