# hengyuan-portal · 恒源集团多站门户（本地测试项目）

> **项目状态（2026-12-07）**：P01–P11 全部验收通过，个人本地测试项目交付完成。  
> 快速入口：[交付与运维手册](docs/DELIVERY.md) · [开发清单](docs/LIST.md) · [整体计划](docs/PLAN.md) · [验收定义与结果](docs/10-verification.md) · [设计规范入口](DESIGN.md)

## 项目概览

本项目以 **Roots Bedrock + WordPress 7.1.5 + PHP 8.3 + MariaDB 11 + Nginx 1.28 + Docker Compose** 构建多站共享代码、独立数据与上传卷隔离的门户基线，覆盖三站（碳材 `hytcl` / 集团 `hyshjt` / 瑞来 `sdrlxc`）及隔离验证站（`verify`），并内置全部 17 个公共模块（`M01–M17`）、Polylang 3.9.2 双语适配、幂等数据导入、私密线索表单、双人审核与不可变快照、人工报价、自托管全景与只读多站巡检。

## 快速启动与回归

```powershell
# 1. 参数化启动四站并初始化（可重复执行，保留已有编辑内容）
$env:COMPOSE_PROJECT_NAME = 'hengyuan-local'
$env:HYTCL_PORT='18081'; $env:VERIFY_PORT='18082'; $env:HYSHJT_PORT='18083'; $env:SDRLXC_PORT='18084'; $env:MAILPIT_PORT='18025'
& 'C:/Program Files/Git/bin/bash.exe' ops/up.sh
& 'C:/Program Files/Git/bin/bash.exe' ops/verify.sh

# 2. 多站只读巡检
& 'C:/Program Files/Git/bin/bash.exe' ops/status.sh --project $env:COMPOSE_PROJECT_NAME --port hytcl=18081 --port hyshjt=18083 --port sdrlxc=18084

# 3. 统一参数化集成回归（自动建站、测试并清理）
python -u tests/run_regression.py --project hengyuan-reg --hytcl-port 18951 --verify-port 18952 --hyshjt-port 18953 --sdrlxc-port 18954 --mailpit-port 18927 --up --down --suites static,smoke,p04,p11

# 4. 停止并清理本地环境
& 'C:/Program Files/Git/bin/bash.exe' ops/down.sh -v --remove-orphans
```

完整的安装、编辑运维、导入重跑、备份独立恢复（含实测 RPO/RTO）、单站升级与回退、新站接入以及 M01–M17 / V01–V12 覆盖矩阵，请阅读 **[docs/DELIVERY.md](docs/DELIVERY.md)**。

## 关键目录

- `app/`：Bedrock 应用骨架与锁定的 `composer.lock`（WordPress `7.1.5`、`wp-plugin/polylang` `3.9.2`）
- `packages/group-core/`：共享核心插件（`M01–M17` 内容类型、角色权限、审核快照、人工价格、私密线索、Polylang 适配、导入器、全景与治理）
- `packages/group-theme/`：共享主题（设计令牌、双端模板、三站动态换肤、PDF 翻页器、证书灯箱、Canvas 2D 自托管全景查看器）
- `sites/`：各站声明式配置（`site.yaml` 与 `home.json`）
- `deploy/`：Docker 镜像、Compose 编排、Nginx 分站配置与建库 SQL
- `ops/`：运维脚本（`up.sh`、`down.sh`、`verify.sh`、`init-site.*`、`backup.sh`、`restore.sh`、`new-site.*`、`status.sh`、`regression.sh`）
- `tests/`：参数化回归入口（`run_regression.py`）、各阶段 E2E 脚本与虚构业务夹具（`tests/fixtures/`）
- `docs/`：设计规格（`01–10`）、阶段记录（`development/P01–P11.md`）、交付手册（`DELIVERY.md`）与受控验收证据（`evidence/`）
