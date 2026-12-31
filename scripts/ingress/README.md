# 独立域名入口

工作室在「网站 → 管理 → 域名接入」提供 TXT 核验值和目标地址。保留 TXT 以便持续核验。托管申请或上传后，需由有部署权限的人员提交部署。只有从 TLS 入口读回匹配证书后才能启用主域或别名。切换操作不会发布内容草稿。

## 三站演练

`compose.test.yaml` 是现有 hy-first 部署的叠加配置。将 `manager.mjs`、`gateway.mjs`、`shared.sh` 和 `CA.caddyfile` 放在基础 Compose 文件旁的 `runtime` 目录，将 `Corefile` 和初始 `hy.test.db` 放入 `zone`。运行中保留区域文件内实际 TXT 值，改记录时递增 SOA 序号。演练区只对指定名称签发，独立入口只监听本机 443 和 9080。私有 CA 使用短期叶证书以便观察无人值守续期。

```powershell
docker compose -f compose.yaml -f compose.ingress.yaml up -d --wait
docker compose -f compose.yaml -f compose.ingress.yaml cp manager:/trust/root.crt ./三站隔离CA.crt
node ./runtime/verify.mjs ./三站隔离CA.crt
```

启动前，把本目录的 `verify.mjs` 和反向代理默认使用的公开叶证书 `deployment.crt` 一并放入 runtime。默认私钥只挂载到反向代理的 /tls。共用入口切换后按新证书指纹复验，清除被替代的上传文件。最后一条命令从宿主机逐站访问，只为本次访问指定本机地址和信任根。无需改 hosts 或安装系统证书。后台继续从原来的 3443 端口进入。

## 公网部署差异

- 公网使用独立的入口数据卷和 Caddy 存储。移除演练 CA、DNS、测试域名别名、测试信任根和测试端口。不要复制演练绑定及权属记录。
- 应用设置 `PORTAL_BUILDER_V1=1`、`PORTAL_INGRESS_DIR=/ingress`、`PORTAL_INGRESS_TARGETS` 为逗号分隔的入口 IP，使用能解析公网记录的 DNS。应用需有 OpenSSL 校验工具。应用和网关管理进程使用同一持久化入口目录。网关只读该目录。不要将它放进媒体库或静态资源目录。
- 网关暴露 80、443，管理 API 仅监听同一网络命名空间的回环地址。管理进程使用 `PORTAL_INGRESS_UPSTREAM=app:3000`，配置 `PORTAL_ACME_EMAIL`。默认签发机构为 Let's Encrypt。确保签发进程和网关能访问 CA，准确配置平台的 `NEXT_PUBLIC_APP_URL`。不要设置 `PORTAL_INGRESS_ROOT`、`PORTAL_ACME_ROOT` 或本机模拟开关。
- 公网主域需按实际主体、域名核对备案适用性并发布。更换已备案主域时，在切换窗口内完成新备案资料生效和主域切换，原域名可能在此期间暂停。公网 DNS 与流量切换须经人工确认。
- 「平台设置 → 任务与审计」展示入口错误、换证时间和变更记录。网关受有效配置租约控制。应用停止刷新超过 120 秒时撤下域名配置。检查应用、网关和管理进程的健康状况，恢复刷新后自动重新核验。
