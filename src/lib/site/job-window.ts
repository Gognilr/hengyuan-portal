import type { Job } from '../../payload-types'

// The same window is used in the listing and inside the intake transaction.
export function jobWindow(job: Job, now = Date.now()) {
  const isExpired = !(Date.parse(job.deadline) > now)
  const started = !job.opensAt || Date.parse(job.opensAt) <= now
  const canApply = job.publicationState === 'approved' && job.status === 'open' &&
    job.applyChannelId === 'career' && started && !isExpired
  return { isExpired, canApply }
}
