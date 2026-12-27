import type { GroupTemplate } from './group-template'

type Section = GroupTemplate['sections'][number]
type StillScene = 'GD18' | 'GD19' | 'GD20'

// R14 group-d, D.cjs / home.cjs. These values seed editable page blocks only.
// GD02 and GD22 are crops of the same page. The two locales share slot keys.
function home(en: boolean, still?: StillScene): GroupTemplate {
  const t = (zh: string, english: string) => en ? english : zh
  const corp = t('山东恒源石油化工股份有限公司', 'Shandong Hengyuan Petrochemical Company Limited')
  const services = [
    { title:t('国际贸易', 'Trading'), company:t('恒源国际', 'Hengyuan International'), to:'international/trade' },
    { title:t('编织袋生产', 'Woven bags'), company:t('恒源塑编', 'Hengyuan Packaging'), to:'industries/woven-bags' },
    { title:t('安全阀校验', 'Safety valve testing'), company:t('恒源塑编', 'Hengyuan Packaging'), to:'industries/valve-testing' },
    { title:t('密封垫片', 'Gaskets'), company:t('恒源建材', 'Hengyuan Jiancai'), to:'industries/gaskets' },
  ]
  const topics = [
    { title:t('新闻中心', 'News'), to:'news' },
    { title:t('恒源期刊', 'Journal'), to:'journal' },
    { title:t('影像中心', 'Media library'), to:'gallery' },
  ]
  const contacts = [
    { title:t('产品咨询', 'Products'), to:'contact/products' },
    { title:t('原料采购', 'Feedstocks'), to:'contact/feedstocks' },
    { title:t('物资采购', 'Supplies'), to:'contact/supplies' },
    { title:t('人才招聘', 'Careers'), to:'careers' },
    { title:t('投诉建议', 'Feedback'), to:'contact/feedback' },
  ]
  const sections: Section[] = [
    {
      key:'gd01-lead', title:t('创新、开放、融合、共赢', 'Innovation. Openness. Integration. Shared success.'), body:corp,
      locations:[
        { title:t('高端碳材料', 'Carbon materials'), asset:'G-M10', alt:t('山东临邑产业园航拍', 'Aerial view of the Linyi industrial park'), to:'industries/carbon' },
        { title:t('海外炼化', 'Oil refining'), asset:'G-M28', alt:t('傍晚的波德申炼厂', 'Port Dickson refinery at dusk'), to:'international' },
      ],
    },
    ...(still ? scenes(still) : []),
    {
      key:'gd-world', title:t('产业布局', 'Industries'),
      body:t('1970 年，恒源股份的前身临邑县石油化工厂在山东创立。今天，恒源在国内发展油系高端碳材料，在马来西亚开展石油炼化与区域贸易。',
        'Founded in Linyi County, Shandong, in 1970, Hengyuan now works in carbon materials in China and in refining and regional trade in Malaysia.'),
    },
    {
      key:'gd-land', title:t('油系针状焦', 'Petroleum needle coke'), asset:'G-M04', to:'industries/needle-coke',
      alt:t('临邑高端碳材料产业园装置', 'Equipment in the Linyi carbon materials industrial park'),
      body:t('电极焦和接头焦用于制造石墨电极及其接头，负极焦则面向锂电池负极材料领域。',
        'Electrode coke and nipple coke are used in graphite electrodes and their joints. Anode coke is used to make anode materials for lithium-ion batteries.'),
    },
    { key:'gd-land-meta', title:t('恒源碳材', 'Hengyuan Carbon'),
      body:t('山东临邑\n电极焦\n接头焦\n负极焦', 'Linyi, Shandong\nElectrode coke\nNipple coke\nAnode coke') },
    {
      key:'gd-sea', title:t('交通燃料与化工原料', 'Fuels and feedstocks'), asset:'G-M42', to:'international/products',
      alt:t('波德申炼厂现场', 'On site at the Port Dickson refinery'),
      body:t('在马六甲海峡沿岸，恒源炼油有限公司（HRC）生产汽油、柴油、航空燃料以及轻石脑油、丙烯等产品。',
        'On the Strait of Malacca, Hengyuan Refining Company Berhad (HRC) produces petrol, diesel, jet fuel, light naphtha and propylene.'),
    },
    { key:'gd-sea-meta', title:t('恒源炼油', 'Hengyuan Refining'),
      body:t('马来西亚波德申\n汽油与柴油\n航空燃料\n化工原料', 'Port Dickson, Malaysia\nPetrol and diesel\nJet fuel\nFeedstocks') },
    { key:'gd-services', title:t('产业布局', 'Industries'), body:services.map(row => row.title + '|' + row.company).join('\n') },
    { key:'gd-links', title:t('产业布局', 'Industries'), links:services.map(({title,to}) => ({title,to})) },
    {
      key:'gd-people', title:t('栈桥上的恒源人', 'On the jetty'), asset:'G-M26',
      alt:t('波德申炼厂栈桥上的一线员工', 'A worker on the jetty at the Port Dickson refinery'),
      body:t('沿白色钢架向海面望去，红色工装格外醒目。跟随手持对讲机的一线员工，走进马来西亚波德申炼厂。',
        'A radio in hand, a worker in red stands out against the white steel of the walkway. Meet the people at the Port Dickson refinery.'),
      label:t('一线纪实', 'Read the story'), to:'about/jetty',
    },
    { key:'gd-tech', title:t('研发与责任', 'Research and responsibility'), label:t('更多专题', 'More stories'), to:'responsibility' },
    {
      key:'gd-study', title:t('从一份样品开始', 'It starts with a sample'), asset:'G-M02',
      alt:t('高端碳材料研究院科研人员观察样品', 'A researcher examining a sample'),
      body:t('哪些原料适合生产高端针状焦？在临邑，高端碳材料研究院的科研人员对比样品性能，研究原料特性与成品品质的关系。',
        'Which feedstocks make good needle coke? Researchers in Linyi compare samples to understand how the choice of feedstock affects the finished material.'),
      label:t('走进研究院', 'Explore our research'), to:'innovation',
    },
    { key:'gd-solar', title:t('屋顶上的清洁能源', 'Rooftop solar'), body:'6 MW',
      label:t('恒源股份光伏总装机容量', 'Installed solar capacity'), to:'responsibility/solar' },
    { key:'gd-safe', title:t('在波德申，守好每一班岗', 'On shift in Port Dickson'), asset:'G-M29',
      alt:t('波德申炼厂员工在现场核对工作', 'Site checks at the Port Dickson refinery'),
      label:t('现场安全', 'Site safety'), to:'responsibility/safety' },
    {
      key:'gd-history', title:t('从临邑出发', 'Roots in Linyi'), asset:'G-M21',
      alt:t('临邑产业园建设影像', 'Building the industrial park in Linyi'),
      body:t('12 月，高端碳材料产业园试运行，\n产出首塔油系针状焦。', 'In December, the new park produced its first batch of petroleum needle coke during trial operations.'),
      label:t('全部历程', 'Full timeline'), to:'about/history',
    },
    // The date of the highlighted image and event is independent of the
    // order and number of entries subsequently added to the timeline.
    { key:'gd-years', title:'2023',
      body:t('1970|扎根临邑\n2016|走向海外\n2021|布局碳材料\n2023|首塔产出',
        '1970|Founded in Linyi\n2016|Overseas refining\n2021|Carbon materials\n2023|First batch') },
    { key:'gd-news', title:t('恒源动态', 'Latest news'), news:4 },
    { key:'gd-topics', title:topics[0].title, body:topics.slice(1).map(row => row.title).join('\n') },
    { key:'gd-contact', title:t('联系恒源', 'Contact us'), body:contacts.map(row => row.title).join('\n') },
    { key:'gd-more', title:t('新闻中心', 'News'), links:[...topics,...contacts] },
  ]
  return { scene:still ?? (en ? 'GD21' : 'GD01'), lang:en ? 'en' : 'zh', title:corp, slug:'home',
    eyebrow:'HENGYUAN　 /　 SINCE 1970', sections }
}

// GD23 is the four-image selection for an actual still cover. Selection never
// overwrites the two location slots or creates a second home route.
function scenes(selected: StillScene): Section[] {
  const rows = [
    { title:'海外炼化', body:'马来西亚 · 波德申', label:'走进波德申炼厂', asset:'G-M25', alt:'波德申炼厂全景', to:'international/refinery' },
    { title:'高端碳材料', body:'中国 · 山东临邑', label:'探访临邑产业园', asset:'G-M10', alt:'山东临邑产业园航拍', to:'industries/linyi' },
    { title:'材料研究', body:'中国 · 山东临邑', label:'走进研究院', asset:'G-M02', alt:'科研人员观察样品', to:'innovation' },
    { title:'一线纪实', body:'马来西亚 · 波德申', label:'栈桥上的恒源人', asset:'G-M26', alt:'波德申炼厂栈桥上的一线员工', to:'about/jetty' },
  ]
  return rows.map((row, i) => ({ ...row, key:selected === 'GD' + (17 + i) ? 'gd' + (17 + i) + '-still' : 'gd-alt-' + i }))
}

export const homeTemplates: GroupTemplate[] = [home(false), home(true), home(false, 'GD18'), home(false, 'GD19'), home(false, 'GD20')]
