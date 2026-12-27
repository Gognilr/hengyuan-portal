import type { Locale } from '../../../lib/design/public-model'
import { useArt } from './detail-model'

// R14 carbon-d CD49–56. Keep all eight original navigation entries even
// when the published catalogue has no results for one of them.
export function categoryDesigns(lang: Locale) {
  const en = lang === 'en'
  return [
    {
      slug: 'zzj1', scene: 'r49', image: 'C-M29', title: 'Green needle coke', label: en ? 'Green needle coke' : '针状焦（生焦）',
      intro: en ? 'Green needle coke is the material before calcination. Check the sample and the processing stage required.'
        : '生焦是煅烧前的针状焦。查阅实物，确认后续加工需要的原料状态。',
      requirements: en ? [['Calcination', 'Confirm green or calcined coke'], ['Sampling', 'Specify sample quantity and evaluation purpose']]
        : [['煅烧状态', '确认需要生焦还是煅后焦'], ['取样要求', '说明样品数量和评价用途']],
    },
    {
      slug: 'zzj2', scene: 'r50', image: 'C-M14', title: 'Calcined needle coke', label: en ? 'Calcined needle coke' : '针状焦（熟焦）',
      intro: en ? 'Review calcined samples and public inspection tables for electrode bodies and nipples.'
        : '从电极与接头的不同用途出发，查阅煅后样品和公开检验表。',
      requirements: en ? [['End use', 'Choose electrode bodies or nipples'], ['Sieving', 'Specify range, units and test method']]
        : [['用途指标', '选择电极本体用或接头用'], ['筛分要求', '注明所需范围、单位和试验方法']],
    },
    {
      slug: 'zzj3', scene: 'r51', image: 'C-M33', title: 'By-products', label: en ? 'By-products' : '针状焦副产品',
      intro: en ? 'Tell the market service team the product and use. Check specifications and delivery documents.'
        : '向市场服务部说明具体品名与用途，核对产品规格及交付文件。',
      requirements: en ? [['Product', 'Give the exact name and stage of use'], ['Technical data', 'Specify the quality or safety documents required']]
        : [['意向品种', '请提供具体品名与使用环节'], ['技术资料', '请注明所需的质量或安全文件']],
    },
    {
      slug: 'hgcp1', scene: 'r52', image: 'C-M26', title: 'Chemicals', label: en ? 'Chemicals' : '化工产品',
      intro: en ? 'Find the contact for the chemical and discuss grade, packaging and documentation.'
        : '按具体化学品名称查找业务联系人，沟通等级、包装与资料需求。',
      requirements: en ? [['Identification', 'Give the Chinese name or CAS number'], ['Documents', 'Specify the safety and quality information required']]
        : [['产品识别', '提供中文品名或 CAS 号'], ['随货资料', '说明所需安全信息和质量文件']],
    },
    {
      slug: 'zjxlq', scene: 'r53', image: 'C-M28', title: 'Mesophase pitch', label: en ? 'Mesophase pitch' : '中间相沥青',
      intro: en ? 'Discuss the intended use of mesophase pitch, from precursor research to sample evaluation.'
        : '从碳材料前驱体研究到样品评价，按用途沟通中间相沥青需求。',
      requirements: en ? [['Intended use', 'Describe the carbon material or research topic'], ['Sample', 'Specify the softening point and test method to check']]
        : [['意向用途', '说明碳材料制备方向或研究课题'], ['样品要求', '列明希望核对的软化点和测试方法']],
    },
    {
      slug: 'djysm', scene: 'r54', image: 'C-M19', title: 'Isostatic graphite', label: en ? 'Isostatic graphite' : '等静压石墨',
      intro: en ? 'Prepare drawings or specifications for the material and machining dimensions you need.'
        : '从材料需求到加工尺寸，选择咨询项目，准备图纸或规格说明。',
      requirements: en ? [['Conditions', 'Describe the environment and machining needs'], ['Dimensions', 'Give shape, dimensions, tolerances and units']]
        : [['使用条件', '说明使用环境与加工需求'], ['尺寸要求', '提供形状、尺寸、公差与单位']],
    },
    {
      slug: 'txwz', scene: 'r55', image: 'C-M27', title: 'Carbon fibre felt', label: en ? 'Carbon fibre felt' : '碳纤维毡',
      intro: en ? 'Confirm the form and use environment, then discuss thickness, width and sample requirements.'
        : '先确定所需形态与使用环境，再核对材料厚度、幅宽和样品要求。',
      requirements: en ? [['Form', 'Specify thickness, width and units'], ['Evaluation', 'Describe the environment and target performance']]
        : [['材料形态', '明确所需厚度、幅宽与单位'], ['评价条件', '说明使用环境与目标性能']],
    },
    {
      slug: 'fjcl', scene: 'r56', image: 'C-M20', title: 'Anode materials', label: en ? 'Anode materials' : '负极材料',
      intro: en ? 'Explore materials for battery anodes. For coke feedstock for synthetic graphite, see anode coke.'
        : '了解面向电池负极的材料类别。采购人造石墨用焦料，请进入负极焦。',
      requirements: en ? [['Application', 'Describe the battery system and evaluation goals'], ['Evaluation', 'Check initial efficiency, rate and cycling test conditions']]
        : [['应用方向', '说明电池体系与评价目标'], ['材料评价', '核对首效、倍率与循环测试条件']],
    },
  ] as const
}

export function selectionDesigns(lang: Locale) {
  const en = lang === 'en'
  const intros = {
    electrode: en ? 'For graphite electrode bodies, check the end use and the particle size range required.'
      : '制备石墨电极本体，关注用途要求和所需的粒度范围。',
    nipple: en ? 'For threaded tapered nipples, check the nitrogen content and strength of the coke.'
      : '制备双锥螺纹接头，核对接头用焦的氮含量与强度。',
    anode: en ? 'For synthetic graphite, check whether you need coke feedstock or anode material.'
      : '制备人造石墨，先确认需要焦原料还是负极材料。',
  }
  return (['electrode', 'nipple', 'anode'] as const).map(key => {
    const art = useArt[key]
    return { key, large: art.big, small: art.small, title: art[lang], part: en ? art.partEn : art.part, intro: intros[key] }
  })
}
