import { getPayload } from 'payload'
import config from '@payload-config'
import { processDueSchedules } from './schedule-worker'

const runtime = globalThis as typeof globalThis & { portalScheduleTimer?:NodeJS.Timeout }

export function startScheduleWorker() {
  if (runtime.portalScheduleTimer) return
  async function tick() {
    try {
      if (process.env.PORTAL_BUILDER_V1==='1') await processDueSchedules(await getPayload({config}))
    } catch {
      // No identities, draft data, SQL or secrets in the service log.
      console.error('PORTAL_SCHEDULE_QUEUE_UNAVAILABLE')
    } finally {
      runtime.portalScheduleTimer = setTimeout(tick,15_000).unref()
    }
  }
  runtime.portalScheduleTimer = setTimeout(tick,1_000).unref()
}
