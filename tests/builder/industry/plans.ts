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

// D1-D originals coexist with the theme swaps above, including in the same database.
export function originalIndustryPlans() {
  const architecture = compose('砾川空间事务所', '砾川空间', 'test-original-architecture', {
    starterKey: 'services', theme: 'editorial-gallery', catalogMode: 'standard', modules: [],
    home: { key: 'home', slug: 'home', role: 'home', title: '砾川空间事务所', leadMode: 'story',
      blocks: [{ key: 'lead', type: 'intro', variant: 'text', title: '让光走进日常', target: 'work',
        body: '一间研究居住空间与自然光的虚构设计事务所。', motion: 'off' },
      { key: 'projects', type: 'contentList', variant: 'rows', title: '精选项目', source: 'manual',
        limit: 3, items: [{ label: '南庭阅览室', to: 'work' }] }] },
    body: { key: 'work', slug: 'work', role: 'standard', title: '项目档案', leadMode: 'none',
      blocks: [{ key: 'story', type: 'richText', variant: 'reading', title: '南庭阅览室',
        body: '设计练习。利用檐口控制午后的光线，在庭院边缘保留一排可阅读的窗座。' }] },
  })
  const precision = compose('澄野设备', '澄野设备', 'test-original-precision', {
    starterKey: 'catalog', theme: 'industrial-blue-dark', catalogMode: 'compare',
    modules: ['products', 'downloads', 'selfService'],
    home: { key: 'home', slug: 'home', role: 'home', title: '澄野设备', leadMode: 'finder',
      blocks: [{ key: 'lead', type: 'intro', variant: 'text', title: '按用途查找设备', target: 'spec-notes' },
        { key: 'catalog', type: 'contentList', variant: 'rows', title: '设备目录', source: 'products', limit: 4 }] },
    body: { key: 'spec-notes', slug: 'spec-notes', role: 'standard', title: '规格说明', leadMode: 'none',
      blocks: [{ key: 'spec', type: 'richText', variant: 'reading',
        body: '对比 A、B 两种规格。单位 U 和方法 M 仅供隔离测试，未提供的值与零值分开显示。' }] },
  })
  const consumer = compose('弧岸家居', '弧岸家居', 'test-original-consumer', {
    starterKey: 'brand', theme: 'modern-chemical', catalogMode: 'standard', modules: [],
    home: { key: 'home', slug: 'home', role: 'home', title: '弧岸家居', leadMode: 'gallery',
      blocks: [{ key: 'series', type: 'contentList', variant: 'gallery', title: '空间与系列', source: 'manual',
        limit: 1, items: [{ label: '沿岸系列', to: 'collections' }] }] },
    body: { key: 'collections', slug: 'collections', role: 'standard', title: '系列目录', leadMode: 'none',
      blocks: [{ key: 'index', type: 'contentList', variant: 'gallery', title: '系列与材质', source: 'manual',
        limit: 1, items: [{ label: '沿岸系列', to: 'shore' }] }] },
  })
  consumer.pages.splice(2, 0, { key: 'shore', slug: 'collections/shore', role: 'feature',
    title: '沿岸系列', leadMode: 'none', blocks: [
      { key: 'material', type: 'richText', variant: 'reading', title: '局部材质', body: '墨绿与暖灰的织物样本。' },
      { key: 'care', type: 'richText', variant: 'reading', title: '保养说明', body: '虚构样本仅供阅读顺序测试。' },
      { key: 'contact', type: 'contentList', variant: 'rows', title: '联系', source: 'manual',
        limit: 1, items: [{ label: '联系说明', to: 'contact' }] },
    ] })
  consumer.navigation[1].children = [{ label: '沿岸系列', to: 'shore' }]
  return { architecture, precision, consumer }
}

export const originalShoreImage = { width: 900, height: 600, channels: 3, background: '#315446' } as const

// Use the new site's own uploaded media after provisioning. Both placements
// point to the same original and carry an independent editorial focus.
export function originalShoreFigure(mediaId: number, revision: number) {
  const common = { slot: 'media', scope: 'shared', media: mediaId, mediaVersion: revision }
  return { blockKey: 'space', blockType: 'mediaFigure', version: 1, variant: 'wide', hidden: false,
    alt: '沿岸系列空间示意图', body: '沿岸系列的隔离合成图。桌面与手机使用同一原图，手机取景偏向右侧的织物局部，后文依次为材质与保养说明。',
    imageSlots: [{ ...common, device: 'common', x: 0.5, y: 0.5 }, { ...common, device: 'phone', x: 0.7, y: 0.5 }] }
}

export function originalPrecisionProducts(siteId: number) {
  return Array.from({ length: 13 }, (_, i) => {
    const code = 'CY-' + String(i + 1).padStart(2, '0')
    return { site: siteId, _status: 'published' as const, name: '设备 ' + code, seriesCode: code,
      slug: code.toLowerCase(), summary: '隔离测试设备 ' + code + '，不代表实际产品或技术规格。',
      applications: [{ label: i < 7 ? '输送' : '定位' }],
      ...(i === 0 && {
        grades: [{ gradeCode: 'A' }, { gradeCode: 'B' }],
        specMatrix: [
          { indicator: '合成指标一', unit: 'U', method: 'M', valueMode: 'gradeEntries' as const,
            gradeEntries: [{ gradeCode: 'A', value: '0' }] },
          { indicator: '合成指标二', unit: 'U', method: 'M', valueMode: 'gradeEntries' as const,
            gradeEntries: [{ gradeCode: 'B', value: '1–3' }, { gradeCode: 'A', value: '≤2' }] },
        ],
      }) }
  })
}
