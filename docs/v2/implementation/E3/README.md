# E3　公共端主题、页面和运营列表候选

基线为第二批云端工作树 d3dbd257（与第一批候选同树）。公开 UI 源码提交 c89d289、2e00c98、a9b498b、d8f7dd2。依赖 E2 匿名读取、壳层、模块开关和运营列表分页，不应将本补丁单独部署。此处只记录候选实现，**未运行验收**。D1-B/D1-D/D2/D3 与 P04/P05 的文字约束优先，不把历史原型、示例数据或主题作为已确认的企业素材。

## 接线和边界

- `src/lib/design/registry.ts` 的 `planLayout` 在数据请求前收集依赖。跳过隐藏区块、停用来源、非法位置；旧版未知块留存并提示，未授权数据绝不由组件补查。预扫描不代替 E2 租户检查或 E4 发布检查。
- `src/components/site/PortalPage.tsx` 接受预先裁剪的 `PortalPageProps`，使用 `PortalFrame`、`Directory`、`Comparison` 和 `src/components/blocks/PortalBlocks.tsx`。路由处一次引入 `portal.css`。新站使用显式版本，缺版本继续旧站；E2 负责实际 404、预览签名和授权。后台缩略图 `preview.tsx` 无请求、无跳转，不能替代签名整页预览。
- 公开目录 `/` 只消费可列站点，不出现后台入口。产品与新闻页按记录全部授权后先筛选后分页；每页 12 条。价格单开不查产品，关闭招采后不出招采或披露标签。篡改页码回第一页、超界保留空页和返回入口。仅传递适用的 q/category/use/app/grade/tab/lang/page，详情回到 product-ID 或 post-ID。前端筛选不接收原始产品集合；无脚本可提交 GET。核准原件走既有端点，报价历史按同站、产品、牌号、币种、单位、条件复用原规则。
- `src/components/site/Catalogue*.tsx`、`OperationFrame.tsx`、`QuoteLedger.tsx`、`operation-paths.ts` 是路由装配；授权来源为 E2 的 `portal-data`、`site/queries`、`site/operation-lists`。旧站保留原导航页脚和已核准标志；未核验的站外去向不激活。首页 #inquiry 与价格 #pricing 仍有明确去向。

## 四套主题

| 键 | 明面 / 暗面 | 构图 |
|---|---|---|
| enterprise-navy | #F7F5EF / #102C40 | 双层导航、左对齐全景与索引 |
| industrial-blue-dark | #A7DBED / #111B24 | 紧凑导航、数字和选材方向 |
| modern-chemical | #F6FAF9 / #174855 | 明亮分栏，无图时保留文字和目录 |
| editorial-gallery | #F8F6F0 / #72291D | 居中刊头、衬线标题、竖图和题注 |

手机 4 栏，320/390 留边 16/20；768 起 8 栏；1200 起 12 栏，1440 宽 1280，1920 最大 1520。字号、密度、焦点、色面和静态空态由 `builder-primitives` 和 `portal.css` 共同限定。圆角卡片、自动营销数字、默认客服电话均不是缺图替代。

## 区块映射

| 区块 | 布局、依赖与回退 |
|---|---|
| intro | text/split；媒体、目标均可无，首项可担任 H1 |
| richText | reading；只读允许的 Lexical 文字结构，不注入 HTML |
| mediaFigure | wide/portrait；核准图片及焦点，撤图留题注 |
| contentList | rows/gallery；手工页、本站页面、产品、新闻或招采，空推荐收起，完整目录可重置 |
| contactInfo | inline/columns；已发布说明，不补联系方式 |
| heroSlider | 旧专题按文档顺序展开，仅一个 H1 |
| editorialSplit | 图文及项目符号，无图正文仍可读 |
| ctaBanner | 仅输出获准的行动目标 |
| featuredProducts | 受 products 控制；无记录收起 |
| industryAccordion | 原生折叠索引、文字和合格图片 |
| timeline | 时间顺序文本 |
| honors | 资质文本，未核准不添下载 |
| statsWall | 仅有值、单位、日期、依据的指标 |
| dataAnalytics | 同一事实约束，不生成雷达数据 |
| processChain | 有序步骤 |
| rdInnovation | 研发说明、能力清单与有据指标 |
| globalFootprint | 受 footprint 控制；文本地点目录 |
| embeddedForm | 仅联系页且已启用 customForms，由调用方传入核准表单 |

兼容适配不代表已迁移旧站，也不表示 13 类旧块都有新站发布入口。原生新站初始录入范围仍以 E4 的五个块为准。

## 最终验证与回退

验收副本 `acceptance.csv` 保持待执行。合批后统一运行 `node --import tsx --test tests/builder/e03.test.ts`；该入口覆盖静态内容与协议，**不证明真实布局、持久化或查询次数**。再按 T03-1 至 5 检查四起步 × 四主题 × 双语 × 双视口 64 格、320/390/768/1440/1920、200% 缩放、键盘、禁用脚本、图像失效、旧文档保存回读和关闭模块的查询计数。三个路由另核对跨站权限、越界页、旧站筛选返回、真实授权附件和 X1 目录导航。保留独立脱敏日志、退出码和截图；当前没有实测数据。

回退先撤调用侧三页与 E2/E4 对本接口的引用，再撤对应独立 UI 提交；保留原有站点版本、路由、数据及旧页面。不得为了恢复样式而直接更改站点版本或删表。
