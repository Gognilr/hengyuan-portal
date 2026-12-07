# hengyuan-portal · 恒源集团多站门户（本地测试项目）

当前开发从 [LIST 开发清单](docs/LIST.md) 接续。阶段顺序、返工范围与验收依据见 [PLAN 整体计划](docs/PLAN.md)，每一阶段的实际开发记录由清单链接进入。

设计与验收依据在 `docs/`：ChatGPT 交接包 README + 01–10、《评审修订记录-2026-12-02》为开工前修订，与正文冲突时以修订记录为准。编码 Agent 做页面前先读根目录 `DESIGN.md`（设计入口：核心令牌、外部参照库的用法、出页前自检），再读 `docs/03-design-system.md` 全文。

## T01 本地底座 — 当前状态（2026-12-02）

已完成（骨架部分，由 Muse 在无 Docker 的环境中搭建，未运行验证）：
- `app/`：Roots Bedrock 官方模板（composer.json 已接入 `packages/` 两个本地 path 包；PHP ≥8.3 与 07 基线一致）。WordPress 核心版本以首次 `composer install` 锁定的 composer.lock 为准，构建后把确切版本与镜像摘要补记到本文件。
- `deploy/`：应用镜像 Dockerfile（php:8.3-fpm，一份代码多站共用）、Compose（MariaDB 11 每站独立库/账号、Mailpit 本地邮件捕获、Nginx 按端口分发 hytcl:8081 / verify:8082）、建库脚本。
- `sites/`：三站版本化配置（模块默认启用集按 05 集成表；瑞来 price_mode=manual 已定）。
- `packages/`：group-core / group-theme 包骨架；`group-core/modules.registry.json` 为 M01–M17 轻量登记，三项可后置机制已标注（修订记录第 3 条）。
- `ops/`：up / down / status / backup 脚本。

待在有 Docker 的机器上执行（V01 运行验证，本环境无 Docker/PHP 无法代跑）：
1. `ops/up.sh`，打开 http://localhost:8081 完成 hytcl 安装向导，再开 http://localhost:8082 完成 verify 实例安装。
2. 隔离验证（V01）：在 hytcl 建一条产品、传一张图；确认 verify 站看不到该记录与文件；停 hytcl 容器后 verify 仍可读。把结果、两站 URL、镜像摘要、版本（WP/PHP/MariaDB/Bedrock）记录到 `docs/T01-验证记录.md`。
3. 双语对照验证（修订记录第 2 条，T01 决策项）：同一实例先后试 (a) Polylang 插件、(b) 自研 translation_group 字段最小实现，各建一对中英产品页，对比三项——语言关联与切换、缺译提示与后台缺译清单、hreflang 输出——结论与选型写进 `docs/T01-验证记录.md`，M15 的实现路线据此定。

后续卡按 docs/09（T06 已拆为 T06a/T06b，见修订记录）。

## 开发进度

- 2026-12-02 T01 骨架完成并推送（提交 ff918b4）；V01 运行验证待有 Docker 的机器执行。
- 2026-12-02 T02/T03 基础层（未运行验证，待 V01 环境就绪后随 T02 验收）：
  - `packages/group-core`：插件引导与激活（角色、审计表、默认模块集）；模块登记（启用集读取 + 依赖软检查，硬拦截为可后置项）；共享内容类型（产品/新闻/应用/研发/披露/招采/社会责任/岗位/线索，按模块启用才注册；线索非公开）；三类自定义角色（内容编辑/部门发布人/只读巡检）；审计日志表与发布状态、模块开关变更钩子；06 关键字段的 post meta 登记（线索字段不进 REST）。
  - `packages/group-theme`：theme.json 色板与字阶（03 令牌）、assets/tokens.css 变量层、functions.php（支持声明/三组菜单/样式加载）、header/footer/index 基础模板；备案号与版权走站点选项，不硬编码。
- 2026-12-02 T03/T04 第一批：集团动态区块 6 个（首屏/产品分类/产品列表/新闻/披露/联系入口，服务端渲染、按模块注册、编辑端仅改已定义属性）；主题补首页（区块编排+默认组合回退）、产品归档与详情（参数表前置、无价格、附件下载、同分类相关、带参咨询入口）、新闻归档与详情、基础版式 CSS。
- 2026-12-02 T05 第一批：线索链（M11）——表单区块（nonce/蜜罐/最短填写时长/同意必选/幂等 key）→ Leads 处理（IP 限频、私密 meta 存储、附件白名单 ≤5MB、通知只发编号+后台链接、审计留痕；加密+outbox 按修订后置，钩子已预留）；时间状态（岗位/招采归档自动过滤过期，单篇显示结束标记）；联系页模板（联系方式走站点选项，带产品参数自动预填表单）、招聘归档/详情（应聘走线索表单）、披露详情（文号日期+正式文件）、通用归档/单篇兜底；表单样式按令牌补齐（标签在上、焦点可见、状态提示）。
- 2026-12-02 持续开发批次（本地已提交，未推送，等用户指令）：
  - T05 第二批：M08 人工报价（hg_price 记录=历史、有效期内最新为当前报价、产品页价格框、无报价引导咨询）、M04 应用详情（关联产品）、M10 社会责任（报告下载）、M14 资料下载页（媒体分类聚合）与相关链接区块。
  - T06a 第一批：M06 产业单位内容类型与卡片区块；三站首页编排清单 sites/*/home.json。
  - T07 第一批：SEO 描述/OG/hreflang 输出（lang+translation_of 关联，Polylang 定型后可整体关停本实现）、语言切换区块、搜索与 404 模板。
  - T08 第一批：JSONL 导入器 WP-CLI 命令（默认 dry-run、source_id 幂等、本地改动冲突跳过、审计、报告 JSON）+ tests/fixtures 脱敏样例。
  - T02 补齐：集团设置页（模块开关带依赖警告、线索/联系/站点四组配置，Settings API）。
  - T06b/T09 先行件：全景页模板（自托管图 + PSV 播放器接入点与静态降级）、MainWP 只读巡检说明、ops/verify.sh 验收自检脚本。
