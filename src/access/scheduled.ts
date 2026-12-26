import type { PayloadRequest } from 'payload'

// Only the in-process queue reader can bind an already verified row. Neither
// headers nor Payload context (which may come from a client) carry this state.
type Execution = {
  actorId:string; siteId:string; version:number; transaction:PayloadRequest['transactionID']
  projection:string; commitment:string; expiresAt?:string; scheduleId:string
}
const executing = new WeakMap<PayloadRequest,Execution>()

export function scheduledExecution(req:PayloadRequest) {
  const row = executing.get(req)
  if (row && req.payloadAPI === 'local' && req.transactionID && req.transactionID === row.transaction &&
      String(req.user?.id) === row.actorId) return row
}

export async function withScheduledExecution<T>(req:PayloadRequest,row:Execution,run:()=>Promise<T>) {
  if (executing.has(req) || req.payloadAPI !== 'local' || !req.transactionID || req.transactionID !== row.transaction ||
      !req.user || '_sid' in req.user || String(req.user.id)!==row.actorId) throw Error('INVALID_SCHEDULE_CONTEXT')
  executing.set(req,row)
  try {return await run()} finally {executing.delete(req)}
}
