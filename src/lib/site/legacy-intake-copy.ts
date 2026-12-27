import { record, words } from '../design/text'

// These historical navigation labels referred to the retired combined
// submission screen. Keep the approved destination and any unrelated copy.
export function serviceMenuCopy(path: unknown, item: {label?: unknown; description?: unknown}, lang: 'zh' | 'en') {
  if (path === '/suppliers' && ['阳光供应链与廉洁举报', '供方注册与廉洁举报', 'Suppliers & Ethics',
    'Suppliers & Integrity'].includes(words(item.label))) {
    return { label: lang === 'en' ? 'Supplier Registration' : '供应商准入', description: undefined }
  }
  if (path === '/support' && words(item.description) === '一站式查询询价/入库/投诉进度与考察预约') {
    return { description: undefined }
  }
  return {}
}

const retiredDirections = new Set([
  '招采廉洁监督与质量投诉请切换“质量与合规投诉”提交，自动生成唯一回执号',
  '在线提交下方询价或合规反馈，系统将即时生成唯一官方回执编号',
  'Submit bulk commercial inquiries or compliance feedback below for an instant receipt number',
])

export function contactLayout(layout: readonly unknown[]) {
  return layout.map(value => {
    const block = record(value)
    if (block?.blockType !== 'editorialSplit' || !Array.isArray(block.bullets)) return value
    const bullets = block.bullets.filter(item => !retiredDirections.has(words(record(item)?.text)))
    return bullets.length === block.bullets.length ? value : { ...block, bullets }
  })
}

export function contactSummary(value: string | undefined) {
  return value === '中国总部与马来西亚恒源炼油（HRC）官方联络方式，以及在线商务询价与合规监督窗口。'
    ? '中国总部与马来西亚恒源炼油（HRC）官方联络方式。' : value
}
