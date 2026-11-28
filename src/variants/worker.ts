import type { StatementSource } from '../content/statementBindings'
import type { VariantRequest, WorkerUpdate } from './engine'
import { executeVariants } from './search'

self.onmessage = async ({data}:{data:{doc:StatementSource;request:VariantRequest}}) => {
  const send = (message:WorkerUpdate) => self.postMessage(message)
  // Crossing the worker boundary clones a whole lesson. Transfer each new
  // card once during progress so a class set of forty has linear traffic.
  const result = await executeVariants(data.doc, data.request, (progress, snapshot) => {
    if (!snapshot || data.request.kind !== 'search') return send({progress})
    if (progress.found) send({progress, accepted:snapshot.added[progress.found - 1]})
    else send({progress, existing:{entries:snapshot.entries, invalid:snapshot.invalid}})
  })
  send({result})
}
