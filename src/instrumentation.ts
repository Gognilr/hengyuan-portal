// Start only inside the Node web server. Schema generation, migrations and
// standalone Payload scripts must never drain the publication queue.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_PHASE === 'phase-production-build' || process.env.PORTAL_BUILDER_V1 !== '1') return
    const { startScheduleWorker } = await import('./lib/builder/schedule-runtime')
    startScheduleWorker()
  }
}
