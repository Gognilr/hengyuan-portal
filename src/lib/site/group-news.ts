import { groupAsset } from '../design/group-layout'
import type { Locale, PortalImage } from '../design/public-model'
import { newsDate, newsLabel } from './news'

type Article = { slug?:unknown; newsSource?:unknown; coverImage?:unknown; coverRevision?:unknown }
type Section = 'company' | 'responsibility' | 'party' | 'notices'
type Story = {
  slug:string; title:string; source:string; asset:string; alt:[string,string]
  style:'longform'|'sidelead'|'letter'|'widehero'|'heritage'; scene:[string,string]
  section:Section; related:readonly string[]
}

// R14 group-d/image-sources.json (G-M30–36), media.cjs and the two
// published story catalogues referenced there. No title or body is generated
// for visitors. Only the editor gets the starter title.
const stories:readonly Story[] = [
  {slug:'story-maybank',title:'马来亚银行代表团到访恒源股份，走进生产中控室',
    source:'https://www.hyshjt.com/show-14-286-1.html',asset:'G-M33',
    alt:['马来亚银行代表团与恒源团队在中控室合影','The Maybank delegation and the Hengyuan team in the central control room.'],
    style:'longform',scene:['GD12','GD88'],section:'company',related:['international','story-hibiscus']},
  {slug:'story-soil',title:'恒源股份与杰瑞环境治理签约，推进土壤修复',
    source:'https://www.hyshjt.com/show-14-284-1.html',asset:'G-M35',
    alt:['恒源股份与杰瑞环境治理有限公司土壤修复项目签约现场','Representatives of Hengyuan and Jereh at the signing ceremony.'],
    style:'sidelead',scene:['GD48','GD95'],section:'responsibility',related:['responsibility','story-energy']},
  {slug:'story-hibiscus',title:'恒源炼油获马来西亚首相木槿花奖环保杰出成就奖',
    source:'https://www.hyshjt.com/show-31-281-1.html',asset:'G-M32',
    alt:['首相木槿花奖组委会致恒源炼油的贺信','The award committee’s letter congratulating HRC.'],
    style:'letter',scene:['GD49','GD96'],section:'responsibility',related:['international','responsibility']},
  {slug:'story-dispatch',title:'春节后提货车辆排起长队，恒源碳材年内已发货283车次',
    source:'https://www.hyshjt.com/show-14-267-1.html',asset:'G-M30',
    alt:['春节后在恒源碳材厂区排队的提货车辆','Trucks waiting to collect orders at Hengyuan Carbon Materials.'],
    style:'sidelead',scene:['GD50','GD97'],section:'company',related:['industries/carbon','story-export']},
  {slug:'story-export',title:'恒源碳材首批煅后针状焦出口',
    source:'https://www.hyshjt.com/show-14-259-1.html',asset:'G-M31',
    alt:['恒源碳材园区航拍，首批煅后针状焦出口报道配图','An aerial view of the Hengyuan Carbon Materials plant.'],
    style:'widehero',scene:['GD51','GD98'],section:'company',related:['industries/carbon','story-dispatch']},
  {slug:'story-safety',title:'全国消防日，聚丙烯车间开展应急演练',
    source:'https://www.hyshjt.com/show-14-166-1.html',asset:'G-M34',
    alt:['2020年恒源石化聚丙烯车间消防应急演练','Fire crews take part in the 2020 drill at the polypropylene unit.'],
    style:'widehero',scene:['GD52','GD99'],section:'responsibility',related:['responsibility','story-energy']},
  {slug:'story-study',title:'恒源石化举办党的十九届四中全会精神宣讲会',
    source:'https://www.hyshjt.com/show-14-142-1.html',asset:'G-M36',
    alt:['2019年恒源石化党的十九届四中全会精神宣讲会现场','Employees attend the December 2019 briefing at Hengyuan.'],
    style:'sidelead',scene:['GD53','GD100'],section:'party',related:['about','journal']},
  // R14 设计与业务口径.md, independent report. The photo is a file picture
  // of the offices. The report is not a source of issue dates or numbers.
  {slug:'story-design',title:'恒源搬迁入园项目设计启动会',
    source:'https://www.hyshjt.com/uploadfile/2018/0815/20180815020536975.pdf',asset:'G-M18',
    alt:['恒源办公楼　 / 　资料图片','Hengyuan offices  /  Archive image'],
    style:'heritage',scene:['GD56','GD56'],section:'company',related:['about/history']},
]

export const groupStories:readonly {slug:string;source:string;title:string}[] =
  stories.map(({slug,source,title}) => ({slug,source,title}))

export function groupStory(slug:unknown) {
  return stories.find(story => story.slug === slug)
}

export function groupStoryOrigin(row:Article) {
  const story = groupStory(row.slug)
  return story && row.newsSource === story.source ? story : undefined
}

// Call only on a projected group-brand record. A source is an explicit
// selection, never a URL to render. Suppressed or stale media stays absent.
export function groupStoryCover(row:Article,lang:Locale,cover?:PortalImage):PortalImage|undefined {
  if (cover || row.coverImage != null || row.coverRevision != null) return cover
  const story = groupStoryOrigin(row)
  const src = story && groupAsset(story.asset)
  if (story && src) return {src,alt:story.alt[lang === 'en' ? 1 : 0]}
}

export function groupNewsSection(row:{slug?:unknown;category?:unknown}):Section {
  return row.category === 'procurement' || row.category === 'disclosure' ? 'notices'
    : groupStory(row.slug)?.section ?? 'company'
}

export function groupNewsLabel(row:{slug?:unknown;category?:unknown},lang:Locale) {
  const en = lang === 'en'
  if (row.category === 'industry_news' && !groupStory(row.slug)) return newsLabel(row.category,lang)
  switch (groupNewsSection(row)) {
    case 'responsibility': return en ? 'Responsibility' : '社会责任'
    case 'party': return en ? 'Party affairs' : '党建动态'
    case 'notices': return en ? 'Notices' : '通知公告'
    case 'company': return en ? 'Company news' : '公司要闻'
  }
}

export function groupNewsDate(value:unknown,lang:Locale) {
  const day = newsDate(value)
  if (!day || lang === 'zh') return day
  const [year,month,date] = day.split('.')
  return [Number(date),['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month)-1],year].join(' ')
}
