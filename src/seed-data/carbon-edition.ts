// Copy and asset references from the approved site catalogue, 2026-12-30.
// This pack is used only on explicit adoption. The page renderer has no fallback to it.
import type {GroupSection,GroupTemplate} from '../lib/design/group-template'
import type {Showcase} from '../lib/design/showcase'

const links:Record<string,string>={about:'公司简介',culture:'企业文化',plant:'生产基地',process:'生产工艺',
  institute:'高端碳材料研究院',sustainability:'绿色发展',notices:'公示公告',cooperation:'采购合作',
  feedstock:'原料采购',supplies:'物资采购',tenders:'采购公告',exchange:'交流合作',talent:'人才招聘',
  contact:'联系我们',feedback:'投诉建议',products:'产品中心',compare:'检测指标对比'}
const units=['extraction','refining','coking','calcining']
const metrics=['capital','land','installations','auxiliary']
export const carbonMeasurements=[
  ['capital','产业园项目投资','40.98','亿元'],['land','占地面积','1,208','亩'],
  ['installations','主辅装置','12','套'],['auxiliary','公辅系统单元','18','个'],
  ['extraction','油浆萃取','55','万吨/年'],['refining','富芳烃油加氢精制','40','万吨/年'],
  ['coking','针状焦','18','万吨/年'],['calcining','生焦煅烧','15','万吨/年'],
  ['solar','光伏装机总容量','7','MW'],['area','光伏系统覆盖面积','5','平方米','','万多'],
  ['electricity','年发电量','1,000','千瓦时','约','万'],['savings','年节约电费','260','万元','','余'],
  ['reduction','减少碳排放','6,100','吨','约'],
].map(([key,title,value,unit,prefix='',suffix=''],order)=>({title,order,metric:{key,value,unit,prefix,suffix,scope:''}}))
export const carbonContacts=[
 ['office','联系电话','公司总机','05344233715','','05344225918','中国·山东·临邑县林子镇红坛大街169号'],
 ['market-one','市场开发一部','电极焦、负极焦','05348219609','marketing-1@hythjt.com'],
 ['market-two','市场开发二部','电极焦、负极焦','05348219625','marketing-2@hythjt.com'],
 ['market-service','市场服务部','原料采购、副产品销售','05348219607','market-service@hyshjt.com'],
].map(([key,department,purpose,phone,email,fax='',address=''])=>({key,department,purpose,phone,email,fax,address,
  external:'',hours:'',locale:'zh',verified:true}))
export const marketKeys=carbonContacts.slice(1).map(c=>c.key)
export const plantPhotos=['Cabout-10.jpg','works.webp','C-12.jpg','towers.jpg']
export const stages=[
 ['油浆脱固','油浆脱固后进入油浆萃取阶段。'],['油浆萃取','2025 年，“戊烷脱沥青”技术实现产业化应用。'],
 ['富芳精制','富芳烃油加氢精制'],['针状焦','采用“两炉三塔”工艺。'],['煅烧','生焦煅烧'],
]
const destination=(to:string):Pick<GroupSection,'to'|'showcase'>=>to==='products'?
  {showcase:{kind:'item',destination:to}}:{to}
type Data={body?:string;asset?:string;to?:string;view?:Omit<Showcase,'kind'>}
type Row=[string,string?,string?,string?]
function section(key:string,kind:Showcase['kind'],title:string,d:Data={},rows:Row[]=[]):GroupSection[]{
  const {view,...fields}=d
  return [{key,showcase:{kind,...view},title,...fields},...rows.map(([title,body,asset,to],i)=>{
    const target=to?destination(to):{}
    return {key:key+'-'+(i+1),title,body,asset,to:target.to,showcase:{kind:'item' as const,parent:key,
      ...target.showcase,...(kind==='sequence' && i>0?{facts:[units[i-1]]}:{})}}
  })]
}
const routeRows=(keys:string[]):Row[]=>keys.map(k=>[links[k],undefined,undefined,k])
const related=(...keys:string[])=>section('further','related','相关栏目',{},routeRows(keys))
const notice=(slug:string,asset:string,head:string,body:string,mode:Showcase['kind']='prose')=>[
  ...section('banner','banner',links[slug],{asset}),
  ...section('information',mode,head,{body,to:slug==='notices'?undefined:'exchange',
    view:slug==='notices'?{destination:'news',button:'查看公司新闻'}:{button:'合作留言'}}),
]
const pages:Record<string,GroupSection[]>={
  compare:[...section('report','matrix','油系针状焦检测报告',{body:'官网检测报告按用途列示，未区分粒度和供货批次。',view:{destination:'products',button:'查看产品目录'}})],
  about:[
    ...section('profile','overview','恒源碳材料',{asset:'about1.webp',view:{facts:metrics},
      body:'恒源碳材料股份有限公司成立于 2021 年，位于山东省德州市临邑县省级化工园区。公司以油系碳材料综合开发为定位，向高端碳材料及其产业链延伸。'}),
    ...section('business','prose','从油浆到针状焦',{view:{destination:'products',button:'查看产品目录'},
      body:'公司采用 X-Coker™ 针状焦焦化技术和“两炉三塔”工艺。2023 年 12 月，高端碳材料产业园项目投产试运行，产出第一塔油系针状焦。\n公司主要产品包括针状焦（熟焦）、锂电池负极材料、沥青组分、橡胶增塑剂、工业白油、液化气和硫磺等。'}),
    ...section('history','timeline','发展历程',{asset:'works.webp'},[
      ['2021','恒源碳材料股份有限公司成立。'],['2022.02','高端碳材料产业园项目启动。'],
      ['2023.12','项目投产试运行，产出第一塔油系针状焦。'],['2024','公司在超临界萃取装置上开发“戊烷脱沥青”技术。'],['2025','“戊烷脱沥青”技术实现产业化应用。']]),
    ...related('culture','plant','institute')],
  culture:[...section('principles','values','创新、开放、融合、共赢',{asset:'institute.jpg',view:{eyebrow:'企业文化 · 八字方针'}},[
    ['使命','绿色低碳高质量发展'],['目标','提质量、降成本、稳操作'],
    ['愿景','创新研发，产销联动，质量为先，降本增效，打造中国恒源高端针状焦生产基地。']]),...related('about','talent')],
  plant:[...section('panorama','album','生产基地',{body:'山东 · 德州 · 临邑'},
    ['厂区正门','塔架与管线','生产装置全景','装置近景'].map((t,i)=>[t,undefined,plantPhotos[i]])),
    ...section('installations','capacities','主要生产装置',{to:'process',view:{facts:units}}),...related('about','sustainability')],
  process:[...section('steps','sequence','生产工艺',{to:'plant',view:{caption:'工序示意',button:'查看装置实景'}},
    stages.map(([t,b],i)=>[t,b,'unit'+i+'.webp'])),
    ...section('method','prose','戊烷脱沥青技术',{body:'2024 年，公司在超临界萃取装置上开发“戊烷脱沥青”技术。2025 年，该技术实现产业化应用，沥青收率从 25% 降至 10% 以下。'}),
    ...related('plant','products','compare')],
  institute:[...section('laboratory','chapter','高端碳材料研究院',{asset:'lab.jpg',view:{eyebrow:'技术研发'},
    body:'研究院位于山东省德州市临邑化工产业园区，占地 6,000 平方米，设有研发厂房、实验室和办公室。'}),
    ...section('topics','disclosure','研发内容',{asset:'labroom.jpg'},[
      ['重质油与针状焦','研究重质油溶剂萃取条件，评价加氢催化剂。通过研究针状焦生焦工况和热反应性质、观察显微结构，为生产提供实验数据。'],
      ['中间相沥青','制备中间相沥青组分，开展泡沫炭、中间相沥青炭纤维、中间相沥青基炭/炭复合材料和中间相炭微球等材料的研究。'],
      ['包覆沥青','制备高品质包覆沥青，改善负极材料的首次效率、倍率性能和循环性能。'],
      ['后续开发与应用','开展石墨电极、锂电池负极材料、碳硅负极材料和胶质沥青的后续研发与应用。']]),
    ...section('partners','prose','研发合作',{asset:'bench.webp',body:'研究院与国内三所高校的国家重点实验室开展技术合作，已签署六项重点研发协议。合作方向包括针状焦原料拓展、硅碳复合锂电负极材料、胶质沥青、第三代半导体等。'}),
    ...related('process','compare','talent')],
  sustainability:[...section('solar','impactStory','绿色发展',{asset:'C-12.jpg',view:{facts:['solar']}}),
    ...section('results','measurements','光伏发电数据',{view:{facts:['area','electricity','savings','reduction']}}),
    ...section('generation','prose','光伏发电',{body:'光伏组件主要安装在厂房、办公楼和停车位等区域的顶部。'}),
    ...section('reports','storyLinks','绿色工厂',{},[['省级绿色工厂'],['市级绿色制造']]),...related('plant','about')],
  notices:notice('notices','about1.webp','企业公告','本页暂无可展示的企业公告。','notices'),
  cooperation:[...section('paths','routes','采购合作',{asset:'works.webp'},routeRows(['feedstock','supplies','tenders','exchange'])),
    ...section('service','departments','业务联系',{view:{contacts:['market-service']}}),...related('contact','feedback')],
  feedstock:[...notice('feedstock','C-12.jpg','市场服务部','市场服务部负责原料采购和副产品销售。'),
    ...section('service','departments','业务联系',{view:{contacts:['market-service']}})],
  supplies:notice('supplies','works.webp','采购信息','本页暂无可展示的物资采购信息。'),
  tenders:notice('tenders','towers.jpg','采购招投标','本页暂无可展示的招投标公告。','tenders'),
  exchange:[...section('cooperate','message','交流合作',{asset:'Cabout-10.jpg',to:'contact',view:{button:'公司联系方式'}})],
  talent:[...section('people','banner','人才招聘',{asset:'bench.webp'}),
    ...section('openings','hiring','招聘信息',{body:'本页暂无可展示的招聘岗位。',to:'contact',view:{button:'公司联系方式'}}),
    ...section('researchers','chapter','研究院人才储备',{asset:'labroom.jpg',body:'高端碳材料研究院的专业研发团队由 13 名本科、硕士和博士学历的人员组成。研究院计划继续引进高层次创新型人才，与高校联合培养硕士、博士研究生。',to:'institute',view:{button:'走进研究院'}}),
    ...related('about','culture','institute')],
  contact:[...section('office','location','联系恒源',{asset:'Cabout-10.jpg',view:{contacts:['office']}}),
    ...section('teams','departments','业务联系',{view:{contacts:marketKeys}}),...related('products','feedstock','exchange')],
  feedback:[...section('heading','banner','投诉建议',{asset:'Cabout-10.jpg'}),
    ...section('directions','prose','投诉举报邮箱',{body:'恒源碳材料股份有限公司于 2023 年 2 月 13 日发布《关于设立企业投诉举报邮箱的告知》。投诉举报范围和材料要求请查阅官网原文。\nhytsjb@hyshjt.com'})],
}
export const carbonEdition:GroupTemplate[]=Object.entries(pages).map(([slug,sections])=>({
  scene:'edition-'+slug,slug,lang:'zh',title:links[slug],sections,
}))
