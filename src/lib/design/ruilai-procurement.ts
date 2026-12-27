import type { GroupSection, GroupTemplate } from './group-template'
import type { Locale } from './public-model'

// R14 / ruilai-d / 11 and 12, Ruilai-Complete-Studio/tech.cjs.
// Both sets of instructions live on the same managed page. The approved
// department and its destination are resolved separately on every read.
function branch(lang:Locale,supplies:boolean):GroupSection[] {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  const key = supplies?'rd12-':'rd11-'
  const notes = supplies ? [
    [t('物资名称与用途','Item and intended use'),
      t('写明设备、备件或通用物资的名称和使用部位。已有物料编号时，请一并列出。',
        'Name the equipment, spare parts or supplies, where they are used and any existing material number.')],
    [t('型号与适配范围','Model and compatibility'),
      t('提供品牌、系列、完整型号和规格说明。拟提供替代型号时，请单独列明差异。',
        'Provide the brand, series, full model number and specification. List differences for any proposed substitute separately.')],
    [t('交付与服务','Delivery and service'),
      t('说明可供数量、计量单位、交付周期及配套服务，列出可以随货提供的文件。',
        'Specify the available quantity, unit, lead time, services and documents that can accompany delivery.')],
  ] : [
    [t('原料身份','Material identity'),
      t('列出化学名称、商品名称、品级和形态。单一物质可附 CAS 号，混合物请说明主要组分。',
        'List the chemical and trade names, grade and form. Give the CAS number for a single substance or the main components of a mixture.')],
    [t('规格与安全资料','Specifications and safety documents'),
      t('注明规格书采用的单位、检测方法和版本，并说明能否提供对应的安全技术说明书（SDS）。',
        'State the units, test methods and specification version, and whether a matching safety data sheet (SDS) is available.')],
    [t('供货与报价条件','Supply and quotation terms'),
      t('说明可供数量、计量单位、交付区域和报价有效期，列明含税及运费口径。',
        'State the available quantity, unit, delivery area, quotation validity and whether tax and freight are included.')],
  ]
  return [
    {key:key+'lead',title:supplies?t('物资采购','Supplies procurement'):t('原料采购','Raw material procurement'),
      body:supplies?t('向瑞来提供设备、备件或通用物资','Supply equipment, spares or general supplies to Ruilai'):
        t('向瑞来提供化工原料','Supply chemical raw materials to Ruilai'),
      asset:supplies?'R-M17':'R-M12',alt:supplies?t('2024 年首批顺酐报道配图','First batch of maleic anhydride, 2024'):
        t('瑞来官网园区影像','Industrial park image from the Ruilai website')},
    {key:key+'guide',title:t('联系前请准备','Before getting in touch'),
      body:t('请先简述公司、业务联系人和供货范围。首次沟通时，请勿附上配方、未公开图纸或个人证件。',
        'Introduce your company, business contact and supply range. Please omit formulas, unpublished drawings and personal identification documents from your first enquiry.')},
    ...notes.map(([title,body],i)=>({key:key+'note-'+(i+1),title,body})),
    {key:key+'contact',title:t('如何对接','How to get in touch'),
      body:t('当前没有公开的专属采购联系方式。可先查看联系页，确认对应部门和资料接收方式。',
        'No dedicated procurement contact is currently public. Check the contact page for the department and how to provide information.')},
    {key:key+'more',title:t('其他入口','Other enquiries')},
  ]
}

function procurement(lang:Locale):GroupTemplate {
  return {scene:'RD11',slug:'cooperation',lang,title:lang==='en'?'Procurement':'采购',
    sections:[...branch(lang,false),...branch(lang,true)]}
}

// R14 / ruilai-d / 17 and 75, corp.cjs. The public archive and milestones
// remain owned by the news and disclosure publications, not this template.
function responsibility(lang:Locale):GroupTemplate {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  return {
    scene:'RD17',slug:'responsibility',lang,title:t('社会责任','Social responsibility'),
    sections:[
      {key:'rd17-lead',title:t('社会责任','Social responsibility'),body:t('安全生产、环境信息与质量管理',
        'Workplace safety, environmental information and quality management'),
        asset:'R-M09',alt:t('综合应急演练现场　/　2026.06.05','Emergency drill / 2026.06.05')},
      {key:'rd17-topics',title:t('责任专题','Responsibility topics')},
      {key:'rd17-safety',title:t('安全管理','Safety management'),
        body:t('2026 年 6 月 5 日，瑞来围绕顺酐装置开展综合应急演练。七个专项小组协同参与，演练结束后集中复盘。',
          'On 5 June 2026, seven teams took part in an emergency drill at the maleic anhydride unit and reviewed it together afterwards.'),
        asset:'R-M15',alt:t('应急演练　 /　模拟救护环节','Emergency drill / Simulated rescue')},
      {key:'rd75-lead',title:t('环境保护','Environmental protection'),
        body:t('查阅锂电负极中间体材料项目的环境影响评价公示，按时间了解公示阶段。',
          'Read the environmental impact assessment notices for the lithium battery anode intermediate project in chronological order.')},
      {key:'rd17-quality',title:t('质量管理','Quality management'),
        body:t('管理体系与产品质量资料','Management systems and product quality documents')},
      {key:'rd17-society',title:t('社会参与','Community involvement'),
        body:t('公开报道与活动记录','Public reports and activities')},
      {key:'rd17-records',title:t('公开记录','Public records')},
    ],
  }
}

export const ruilaiProcurementTemplates:GroupTemplate[] = [
  procurement('zh'),procurement('en'),responsibility('zh'),responsibility('en'),
]
