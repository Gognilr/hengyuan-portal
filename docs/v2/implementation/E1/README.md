# E1 现状基线 · 隔离开发候选，未验收

**起点**：Gognilr/hengyuan-portal，开发基准与检出时 origin/main 均为 `de8958c7d199865fbb1ad0d1ea716bd8da2e710a`，独立分支 `work/hengyuan-v2-e1-candidate`，初始无已跟踪或未跟踪变更。历史源码基准 `42986fe4`，旧程序 `a758c31a`。本次仅静态交付；开发稀疏副本不是验收环境。D3 实物定版、完整候选、G0 七项及历史恢复回执、浏览器证据均未登记，不能标 E1 完成。五行 acceptance.csv 是计划副本，不是实测。

## 统一执行（仅在代码汇总后）

1. 使用独立、完整历史、无业务数据、无 .env 覆盖、无外部服务连接的 Ubuntu 24.04 副本。先核对 P01 两旧提交和 79 项 Git blob。准备 Node 24.22.3、pnpm 11.25.0、Python 3.12+、ReportLab 4.4.9、DejaVuSans、Poppler、Playwright 1.62.0 与对应 Chromium。TMPDIR 指向仓库外私有本地临时区。旧对象缺失不要用压缩包代替。
2. 按 QA 手册用 record_portal_check 分别保存 `pnpm install --frozen-lockfile`、`pnpm test:g0` 的完整日志、时间、退出码和候选 HEAD，保留七个必需名称的 TAP 判定。**复用同次同 SHA 的成功构建**，不可挪用旧 .next；本入口不重复安装、构建或运行整仓回归。若 G0 失败，保留原失败，禁用其构建，另留可运行的非浏览器证据。
3. 同一干净副本执行 `node --import tsx --test tests/builder/e01.test.ts`，保存输出及退出码。入口运行前后两个快照和五个独立场景；日志会打印仓库外专属报告目录。逐项读取 *.json、*.log、截图和退出码，不接受跳过、零用例、缺数值或不完整记录。缺历史不影响其他场景采集，但阻塞 T01-4 历史项。按 QA 在整体验收中另运行一次 `python tests/r1/restore_drill.py`，关联同候选回执；合成旧区块和迁移前缀不能替代真实旧程序回读。
4. 前后 Git 状态、受保护摘要须一致。before-git.json 的 drift 区分候选与旧基准，逐项审查已有差异，丢失或未经允许的文件不可放行。逐条将脱敏证据索引、实测、身份、偏差和候选填入验收副本。账号 Cookie、口令、原件、数据库、原始日志及截图不入库。浏览器自动化非真人或实机签核。

## 观测与判定

| 用例 | 输入与证据 | 目标与限制 |
| --- | --- | --- |
| T01-1 | 两个独立生产配置的临时空路径，blank-*-counts.json 和 retry 日志 | 用户、站点、页面均零；同文件重试仅接受明确的拒绝和摘要不变。 |
| T01-2 | 原生 seed 双站、双语首页及详情，routes.json 和 PNG | 仅两站各一首页和产品；逐次新上下文，HTTP、标题、路径、HTML 语言分别复核。 |
| T01-3 | 另建空库，entrance.json、registration-denial.json、denied-roles.json、local-account.json、persisted-roles.json | 记录旧 Web 入口是否还可见，拒绝匿名提交且零落库。仅本机工具接受一次私有合成凭据，独立登录复查实际超管、集合和本站权限；过滤权限非全权。历史版 Web 创建成功及首人权限只用于旧基准对比，原观察函数留存，不作新候选通过。 |
| T01-4 | 专用副本、z2-sample.json、ledger.json、prefix-*、独立 R1 记录 | 七角色、草稿、旧区块 ID 与版本、核准前后同 PDF、历史受理与认领；缺失、异常及当前值分开。R1 缺失不放行。 |
| T01-5 | 仅副本新增 about；measurements.jsonl 与 summary.json | 1440×900、390×844 各四页各五次；每次冷浏览器上下文，CPU 4 倍降速，10/2 Mbps，100 ms。记录 loadEventEnd、CDP 编码传输字节、服务端文档请求 SQL 读次数和其中产品读取，逐组中位及最差。不是冷服务器或整页后台任务计数，缺计数不算零。 |

**变更与回退**：只新增 tests/builder/e01.test.ts、baseline/{run.py,copy.mjs,browser.py,queries.cjs} 和本目录。诊断只读，写入限本次新建临时库及其副本；查询计数仅在独立 Next 子进程生效。正常退出自动关闭和销毁临时数据，保留独立报告。停用本入口即可回退，勿回滚产品或删除原有测试。

**E2 交接**：静态观察的默认 active、域名必填、固定数量读取及普通页面产品查询是待核实差距，不定义为验收目标。优先对照首人授权与隔离、旧页面/媒体兼容，再核路由与分页，普通图文依赖交 E3。建议先给出 D3 版本、每项历史回执与实测差异再重估，原 12–18 人日仅为计划，非复核结论。
