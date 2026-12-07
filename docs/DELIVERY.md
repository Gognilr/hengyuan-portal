# 恒源多站门户 · 个人项目交付与运维手册

> 交付基线：2026-12-07 · P01–P11 全部验收通过 · 面向接手开发者的独立复核与本地运维说明  
> 关联文档：[开发清单](LIST.md) · [开发计划](PLAN.md) · [公共模块目录](05-modules.md) · [验收定义与结果](10-verification.md) · [P11 集成回归记录](development/P11.md)

---

## 1. 交付范围与实测基线

本项目为个人本地测试与交付版本，采用「**单一共享应用镜像 + 分站配置/数据库/公开卷/私密卷严格隔离**」架构，支持碳材（`hytcl`）、集团主站（`hyshjt`）、瑞来新材（`sdrlxc`）与旁站隔离验证实例（`verify`）同制品运行。真实域名切换、现网数据迁移与商务酒店事务按计划不列入本交付。

### 1.1 实测环境与依赖锁（P11 干净环境）

| 组件 | 实测版本 / 摘要 |
| --- | --- |
| 宿主环境 | Windows 10/11 (`win32 10.0.26200 x64`), Intel Core i5-13400 (16 核), 31.7 GB RAM |
| Docker / Compose | Docker Engine `29.9.3` / Compose `5.7.0` |
| WordPress / PHP | WordPress `7.1.5`（Bedrock `app/`） / PHP `8.3.37` |
| MariaDB / Nginx | MariaDB `11.8.10` / Nginx `1.28.3` |
| Composer / 依赖锁 | Composer `2.11.3` / `app/composer.lock` SHA-256: `98d0fdf62ae6a47d5469a3f05a6bd4fff8a2ac8a25a32f5fcbe6922947e67496` |
| 共享插件 / 双语插件 | `group-core` `0.4.0` / `wp-plugin/polylang` `3.9.2`（已登记 `modules.registry.json` 白名单） |
| 浏览器 / 自动化 | Microsoft Edge `158.0.4370.45`（headless） / `playwright-core@1.65.2` / Node `v24.14.1` |

---

## 2. 干净环境安装、启动与清理

### 2.1 前置条件

- Docker Desktop（Linux 容器模式）
- Git Bash（Windows）或 Bash（Linux/macOS）
- Python 3.11+、Node.js 20+（仅运行端到端回归脚本时需要）

### 2.2 参数化启动三站与旁站

所有端口与 Compose 项目名均通过环境变量参数化，避免与其他本机实例冲突：

```powershell
# PowerShell（从仓库根目录执行）
$env:COMPOSE_PROJECT_NAME = 'hengyuan-local'
$env:HYTCL_PORT   = '18081'
$env:VERIFY_PORT  = '18082'
$env:HYSHJT_PORT  = '18083'
$env:SDRLXC_PORT  = '18084'
$env:MAILPIT_PORT = '18025'

# 构建镜像、拉起容器并初始化全部四站（可重复执行，保留已有编辑内容）
& 'C:/Program Files/Git/bin/bash.exe' ops/up.sh

# 连通性冒烟检查（四站首页、登录页、编辑器脚本 + Mailpit）
& 'C:/Program Files/Git/bin/bash.exe' ops/verify.sh
```

默认本地登录地址与管理员账号（仅用于本机虚构测试）：
- 碳材站：`http://127.0.0.1:18081/wp/wp-login.php`
- 集团站：`http://127.0.0.1:18083/wp/wp-login.php`
- 瑞来站：`http://127.0.0.1:18084/wp/wp-login.php`
- 邮件捕获器 Mailpit：`http://127.0.0.1:18025/`
- 默认本地管理员：`p01-local-admin` / `p01-local-only-password`（可通过环境变量覆盖）

### 2.3 灌入虚构演示样本（可选）

```powershell
# 碳材双牌号/零值/缺值/PDF 演示样本
docker cp tests/fixtures/p06-carbon.php "$($env:COMPOSE_PROJECT_NAME)-php-hytcl-1:/tmp/p06-carbon.php"
docker exec --user www-data "$($env:COMPOSE_PROJECT_NAME)-php-hytcl-1" wp eval-file /tmp/p06-carbon.php

# 集团与瑞来展示样本（产业单位、期刊、责任报告、双产业链、有效/过期报价、资料）
foreach ($s in @('hyshjt','sdrlxc')) {
  docker cp tests/fixtures/p08-multisite.php "$($env:COMPOSE_PROJECT_NAME)-php-$s-1:/tmp/p08-multisite.php"
  docker exec --user www-data "$($env:COMPOSE_PROJECT_NAME)-php-$s-1" wp eval-file /tmp/p08-multisite.php $s "http://127.0.0.1:$($env:HYTCL_PORT)"
}
```

### 2.4 停止与彻底清理

```powershell
# 停止并移除容器、网络与匿名/命名卷
& 'C:/Program Files/Git/bin/bash.exe' ops/down.sh -v --remove-orphans
```

---

## 3. 日常编辑、审核与内容运维

1. **角色与本站栏目分权**：
   - 管理员在「用户 → 编辑用户 → 本站内容栏目 / 线索处理类别」按站勾选授权范围，跨站互不继承。
   - **普通编辑（`hg_editor`）**：可直接发布/修订普通新闻、编辑材料草稿；招采、公示与人工报价只能提交待审，修改已发布重要内容须经「修订工作台（`admin.php?page=hg-revise`）」，新版获批前公众持续读取旧版不可变快照。
   - **审核人员（`hg_dept_publisher`）**：在「待审队列（`admin.php?page=hg-review`）」执行批准立即发布、批准定时发布（`Asia/Shanghai`）、退回修改（必填原因）或撤回；系统在服务端强制禁止自审（`hg_self_review_forbidden`）。
   - **线索处理者（`hg_lead_handler`）**：在「线索队列（`admin.php?page=hg-leads`）」按授权类别（`inquiry`/`complaint`/`application`）查看、更新状态、重试通知与清理私密附件；所有私密附件存储在 `/srv/private/leads/`，严禁进入公开 `uploads`。
2. **双语与缺译管理（Polylang 3.9.2）**：
   - 后台列表自带中/英文语言列与缺译补录入口；未翻译条目访问英文切换时，主题自动展示缺译提示并引导返回源语言原页或英文目录。
3. **内容治理与审计**：
   - 后台「工具 → 内容审计（`tools.php?page=hg-audit`）」记录发布状态变更、修订恢复、审核退回/撤回、线索读取/下载/拒绝与模块开关变动。
   - 后台「内容治理」支持一键扫描断链并定位到源条目 ID 与编辑链接；公开访问按日聚合至 `wp_group_daily_views`（无任何访客身份字段）。
4. **模块启停**：
   - 在「集团设置（`admin.php?page=group-settings`）」开关 `M01–M17`；停用模块立即隐藏导航/区块并使对应公开路由返回 404，重新启用后原有数据库内容完整保留。

---

## 4. 测试导入与重跑操作

1. **生成标准导入包**（可选，将源数据整理为 JSONL + `assets/`）：
   ```powershell
   python migration/build_package.py --help
   ```
2. **预检（默认 `dry-run`，严格零写入）**：
   ```powershell
   docker cp tests/fixtures/p04-import "$($env:COMPOSE_PROJECT_NAME)-php-hytcl-1:/tmp/import-pkg"
   docker exec --user www-data "$($env:COMPOSE_PROJECT_NAME)-php-hytcl-1" wp group import /tmp/import-pkg
   ```
3. **正式提交与幂等重跑**：
   ```powershell
   docker exec --user www-data "$($env:COMPOSE_PROJECT_NAME)-php-hytcl-1" wp group import /tmp/import-pkg --commit
   ```
   - 唯一键为 `(source, entity_type, source_id, lang)`，重跑未变更条目新增为 `0`；仅修改规格字段自动触发更新并保留既有发布状态；中英文译文通过 `I18n` 适配层自动写入 Polylang 配对。
   - 传入未登记受管字段、附件缺失或写库失败均输出详细 JSON 报告并返回非零退出码；本地与来源双改冲突默认保留本地版本并标记 `conflict`。
   - 导入记录携带的 `old_path` 在发布后自动通过 `template_redirect` 返回 HTTP 301 重定向至新路径。

---

## 5. 备份、独立恢复、版本升级与回退

### 5.1 单站备份与校验

```powershell
$bash = 'C:/Program Files/Git/bin/bash.exe'
$bundle = Join-Path $env:TEMP 'hy-backup-hytcl'
& $bash ops/backup.sh hytcl --project $env:COMPOSE_PROJECT_NAME --out $bundle
# 校验四份制品（db.sql、public.tar.gz、private.tar.gz、manifest.json）
& $bash -lc "cd '$($bundle -replace '\\','/')' && sha256sum -c SHA256SUMS"
```

### 5.2 独立新实例恢复（默认不覆盖原站）

```powershell
& $bash ops/restore.sh $bundle
```

恢复脚本自动校验 `SHA256SUMS` 与镜像摘要，创建全新独立 Compose 项目（`hengyuan-restore-<site>-<hex>`）、独立数据库与两卷，并重写回环端口 URL，完成后输出 `project=`、`compose=` 与 `restored=http://127.0.0.1:<port>`。演练结束后清理恢复实例：

```powershell
docker compose -p <restore_project> -f <compose.json路径> down -v --remove-orphans
```

### 5.3 单站应用版本升级与回退

1. **升级前必做**：先对该站执行 `ops/backup.sh` 留存已校验备份包。
2. **单站升级**（仅切换目标站镜像，旁站零停机）：
   ```powershell
   # 通过 override 文件指定试点站新镜像标签
   docker compose -p $env:COMPOSE_PROJECT_NAME --project-directory deploy `
     -f deploy/docker-compose.yml -f upgrade-hytcl.yml up -d --no-deps php-hytcl
   # 平滑重载 Nginx 以立即解析新 PHP 容器 IP（不中断旁站连接）
   docker exec "$($env:COMPOSE_PROJECT_NAME)-nginx-1" nginx -s reload
   ```
3. **单站回退**：
   - **纯代码 / 兼容结构变更**：切回原 `deploy/docker-compose.yml` 强制重建试点容器并平滑重载 Nginx（P11 实测回退耗时 **11.82 秒**）：
     ```powershell
     docker compose -p $env:COMPOSE_PROJECT_NAME --project-directory deploy `
       -f deploy/docker-compose.yml up -d --no-deps --force-recreate php-hytcl
     docker exec "$($env:COMPOSE_PROJECT_NAME)-nginx-1" nginx -s reload
     ```
   - **不可逆数据库结构或数据迁移**：严禁仅回退镜像，必须使用升级前 `ops/backup.sh` 生成的校验备份包通过 `ops/restore.sh` 恢复至独立实例核验后再切流。

### 5.4 P11 实测 RPO / RTO 与升级回退记录

| 指标 / 演练项 | 实测结果 |
| --- | --- |
| 逻辑备份耗时（`hytcl`） | **1.80 秒**（`db.sql` + `public.tar.gz` + `private.tar.gz` + `manifest.json` 全部通过 SHA-256 校验） |
| 实测 RPO | 静默业务写入窗口下单站 InnoDB 一致性导出 + 两卷归档 **RPO = 0**；持续写入场景下 RPO 上限等于定时备份周期 |
| 实测 RTO | **145.70 秒**（含全新 MariaDB 冷初始化、库表与两卷还原、URL 重写及 Nginx 就绪，恢复后页面/两卷 SHA-256 逐字节吻合且表单回执可用） |
| 单站升级（`0.4.0` → `0.4.1-p11upgrade`） | 耗时 **15.02 秒**，旁站 `hyshjt`/`sdrlxc` 容器 ID 与版本均未变、持续 HTTP 200 |
| 单站回退（`0.4.1-p11upgrade` → `0.4.0`） | 耗时 **11.82 秒**，镜像摘要恢复为基线 `sha256:7f3f3b9aa912...`，数据与页面完好 |

---

## 6. 新站接入与多站只读巡检

### 6.1 参数化创建空白新站（目标 ≤30 分钟，P08 实测 76.12 秒）

```powershell
# 自动生成 sites/<site>/site.yaml、home.json、Nginx 配置、建库 SQL 与 Compose 扩展并在线开通
python ops/new-site.py --site demo01 --name "恒源测试新站" --brand "#2A4B7C" --port 18089 --project $env:COMPOSE_PROJECT_NAME --provision

# 清理演示新站（恢复配置与容器）
python ops/new-site.py --site demo01 --project $env:COMPOSE_PROJECT_NAME --cleanup
```

### 6.2 多站只读巡检

```powershell
# 纯只读汇总三站容器状态、版本/镜像摘要、启用模块、HTTP 健康与最近备份校验结果
& 'C:/Program Files/Git/bin/bash.exe' ops/status.sh --project $env:COMPOSE_PROJECT_NAME `
  --port hytcl=18081 --port hyshjt=18083 --port sdrlxc=18084
```

巡检脚本退出后三站前端访问不受任何影响。

---

## 7. 统一参数化回归入口与素材来源

### 7.1 统一回归命令

所有专项脚本均已参数化（不写死端口与 Compose 项目名），可通过统一入口 `tests/run_regression.py`（或 `ops/regression.sh`）按需调度任意套件组合：

```powershell
# 完整干净环境一键建站 → 静态检查 → 四站冒烟 → P04 导入重跑 → P11 交付演练与性能测量 → 自动清理
python -u tests/run_regression.py `
  --project hengyuan-p11-replay `
  --hytcl-port 18951 --verify-port 18952 --hyshjt-port 18953 --sdrlxc-port 18954 --mailpit-port 18927 `
  --evidence-dir docs/evidence/P11 `
  --up --down `
  --suites static,smoke,p04,p11
```

可选 `--suites` 列表：`static`, `smoke`, `p01`, `p04`, `p05`, `p06`, `p07`, `p08`, `p09`, `p10`, `p11`。

### 7.2 虚构样本与素材来源

- **业务夹具**：`tests/fixtures/` 目录下全部文本、产品牌号、价格、联系信息、PDF 与 PNG 均为本项目程序化生成的虚构测试样本，不含真实企业敏感数据。
- **全景素材**：`packages/group-theme/assets/panorama/{scene-aromatics-zone.png,scene-control-loading.png,floorplan-ruilai.svg}` 为本项目自研生成的虚构园区等距圆柱图与平面导览矢量图，100% 本地自托管，无第三方版权或外链依赖。

---

## 8. 完整覆盖矩阵（M01–M17 & V01–V12）

### 8.1 公共模块覆盖矩阵（M01–M17）

| ID／模块 | 主用站 | 核心实现文件 | 验收阶段 | 状态 |
| --- | --- | --- | --- | --- |
| M01 企业形象 | 三站 | `class-blocks.php` (`hero`/`company-profile`), `front-page.php`, `site.js` (证书灯箱) | P06/P08/P11 | 已通过 |
| M02 新闻媒体 | 三站 | `class-post-types.php` (`hg_news`), `class-blocks.php` (`journal-shelf`), `single-hg_news.php` (PDF 翻页) | P03/P08/P11 | 已通过 |
| M03 产品 | 碳材、瑞来 | `class-materials.php`, `archive-hg_product.php`, `single-hg_product.php`, `material-editor.js` | P03/P06/P11 | 已通过 |
| M04 应用与产业链 | 碳材、瑞来 | `class-post-types.php` (`hg_application`), `class-blocks.php` (`value-chain`), `single-hg_application.php` | P06/P08/P11 | 已通过 |
| M05 研发 | 碳材、瑞来 | `class-post-types.php` (`hg_research`), `class-blocks.php` (`tech-feature`), `single-hg_research.php` | P06/P08/P11 | 已通过 |
| M06 集团产业与国际 | 集团 | `class-post-types.php` (`hg_unit`), `class-blocks.php` (`units`/`international-news`), `single-hg_unit.php` | P08/P11 | 已通过 |
| M07 招采 | 碳材 | `class-post-types.php` (`hg_procurement`), `class-editorial.php`, `class-expiry.php`, `single-hg_procurement.php` | P07 | 已通过 |
| M08 销售与价格 | 瑞来、碳材 | `class-prices.php`, `class-blocks.php` (`price-board`), `single-hg_product.php` | P07/P08/P11 | 已通过 |
| M09 公示披露 | 三站 | `class-post-types.php` (`hg_disclosure`), `class-editorial.php`, `single-hg_disclosure.php` | P07 | 已通过 |
| M10 社会责任 | 集团为主 | `class-post-types.php` (`hg_responsibility`), `class-blocks.php` (`responsibility-list`), `single-hg_responsibility.php` | P08/P11 | 已通过 |
| M11 联系与在线服务 | 三站 | `class-leads.php`, `assets/lead-form.js`, `page-contact.php`, `deploy/nginx/00-cache.conf` | P05/P11 | 已通过 |
| M12 招聘 | 瑞来、集团 | `class-post-types.php` (`hg_job`), `class-leads.php`, `class-expiry.php`, `single-hg_job.php` | P05/P08 | 已通过 |
| M13 全景 | 瑞来（可跨站） | `class-panorama.php`, `page-panorama.php`, `assets/panorama.{js,css}`, `assets/panorama/*` | P09 | 已通过 |
| M14 资料与链接 | 三站 | `page-downloads.php`, `class-blocks.php` (`links`), `sites/*/site.yaml` | P06/P08/P11 | 已通过 |
| M15 国际化 | 三站 | `wp-plugin/polylang` 3.9.2, `class-i18n.php`, `class-import.php`, 主题缺译提示 | P01/P10/P11 | 已通过 |
| M16 搜索与传播 | 三站 | `class-seo.php`, `class-governance.php`, `search.php`, `site.js` (字号缩放) | P10/P11 | 已通过 |
| M17 内容治理 | 三站 | `class-roles.php`, `class-editorial.php`, `class-audit-log.php`, `class-governance.php` | P03/P07/P10 | 已通过 |

### 8.2 验收用例覆盖矩阵（V01–V12）

| 用例 | 覆盖阶段 | 自动化回归脚本 | 实测结论 | 受控证据目录 |
| --- | --- | --- | --- | --- |
| V01 建站与隔离 | P01 / P08 / P11 | `tests/p01_isolation.py`, `tests/p08_multisite_modules.cjs`, `tests/p11_integration_delivery.cjs` | 已通过（新站实测 76.12s） | `docs/evidence/P08/`, `P11/`（P01 说明见 `P01/README.md`） |
| V02 首页与双端 | P06 / P11 | `tests/p06_carbon.cjs`, `tests/p11_integration_delivery.cjs` | 已通过（1440–360px 零溢出、无 JS 可用） | `docs/evidence/P06/`, `P11/` |
| V03 找材料 | P06 / P11 | `tests/p06_carbon.cjs` | 已通过（0/null/无图/无匹配/返回保留筛选） | `docs/evidence/P06/` |
| V04 重要内容 | P07 | `tests/p07_editorial_prices.cjs` | 已通过（双人复核、不可变快照、人工价格边界） | `docs/evidence/P07/` |
| V05 表单与通知 | P05 / P11 | `tests/p05_leads.cjs`, `tests/p11_integration_delivery.cjs` | 已通过（唯一约束、缓存页双访客、Mailpit 重试） | `docs/evidence/P05/`, `P11/` |
| V06 私密信息 | P05 | `tests/p05_leads.cjs` | 已通过（私密卷直写、分权鉴权、撤权与清理审计） | `docs/evidence/P05/` |
| V07 编辑与并发 | P03 / P07 | `tests/p03_browser.cjs`, `tests/p07_editorial_prices.cjs` | 已通过（手机发新闻、修订恢复、409 并发冲突、撤回） | `docs/evidence/P07/`（P03 说明见 `P03/README.md`） |
| V08 语言与传播 | P10 / P11 | `tests/p10_bilingual_governance.cjs`, `tests/p04_import.cjs` | 已通过（Polylang 配对、缺译提示、hreflang、断链、日统计） | `docs/evidence/P10/`, `P11/` |
| V09 可读性与体验 | P06 / P10 / P11 | `tests/p06_carbon.cjs`, `tests/p10_bilingual_governance.cjs`, `tests/p11_integration_delivery.cjs` | 已通过（键盘焦点 `#1466B8`、减少动态、字号缩放、60 组性能采样） | `docs/evidence/P06/`, `P10/`, `P11/` |
| V10 导入与重跑 | P04 / P11 | `tests/p04_import.cjs` | 已通过（12/12 全绿，含 Polylang 译文配对与双改冲突） | `docs/evidence/P04/`, `P11/p04-sub/` |
| V11 三站与全部模块 | P08 / P09 / P11 | `tests/p08_multisite_modules.cjs`, `tests/p09_panorama_fleet.cjs`, `tests/p11_integration_delivery.cjs` | 已通过（三站独立主路径、全景双场景与降级、模块启停保数据） | `docs/evidence/P08/`, `P09/`, `P11/` |
| V12 备份与版本 | P02 / P09 / P11 | `tests/p02_recovery.py`, `tests/p09_panorama_fleet.cjs`, `tests/p11_integration_delivery.cjs` | 已通过（RPO=0、RTO=145.70s、单站升级回退、只读巡检） | `docs/evidence/P09/`, `P11/`（P02 说明见 `P02/README.md`） |

---

## 9. 已批准的后置项、未测项与已知观察项

### 9.1 已批准的后置项（见《评审修订记录-2026-12-02》与 `PLAN.md`）

1. **线索加密存储与独立 outbox 调度**：已在 `class-leads.php` 预留通知任务表与重试接口；应用层字段加密与独立队列消费者按修订后置。
2. **模块注册表「活动依赖硬拦截」**：按建设方案 5.1 修订不再实现硬拦截，保持轻量登记并在停用时输出具体依赖提示。
3. **MainWP 多站管理面**：按 `PLAN.md` 不纳入本计划，改由纯只读巡检脚本 `ops/fleet-status.py` / `ops/status.sh` 覆盖多站状态汇总。
4. **注**：原批准可后置的「导入器本地与来源双改冲突检测」已在 P04 提前完整实现并通过回归（`08_dual_edit_conflict_preserves_local`）。

### 9.2 未测项（超出个人本地环境边界）

- **真实微信客户端分享卡片渲染**：已验证页面输出完整 `og:title` / `og:description` / `og:image` 与 `twitter:*` 元数据；真实微信 App 抓取效果需公网域名与 HTTPS 环境单独验证。
- **真实公网与现网域名切换 / 子域名策略**：`en.hytcl.cn` / `ensdrlxc` 子域名与 `/en/` 路径取舍留待正式迁移阶段决策；旧路径 301 映射机制已就绪。
- **真实用户第 75 百分位（P75）字段性能（RUM / INP）**：P11 性能报告为固定本地虚构数据与本机回环实验室测量，不能等同真实外网用户的 P75 字段指标。
- **持续高并发写入下的在线快照 RPO**：本地使用 InnoDB 事务逻辑导出 + 两卷顺序归档；生产级持续写入时间点恢复需依赖数据库 binlog 与存储卷快照。

### 9.3 已知观察项（供后续优化）

- **产品查找页（`/products/`）390px 手机端冷缓存 CLS**：P11 性能测量显示三站首页与产品详情页在桌面/手机冷热缓存下 CLS 均为 `0`，但 `/products/` 在 390px 手机端冷缓存下中位数 `CLS = 0.5692`（原因为 `site.js` 在移动端渲染后自动折叠 `<details class="finder-drawer" open>` 抽屉）。如需进一步压低移动端查找页 CLS，建议改为桌面端由 CSS/JS 展开而服务端默认不带 `open` 属性。
- **历史 P01–P03 原始临时文件**：P01–P03 验收时写入 `%TEMP%` 的原始日志与截图已由系统清理（核查时仅余空目录）；对应核心能力（多站隔离、备份恢复、角色与修订）均已在 P07/P08/P11 重新验收并将受控证据存入 `docs/evidence/`。
