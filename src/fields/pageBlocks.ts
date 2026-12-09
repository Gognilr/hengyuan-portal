import type { Block } from 'payload'

export const pageBlocks: Block[] = [
  {
    slug: 'heroSlider',
    labels: { singular: '全屏沉浸式轮播首屏', plural: '全屏沉浸式轮播首屏' },
    fields: [
      {
        name: 'slides',
        type: 'array',
        label: '轮播大图列表',
        minRows: 1,
        required: true,
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'eyebrow',
                type: 'text',
                label: '眉标（中英短标）',
                localized: true,
                admin: { width: '50%' },
              },
              {
                name: 'highlightTag',
                type: 'text',
                label: '右上角工业编号/标签',
                localized: true,
                admin: { width: '50%', placeholder: '01 / PETROLEUM NEEDLE COKE' },
              },
            ],
          },
          {
            name: 'title',
            type: 'text',
            label: '主标题（大气中文大标题）',
            required: true,
            localized: true,
          },
          {
            name: 'subtitle',
            type: 'textarea',
            label: '副标题说明',
            localized: true,
          },
          {
            type: 'row',
            fields: [
              {
                name: 'image',
                type: 'upload',
                relationTo: 'media',
                label: '背景高清摄影图（媒体库）',
                admin: { width: '50%' },
              },
              {
                name: 'imageUrl',
                type: 'text',
                label: '背景高清图路径（默认或静态资产）',
                admin: {
                  width: '50%',
                  placeholder: '/images/hero-carbon-night.jpg',
                },
              },
            ],
          },
          {
            type: 'row',
            fields: [
              {
                name: 'primaryCtaLabel',
                type: 'text',
                label: '主按钮文案',
                localized: true,
                admin: { width: '25%' },
              },
              {
                name: 'primaryCtaHref',
                type: 'text',
                label: '主按钮链接',
                admin: { width: '25%', placeholder: '#products 或 /products' },
              },
              {
                name: 'secondaryCtaLabel',
                type: 'text',
                label: '次按钮文案',
                localized: true,
                admin: { width: '25%' },
              },
              {
                name: 'secondaryCtaHref',
                type: 'text',
                label: '次按钮链接',
                admin: { width: '25%', placeholder: '#inquiry 或 /about' },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'statsWall',
    labels: { singular: '宏大实力数据墙', plural: '宏大实力数据墙' },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'eyebrow',
            type: 'text',
            label: '板块眉标',
            localized: true,
            admin: { width: '35%' },
          },
          {
            name: 'heading',
            type: 'text',
            label: '板块主标题',
            localized: true,
            admin: { width: '40%' },
          },
          {
            name: 'styleVariant',
            type: 'select',
            label: '通栏配色模式',
            defaultValue: 'theme',
            admin: { width: '25%' },
            options: [
              { label: '跟随主题默认', value: 'theme' },
              { label: '深邃工业底色', value: 'dark' },
              { label: '纯净浅白底色', value: 'light' },
            ],
          },
        ],
      },
      {
        name: 'description',
        type: 'textarea',
        label: '板块引导说明',
        localized: true,
      },
      {
        name: 'items',
        type: 'array',
        label: '核心量化指标',
        minRows: 2,
        maxRows: 6,
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'value',
                type: 'text',
                label: '数值（如 30、99.8、1970）',
                required: true,
                localized: true,
                admin: { width: '25%' },
              },
              {
                name: 'unit',
                type: 'text',
                label: '单位（如 万吨/年、%、+）',
                localized: true,
                admin: { width: '25%' },
              },
              {
                name: 'label',
                type: 'text',
                label: '指标名称',
                required: true,
                localized: true,
                admin: { width: '50%' },
              },
            ],
          },
          {
            name: 'sublabel',
            type: 'text',
            label: '补充说明',
            localized: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'dataAnalytics',
    labels: { singular: '现代工业数据可视化看板', plural: '现代工业数据可视化看板' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块主标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '板块分析导语',
        localized: true,
      },
      {
        type: 'row',
        fields: [
          {
            name: 'barChartTitle',
            type: 'text',
            label: '左图标题（装置产能 / 产业规模对比）',
            localized: true,
            admin: { width: '50%' },
          },
          {
            name: 'barChartUnit',
            type: 'text',
            label: '左图数值单位（如 万吨/年）',
            localized: true,
            admin: { width: '50%' },
          },
        ],
      },
      {
        name: 'capacityBars',
        type: 'array',
        label: '装置产能 / 规模柱状数据项',
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'label',
                type: 'text',
                label: '装置 / 业务名称',
                required: true,
                localized: true,
                admin: { width: '35%' },
              },
              {
                name: 'value',
                type: 'number',
                label: '数值',
                required: true,
                admin: { width: '20%' },
              },
              {
                name: 'displayValue',
                type: 'text',
                label: '展示数值文本（如 55 万吨/年）',
                localized: true,
                admin: { width: '20%' },
              },
              {
                name: 'tag',
                type: 'text',
                label: '工段标签',
                localized: true,
                admin: { width: '25%' },
              },
            ],
          },
          {
            name: 'note',
            type: 'text',
            label: '悬停技术说明',
            localized: true,
          },
        ],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'radarTitle',
            type: 'text',
            label: '右图标题（多维性能对标雷达图）',
            localized: true,
            admin: { width: '40%' },
          },
          {
            name: 'radarPrimaryLegend',
            type: 'text',
            label: '主曲线图例（如 本公司实测）',
            localized: true,
            admin: { width: '30%' },
          },
          {
            name: 'radarBenchmarkLegend',
            type: 'text',
            label: '基准曲线图例（如 行业/国家标准）',
            localized: true,
            admin: { width: '30%' },
          },
        ],
      },
      {
        name: 'radarAxes',
        type: 'array',
        label: '雷达图维度（建议 5–6 项）',
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'axis',
                type: 'text',
                label: '维度名称',
                required: true,
                localized: true,
                admin: { width: '30%' },
              },
              {
                name: 'score',
                type: 'number',
                label: '本公司得分（0–100）',
                required: true,
                admin: { width: '20%' },
              },
              {
                name: 'benchmark',
                type: 'number',
                label: '行业基准分（0–100）',
                required: true,
                admin: { width: '20%' },
              },
              {
                name: 'actualSpec',
                type: 'text',
                label: '实测指标文本（悬停展示）',
                localized: true,
                admin: { width: '30%' },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'industryAccordion',
    labels: { singular: '全幅交互式产业/应用手风琴', plural: '全幅交互式产业/应用手风琴' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '板块描述',
        localized: true,
      },
      {
        name: 'items',
        type: 'array',
        label: '展开项列表（建议 3–5 项）',
        minRows: 2,
        maxRows: 5,
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'code',
                type: 'text',
                label: '编号（如 01）',
                admin: { width: '20%' },
              },
              {
                name: 'title',
                type: 'text',
                label: '产业 / 应用领域名称',
                required: true,
                localized: true,
                admin: { width: '40%' },
              },
              {
                name: 'subtitle',
                type: 'text',
                label: '英文或副标',
                localized: true,
                admin: { width: '40%' },
              },
            ],
          },
          {
            name: 'description',
            type: 'textarea',
            label: '详细说明',
            localized: true,
          },
          {
            name: 'metrics',
            type: 'text',
            label: '代表参数/关键亮点',
            localized: true,
          },
          {
            type: 'row',
            fields: [
              {
                name: 'image',
                type: 'upload',
                relationTo: 'media',
                label: '高清实景大图（媒体库）',
                admin: { width: '50%' },
              },
              {
                name: 'imageUrl',
                type: 'text',
                label: '高清图路径（静态资产备选）',
                admin: { width: '50%', placeholder: '/images/hero-graphite-electrode.jpg' },
              },
            ],
          },
          {
            type: 'row',
            fields: [
              {
                name: 'linkLabel',
                type: 'text',
                label: '跳转文案',
                localized: true,
                admin: { width: '50%' },
              },
              {
                name: 'linkHref',
                type: 'text',
                label: '跳转链接',
                admin: { width: '50%', placeholder: '/products' },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'featuredProducts',
    labels: { singular: '精选产品矩阵', plural: '精选产品矩阵' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块主标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '板块描述',
        localized: true,
      },
      {
        type: 'row',
        fields: [
          {
            name: 'maxItems',
            type: 'number',
            label: '展示数量上限',
            defaultValue: 6,
            admin: { width: '30%' },
          },
          {
            name: 'ctaLabel',
            type: 'text',
            label: '查看全部按钮文案',
            localized: true,
            admin: { width: '35%' },
          },
          {
            name: 'ctaHref',
            type: 'text',
            label: '查看全部链接',
            defaultValue: '/products',
            admin: { width: '35%' },
          },
        ],
      },
    ],
  },
  {
    slug: 'processChain',
    labels: { singular: '产业链与工艺全景', plural: '产业链与工艺全景' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块主标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '板块描述',
        localized: true,
      },
      {
        name: 'steps',
        type: 'array',
        label: '产业链/工艺节点',
        minRows: 2,
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'stepNumber',
                type: 'text',
                label: '工段编号',
                admin: { width: '20%', placeholder: '01' },
              },
              {
                name: 'title',
                type: 'text',
                label: '节点标题',
                required: true,
                localized: true,
                admin: { width: '40%' },
              },
              {
                name: 'subtitle',
                type: 'text',
                label: '工艺副标',
                localized: true,
                admin: { width: '40%' },
              },
            ],
          },
          {
            name: 'description',
            type: 'textarea',
            label: '工艺与核心能力说明',
            localized: true,
          },
          {
            name: 'keyOutput',
            type: 'text',
            label: '关键产出 / 指标',
            localized: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'rdInnovation',
    labels: { singular: '研发创新与专利实力', plural: '研发创新与专利实力' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块主标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '研发体系概述',
        localized: true,
      },
      {
        type: 'row',
        fields: [
          {
            name: 'image',
            type: 'upload',
            relationTo: 'media',
            label: '实验室/研发实景图（媒体库）',
            admin: { width: '50%' },
          },
          {
            name: 'imageUrl',
            type: 'text',
            label: '实验室/研发图路径（静态资产）',
            admin: { width: '50%', placeholder: '/images/hero-rd-lab.jpg' },
          },
        ],
      },
      {
        name: 'highlights',
        type: 'array',
        label: '研发成果指标',
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'value',
                type: 'text',
                label: '指标数值',
                required: true,
                localized: true,
                admin: { width: '30%' },
              },
              {
                name: 'label',
                type: 'text',
                label: '指标名称',
                required: true,
                localized: true,
                admin: { width: '35%' },
              },
              {
                name: 'detail',
                type: 'text',
                label: '简要补充',
                localized: true,
                admin: { width: '35%' },
              },
            ],
          },
        ],
      },
      {
        name: 'capabilities',
        type: 'array',
        label: '核心技术平台 / 实验室能力',
        fields: [
          {
            name: 'title',
            type: 'text',
            label: '技术能力名称',
            required: true,
            localized: true,
          },
          {
            name: 'description',
            type: 'textarea',
            label: '说明',
            localized: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'timeline',
    labels: { singular: '发展历程时间轴', plural: '发展历程时间轴' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块主标题',
        required: true,
        localized: true,
      },
      {
        name: 'milestones',
        type: 'array',
        label: '里程碑节点',
        minRows: 2,
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'year',
                type: 'text',
                label: '年份 / 阶段',
                required: true,
                admin: { width: '25%' },
              },
              {
                name: 'title',
                type: 'text',
                label: '事件标题',
                required: true,
                localized: true,
                admin: { width: '75%' },
              },
            ],
          },
          {
            name: 'description',
            type: 'textarea',
            label: '详细说明',
            localized: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'honors',
    labels: { singular: '荣誉资质与体系认证', plural: '荣誉资质与体系认证' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块主标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '说明文案',
        localized: true,
      },
      {
        name: 'items',
        type: 'array',
        label: '荣誉与体系列表',
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'code',
                type: 'text',
                label: '标准号/编号',
                admin: { width: '25%', placeholder: 'IATF 16949' },
              },
              {
                name: 'title',
                type: 'text',
                label: '资质/荣誉名称',
                required: true,
                localized: true,
                admin: { width: '45%' },
              },
              {
                name: 'year',
                type: 'text',
                label: '获授年份',
                admin: { width: '15%' },
              },
              {
                name: 'category',
                type: 'text',
                label: '类别',
                localized: true,
                admin: { width: '15%' },
              },
            ],
          },
          {
            name: 'issuer',
            type: 'text',
            label: '颁发机构',
            localized: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'editorialSplit',
    labels: { singular: '大厂画报式图文通栏', plural: '大厂画报式图文通栏' },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'eyebrow',
            type: 'text',
            label: '板块眉标',
            localized: true,
            admin: { width: '50%' },
          },
          {
            name: 'imagePosition',
            type: 'select',
            label: '图片位置',
            defaultValue: 'right',
            admin: { width: '50%' },
            options: [
              { label: '左文右图', value: 'right' },
              { label: '左图右文', value: 'left' },
            ],
          },
        ],
      },
      {
        name: 'heading',
        type: 'text',
        label: '主标题',
        required: true,
        localized: true,
      },
      {
        name: 'body',
        type: 'textarea',
        label: '正文段落（支持换行分段）',
        required: true,
        localized: true,
      },
      {
        type: 'row',
        fields: [
          {
            name: 'image',
            type: 'upload',
            relationTo: 'media',
            label: '配图（媒体库）',
            admin: { width: '50%' },
          },
          {
            name: 'imageUrl',
            type: 'text',
            label: '配图路径（静态资产）',
            admin: { width: '50%', placeholder: '/images/hero-group-hq.jpg' },
          },
        ],
      },
      {
        name: 'bullets',
        type: 'array',
        label: '要点列表',
        fields: [
          {
            name: 'text',
            type: 'text',
            label: '要点内容',
            required: true,
            localized: true,
          },
        ],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'ctaLabel',
            type: 'text',
            label: '按钮文案',
            localized: true,
            admin: { width: '50%' },
          },
          {
            name: 'ctaHref',
            type: 'text',
            label: '按钮链接',
            admin: { width: '50%' },
          },
        ],
      },
    ],
  },
  {
    slug: 'ctaBanner',
    labels: { singular: '全幅行动横幅', plural: '全幅行动横幅' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '主标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '说明文字',
        localized: true,
      },
      {
        type: 'row',
        fields: [
          {
            name: 'image',
            type: 'upload',
            relationTo: 'media',
            label: '背景图（媒体库）',
            admin: { width: '50%' },
          },
          {
            name: 'imageUrl',
            type: 'text',
            label: '背景图路径（静态资产）',
            admin: { width: '50%' },
          },
        ],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'primaryLabel',
            type: 'text',
            label: '主按钮文案',
            localized: true,
            admin: { width: '25%' },
          },
          {
            name: 'primaryHref',
            type: 'text',
            label: '主按钮链接',
            admin: { width: '25%' },
          },
          {
            name: 'secondaryLabel',
            type: 'text',
            label: '次按钮文案',
            localized: true,
            admin: { width: '25%' },
          },
          {
            name: 'secondaryHref',
            type: 'text',
            label: '次按钮链接',
            admin: { width: '25%' },
          },
        ],
      },
    ],
  },
  {
    slug: 'globalFootprint',
    labels: { singular: '全球/全国基地交互地图', plural: '全球/全国基地交互地图' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '板块主标题',
        required: true,
        localized: true,
      },
      {
        name: 'description',
        type: 'textarea',
        label: '战略布局导语',
        localized: true,
      },
      {
        name: 'locations',
        type: 'array',
        label: '基地 / 港口 / 营销网点坐标点',
        minRows: 2,
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'code',
                type: 'text',
                label: '节点编码（如 HQ / HRC / PORT）',
                required: true,
                admin: { width: '20%' },
              },
              {
                name: 'name',
                type: 'text',
                label: '基地 / 网点名称',
                required: true,
                localized: true,
                admin: { width: '40%' },
              },
              {
                name: 'region',
                type: 'text',
                label: '国家 / 区域',
                required: true,
                localized: true,
                admin: { width: '40%' },
              },
            ],
          },
          {
            type: 'row',
            fields: [
              {
                name: 'nodeType',
                type: 'select',
                label: '节点类型',
                defaultValue: 'base',
                admin: { width: '34%' },
                options: [
                  { label: '核心制造基地 / 总部', value: 'base' },
                  { label: '海外上市炼油基地', value: 'overseas' },
                  { label: '出口海港 / 保税物流枢纽', value: 'port' },
                  { label: '区域技术支持与营销中心', value: 'office' },
                ],
              },
              {
                name: 'coordX',
                type: 'number',
                label: '地图横坐标 X (10–90)',
                required: true,
                defaultValue: 58,
                admin: { width: '33%' },
              },
              {
                name: 'coordY',
                type: 'number',
                label: '地图纵坐标 Y (10–90)',
                required: true,
                defaultValue: 34,
                admin: { width: '33%' },
              },
            ],
          },
          {
            name: 'capacityTag',
            type: 'text',
            label: '核心规模 / 产能标签',
            localized: true,
          },
          {
            name: 'description',
            type: 'textarea',
            label: '基地职能与主营产品说明',
            localized: true,
          },
          {
            type: 'row',
            fields: [
              {
                name: 'address',
                type: 'text',
                label: '详细地址',
                localized: true,
                admin: { width: '60%' },
              },
              {
                name: 'phone',
                type: 'text',
                label: '联络专线',
                admin: { width: '40%' },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'embeddedForm',
    labels: { singular: '嵌入零代码自定义表单', plural: '嵌入零代码自定义表单' },
    fields: [
      {
        name: 'eyebrow',
        type: 'text',
        label: '板块眉标',
        localized: true,
      },
      {
        name: 'heading',
        type: 'text',
        label: '自定义标题（留空则使用表单名称）',
        localized: true,
      },
      {
        name: 'form',
        type: 'relationship',
        relationTo: 'custom-forms',
        label: '选择要嵌入的自定义表单',
        required: true,
      },
    ],
  },
]
