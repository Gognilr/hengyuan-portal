import sharp from 'sharp'
import type { SitePlanV1 } from '../../../src/lib/builder/site-plan-contract'
import {
  originalIndustryPlans, originalPrecisionProducts, originalShoreFigure, originalShoreImage,
} from '../industry/plans'

// T03-1 的同一份长标题和无图排版。英文由浏览器走真实的逐页草稿入口补齐。
function themePlan(starterKey: SitePlanV1['site']['starterKey']): SitePlanV1 {
  const title = '排版长标题'.repeat(10)
  const blank = starterKey === 'blank'
  const catalog = starterKey === 'catalog'
  const blocks: SitePlanV1['pages'][number]['blocks'] = []
  if (!blank) blocks.push({ key: 'lead', type: 'intro', variant: 'text', title, target: 'info' })
  if (starterKey === 'services') {
    blocks.push({ key: 'work', type: 'contentList', title: '目录', variant: 'rows', source: 'pages', limit: 3 })
  }
  const plan: SitePlanV1 = {
    schemaVersion: '1.0',
    site: {
      name: '隔离排版测试 ' + starterKey, shortName: '排版 ' + starterKey, slug: 'matrix-' + starterKey,
      starterKey, primaryLocale: 'zh', locales: ['zh', 'en'], theme: 'enterprise-navy',
      catalogMode: 'standard', modules: catalog ? ['products'] : [],
    },
    pages: [{ key: 'home', slug: 'home', role: 'home', title, leadMode: catalog ? 'finder' : 'auto', blocks }],
    navigation: [{ label: '首页', to: 'home' }],
  }
  if (!blank) {
    plan.pages.push({ key: 'info', slug: 'info', role: 'standard', title: '简介', leadMode: 'none', blocks: [] })
    plan.navigation.push({ label: '简介', to: 'info' })
  }
  return plan
}

// 这里不打开数据库。临时数值只满足模板类型，真实归属及媒体版本由 HTTP 回执填写。
const png = await sharp({ create: originalShoreImage }).png().toBuffer()
process.stdout.write(JSON.stringify({
  starters: (['blank', 'brand', 'catalog', 'services'] as const).map(themePlan),
  industries: originalIndustryPlans(),
  products: originalPrecisionProducts(1),
  figure: originalShoreFigure(1, 1),
  png: png.toString('base64'),
}))
