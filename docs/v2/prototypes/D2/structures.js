// 所有企业共用的内容类型与起步结构。初始网站为零。
window.studioStructures = { sourceMap: {
  "home": [
    "首页",
    "Pages.layout · heroSlider.slides[].image",
    "页面区块编排 / 首页",
    "A08",
    "不留空横幅，保留站名和主要入口"
  ],
  "lang": [
    "语言入口",
    "Sites.enabledModules.bilingual · 本地化字段",
    "站点设置 / 语言",
    "A15",
    "仅展示已有译文或回中文，不自动编造翻译"
  ],
  "page": [
    "图文页",
    "Pages.title · layout · pageHero.imageUrl",
    "页面区块编排 / 图文区块",
    "A08",
    "正文、章节、站内链接正常排布"
  ],
  "industry": [
    "产业目录",
    "industryAccordion.items[].title / image / linkHref",
    "页面区块编排 / 产业板块",
    "A10",
    "保留产业名称、简介和目标"
  ],
  "members": [
    "成员索引",
    "Sites.listed · directoryGroup（拟增）",
    "站点中心 / 公开分组",
    "A20",
    "未授权企业不列出，不影响独立站"
  ],
  "news": [
    "文章列表",
    "Posts.category · publishedAt · title · coverImage",
    "内容与发布 / 文章",
    "A12",
    "改用纯文字列表，无公开稿不显示推荐"
  ],
  "article": [
    "文章正文",
    "Posts.title · content · coverImage · attachments",
    "内容与发布 / 文章",
    "A12",
    "缺图显示正文，稿件撤回则取消全部推荐"
  ],
  "issue": [
    "期刊",
    "Pages.featureKind · issueYear · issueNumber（拟增） + Documents",
    "页面 / 期刊与核准原件",
    "A12",
    "无封面用期号，无原件保留摘要"
  ],
  "hub": [
    "栏目分流",
    "Pages.layout · navigation / linkHref",
    "页面与导航 / 栏目链接",
    "A09",
    "按职责列出有效链接"
  ],
  "channel": [
    "业务入口",
    "站内目标或已核准外链 · channelKey（拟增）",
    "栏目 / 受理渠道",
    "A21",
    "去向未核实则停用，不能发送到其他部门"
  ],
  "job": [
    "职位目录",
    "Jobs.title · department · location · status",
    "业务与内容 / 职位",
    "A21",
    "无在招职位保留人才介绍"
  ],
  "contact": [
    "部门联系",
    "Sites.contact · Pages.layout",
    "站点设置 / 联系方式",
    "A20",
    "只显示本企业有值的字段"
  ],
  "catalog": [
    "产品目录",
    "ProductCategories.name · sortOrder / Products.category · applications",
    "产品与分类 / 目录展示",
    "A11",
    "文字目录保留搜索、用途及分页"
  ],
  "product": [
    "产品详情",
    "Products.name · image · grades · specMatrix · applications",
    "产品与分类 / 产品档案",
    "A11",
    "名称、参数和可公开的资料独立显示"
  ],
  "category": [
    "分类结果",
    "ProductCategories.slug · Products.category",
    "产品与分类 / 产品分类",
    "A11",
    "无结果可切换分类或清除筛选"
  ],
  "docs": [
    "核准资料",
    "Documents.docCode · version · languageTag · file",
    "资料 / 核准原件",
    "A16",
    "未获核准不显示下载，不使用普通图片链接替代"
  ],
  "notice": [
    "招采公告",
    "Posts.category · noticeCode · deadline · procurementStage",
    "内容与发布 / 招采公告",
    "A12",
    "采购独立查询，无公告时保持空态"
  ],
  "prices": [
    "价格信息",
    "Prices.product · price · unit · currency · quotedAt",
    "业务与内容 / 产品价格",
    "A21",
    "不填示例价格，单点不生成趋势"
  ],
  "tour": [
    "厂区导览",
    "Pages.layout · 点位 ID、顺序和静帧（拟增）",
    "页面 / 导览点位",
    "A08",
    "无全景展示文字路线，无路线则隐藏入口"
  ],
  "research": [
    "技术专题",
    "rdInnovation.image · Pages.layout",
    "页面区块编排 / 研发区块",
    "A10",
    "保留方法、条件、专题正文与资料入口"
  ]
},
templates: [
  {
    "key": "blank",
    "title": "从空白开始",
    "hint": "只有首页，自己决定栏目和内容。",
    "layout": "group",
    "entries": []
  },
  {
    "key": "services",
    "title": "项目与服务",
    "hint": "介绍服务，按项目组织专题。",
    "layout": "group",
    "entries": [
      [
        "服务范围",
        "services",
        "page"
      ],
      [
        "项目目录",
        "work",
        "hub"
      ],
      [
        "项目详情",
        "work/detail",
        "page",
        1
      ],
      [
        "联系",
        "contact",
        "contact"
      ]
    ]
  },
  {
    "key": "catalog",
    "title": "产品目录",
    "hint": "适合有分类、规格或配套资料的企业。",
    "layout": "finder",
    "entries": [
      [
        "产品中心",
        "products",
        "catalog"
      ],
      [
        "产品详情",
        "products/detail",
        "product",
        0
      ],
      [
        "技术资料",
        "downloads",
        "docs"
      ],
      [
        "服务支持",
        "support",
        "hub"
      ],
      [
        "联系",
        "contact",
        "contact"
      ]
    ]
  },
  {
    "key": "brand",
    "title": "品牌与专题",
    "hint": "组织系列、品牌介绍和内容专题。",
    "layout": "split",
    "entries": [
      [
        "品牌介绍",
        "about",
        "page"
      ],
      [
        "系列目录",
        "collections",
        "hub"
      ],
      [
        "系列专题",
        "collections/detail",
        "page",
        1
      ],
      [
        "联系",
        "contact",
        "contact"
      ]
    ]
  }
] };
