import type { GroupSection, GroupTemplate } from './group-template'

// R14 / Group-Complete-Studio / media.cjs, industry.cjs. The studio seeds
// ordinary, versioned page blocks. No contact address or recipient is seeded.
export const serviceBranches = ['product','raw','supplies'] as const
export type ServiceBranch = typeof serviceBranches[number]

function contact(en:boolean):GroupTemplate {
  const title = en ? 'Contact us' : '联系我们'
  return {scene:en ? 'GD90' : 'GD14',lang:en ? 'en' : 'zh',slug:'contact',title,eyebrow:'GET IN TOUCH',
    sections:[
      {key:'gd14-lead',title,asset:'G-M09',alt:en ? 'The main entrance to Hengyuan in Linyi County.' : '恒源股份正门'},
      {key:'gd14-board',title:'SWITCHBOARD',body:en
        ? 'When you call, please tell us whether your enquiry concerns products, feedstocks, procurement, recruitment or feedback.'
        : '如需咨询产品、原料采购、物资采购、人才招聘或反馈意见，请在来电时说明业务类别。'},
      {key:'gd14-directory',title:en ? 'How can we help?' : '按事项联系'},
    ]}
}

function section(key:string,title:string,body?:string,to?:string):GroupSection {
  return {key,title,body,to}
}

const before = '首次沟通请先介绍供货范围，无需提供配方、保密图纸或个人证件。'
const services:GroupTemplate = {
  scene:'GD60',lang:'zh',slug:'services',title:'业务中心',eyebrow:'BUSINESS SERVICES',
  sections:[
    section('gd60-lead','业务中心','采购恒源产品，或向恒源供货？请选择对应的业务方向。'),
    {...section('gd61-card','产品咨询','向恒源购买产品或咨询服务'),asset:'G-M02',alt:'碳材料研发'},
    section('gd61-lead','PRODUCT ENQUIRIES','购买恒源产品或咨询服务，请先说明产品名称、用途与希望核实的问题。'),
    section('gd61-intro','选择业务方向','按产品与服务类型查找业务单位。实际供货品种、技术条件与交付安排请向对应单位确认。'),
    section('gd61-1','油系针状焦与相关产品','电极焦和负极焦可咨询市场开发部门。副产品销售由市场服务部门对接。','product-info'),
    section('gd61-2','编织袋与安全阀校验','联系恒源塑编时，请区分包装产品订购与安全阀校验服务。','industries/packaging'),
    section('gd61-3','密封垫片','联系恒源建材时，请说明垫片类型、规格及使用需求。','industries/gaskets'),
    section('gd61-call','希望购买恒源的产品？','请说明产品用途、目标规格与交付地区，再核实当前供应情况。'),
    {...section('gd62-card','原料采购','向恒源供应生产原料'),asset:'G-M10',alt:'临邑园区影像'},
    section('gd62-lead','FEEDSTOCK SOURCING','面向希望向恒源供应生产原料的企业。请向市场服务部说明拟供应的原料。'),
    section('gd62-intro','联系前请准备',before),
    section('gd62-1','原料名称与来源','请提供原料全称、来源和供货单位。混合物请说明主要组分。'),
    section('gd62-2','质量与资料','说明主要质量指标、单位与检验方法，以及能够提供的规格和质量文件。'),
    section('gd62-3','交付安排','列明供货数量、计量单位、交付区域与周期。实际收货地点另行确认。'),
    section('gd62-call','联系市场服务部','请向总机说明“原料采购”。本页的资料准备建议不代表已发出采购需求。'),
    {...section('gd63-card','物资采购','提供设备、备件或通用物资'),asset:'G-M04',alt:'装置与管线'},
    section('gd63-lead','EQUIPMENT & SUPPLIES','面向设备、备件及通用物资供应商。请先确认项目要求与材料接收方式。'),
    section('gd63-intro','核对物资信息',before),
    section('gd63-1','类别与规格','写明物资名称、用途、型号、计量单位和必要的配套要求。'),
    section('gd63-2','交付与服务','说明交付周期、服务区域和可提供的质量证明。替代产品请单列型号差异。'),
    section('gd63-3','登记与递交','请先向物资采购业务部门核实是否有对应的采购事项，再确认登记渠道和递交要求。'),
    section('gd63-call','确认物资采购渠道','请向总机说明物资类别和拟联系部门。具体采购计划、报名条件及期限以对应项目公告为准。'),
    section('gd60-other','其他事项'),
    section('gd60-call','需要帮助？','请说明业务类别和希望联系的单位，便于总机协助转接。'),
  ],
}

const information:GroupTemplate = {
  scene:'GD38',lang:'zh',slug:'product-info',title:'产品资料',eyebrow:'PRODUCT INFORMATION',
  sections:[
    section('gd38-lead','产品资料','按产品进入相应业务单位，获取适用的技术资料或联系业务人员。'),
    {...section('gd38-photo','恒源碳材　/　煅后电极焦'),asset:'G-M07',alt:'煅后电极焦'},
    section('gd38-product','油系针状焦','请选择关注的用途，便于确认材料所属类别。'),
    section('gd38-application-1','石墨电极本体','电极焦'),
    section('gd38-application-2','电极接头','接头焦'),
    section('gd38-application-3','锂电负极材料','负极焦'),
    section('gd38-material','可咨询资料','产品规格、指标口径与适用条件'),
    section('gd38-other','其他业务资料'),
    section('gd38-1','海外炼化','交通燃料与化工原料请查阅恒源炼油资料。','international/products'),
    section('gd38-2','包装与设备服务','编织袋和安全阀校验分别受理，请选择对应服务。','industries/packaging'),
    section('gd38-3','工业密封','垫片定制与图样事宜请联系恒源建材。','industries/gaskets'),
    section('gd38-members','切换业务单位',undefined,'about/members'),
    section('gd38-directory','产品索引',undefined,'industries/directory'),
    section('gd38-overview','油系针状焦',undefined,'industries/needle-coke'),
    section('gd38-next','业务中心',undefined,'services'),
  ],
}

// GD70's review-only disclaimer and mock system state must never become a
// public policy. The page owner supplies the scope and any browsing notice.
const privacy:GroupTemplate = {
  scene:'GD70',lang:'zh',slug:'privacy',title:'隐私说明',eyebrow:'PRIVACY NOTICE',
  sections:[
    section('gd70-lead','隐私说明'),
    section('gd70-browse','站内浏览'),
    section('gd70-contact','联系企业','请先核实企业主体与接洽人。咨询时只需说明相关业务，避免向无关人员提供个人证件、账户资料或商业秘密。','contact'),
    section('gd70-leave','前往其他站点','成员企业与海外业务可能有独立的网站和信息接收渠道。访问前请核实网站名称与所属单位，并阅读对应的隐私说明。'),
    section('gd70-feedback','投诉与举报','请将普通投诉和违规线索分开处理。涉及举报时，先核对企业公布的受理范围以及资料接收渠道。'),
    section('gd70-index','查看网站地图',undefined,'sitemap'),
  ],
}

export const serviceTemplates:readonly GroupTemplate[] = [contact(false),contact(true),information,services,privacy]
