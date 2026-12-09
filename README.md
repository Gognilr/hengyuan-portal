# 恒源多站门户平台 v2（Payload CMS 3 + Next.js 15）

> **说明**：旧版 WordPress 架构（P01–P11 已验收基线）已完整归档至独立分支 `archive/wp-baseline` 与标签 `archive/wp-baseline-20261207`，与本分支 `v2-platform` 彻底隔离。

## 核心特点

- **唯一统一后台（`/admin`）**：基于开源 **Payload CMS 3**（全简体中文界面），登录一个后台即可创建、管理所有公司网站、产品库、新闻公告、媒体资产与客户询价。
- **零代码建新公司站**：在「公司网站（多租户）」中点新建，选择**视觉主题皮肤**（深色工业科技风 / 浅色极简大厂风 / 稳重集团商务风）、配置品牌主色并拖拽拼装首页区块，保存后即刻生效。
- **现代高颜值前端**：基于 **Next.js 15 + Tailwind CSS v4**，一套区块组件自动适配三套主题皮肤，支持多牌号参数即时切换与在线询价入库。

## 快速启动

```powershell
pnpm install
pnpm run seed
pnpm run dev
```

- 平台总览门户：http://127.0.0.1:3000/
- 统一管理后台：http://127.0.0.1:3000/admin （默认测试账号：`admin@hengyuan.local` / `Hengyuan2026!`）
- 示范公司官网：
  - 恒源碳材（深色工业科技风）：http://127.0.0.1:3000/sites/hytcl
  - 恒源集团（浅色极简大厂风）：http://127.0.0.1:3000/sites/hyshjt
  - 瑞来新材（稳重集团商务风）：http://127.0.0.1:3000/sites/sdrlxc
