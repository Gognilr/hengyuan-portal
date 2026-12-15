import type { SitePlanV1 } from '../../../src/lib/builder/site-plan-contract'

type Page = SitePlanV1['pages'][number]
type Site = SitePlanV1['site']

function compose(name: string, shortName: string, slug: string, industry: {
  starterKey: Site['starterKey']; theme: Site['theme']; catalogMode: Site['catalogMode']
  modules: Site['modules']; home: Page; body: Page
}): SitePlanV1 {
  return {
    schemaVersion: '1.0',
    site: { name, shortName, slug, primaryLocale: 'zh', locales: ['zh'],
      starterKey: industry.starterKey, theme: industry.theme, catalogMode: industry.catalogMode,
      modules: industry.modules },
    pages: [industry.home, industry.body, {
      key: 'contact', slug: 'contact', title: '联系说明', role: 'contact', leadMode: 'none',
      blocks: [{ key: 'contact-info', type: 'contactInfo', variant: 'inline', title: '演练联系',
        body: '仅供隔离测试，不受理真实业务。测试地址：' + slug + '@example.invalid。' }],
    }],
    navigation: [{ label: '首页', to: 'home' }, { label: industry.body.title, to: industry.body.key },
      { label: '联系', to: 'contact' }],
  }
}

export function industryPlans() {
  const architecture = compose('砾川空间事务所', '砾川空间', 'test-architecture', {
    starterKey: 'services', theme: 'enterprise-navy', catalogMode: 'standard', modules: [],
    home: { key: 'home', slug: 'home', role: 'home', title: '面向日常的空间练习', leadMode: 'story',
      blocks: [{ key: 'lead', type: 'intro', variant: 'text', title: '从一张桌子开始', target: 'work',
        body: '建筑方案的虚构项目。没有图片、产品和业务表单。', motion: 'off' }] },
    body: { key: 'work', slug: 'work', role: 'standard', title: '阅览室练习', leadMode: 'none',
      blocks: [{ key: 'case', type: 'richText', variant: 'reading', title: '一份场地观察',
        body: '观察文字作为测试数据，不对应真实地点。晨间漫射光照在北侧桌面；午后，长窗把视线引向庭院。\n'.repeat(17) }] },
  })
  const precision = compose('澄野设备', '澄野设备', 'test-precision', {
    starterKey: 'catalog', theme: 'modern-chemical', catalogMode: 'compare', modules: ['products'],
    home: { key: 'home', slug: 'home', role: 'home', title: '精密设备试验目录', leadMode: 'finder',
      blocks: [{ key: 'lead', type: 'intro', variant: 'text', title: '用途与规格', target: 'spec-notes' },
        { key: 'catalog', type: 'contentList', variant: 'rows', title: '设备', source: 'products', limit: 4 }] },
    body: { key: 'spec-notes', slug: 'spec-notes', role: 'standard', title: '测试规格说明', leadMode: 'none',
      blocks: [{ key: 'spec', type: 'richText', variant: 'reading',
        body: '牌号 A 和 B 的单位与方法仅供测试，参数不代表真实产品。' }] },
  })
  const consumer = compose('弧岸家居', '弧岸家居', 'test-consumer', {
    starterKey: 'brand', theme: 'editorial-gallery', catalogMode: 'standard', modules: [],
    home: { key: 'home', slug: 'home', role: 'home', title: '关于日常器物', leadMode: 'gallery',
      blocks: [{ key: 'story', type: 'contentList', variant: 'gallery', title: '器物故事', source: 'manual',
        limit: 4, items: [{ label: '蓝釉样碟', to: 'story' }] }] },
    body: { key: 'story', slug: 'story', role: 'standard', title: '蓝釉样碟', leadMode: 'none',
      blocks: [{ key: 'copy', type: 'richText', variant: 'reading',
        body: '记录一件虚构器物的形态。即使没有主图，这个故事也完整。' }] },
  })
  return { architecture, precision, consumer }
}
