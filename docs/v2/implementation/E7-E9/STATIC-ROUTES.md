# 三站 59 条职责的静态核对

口径：对照 P07、`data/routes.csv`，阅读现有候选的页面文件、集合、作用域与仓库合成 seed。未访问在用网站，未启动服务。下表的“入口”仅指相应路由源码；“合成”只表示仓库中有示例，**59 条均未签核**。通用 `[...path]` 需要实际配置的页面，不能当作相应栏目已完成。新闻及产品动态详情还须按实际历史地址增补。

| 编号 / 职责 | 计划路径 | 现有代码证据级别 | 缺口或待证 |
|---|---|---|---|
| G01 集团首页 | `/sites/hyshjt` | 入口＋合成 | 首页实例与实际产业/导航内容另核 |
| G02 英文集团 | `/sites/hyshjt?lang=en` | 入口＋合成 | 回源核定真实译稿；缺译独立提示 |
| G03 公司简介 | `/sites/hyshjt/about` | 通用页＋合成 | 既有 about，历史、治理资料不得从 seed 自动搬 |
| G04 技术创新 | `/sites/hyshjt/research` | 仅通用页 | 缺 research 实例与专题下钻；产业专题共用 Pages |
| G05 产业板块 | `/sites/hyshjt/industries` | 仅通用页 | 缺 industries 层级、关系与成员或产业详情 |
| G06 成员企业 | `/sites/hyshjt/members` | 部分规则 | E11 同组切站策略可复用；缺专页数据投影、挂接与撤权读回 |
| G07 新闻 | `/sites/hyshjt/news` | 入口＋合成 | Posts 按新闻/招采模块过滤；栏目的真实地址和内容待核 |
| G08 新闻详情 | `/sites/hyshjt/news/{postSlug}` | 入口＋合成 | 单篇稳定键存在；正式文章重开与撤回待验 |
| G09 期刊 | `/sites/hyshjt/journal` | 规则欠缺 | 缺期刊年、期、封面和同站原件关联；另查同站唯一 |
| G10 安全环保 | `/sites/hyshjt/responsibility` | 仅通用页 | 旧合成名为 esg；确认 responsibility 和历史可控别名 |
| G11 海外动态 | `/sites/hyshjt/international` | 仅通用页 | 缺 international 实例；地图只增强，先共用文本结构 |
| G12 业务中心 | `/sites/hyshjt/services` | 规则欠缺 | 缺独立服务分类与可核目标，不能使用统一询价替代 |
| G13 产品咨询 | `/sites/hyshjt/services#product` | 规则欠缺 | 复用受控 product 渠道；原询价代码不等于锚点或渠道 |
| G14 原料采购 | `/sites/hyshjt/services#raw` | 规则欠缺 | 独立 raw；待核部门时仅文字 |
| G15 物资采购 | `/sites/hyshjt/services#supplies` | 规则欠缺 | 独立 supplies；待核部门时仅文字 |
| G16 招聘 | `/sites/hyshjt/careers` | 入口＋合成 | Jobs 专页已有；岗位、语言及有效期待核 |
| G17 联系 | `/sites/hyshjt/contact` | 通用页＋合成 | 有 contact 合成结构；电话只经核实启用 |
| G18 投诉 | `/sites/hyshjt/contact#complaint` | 规则欠缺 | 投诉职责已有记录侧；联系锚点和正式合规渠道单独配置 |
| C01 碳材料首页 | `/sites/hytcl` | 入口＋合成 | 有旧双入口 / 选材候选；正式首页与资源待核 |
| C02 英文碳材料 | `/sites/hytcl?lang=en` | 入口＋合成 | 同产品角色及翻译对应关系需逐项核定 |
| C03 企业简介 | `/sites/hytcl/about` | 通用页＋合成 | 关于已有合成实例；真实数据待核 |
| C04 销售目录 | `/sites/hytcl/products` | 入口＋规则部分 | 目录、用途、关键词存在；核对完整分类、过滤后分页与恢复 |
| C05 产品详情 | `/sites/hytcl/products/{productSlug}` | 入口＋规则部分 | 原件核准与双牌号已有基线；旧 matrix 按位置，不保证改序 |
| C06 销售咨询 | `/sites/hytcl/contact#sales` | 规则欠缺 | contact 正文可承载；缺独立 sales 受控渠道，勿触达原站表单 |
| C07 新闻 | `/sites/hytcl/news?tab=news` | 入口＋合成 | 新闻和招采有旧分类，验证 tab 对应及缺类效果 |
| C08 新闻详情 | `/sites/hytcl/news/{postSlug}` | 入口＋合成 | 正文及历史权限趋于共用；撤回后旧地址和附件回查 |
| C09 研究院 | `/sites/hytcl/research` | 仅通用页 | 旧演示路径 rd；缺 research 及研究 / 供应独立声明 |
| C10 联系 | `/sites/hytcl/contact` | 通用页＋合成 | 公开电话、部门和图片待核，不搬 seed 示例号码 |
| C11 检测资料 | `/sites/hytcl/downloads` | 入口＋规则部分 | Documents 已有核准原件；真实检测资料归属及授权待核 |
| C12 原料采购 | `/sites/hytcl/procurement#raw` | 规则欠缺 | 采购页 raw 独立渠道 |
| C13 物资采购 | `/sites/hytcl/procurement#supplies` | 规则欠缺 | 采购页 supplies 独立渠道 |
| C14 采购招投标 | `/sites/hytcl/news?tab=procurement` | 入口＋规则部分 | 已有采购分类和 relatedPost；需核对审批与撤回对向链接 |
| C15 交流合作 | `/sites/hytcl/procurement#cooperation` | 规则欠缺 | 采购页 cooperation 独立渠道，不回退采购热线 |
| C16 针状焦（生焦） | `/sites/hytcl/products?category=zzj1` | 目录候选 | zzj1 未作为八类合成数据录入完整对照 |
| C17 针状焦（熟焦） | `/sites/hytcl/products?category=zzj2` | 目录候选 | zzj2 未作为八类合成数据录入完整对照 |
| C18 针状焦（其他副产品） | `/sites/hytcl/products?category=zzj3` | 目录候选 | zzj3 未作为八类合成数据录入完整对照 |
| C19 化工产品 | `/sites/hytcl/products?category=hgcp1` | 目录候选 | hgcp1 未作为八类合成数据录入完整对照 |
| C20 中间相沥青 | `/sites/hytcl/products?category=zjxlq` | 目录候选 | zjxlq 未作为八类合成数据录入完整对照 |
| C21 等静压石墨 | `/sites/hytcl/products?category=djysm` | 目录候选 | djysm 未作为八类合成数据录入完整对照 |
| C22 碳纤维毡 | `/sites/hytcl/products?category=txwz` | 目录候选 | txwz 未作为八类合成数据录入完整对照 |
| C23 负极材料 | `/sites/hytcl/products?category=fjcl` | 目录候选 | fjcl 未作为八类合成数据录入完整对照 |
| R01 瑞来首页 | `/sites/sdrlxc` | 入口＋合成 | 有旧首页；历史链接仅比较不正式导入 |
| R02 英文候选 | `/sites/sdrlxc?lang=en` | 入口＋合成 | 中文内容已有演示，候选英文域名归属未核，不激活 |
| R03 关于企业 | `/sites/sdrlxc/about` | 通用页＋合成 | about 合成存在，企业和基地事实待核 |
| R04 产品服务 | `/sites/sdrlxc/products` | 入口＋合成 | 产品列表可复用；正式四个地址及状态不能用演示替代 |
| R05 顺酐 | `/sites/sdrlxc/products/sg` | 入口规则，地址未配 | 旧演示 maleic-anhydride；sg 稳定键/旧地址映射待确认 |
| R06 异丁烷 | `/sites/sdrlxc/products/ydw` | 入口规则，地址未配 | 旧演示 isobutane；ydw 稳定键/旧地址映射待确认 |
| R07 丙烷 | `/sites/sdrlxc/products/bw` | 入口规则，地址未配 | 旧演示 propane；bw 稳定键/旧地址映射待确认 |
| R08 碳五 | `/sites/sdrlxc/products/tw` | 入口规则，地址未配 | 旧演示 c5-fraction；tw 稳定键/旧地址映射待确认 |
| R09 产品价格 | `/sites/sdrlxc/products#prices` | 入口＋规则部分 | 价格核准规则基础存在；public v1 产品价格组件、锚点和缺价态待核 |
| R10 原料采购 | `/sites/sdrlxc/procurement#raw` | 规则欠缺 | 采购页 raw 渠道，复用 E8 的契约而不绑定恒源 |
| R11 物资采购 | `/sites/sdrlxc/procurement#supplies` | 规则欠缺 | 采购页 supplies 实际地址未核，先说明文字，禁止默认转链 |
| R12 媒体中心 | `/sites/sdrlxc/news` | 入口＋规则部分 | Posts 新闻中心；缺独立媒体索引与授权视频降级 |
| R13 新闻正文 | `/sites/sdrlxc/news/{postSlug}` | 入口＋合成 | Posts 正文入口已有；真实新闻链接和媒体不在当前验收 |
| R14 人才战略 | `/sites/sdrlxc/careers` | 入口＋规则部分 | Jobs 有类别基础，无独立校园/社会确认案例 |
| R15 技术实力 | `/sites/sdrlxc/research` | 仅通用页 | 旧 rd，research / quality 与供应状态须分开 |
| R16 社会责任 | `/sites/sdrlxc/responsibility` | 仅通用页 | 缺 responsibility 的明确结构和质量引用 |
| R17 联系我们 | `/sites/sdrlxc/contact` | 通用页＋合成 | 重复使用 contact 结构；真实部门不由 seed 提供 |
| R18 360°厂区漫游 | `/sites/sdrlxc/tour` | 规则欠缺 | 缺静帧点位排序+文字目录；不接未批准播放器 |

## 后继代码包：按同一数据能力只建一次

先收代码，再交唯一 E12 候选；不为三家另造路由、权限、素材源或发布器。E7、E8、E9 可以各执一组纯策略与夹具；E2/E4 翻译、站点绑定、关系访问、版本和迁移由原所有者统一纳入。

| 包 | 先行并行文件归属（拟新增） | 后续串行接线与验收接口 |
|---|---|---|
| E7-A 期刊及成员 | `src/lib/site/journal.ts`、`tests/builder/e07.test.ts`：年份与期号、站内唯一契约、封面/失效原件不阻断摘要；成员用既有 `memberTargets`，不写第二套目录 | Pages 与 Documents 的关系与唯一迁移指定整合人一次落；原件继续走核准读取。通用区块接 `/journal`、详情和 `/members`，加前后状态 |
| E7-B 业务渠道（E8/E9 共享） | `src/lib/site/service-channels.ts`：product、sales、raw、supplies、tender、cooperation、complaint 受控种类、同站目标、明示待核而非“默认联系人”；合成渠道端无提交 | 内容定义与外链审核独立。必要字段入 Pages / 通用区块，`contact`、`services`、`procurement` 按目标配置，不硬编码客户。同站已发采购/披露关联继续走 Posts |
| E8 牌号与采购资料 | `src/lib/site/material-grade-mapping.ts`、`tests/builder/e08.test.ts`：旧下标 → 原 code 的无损决策，空洞、零、区间、重复 code、撤回原件的单独判定；八分类与四方向仅合成配对 | Products/specMatrix 按 code 增量与原值兼容，由唯一迁移人处理；原 `materials.ts` 的 `gradeChoices`/用途/URL 完成接线，不重做列表。Posts 公告关联使用既有 `noticeCode`/stage/deadline，纯规则与业务提交各自保持 |
| E9 应用与静态导览 | `src/lib/site/applications.ts`、`src/lib/site/tour-stops.ts`、`tests/builder/e09.test.ts`：同站授权 ID、状态投影，稳定点位与纯文字返回；根据配置隐藏未核供应与未获权全景 | Pages.relatedProducts 与 Products.supplyState 迁移和现有查询合入；模块未开放不读详情。用真实用户路由验四产品、撤回反查、价格权限、键盘和无脚本；R11、R02、R18 的真实来源长期单列 |
| 集成所有者 | 统一收各包类型与字段、管理工作室有效编辑、现有 `src/lib/portal-data.ts` 和已配置区块绑定 | 同一组 Pages / Products / Documents 及迁移仅串行改一次；单个行业没有硬编码分支。正式资料与发布许可另取；真实停旧站、生产迁移不在此批 |

**复用边界**：E11 现有公开目录、成员切站、权限范围；E2/E3 正在接站点路径、完整列表、统一区块；E4 负责创建、编辑、预览、发布，E10 仅离线辅助。E7–E9 不在这些边界上另建生产 API 或页面设计。
