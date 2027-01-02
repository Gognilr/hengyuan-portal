import type { Locale, PortalImage } from '../design/public-model'
import { ruilaiAsset } from '../design/ruilai-assets'
import { newsDate } from './news'

type Article = {
  slug?:unknown;category?:unknown;newsSource?:unknown;coverImage?:unknown;coverRevision?:unknown
}
type Story = {
  slug:string;title:string;source:string;scene:string;label:[string,string];asset?:string;alt?:[string,string]
  publishedAt?:string;eventDate?:string;summary?:string;content?:string
}

// R14 / ruilai-d, corp.cjs and the S29–33 source index. These are editorial
// starting points. The public renderers only read text and dates from Posts.
export const ruilaiStories:readonly Story[] = [
  {scene:'RD14',slug:'emergency-drill',title:'直击顺酐装置综合应急演练现场',
    source:'http://sdrlxc.com/2026/gsxw_0623/49.html',label:['安全生产','Safety'],asset:'R-M15',
    alt:['现场演练 · 模拟救护','Emergency drill · Simulated rescue'],
    publishedAt:'2026-06-23',eventDate:'2026-06-05',
    summary:'2026 年 6 月 5 日上午 9 时，一场围绕顺酐装置的综合应急演练在瑞来展开。各部门在岗员工共同参与，现场险情和救护场景均为模拟。',
    content:['七个小组，协同响应','演练从模拟险情开始。应急指挥小组统筹调度，抢险救援、消防救援、警戒疏散等七个专项小组参与。现场救援和人员救护同步展开，环境检测也被纳入此次演练。',
      '回看现场的每一次衔接','演练结束后，参演人员集中复盘，梳理各环节的配合情况和需要改进的细节。公司将结合复盘结果调整预案，继续开展不同场景的应急演练。'].join('\n')},
  {scene:'RD91',slug:'green-factory',title:'瑞来新材料获评德州市绿色工厂',
    source:'http://sdrlxc.com/2026/gsxw_0623/53.html',label:['企业新闻','Company news'],asset:'R-M12',
    alt:['临邑　 /　 生产基地航拍','Linyi / Aerial view of the production site'],
    publishedAt:'2026-06-23',eventDate:'',
    summary:'德州市工业和信息化局公布 2026 年度德州市绿色制造名单，瑞来新材料（山东）有限公司获评市级绿色工厂。',
    content:['从一座工厂到一个园区','在临邑化工产业园，蒸汽既服务厂内生产，也能为周边企业提供热源。瑞来通过能源循环利用系统向周边企业供热，让不同企业之间的用能需求衔接起来。',
      '持续推进节能降耗','此次入选的是德州市级绿色制造名单。瑞来表示，将继续围绕能源利用和资源循环改进生产管理。'].join('\n')},
  {scene:'RD92',slug:'management-systems',title:'瑞来通过三项管理体系认证',
    publishedAt:'2026-06-23',eventDate:'2026-05-18',
    source:'http://sdrlxc.com/2026/gsxw_0623/52.html',label:['质量管理','Quality management']},
  {scene:'RD54',slug:'hrc-visit',title:'HRC 技术人员到访瑞来',
    source:'http://sdrlxc.com/2024/gsxw_0912/42.html',label:['企业新闻','Company news']},
  {scene:'RD54',slug:'first-batch',title:'瑞来顺酐装置产出首批合格产品',
    source:'http://sdrlxc.com/2024/gsxw_0709/41.html',label:['项目进展','Project news'],asset:'R-M17',
    alt:['顺酐项目资料图','Archive image of the maleic anhydride project']},
]

export function ruilaiStoryOrigin(row:Article) {
  if (row.category != null && row.category!=='company_news') return
  return ruilaiStories.find(story=>story.slug===row.slug && story.source===row.newsSource)
}

// A missing or expired editorial revision does not reinstate the original.
export function ruilaiStoryCover(row:Article,lang:Locale,cover?:PortalImage):PortalImage|undefined {
  if (cover || row.coverImage!=null || row.coverRevision!=null) return cover
  const origin = ruilaiStoryOrigin(row)
  const src = ruilaiAsset(origin?.asset)
  if (src && origin?.alt) return {src,alt:origin.alt[lang==='en'?1:0]}
}

export function ruilaiNewsLabel(row:Article,lang:Locale) {
  const en = lang==='en'
  if (row.category==='disclosure') return en ? 'Disclosures' : '公示披露'
  if (row.category==='procurement') return en ? 'Procurement' : '招采公告'
  if (row.category==='industry_news') return en ? 'Industry news' : '行业动态'
  return ruilaiStoryOrigin(row)?.label[en?1:0] ?? (en ? 'Company news' : '企业新闻')
}

export type NewsPhoto = {src:string;alt:string;title:string;caption:string}
export type NewsAlbum = {
  slug:string;title:string;category:string;intro?:string;cover:NewsPhoto;photos:NewsPhoto[]
  report?:string;drill?:boolean;year?:string
}

// The five R14 pictures belong to this specific account of the exercise.
// A different article using the same words, or a replaced cover, is not it.
export function drillAlbum(row:Article & {eventDate?:unknown;publishedAt?:unknown},lang:Locale,report:string):NewsAlbum|undefined {
  if (ruilaiStoryOrigin(row)?.scene!=='RD14' || row.coverImage!=null || row.coverRevision!=null) return
  const en = lang==='en'
  const shots = [
    ['R-M15','转运演练','模拟救护环节，队员使用担架转运模拟伤员。','Rescue drill','The team carries a simulated casualty on a stretcher.'],
    ['R-M13','集合','各小组在顺酐装置区列队。','Assembly','Teams assemble at the maleic anhydride unit.'],
    ['R-M14','现场准备','演练开始前，参演人员检查装备。','Preparations','Participants inspect their equipment before the drill.'],
    ['R-M09','多组协同','演练中的消防救援场景。','Joint response','Fire and rescue teams take part in the exercise.'],
    ['R-M16','现场沟通','演练期间，参演人员在现场交流。','Communication','Participants confer during the exercise.'],
  ]
  const photos = shots.flatMap(([asset,zh,description,title,text])=>{
    const src = ruilaiAsset(asset)
    const caption = en ? text : description
    return src ? [{src,alt:caption,title:en ? title : zh,caption}] : []
  })
  if (photos.length!==shots.length) return
  const day = newsDate(row.eventDate)
  const date = !day ? '' : en ? day+' / ' : day.split('.').map((value,i)=>Number(value)+[' 年 ',' 月 ',' 日，'][i]).join('')
  return {slug:'emergency-drill',drill:true,report,photos,cover:photos[0],year:newsDate(row.publishedAt)?.slice(0,4),
    title:en?'Five views of one drill':'同一场演练的五个镜头',category:en?'Safety':'安全生产',
    intro:date+(en?'Emergency drill at the maleic anhydride unit. All scenes are simulated.':'顺酐装置综合应急演练现场。以下均为演练画面。')}
}
