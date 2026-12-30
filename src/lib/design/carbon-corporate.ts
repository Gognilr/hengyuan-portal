import type { GroupSection, GroupTemplate } from './group-template'
import type { Locale } from './public-model'

// R14 carbon-d, Carbon-Complete-Studio/corp.cjs. Each scene stays in the
// published revision of its parent page, with the same block IDs in both languages.
export const carbonProcessScenes = [
  {scene:'CD81',route:'Solids Removal',asset:'C-M25'},
  {scene:'CD21',route:'Extraction',asset:'C-M22'},
  {scene:'CD65',route:'Hydrotreating',asset:'C-M23'},
  {scene:'CD79',route:'Green Coke',asset:'C-M29'},
  {scene:'CD80',route:'Calcined Coke',asset:'C-M16'},
] as const

function plant(lang:Locale):GroupTemplate {
  const t = (zh:string, en:string) => lang === 'en' ? en : zh
  const copy = {
    CD81:[
      t('油浆脱固','Solids removal'), t('油浆脱固装置','Slurry oil solids removal unit'),
      t('炼化油浆是油系针状焦的原料来源。脱固环节先分离油浆中的固体颗粒，为后续萃取准备原料。',
        'Refinery slurry oil is a feedstock for petroleum needle coke. Removing solid particles prepares the oil for extraction.'),
      t('工序起点|炼化油浆','Starting material|Refinery slurry oil'),
      t('原料从哪里来？','Where does the oil come from?'),
      t('油浆来自炼化生产。进入碳材料加工环节后，研究人员还要分析原料中的组分，了解哪些成分适合进一步加工。',
        'Slurry oil comes from refining. Researchers analyse its composition to identify fractions suitable for further processing.'),
    ],
    CD21:[
      t('油浆萃取','Extraction'), t('油浆萃取装置','Slurry oil extraction unit'),
      t('经过脱固处理的油浆里含有不同组分。萃取将它们分开，富含芳烃的部分进入后续精制环节。',
        'Extraction separates the components of the clarified slurry oil. The aromatic-rich fraction goes on to refining.'),
      t('油浆萃取装置规模|55 万吨 / 年','Extraction unit capacity|550,000 t/y'),
      t('为什么要研究分离？','Why study separation?'),
      t('即使同为油浆，不同原料的组成也会有差异。研究院关注溶剂萃取条件与原料特性的关系，为后续制焦研究提供依据。',
        'Slurry oil varies in composition. The institute studies the relationship between solvent extraction conditions and feedstock properties as a basis for coking research.'),
    ],
    CD65:[
      t('富芳精制','Hydrotreating'), t('富芳烃油加氢精制装置','Hydrotreating unit for aromatic-rich oil'),
      t('油浆经过萃取，富含芳烃的油组分进入加氢精制装置，为制焦环节准备原料。',
        'After extraction, the aromatic-rich oil enters the hydrotreating unit to prepare feedstock for coking.'),
      t('富芳烃油加氢精制装置规模|40 万吨 / 年','Hydrotreating unit capacity|400,000 t/y'),
      t('原料怎样影响成焦？','How does feedstock affect coking?'),
      t('研究原料处理时，研究人员会评价加氢催化剂的作用，再结合成焦后的结构与性质，分析不同环节之间的联系。',
        'Researchers assess the effects of hydrotreating catalysts and examine the resulting coke structure and properties to understand how the stages are related.'),
    ],
    CD79:[
      t('制焦与生焦','Green coke'), t('油系针状焦 · 生焦样品','Petroleum needle coke · Green coke sample'),
      t('精制后的原料进入焦化环节，形成针状焦。煅烧前的焦称为生焦。样品断面的纹理，讲述着材料的形成过程。',
        'The refined feedstock goes through coking to form needle coke. Before calcination it is called green coke. Its fracture surface reveals how the material formed.'),
      t('针状焦装置规模|18 万吨 / 年','Needle coke unit capacity|180,000 t/y'),
      t('从断面能看出什么？','What does a fracture surface show?'),
      t('样品外观可以帮助理解生焦的形态。要进一步认识内部结构，还需把显微观察结果与热反应研究结合起来。',
        'The surface shows the form of green coke. Understanding its internal structure requires both microscopy and studies of thermal reactions.'),
    ],
    CD80:[
      t('煅烧与熟焦','Calcined coke'), t('煅后电极焦样品','Calcined electrode coke sample'),
      t('生焦经煅烧后成为熟焦。查阅熟焦样品时，还要分清使用部位与粒度标识，分别核对电极本体与接头的要求。',
        'Calcination turns green coke into calcined coke. Check the intended use and size designation of each sample against the separate requirements for electrode bodies and nipples.'),
      t('生焦煅烧装置规模|15 万吨 / 年','Calcination unit capacity|150,000 t/y'),
      t('熟焦如何选型？','How do I select calcined coke?'),
      t('接头焦和电极焦服务于不同部件。采购时可先按用途查阅公开指标表，再用对应批次的检验报告核对实际交付。',
        'Nipple coke and electrode coke serve different parts. First check the published specifications by application, then verify the delivery against its batch report.'),
    ],
  }
  const stages = carbonProcessScenes.flatMap(({scene,asset}):GroupSection[] => {
    const [title,alt,intro,scale,question,answer] = copy[scene]
    const id = scene.toLowerCase()
    return [
      {key:id+'-lead', title, body:intro+'\n'+scale, asset, alt},
      {key:id+'-question', title:question, body:answer},
    ]
  })
  return {
    scene:'CD20', lang, slug:'plant', title:t('生产基地','Production site'), eyebrow:'Production Site',
    sections:[
      {key:'cd20-lead',title:t('临邑生产基地','Linyi production base'),
        body:t('从炼化油浆，到油系针状焦。\n恒源碳材　 /　 高端碳材料产业园\n山东省德州市临邑县',
          'From refinery slurry oil to petroleum needle coke.\nHengyuan Carbon  /  Advanced carbon materials park\nLinyi County, Dezhou, Shandong'),
        asset:'C-M21',alt:t('临邑高端碳材料产业园全景','Aerial view of the Linyi industrial park')},
      {key:'cd20-process',title:t('走近生产现场','Inside the plant'),
        body:t('在临邑化工产业园，原料处理、制焦和煅烧在同一园区展开。沿着材料的变化，了解油系针状焦从油浆到熟焦的五道工序。',
          'Feedstock processing, coking and calcination take place at the Linyi Chemical Industrial Park. Follow the five stages from slurry oil to calcined needle coke.')},
      ...stages,
      {key:'cd20-equipment',title:t('从油浆中分离不同组分','Separating slurry oil fractions'),
        body:t('在萃取装置，油浆中的不同组分被分离出来。富含芳烃的部分进入加氢精制装置，继续为后续制焦准备原料。',
          'The extraction unit separates the components of slurry oil. The aromatic-rich fraction passes to hydrotreating in preparation for coking.'),
        asset:'C-M10',alt:t('厂区实景　 /　 生产装置','Plant view  /  Production equipment')},
      {key:'cd20-more',title:t('了解基地','Site information')},
      {key:'cd20-company',title:t('公司简介','Our company'),body:t('企业与产业园的由来','The company and its industrial park'),to:'about'},
      {key:'cd20-research',title:t('技术与研发','Research and development'),body:t('从原料组分到针状焦结构','From feedstock fractions to needle coke structure'),to:'research'},
      {key:'cd20-duty',title:t('安全与环保','Safety and environment'),body:t('到访须知及环境信息公示','Visitor information and environmental notices'),to:'responsibility'},
    ],
  }
}

function about(lang:Locale):GroupTemplate {
  const t = (zh:string, en:string) => lang === 'en' ? en : zh
  const milestones = [
    ['2021',t('恒源碳材料股份有限公司成立','Hengyuan Carbon Materials Co., Ltd. founded'),
      t('立足山东临邑，向油系碳材料领域延伸。','The company entered the petroleum-based carbon materials sector in Linyi, Shandong.')],
    ['2022',t('产业园项目启动','Industrial park project launched'),
      t('2 月，高端碳材料产业园项目启动。','The advanced carbon materials industrial park project began in February.')],
    ['2023',t('产出油系针状焦','First petroleum needle coke'),
      t('12 月，产业园项目进入试运行，产出第一塔油系针状焦。','Trial operation began in December and the first drum of petroleum needle coke was produced.')],
    ['2024',t('转型升级项目竣工','Transformation project completed'),
      t('3 月 6 日，退城入园转型升级项目竣工。5 月 8 日，建设单位发布竣工公示。','The relocation and transformation project was completed on 6 March. The developer published the completion notice on 8 May.')],
    ['2025',t('研发成果走向生产','From research to production'),
      t('公司披露戊烷脱沥青技术实现产业化应用。','The company reported industrial use of pentane deasphalting technology.')],
    ['2026',t('绿色制造与智能制造','Green and smart manufacturing'),
      t('9 月与 12 月，公司先后发布省级绿色工厂、先进级智能工厂相关消息。','In September and December, the company published news of its provincial green factory and advanced smart factory designations.')],
  ]
  return {
    scene:'CD22',lang,slug:'about',title:t('公司简介','About the company'),eyebrow:'Hengyuan Carbon',
    sections:[
      {key:'cd22-lead',title:t('恒源碳材','Hengyuan Carbon'),
        body:t('恒源碳材料股份有限公司\n扎根山东临邑，专注油系碳材料的研发与生产。',
          'Hengyuan Carbon Materials Co., Ltd.\nBased in Linyi, Shandong, we research and produce petroleum-based carbon materials.')},
      {key:'cd22-facts',title:t('山东省德州市临邑县','Linyi County, Dezhou, Shandong'),
        body:t('2021|年|公司成立\n1208|亩|公司占地面积\n18|万吨 / 年|针状焦装置规模',
          '2021||Founded\n1208|mu|Site area\n180,000|t/y|Needle coke unit'),
        asset:'C-M21',alt:t('山东临邑生产基地全景','Panorama of the Linyi production base in Shandong')},
      {key:'cd22-story',title:t('从炼化油浆到油系碳材料','From refinery slurry oil to carbon materials'),
        body:t('恒源碳材料股份有限公司成立于 2021 年，是山东恒源石油化工股份有限公司的控股子公司。公司位于山东省德州市临邑县化工产业园。\n在这里，炼化过程中的油浆成为开发油系针状焦的原料。电极焦、接头焦面向石墨电极本体及接头制造，负极焦则可用于制备人造石墨负极材料。',
          'Founded in 2021, Hengyuan Carbon Materials Co., Ltd. is a subsidiary of Shandong Hengyuan Petrochemical Company Limited, located in the chemical industrial park in Linyi County, Dezhou, Shandong.\nRefinery slurry oil is used to produce petroleum needle coke. Electrode coke and nipple coke are used to manufacture graphite electrode bodies and nipples. Anode coke can be used to make synthetic graphite anodes.')},
      {key:'cd22-plant',title:t('走进生产基地','Visit the production site'),
        body:t('从油浆脱固、萃取、精制，到制焦与煅烧。','From solids removal, extraction and refining to coking and calcination.'),
        asset:'C-M11',alt:t('生产基地　 /　 塔架与管线','Production site  /  Towers and pipelines'),to:'plant'},
      {key:'cd22-institute',title:t('走进高端碳材料研究院','Visit the institute'),
        body:t('从原料组分出发，探究针状焦的结构与性能。','How feedstock composition affects needle coke structure and properties.'),
        asset:'C-M09',alt:t('研究院　 /　 观察样品','Institute  /  Examining a sample'),to:'research'},
      {key:'cd23-lead',title:t('创新　开放　融合　共赢','Innovation　Openness　Integration　Shared success'),
        body:t('企业使命|绿色低碳高质量发展\n企业愿景|建设高端针状焦生产基地\n工作目标|提质量、降成本、稳操作',
          'Mission|Green, low-carbon development\nVision|Build an advanced needle coke production site\nGoals|Better quality, lower costs and stable operation'),
        asset:'C-M13',alt:t('恒源碳材料股份有限公司厂区入口','Entrance to Hengyuan Carbon Materials')},
      {key:'cd23-milestones',title:t('发展历程','Milestones')},
      ...milestones.map(([year,title,body]) => ({
        key:'cd23-year-'+year,title,body:year+'\n'+body,
        ...(year === '2023' && {asset:'C-M10',alt:t('产业园装置资料图','Archive photograph of equipment in the park')}),
      })),
    ],
  }
}

function research(lang:Locale):GroupTemplate {
  const t = (zh:string, en:string) => lang === 'en' ? en : zh
  return {
    scene:'CD24',lang,slug:'research',title:t('科技研发','Research and development'),eyebrow:'Research & Development',
    sections:[
      {key:'cd24-lead',title:t('高端碳材料研究院','Carbon Materials Research Institute'),
        body:t('从分析重质油组分，到观察针状焦显微结构，研究原料特性与碳材料性能之间的关系。',
          'Researchers analyse heavy oil fractions and examine the microstructure of needle coke to understand how feedstock affects carbon material properties.'),
        asset:'C-M09',alt:t('研究人员观察样品','A researcher examining a sample')},
      {key:'cd24-lab',title:t('走进实验室','Inside the laboratory'),
        body:t('约|6,000|m²|研发场所面积','Approx.|6,000|m²|Research facilities'),
        asset:'C-M17',alt:t('高端碳材料研究院　/　实验室实景','Carbon Materials Research Institute  /  Laboratory')},
      {key:'cd24-fields',title:t('研究方向','Research fields')},
      {key:'cd24-coke',title:t('针状焦','Needle coke'),
        body:t('分析重质油组分，观察针状焦显微结构，结合热反应研究，了解原料和工况对成焦的影响。',
          'Heavy oil analysis, microscopy and thermal reaction studies help explain the effects of feedstock and process conditions on coke formation.'),
        asset:'C-M29',alt:t('生焦样品','Green coke sample')},
      {key:'cd24-pitch',title:t('中间相沥青','Mesophase pitch'),
        body:t('研究中间相沥青组分在泡沫炭、炭纤维等材料中的应用。','Research on the use of mesophase pitch fractions in carbon foams and fibres.'),
        asset:'C-M28',alt:t('中间相沥青样品','Mesophase pitch sample')},
      {key:'cd24-anode',title:t('锂电负极材料','Battery anode materials'),
        body:t('围绕包覆沥青，研究负极材料的首次效率、倍率与循环性能。','Studies of coating pitch examine initial efficiency, rate capability and cycling performance in anode materials.'),
        asset:'C-M20',alt:t('负极材料样品','Anode material sample')},
      {key:'cd24-more',title:t('继续探索','More to explore')},
      {key:'cd24-patents',title:t('研发与专利','Research and patents'),
        body:t('油浆萃取相关发明的申请、公布与授权公告','Application, publication and grant of a slurry oil extraction patent')},
      {key:'cd24-quality',title:t('质量与检测','Quality and testing'),
        body:t('按使用部位核对指标与检测条件','Check specifications and test conditions by use')},
      {key:'cd24-contact',title:t('技术合作','Technical cooperation'),body:t('联系恒源碳材','Contact Hengyuan Carbon')},
      {key:'cd25-lead',title:t('针状焦的显微结构','Needle coke microstructure'),
        body:t('改变原料或生焦工况，针状焦内部的结构会有什么不同？','How does the internal structure of needle coke change with feedstock or green coke processing conditions?'),
        asset:'C-M29',alt:t('生焦样品断面　 /　 外观局部','Green coke fracture surface  /  Close-up')},
      {key:'cd25-structure',title:t('从样品到结构','From sample to structure')},
      {key:'cd25-surface',title:t('肉眼看到的断面','The visible fracture surface'),
        body:t('照片可以呈现样品的外形、断面和表面纹理。要观察内部结构，研究人员还需借助显微观察，记录样品的组织形态。',
          'A photograph shows the shape, fracture surface and texture of a sample. Researchers use microscopy to record the morphology of its internal structure.')},
      {key:'cd25-properties',title:t('把结构与性能放在一起看','Structure and performance'),
        body:t('在高端碳材料研究院，显微结构观察与热反应性质研究相互补充。前者关注材料的结构，后者关注材料对热的响应。',
          'The institute combines microscopy with studies of thermal reactions. The first examines structure, while the second investigates how materials respond to heat.')},
      {key:'cd25-lab',title:t('高端碳材料研究院实验室　 /　 显微观察结果以对应试验记录为准',
        'Institute laboratory  /  Refer to the relevant test records for microscopy results'),
        asset:'C-M17',alt:t('高端碳材料研究院实验室','Institute laboratory')},
      {key:'cd25-more',title:t('延伸阅读','Further reading')},
      {key:'cd25-institute',title:t('高端碳材料研究院','Carbon Materials Research Institute')},
      {key:'cd25-green',title:t('制焦与生焦','Green coke')},
      {key:'cd25-quality',title:t('质量与检测','Quality and testing')},
      {key:'cd73-lead',title:t('研发与专利','Research and patents'),
        body:t('从一件发明的申请记录，了解油浆萃取研究。','Explore slurry oil extraction research through the record of a single patent application.')},
      {key:'cd73-record',title:t('一种超临界萃取油浆制备高端碳材料原料的方法',
          'A method for preparing advanced carbon material feedstock by supercritical extraction of slurry oil'),
        body:t('公告记载专利权人\n恒源碳材料股份有限公司','Patent holder listed in the announcement\nHengyuan Carbon Materials Co., Ltd.'),
        asset:'C-M22',alt:t('油浆萃取装置资料图','Archive photograph of the slurry oil extraction unit')},
      {key:'cd73-timeline',title:t('一件发明，三个时间点','One invention, three dates'),
        body:t('2024.12.10|提出申请|申请号|202411804407.X\n2025.01.28|发明公布|申请公布号|CN119371980A\n2025.05.13|授权公告|授权公告号|CN119371980B',
          '2024.12.10|Application filed|Application number|202411804407.X\n2025.01.28|Application published|Publication number|CN119371980A\n2025.05.13|Grant announced|Grant publication number|CN119371980B')},
      {key:'cd73-note',title:t('以上为同一件发明的历史记录。当前权利状态请查阅国家知识产权局登记信息。',
        'All three records concern one invention. Check the CNIPA register for current legal status.')},
      {key:'cd73-practice',title:t('从研究走向生产','From research to production'),
        body:t('公司在介绍技术进展时披露，戊烷脱沥青技术于 2025 年实现产业化应用。该消息未列明对应授权公告号。',
          'The company reported the industrial application of pentane deasphalting in 2025. That announcement did not specify a corresponding patent grant number.')},
    ],
  }
}

function responsibility(lang:Locale):GroupTemplate {
  const t = (zh:string, en:string) => lang === 'en' ? en : zh
  return {
    scene:'CD28',lang,slug:'responsibility',title:t('安全环保与责任','Safety, environment and responsibility'),eyebrow:'Responsibility',
    sections:[
      {key:'cd28-lead',title:t('安全环保与责任','Safety, environment and responsibility'),
        body:t('从工作现场到园区用能\n现场工作人员\n山东省德州市临邑县','From the workplace to energy use in the park\nSite personnel\nLinyi County, Dezhou, Shandong'),
        asset:'C-M18',alt:t('现场工作人员','Site personnel')},
      {key:'cd28-before',title:t('进入园区之前','Before visiting the park')},
      {key:'cd28-safety',title:t('安全与职业健康','Occupational health and safety'),
        body:t('恒源碳材在公司简介中披露，企业曾通过职业健康安全管理体系认证。适用场所和有效期请查阅证书原件。',
          'Hengyuan Carbon reported in its company profile that it obtained occupational health and safety management system certification. Check the original certificate for covered sites and validity.')},
      {key:'cd28-visit',title:t('到访与接待','Visiting arrangements'),
        body:t('到访前请与接待部门核对访问事由、接待安排和现场要求。园区的对外联系地址请勿直接作为访客入口或货运交接点。',
          'Confirm the purpose, arrangements and site requirements with your host in advance. Do not use the published contact address as a visitor entrance or freight handover point.')},
      {key:'cd28-energy',title:t('园区的光伏用能','Solar energy in the park'),
        body:t('厂房、办公楼和停车位上方的空间，都可用于布设光伏设施。了解公司如何利用园区现有空间开展绿色制造。',
          'Space above workshops, offices and parking spaces can accommodate solar panels. Learn how the company uses existing space for green manufacturing.'),
        asset:'C-M08',alt:t('产业园生产装置','Production equipment in the industrial park')},
      {key:'cd28-public',title:t('公众沟通','Public information')},
      {key:'cd28-disclosure',title:t('环境公示','Environmental notices'),
        body:t('查阅历史项目及装置调试信息','Project history and equipment commissioning')},
      {key:'cd28-feedback',title:t('投诉与建议','Complaints and suggestions'),
        body:t('面向公众的独立反馈渠道','Dedicated channel for public feedback')},
    ],
  }
}

export const carbonCorporateTemplates:GroupTemplate[] = (['zh','en'] as const)
  .flatMap(lang => [plant(lang),about(lang),research(lang),responsibility(lang)])
