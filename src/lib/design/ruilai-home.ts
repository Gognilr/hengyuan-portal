import type { GroupTemplate } from './group-template'
import type { Locale } from './public-model'

// R14 ruilai-d/01–03, Ruilai-Complete-Studio/D.cjs and home.cjs.
// Product identities, destinations, visibility and news come from the site.
function home(lang:Locale):GroupTemplate {
  const t = (zh:string,en:string) => lang === 'en' ? en : zh
  return {
    scene:t('RD01','RD03'), slug:'home', lang,
    title:t('瑞来新材料（山东）有限公司','RUILAI'),
    sections:[
      {key:'rd-maleic', title:t('顺酐','Maleic Anhydride'), body:t('顺丁烯二酸酐','01 / 04'),
        asset:'R-M20', alt:t('顺酐分子结构示意','Illustration of the maleic anhydride molecule')},
      {key:'rd-solid', title:t('固酐','Solid maleic anhydride'),
        body:t('瑞来已产出固酐。按固态产品查阅规格、包装与交付资料。',
          'Production of solid maleic anhydride has begun. Check product specifications, packaging and delivery separately.'),
        asset:'R-M24', alt:t('固酐形态意象','Solid maleic anhydride concept illustration')},
      {key:'rd-wind', title:t('从顺酐，到风的形状。','What shapes a blade?'),
        body:t('风机叶片里的玻璃纤维，靠什么结合在一起？部分叶片用的是不饱和聚酯树脂。顺酐就是制造这种树脂的原料之一。',
          'Some wind turbine blades use unsaturated polyester resin to bind glass fibres. Maleic anhydride is one of the raw materials used to make that resin.'),
        asset:'R-M04', alt:t('云间风场俯拍','Wind turbines among clouds')},
      {key:'rd-yacht', title:t('船体的曲线，如何定型？','Curves that hold'),
        body:t('不饱和聚酯树脂与玻璃纤维','Polyester resin and glass fibre'),
        asset:'R-M06', alt:t('游艇尾流俯拍','A boat and its wake')},
      {key:'rd-coating', title:t('薄薄一层，隔开风雨','A coat against the elements'),
        body:t('醇酸树脂与表面涂层','Alkyd resins and surface coatings'),
        asset:'R-M02', alt:t('铜色弧形立面','Curved building facade')},
      {key:'rd-works', title:t('做精做细','Precision Care'), body:t('山东 · 德州 · 临邑','Linyi, Dezhou, Shandong'),
        asset:'R-M12', alt:t('生产基地全景','Site panorama'), to:'tour', label:t('厂区影像','Explore the site')},
      {key:'rd-unit', title:t('顺酐装置现场','Maleic anhydride unit'),
        asset:'R-M17', alt:t('顺酐装置现场','Maleic anhydride unit')},
      {key:'rd-site', title:t('生产基地','Our site'), asset:'R-M11', alt:t('塔器与厂房','Towers and buildings at the site')},
      {key:'rd-milestone', title:t('第一批顺酐，从这里出发。','Our first batch of maleic anhydride'),
        body:t('2022 年，瑞来新材料在山东临邑成立。2024 年 7 月 8 日，瑞来顺酐装置产出首批合格产品。',
          'Founded in 2022 in Linyi, Shandong, the company reported its first qualifying batch of maleic anhydride on 8 July 2024.'),
        to:'about', label:t('了解瑞来','Our company')},
      {key:'rd-stats', title:t('临邑化工产业园','Linyi Chemical Industrial Park'),
        body:t('20|万吨 / 年|顺酐装置设计规模\n25|万吨 / 年|混丁分离单元设计规模',
          '200|kt / year|Maleic anhydride · design\n250|kt / year|C4 separation · design')},
      {key:'rd-docs', title:t('查找产品资料','Product documents'),
        body:t('输入产品名称或 CAS 号','Search by product or CAS number')},
      {key:'rd-news', title:t('瑞来动态','News'), news:4},
    ],
  }
}

export const ruilaiHomeTemplates:GroupTemplate[] = [home('zh'),home('en')]
