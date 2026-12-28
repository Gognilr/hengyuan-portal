import type { GroupSection, GroupTemplate } from './group-template'

// R14 carbon-d, Carbon-Complete-Studio/tech.cjs. Publication owns the text
// and device slots. Addresses, phone numbers, recipients and permissions
// come from the current site and are never copied from the design snapshot.
function row(key:string,title:string,body?:string,asset?:string,alt?:string):GroupSection {
  return {key,title,body,asset,alt}
}

const contact:GroupTemplate = {
  scene:'CD71',slug:'contact',lang:'zh',title:'联系我们',eyebrow:'Contact Hengyuan',
  sections:[
    row('cd71-lead','联系我们',undefined,'C-M13','山东 · 临邑'),
    row('cd71-office','企业联系'),
    row('cd71-directory','业务部门','请按业务类型联系相应部门。到访入口和收货地点请提前与接洽人员确认。'),
    {...row('cd71-plant','走近生产基地','从园区全景了解恒源碳材的生产基地与油系针状焦的制造环节。','C-M21','山东临邑生产基地全景'),
      to:'plant',label:'浏览生产基地'},
    row('cd17-lead','业务咨询','根据业务类型直接致电，也可以先整理一份咨询清单。'),
    row('cd17-list','咨询清单','只在本页整理需求，生成后可自行复制。内容不会自动发送。'),
    row('cd17-related','其他业务'),
    row('cd17-raw','原料采购','向恒源碳材提供原料'),
    row('cd17-supplies','物资采购','核对采购公告与物资要求'),
    row('cd17-downloads','技术资料','查阅用途指标和检验方法'),
    row('cd18-summary','清单已生成'),
  ],
}

// SITE-039/040 use CD71's native slots. Only the layout copy is shared
// with the supplement. The live English profile and verified cards own all
// company and department details, including the absence of a direct line.
const contactEn:GroupTemplate = {
  scene:'CD71',slug:'contact',lang:'en',title:'Contact',eyebrow:'Contact Hengyuan',
  sections:[
    row('cd71-lead','Contact',undefined,'C-M13','Linyi, Shandong'),
    row('cd71-office','Contact'),
    row('cd71-directory','Departments','Choose the relevant department and confirm arrangements before visiting.'),
    {...row('cd71-plant','Our production site','Explore the site and see how petroleum needle coke is produced.',
      'C-M21','Panorama of the Linyi production base in Shandong'),to:'plant',label:'Explore the site'},
    // These keys share the contact page. Keep them out of the generic
    // section renderer. The English enquiry list has its own localized UI.
    row('cd17-lead','Business Enquiries'),
    row('cd17-list','Enquiry list'),
    row('cd17-related','Related services'),
    row('cd17-raw','Raw materials'),
    row('cd17-supplies','Supplies'),
    row('cd17-downloads','Documents'),
    row('cd18-summary','Enquiry Summary'),
  ],
}

const prepare = '以下内容供初次沟通参考，不代表已有采购项目或已通过供应商审核。'
const cooperation:GroupTemplate = {
  scene:'CD32',slug:'cooperation',lang:'zh',title:'采购与合作',eyebrow:'Procurement & Cooperation',
  sections:[
    row('cd32-lead','采购与合作','为恒源碳材提供原料、物资或服务，请按业务类型选择联系入口。','C-M10','临邑生产基地装置'),
    row('cd32-raw','原料采购','原料来源、质量指标与供货条件','C-M22','油浆萃取装置'),
    row('cd32-supplies','物资采购','设备、备件或通用物资的采购要求','C-M11','生产装置与管线'),
    row('cd32-cooperation','供应商合作','企业介绍、合作方向与对接部门','C-M18','企业现场影像'),
    row('cd32-notice','采购公告','具体项目的报名条件、接收方式与截止时间请以正式公告为准。'),
    row('cd32-products','希望采购恒源碳材的产品？','选购针状焦时，可先按用途对照技术指标，再向业务部门核实规格和交付条件。','C-M09','高端碳材料研究院研究人员观察样品'),
    row('cd59-lead','原料采购','向恒源碳材供应原料，\n先联系市场服务部。','C-M22','油浆萃取装置'),
    row('cd59-prepare','联系前请准备',prepare),
    row('cd59-1','原料与来源','请列明原料全称、来源、生产单位及可提供的质量文件。'),
    row('cd59-2','质量指标','请提供主要指标、计量单位和采用的检测方法。已有样品资料时，请一并说明批号及日期。'),
    row('cd59-3','交付条件','说明可供数量、计量单位、供货周期与交付区域，具体地点由双方另行确认。'),
    row('cd60-lead','物资采购','供应设备、备件或通用物资时，\n请先查阅对应的采购公告。','C-M11','生产装置与管线'),
    row('cd60-contact','查阅采购公告','物资采购的具体接收方式以有效公告为准。'),
    row('cd60-prepare','联系前请准备','本页提供一般物资信息准备建议，具体项目请查阅采购公告。'),
    row('cd60-1','物资与型号','列明名称、品牌、规格型号与计量单位，区分原型号和替代方案。'),
    row('cd60-2','适配与服务','说明适用设备和接口要求、随货文件、质保与售后范围。'),
    row('cd60-3','报名与递交','按具体公告要求核对资格、截止时间及接收渠道。请勿将报价发给无关部门。'),
    row('cd61-lead','供应商合作','围绕供应与技术合作，\n说明您的产品和合作方向。','C-M18','企业现场影像'),
    row('cd61-contact','确认对接部门','向公司说明拟合作的事项，再确认具体接洽人。'),
    row('cd61-prepare','联系前请准备',prepare),
    row('cd61-1','合作范围','简述企业名称、主要业务和希望交流的方向，区分原料供应、物资供应与技术交流。'),
    row('cd61-2','能力与依据','说明能够提供的产品或服务、适用场景，以及可核验的文件类型。首次联系无需提供配方或图纸。'),
    row('cd61-3','对接方式','先确认业务接洽渠道及接收材料的范围，再按对方要求提供必要资料。'),
  ],
}

const privacy:GroupTemplate = {
  scene:'CD68',slug:'privacy',lang:'zh',title:'隐私说明',eyebrow:'Privacy Notice',
  sections:[
    row('cd68-lead','隐私说明','适用范围　 / 　业务咨询清单的本机演示'),
    row('cd68-1','整理咨询清单','本页设计仅用于演示整理需求的过程。可以按产品和咨询方向列出问题，内容不会自动发给业务部门。'),
    row('cd68-2','填写哪些信息','说明产品名称、用途和希望了解的技术指标即可。请勿在说明中写入证件号码、个人住址、未公开配方或商业秘密。'),
    row('cd68-3','复制或分享前','请核对清单内容和接收人。复制后，文字可能保留在设备的剪贴板中。使用共享设备时，请留意剪贴板记录。'),
    row('cd68-4','通过其他方式联系','如需咨询实际业务，请核对企业名称和联系部门，再自行决定是否通过电话等方式提供资料。'),
  ],
}

export const carbonServiceTemplates:GroupTemplate[] = [contact,cooperation,privacy,contactEn]
