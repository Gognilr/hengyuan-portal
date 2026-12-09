# 恒源多站门户平台 v2（Payload CMS 3 + Next.js 15）

> **说明**：旧版 WordPress 架构（P01–P11 已验收基线）已完整归档至独立分支 `archive/wp-baseline` 与标签 `archive/wp-baseline-20261207`，与本分支 `v2-platform` 彻底隔离。

## 核心特点

- **唯一统一后台（`/admin`）**：基于开源 **Payload CMS 3**（全简体中文界面），登录一个后台即可创建、管理所有公司网站、产品库、新闻公告、媒体资产与客户询价。
- **零代码建新公司站**：在「公司网站（多租户）」中点新建，选择**视觉主题皮肤**（深色工业科技风 / 浅色极简大厂风 / 稳重集团商务风）、配置品牌主色并拖拽拼装首页区块，保存后即刻生效。
- **现代高颜值前端**：基于 **Next.js 15 + Tailwind CSS v4**，一套区块组件自动适配三套主题皮肤，支持多牌号参数即时切换与在线询价入库。

## V2 工具链与验证

使用 Node.js **24.22.3**、pnpm **11.25.0**。依赖统一以提交的锁文件为准；安装只批准锁内 `esbuild`、`sharp` 的安装脚本。

```text
pnpm install --frozen-lockfile
pnpm test:g0
```

G0 自行创建、核对并清理临时测试库，依次验证：生产空库、拒绝危险播种、合成双站、旧开发库只读兼容、生成路由类型和 TypeScript、生产构建、真实双站中文和英文 HTTP 页面。缺少任何一项不会显示通过。测试不需要本机原有数据库、网站资料或默认登录密码。

### 本地演示（PowerShell）

```powershell
$demo = Join-Path $PWD.Path ('.demo/' + [guid]::NewGuid())
New-Item -ItemType Directory -Force $demo | Out-Null
$env:NODE_ENV = 'development'
$env:PORTAL_PROFILE = 'demo'
$env:PORTAL_DEMO_DIR = $demo
$env:DATABASE_URI = ([System.Uri]::new((Join-Path $demo 'hengyuan-demo.sqlite'))).AbsoluteUri
$env:PAYLOAD_SECRET = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:PORTAL_DEMO_ADMIN_PASSWORD = node -p "require('node:crypto').randomBytes(24).toString('hex')"
pnpm seed:demo
pnpm dev
```

- 演示后台仍是 `http://127.0.0.1:3000/admin`，账号为 `g0-admin@example.invalid`，密码为上一步生成的环境变量。两个合成公开站是 `/sites/g0-carbon` 和 `/sites/g0-materials`。本命令不灌入原企业资料。
- 重跑演示请选择新目录。已存在的目标库（包括空文件）或 SQLite 残留日志都拒绝写入，不提供覆盖开关。先确认目录属于演示，再按自己的保留策略清理。
- `.env.example` 仅说明配置，不含有效密钥。Next 可以读不提交的本机 `.env.local`；CLI 可用 `node --env-file=.env.local --import tsx 脚本路径` 明确加载，不再读取仓库默认值。

### 生产空库准备

先在部署环境显式配置唯一的 `PAYLOAD_SECRET`、本机 SQLite `DATABASE_URI`、正式 `NEXT_PUBLIC_APP_URL`。设置 `PORTAL_PROFILE=production` 和 `NODE_ENV=production`，创建仅部署账号可写的父目录，然后对**从未存在的**数据库路径运行 `pnpm db:init`。该命令只建查验过的迁移结构，不创建用户、不植入样品。生产运行不自动推送数据库结构；先在隔离环境做准备和验收，再开访问。

现有库不重复执行 `db:init`，也不从演示迁入真实数据。G0 验证同版本旧开发推送模式生成的隔离库能保持原记录，不能代替对历史数据、现有版本和备份恢复的迁移评审。
