# 恒源门户 V2｜架构复核与升级顺序

2026-12-12 · 基线 [42986fe4](https://github.com/Gognilr/hengyuan-portal/commit/42986fe4492adc93e0c3675567c6886c4b1fd1cd) · 代码候选 [9673074e](https://github.com/Gognilr/hengyuan-portal/commit/9673074e500311facd13144b7d1549ea37dc861c) · [设计与验证](DESIGN-REFINEMENT-20261212.md)

**建议保留一个可部署应用、三家独立网站、统一编辑后台。先把框架版本放回支持范围，再做原站逐项迁移。** 暂不拆服务、不引入另一套 CMS，也不应把询价或领单变为门户首发目标。技术验收与正式内容、域名、证书、附件验收是两条线。

## 1. 当前最值得立项的升级

[package.json](../../package.json) 和锁文件固定 Next 15.5.29、Payload 及配套包 3.94.2、React/React DOM 19.3.1、Node 24.22.3、pnpm 11.25.0。本轮查看了实际安装包 `@payloadcms/next@3.94.2` 的 peerDependencies.next：

```text
>=15.2.9 <15.3.0 || >=15.3.9 <15.4.0 || >=15.4.11 <15.5.0 || >=16.4.5 <17.0.0
```

**15.5.29 不在声明范围**，尽管现有代码能构建并跑通隔离测试。这是支持与可维护性风险，不是本次已发生运行故障的证据。[Payload 安装矩阵](https://payloadcms.com/docs/getting-started/installation) 与此一致；[Next.js 支持政策](https://nextjs.org/support-policy) 标明 15 系列安全更新延长到 2027-01-31，16 为当前 Active LTS。两者要同时满足。本分支没有更换依赖、放宽 peer 检查或改锁文件。

| 优先级 | 改什么 | 通过条件与退路 |
|---|---|---|
| P0 / 独立兼容分支 | 先用固定 Node/pnpm 和冻结锁文件复现本版，再固定当时仍受支持、符合 peer 范围的 16.4.5 以上且小于 17 的补丁版。先维持 Payload 同版本整组、React 两包同版本；若不兼容，按更新后的官方矩阵成组升级，记录 peer/引擎差异。 | 首次安装、缓存复装、生产 build、真实后台、双语 SSR、下载、授权预览、子站隔离和双站恢复全部通过。建议 2027-01 中旬前完成候选验证，留出回退窗口。不要为消除提示退到旧 15.4。 |
| P0 / 迁移专项 | 按 [Next 16 迁移指南](https://nextjs.org/docs/app/guides/upgrading/version-16) 核对构建器默认变化、[withPayload 配置](../../next.config.mjs)、[middleware](../../src/middleware.ts) 至 proxy 的行为及运行时、异步请求 API、独立 lint。先记录原构建路径，再与默认构建器比对。 | `/media` 隔离、预览 no-store/noindex、语言请求头、重定向、后台 import map、Lexical、上传下载逐项验。CI 拦截 peer 漂移；不把降级检查当作修复。失败退回整组锁定版本和产物。 |
| P0 / 上线前 | 对照[原站职责清单](LEGACY-SITE-PARITY.md)，核对每个站点、语言、栏目、原件、联系方式和旧链接；对照 [R1 恢复手册](R1-OFFLINE-RECOVERY.md) 做受控演练。 | 明确域名或路径为规范地址，逐个验证 TLS、跳转链、站点地图、正式备案信息、附件撤回和新旧路径。瑞来现网清册、厂区素材授权、旧外链归属仍待现场确认。 |
| P1 / 内容规模 | 补齐公开列表的翻页和筛选一致性，拆出公共读取模型、导航和受控媒体展示契约。 | 以 101+ 产品/新闻、跨页检索、不同语言同 slug、停用站、草稿、已撤回原件做矩阵；旧链接、过滤条件与返回位置不丢。 |
| P2 / 按量投入 | 观察查询、图像、渲染与写锁耗时后决定缓存、媒体派生和数据层扩容。 | 用真实内容体量与同档设备比较，记录冷/热首屏、交互延时、图片字节和编辑发布可见延迟。没有数据不承诺速度收益。 |

## 2. 程序边界：保留什么、改到哪一步

**保留** [Payload 配置](../../src/payload.config.ts) 中 18 个集合与统一登录、发布、版本、站点关系；[租户规则](../../src/access/tenantAccess.ts)、[公共站点](../../src/access/publicSite.ts) 和 [原件核准](../../src/lib/trust/download.ts) 必须是最终的读写边界。面向访客、编辑、业务经办的读模型应分开，不让 UI 选择器承担授权职责。

| 观察位置 | 这次已完成 | 下一步动作及验收 |
|---|---|---|
| [目录查询](../../src/lib/portal-data.ts#L9) / [站点地图](../../src/app/sitemap.ts) | 原目录只取前 50 个站，改为 active + published、createdAt 与 ID 稳定排序、逐页读取、depth 0、白名单字段。只传目录资料，不带各站导航和联系详情。53 站样本见[回归](../../tests/r1/sitemap.ts)。 | 目录当前是稳定顺序的 offset 分页，不保证并发发布期间的快照一致。若站点数扩大，改为游标或发布快照。新闻、资料、产品等仍有 50/100 窗口，前端筛选数只针对加载集合，不是全库保证。统一服务端过滤、页码和命中总数。 |
| [站点首页](<../../src/app/(frontend)/sites/[slug]/page.tsx>) / [详情](<../../src/app/(frontend)/sites/[slug]/[...path]/page.tsx>) | 首页不再拿无关栏目内容补位。与页标题重复的首个图文标题不再双显。保留独立路由、联系入口和所有原有表单。 | 元数据与正文会走相同读取函数；普通子页也会查询产品。先按请求测量，再做仅限请求生命周期的去重、按区块取数和小型客户端 DTO。不要将有身份的预览与匿名发布结果共享缓存。 |
| [区块渲染器](../../src/components/BlockRenderer.tsx) / [外观令牌](../../src/lib/themes.ts) / [后台](../../src/components/admin/PlatformDashboard.tsx) | 抽离首屏与次级页的公共排版，保持各站色彩和既有 CMS 字段，后台仅样式。 | 按业务拆为具有 Payload 生成类型的区块注册表，逐个替代 any；把后台主题注释、站点色彩与前台令牌汇为同一清单。先保留原 JSON 键，导入已有区块对照位置和显示。 |
| [预览](../../src/access/preview.ts) / [页面编辑](../../src/collections/Pages.ts) / [语言](../../src/middleware.ts) | 保留签名、当前成员关系、语言上下文；目录和站点切换保留界面语言。 | 现配置有本地化回退，不能把英文地址返回 200 当作译文完整。发布前列“缺翻译/回退来源/已核签”到编辑清单。预览、本人操作、回执和私有下载不进公共缓存；跨用户、跨站、跨语种和过期票据分别回归。 |
| [媒体存储](../../src/access/mediaStorage.ts) / [原件响应](../../src/lib/trust/original-response.ts) / [记录](../../src/lib/trust/records.ts) | 既有核准/隔离链不变；首图只渲染当前幻灯，部分非首屏图片延迟加载。 | 先盘点图片版权与原件归属。图片可按白名单生成缩略图和多尺寸资源；核准技术资料、披露、招采附件仍走原件端点，禁止转码替换。按站、变更、撤回校验字节及不可用态。 |
| [旧网址映射](../../src/collections/Redirects.ts) / [子页处理](<../../src/app/(frontend)/sites/[slug]/[...path]/page.tsx#L64>) | 未改 URL、元数据字段或后台规则。 | 配置以 301/302 表达，Next 的 [redirect](https://nextjs.org/docs/app/api-reference/functions/redirect) 与 [permanentRedirect](https://nextjs.org/docs/app/api-reference/functions/permanentRedirect) 普通响应是 307/308，流式输出还可能走客户端跳转。以真实 HTTP 首跳实测，明确是否需在服务端/网关输出精确状态；不得全站回首页。规范地址确定后再补 canonical、双语 hreflang 和站点地图分片。 |
| [单机运行约束](../../src/portal-runtime.ts) / [配额](../../src/access/traffic.ts) / [恢复](R1-OFFLINE-RECOVERY.md) | 保持单机 SQLite、私有媒体和离线恢复流程；未动数据库或发布配置。 | 单机编辑量可控先不拆。若确需多实例，先换共享限流、可靠媒体存储与可并发写数据库；以迁移副本核对约束、记录、附件、权限和回退。发布后产生的新记录须对账再回退。日志保留站点、模板、耗时、请求号，不记录联系人、票据、搜索原文。 |

## 3. 建议立刻验收的四条真实路径

1. 访客从集团总览分流到正确公司，中英文入口和原站职责可核对，旧咨询只保留原有地位。
2. 采购或技术人员从材料用途进入牌号对照，确认原件版本，返回后仍保留条件。找不到或撤回时明确说明。
3. 信息发布人从自己的站点编辑新闻，双语预览、发布、撤回、公开检索与历史 URL 一致；另一公司看不到草稿。
4. 运维人员以受控副本做升级、读回、回退，业务核对媒体与权限。任何一个通过都不能替代其余三项。

本次没有改生产、升级依赖、调整权限模型或部署。以上优先级是技术与发布风险排序，不是已发生事故清单。
