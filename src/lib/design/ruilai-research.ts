import type { GroupTemplate } from './group-template'
import type { Locale } from './public-model'

// R14 tech.cjs and the dated announcement in corp.cjs. Files, methods and
// technical values are resolved independently of these editorial sections.
function research(lang:Locale):GroupTemplate {
  const t = (zh:string,en:string)=>lang==='en'?en:zh
  return {
    scene:'RD16',slug:'research',lang,title:t('技术与质量','Technology and quality'),
    sections:[
      {key:'rd16-lead',title:t('技术与质量','Technology and quality'),asset:'R-M01',
        alt:t('顺酐分子结构示意','Maleic anhydride molecular model'),
        body:t('查规格、找资料，或核对一批材料的检验依据。','Look up specifications, find documents or check the test basis for a batch of materials.')},
      {key:'rd16-tds',title:t('产品规格','Product specifications'),body:t('核对品级、指标与约定范围','Check grades, properties and agreed limits')},
      {key:'rd16-msds',title:t('安全资料','Safety data'),body:t('查阅对应的安全技术说明书','Read the applicable safety data sheet')},
      {key:'rd16-batch',title:t('批次报告','Batch reports'),body:t('复核具体批次的检验结果','Verify inspection results for a specific batch')},
      {key:'rd16-topic',title:t('数字相同，为什么还要看方法？','Why do test methods matter when the numbers match?'),
        body:t('从两张资料的同一栏开始，看懂一项指标背后的单位、条件和依据。','Review the same field in two documents to understand the units, conditions and basis of a measurement.')},
      {key:'rd25-lead',title:t('数字相同，为什么还要看方法？','Why do test methods matter when the numbers match?'),
        body:t('从指标到依据　 / 　规格阅读指南','From properties to evidence / Reading specifications')},
      {key:'rd25-example',title:t('两个相同的数字','Two identical numbers'),
        body:t('两份材料资料都出现了“10”。当我们把指标、单位和检测条件补齐，两个数字就有了各自的含义。\n两行记录分别以质量和体积为基础，不能据此认定样品的组成相同。即使计量基础一致，还要继续核对方法和条件。',
          'Two documents both show “10”. Add the property, unit and test conditions to see what each value means.\nOne record is based on mass and the other on volume. They cannot establish that the samples have the same composition. Even with the same basis, check the methods and conditions.')},
      {key:'rd25-check',title:t('翻回原文，查这三处','Three checks in the original'),
        body:t('指标定义|指标全称和脚注通常会交代测量对象、计量基础和结果表达方式。\n方法版本|核对引用文件的名称、编号和版本。方法不同，需要先确认两组结果能否比较。\n适用条件|查明结果对应的样品与条件。如果资料只摘录了结论，请补齐原始记录。',
          'Definition|The full name and footnotes usually identify the property, measurement basis and reporting convention.\nMethod version|Check the title, number and edition of the reference. Confirm comparability when methods differ.\nConditions|Identify the sample and conditions. Obtain the original record if only a conclusion is available.')},
      {key:'rd26-lead',title:t('质量管理','Quality management'),
        body:t('产品规格写明要求，检验报告记录结果。核对一批材料，从确认文件对应的实物开始。','Specifications set requirements. Inspection reports record results. Start by matching the document to the material delivered.')},
      {key:'rd26-check',title:t('从品名到批号','From product name to batch number'),
        body:t('品名|先找对材料|核实化学名称、具体品级与形态。商品名相似，适用文件可能不同。\n方法|再看如何检测|查明指标含义、方法编号和适用条件。只看到数值，先向出具方索取完整说明。\n版本|确认适用依据|比较修订日期和生效范围，确认该批交付约定使用的版本。\n批号|回到实际交付|将检验报告上的批号与交付记录逐一对应，核对出具方与检验日期。',
          'Name|Identify the material|Confirm chemical name, grade and form. Similar trade names may have different documents.\nMethod|Check the test|Look for the property definition, method number and conditions. Ask the issuer for full details if only a number is shown.\nVersion|Confirm the applicable edition|Compare revision dates and scope with the agreed edition for this delivery.\nBatch|Check the delivery|Match each batch number to the delivery record. Verify the issuer and inspection date.')},
      {key:'rd26-ask',title:t('看到体系认证信息，可以据此判断一批产品合格吗？','Can certification show whether a specific batch meets requirements?'),
        body:t('体系认证有特定的主体、范围和有效期。判断具体批次，应核对约定的质量要求和对应的检验报告。',
          'System certification applies to a particular organisation, scope and period. For a specific batch, check the agreed quality requirements and the corresponding inspection report.')},
      {key:'rd27-lead',title:t('规格与单位','Specifications and units'),
        body:t('先选择产品，再核对适用品级、资料版本和计量单位。','Choose a product, then check the grade, document version and units.')},
      {key:'rd27-example',title:t('如何读一张规格表','How to read a specification'),
        body:t('范围表达的是要求。判断某一批次是否符合要求，还需要查看该批次在对应检验方法下的实测结果。',
          'A range describes the requirement. To assess a particular batch, check the measured result obtained by the applicable method.')},
      {key:'rd28-lead',title:t('资料中心','Document library'),
        body:t('顺酐与固酐可分别查询。查找固酐资料时，请确认文件注明适用于固态顺酐。','Search for maleic anhydride and its solid form separately. Confirm that the document applies to solid maleic anhydride.')},
      {key:'rd29-lead',title:t('资料核对指南','Document review guide')},
      {key:'rd52-lead',title:t('暂无公开原件','No public original available'),
        body:t('可向技术人员说明所需的品级、文件类型与语言。','Tell the technical team the grade, document type and language you need.')},
      {key:'rd53-lead',title:t('资料已撤回','Document withdrawn'),
        body:t('此链接已停止提供预览和下载。如已保存旧文件，请先向出具方确认是否有替代版本。','This link no longer offers a preview or download. Ask the issuer whether a replacement is available before using an older copy.')},
      {key:'rd92-lead',title:t('瑞来通过三项管理体系认证','Ruilai announces three management system certifications'),
        body:t('瑞来新材料发布消息，公司获得中国质量认证中心（CQC）颁发的三项管理体系认证证书，涉及质量、环境和职业健康安全。',
          'Ruilai announced that the China Quality Certification Centre (CQC) had issued three management system certificates for quality, the environment and occupational health and safety.')},
      {key:'rd92-systems',title:t('认证覆盖哪些管理工作？','What does the certification cover?'),
        body:t('从原料采购、生产到产品交付，三项体系分别关注质量管理、环境管理和工作人员的职业健康安全。公司在 2026 年 5 月 18 日署名的消息中披露了此次认证情况。',
          'The three systems cover quality, the environment and occupational health and safety from purchasing to production and delivery. The company disclosed the certifications in a statement dated 18 May 2026.')},
      {key:'rd92-documents',title:t('查阅质量资料','Quality documents'),
        body:t('核验供应商资质时，请以证书原件载明的认证范围和有效期为准。需要核对某批次的产品指标，请另行查阅对应的检验报告。',
          'Check the original certificate for scope and validity. Check the relevant inspection report for the properties of a particular batch.')},
    ],
  }
}

export const ruilaiResearchTemplates:GroupTemplate[] = [research('zh'),research('en')]
