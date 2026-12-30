import type { GroupSection, GroupTemplate } from './group-template'
import type { Showcase } from './showcase'
import type { BrandKey } from './brand-assets'

type Copy={ title:string; body?:string; caption?:string; eyebrow?:string; button?:string; splitAt?:number }
type IndustryCopy={cover:Copy; product:Copy; album:Copy; photos:string[]; process:Copy; steps:Copy[]; research:Copy; topics:Copy[]; impact:Copy; news:string; contact:string}

// Localized design copy is used only when an editor chooses this composition.
// No figures, people, product records, photos or article IDs are seeded here.
const carbon:IndustryCopy={
  cover:{title:'打造中国高端碳材料产业基地',splitAt:6,body:'专注油系针状焦研发与生产',button:'探索产品'},
  product:{title:'油系针状焦',eyebrow:'产品中心',body:'采用 X-Coker™ 针状焦焦化技术和“两炉三塔”工艺。'},
  album:{title:'恒源碳材料',eyebrow:'山东 · 德州 · 临邑',button:'公司简介'},
  photos:['厂区全景','园区正门','装置现场','塔器与管线'],
  process:{title:'从油浆到针状焦',eyebrow:'生产工艺',button:'查看装置实景'},
  steps:[{title:'油浆脱固'},{title:'油浆萃取'},{title:'富芳精制'},{title:'针状焦',body:'采用“两炉三塔”工艺。'},{title:'煅烧'}],
  research:{title:'高端碳材料研究院',eyebrow:'技术研发',button:'走进研究院',
    body:'研究重质油的溶剂萃取条件、针状焦生焦工况及其热反应性质，以实验数据指导生产。'},
  topics:[{title:'重质油组分',body:'研究溶剂萃取条件，评价加氢催化剂，为针状焦原料的选择与精制提供依据。'},
    {title:'生焦与显微结构',body:'研究生焦工况与热反应性质，观察材料的显微结构，再用实验数据指导生产。'},
    {title:'技术转化',body:'研究院与高校国家重点实验室合作，开展针状焦原料拓展、硅碳复合锂电负极材料等研究。'}],
  impact:{title:'绿色工厂',eyebrow:'绿色发展'},news:'恒源动态',contact:'联系恒源',
}
const packs:Partial<Record<BrandKey,IndustryCopy>>={carbon}
export function industryTemplate(name:string,modules:readonly string[],brand?:BrandKey):GroupTemplate {
  const copy=brand && packs[brand] || {
    cover:{title:name},product:{title:'产品中心'},album:{title:'公司简介'},photos:[],
    process:{title:'生产工艺'},steps:[],research:{title:'技术研发'},topics:[],
    impact:{title:'绿色发展'},news:'新闻中心',contact:'联系我们',
  }
  const sections:GroupSection[]=[]
  function add(id:string,{title,body,...options}:Copy,view:Showcase,to?:string) {
    sections.push({key:'industry-'+id,title,body,showcase:{...options,...view},to})
  }
  function items(id:string,values:Copy[]) {
    values.forEach((entry,i)=>add(id+'-'+(i+1),entry,{kind:'item',parent:'industry-'+id}))
  }
  add('cover',copy.cover,{kind:'cover'})
  if (modules.includes('products')) add('samples',copy.product,{kind:'samples'})
  add('gallery',copy.album,{kind:'gallery'},'about')
  items('gallery',copy.photos.map(title=>({title})))
  add('process',copy.process,{kind:'process',initial:Math.min(4,copy.steps.length)||1},'plant')
  items('process',copy.steps)
  add('research',copy.research,{kind:'feature'},'research')
  items('research',copy.topics)
  add('impact',copy.impact,{kind:'impact'})
  if (modules.includes('news')) sections.push({key:'industry-news',title:copy.news,news:4})
  if (modules.includes('procurement')) add('supply',{title:'阳光采购'},{kind:'aside'},'cooperation')
  add('contact',{title:copy.contact},{kind:'contact'},'contact')
  return {scene:'industry',lang:'zh',title:name,slug:'home',sections}
}
