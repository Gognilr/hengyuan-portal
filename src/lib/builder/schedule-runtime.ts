import { getPayload, type Payload } from 'payload'
import config from '@payload-config'
import { localDomainMode } from '../site/domain-mode'
import { processDueSchedules } from './schedule-worker'
import { refreshIngress } from '../ingress/controller'

const runtime = globalThis as typeof globalThis & { portalScheduleTimer?:NodeJS.Timeout; portalTlsBusy?:boolean }

async function tickTls(payload:Payload) {
  if (runtime.portalTlsBusy || process.env.PORTAL_BUILDER_V1 !== '1' || !localDomainMode()) return
  runtime.portalTlsBusy = true
  try {
    const { processDueTls } = await import('./tls-worker')
    await processDueTls(payload)
  } catch {
    console.error('PORTAL_TLS_QUEUE_UNAVAILABLE')
  } finally {
    runtime.portalTlsBusy = false
  }
}

export function startScheduleWorker() {
  if (runtime.portalScheduleTimer) return
  async function tick() {
    let payload:Payload|undefined
    try {
      if (process.env.PORTAL_BUILDER_V1==='1') {
        // Keep this bundle's hooks with its transaction registry, separate from request handlers.
        payload = await getPayload({config,key:'portal-schedule-worker'})
        await processDueSchedules(payload)
      }
    } catch {
      // No identities, draft data, SQL or secrets in the service log.
      console.error('PORTAL_SCHEDULE_QUEUE_UNAVAILABLE')
    } finally {
      runtime.portalScheduleTimer = setTimeout(tick,15_000).unref()
      // A local inspection must never delay the next publication tick.
      if (payload) void tickTls(payload)
      if (payload) void refreshIngress(payload).catch((e:unknown)=>{
        if ((e as {status?:number})?.status!==409) console.error('PORTAL_INGRESS_REFRESH_FAILED')
      })
    }
  }
  runtime.portalScheduleTimer = setTimeout(tick,1_000).unref()
}
