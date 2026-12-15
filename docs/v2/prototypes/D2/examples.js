// 仅在用户主动打开示例区时加载。只含公开栏目及结构定义。
window.optionalExamples = [
  {
    "key": "G",
    "name": "恒源股份",
    "goal": "集团与成员",
    "layout": "group",
    "theme": "navy",
    "nodes": [
      {
        "id": "G01",
        "title": "集团首页",
        "type": "home",
        "path": "/",
        "items": []
      },
      {
        "id": "G02",
        "title": "英文集团",
        "type": "lang",
        "path": "?lang=en",
        "items": []
      },
      {
        "id": "G03",
        "title": "公司简介",
        "type": "page",
        "path": "/about",
        "items": [
          "G04",
          "G10",
          "G11"
        ]
      },
      {
        "id": "G04",
        "title": "技术创新",
        "type": "research",
        "path": "/research",
        "items": []
      },
      {
        "id": "G05",
        "title": "产业板块",
        "type": "industry",
        "path": "/industries",
        "items": [
          "G06",
          "GX1",
          "GX3"
        ]
      },
      {
        "id": "G06",
        "title": "成员企业",
        "type": "members",
        "path": "/members",
        "items": [
          "G12"
        ]
      },
      {
        "id": "G07",
        "title": "新闻",
        "type": "news",
        "path": "/news",
        "items": [
          "G08"
        ]
      },
      {
        "id": "G08",
        "title": "新闻详情",
        "type": "article",
        "path": "/news/{postSlug}",
        "items": [
          "G07"
        ]
      },
      {
        "id": "G09",
        "title": "期刊",
        "type": "issue",
        "path": "/journal",
        "items": [
          "GX2"
        ]
      },
      {
        "id": "G10",
        "title": "安全环保",
        "type": "page",
        "path": "/responsibility",
        "items": []
      },
      {
        "id": "G11",
        "title": "海外动态",
        "type": "page",
        "path": "/international",
        "items": []
      },
      {
        "id": "G12",
        "title": "业务中心",
        "type": "hub",
        "path": "/services",
        "items": [
          "G13",
          "G14",
          "G15"
        ]
      },
      {
        "id": "G13",
        "title": "产品咨询",
        "type": "channel",
        "path": "/services#product",
        "items": []
      },
      {
        "id": "G14",
        "title": "原料采购",
        "type": "channel",
        "path": "/services#raw",
        "items": [],
        "module": "procurement"
      },
      {
        "id": "G15",
        "title": "物资采购",
        "type": "channel",
        "path": "/services#supplies",
        "items": [],
        "module": "procurement"
      },
      {
        "id": "G16",
        "title": "招聘",
        "type": "job",
        "path": "/careers",
        "items": []
      },
      {
        "id": "G17",
        "title": "联系",
        "type": "contact",
        "path": "/contact",
        "items": [
          "G18"
        ]
      },
      {
        "id": "G18",
        "title": "投诉",
        "type": "channel",
        "path": "/contact#complaint",
        "items": []
      },
      {
        "id": "GX1",
        "title": "产业详情",
        "path": "/industries/{slug}",
        "type": "page",
        "items": [
          "G06"
        ],
        "extra": true
      },
      {
        "id": "GX2",
        "title": "期刊详情",
        "path": "/journal/{slug}",
        "type": "issue",
        "items": [
          "G09"
        ],
        "extra": true
      },
      {
        "id": "GX3",
        "title": "集团产品目录",
        "path": "/products",
        "type": "catalog",
        "items": [
          "GX4",
          "GX4"
        ],
        "extra": true
      },
      {
        "id": "GX4",
        "title": "产品详情",
        "path": "/products/{productSlug}",
        "type": "product",
        "items": [
          "G13"
        ],
        "extra": true
      }
    ],
    "sections": [
      {
        "id": "m0",
        "title": "产业布局",
        "items": [
          "G05",
          "G06"
        ]
      },
      {
        "id": "m1",
        "title": "走进恒源",
        "items": [
          "G03",
          "G04",
          "G10",
          "G11"
        ]
      },
      {
        "id": "m2",
        "title": "新闻与期刊",
        "items": [
          "G07",
          "G09"
        ]
      },
      {
        "id": "m3",
        "title": "业务中心",
        "items": [
          "G12",
          "G13",
          "G14",
          "G15"
        ]
      },
      {
        "id": "m4",
        "title": "人才与联系",
        "items": [
          "G16",
          "G17",
          "G18"
        ]
      }
    ],
    "slug": "hyshjt"
  },
  {
    "key": "C",
    "name": "恒源碳材料",
    "goal": "查找与比较",
    "layout": "finder",
    "theme": "graphite",
    "nodes": [
      {
        "id": "C01",
        "title": "碳材料首页",
        "type": "home",
        "path": "/",
        "items": []
      },
      {
        "id": "C02",
        "title": "英文碳材料",
        "type": "lang",
        "path": "?lang=en",
        "items": []
      },
      {
        "id": "C03",
        "title": "企业简介",
        "type": "page",
        "path": "/about",
        "items": [
          "CX1"
        ]
      },
      {
        "id": "C04",
        "title": "销售目录",
        "type": "catalog",
        "path": "/products",
        "items": [
          "C16",
          "C17",
          "C18",
          "C19",
          "C20",
          "C21",
          "C22",
          "C23"
        ]
      },
      {
        "id": "C05",
        "title": "产品详情",
        "type": "product",
        "path": "/products/{productSlug}",
        "items": [
          "C11",
          "C06"
        ]
      },
      {
        "id": "C06",
        "title": "销售咨询",
        "type": "channel",
        "path": "/contact#sales",
        "items": []
      },
      {
        "id": "C07",
        "title": "新闻",
        "type": "news",
        "path": "/news?tab=news",
        "items": [
          "C08"
        ]
      },
      {
        "id": "C08",
        "title": "新闻详情",
        "type": "article",
        "path": "/news/{postSlug}",
        "items": [
          "C07"
        ]
      },
      {
        "id": "C09",
        "title": "研究院",
        "type": "research",
        "path": "/research",
        "items": [
          "C11",
          "CX2"
        ]
      },
      {
        "id": "C10",
        "title": "联系",
        "type": "contact",
        "path": "/contact",
        "items": [
          "C06"
        ]
      },
      {
        "id": "C11",
        "title": "检测资料",
        "type": "docs",
        "path": "/downloads",
        "items": []
      },
      {
        "id": "C12",
        "title": "原料采购",
        "type": "channel",
        "path": "/procurement#raw",
        "items": [],
        "module": "procurement"
      },
      {
        "id": "C13",
        "title": "物资采购",
        "type": "channel",
        "path": "/procurement#supplies",
        "items": [],
        "module": "procurement"
      },
      {
        "id": "C14",
        "title": "采购招投标",
        "type": "notice",
        "path": "/news?tab=procurement",
        "items": [
          "C12",
          "C13",
          "C15"
        ],
        "module": "procurement"
      },
      {
        "id": "C15",
        "title": "交流合作",
        "type": "channel",
        "path": "/procurement#cooperation",
        "items": [],
        "module": "procurement"
      },
      {
        "id": "C16",
        "title": "针状焦（生焦）",
        "type": "category",
        "path": "/products?category=zzj1",
        "items": [
          "C05"
        ]
      },
      {
        "id": "C17",
        "title": "针状焦（熟焦）",
        "type": "category",
        "path": "/products?category=zzj2",
        "items": [
          "C05"
        ]
      },
      {
        "id": "C18",
        "title": "针状焦（其他副产品）",
        "type": "category",
        "path": "/products?category=zzj3",
        "items": [
          "C05"
        ]
      },
      {
        "id": "C19",
        "title": "化工产品",
        "type": "category",
        "path": "/products?category=hgcp1",
        "items": [
          "C05"
        ]
      },
      {
        "id": "C20",
        "title": "中间相沥青",
        "type": "category",
        "path": "/products?category=zjxlq",
        "items": [
          "C05"
        ]
      },
      {
        "id": "C21",
        "title": "等静压石墨",
        "type": "category",
        "path": "/products?category=djysm",
        "items": [
          "C05"
        ]
      },
      {
        "id": "C22",
        "title": "碳纤维毡",
        "type": "category",
        "path": "/products?category=txwz",
        "items": [
          "C05"
        ]
      },
      {
        "id": "C23",
        "title": "负极材料",
        "type": "category",
        "path": "/products?category=fjcl",
        "items": [
          "C05"
        ]
      },
      {
        "id": "CX1",
        "title": "人才招聘",
        "path": "/careers",
        "type": "job",
        "items": [
          "C10"
        ],
        "extra": true
      },
      {
        "id": "CX2",
        "title": "研究专题",
        "path": "/research/{slug}",
        "type": "research",
        "items": [
          "C11"
        ],
        "extra": true
      }
    ],
    "sections": [
      {
        "id": "m0",
        "title": "产品中心",
        "items": [
          "C04",
          "C11"
        ]
      },
      {
        "id": "m1",
        "title": "研究与企业",
        "items": [
          "C09",
          "C03"
        ]
      },
      {
        "id": "m2",
        "title": "新闻与公示",
        "items": [
          "C07",
          "C14"
        ]
      },
      {
        "id": "m3",
        "title": "采购与合作",
        "items": [
          "C12",
          "C13",
          "C14",
          "C15"
        ]
      },
      {
        "id": "m4",
        "title": "销售与联系",
        "items": [
          "C06",
          "C10"
        ]
      }
    ],
    "slug": "hytcl"
  },
  {
    "key": "R",
    "name": "瑞来新材料",
    "goal": "产品与应用",
    "layout": "split",
    "theme": "indigo",
    "nodes": [
      {
        "id": "R01",
        "title": "瑞来首页",
        "type": "home",
        "path": "/",
        "items": []
      },
      {
        "id": "R02",
        "title": "英文候选",
        "type": "lang",
        "path": "?lang=en",
        "items": []
      },
      {
        "id": "R03",
        "title": "关于企业",
        "type": "page",
        "path": "/about",
        "items": [
          "R18"
        ]
      },
      {
        "id": "R04",
        "title": "产品服务",
        "type": "catalog",
        "path": "/products",
        "items": [
          "R05",
          "R06",
          "R07",
          "R08"
        ]
      },
      {
        "id": "R05",
        "title": "顺酐",
        "type": "product",
        "path": "/products/sg",
        "items": [
          "RX1",
          "R15",
          "R09",
          "R17"
        ]
      },
      {
        "id": "R06",
        "title": "异丁烷",
        "type": "product",
        "path": "/products/ydw",
        "items": [
          "RX1",
          "R15",
          "R09",
          "R17"
        ]
      },
      {
        "id": "R07",
        "title": "丙烷",
        "type": "product",
        "path": "/products/bw",
        "items": [
          "RX1",
          "R15",
          "R09",
          "R17"
        ]
      },
      {
        "id": "R08",
        "title": "碳五",
        "type": "product",
        "path": "/products/tw",
        "items": [
          "RX1",
          "R15",
          "R09",
          "R17"
        ]
      },
      {
        "id": "R09",
        "title": "产品价格",
        "type": "prices",
        "path": "/products#prices",
        "items": []
      },
      {
        "id": "R10",
        "title": "原料采购",
        "type": "channel",
        "path": "/procurement#raw",
        "items": [],
        "module": "procurement"
      },
      {
        "id": "R11",
        "title": "物资采购",
        "type": "channel",
        "path": "/procurement#supplies",
        "items": [],
        "module": "procurement"
      },
      {
        "id": "R12",
        "title": "媒体中心",
        "type": "news",
        "path": "/news",
        "items": [
          "R13"
        ]
      },
      {
        "id": "R13",
        "title": "新闻正文",
        "type": "article",
        "path": "/news/{postSlug}",
        "items": [
          "R12"
        ]
      },
      {
        "id": "R14",
        "title": "人才战略",
        "type": "job",
        "path": "/careers",
        "items": []
      },
      {
        "id": "R15",
        "title": "技术实力",
        "type": "research",
        "path": "/research",
        "items": [
          "R04",
          "R16",
          "RX1",
          "RX2"
        ]
      },
      {
        "id": "R16",
        "title": "社会责任",
        "type": "page",
        "path": "/responsibility",
        "items": []
      },
      {
        "id": "R17",
        "title": "联系我们",
        "type": "contact",
        "path": "/contact",
        "items": []
      },
      {
        "id": "R18",
        "title": "360°厂区漫游",
        "type": "tour",
        "path": "/tour",
        "items": [
          "R17"
        ]
      },
      {
        "id": "RX1",
        "title": "应用专题",
        "path": "/applications/{slug}",
        "type": "page",
        "items": [
          "R04"
        ],
        "extra": true
      },
      {
        "id": "RX2",
        "title": "质量管理",
        "path": "/quality",
        "type": "page",
        "items": [
          "R16"
        ],
        "extra": true
      }
    ],
    "sections": [
      {
        "id": "m0",
        "title": "产品与价格",
        "items": [
          "R04",
          "R09"
        ]
      },
      {
        "id": "m1",
        "title": "技术与质量",
        "items": [
          "R15",
          "R16"
        ]
      },
      {
        "id": "m2",
        "title": "企业与导览",
        "items": [
          "R03",
          "R18"
        ]
      },
      {
        "id": "m3",
        "title": "媒体中心",
        "items": [
          "R12"
        ]
      },
      {
        "id": "m4",
        "title": "采购",
        "items": [
          "R10",
          "R11"
        ]
      },
      {
        "id": "m5",
        "title": "人才与联系",
        "items": [
          "R14",
          "R17"
        ]
      }
    ],
    "slug": "sdrlxc"
  },
  {
    "key": "XA",
    "name": "建筑设计",
    "goal": "项目与联系",
    "layout": "group",
    "theme": "paper",
    "slug": "sample-xa",
    "nodes": [
      {
        "id": "XA01",
        "title": "首页",
        "type": "home",
        "path": "/",
        "items": []
      },
      {
        "id": "XA02",
        "title": "空间项目",
        "type": "page",
        "path": "/work",
        "items": [
          "XA03"
        ]
      },
      {
        "id": "XA03",
        "title": "项目详情",
        "type": "page",
        "path": "/work/{slug}",
        "items": [
          "XA04"
        ]
      },
      {
        "id": "XA04",
        "title": "联系方式",
        "type": "contact",
        "path": "/contact",
        "items": []
      }
    ],
    "sections": [
      {
        "id": "m0",
        "title": "空间项目",
        "items": [
          "XA02"
        ]
      },
      {
        "id": "m1",
        "title": "联系方式",
        "items": [
          "XA04"
        ]
      }
    ]
  },
  {
    "key": "XB",
    "name": "设备制造",
    "goal": "按用途选设备",
    "layout": "finder",
    "theme": "graphite",
    "slug": "sample-xb",
    "nodes": [
      {
        "id": "XB01",
        "title": "首页",
        "type": "home",
        "path": "/",
        "items": []
      },
      {
        "id": "XB02",
        "title": "设备目录",
        "type": "catalog",
        "path": "/products",
        "items": [
          "XB03"
        ]
      },
      {
        "id": "XB03",
        "title": "设备详情",
        "type": "product",
        "path": "/products/{slug}",
        "items": [
          "XB04"
        ]
      },
      {
        "id": "XB04",
        "title": "技术资料",
        "type": "docs",
        "path": "/downloads",
        "items": [
          "XB05"
        ]
      },
      {
        "id": "XB05",
        "title": "服务支持",
        "type": "hub",
        "path": "/support",
        "items": [
          "XB06"
        ]
      },
      {
        "id": "XB06",
        "title": "联系方式",
        "type": "contact",
        "path": "/contact",
        "items": []
      }
    ],
    "sections": [
      {
        "id": "m0",
        "title": "设备目录",
        "items": [
          "XB02"
        ]
      },
      {
        "id": "m1",
        "title": "技术资料",
        "items": [
          "XB04"
        ]
      },
      {
        "id": "m2",
        "title": "服务支持",
        "items": [
          "XB05"
        ]
      },
      {
        "id": "m3",
        "title": "联系方式",
        "items": [
          "XB06"
        ]
      }
    ]
  },
  {
    "key": "XC",
    "name": "消费品牌",
    "goal": "系列与材质",
    "layout": "split",
    "theme": "indigo",
    "slug": "sample-xc",
    "nodes": [
      {
        "id": "XC01",
        "title": "首页",
        "type": "home",
        "path": "/",
        "items": []
      },
      {
        "id": "XC02",
        "title": "系列目录",
        "type": "hub",
        "path": "/collections",
        "items": [
          "XC03"
        ]
      },
      {
        "id": "XC03",
        "title": "系列专题",
        "type": "page",
        "path": "/collections/{slug}",
        "items": [
          "XC04"
        ]
      },
      {
        "id": "XC04",
        "title": "材质与养护",
        "type": "page",
        "path": "/care",
        "items": [
          "XC05"
        ]
      },
      {
        "id": "XC05",
        "title": "联系方式",
        "type": "contact",
        "path": "/contact",
        "items": []
      }
    ],
    "sections": [
      {
        "id": "m0",
        "title": "系列目录",
        "items": [
          "XC02"
        ]
      },
      {
        "id": "m1",
        "title": "材质与养护",
        "items": [
          "XC04"
        ]
      },
      {
        "id": "m2",
        "title": "联系方式",
        "items": [
          "XC05"
        ]
      }
    ]
  }
];
