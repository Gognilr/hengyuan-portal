import { reserveNewDatabase } from '../scripts/empty-database'
import { resolvePortalRuntime } from './portal-runtime'

const fixtures = [
  { slug: 'g0-carbon', short: 'G0 碳材试验站', en: 'G0 Carbon Test Site', product: 'G0 碳材试验样品', productEn: 'G0 Carbon Test Product', theme: 'industrial-blue-dark' },
  { slug: 'g0-materials', short: 'G0 材料隔离站', en: 'G0 Materials Isolation Site', product: 'G0 材料试验样品', productEn: 'G0 Materials Test Product', theme: 'modern-chemical' },
] as const

try {
  if (process.env.PORTAL_PROFILE !== 'demo' || process.env.NODE_ENV === 'production') {
    throw new Error('PORTAL_DEMO_ONLY: seed:demo is available only in the explicit demo profile outside production.')
  }
  const runtime = resolvePortalRuntime(process.env)
  const password = process.env.PORTAL_DEMO_ADMIN_PASSWORD
  if (!password || password.length < 16) {
    throw new Error('PORTAL_DEMO_ADMIN_PASSWORD_REQUIRED: supply an isolated demo password of at least 16 characters.')
  }

  // Reserve before loading Payload. Refuse even an empty preexisting file; never delete or update it to "make room".
  reserveNewDatabase(runtime.databasePath, 'PORTAL_DEMO_DATABASE_EXISTS')
  const { getPayload } = await import('payload')
  const { default: config } = await import('./payload.config')
  const payload = await getPayload({ config })
  try {
    await payload.db.migrate()
    await payload.create({
      collection: 'users',
      data: { email: 'g0-admin@example.invalid', displayName: 'G0 合成演示管理员', password, role: 'super_admin' },
    })
    for (const fixture of fixtures) {
      const site = await payload.create({
        collection: 'sites', locale: 'zh',
        data: {
          slug: fixture.slug, domain: fixture.slug + '.example.invalid', siteStatus: 'active', _status: 'published',
          name: fixture.short, shortName: fixture.short, theme: fixture.theme,
          tagline: '仅用于 G0 合成验收，不代表真实企业或产品',
        },
      })
      await payload.update({
        collection: 'sites', id: site.id, locale: 'en',
        data: { name: fixture.en, shortName: fixture.en, tagline: 'Synthetic G0 acceptance fixture, not company data', _status: 'published' },
      })
      const page = await payload.create({
        collection: 'pages', locale: 'zh',
        data: { site: site.id, title: fixture.short, slug: 'home', isHome: true, _status: 'published' },
      })
      await payload.update({ collection: 'pages', id: page.id, locale: 'en', data: { title: fixture.en, _status: 'published' } })
      const product = await payload.create({
        collection: 'products', locale: 'zh',
        data: {
          site: site.id, name: fixture.product, slug: 'g0-sample', seriesCode: fixture.slug.toUpperCase(),
          summary: '虚构产品，仅测试站点隔离与目录。不得用于选型、合同或报价。',
          _status: 'published', featured: true,
          grades: [{ gradeCode: 'G0-A' }, { gradeCode: 'G0-B' }],
        },
      })
      await payload.update({
        collection: 'products', id: product.id, locale: 'en',
        data: { name: fixture.productEn, summary: 'Synthetic product for site-isolation tests only.', _status: 'published' },
      })
    }
    console.log('PORTAL_DEMO_COMPLETE: two synthetic sites and products created.')
  } finally {
    await payload.db.destroy?.()
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
