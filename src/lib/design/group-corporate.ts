import type { GroupTemplate } from './group-template'

type Section = GroupTemplate['sections'][number]

// R14 group-d / Group-Complete-Studio corp.cjs, media.cjs. Only seed the
// editor. Public pages read the selected, released revision of each block.
// Section identities are shared across locales, including the four EN views.
function page(scene:string, slug:string, title:string, eyebrow:string, sections:Section[], description?:string):GroupTemplate {
  const base:Record<string,string> = { GD80:'GD03', GD85:'GD09', GD86:'GD10', GD94:'GD17' }
  const prefix = (base[scene] || scene).toLowerCase() + '-'
  return { scene, lang:base[scene] ? 'en' : 'zh', slug, title, eyebrow, description,
    sections:sections.map(row => ({ ...row, key:prefix + row.key })) }
}

function about(en:boolean) {
  const t = (zh:string, english:string) => en ? english : zh
  return page(en ? 'GD80' : 'GD03', 'about', t('关于恒源', 'About Hengyuan'), 'Hengyuan  /  Since 1970', [
    { key:'lead', title:'1970', body:t('临邑县石油化工厂始建', 'Hengyuan’s roots go back to the Linyi County Petrochemical Plant.'),
      asset:'G-M20', alt:t('山东临邑　/　恒源股份办公楼近景', 'Hengyuan offices today  ·  Shandong, China') },
    { key:'story', title:t('从临邑出发', 'From Linyi County'),
      body:t('1970 年，恒源股份的前身临邑县石油化工厂在山东临邑创办。1997 年 12 月，工厂改制为山东恒源石油化工股份有限公司。\n2016 年，恒源通过旗下马来西亚恒源国际有限公司取得当地一家炼油企业的控股权。在国内，恒源从石油加工走向碳材料。2021 年，控股子公司恒源碳材料股份有限公司成立。',
        'Hengyuan began in Linyi County, Shandong, in 1970. In December 1997, the plant became Shandong Hengyuan Petrochemical Company Limited.\nIn 2016, Malaysia Hengyuan International Limited acquired a controlling interest in the company that operates the Port Dickson refinery. Back in China, Hengyuan established its subsidiary Hengyuan Carbon Materials in 2021.'),
      to:t('about/history','industries'), label:t('发展历程','Our industries') },
    { key:'carbon', title:t('高端碳材料','Carbon materials'), body:t('恒源碳材生产油系针状焦，产品用于石墨电极及其接头、锂电池负极材料。',
      'Hengyuan Carbon Materials makes petroleum-based needle coke for graphite electrodes, electrode nipples and lithium-ion battery anodes.'),
      asset:'G-M10', alt:t('山东 · 临邑','Shandong, China'), to:'industries/carbon' },
    { key:'refining', title:t('海外炼化','Refining in Malaysia'), body:t('恒源炼油有限公司在马六甲海峡沿岸经营波德申炼厂，生产交通燃料和化工原料。',
      'Hengyuan Refining Company Berhad operates the Port Dickson refinery on the Strait of Malacca. It produces transport fuels and chemical feedstocks.'),
      asset:'G-M28', alt:t('马来西亚 · 波德申','Port Dickson, Malaysia'), to:'international/refinery' },
    { key:'more', title:t('走进恒源','More about Hengyuan'), ...(!en && { body:'成员企业与业务单位', to:'about/members' }) },
    { key:'read-1', title:t('八字方针与企业文化','Innovation'), body:t('创新、开放、融合、共赢','Our work on carbon materials'), to:t('culture','innovation') },
    { key:'read-2', title:t('董事长致辞','Responsibility'), body:t('读懂“正、应、诚”','Safety, solar power and community projects'), to:t('about/chairman','responsibility') },
  ], t('山东恒源石油化工股份有限公司是一家以石油化工和碳材料为主业的国有控股企业。',
    'Shandong Hengyuan Petrochemical Company Limited is a state-controlled enterprise specialising in petrochemicals and carbon materials.'))
}

const history = page('GD04','about/history','发展历程','Our Heritage',[
  { key:'lead', title:'1970　扎根临邑', body:'恒源股份的前身临邑县石油化工厂\n在山东临邑始建。', asset:'G-M13', alt:'管廊　/　《恒源24小时》影像档案，收录于 2020 年' },
  { key:'milestones', title:'从地方炼厂到碳材料产业园' },
  { key:'era-1', title:'1997　改制为股份公司', body:'12 月，临邑县石油化工厂改制为山东恒源石油化工股份有限公司。' },
  { key:'era-2', title:'2016　走进波德申', body:'12 月，马来西亚恒源国际有限公司取得壳牌马来西亚炼油有限公司的控股权。该企业后来更名为恒源炼油有限公司。',
    asset:'G-M28', alt:'波德申炼厂夜景　/　基地影像' },
  { key:'era-3', title:'2020　退城入园', body:'恒源股份实施退城入园转型升级，向高端碳材料领域延伸。' },
  { key:'era-4', title:'2021　成立恒源碳材', body:'恒源股份成立控股子公司恒源碳材料股份有限公司。次年 2 月，高端碳材料产业园项目启动建设。' },
  { key:'era-5', title:'2023　首塔油系针状焦产出', body:'12 月，临邑高端碳材料产业园进入试运行，产出首塔油系针状焦。', asset:'G-M04', alt:'临邑产业园　/　碳材料生产装置' },
  { key:'more', title:'翻阅档案' },
  { key:'read-1', title:'恒源期刊', body:'往期报道 · 搬迁入园项目设计启动会', to:'journal' },
  { key:'read-2', title:'一线纪实', body:'随《恒源24小时》回到临邑车间', to:'about/archive' },
])

const culture = page('GD24','culture','八字方针与企业文化','Our Values',[
  { key:'lead', title:'恒源股份　/　八字方针', asset:'G-M10', alt:'临邑产业园航拍' },
  { key:'mission', title:'企业使命', body:'绿色低碳高质量发展' },
  { key:'chapter-1', title:'从样品看材料', body:'在临邑，科研人员对照不同原料和成品的表现，研究怎样改善针状焦的性能。',
    asset:'G-M02', alt:'科研人员观察样品', label:'科技创新', to:'innovation' },
  { key:'chapter-2', title:'走向马六甲海峡', body:'2016 年，恒源的海外炼化业务落地波德申。这里的炼厂通过管道、公路与海运连接市场。',
    asset:'G-M42', alt:'波德申炼厂临海作业区', label:'海外业务', to:'international' },
  { key:'chapter-3', title:'研发与生产协同', body:'实验室对原料的研究延伸到生产现场。2025 年，恒源将戊烷脱沥青技术用于工业生产。',
    asset:'G-M03', alt:'恒源碳材生产装置', label:'原料利用', to:'innovation/feedstock' },
  { key:'chapter-4', title:'与伙伴交流', body:'马来亚银行代表团来到山东临邑，双方围绕中马两地的业务和项目开展交流。',
    asset:'G-M33', alt:'马来亚银行代表团走进生产中控室', label:'交流纪实', to:'news/story-maybank' },
  { key:'more', title:'继续阅读' },
  { key:'read-1', title:'董事长致辞', body:'“正、应、诚”三点要义', to:'about/chairman' },
  { key:'read-2', title:'栈桥上的恒源人', body:'马来西亚波德申炼厂一线纪实', to:'about/jetty' },
])

const letter = page('GD25','about/chairman','董事长致辞','Chairman’s Message',[
  { key:'lead', title:'内容提要', body:'据恒源股份董事长致辞整理', asset:'G-M18', alt:'山东临邑　/　恒源股份办公楼' },
  { key:'point-1', title:'正　为企之道', body:'把责任放在心上。遇到困难，正视问题，勇于担当，对自己和他人都不敷衍。' },
  { key:'point-2', title:'应　发展之道', body:'随时代和市场的变化，重新审视自身。在传承中革新，寻找适合恒源的发展道路。' },
  { key:'point-3', title:'诚　合作之道', body:'珍惜彼此的信任，认真兑现承诺。以平等互利为前提，与志同道合的伙伴共同发展。' },
  { key:'return', title:'八字方针与企业文化', to:'culture' },
])

const jetty = page('GD40','about/jetty','栈桥上的恒源人','People at Hengyuan',[
  { key:'lead', title:'一线纪实', body:'马来西亚　波德申', asset:'G-M26', alt:'马来西亚 · 波德申　/　栈桥上的炼厂员工' },
  { key:'story', title:'沿海而行', body:'波德申炼厂坐落在马六甲海峡沿岸。在栈桥上，栏杆向远处收拢。越过栏杆，海水和管线出现在同一幅画面里。\n从这里看炼厂，最先映入眼帘的是人。有人走在栈桥上，有人在装置旁核对记录。' },
  { key:'photo-1', title:'01　　海边栈桥上的两名员工', asset:'G-M41', alt:'海边栈桥上的两名员工' },
  { key:'photo-2', title:'02　　装置区，现场核对记录', asset:'G-M29', alt:'装置区，现场核对记录' },
  { key:'credit', title:'影像来源　 /　 恒源炼油有限公司', label:'走进波德申炼厂', to:'international/refinery' },
  { key:'more', title:'下一段现场' },
  { key:'read-1', title:'一线纪实 · 临邑', body:'从清晨的计量岗位到午后的车间', to:'about/archive' },
  { key:'read-2', title:'安全生产', body:'波德申的现场检查与临邑的应急演练', to:'responsibility/safety' },
], '白色钢架向海面延伸。一名身穿红色工装的员工沿着栈桥走来，对讲机握在手中。')

const archive = page('GD41','about/archive','一线纪实 · 临邑','From the Archives  /  2020',[
  { key:'lead', title:'2020 年官网影像档案　 /　 历史厂区画面', asset:'G-M14', alt:'《恒源24小时》储罐俯瞰' },
  { key:'frame-1', title:'07:00　清晨的计量岗位', body:'沿着黄色护栏，镜头转向一名身穿红色工装的员工。', asset:'G-M17', alt:'计量中心职工在储罐顶部作业' },
  { key:'frame-2', title:'13:00　动力污水车间', body:'水面上方，一排排管线伸向远处，蓝色与天空相接。', asset:'G-M16', alt:'动力污水车间外景' },
  { key:'frame-3', title:'15:00　运行保障车间', body:'镜头来到机加工段，画面里只剩下操作人员专注的目光和眼前的设备。', asset:'G-M12', alt:'运行保障车间钳工段职工' },
  { key:'frame-4', title:'16:00　安装一线', body:'队伍在装置旁集合。红色的工装和安全帽，排成整齐的行列。', asset:'G-M15', alt:'安装公司职工集体举拳' },
  { key:'credit', title:'时间按影片画面标记', label:'影像档案 · 2020', to:'media' },
  { key:'more', title:'认识恒源人' },
  { key:'read-1', title:'栈桥上的恒源人', body:'马来西亚波德申', to:'about/jetty' },
  { key:'read-2', title:'人才招聘', to:'careers' },
], '《恒源24小时 · 驰而不息》影像选帧')

function research(en:boolean) {
  const t = (zh:string, english:string) => en ? english : zh
  return page(en ? 'GD85' : 'GD09','innovation',t('科技创新','Carbon materials research'),'Research & Development',[
    { key:'lead', title:t('山东临邑　/　恒源碳材','Hengyuan Carbon Materials  ·  Shandong'), asset:'G-M02',
      alt:t('恒源碳材科研人员观察样品','A researcher examining a sample'), label:t('从一份样品开始','Explore carbon materials'),
      to:t('innovation/sample','industries/carbon') },
    { key:'lab', title:t('走进研究院','Inside the laboratory'), body:t(
      '高端碳材料研究院的科研人员比较原料与成品的性能。生产团队把装置运行情况和下游的使用需求带回实验室，与研究人员一起改进工艺。',
      'At the carbon materials research institute in Linyi County, researchers compare feedstock properties with the performance of finished coke. Plant teams contribute operating data and feedback from customers.'),
      asset:'G-M08', alt:t('高端碳材料研究院　/　实验室','The laboratory in Linyi County, Shandong') },
    { key:'plant', title:t('原料利用','From lab to plant'), body:t('2024 年，恒源开发戊烷脱沥青技术。2025 年，这项技术进入产业化应用。',
      'Hengyuan developed a pentane deasphalting process in 2024 and put it into industrial use in 2025.'),
      asset:'G-M03', alt:t('恒源碳材　/　生产装置','Hengyuan Carbon Materials'),
      to:t('innovation/feedstock','industries'), label:t('了解技术进展','Our industries') },
    { key:'areas', title:t('研究方向','Research areas') },
    { key:'text-1', title:t('高端接头焦','Needle coke'), body:t('面向超高功率石墨电极接头的使用需求，研究如何改善针状焦的性能。',
      'The team studies how to improve coke for the nipples that join graphite electrodes.'), ...(!en && {label:'油系针状焦用途', to:'industries/needle-coke'}) },
    { key:'text-2', title:t('其他材料','Other materials'), body:t('研究团队也关注硅碳复合负极材料、改质沥青与特种石墨。',
      'Researchers are also exploring silicon-carbon anodes, modified pitch and speciality graphite.') },
  ], t('哪些原料适合生产高端针状焦？答案从实验室里的一份样品开始。','How does the choice of feedstock affect the performance of needle coke?'))
}

const sample = page('GD42','innovation/sample','从一份样品开始','Research Notes',[
  { key:'lead', title:'山东临邑　 /　 恒源碳材科研人员观察样品', asset:'G-M02', alt:'恒源碳材科研人员观察样品' },
  { key:'areas', title:'读懂原料' },
  { key:'text-1', title:'先看原料，再比较成品', body:'在高端碳材料研究院，科研人员把不同原料的特性与成品的表现放在一起，寻找影响针状焦性能的因素。' },
  { key:'text-2', title:'用在哪里，决定看什么', body:'电极焦和接头焦分别用于制造石墨电极及其接头。关注材料受热后尺寸的变化时，热膨胀系数是一项重要指标。' },
  { key:'plant', title:'从实验室回到现场', body:'科研人员结合生产装置的运行情况和下游的使用需求，与一线团队一起改进工艺。',
    asset:'G-M06', alt:'恒源碳材　/　针状焦样品', label:'阅读原料利用专题', to:'innovation/feedstock' },
], '原料的选择，如何影响油系针状焦的性能？')

const feedstock = page('GD43','innovation/feedstock','原料利用','Research Notes',[
  { key:'lead', title:'山东临邑　/　恒源碳材生产装置', asset:'G-M03', alt:'恒源碳材生产装置' },
  { key:'era-1', title:'2024　技术开发', body:'恒源开展戊烷脱沥青技术开发，研究石油系原料在高端碳材料生产中的利用。' },
  { key:'era-2', title:'2025　工业应用', body:'戊烷脱沥青技术进入产业化应用。同年，恒源在面向石墨电极接头的高端接头焦研发方面取得进展。' },
  { key:'more', title:'相关专题' },
  { key:'read-1', title:'从一份样品开始', body:'在研究院，观察原料与成品的关系', to:'innovation/sample' },
  { key:'read-2', title:'油系针状焦', body:'了解石墨电极与锂电负极两类用途', to:'industries/needle-coke' },
], '戊烷脱沥青技术从开发走向工业应用。')

function responsibility(en:boolean) {
  const t = (zh:string, english:string) => en ? english : zh
  return page(en ? 'GD86' : 'GD10','responsibility',t('社会责任','Responsibility'),'Our Responsibilities',[
    { key:'lead', title:t('马来西亚 · 波德申　/　现场检查','Port Dickson refinery, Malaysia'),
      asset:'G-M27', alt:t('波德申炼厂现场仪表检查','Checking an instrument at the Port Dickson refinery'),
      label:t('走进安全现场','Read about the fire drill'), to:t('responsibility/safety','news/story-safety') },
    { key:'practice', title:t('从车间到社区','At work and in the community'), body:t(
      '在山东临邑，厂房和车棚上方的空间用来发电。走出园区，恒源也曾把书送到村里的农家书屋。',
      'In Shandong, Hengyuan uses space above buildings and car parks to generate solar power. In the local community, employees have helped stock a village library.') },
    { key:'solar', title:t('光伏总装机容量','Installed solar capacity'), body:'6 MW', label:t('绿色能源','Solar power in Shandong'), to:'responsibility/solar' },
    { key:'date', title:'2018.02.06', body:t('临邑县林子镇','Linyi County') },
    { key:'library', title:t('农家书屋里的新书','New books for a village library'),
      body:t('恒源员工代表到小庞家村看望学生，为公共图书角捐赠图书。','Hengyuan employees visited students in Xiaopangjia Village and donated books to the community library.'),
      ...(!en && {label:'回顾助学活动', to:'responsibility/community'}) },
    { key:'more', title:t('责任动态','Related stories') },
    { key:'read-1', title:t('土壤修复项目签约','Soil remediation agreement in Linyi County'), body:t('2026.01.16　/　山东临邑','16 January 2026'), to:'news/story-soil' },
    { key:'read-2', title:t('环境信息公示','Public notice on the energy efficiency review'), body:t('查阅节能验收与环境保护公示','16 July 2025'),
      to:t('responsibility/disclosures','responsibility/energy-review') },
    { key:'read-3', title:t('聚丙烯车间应急演练','Fire safety drill at the polypropylene unit'), body:t('2020.11.09　/　全国消防日','9 November 2020'), to:'news/story-safety' },
  ], t('在波德申，安全工作从现场的一次检查开始。','At the Port Dickson refinery, safety starts with a routine instrument check.'))
}

const safety = page('GD44','responsibility/safety','安全生产','Health & Safety',[
  { key:'lead', title:'马来西亚波德申　/　炼厂工作现场', asset:'G-M29', alt:'两名员工在装置区核对记录', label:'栈桥上的恒源人', to:'about/jetty' },
  { key:'drill', title:'回到临邑车间', body:'2020 年 11 月 9 日，恒源石化在聚丙烯车间组织消防应急演练。巡检人员、班组和应急队伍在模拟情景中检验协同响应能力。',
    asset:'G-M34', alt:'2020 年全国消防日　/　应急演练现场', label:'阅读演练报道', to:'news/story-safety' },
  { key:'more', title:'相关记录' },
  { key:'read-1', title:'入厂安全告知', body:'马来亚银行代表团在参观中控室前观看安全告知视频', to:'news/story-maybank' },
  { key:'read-2', title:'环境信息公示', to:'responsibility/disclosures' },
], '在波德申炼厂的装置区，两名员工停下脚步，一起查看手里的记录。')

const solar = page('GD45','responsibility/solar','绿色能源','Solar Power',[
  { key:'lead', title:'恒源股份光伏总装机容量', body:'6 MW' },
  { key:'park', title:'园区上方的空间', body:'从生产区到办公区，屋顶和车棚提供了安放光伏组件的空间。6 兆瓦指的是装机容量，实际发电量随日照条件和运行时间变化。',
    asset:'G-M21', alt:'山东临邑　/　产业园建设影像' },
  { key:'more', title:'相关信息' },
  { key:'read-1', title:'节能验收报告公示', body:'退城入园转型升级项目', to:'responsibility/energy-review' },
  { key:'read-2', title:'土壤修复项目签约', body:'2026 年 1 月，山东临邑', to:'news/story-soil' },
], '在厂房、办公楼和停车位上方，恒源利用现有空间布设光伏设施。')

const community = page('GD46','responsibility/community','农家书屋里的新书','Community',[
  { key:'lead', title:'2018.02.06', body:'社会公益' },
  { key:'areas', title:'走进小庞家村' },
  { key:'text-1', title:'一份开学前的礼物', body:'书包、文具盒、水壶和笔记本，都是孩子们上学用得上的物品。员工代表把这些学习用品送到留守儿童手中。' },
  { key:'text-2', title:'给公共图书角添书', body:'在“薪书角”捐赠活动中，员工代表为村里的公共图书角捐赠了图书，让孩子们放学后也能到农家书屋读书。' },
  { key:'text-3', title:'一堂春节安全课', body:'活动当天，员工代表还在村里举办讲座，向村民和孩子们讲解春节期间的防火与安全防护知识。' },
  { key:'credit', title:'来源　/　恒源股份社会公益活动记录', label:'返回社会责任', to:'responsibility' },
], '2018 年春节前，恒源员工代表来到临邑县林子镇小庞家村，看望当地学生。')

const disclosures = page('GD47','responsibility/disclosures','环境信息公示','Public Notices',[
  { key:'lead', title:'全部公示', label:'返回社会责任', to:'responsibility' },
  { key:'energy', title:'节能验收' },
  { key:'environment', title:'环保验收' },
  { key:'assessment', title:'环境影响评价' },
  { key:'item-energy-1', title:'退城入园转型升级项目节能验收报告公示', body:'山东恒源石油化工股份有限公司\n公示日期　2025.07.16', to:'responsibility/energy-review' },
  { key:'item-environment-1', title:'退城入园转型升级项目环境保护竣工验收第二次公示', body:'恒源碳材料股份有限公司\n第二次公示' },
  { key:'item-assessment-1', title:'5 万吨／年负极材料前驱体项目环境影响评价公众参与第二次公示', body:'山东德沃乐普新材料科技股份有限公司\n第二次公示' },
  { key:'item-assessment-2', title:'5 万吨／年负极材料前驱体项目第一次环境影响评价信息公开', body:'山东德沃乐普新材料科技股份有限公司\n首次公开' },
], '按项目和建设单位查阅公示。征求意见的范围、期限和联系方式请以各公示原文为准。')

// R14's retrospective has its own approved summary. Never copy a bulletin’s
// contact details, attachments or URLs into a page template.
function notice(en:boolean) {
  const t = (zh:string, english:string) => en ? english : zh
  return page(en ? 'GD94' : 'GD17','responsibility/energy-review',
    t('退城入园转型升级项目节能验收报告公示','Public notice on energy efficiency at Hengyuan’s new site'),t('通知公告','Notices'),[
    { key:'lead', title:t('2025.07.16','16 Jul 2025'), body:t('恒源股份','Hengyuan'), label:t('新闻中心','Newsroom'), to:'news' },
    { key:'period', title:t('公示已结束','Comment period closed'), body:t('2025.07.16　—　2025.07.23','16 – 23 July 2025') },
    { key:'summary', title:t('查看原文','Original in Chinese'), to:'news/story-energy',
      body:t('山东恒源石油化工股份有限公司于2025年7月16日公示了退城入园转型升级项目节能验收报告的主要内容。项目全年综合能源消费量按当量值计算为206,873.97吨标准煤。\n根据公示，项目建设落实了能耗说明和节能承诺中的相关条款，工程方案、节能措施及设备设施符合合理用能要求。\n完整公示内容和公示期间的书面反馈要求，可查阅恒源股份当时发布的公示原文。',
        'On 16 July 2025, Shandong Hengyuan Petrochemical Company Limited published the key findings of the energy efficiency review for its relocation and upgrade project. The report put annual energy use at 206,873.97 tonnes of standard coal equivalent.\nThe review found that the project met its energy conservation commitments. Its design, equipment and energy-saving measures met the requirements for efficient energy use.') },
    { key:'more', title:t('延伸阅读','Related reading'), label:t('全部新闻','All news'), to:'news' },
    { key:'read-1', title:t('社会责任','Our responsibilities'), body:t('走进恒源','Hengyuan'), to:'responsibility',
      asset:'G-M27', alt:t('波德申炼厂现场检查','On-site checks at the Port Dickson refinery') },
    { key:'read-2', title:t('恒源股份与杰瑞环境治理签约，推进土壤修复','Hengyuan and Jereh sign soil remediation agreement'),
      body:t('2026.01.16','16 Jan 2026'), to:'news/story-soil', asset:'G-M35', alt:t('土壤修复项目签约','Signing the soil remediation agreement') },
  ], t('本次公示期为 2025 年 7 月 16 日至 7 月 23 日，现已结束。','The public comment period ran from 16 to 23 July 2025 and has closed.'))
}

export const corporateTemplates:GroupTemplate[] = [
  about(false), history, research(false), responsibility(false), notice(false), culture, letter, jetty, archive,
  sample, feedstock, safety, solar, community, disclosures, about(true), research(true), responsibility(true), notice(true),
]
