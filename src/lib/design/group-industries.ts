import type { GroupSection, GroupTemplate } from './group-template'
import type { PortalItem } from './public-model'

// R14 / group-d / Group-Complete-Studio/industry.cjs. These are studio
// starting values only. The visitor reads published blocks and relationships.
const industry = 'industries'
const carbon = 'industries/carbon'
const packaging = 'industries/packaging'
const directory = 'industries/directory'
const bags = 'industries/woven-bags'
const valves = 'industries/valve-testing'
const gaskets = 'industries/gaskets'
const coke = 'industries/needle-coke'
const park = 'industries/linyi'
const overseas = 'international'
const refinery = 'international/refinery'
const trade = 'international/trade'
const fuels = 'international/products'
const distribution = 'international/distribution'
const reports = 'international/news'
const members = 'about/members'
const contact = 'contact'
const packagingContact = 'contact/woven-bags'
const valveContact = 'contact/valve-testing'
const gasketContact = 'contact/gaskets'
const info = 'product-info'
const gallery = 'gallery'
const history = 'about/history'
const jetty = 'about/jetty'
export const industryEntryRoutes = {directory,members} as const

// D02 changes the two directory labels only. Match the published destination
// and original copy, not the row number or the refinery's "Products" label.
export function localIndustryItems(items:readonly PortalItem[],key:'gd05-tabs'|'gd05-hops',href:string,en:boolean) {
  const tab = key === 'gd05-tabs'
  const from = tab ? en ? 'Products' : '产品与服务' : en ? 'Products & services' : '产品与服务索引'
  const title = tab ? en ? 'Local products' : '本站产品与服务' : en ? 'Local product index' : '本站产品与服务索引'
  return items.map(item => item.href === href && !item.disabledReason && item.title === from
    ? {...item,title} : item)
}

function block(key:string,title:string,body?:string,to?:string,label?:string,photo?:[number,string]):GroupSection {
  return { key,title,body,to,label,...(photo && {asset:'G-M'+String(photo[0]).padStart(2,'0'),alt:photo[1]}) }
}
function links(key:string,title:string,...entries:[string,string][]):GroupSection {
  return {key,title,links:entries.map(([title,to]) => ({title,to}))}
}
function template(n:number,slug:string,eyebrow:string,sections:GroupSection[],en=false):GroupTemplate {
  const prefix = 'gd'+String(n).padStart(2,'0')+'-'
  return {scene:'GD'+String(en ? n+76 : n).padStart(2,'0'),lang:en ? 'en' : 'zh',
    slug,title:sections[0].title,eyebrow,sections:sections.map(s => ({...s,key:prefix+s.key}))}
}
const cross = (first:string,a:string,second:string,b:string,en=false) =>
  links('cross',en ? 'Explore next' : '继续浏览',[first,a],[second,b])
const hops = (en=false) => links('hops',en ? 'Business directory' : '业务入口',
  [en ? 'Products & services' : '产品与服务索引',directory],[en ? 'Business directory' : '成员企业与业务单位',members],
  [en ? 'Contact us' : '联系恒源',contact])
const brief = (title:string,first:[string,string],second:[string,string]) => [
  block('brief',title),block('brief-main',first[0],undefined,first[1]),block('brief-next',second[0],undefined,second[1]),
]
function entry(key:string,category:string,title:string,body:string,to:string,label?:string,photo?:[number,string]) {
  return [block(key+'-category',category),block(key,title,body,to,label,photo)]
}
function uses(en=false) {
  return [block('uses',en ? 'Where the coke is used' : '三种用途，三类针状焦'),
    ...entry('electrode',en ? 'Electrode body' : '石墨电极本体',en ? 'Electrode coke' : '电极焦',
      en ? 'Used for the body of ultra-high-power graphite electrodes.' : '用于制造超高功率石墨电极，服务于电弧炉炼钢。',info),
    ...entry('nipple',en ? 'Electrode joint' : '石墨电极接头',en ? 'Nipple coke' : '接头焦',
      en ? 'Used in the threaded nipples that join electrode sections.' : '用于制造连接电极本体的接头。',info),
    ...entry('anode',en ? 'Lithium-ion batteries' : '锂电池负极材料',en ? 'Anode coke' : '负极焦',
      en ? 'A feedstock for lithium-ion battery anode materials.' : '用于制备锂电池负极材料。',info)]
}
function oil(en=false) {
  return [block('families',en ? 'Fuels and feedstocks' : '交通燃料与化工原料'),
    ...entry('road',en ? 'Road' : '公路交通',en ? 'Petrol and diesel' : '汽油与柴油',
      en ? 'Transport fuels for road vehicles.' : '面向道路交通的燃料产品。',fuels),
    ...entry('jet',en ? 'Aviation' : '航空运输',en ? 'Jet fuel' : '航空燃料',
      en ? 'Aviation fuel from Port Dickson.' : '波德申炼厂生产的航空燃料。',fuels),
    ...entry('lpg',en ? 'Energy' : '能源产品',en ? 'LPG' : '液化石油气',
      en ? 'Liquefied petroleum gas.' : '炼厂燃料产品中的液化石油气（LPG）。',fuels),
    ...entry('chemicals',en ? 'Chemicals' : '化工原料',en ? 'Light naphtha and propylene' : '轻石脑油与丙烯',
      en ? 'Feedstocks for downstream chemical production.' : '作为原料进入下游化工生产。',fuels)]
}
const shipping = (en=false) => block('shipping',en ? 'From refinery to market' : '从炼厂走向市场',
  en ? 'A multi-product pipeline links the refinery to the Klang Valley Distribution Terminal and Kuala Lumpur International Airport. Products also move by road and sea.'
    : '多产品管道连接波德申炼厂、巴生谷配送终端与吉隆坡国际机场。公路和海运也将油品送往马来西亚其他地区。',
  distribution,en ? 'Explore distribution' : '了解运输与配送',[43,en ? 'Coastal pipelines and personnel' : '海边管道与作业人员'])
const capacity = (en=false) => block('capacity','120,000',en ? 'barrels per day　 ·　 rated capacity' : '桶 / 日　　炼厂额定加工能力')

function mainIndustries(en:boolean) {
  const v = (zh:string,english:string) => en ? english : zh
  return [
    template(5,industry,'HENGYUAN　/　INDUSTRIES',[
      block('lead',v('产业布局','Our industries'),v('从山东临邑，到马六甲海峡沿岸','From Shandong to the Strait of Malacca')),
      block('linyi',v('高端碳材料','Carbon materials'),v('山东 · 临邑','Linyi, China'),carbon,undefined,[10,v('临邑产业园航拍','Aerial view of the park in Linyi')]),
      block('port',v('海外炼化','Refining'),v('马来西亚 · 波德申','Port Dickson, Malaysia'),overseas,undefined,[28,v('波德申炼厂夜景','Port Dickson refinery at dusk')]),
      links('tabs',v('产业全景','Overview'),[v('产品与服务','Products'),directory],[v('成员企业','Directory'),members],[v('业务咨询','Enquiries'),contact]),
      block('carbon',v('恒源碳材','Hengyuan Carbon'),v('在山东临邑，石油系原料成为高端碳材料的起点。电极焦、接头焦和负极焦，分别走向石墨电极及其接头、锂电池负极材料。',
        'In Linyi, petroleum feedstocks are the starting point for needle coke used in graphite electrodes, electrode joints and battery anodes.'),
        coke,v('了解油系针状焦','Needle coke'),[4,v('装置塔架与管线','Towers and pipelines')]),
      block('park',v('探访产业园','The park'),undefined,park),
      block('refining',v('恒源炼油','Hengyuan Refining'),v('在马来西亚，波德申炼厂把原油加工成汽油、柴油和航空燃料等产品，并向化工行业提供轻石脑油和丙烯等原料。',
        'The Port Dickson refinery in Malaysia produces petrol, diesel and jet fuel, as well as light naphtha and propylene for the chemical industry.'),
        fuels,v('交通燃料与化工原料','Products'),[42,v('波德申海侧作业区','Coastal operations at Port Dickson')]),
      block('refinery',v('走进波德申','Refinery'),undefined,refinery),
      block('business',v('贸易与配套业务','Trade and services')),
      ...entry('trade',v('恒源国际','MHIL'),v('国际贸易','International trade'),v('马来西亚区域贸易与业务联络。','Regional trade in Malaysia.'),trade,undefined,
        [37,v('临邑与波德申双城地球','Linyi and Port Dickson')]),
      ...entry('bags',v('恒源塑编','Hengyuan Packaging'),v('编织袋生产','Woven bags'),v('按包装用途、袋型尺寸与印刷要求咨询。','Packaging requirements, sizes and print.'),bags,undefined,
        [38,v('编织纹理示意','Illustrative weave')]),
      ...entry('valves',v('恒源塑编','Hengyuan Packaging'),v('安全阀校验','Safety valve testing'),v('了解校验项目、受理范围与预约方式。','Testing services and scheduling enquiries.'),valves),
      ...entry('gaskets',v('恒源建材','Hengyuan Jiancai'),v('密封垫片','Industrial gaskets'),v('面向管道法兰、换热器等设备的密封需求。','Gaskets for flange joints and heat exchangers.'),gaskets,undefined,
        [46,v('金属缠绕垫造型示意','Illustrative spiral wound gasket')]),
      hops(en),
      block('plain',v('产业布局','Our industries'),v('从山东临邑的高端碳材料，到马来西亚波德申的海外炼化。','From Shandong to the Strait of Malacca')),
      block('plain-linyi',v('临邑','Linyi'),v('恒源碳材生产油系针状焦，主要面向石墨电极及其接头和锂电池负极材料。','In Linyi, petroleum feedstocks are the starting point for needle coke used in graphite electrodes, electrode joints and battery anodes.'),coke,v('油系针状焦','Needle coke')),
      block('plain-park',v('临邑产业园','The park'),undefined,park),
      block('plain-port',v('波德申','Port Dickson'),v('恒源炼油在马来西亚生产交通燃料、液化石油气和化工原料。','The Port Dickson refinery in Malaysia produces petrol, diesel and jet fuel, as well as light naphtha and propylene for the chemical industry.'),fuels,v('炼厂产品','Products')),
      block('plain-distribution',v('运输与配送','Distribution'),undefined,distribution),
    ],en),
    template(6,carbon,'CARBON MATERIALS',[
      block('lead',v('恒源碳材','Hengyuan Carbon'),v('从石油系原料出发，走向石墨电极与锂电池负极材料。','Petroleum needle coke for graphite electrodes and lithium-ion battery anode materials.'),
        undefined,undefined,[3,v('临邑生产装置','Production facilities in Linyi')]),
      block('location',v('中国 · 山东临邑','Linyi, Shandong, China')),
      block('founded',v('2021 年','2021'),v('恒源碳材料股份有限公司成立','Company founded')),
      block('area',v('1,208 亩','1,208 mu'),v('公司占地面积','Site area')),
      block('scale',v('30 万吨 / 年','300,000 t/y'),v('针状焦装置规模','Needle coke design capacity')),
      block('park',v('高端碳材料产业园','Carbon materials park'),v('2022 年 2 月，园区项目在山东省德州市临邑县启动建设。2023 年 12 月，项目进入试运行，产出首塔油系针状焦。',
        'Construction began in Linyi County in February 2022. The park produced its first batch of petroleum needle coke during trial operations in December 2023.'),
        park,v('查看园区历程','Explore the park'),[10,v('临邑产业园航拍','Aerial view of the park in Linyi')]),
      ...uses(en),
      block('research',v('从原料到样品','From feedstock to sample'),v('研究人员通过样品对比，观察不同原料特性与针状焦品质之间的关系。','Researchers compare samples to understand how different feedstocks affect needle coke quality.'),
        'innovation',v('走进研究院','Explore the institute'),[2,v('科研人员观察样品','Researchers examining a sample')]),
      cross(v('产业布局','Industries'),industry,v('产品资料与咨询','Product enquiries'),info,en),
    ],en),
    template(7,packaging,'PACKAGING & SERVICES',[
      block('lead',v('恒源塑编','Hengyuan Packaging'),v('包装采购与设备维护，两种需求分别对接。','Find woven packaging or enquire about safety valve testing.'),
        undefined,undefined,[38,v('编织纹理示意','Illustrative weave')]),
      block('caption',v('编织纹理示意','Illustrative weave')),
      links('tabs',v('业务概览','Overview'),[v('编织袋生产','Woven bags'),bags],[v('安全阀校验','Valve testing'),valves]),
      block('bags',v('编织袋生产','Woven bags'),v('从拉丝、圆织到裁剪、印刷与缝制，编织袋的生产围绕具体包装需求展开。咨询时可说明盛装物、袋型、尺寸和印刷要求。',
        'From tape production and weaving to cutting, printing and sewing, the process follows the packaging brief. Tell us what you pack, the bag size and your printing needs.'),
        bags,v('咨询包装需求','Packaging enquiries'),[22,v('恒源塑编车间卷料与生产线','Packaging rolls on the production line')]),
      block('valves',v('安全阀校验','Safety valve testing'),v('恒源石化安全阀校验中心成立于 2010 年 11 月。请先确认设备类型、所需项目和当期受理范围，再与中心沟通送检安排。',
        'The safety valve testing centre dates to November 2010. Confirm the valve type and current scope of services with the centre before arranging delivery.'),
        valves,v('了解校验服务','Testing enquiries')),
      block('valves-caption',v('仪表示意','Instrument illustration')),
      cross(v('产品与服务索引','Product index'),directory,v('密封垫片','Gaskets'),gaskets,en),
    ],en),
    template(8,overseas,'HENGYUAN INTERNATIONAL',[
      block('lead',v('马来西亚炼化','Refining in Malaysia'),v('马六甲海峡沿岸，波德申炼厂的灯火照亮海岸。','On the Strait of Malacca, the Port Dickson refinery lights up the coast.'),
        undefined,undefined,[28,v('波德申炼厂夜景','Port Dickson refinery at dusk')]),
      block('location',v('马来西亚 · 森美兰州 · 波德申','Port Dickson, Negeri Sembilan')),
      links('tabs',v('业务概览','Overview'),[v('炼厂产品','Products'),fuels],[v('运输与配送','Distribution'),distribution],[v('国际贸易','Trade'),trade]),
      block('locator',v('波德申炼厂','Port Dickson refinery'),v('2016 年 12 月，马来西亚恒源国际完成对壳牌马来西亚炼油有限公司的控股权收购。后者更名为恒源炼油有限公司（HRC）。',
        'In December 2016, Malaysia Hengyuan International Limited acquired a controlling stake in Shell Refining Company (Federation of Malaya) Berhad, later renamed Hengyuan Refining Company Berhad.'),
        refinery,v('走进炼厂','Explore the refinery'),[37,v('临邑与波德申双城地球','Linyi and Port Dickson')]),
      capacity(en),
      block('spot','Port Dickson　 /　 Malaysia'),
      block('plain',v('马来西亚','Malaysia'),v('森美兰州 · 波德申','Port Dickson, Negeri Sembilan'),jetty,v('查看沿海作业影像','Meet the people')),
      block('coast',v('马六甲海峡沿岸','On the Strait of Malacca')),
      ...oil(en),shipping(en),
      block('people',v('海边的工作日','Down by the water'),v('沿着栈桥走向海面，从一线员工的视角，看看波德申炼厂的日常。',
        'Along the jetty, a look at everyday work at the Port Dickson refinery through the eyes of the people on site.'),
        jetty,v('一线纪实','Meet the people'),[41,v('临海管线栈桥上的作业人员','Workers on the jetty')]),
      cross(v('产业布局','Industries'),industry,v('海外动态','Overseas news'),reports,en),
    ],en),
  ]
}

export const industryTemplates:GroupTemplate[] = [
  ...mainIndustries(false),...mainIndustries(true),
  template(26,members,'BUSINESS DIRECTORY',[
    block('lead','成员企业与业务单位','按业务查找企业，或直接从产品和服务进入。'),
    // Published C04 cards own unit identities, grouping, businesses and site permissions.
    block('archive','往期企业资料','恒源玉器　/　原网站玉器加工栏目存档',history,'查阅企业沿革'),hops(),
  ]),
  template(27,trade,'MALAYSIA  /  MHIL',[
    block('lead','国际贸易','以马来西亚为支点，恒源国际开展区域贸易，面向有跨境业务需求的合作方。',undefined,undefined,[37,'临邑与波德申双城地球']),
    block('location','马来西亚恒源国际有限公司'),
    block('intro','马来西亚恒源国际','2016 年 12 月，马来西亚恒源国际有限公司（MHIL）完成对壳牌马来西亚炼油有限公司的控股权收购。2017 年，恒源在马来西亚开展区域贸易业务。',history,'查看海外发展历程'),
    ...brief('洽谈贸易合作',['联系恒源国际',contact],['查看业务目录',members]),
    block('step-1','产品和用途','说明关注的品类及用途，便于找到相应的业务人员。'),
    block('step-2','交付需求','可先说明拟交付地区、时间和数量范围，供双方讨论。'),
    block('step-3','联络方式','留下单位名称与工作联系方式。具体供货与交易条件由双方另行确认。'),
    block('pan','波德申炼厂',undefined,refinery,'查看炼厂与产品',[40,'波德申炼厂储罐与炼油装置']),
    cross('海外业务',overseas,'运输与配送',distribution),
  ]),
  template(28,bags,'HENGYUAN PACKAGING',[
    block('lead','编织袋生产','一束扁丝交错成布。从包装的用途出发，了解袋型、尺寸和印刷需求。',undefined,undefined,[22,'恒源塑编车间卷料与生产线']),
    block('location','恒源塑编'),
    block('fabric','从扁丝到编织布','拉丝后，扁丝在圆织设备上交织成布。根据包装要求，编织布再经过裁剪、印刷与缝制，成为不同规格的编织袋。',packaging,'查看生产现场',[38,'编织纹理示意']),
    block('fabric-caption','纹理示意'),
    block('floor','走进塑编车间','不同的盛装物、使用场景和包装方式，对袋型、开口和印刷有不同要求。把用途和现有样袋的基本信息告诉包装团队，有助于讨论适合的方案。',packagingContact,'包装业务咨询',[23,'塑编车间线轴与织机']),
    ...brief('咨询前，准备这三项',['咨询编织袋',packagingContact],['了解恒源塑编',packaging]),
    block('step-1','包装用途','盛装物类别、预期单袋装量及使用场景。'),
    block('step-2','袋型与尺寸','所需袋型、长度、宽度，尺寸请标明单位。'),
    block('step-3','印刷与交付','印刷区域、颜色要求、预计数量与期望到货时间。'),
    cross('产品与服务索引',directory,'安全阀校验',valves),
  ]),
  template(29,valves,'SAFETY VALVE SERVICES',[
    block('lead','安全阀校验','面向设备管理与检维修人员，提供校验项目与送检安排咨询。'),
    block('location','恒源塑编'),block('caption','仪表示意'),
    block('intro','恒源石化安全阀校验中心','中心成立于 2010 年 11 月，业务介绍包括安全阀定压校验、修复与密闭性测试。具体项目及当期资质覆盖范围，请在送检前与中心确认。',packaging,'了解恒源塑编'),
    ...brief('预约与受理',['咨询校验项目',valveContact],['联系总机',contact]),
    block('step-1','说明设备情况','提供阀门型号、公称尺寸和工作介质等基本信息。'),
    block('step-2','确认项目范围','说明校验需求，请中心核对当前资质、受理范围与资料要求。'),
    block('step-3','沟通送检安排','确认受理后，再与中心约定送检方式、时间和交接事项。'),
    block('strap','需要咨询编织袋？','包装业务单独受理，可直接查看袋型、印刷和交付需求。',bags,'编织袋生产'),
    cross('恒源塑编',packaging,'密封垫片',gaskets),
  ]),
  template(30,gaskets,'INDUSTRIAL GASKETS',[
    block('lead','密封垫片','面向管道法兰、换热器等设备的密封需求，提供垫片产品与定制咨询。',undefined,undefined,[46,'金属缠绕垫造型示意']),
    block('location','恒源建材'),block('caption','金属缠绕垫造型示意'),
    block('company','恒源建材','1999 年，恒源建材创办垫片车间。产品包括金属缠绕垫片、复合垫片和异形密封垫片，服务于工业设备的安装与检维修。',gasketContact,'了解定制需求',[19,'恒源建材密封垫片']),
    block('company-caption','官网原图'),block('range','按垫片类型了解'),
    ...entry('metal','金属缠绕','金属缠绕垫片','请说明所用设备、规格、配套标准及材料要求。',gasketContact),
    ...entry('compound','复合结构','复合垫片','需确认配套部位、结构、尺寸和材质。',gasketContact),
    ...entry('custom','定制形状','异形密封垫片','可先说明形状与使用部位，再确认图样交接方式。',gasketContact),
    block('strap','图样与定制咨询','请先与业务人员确认资料交接渠道。涉及设备结构或商业信息的图纸，请勿通过公共页面上传。',gasketContact,'联系业务人员'),
    block('inquiry','产品咨询',undefined,info),
    cross('产品与服务索引',directory,'安全阀校验',valves),
  ]),
  template(31,park,'LINYI　/　SHANDONG',[
    block('lead','临邑高端碳材料产业园','2023 年 12 月，园区进入试运行，首塔油系针状焦在这里产出。',undefined,undefined,[10,'临邑高端碳材料产业园航拍']),
    block('location','中国 · 山东省德州市临邑县'),
    block('intro','从老厂区到产业园','2020 年，恒源股份实施退城入园转型升级。次年，恒源碳材料股份有限公司成立。2022 年 2 月，高端碳材料产业园项目启动建设。',history,'查看完整历程'),
    block('pan','建设中的产业园',undefined,gallery,'查看园区影像',[21,'建设中的临邑产业园']),
    block('choices','园区里的三处现场'),
    block('production','生产装置','从石油系原料到油系针状焦。',coke,undefined,[1,'蓝天与装置全景']),
    block('lab','实验室','通过样品对比，研究原料和产品的关系。','innovation/sample',undefined,[8,'实验室、仪器与人员']),
    block('company','恒源碳材','了解恒源碳材料股份有限公司。',carbon,undefined,[5,'恒源碳材办公楼与广场']),
    block('research','从一份样品开始','高端碳材料研究院关注针状焦原料利用与产品品质，研究人员在一次次样品对比中寻找答案。','innovation/sample','阅读研究专题',[2,'科研人员观察样品']),
    cross('恒源碳材',carbon,'油系针状焦',coke),
  ]),
  template(32,refinery,'PORT DICKSON REFINERY',[
    block('lead','波德申炼厂','从马六甲海峡沿岸的装置与储罐，到连接海岸的栈桥。',undefined,undefined,[40,'晴天储罐与炼油装置宽景']),
    block('location','马来西亚 · 森美兰州'),capacity(),
    block('feature','恒源炼油有限公司','Hengyuan Refining Company Berhad（HRC）在马来西亚森美兰州波德申经营炼厂。炼厂生产交通燃料，并供应下游化工原料。',fuels,'查看炼厂产品'),
    block('refinery','装置与产品','炼厂的主要产品包括汽油、柴油、航空燃料、液化石油气，以及轻石脑油和丙烯。',fuels,'认识两类产品',[45,'波德申炼厂装置区塔器']),
    block('coast','走向海岸','沿着波德申炼厂的海侧作业区，从陆地上的装置群走向临海的管线与栈桥。',distribution,'了解运输与配送',[42,'临海作业区、栈桥、管线与现场人员']),
    block('people','在现场，守好每一班岗','从装置区巡检到现场仪表核对，跟随一线员工了解炼厂的工作日常。','responsibility/safety','了解现场安全',[39,'装置区仪表与工作人员']),
    cross('马来西亚炼化',overseas,'海外动态',reports),
  ]),
  template(33,fuels,'HRC　/　PRODUCTS',[
    block('lead','交通燃料与化工原料','看一座炼厂的产品，怎样走向道路、机场与化工生产。',undefined,undefined,[45,'波德申炼厂装置区塔器']),
    block('location','恒源炼油有限公司 · 波德申炼厂'),
    ...oil().map(s => s.to === fuels ? {...s,to:refinery} : s),shipping(),
    ...brief('联系相关业务',['查看炼厂信息',refinery],['国际贸易',trade]),
    block('step-1','炼厂产品','由恒源炼油有限公司披露炼厂产品、运营与联络资料。'),
    block('step-2','区域贸易','跨境贸易合作请通过恒源国际业务入口咨询。'),
    cross('波德申炼厂',refinery,'海外动态',reports),
  ]),
  template(34,distribution,'DISTRIBUTION',[
    block('lead','运输与配送','以波德申炼厂为起点，了解管道、公路和海运三种配送方式。',undefined,undefined,[42,'临海作业区、栈桥、管线与现场人员']),
    block('location','马来西亚 · 波德申'),
    block('route','炼厂与市场','配送方式示意，具体安排以业务确认为准。'),block('origin','波德申炼厂','PORT DICKSON'),
    block('pipeline','管道','巴生谷配送终端\n吉隆坡国际机场'),block('road','公路','马来西亚其他地区'),block('sea','海运','马来西亚其他地区'),
    block('jetty','海岸线上的工作','临海管线与栈桥延伸到海上。跟随两位身着红色工装的员工，走近波德申炼厂的海侧作业区。',jetty,'查看一线纪实',[41,'位于临海管线栈桥的两名作业人员']),
    cross('炼厂产品',fuels,'国际贸易',trade),
  ]),
  template(35,reports,'NEWS　/　MALAYSIA',[
    block('lead','海外动态','关注恒源炼油的现场故事，以及恒源在中国与马来西亚的交流。'),
    links('tabs','海外动态',['全部新闻','news'],['公司新闻','company-news'],['信息公示','responsibility/disclosures']),
    // Only surface a feature with its own authorized overseas publication.
    block('exchange','马来亚银行代表团到访恒源股份','代表团走进生产中控室，了解生产流程，并就恒源在中国和马来西亚的业务规划与企业代表座谈。','stories/maybank','阅读全文',[33,'马来亚银行代表团到访恒源股份']),
    block('exchange-date','2026.10.16　/　EXCHANGE'),
    block('environment','恒源炼油获马来西亚首相木槿花奖环保杰出成就奖','恒源炼油收到首相木槿花奖组委会的贺信，获评 2024/2025 年度环保杰出成就奖。','stories/hibiscus','阅读报道',[32,'恒源炼油获木槿花奖环保杰出成就奖']),
    block('environment-date','2025.11.28　/　ENVIRONMENT'),
    block('choices','波德申纪实'),block('jetty','栈桥上的恒源人','听海边的工作故事。',jetty,undefined,[41,'临海管线栈桥上的作业人员']),
    block('safety','装置区巡检','从现场看安全生产。','responsibility/safety',undefined,[44,'装置区巡检人员与管线']),
    block('refinery','探访波德申炼厂','了解装置、产品与运输。',refinery,undefined,[40,'波德申炼厂储罐与炼油装置']),
    cross('新闻中心','news','影像中心',gallery),
  ]),
  template(36,coke,'PETROLEUM NEEDLE COKE',[
    block('lead','油系针状焦','一类材料，两条应用方向。\n从石墨电极及其接头，到锂电池负极材料。',undefined,undefined,[6,'接头焦样品']),
    block('caption','恒源碳材　/　接头焦样品'),block('jump','按用途了解产品'),...uses(),
    block('samples','样品图录','样品图片用于识别产品类别。具体技术指标与交付要求请向恒源碳材确认。'),
    block('electrode-sample','煅后电极焦','石墨电极本体',info,undefined,[7,'煅后电极焦样品']),
    block('nipple-sample','接头焦','石墨电极接头',info,undefined,[6,'接头焦样品']),
    block('research','从样品看原料利用','原料特性对成品品质有什么影响？走进高端碳材料研究院，了解样品对比与材料研究。','innovation/feedstock','阅读研发专题',[8,'实验室、仪器与人员']),
    cross('恒源碳材',carbon,'产品资料与咨询',info),
  ]),
  template(37,directory,'PRODUCTS & SERVICES',[
    block('lead','产品与服务索引','选定业务方向，查看产品用途、业务单位和咨询方式。'),
    links('tabs','按产业查找',['按业务单位',members],['产品资料',info]),
    ...entry('carbon','恒源碳材','高端碳材料','电极焦　/　接头焦　/　负极焦',coke,'查看材料用途',[4,'碳材料装置塔架与管线']),
    ...entry('refining','恒源炼油 · 波德申炼厂','海外炼化','汽油、柴油、航空燃料、液化石油气、轻石脑油与丙烯',fuels,'查看炼厂产品',[40,'波德申炼厂储罐与炼油装置']),
    ...entry('trade','恒源国际','国际贸易','马来西亚区域贸易',trade,'贸易合作',[37,'临邑与波德申双城地球']),
    ...entry('bags','恒源塑编','工业包装','编织袋生产与印刷需求',bags,'包装咨询',[38,'编织纹理示意']),
    ...entry('valves','恒源塑编','设备服务','安全阀校验、修复与密闭性测试',valves,'了解受理范围'),
    ...entry('gaskets','恒源建材','工业密封','金属缠绕垫片、复合垫片与异形密封垫片',gaskets,'定制咨询',[46,'金属缠绕垫造型示意']),
    cross('产业布局',industry,'业务中心','services'),
  ]),
]
