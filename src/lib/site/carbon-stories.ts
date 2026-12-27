import { carbonAsset } from '../design/carbon-assets'
import type { Locale, PortalImage } from '../design/public-model'

// Carbon-Complete-Studio/common.cjs + corp.cjs, and R14/collection/carbon/docs/资料依据 §6.
// Opt in through the editor. The publication supplies all dates, text and permissions.
export const carbonStories = [
  {scene:'CD30',slug:'smart-factory',title:'恒源碳材获评山东省先进级智能工厂',
    source:'https://www.hytcl.cn/2026/COMPANY_1222/16.html',asset:'C-M11',
    alt:['生产基地资料图　 /　 装置塔架与管线','Plant archive · Towers and pipes']},
  {scene:'CD72',slug:'green-factory',title:'恒源碳材入选省级绿色工厂名单',
    source:'https://www.hytcl.cn/2026/COMPANY_0909/15.html',asset:'C-M08',
    alt:['生产基地资料图　 /　 园区装置','Plant archive · Production units']},
  {scene:'CD29',slug:'specialised-sme',title:'恒源碳材获认定为山东省专精特新中小企业',
    source:'https://www.hytcl.cn/2026/COMPANY_0706/14.html',asset:'C-M17',
    alt:['研究院实验室','Laboratory at the research institute']},
  {scene:'CD29',slug:'high-tech-enterprise',title:'恒源碳材发布高新技术企业认定消息',
    source:'https://www.hytcl.cn/2025/COMPANY_1209/9.html',asset:'C-M13',
    alt:['恒源碳材厂门','Plant entrance']},
] as const

type Article = {slug?:unknown;newsSource?:unknown;coverImage?:unknown;coverRevision?:unknown}

export function carbonStoryOrigin(row:Article) {
  return carbonStories.find(story=>story.slug===row.slug && story.source===row.newsSource)
}

export function carbonStoryCover(row:Article,lang:Locale,cover?:PortalImage):PortalImage|undefined {
  if (cover || row.coverImage!=null || row.coverRevision!=null) return cover
  const original = carbonStoryOrigin(row)
  const src = original && carbonAsset(original.asset)
  if (original && src) return {src,alt:original.alt[lang==='en'?1:0]}
}
