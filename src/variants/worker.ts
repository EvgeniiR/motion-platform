import type { StatementSource } from '../content/statementBindings'
import type { VariantRequest, WorkerUpdate } from './engine'
import { executeVariants } from './search'

self.onmessage = async ({data}:{data:{doc:StatementSource;request:VariantRequest}}) => {
  const send = (message:WorkerUpdate) => self.postMessage(message)
  const result = await executeVariants(data.doc, data.request, (progress, snapshot) => send({progress, snapshot}))
  send({result})
}
