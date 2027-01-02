# 04 · DESIGN.md — 千屿多站管理平台设计系统规范

> **第一设计依据**：Google Material Design 3（色彩角色、排版阶梯、形状、状态层、动效）、Material Web 组件思想（导航、数据表、表单、对话框、菜单）、Material Symbols 图标体系、Google Fonts 字体排版；结合企业桌面专业后台高密度场景收紧，并在偏离处写明企业理由。

---

## 1. 视觉原则与禁令（Anti-Slop 红线）

1. **浅色专业工具基底**：纯色浅灰画布 `#F5F7FA` + 纯白面板 `#FFFFFF` + `1px` 精密边框 `#DDE3EA`。
2. **品牌色严格锁定（橙 + 深蓝，全站禁绿）**：
   - 深蓝 `#0B2D5B` 为唯一品牌主色（主按钮、激活导航指示条、复选/单选/开关激活、焦点环）；
   - 暖橙 `#E86A17` 为克制强调色（仅用于 Logo 点缀、草稿/待审/未归类/缺译/30 日到期预警徽标）；
   - 严禁大面积绿色或薄荷绿渐变作为主色、背景或选中底。
3. **四项绝对禁令**：禁止渐变背景、禁止装饰性毛玻璃、禁止 emoji 图标、禁止营销式大封面卡片墙。

---

## 2. Material Design 3 色彩角色映射表

所有前景色与背景色组合严格满足 WCAG 2.1 AA（正文 ≥ 4.5:1，大字与控件边界 ≥ 3:1）：

| M3 色彩角色（CSS Token） | 精确色值 | 语义职责 | 源码替换对象 |
|---|---|---|---|
| `--md-sys-color-primary` | `#0B2D5B` | 主按钮填充、激活导航指示条、开关/勾选激活态、键盘焦点环 | 替换 `studio.module.css` `#006d62`、`site-center.module.css` `#08765d`、`custom.scss` `#0052d9` |
| `--md-sys-color-on-primary` | `#FFFFFF` | 深蓝主按钮与容器内文字、图标 | — |
| `--md-sys-color-primary-container` | `#EDF2F8` | 侧栏选中行、表格激活行、分段控制器选中底 | 替换 `#e6f4f0` / `#edf8f4` / `#e1f4ed` |
| `--md-sys-color-on-primary-container` | `#0B2D5B` | 选中容器内文字与图标 | 替换 `#086950` / `#066b54` |
| `--md-sys-color-tertiary` | `#E86A17` | Logo 橙色点缀、草稿/待审/未归类/缺译/到期预警标识 | 收敛分散的 `#d97706` / `#d79927` / `#8d5716` |
| `--md-sys-color-tertiary-container` | `#FFF4EC` | 草稿徽标、待核提醒条、未归类预警浅底 | 替换 `#fff3df` / `#fff7e6` |
| `--md-sys-color-on-tertiary-container` | `#9A3D06` | 浅橙容器内高对比文字（对比度 ≥ 6.4:1） | — |
| `--md-sys-color-surface` | `#FFFFFF` | 主面板、顶栏、侧栏、数据表、对话框与抽屉基底 | 纯白零渐变 |
| `--md-sys-color-surface-container-low` | `#F5F7FA` | 全局页面底层画布 | 替换 `linear-gradient(158deg,#eaf5f1,...)` |
| `--md-sys-color-surface-container` | `#F8FAFC` | 表格表头行、只读代码/回执块、静态信息条 | 替换 `#f4f7f8` / `#f4f8f8` |
| `--md-sys-color-surface-container-high` | `#F1F5F9` | 禁用控件底色、中性状态徽标底色 | 替换 `#eef2f3` / `#dfeae8` |
| `--md-sys-color-on-surface` | `#0F1D2E` | 主标题、表格主列、正文（对比度 16.5:1） | 替换 `#142c30` / `#182e35` |
| `--md-sys-color-on-surface-variant` | `#475569` | 表头、次要说明、表单标签（对比度 7.5:1） | 替换 `#596d74` / `#52676f` |
| `--md-sys-color-outline` | `#CBD5E1` | 输入框、次按钮、下拉菜单边框 | 替换 `#8da3a9` / `#b8c9cd` |
| `--md-sys-color-outline-variant` | `#DDE3EA` | 面板外框、顶栏/侧栏分割线、表格行分割线 | 替换 `#dfe7e6` / `#e1e8e8` |
| `--md-sys-color-error` / `error-container` | `#B91C1C` / `#FEF2F2` | 校验报错、撤回/冻结/停用/解绑等危险操作 | 替换 `#a9232c` / `#ab4939` |
| `--md-sys-color-verified` / `verified-container` | `#1E4E68` / `#EFF6FA` | 已核验/已开放/许可有效等安全状态（冷青蓝，避开绿主色冲突） | 替换 `#26866d` / `#23745f` |

### 完整 CSS 令牌真源（`src/components/admin/builder/tokens.css`）

```css
:root {
  /* M3 Color Roles — Qianyu Enterprise Light (Navy + Orange) */
  --md-sys-color-primary: #0B2D5B;
  --md-sys-color-primary-hover: #082247;
  --md-sys-color-on-primary: #FFFFFF;
  --md-sys-color-primary-container: #EDF2F8;
  --md-sys-color-on-primary-container: #0B2D5B;

  --md-sys-color-tertiary: #E86A17;
  --md-sys-color-tertiary-container: #FFF4EC;
  --md-sys-color-on-tertiary-container: #9A3D06;

  --md-sys-color-surface: #FFFFFF;
  --md-sys-color-surface-container-low: #F5F7FA;
  --md-sys-color-surface-container: #F8FAFC;
  --md-sys-color-surface-container-high: #F1F5F9;

  --md-sys-color-on-surface: #0F1D2E;
  --md-sys-color-on-surface-variant: #475569;
  --md-sys-color-on-surface-muted: #64748B;

  --md-sys-color-outline: #CBD5E1;
  --md-sys-color-outline-variant: #DDE3EA;

  --md-sys-color-error: #B91C1C;
  --md-sys-color-error-container: #FEF2F2;
  --md-sys-color-verified: #1E4E68;
  --md-sys-color-verified-container: #EFF6FA;

  /* M3 State Layers */
  --md-sys-state-hover-opacity: 0.08;
  --md-sys-state-focus-opacity: 0.10;
  --md-sys-state-pressed-opacity: 0.10;

  /* Google Typography Stack (Self-hostable WOFF2) */
  --md-sys-typescale-font-sans: "Inter", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif;
  --md-sys-typescale-font-mono: "JetBrains Mono", "Roboto Mono", ui-monospace, Consolas, monospace;

  /* Enterprise Tightened M3 Shape Scale */
  --md-sys-shape-corner-xs: 4px;
  --md-sys-shape-corner-sm: 6px;
  --md-sys-shape-corner-md: 8px;
  --md-sys-shape-corner-lg: 12px;

  /* Enterprise Spacing (4px Grid) */
  --qy-space-1: 4px;
  --qy-space-2: 8px;
  --qy-space-3: 12px;
  --qy-space-4: 16px;
  --qy-space-5: 20px;
  --qy-space-6: 24px;

  /* Elevation (Overlays Only) */
  --md-sys-elevation-overlay: 0 8px 24px rgba(15, 29, 46, 0.12);

  /* M3 Motion */
  --md-sys-motion-easing-standard: cubic-bezier(0.2, 0, 0, 1);
  --md-sys-motion-duration-short: 150ms;
  --md-sys-motion-duration-medium: 220ms;
}
```

---

## 3. 排版阶梯、状态层、动效与 Material Symbols 规范

- **排版阶梯（全站启用 `font-variant-numeric: tabular-nums`）**：
  - `Headline Small`（页面 `<h1>`）：`20px / 28px`，`weight 600`，`letter-spacing: -0.01em`
  - `Title Medium`（面板 `<h2>` / 对话框标题）：`15px / 22px`，`weight 600`
  - `Title Small`（区块小标题 / 侧栏项）：`13px / 20px`，`weight 600`
  - `Body Medium`（表格正文 / 表单输入）：`13.5px / 20px`，`weight 400`
  - `Body Small`（辅文 / 时间戳 / 路径）：`12px / 18px`，`weight 400`
  - `Label Medium`（表头 / 状态标签 / 按钮）：`12px–13px / 18px`，`weight 500`
- **M3 状态层**：`Hover` 叠加 `8% currentColor`；`Focus` 为 `2px solid #0B2D5B` + `outline-offset: 2px` + `10%` 叠加；`Pressed` 叠加 `10%`；`Disabled` 容器 `12%`、文字边框 `38%` 语义映射且保持清晰可读。
- **动效**：标准曲线 `cubic-bezier(0.2, 0, 0, 1)`，微交互 `150ms`，抽屉与弹窗 `220ms`，`@media (prefers-reduced-motion: reduce)` 下归零。
- **Material Symbols 图标**：统一使用 **Material Symbols Outlined**（`FILL 0, wght 400, GRAD 0, opsz 20`），导航激活态切为 `FILL 1`；标准尺寸 `18–20px`（行内 `16px`），替换 `lucide-react` 杂乱描边粗细。

---

## 4. 偏离标准 M3 默认值的企业级理由

| 规范维度 | 标准 M3 默认值 | 千屿企业后台修正值 | 企业场景偏离理由 |
|---|---|---|---|
| **密度与控件高度** | 按钮 `40–48px`、输入框 `56px`、行高 `56–72px` | 桌面控件 `34–36px`、表头 `38px`、数据行 `48–54px`（触屏 `@media (pointer: coarse)` 自动扩回 `44px` 热区） | 多站运维、技术指标矩阵、权限审计需一屏横向/纵向扫描 10+ 条记录，移动端大留白会导致频繁翻页与视野断裂 |
| **圆角** | Full Pill 全圆按钮（`9999px`）、卡片 `12–16px`、对话框 `28px` | 按钮/输入 `6px`、面板 `8px`、对话框 `12px` | 全圆与超大圆角偏消费 App 娱乐感；精密工业多站后台需要与高密度网格对齐的克制几何感 |
| **FAB 悬浮按钮** | 页面右下角独立 FAB | **取消 FAB**，主动作固定在页头右侧唯一 `Primary` 按钮 | 右下角 FAB 易遮挡表格末行操作与分页器，破坏桌面端 F 型扫视动线 |
| **弹窗与抽屉** | 移动端常用全屏 Dialog / Bottom Sheet | 桌面统一使用 **右侧滑出抽屉（Side Sheet）** 或 **居中 `<dialog>`** | 来件办理、图片引用反查与权限详情需对照左侧列表上下文，减少视线跳变 |

---

## 5. 核心组件规范清单（10 类标准件）

1. **按钮（Button）**：高 `36px`，4 级严格区分——`Primary`（深蓝实心，每视图主区最多 1 个）、`Secondary`（白底 `#CBD5E1` 框）、`Ghost`（行内文字链）、`Danger`（红框红字，仅限撤回/冻结/停用/删除）。
2. **高密度数据表格（Data Table）**：表头 `38px`（`#F8FAFC`）、行高 `48–56px`、左对齐文字、右对齐数字与操作列、`1px solid #EEF2F6` 分割线；操作列最多露 3 个直达链，其余进 `⋯`。
3. **表单（Form）**：标签居上（`12px/500`）、输入框高 `36px`、只读浅灰底加锁、长表单 2 列栅格最大行宽 `680px`；显式提交并保留 `requestId` 幂等状态。
4. **筛选工具条（FilterBar）**：常驻列表面板顶部，固定顺序：`搜索框（240–280px）` + `2–3 个下拉筛选` + `布尔勾选（如仅看草稿）` + 靠右 `排序下拉` + 激活条件时显示 `清除筛选`。
5. **状态标签（Status Badge）**：高 `22px`、圆角 `4px`、`12px/500`；已发布中性灰 `#F1F5F9`、草稿/待审浅橙 `#FFF4EC` + `#E86A17`、已开放冷青蓝点、阻断/撤回浅红 `#FEF2F2`。
6. **模态对话框（Dialog）**：原生 `<dialog>`（保留 `ui.tsx` 焦点恢复与输入法 `Escape` 保护），`standard (520px)` / `wide (960px)` 两档，全站禁 `window.confirm()`。
7. **右侧抽屉（Side Sheet）**：宽 `480–600px`，承接工单详情、图片引用、版本快览，关闭后保留原列表滚动与筛选态。
8. **空状态（Empty State）**：精简文本无大插画，区分「筛选无匹配（附清除筛选）」与「本站未创建（附主动作或权限提示）」。
9. **加载状态（Loading State）**：初始列表与详情用等高浅灰骨架条，提交态按钮内显式动词（`正在保存…`）并锁定同组表单。
10. **错误与冲突状态（Error & Stale Recovery）**：字段校验红字紧贴下方；409 冲突或超时不清空本地输入，顶部固定条提供「比较最新版本」或「使用原编号重试」（直连 `ReleaseRequest.tsx` 与 `SiteLanguageFields.tsx`）。

---

## 6. 对现有代码库设计的批判与修正清单

1. **双壳样式覆盖导致品牌穿越**：`src/app/(payload)/custom.scss` 用 `body:has(.dashboard > .qy-workspace)` 遮罩原生壳，`workbench-actions.ts` 跳转 `/admin/collections/*` 即露「恒源蓝壳」 → 统一 `AdminBrand.tsx` 与 `custom.scss` 套用 `tokens.css`。
2. **薄荷绿渐变 + 彩虹图标 + 令牌自相矛盾**：`studio.module.css`（`#006d62`）与 `site-center.module.css` / `AccountAccess.module.css`（`#08765d`）令牌分裂，`workbench-home.module.css` 混用四色彩虹底 → 统一收口至单一 `tokens.css`，去渐变、去彩虹。
3. **12-31 绿色网关流程页与 `window.confirm()` 倒退**：`SiteCenter.tsx` 劫持主按钮跳证书、`IngressControls.tsx` 5 处 `window.confirm()` → 恢复 `0098caa` 多站筛选，重构 `IngressControls` 为标准双栏管理页 + `<Dialog>`。
4. **单站 55+ 平级动作与冗长免责说教**：`workbench-actions.ts` 入口扁平膨胀、`SiteManagement.tsx` 侧栏塞杂烩按钮 → 收拢为左侧 5 组导航 + 底部折叠「高级运维工具」，精简冗余免责文案同时保留全部安全确认契约。

---

## 7. 7 个强约束共享 UI 原语架构（`src/components/admin/ui/`）

为彻底终结旧代码中每个业务模块复制一套 `.module.css`（`studio.module.css`、`site-center.module.css`、`management.module.css`、`certificate.module.css`、`news-desk.module.css`、`intake-desk.module.css`、`documents.module.css`、`channels.module.css`）导致的样式漂移与 60% 以上冗余 CSS，全后台统一收口至 `src/components/admin/ui/` 下的 7 个共享原语（完整可用代码已附在 `starter-code/src/components/admin/ui/`）：

| 原语组件 | 职责边界 | 替代的旧分散样式 |
|---|---|---|
| `<WorkspaceShell>` | 全局 4 域顶栏 / 单站 56px 顶栏 + 216px 五分组侧栏 + 底部折叠「高级运维工具」+ `Ctrl/Cmd+S` & `Esc` 快捷键 | `StudioHeader.tsx`、`studio-header.module.css`、各页自定义外框 |
| `<PageHeader>` | 统一页标题（`20px/600`）、计数徽标、右侧最多 1 个深蓝 Primary 主按钮 + 次级按钮组、可选子页签槽位 | 各 `*Management.tsx` 头部样式 |
| `<FilterBar>` | 常驻列表顶部：搜索框（`240–280px`）+ 下拉筛选 + 布尔勾选 + 右侧排序 + 激活时自动展示「清除筛选」 | `site-center.module.css`、`news-desk.module.css`、各列表筛选条 |
| `<DataTable>` | 表头 `38px`（`#F8FAFC`）、行高 `48–56px`、左文右数、等宽数字、最多 3 个直达行操作 + `⋯` 菜单、空态与骨架态 | 各业务页手写 `<table>` |
| `<MasterDetail>` | 媒体库 / 询盘收件 / 模板库 / 权限页 / 导航冲突合并统一使用的左右主从分栏容器与响应式折叠规则 | `intake-desk.module.css`、`AccountAccess.module.css`、`documents.module.css` |
| `<StatusBadge>` | 统一语义状态与审核角色化状态（`neutral` / `verified` 冷青蓝 / `draft` 暖橙 / `danger` 红；审核态细分 `我提交 · 待核`、`退回 · 待我改`、`待我核对`） | 各模块散落的 20+ 种自定义状态圆角标签 |
| `<RecoveryBanner>` | **唯一冲突与幂等重试提示条**：统一承接 409 版本冲突、网络超时与未确认发布回执（`requestId` 幂等重试），彻底消灭旧代码中“原请求重试 / 用原编号重试 / 原编号重试 / 核对原请求”四套分裂话术 | `ReleaseRequest.tsx`、`SiteLanguageFields.tsx`、各页零散报错条 |

---

## 8. `<RecoveryBanner>` 统一话术与按钮标准

- **场景 A（409 版本冲突）**：
  - 标题与说明：`版本冲突 (409)：站点草稿已由他人更新至 v{latest}，你的本地修改已完整保留，请先完成冲突核对再保存。`
  - 固定按钮：`比较最新版本`（主/次动作）+ `放弃本地输入并重载`（次动作，需确认）。
- **场景 B（请求超时 / 网络中断，保留 `requestId`）**：
  - 标题与说明：`请求结果尚未确认（编号 {requestId}）：为避免重复提交，请勿刷新页面或重新填写。`
  - 固定按钮：`用原编号重试`（主动作）+ `查看请求状态`（可选次动作）。
- **严格零绿校验红线**：所有“已核验 / 已开放 / 通道正常 / 预检通过”状态点与徽标必须使用 `--md-sys-color-verified`（`#1E4E68`）与 `--md-sys-color-verified-container`（`#EFF6FA`），严禁出现绿色圆点或绿色填充块。
