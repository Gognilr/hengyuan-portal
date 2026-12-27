import type { GroupTemplate } from './group-template'
import type { Locale } from './public-model'
import { ruilaiResearchTemplates } from './ruilai-research'

// R14 / ruilai-d, corp.cjs. Culture and the two design capacities are shared
// by their excerpts on this page. Neither capacity is a production figure.
function company(lang:Locale):GroupTemplate {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  const name = t('瑞来新材料（山东）有限公司','Ruilai New Materials (Shandong) Co., Ltd.')
  return {
    scene:'RD04',slug:'about',lang,title:t('关于瑞来','About Ruilai'),eyebrow:t('走进瑞来','About us'),
    sections:[
      {key:'rd04-lead',title:t('关于瑞来','About Ruilai'),body:name,asset:'R-M12',
        alt:t('生产基地航拍　/　山东临邑','Aerial view of the production site / Linyi, Shandong')},
      {key:'rd04-profile',title:t('从临邑出发，走进化工新材料。','Chemical materials from Linyi.'),
        body:t(name+'成立于 2022 年，位于山东省德州市临邑县，以化学原料和化学制品制造为主。\n在临邑，瑞来建设了顺酐装置与配套的混丁分离单元，现已产出固酐（固态顺酐）。顺酐可以用来制造不饱和聚酯树脂和醇酸树脂，进而用于复合材料与涂料。',
          'Founded in 2022 in Linyi County, Dezhou, Shandong, Ruilai manufactures chemical raw materials and chemical products.\nRuilai has built a maleic anhydride unit and a mixed butane separation unit in Linyi and has produced solid maleic anhydride. Maleic anhydride is used to make unsaturated polyester and alkyd resins for composites and coatings.')},
      {key:'rd04-factory',title:t('一期工程','Phase one'),asset:'R-M17',
        alt:t('2024 年 7 月　 /　 顺酐项目现场','July 2024 / Maleic anhydride project'),
        body:t('混丁分离和顺酐生产是两个不同环节。以上数据分别为装置设计规模。','Butane separation and maleic anhydride production are separate processes. The figures show each unit’s design capacity.')},
      {key:'rd04-maleic',title:t('顺酐装置设计规模','Maleic anhydride unit design capacity'),body:t('20|万吨 / 年','200,000|t/y')},
      {key:'rd04-butane',title:t('混丁分离单元设计规模','Mixed butane separation unit design capacity'),body:t('25|万吨 / 年','250,000|t/y')},
      {key:'rd04-drill',title:t('镜头里的应急演练','Emergency drill in pictures'),asset:'R-M15',
        alt:t('综合应急演练　/　模拟救护场景','Emergency drill / Simulated rescue'),
        body:t('2026 年 6 月 5 日，顺酐装置综合应急演练现场。七个专项小组分工协作，检验应急预案在现场如何衔接。',
          'On 5 June 2026, seven teams worked together to test the emergency response plan at the maleic anhydride unit.')},
      {key:'rd04-more',title:t('更多入口','Explore more')},
      {key:'rd30-lead',title:t('做精做细','Precision Care'),body:name,
        asset:'R-M11',alt:t('山东临邑　 /　 厂区影像','Linyi, Shandong / Production site')},
      {key:'rd30-history',title:t('瑞来历程','Our history')},
      {key:'rd30-year-2022',title:t('公司成立','Company founded'),
        body:t('瑞来新材料在山东省德州市临邑县成立，进入化工新材料领域。','Ruilai New Materials was founded in Linyi County, Dezhou, Shandong, to produce chemical materials.')},
      {key:'rd30-year-2023',title:t('开工建设','Construction begins'),
        body:t('2 月，临邑举行项目开工仪式。顺酐装置与配套工程进入建设阶段。','In February, construction of the maleic anhydride unit and supporting facilities began in Linyi.')},
      {key:'rd30-year-2024',title:t('首批顺酐','First batch of maleic anhydride'),
        asset:'R-M17',alt:t('顺酐项目现场　 /　2024.07','Maleic anhydride project / July 2024'),
        body:t('5 月，顺酐项目竣工。7 月 8 日清晨，装置产出首批合格顺酐。','The project was completed in May. Early on 8 July, the unit produced its first batch of maleic anhydride meeting the project specification.')},
      {key:'rd30-year-2025',title:t('环境信息公开','Environmental disclosures'),
        body:t('7 月至 10 月，锂电负极中间体材料项目先后发布三次环境影响评价信息。','From July to October, the lithium battery anode intermediate project published three environmental impact assessment notices.')},
      {key:'rd30-year-2026',title:t('管理与制造','Management and manufacturing'),
        body:t('6 月，瑞来发布通过三项管理体系认证和获评德州市绿色工厂的消息。','In June, Ruilai announced three management system certifications and recognition as a green factory in Dezhou.')},
      {key:'rd30-end',title:t('从园区上空，回看第一批顺酐。','An aerial view of the first maleic anhydride project.'),
        asset:'R-M12',alt:t('临邑基地航拍','Linyi site overview')},
      {key:'rd31-lead',title:t('生产基地','Production site'),body:t('山东省德州市临邑县','Linyi County, Dezhou, Shandong'),
        asset:'R-M08',alt:t('厂区影像　/　航拍视角','Production site / Aerial view')},
      {key:'rd31-units',title:t('两套装置，各有分工。','Two units with different roles.'),
        asset:'R-M17',alt:t('顺酐装置资料图　/　2024 年 7 月','Maleic anhydride unit / July 2024'),
        body:t('混丁分离单元处理混合碳四，分离得到的正丁烷可作为顺酐生产的原料。2024 年 7 月 8 日，瑞来顺酐装置产出首批合格产品。如今，瑞来已产出固酐（固态顺酐）。',
          'The separation unit processes mixed C4 feed. The n-butane recovered can be used to make maleic anhydride. On 8 July 2024, the maleic anhydride unit produced its first batch meeting the project specification. Ruilai has also produced solid maleic anhydride.')},
      {key:'rd31-tour',title:t('图文导览','Virtual tour'),
        body:t('沿着三个线上展厅，依次了解生产基地、化工材料和产品资料。','Explore the production site, chemical materials and product documents in three virtual rooms.')},
      {key:'rd31-visit',title:t('计划到访？','Planning a visit?'),to:'contact',label:t('联系瑞来','Contact Ruilai'),
        body:t('请提前联系瑞来，确认接待安排、集合地点与入厂要求。线上展厅只用于浏览，不提供现场通行路线。',
          'Contact Ruilai in advance to confirm arrangements, the meeting point and entry requirements. The online tour does not give on-site directions.')},
      {key:'rd80-lead',title:t('已确认用语','Confirmed wording')},
    ],
  }
}

export function ruilaiRooms(lang:Locale) {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  return [
    {key:'rd19-welcome',title:t('接待展厅','Welcome'),subject:t('临邑基地','Linyi site'),
      heading:t('从空中看基地','An aerial view'),asset:'R-M12',alt:t('临邑基地航拍','Site overview'),
      intro:t('临邑化工产业园里，厂房与塔器沿着管廊展开。瑞来在这里建设了顺酐装置与配套的混丁分离单元。','The production site is in Linyi County, Dezhou, Shandong.')},
    {key:'rd32-lead',title:t('材料展厅','Materials'),subject:t('顺酐装置','Maleic anhydride unit'),
      heading:t('从装置到材料','From plant to product'),asset:'R-M17',alt:t('顺酐装置　/　2024 年 7 月','Maleic anhydride unit　/　July 2024'),
      intro:t('2024 年 7 月 8 日，瑞来顺酐装置产出首批合格产品。顺酐是合成不饱和聚酯树脂的原料之一，这类树脂可用于玻璃纤维复合材料。',
        'On 8 July 2024, the unit produced its first batch of maleic anhydride meeting the project specification. The compound is used to make unsaturated polyester resins for applications such as glass fibre composites.')},
    {key:'rd33-lead',title:t('资料阅览室','Reading room'),subject:t('顺酐资料','Product documents'),
      heading:t('从品名到文件','Reading a product file'),asset:'R-M01',alt:t('顺酐分子结构示意','Molecular model'),
      intro:t('查找顺酐资料时，可以用中文品名或 CAS 号 108-31-6。选用规格书前请核对版本，查阅安全资料时请确认文件对应的产品。','Find files by product name or CAS number.')},
  ]
}

function tour(lang:Locale):GroupTemplate {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  return {
    scene:'RD19',slug:'tour',lang,title:t('线上导览','Virtual tour'),sections:[
      {key:'rd19-lead',title:t('线上导览','Virtual tour'),
        body:t('线上展厅仅供图文浏览，不对应厂内通行路线。','The online tour does not give on-site directions.')},
      ...ruilaiRooms(lang).map(({key,title,asset,alt,subject,heading})=>({key,title,asset,alt,body:subject+'\n'+heading})),
      {key:'rd59-lead',title:t('文字路线','Text only'),
        body:t('线上导览共三站，按以下顺序阅读或直接选择展厅。','Read the three stops in order or choose a room.')},
      {key:'rd76-lead',title:t('暂无可用的全景','No panorama is available'),
        body:t('这里暂时没有可公开的全景影像。三个线上展厅都可以通过图文或纯文字浏览。','No panorama is currently available. You can visit all three stops in pictures or text.')},
      {key:'rd77-lead',title:t('全景暂时无法打开','Unable to open the panorama'),
        body:t('浏览位置已保留。可以重新尝试，或回到材料展厅继续浏览图文。','Your position is preserved. Retry or return to Materials to continue the tour.')},
    ],
  }
}

export const ruilaiCorporateTemplates:GroupTemplate[] = [
  company('zh'),company('en'),tour('zh'),tour('en'),...ruilaiResearchTemplates,
]
