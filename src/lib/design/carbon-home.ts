import type { GroupSection, GroupTemplate } from './group-template'

type Opening = 'CD01' | 'CD03' | 'CD04'

// R14 carbon-d / Carbon-Complete-Studio D.cjs and home.cjs. Only the
// opening order changes. Slots, translations and bound pages retain their
// native block keys. Technical values and news are never seeded as prose.
function home(opening:Opening, en = false):GroupTemplate {
  const t = (zh:string, english:string) => en ? english : zh
  const covers:Record<Opening,GroupSection> = {
    CD01:{
      key:'cd01-lead', title:t('油系针状焦','Needle coke'),
      body:t('从石墨电极，到锂电负极','For graphite electrodes and battery anodes'),
      asset:'C-M07', alt:t('针状焦意象，AI 视觉示意','Coke study, AI illustration'),
    },
    CD03:{
      key:'cd03-lead', title:t('临邑生产基地','Linyi production base'),
      body:t('从油浆萃取，到针状焦煅烧','From slurry oil extraction to needle coke calcination'),
      asset:'C-M10', alt:t('临邑生产基地装置','Equipment at the Linyi production base'),
      to:'plant', label:t('沿工序参观','Explore the process'),
    },
    CD04:{
      key:'cd04-lead', title:t('高端碳材料研究院','Carbon Materials Research Institute'),
      body:t('从重质油组分到针状焦显微结构','From heavy oil fractions to the microstructure of needle coke'),
      asset:'C-M09', alt:t('研究人员观察样品','A researcher examining a sample'),
      to:'institute', label:t('走进研究院','Visit the institute'),
    },
  }
  const lead = covers[opening]
  return {
    scene:en ? 'CD34' : opening, lang:en ? 'en' : 'zh', slug:'home',
    title:t('恒源碳材料股份有限公司','Hengyuan Carbon Materials Co., Ltd.'),
    sections:[
      lead, ...Object.values(covers).filter(row => row !== lead),
      {key:'cd-electrode', title:t('电极焦','Electrode coke'), body:t('电极本体','Electrode body'),
        asset:'C-M38', alt:t('电极本体示意','Electrode body illustration')},
      {key:'cd-nipple', title:t('接头焦','Nipple coke'), body:t('螺纹接头','Nipple'),
        asset:'C-M40', alt:t('螺纹接头示意','Threaded nipple illustration')},
      {key:'cd-anode', title:t('负极焦','Anode coke'), body:t('锂电负极','Battery anode'),
        asset:'C-M39', alt:t('圆柱电芯示意','Cylindrical cell illustration')},
      {key:'cd-steel', title:t('一根电极，两种焦','One electrode, two cokes'),
        body:t('电弧炉里，螺纹接头把一节节石墨电极连成柱。电极本体与接头，对针状焦的要求有何不同？',
          'In an electric arc furnace, threaded nipples join the graphite electrodes into columns. How do their coke requirements differ?'),
        asset:'C-M01', alt:t('冶炼行业影像','Steel industry')},
      {key:'cd-model', title:t('石墨电极分解示意　/　非等比例','Exploded view · Not to scale'),
        body:t('电极本体|电极焦\n双锥螺纹接头|接头焦','Electrode body|Electrode coke\nTapered nipple|Nipple coke'),
        asset:'C-M06', alt:t('石墨电极本体和双锥螺纹接头分解示意','Exploded view of a graphite electrode and its tapered nipple')},
      {key:'cd-compare', title:t('技术指标对照','Compare specifications'),
        body:t('公开用途指标，非批次实测值。','Public limits by use, not batch data.')},
      {key:'cd-cell', title:t('从负极焦到人造石墨','From coke to synthetic graphite'),
        body:t('负极焦可用于制备锂离子电池的人造石墨负极材料。充放电时，锂离子在石墨层间嵌入和脱出。',
          'Anode coke is a feedstock for synthetic graphite. Lithium ions move between its layers as a cell charges and discharges.'),
        asset:'C-M05', alt:t('圆柱电芯，AI 应用示意','Battery cells, AI illustration')},
      {key:'cd-catalogue', title:t('产品目录','Product index'),
        body:t('搜索产品、用途或技术资料','Search products, uses or documents')},
      {key:'cd-lab', title:t('细看碳的纹理','Inside carbon'),
        body:t('在高端碳材料研究院，研究人员分析重质油组分，观察针状焦的显微结构，研究原料特性与碳材料性能之间的关系。',
          'Our researchers examine heavy oil fractions and the microstructure of needle coke to study how feedstocks affect material properties.'),
        asset:'C-M09', alt:t('高端碳材料研究院研究人员观察样品','A researcher examining a sample at the institute'),
        to:'institute', label:t('走进研究院','Visit the institute')},
      {key:'cd-base', title:t('恒源碳材','Our site'),
        body:t('恒源碳材料股份有限公司扎根山东临邑，专注于油系碳材料。从油浆萃取、精制到制焦、煅烧，了解针状焦的生产过程。',
          'Hengyuan Carbon Materials specialises in petroleum-based carbon materials in Shandong. Explore extraction, refining, coking and calcination.'),
        asset:'C-M21', alt:t('山东临邑生产基地全景','Panorama of the Linyi production base in Shandong'),
        to:'plant', label:t('走进生产基地','Visit the plant')},
      {key:'cd-stats', title:t('山东省德州市临邑县','Linyi County, Dezhou, Shandong'),
        body:t('2021|年|公司成立\n1208|亩|公司占地面积\n18|万吨 / 年|针状焦装置规模',
          '2021||Founded\n1208|mu|Site area\n180,000|t/y|Needle coke unit')},
      {key:'cd-news', title:t('恒源纪事','Latest news'), news:3},
    ],
  }
}

export const carbonTemplates:readonly GroupTemplate[] = (['CD01','CD03','CD04'] as const)
  .flatMap(opening => [home(opening),home(opening,true)])
