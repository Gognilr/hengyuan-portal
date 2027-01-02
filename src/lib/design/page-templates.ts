import type { BlockType } from './block-contracts'
import type { PageRole, StandardVariant } from './registry'

type Layout = { [K in BlockType]: { type:K; variant:StandardVariant<K> } }[BlockType]
type TemplateSection = Layout & { title:string; items?:readonly string[]; sourceMode?:'manual'|'enterpriseUnits' }
export type PageTemplate = {
  scene:string
  title:string
  roles:readonly PageRole[]
  sections:readonly TemplateSection[]
}

// A template supplies structure and section headings only. References, assets,
// measurements and form definitions are selected within the destination site.
export const pageTemplates:readonly PageTemplate[] = [
  {scene:'T01',title:'集团双城画报首页',roles:['home'],sections:[
    {type:'hero',variant:'fullCarousel',title:'集团概览',items:['产业布局','企业文化']},
    {type:'industryShowcase',variant:'applicationStories',title:'生产基地',items:['基地一','基地二']},
    {type:'industryShowcase',variant:'horizontalAccordion',title:'产业布局',items:['主营业务','相关产业','服务领域']},
    {type:'newsFeed',variant:'threeColEditorial',title:'新闻精选'},
    {type:'editorialSplit',variant:'cultureStrip',title:'企业文化',items:['使命','愿景','价值观']},
  ]},
  {scene:'T02',title:'材料选型与指标对照首页',roles:['home'],sections:[
    {type:'hero',variant:'productFocus',title:'重点产品'},
    {type:'specComparison',variant:'dualUsageCards',title:'核心指标对照'},
    {type:'productCatalog',variant:'usageFinder',title:'全品类检索'},
    {type:'editorialSplit',variant:'mediaRight',title:'研发实验室'},
    {type:'statsMetrics',variant:'sharedEnterpriseRef',title:'基地数据'},
    {type:'newsFeed',variant:'minimalDateRows',title:'最新动态'},
  ]},
  {scene:'T03',title:'现代化工产品图谱首页',roles:['home'],sections:[
    {type:'hero',variant:'productFocus',title:'产品图谱'},
    {type:'productCatalog',variant:'precisionTwoCol',title:'重点产品形态'},
    {type:'industryShowcase',variant:'applicationStories',title:'行业应用',items:['应用领域','应用案例']},
    {type:'mediaGallery',variant:'plantSwitcher',title:'厂区实景',items:['厂区全景','生产现场']},
    {type:'statsMetrics',variant:'dividerWall',title:'发展里程碑'},
    {type:'resourceSearch',variant:'quickSearchBar',title:'资料快捷检索'},
    {type:'newsFeed',variant:'featuredAndList',title:'企业动态'},
  ]},
  {scene:'T04',title:'企业概况与历程页',roles:['standard'],sections:[
    {type:'hero',variant:'textMasthead',title:'企业概况'},
    {type:'editorialSplit',variant:'mediaLeft',title:'企业简介'},
    {type:'statsMetrics',variant:'sharedEnterpriseRef',title:'企业数据'},
    {type:'processTimeline',variant:'milestoneTimeline',title:'发展历程',items:['企业创立','发展节点']},
    {type:'industryShowcase',variant:'memberDirectory',title:'成员单位',sourceMode:'enterpriseUnits'},
  ]},
  {scene:'T05',title:'研发创新与质量检测页',roles:['standard'],sections:[
    {type:'editorialSplit',variant:'mediaRight',title:'研发实验室'},
    {type:'statsMetrics',variant:'dividerWall',title:'研发数据'},
    {type:'specComparison',variant:'fullMatrixLink',title:'检验方法与指标'},
    {type:'resourceSearch',variant:'categoryEntryCards',title:'资质与资料'},
  ]},
  {scene:'T06',title:'安全环保与社会责任页',roles:['standard'],sections:[
    {type:'hero',variant:'fullCarousel',title:'社会责任',items:['安全与环保']},
    {type:'industryShowcase',variant:'horizontalAccordion',title:'责任专题',items:['安全','环保','质量','公益']},
    {type:'newsFeed',variant:'procurementSplit',title:'环保与合规公示'},
  ]},
  {scene:'T07',title:'商务联系与部门目录页',roles:['contact'],sections:[
    {type:'contactHub',variant:'officialQrLinks',title:'总部联系方式'},
    {type:'contactHub',variant:'hqAndDepartments',title:'部门直达'},
    {type:'intakeForm',variant:'businessInquiry',title:'商务咨询'},
    {type:'ctaBanner',variant:'subtleDividerStrip',title:'常见问题'},
  ]},
  {scene:'T08',title:'采购与供应商合作页',roles:['standard','feature'],sections:[
    {type:'contactHub',variant:'procurementChannels',title:'采购合作',items:['原料','物资','合作']},
    {type:'intakeForm',variant:'localChecklist',title:'供货准备清单'},
    {type:'newsFeed',variant:'procurementSplit',title:'招采公告'},
    {type:'ctaBanner',variant:'navyFullWidth',title:'供方入库'},
  ]},
  {scene:'T09',title:'基地图文导览页',roles:['feature'],sections:[
    {type:'contactHub',variant:'procurementChannels',title:'点位目录',items:['起点','下一站']},
    {type:'processTimeline',variant:'topologyTrack',title:'工序导览',items:['工序一','工序二']},
    {type:'industryShowcase',variant:'memberDirectory',title:'延伸阅读',sourceMode:'manual',items:['相关专题','相关产品']},
  ]},
  {scene:'T10',title:'企业期刊与应用专题页',roles:['feature'],sections:[
    {type:'industryShowcase',variant:'applicationStories',title:'应用选型',items:['应用场景','选型说明']},
    {type:'productCatalog',variant:'categoryFourCol',title:'关联产品与形态'},
    {type:'resourceSearch',variant:'categoryEntryCards',title:'专题资料'},
  ]},
]
