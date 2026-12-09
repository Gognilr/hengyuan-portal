export const extensionsSeed: Record<
  string,
  {
    documents: any[]
    certificates: any[]
    faqs: any[]
    customForms: any[]
    irReports: any[]
    suppliers: any[]
  }
> = {
  hytcl: {
    documents: [
      {
        category: 'tds',
        docCode: 'DOC-HYTC-TDS01',
        version: 'Rev 2026.2',
        languageTag: 'zh-en',
        fileSizeLabel: 'PDF · 1.4 MB',
        downloadCount: 318,
        publishedAt: '2026-11-28',
        zh: {
          title: '恒源碳材 油系煅后针状焦（HY-JP-UHP / HY-DJ-UHP1）全系技术手册 TDS',
          summary: '涵盖 X-Coker™ 两炉三塔针状焦真密度、CTE、硫氮灰分指标对比及 Ø600–800mm UHP 电极应用指南。',
        },
        en: {
          title: 'Hengyuan Carbon Calcined Petroleum Needle Coke (HY-JP-UHP / HY-DJ-UHP1) Full TDS',
          summary: 'Complete real density, CTE, sulfur/nitrogen specs and Ø600–800mm UHP graphite electrode application guide.',
        },
      },
      {
        category: 'msds',
        docCode: 'DOC-HYTC-SDS02',
        version: 'Rev 2026.1',
        languageTag: 'zh-en',
        fileSizeLabel: 'PDF · 980 KB',
        downloadCount: 204,
        publishedAt: '2026-10-15',
        zh: {
          title: '油系针状焦（生焦/熟焦）与中间相沥青化学品安全技术说明书（MSDS/SDS）',
          summary: '符合 GHS 与海运危化品包装规范，含防尘防静电操作、消防急救及港口出口清关指引。',
        },
        en: {
          title: 'Petroleum Needle Coke & Mesophase Pitch Safety Data Sheet (MSDS/SDS)',
          summary: 'GHS-compliant safety handling, dust control, and international maritime export guidance.',
        },
      },
      {
        category: 'brochure',
        docCode: 'DOC-HYTC-CAT03',
        version: '2026 版',
        languageTag: 'zh-en',
        fileSizeLabel: 'PDF · 6.8 MB',
        downloadCount: 412,
        publishedAt: '2026-09-20',
        zh: {
          title: '恒源碳材料股份有限公司 1208 亩碳材产业园企业画册与产品总目录',
          summary: '全景介绍 55 万吨油浆脱固/超临界萃取、40 万吨富芳加氢、18 万吨针状焦及 20 万吨特种油加氢装置。',
        },
        en: {
          title: 'Hengyuan Carbon 1,208-Mu Advanced Carbon Industrial Park Corporate Brochure',
          summary: 'Full overview of our integrated de-ashing, supercritical extraction, hydrotreating, and X-Coker™ units.',
        },
      },
      {
        category: 'compliance',
        docCode: 'DOC-HYTC-SRM04',
        version: 'Rev 2026.1',
        languageTag: 'zh',
        fileSizeLabel: 'PDF · 720 KB',
        downloadCount: 156,
        publishedAt: '2026-08-10',
        zh: {
          title: '恒源碳材阳光采购供应商准入标准与商业行为准则',
          summary: '明确原料油浆、备品备件与工程总包供方准入资格、评审流程及反舞弊合规红线。',
        },
        en: {
          title: 'Hengyuan Carbon Supplier Qualification Standards & Code of Conduct',
          summary: 'Qualification criteria, audit workflow, and zero-tolerance ethics guidelines for partners.',
        },
      },
    ],
    certificates: [
      {
        category: 'system',
        certCode: 'ISO 9001:2015',
        issuedAt: '2024-06-15',
        validUntil: '2027-06-14',
        hideWhenExpired: true,
        sortOrder: 10,
        zh: {
          title: '质量管理体系认证证书（针状焦及碳材料制造）',
          issuer: '中国质量认证中心（CQC）',
          scope: '覆盖 18 万吨/年油系针状焦（生焦/熟焦）、煅后焦及特种油品全流程生产与质量检验。',
        },
        en: {
          title: 'ISO 9001:2015 Quality Management System Certification',
          issuer: 'China Quality Certification Centre (CQC)',
          scope: 'Covers full-process production and QC of petroleum needle coke and hydrotreated specialty oils.',
        },
      },
      {
        category: 'system',
        certCode: 'ISO 14001 / 45001',
        issuedAt: '2024-08-01',
        validUntil: '2027-07-31',
        hideWhenExpired: true,
        sortOrder: 20,
        zh: {
          title: '环境管理体系与职业健康安全管理体系双认证',
          issuer: '方圆标志认证集团（CQM）',
          scope: '覆盖临邑省级化工产业园红坛大街 169 号全厂区清洁生产、超低排放与本质安全管理。',
        },
        en: {
          title: 'ISO 14001 & ISO 45001 HSE Dual Certification',
          issuer: 'CQM Certification Group',
          scope: 'Covers clean production, ultra-low emission monitoring, and plant-wide HSE management.',
        },
      },
      {
        category: 'license',
        certCode: '（鲁）WH安许证字〔2024〕140188',
        issuedAt: '2024-01-01',
        validUntil: '2026-12-28',
        hideWhenExpired: true,
        sortOrder: 30,
        zh: {
          title: '危险化学品安全生产许可证（即将到期续期演示）',
          issuer: '山东省应急管理厅',
          scope: '核准油浆加氢、延迟焦化及特种油加氢联产安全运行许可（距到期不足 30 天，后台仪表盘自动预警）。',
        },
        en: {
          title: 'Hazardous Chemicals Production Safety License (Expiring Alert Demo)',
          issuer: 'Shandong Dept. of Emergency Management',
          scope: 'Triggers automatic 30-day renewal alert in the unified admin dashboard.',
        },
      },
      {
        category: 'patent',
        certCode: 'ZL202310984215.6',
        issuedAt: '2024-11-12',
        validUntil: null,
        hideWhenExpired: false,
        sortOrder: 40,
        zh: {
          title: '一种催化裂化油浆超临界萃取耦合两炉三塔制备低 CTE 针状焦的方法',
          issuer: '国家知识产权局',
          scope: '发明专利：显著降低成品针状焦灰分与热膨胀系数，提升大规格 UHP 石墨电极接头抗热震性能。',
        },
        en: {
          title: 'Invention Patent: Supercritical Extraction Coupled with 2-Furnace 3-Drum Low-CTE Needle Coke',
          issuer: 'CNIPA (China National IP Administration)',
          scope: 'Reduces ash and CTE while improving thermal shock resistance for UHP electrode nipples.',
        },
      },
    ],
    faqs: [
      {
        category: 'product',
        sortOrder: 10,
        zh: {
          question: '恒源碳材 X-Coker™ 两炉三塔工艺产出的电极焦与常规针状焦有何核心差异？',
          answer: '公司配套 55 万吨油浆脱固、55 万吨超临界萃取与 40 万吨富芳烃加氢精制，先从分子源头脱除催化剂灰分与硫氮杂原子，再经 X-Coker™ 两炉三塔平稳焦化，使成品真密度 ≥ 2.14 g/cm³、CTE 低至 0.98–1.05×10⁻⁶/℃，可替代进口高端接头焦。',
        },
        en: {
          question: 'What differentiates Hengyuan Carbon’s X-Coker™ two-furnace three-drum needle coke?',
          answer: 'Upstream 550K MT/yr slurry de-ashing, supercritical extraction, and 400K MT/yr aromatic hydrotreating remove ash and sulfur/nitrogen before coking, achieving ≥2.14 g/cm³ real density and CTE ≤1.02×10⁻⁶/°C.',
        },
      },
      {
        category: 'commercial',
        sortOrder: 20,
        zh: {
          question: '如何申请电极焦、负极焦小试样品及对应批次 COA 质检报告？',
          answer: '您可以直接拨打市场开发一部（0534-8219609）或市场开发二部（0534-8219625），也可在本页下方“小试样品申领登记表”或产品详情页发起在线申样，凭自动生成的回执号随时追踪寄送进度。',
        },
        en: {
          question: 'How do I request trial samples and batch COA reports?',
          answer: 'Call Marketing Dept I (+86 0534-8219609) / Dept II (+86 0534-8219625) or submit the online sample registration form below to receive an instant tracking receipt number.',
        },
      },
      {
        category: 'logistics',
        sortOrder: 30,
        zh: {
          question: '支持哪些包装规格和海运出口贸易条款？',
          answer: '国内支持 800kg/1000kg 防潮覆膜吨袋（由集团恒源塑编高标定制）及散装罐车发运；海外出口支持青岛港集装箱吨袋及 FOB / CIF / DDP 贸易条款，随货提供中英文全项 COA 与 MSDS。',
        },
        en: {
          question: 'What packaging and international shipping terms are supported?',
          answer: 'We ship in 800kg/1000kg moisture-proof jumbo bags or bulk container liners via Qingdao Port under FOB, CIF, or DDP terms with bilingual COA and MSDS.',
        },
      },
    ],
    customForms: [
      {
        slug: 'sample-trial-request',
        active: true,
        zh: {
          title: '针状焦 / 特种油品小试与中试样品申领表',
          description: '由后台「零代码表单引擎」可视化配置生成，提交后自动分配至技术应用中心并生成 FM- 回执号供实时查进度。',
          submitLabel: '提交样品申领并获取回执号',
          successMessage: '您的样品申领单已受理，技术服务团队将在 24 小时内安排顺丰/专线寄样。',
          fields: [
            { name: 'applicantName', label: '申领人姓名', fieldType: 'text', required: true, placeholder: '请输入姓名' },
            { name: 'company', label: '下游企业名称', fieldType: 'text', required: true, placeholder: '如 XX 炭素 / XX 负极材料厂' },
            { name: 'phone', label: '联系电话（用于查进度）', fieldType: 'tel', required: true, placeholder: '请输入手机号' },
            { name: 'sampleGrade', label: '申请牌号', fieldType: 'select', required: true, optionsText: 'HY-JP-UHP 高端接头焦, HY-DJ-UHP1 电极焦, HY-FJ-G1 锂电负极生焦, HY-WO-15 工业白油' },
            { name: 'sampleWeight', label: '申请试样规格', fieldType: 'select', required: true, optionsText: '5kg 实验室小试样, 25kg 挤出/造粒中试样, 1 吨工业试产样' },
            { name: 'shippingAddress', label: '收样地址与特殊粒度要求', fieldType: 'textarea', required: true, placeholder: '请填写收件地址及目标粒度范围（如 0–6mm / 0–25mm）' },
          ],
        },
        en: {
          title: 'Needle Coke & Specialty Oil Lab/Pilot Sample Request Form',
          description: 'Built via our zero-code CMS Form Engine. Generates an FM- receipt code for instant status tracking.',
          submitLabel: 'Submit Sample Request',
          successMessage: 'Sample request logged. Our technical team will dispatch within 24 hours.',
          fields: [
            { name: 'applicantName', label: 'Applicant Name', fieldType: 'text', required: true, placeholder: 'Full name' },
            { name: 'company', label: 'Company Name', fieldType: 'text', required: true, placeholder: 'Organization name' },
            { name: 'phone', label: 'Phone (for Tracking)', fieldType: 'tel', required: true, placeholder: 'Phone number' },
            { name: 'sampleGrade', label: 'Target Grade', fieldType: 'select', required: true, optionsText: 'HY-JP-UHP Nipple Coke, HY-DJ-UHP1 Electrode Coke, HY-FJ-G1 Anode Green Coke, HY-WO-15 White Oil' },
            { name: 'sampleWeight', label: 'Sample Quantity', fieldType: 'select', required: true, optionsText: '5kg Lab Sample, 25kg Pilot Sample, 1 MT Industrial Trial' },
            { name: 'shippingAddress', label: 'Shipping Address & Granulometry Notes', fieldType: 'textarea', required: true, placeholder: 'Address and particle size requirements' },
          ],
        },
      },
    ],
    irReports: [],
    suppliers: [
      {
        receiptNo: 'SRM-20261205-8801',
        status: 'reviewing',
        companyName: '山东齐鲁高端滤材装备有限公司',
        creditCode: '91370300MA3C89124X',
        supplyCategory: 'equipment',
        contactName: '赵工',
        phone: '139-5330-6612',
        email: 'zhao@qilufilter.cn',
        qualifications: '持有 A2 级压力容器制造许可、ISO 9001 体系认证，具备多套催化油浆高精度反冲洗过滤脱固业绩。',
        reviewNote: '初审通过，已安排设备工程部于下周开展技术交流与业绩核验。',
      },
    ],
  },
  hyshjt: {
    documents: [
      {
        category: 'esg',
        docCode: 'DOC-HYSH-ESG26',
        version: '2026 年度版',
        languageTag: 'zh-en',
        fileSizeLabel: 'PDF · 4.2 MB',
        downloadCount: 526,
        publishedAt: '2026-11-15',
        zh: {
          title: '山东恒源石油化工股份有限公司 2026 年度安全环保与可持续发展（ESG）报告',
          summary: '全面披露临邑基地“退城入园”低碳成果、马来西亚恒源炼油（HRC）HSE 绩效与阳光治理实践。',
        },
        en: {
          title: 'Shandong Hengyuan Petrochemical 2026 Sustainability (ESG) Report',
          summary: 'Covers Linyi park decarbonization, Malaysia HRC HSE performance, and corporate governance.',
        },
      },
      {
        category: 'brochure',
        docCode: 'DOC-HYSH-GRP26',
        version: '2026 版',
        languageTag: 'zh-en',
        fileSizeLabel: 'PDF · 8.5 MB',
        downloadCount: 642,
        publishedAt: '2026-10-01',
        zh: {
          title: '恒源石化集团企业简介画册（1970–2026 跨越半世纪实业之路）',
          summary: '展示中国制造业企业 500 强风采，涵盖国内炼化、恒源碳材、马来西亚 HRC 及多元实业板块。',
        },
        en: {
          title: 'Hengyuan Petrochemical Corporate Profile Brochure (1970–2026)',
          summary: 'Showcasing China Top 500 Manufacturing heritage across domestic refining, HRC Malaysia, and carbon materials.',
        },
      },
      {
        category: 'compliance',
        docCode: 'DOC-HYSH-ETH01',
        version: 'Rev 2026.1',
        languageTag: 'zh',
        fileSizeLabel: 'PDF · 860 KB',
        downloadCount: 289,
        publishedAt: '2026-06-01',
        zh: {
          title: '山东恒源石化阳光招采管理办法与廉洁从业反舞弊制度',
          summary: '集团集中招采公开制度、供应商评价考核细则及审计监察举报人保护承诺书。',
        },
        en: {
          title: 'Hengyuan Group Transparent Procurement & Anti-Fraud Governance Charter',
          summary: 'Centralized procurement rules, supplier audits, and whistleblower protection policy.',
        },
      },
    ],
    certificates: [
      {
        category: 'honor',
        certCode: 'CHINA-MFG-500',
        issuedAt: '2025-09-20',
        validUntil: null,
        hideWhenExpired: false,
        sortOrder: 10,
        zh: {
          title: '中国制造业企业 500 强',
          issuer: '中国企业联合会 / 中国企业家协会',
          scope: '连续多年荣膺国家级制造业 500 强殊荣，彰显大型国有控股能源化工企业综合实力。',
        },
        en: {
          title: 'China Top 500 Manufacturing Enterprises',
          issuer: 'China Enterprise Confederation (CEC)',
          scope: 'Repeatedly ranked among China’s premier manufacturing enterprises.',
        },
      },
      {
        category: 'honor',
        certCode: 'SD-IND-100',
        issuedAt: '2025-10-18',
        validUntil: null,
        hideWhenExpired: false,
        sortOrder: 20,
        zh: {
          title: '山东工业企业 100 强 · 山东企业 200 强',
          issuer: '山东省工业和信息化厅 / 省企业联合会',
          scope: '山东省能源化工与新旧动能转换领军骨干企业。',
        },
        en: {
          title: 'Shandong Top 100 Industrial & Top 200 Enterprises',
          issuer: 'Shandong MIIT & Enterprise Federation',
          scope: 'Provincial industrial backbone leading green kinetic transition.',
        },
      },
      {
        category: 'system',
        certCode: 'ISO 50001 / 45001',
        issuedAt: '2024-07-01',
        validUntil: '2027-06-30',
        hideWhenExpired: true,
        sortOrder: 30,
        zh: {
          title: '能源管理体系与职业健康安全管理体系认证',
          issuer: 'BSI / DNV 国际认证机构',
          scope: '覆盖集团国内 350 万吨/年炼化及公用工程能源低碳管控体系。',
        },
        en: {
          title: 'ISO 50001 Energy & ISO 45001 Safety Certifications',
          issuer: 'BSI / DNV',
          scope: 'Plant-wide energy efficiency and occupational safety stewardship.',
        },
      },
    ],
    faqs: [
      {
        category: 'procurement',
        sortOrder: 10,
        zh: {
          question: '新供应商如何加入山东恒源石化集团合格供应商名录？',
          answer: '请进入本网站“阳光供应链”专区在线填写统一社会信用代码、主营供货大类及核心资质提交申请，获得 SRM 回执号后，招采中心将在 3 个工作日内完成初审并通知后续审厂流程。',
        },
        en: {
          question: 'How can new vendors register as qualified suppliers for Hengyuan Group?',
          answer: 'Submit your corporate registration via the Suppliers & Ethics portal to receive an SRM tracking code. Initial screening takes 3 business days.',
        },
      },
      {
        category: 'commercial',
        sortOrder: 20,
        zh: {
          question: '如何联系恒源石化总部或下属马来西亚恒源炼油（HRC）及恒源碳材？',
          answer: '中国总部电话 0534-4233715（临邑县林子镇红坛大街 67 号）；马来西亚 HRC 电话 +60 6-6412000（森美兰州波德申）；针状焦业务可直接点击顶部“集团矩阵”前往恒源碳材独立官网对接。',
        },
        en: {
          question: 'How can I reach China HQ, Malaysia HRC, or Hengyuan Carbon?',
          answer: 'China HQ: +86 0534-4233715; Malaysia HRC: +60 6-6412000; or switch directly to Hengyuan Carbon via the Group Sites menu.',
        },
      },
    ],
    customForms: [
      {
        slug: 'visit-cooperation-booking',
        active: true,
        zh: {
          title: '集团考察交流与战略合作预约登记表',
          description: '适用于金融机构、上下游产业链伙伴及政府园区考察团预约到访临邑总部与 1208 亩碳材料产业园。',
          submitLabel: '提交到访预约',
          successMessage: '您的到访考察预约已转交集团办公室统筹安排，请保存回执号。',
          fields: [
            { name: 'visitorName', label: '带队/联系人姓名', fieldType: 'text', required: true, placeholder: '请输入姓名及职务' },
            { name: 'orgName', label: '来访单位名称', fieldType: 'text', required: true, placeholder: '企业/机构全称' },
            { name: 'phone', label: '联系电话', fieldType: 'tel', required: true, placeholder: '用于确认行程及查询进度' },
            { name: 'purpose', label: '主要交流议题', fieldType: 'select', required: true, optionsText: '炼化与大宗贸易合作, 碳材料产业园实地考察, 园区延链投资洽谈, 银企金融合作' },
            { name: 'notes', label: '拟到访时间与人数说明', fieldType: 'textarea', required: true, placeholder: '请填写期望日期、人数及重点关注板块' },
          ],
        },
        en: {
          title: 'Corporate Visit & Strategic Partnership Booking',
          description: 'Schedule executive visits to our Shandong headquarters and 1,208-mu carbon industrial park.',
          submitLabel: 'Request Visit Appointment',
          successMessage: 'Appointment request received by the Corporate Office.',
          fields: [
            { name: 'visitorName', label: 'Lead Contact Name', fieldType: 'text', required: true, placeholder: 'Name & title' },
            { name: 'orgName', label: 'Organization', fieldType: 'text', required: true, placeholder: 'Company or institution' },
            { name: 'phone', label: 'Phone', fieldType: 'tel', required: true, placeholder: 'Contact number' },
            { name: 'purpose', label: 'Visit Topic', fieldType: 'select', required: true, optionsText: 'Refining & Trading, Carbon Park Tour, Park Investment, Banking & Finance' },
            { name: 'notes', label: 'Preferred Dates & Delegation Size', fieldType: 'textarea', required: true, placeholder: 'Dates and focus areas' },
          ],
        },
      },
    ],
    irReports: [
      {
        category: 'hrc_filing',
        reportCode: 'HRC-AR-2025',
        publishedAt: '2026-04-28',
        exchangeTag: 'Bursa Malaysia: HENGYUAN (4324)',
        zh: {
          title: '马来西亚恒源炼油有限公司（HRC · 4324）年度业绩与运营摘要报告',
          summary: '汇总控股 51.02% 海外主板上市炼油平台年度加工负荷、欧Ⅴ清洁油品升级成效及安全环保表现。',
        },
        en: {
          title: 'Hengyuan Refining Company Berhad (HRC · 4324) Annual Performance Summary',
          summary: 'Operational throughput, Euro-V clean fuel compliance, and HSE governance highlights from Port Dickson.',
        },
      },
      {
        category: 'governance',
        reportCode: 'HYSH-GOV-2026',
        publishedAt: '2026-03-15',
        exchangeTag: '山东恒源石油化工股份有限公司 · 国有控股治理',
        zh: {
          title: '山东恒源石油化工股份有限公司现代化公司治理与内控合规白皮书',
          summary: '详述董事会专门委员会运作、大宗招采阳光内控体系及国有资产保值增值治理架构。',
        },
        en: {
          title: 'Shandong Hengyuan Petrochemical Corporate Governance & Internal Control Charter',
          summary: 'Overview of board committees, audited procurement controls, and state-controlled stewardship.',
        },
      },
      {
        category: 'esg',
        reportCode: 'HYSH-ESG-2026',
        publishedAt: '2026-11-15',
        exchangeTag: '中马双基地可持续发展披露',
        zh: {
          title: '2026 年度恒源石化环境、社会与管治（ESG）年度披露报告',
          summary: '涵盖国内“退城入园”碳材园区节能降碳及海外 HRC 绿色炼化实践。',
        },
        en: {
          title: '2026 Hengyuan Petrochemical ESG Sustainability Report',
          summary: 'Cross-border decarbonization, water reuse, and community initiatives across China and Malaysia.',
        },
      },
    ],
    suppliers: [
      {
        receiptNo: 'SRM-20261206-9012',
        status: 'approved',
        companyName: '中石化华北检维修工程有限公司',
        creditCode: '91370100789123456A',
        supplyCategory: 'engineering',
        contactName: '孙经理',
        phone: '138-0531-9988',
        email: 'sun@hbeng.cn',
        qualifications: '石油化工工程施工总承包一级资质，拥有多次 350 万吨级常减压及催化裂化装置大检修业绩。',
        reviewNote: '已完成全部资质复核与安环评估，正式纳入山东恒源石化合格工程承包商库。',
      },
    ],
  },
  sdrlxc: {
    documents: [
      {
        category: 'tds',
        docCode: 'DOC-SDRL-MA01',
        version: 'Rev 2026.2',
        languageTag: 'zh-en',
        fileSizeLabel: 'PDF · 1.1 MB',
        downloadCount: 274,
        publishedAt: '2026-11-25',
        zh: {
          title: '瑞来新材 顺丁烯二酸酐（顺酐）GB/T 3676-2020 优等品技术数据手册（TDS）',
          summary: '包含液态与固态片状顺酐纯度、熔融色度、结晶点、痕量铁含量指标及储运温控规范。',
        },
        en: {
          title: 'Ruilai Maleic Anhydride GB/T 3676-2020 Superior Grade TDS',
          summary: 'Molten and briquette MA purity, Hazen color, solidification point, and heated tanker guidelines.',
        },
      },
      {
        category: 'msds',
        docCode: 'DOC-SDRL-SDS02',
        version: 'Rev 2026.1',
        languageTag: 'zh-en',
        fileSizeLabel: 'PDF · 1.3 MB',
        downloadCount: 185,
        publishedAt: '2026-10-12',
        zh: {
          title: '顺酐、异丁烷、丙烷与碳五（戊烷）全系化学品安全说明书（MSDS 合集）',
          summary: '危化品装卸安全、个人防护、泄漏应急处置及合规运输技术规范。',
        },
        en: {
          title: 'Maleic Anhydride, Isobutane, Propane & C5 Safety Data Sheets (MSDS)',
          summary: 'Hazardous chemical handling, PPE, emergency response, and compliant logistics guide.',
        },
      },
      {
        category: 'brochure',
        docCode: 'DOC-SDRL-CAT03',
        version: '2026 版',
        languageTag: 'zh',
        fileSizeLabel: 'PDF · 3.9 MB',
        downloadCount: 230,
        publishedAt: '2026-09-05',
        zh: {
          title: '瑞来新材料（山东）有限公司 20 万吨顺酐及下游双产业链产品画册',
          summary: '详述顺酐→GBL→NMP 锂电电解液链与顺酐→THF→PTMEG 可降解新材料延链规划。',
        },
        en: {
          title: 'Ruilai New Materials 200K MT Maleic Anhydride & Value Chains Brochure',
          summary: 'Overview of maleic anhydride, C4/C5 fractions, and GBL/NMP & THF/PTMEG extensions.',
        },
      },
    ],
    certificates: [
      {
        category: 'system',
        certCode: 'ISO 9001:2015',
        issuedAt: '2024-05-10',
        validUntil: '2027-05-09',
        hideWhenExpired: true,
        sortOrder: 10,
        zh: {
          title: 'ISO 9001 质量管理体系认证（顺酐与碳四碳五制造）',
          issuer: '中国质量认证中心（CQC）',
          scope: '覆盖年产 20 万吨顺丁烯二酸酐及异丁烷、丙烷、碳五精制生产与交付管理。',
        },
        en: {
          title: 'ISO 9001:2015 Quality Management System',
          issuer: 'CQC',
          scope: 'Covers 200,000 MT/yr maleic anhydride, isobutane, propane, and C5 production.',
        },
      },
      {
        category: 'license',
        certCode: '（鲁）WH安许证字〔2024〕140266',
        issuedAt: '2024-04-01',
        validUntil: '2027-03-31',
        hideWhenExpired: true,
        sortOrder: 20,
        zh: {
          title: '危险化学品安全生产许可证（临邑省级化工园区）',
          issuer: '山东省应急管理厅',
          scope: '核准临邑县林子镇超凡大街 667 号厂区 20 万吨/年顺酐及相关烷烃产品合规安全生产。',
        },
        en: {
          title: 'Hazardous Chemicals Production Safety Permit',
          issuer: 'Shandong Dept. of Emergency Management',
          scope: 'Certified safe chemical manufacturing inside Linyi Provincial Chemical Park.',
        },
      },
    ],
    faqs: [
      {
        category: 'product',
        sortOrder: 10,
        zh: {
          question: '瑞来新材液态顺酐与固态片状顺酐在指标和交付方式上有什么区别？',
          answer: '液态顺酐（RL-MA-L1）主含量 ≥ 99.65%、熔融色度 ≤ 15 Hazen，采用 70℃ 保温不锈钢槽车直发，省去下游融化能耗且色泽更佳；固态片状（RL-MA-S1）采用 25kg 防潮复合袋或 500kg 吨袋，适合长途运输及分批投料。',
        },
        en: {
          question: 'What is the difference between molten and solid flake maleic anhydride?',
          answer: 'Molten MA (RL-MA-L1, ≤15 Hazen) ships in heated stainless tankers to eliminate remelting costs; solid flakes (RL-MA-S1) ship in 25kg/500kg moisture-proof bags for flexible dosing.',
        },
      },
      {
        category: 'commercial',
        sortOrder: 20,
        zh: {
          question: '如何获取每日顺酐、异丁烷、丙烷与碳五最新出厂挂牌价？',
          answer: '您可直接拨打瑞来新材销售热线 0534-8123333，或在“产品中心与参考报价”查看当期参考价及 6 个月趋势，并在线提交实时询价单。',
        },
        en: {
          question: 'How can I obtain daily ex-works pricing for MA, isobutane, propane, and C5?',
          answer: 'Call our Sales Hotline at +86 0534-8123333 or view reference prices and submit an inquiry online.',
        },
      },
    ],
    customForms: [
      {
        slug: 'tanker-dispatch-booking',
        active: true,
        zh: {
          title: '液态顺酐 / 碳四碳五危化槽车提货预约单',
          description: '供已签约客户在线登记危化品保温槽车车牌、提货牌号及预计到厂时段，提升临邑园区装车栈台通行效率。',
          submitLabel: '提交提货预约',
          successMessage: '槽车提货预约已同步至瑞来新材物流调度室，请凭回执号查询排号状态。',
          fields: [
            { name: 'customerName', label: '客户企业名称', fieldType: 'text', required: true, placeholder: '签约客户全称' },
            { name: 'phone', label: '调度/押运员联系电话', fieldType: 'tel', required: true, placeholder: '请输入手机号' },
            { name: 'product', label: '提货产品牌号', fieldType: 'select', required: true, optionsText: 'RL-MA-L1 液态顺酐, RL-MA-S1 固态片状顺酐, RL-IC4-995 异丁烷, RL-C3-99 丙烷, RL-C5-RESIN 碳五' },
            { name: 'plateNo', label: '危化槽车车牌号与预计吨数', fieldType: 'text', required: true, placeholder: '如 鲁N·8869挂 · 30吨' },
            { name: 'arrivalNote', label: '预计到厂时间及特殊要求', fieldType: 'textarea', required: false, placeholder: '选填：预计到厂日期时段' },
          ],
        },
        en: {
          title: 'Molten MA & C4/C5 Tanker Loading Appointment',
          description: 'Contracted buyers can pre-register certified tankers for faster dispatch at Linyi Chemical Park.',
          submitLabel: 'Book Loading Slot',
          successMessage: 'Loading appointment synced with Ruilai Dispatch Desk.',
          fields: [
            { name: 'customerName', label: 'Buyer Company', fieldType: 'text', required: true, placeholder: 'Company name' },
            { name: 'phone', label: 'Dispatcher Phone', fieldType: 'tel', required: true, placeholder: 'Phone number' },
            { name: 'product', label: 'Product Grade', fieldType: 'select', required: true, optionsText: 'RL-MA-L1 Molten MA, RL-MA-S1 Solid MA, RL-IC4-995 Isobutane, RL-C3-99 Propane, RL-C5-RESIN C5' },
            { name: 'plateNo', label: 'Tanker Plate & Volume (MT)', fieldType: 'text', required: true, placeholder: 'Plate no. & tonnage' },
            { name: 'arrivalNote', label: 'ETA & Notes', fieldType: 'textarea', required: false, placeholder: 'Estimated arrival window' },
          ],
        },
      },
    ],
    irReports: [],
    suppliers: [],
  },
}
