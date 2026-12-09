import { getPayload } from 'payload'
import config from '../src/payload.config'

const operation = process.argv[2]
if (operation !== 'create-legacy' && operation !== 'read-legacy') throw new Error('Unknown G0 probe')
const payload = await getPayload({ config })
try {
  if (operation === 'create-legacy') {
    if (process.env.PORTAL_PROFILE !== 'development' || process.env.NODE_ENV === 'production') {
      throw new Error('G0 legacy fixture requires the old development-push behavior.')
    }
    await payload.create({
      collection: 'sites', locale: 'zh',
      data: {
        slug: 'g0-legacy-record', name: 'G0 保留记录', shortName: 'G0 保留记录',
        domain: 'g0-legacy-record.example.invalid', theme: 'industrial-blue-dark', siteStatus: 'active',
      },
    })
  } else {
    if (process.env.PORTAL_PROFILE !== 'production' || process.env.NODE_ENV !== 'production') {
      throw new Error('G0 legacy read must exercise the production config.')
    }
    const found = await payload.find({
      collection: 'sites', locale: 'zh', depth: 0, limit: 2,
      where: { slug: { equals: 'g0-legacy-record' } },
    })
    if (found.totalDocs !== 1 || found.docs[0]?.name !== 'G0 保留记录') {
      throw new Error('Existing push-era SQLite record was not preserved.')
    }
    console.log('PORTAL_LEGACY_RECORD_PRESERVED')
  }
} finally {
  await payload.db.destroy?.()
}
