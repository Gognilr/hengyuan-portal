# 附录 B　测试、验收与恢复手册

## 一组可重复创建的虚构样本

建立在新临时目录中，数据库、媒体、日志分开。每次运行新建，不复用既有文件。默认服务器只监听回环。固定日期 2026-01-01 起逐日递增，时间按 UTC 保存，断言用固定时区。人物、邮箱、文件和产品编号均虚构。未获得执行授权前，这些是测试说明。

| 代号 | 最小数据准备 | 关键断言 |
|---|---|---|
| Z0 空库 | 私有空目录和不存在的 SQLite 文件。独立进程设 NODE_ENV 与 PORTAL_PROFILE 为 production，生成随机秘密和 file URI，执行 `pnpm db:init`，不启动公网服务 | 零用户、零站、零页。二次原路径拒绝。E2 后另测并发初始化 |
| Z1 演示 | P01 演示命令。两站 g0-carbon、g0-materials，各有 g0-sample。性能测试另在副本增纯图文 about 页 | 逐站中英文、已知产品页。未新增前记录 about 不存在 |
| Z2 兼容 | G0 旧版、空库、迁移边界 1/2/3 与各新前缀，两个站、七角色、文章草稿、合成原件、未核准件、历史受理及一条认领 | 同站跨站、旧列、版本、外键、路径、文件摘要和旧程序读回 |
| Z3 容量 | site-001 至 053 同组可列。首站分类 001–051、产品 001–201。最新 6 篇新闻，第 7 篇采购。另建暂停站和无关站 | 第 5 页见末站和末类，第 17 页见末产品，独立查询采购 |
| Z4 空白建站 | 砾川空间事务所、澄野设备、弧岸家居。分别无图、带规格、带图片。结构四种、主题四套，中文及合成英文 | 无企业残留，切主题不改内容，匿名发布前后边界正确 |
| Z5 集团 | 测试集团、两成员、一无关站。同年度第 1、2 期，1 个无封面，1 份已核文件 | 目录与期刊灰度，切站、旧链接和撤回 |
| Z6 材料 | 八类与两用途、重复本地化标签、A/B 两牌号、单牌号。示例行 A=0、B 缺值；另行 A=≤2、B=1–3，单位 U，方法 M。四采购及公告结果 | 读值、重排和缺值原样保留。相同用途中至少 13 条用于翻页 |
| Z7 新材 | 四产品、同名不同 ID 的应用、3 个静态点位、零个可用全景、缺图、单条价格 | 供应不误判，关联撤回，禁用动效仍能用 |
| Z8 智能 | 附件正例、17 个单项失败输入、超时响应、未授权参考和已授权结构描述 | 真实外部请求为零，生成差异可检查、可拒绝、可撤销 |

## 现有命令与未来测试入口

**参考环境**　本机隔离副本或 Ubuntu 24.04，Node 和 pnpm 见 P01。恢复使用 Python 3.12+，ReportLab 4.4.9、Poppler 的 pdftotext、DejaVuSans.ttf。浏览器链使用 Playwright 1.62.0 及对应 Chromium 和系统依赖。具体准备命令以仓库 `.github/workflows/v2-r1.yml` 为准。禁止默认触发远端工作流。

### 已存在，可在授权后执行

在冻结依赖的同一候选，使用专用测试环境，按顺序运行。先从 P01 的新会话退出，不能继承 demo、生产密钥或外部地址。第一组在仓库根的 Bash 中执行。每条退出码单独保存，失败不能由下一条命令覆盖。

```bash
pnpm install --frozen-lockfile
pnpm test:g0
export NODE_ENV=test PORTAL_PROFILE=development
node --import tsx tests/s1/policy.ts
node --import tsx tests/t1/originals.test.ts
node --import tsx tests/t1/routes.ts
node --import tsx tests/x1/materials.test.ts
node --import tsx tests/x1/claim.ts
node --import tsx tests/r1/sitemap.ts
unset NODE_ENV PORTAL_PROFILE
python tests/r1/test_backup_portal.py
python tests/r1/restore_drill.py
bash tests/x1/run.sh
```

需留 X1 截图时设 `X1_SCREENSHOTS=1`、`X1_ARTIFACTS` 指向不存在的专用新目录。脚本自行构建与启动临时服务。恢复链需要 Git 可读旧提交，不能拿源码压缩包代替该历史对象。G0 含类型和构建，测试入口在 `scripts/run-g0-tests.mjs`。专项卡不必每次跑全链，E12 对同一最终候选完整运行。

### 拟新增的契约

E1–E12 各交付文件 `tests/builder/e01.test.ts` 至 `e12.test.ts`。卡片列出的命令是新测试目标，当前仓库尚无这些入口。每个入口先创建私有临时目录、设置测试环境和独立数据库，然后动态导入配置，结束后只处理自己创建的资源。缺测试文件、零用例、静默跳过或异常中断一律不能记通过。卡内可包含额外负例，验收表的五项始终保留。

## 证据分母和回退演练

### 证据存放

建议在仓库外按 `候选/卡号/场景/` 分类保存。下例在 Bash 会话逐项记录，先用 `evidence=$(mktemp -d)` 建立本次目录。函数用于替代上一页的逐条直接调用。每个标签只使用一次。PowerShell 同样在命令后立即保存 `$LASTEXITCODE` 并重新读回。

```bash
record_portal_check() {
  local label="$1" rc
  shift
  if "$@" >"$evidence/$label.log" 2>&1; then rc=0; else rc=$?; fi
  printf '%s\n' "$rc" >"$evidence/$label.exit"
  cat "$evidence/$label.exit"
  test "$(cat "$evidence/$label.exit")" = 0
}
record_portal_check g0 pnpm test:g0
```

记录提交、工具链、命令、时间、退出码、截图、数据摘要、失败原因及回退点。未提交的候选另附所有差异和新增文件摘要。禁止公开密钥、Cookie、预览签名、个人资料、原库及受理正文。缺日志、缺数值或超时标阻塞。自动检查、真实浏览器、真人、实体机和现场签核分列。

| 证据组 | 最低分母与通过条件 |
|---|---|
| 主题 | 4 种起步 × 4 套主题 × 2 语言 × 2 视口，共 64 张首屏。额外测缺图与长文 |
| 三站 | 3 站 × 首页、两重点内页、联系、菜单、空态 × 2 语言 × 2 视口，共 72 项。逐条增补实际路由及所有失败状态 |
| 动效 | 4 主题 × 关闭与三效果 × 2 视口，共 32 项。人工暂停、减少动态、无脚本另测 |
| 浏览器 | 固定 Chromium 1440×900、390×844，补 320、768、1280、1920、390 宽 200% 字号，关键流程再用 Firefox、WebKit 与实机，未测明示 |
| 性能 | 同机冷缓存、4 倍 CPU 降速、10/2 Mbps、100 ms 往返，每页 5 次报中位和最差。手机主图 ≤250 KiB，桌面 ≤450 KiB，单效果脚本 gzip ≤45 KiB。超标列明原因并复验 |

### 回退演练

停写合成实例，分别保存数据库、私有上传、旧公开上传及可信摘要。在新目录验证恢复，用新副本执行 upgrade_offline 和 quarantine_media，核验原表与文件。再以原程序读回同版旧副本，记录恢复耗时和差异。恢复失败保持旧副本不变，停止候选。既有脚本和人工流程见 `docs/v2/R1-OFFLINE-RECOVERY.md`。
