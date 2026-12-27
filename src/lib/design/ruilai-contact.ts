import type { GroupTemplate } from './group-template'
import type { Locale } from './public-model'

// R14 / ruilai-d, service.cjs. Only the editorial sections travel through
// Pages. A page template cannot authorize a recipient or publish a position.
function contact(lang:Locale):GroupTemplate {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  return {
    scene:'RD18',slug:'contact',lang,title:t('联系我们','Contact us'),
    sections:[
      {key:'rd18-lead',title:t('联系瑞来','Contact Ruilai'),asset:'R-M12',
        alt:t('临邑化工产业园','Linyi Chemical Industrial Park'),
        body:t('瑞来新材料（山东）有限公司','Ruilai New Materials (Shandong) Co., Ltd.')},
      {key:'rd18-channel',title:t('选择业务方向','Choose a topic')},
      {key:'rd18-product',title:t('产品咨询','Product enquiries'),
        body:t('购买顺酐、固酐等产品，申请规格或安全资料。','Ask about maleic anhydride, its solid form or other products and request specifications or safety documents.')},
      {key:'rd18-raw',title:t('原料采购','Feedstock'),
        body:t('向瑞来提供生产原料，了解对接所需的供方资料。','Find out what information to provide as a supplier of raw materials.')},
      {key:'rd18-supplies',title:t('物资采购','Supplies'),
        body:t('提供设备、备件及生产物资，确认采购类别。','Confirm the procurement category for equipment, spare parts or production supplies.')},
      {key:'rd18-careers',title:t('人才招聘','Careers'),
        body:t('查看招聘公告与岗位要求，了解应聘渠道。','Read job notices, requirements and application instructions.')},
      {key:'rd18-where',title:t('到访之前','Before visiting'),asset:'R-M11',
        alt:t('山东临邑　 /　 厂区影像','Linyi, Shandong / Production site'),
        body:t('请先向接待人员确认到访时间、入口与登记要求。收货和装卸地点请以对应订单通知为准。',
          'Confirm the time, entrance and registration requirements with your host. Check the order notice for receiving and loading locations.'),
        to:'tour',label:t('线上基地导览','Virtual tour')},
      {key:'rd18-pending',title:t('业务电话、邮箱及访客入口待核实，暂不展示。',
        'Business phone numbers, email addresses and visitor entrances are awaiting verification.')},
      {key:'rd39-lead',title:t('咨询清单','Enquiry checklist'),
        body:t('先整理产品和资料需求，再与业务人员沟通。此页不发送消息。',
          'Prepare your product and document requests before contacting the team. Nothing is sent from this page.')},
      {key:'rd39-before',title:t('咨询前','Before you enquire'),asset:'R-M24',
        alt:t('形态意象','Illustration of the solid form'),
        body:t('准备所需数量、到货地区与预计时间。涉及报价和交付的细节，请通过确认的业务渠道沟通。',
          'Prepare the quantity, destination and expected date. Discuss pricing and delivery through verified business channels.')},
    ],
  }
}

// RD95 is explicitly scoped to the offline example. Live collection notices
// remain owned by the approved channel and its version, never by this copy.
function privacy(lang:Locale):GroupTemplate {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  return {
    scene:'RD95',slug:'privacy',lang,title:t('隐私说明','Privacy notice'),
    sections:[
      {key:'rd95-lead',title:t('隐私说明','Privacy notice'),
        body:t('内部评审版　/　适用于当前离线设计样稿','Internal review / Applies to the offline design sample')},
      {key:'rd95-intro',title:t('浏览与咨询','Browsing and enquiries'),body:t('离线样稿','Offline sample')},
      {key:'rd95-personal',title:t('个人信息','Personal information'),
        body:t('本套效果图无需注册或登录。画面中的咨询、简历及预约入口均为静态示例，无需提供真实联系方式、证件或其他个人资料。',
          'The design sample requires no registration or login. Enquiry, application and appointment examples do not require real contact details, identification or other personal information.')},
      {key:'rd95-local',title:t('本地浏览','Local browsing'),
        body:t('页面切换、对比和放大使用本地文件。清单示例不会发送询价、提交简历或联系企业。',
          'Navigation, comparison and zoom use local files. The example checklist does not send an enquiry, submit a CV or contact the company.')},
      {key:'rd95-links',title:t('外部资料','External material'),
        body:t('出处索引中部分链接通往外部网站。打开这些链接前请查看相应网站的说明。',
          'Some source links lead to other websites. Please read the notices on those sites before using them.')},
      {key:'rd95-site',title:t('正式网站','Live website'),
        body:t('正式网站的服务提供方、收集范围、保存期限与联系渠道应在启用相关服务前另行公示。',
          'The service provider, data collected, retention period and contact channels for the live website should be disclosed separately before each service is enabled.')},
    ],
  }
}

export const ruilaiContactTemplates:GroupTemplate[] = [contact('zh'),contact('en'),privacy('zh'),privacy('en')]
