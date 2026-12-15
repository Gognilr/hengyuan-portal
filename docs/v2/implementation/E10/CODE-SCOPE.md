# E10 离线助手：接线范围（代码候选，未验收）

使用 [P06](../../plan/P06.md) 的离线边界与 [P04](../../plan/P04.md) 的单事务约束。入口为 E4 的 `POST /api/builder/v1/assist/preview` 及 `/apply`，只能在经过鉴权、同源、角色、在职会话、站点授权复核的 E4 事务内使用。输入由同一严格解码器拒绝重名属性与超过 512 KiB 的请求。不得自行传操作者、补丁或模型响应。

## 运行边界

- 默认关闭。只有最终隔离验收启用 `PORTAL_BUILDER_V1=1` 和 `PORTAL_OFFLINE_ASSIST=1`。读站点列表建立会话上下文，后续命令携带 `X-Builder-Session` 与 E4 既有请求头。停用助手返回 422 ASSIST_DISABLED，不撤销普通编辑权限。
- 本地规则固定响应，无密钥、供应商 URL、网络或后备模型；调用上限、重试和费用均为零。只保留穷举标签和版式映射。超时为 5 秒。取消/超时检查在生成前后、采用前及事务提交前；中断不做另一次外呼。停用助手后，已生成但未人工核对的译文仍在发布时受限。
- 参考授权由运维按超管批准的范围在服务端 `PORTAL_LAYOUT_GRANTS` 配置 JSON 数组。以下为虚构数据、授权默认无效。真实授权与引用录入 UI、供应商配置中心、授权即时热更新均不在此代码内；变更进程环境需按运维流程重载并核对各实例。撤销设 active=false 或移除记录；重新授权更换 grantVersion。

```json
[{"key":"sample-layout","owner":"虚构授权方","grantVersion":"v1","actorId":"7","slug":"demo-studio","purpose":"new-site","device":"mobile","active":false,"scope":"layout","expiresAt":0,"layout":{"tone":"dark","index":"gallery"}}]
```

同一键出现多次、操作者/目标站点路径/设备/范围不符、授权过期（UTC Unix 毫秒）一律拒绝。只映射日夜配色和项目索引样式。不能输入原图、网址、文件和远程服务地址替代结构键。已选择的主题优先于参考色调；参考项目布局仅适用于服务类方案。未实现图像或自然语言理解。

## 请求和响应

预览固定五个字段：mode、brief、sourceKeys、target、allowPaths。brief 不为空且最多 2000 字，不保存原始提示语。

|mode|target|sourceKeys|allowPaths|
|---|---|---|---|
|create|name、slug，可选 shortName、starterKey、theme、requirements。仅 [P06 演练句](../../plan/P06.md) 配空对象复现附件正例|空数组|仅 /plan|
|reference|同上并指定 device：mobile 或 desktop|一个有权的结构键|仅 /plan|
|revise|siteId、pageId、baseRevision、blockKey=projects。撤销另传上次本人采用请求的 undoRequestId|空数组|仅 /layout/实际下标/variant|
|translate|siteId、pageId、baseRevision、locale=en|空数组|仅 /title|

- 预览顶层为首候选，并列 candidates。每项含 candidateId、baseRevision（新站 0）、expiresAt、diff、issues、unverified、estimatedCost。建站另有 plan，授权参考附 source。固定样例只有一个方案；规则建站用两个主题比较同一内容。禁将候选号放入 URL、日志或分析事件。
- 采用只传 requestId、candidateId、baseRevision 和 selectedPaths（当前唯一差异路径）。15 分钟有效，候选以操作者密封，采用时重新授权、重读站点和页面版本，校验稳定键和差异。新站复用 E4 provision，旧页复用 pageDraft 与 save；只写草稿，写失败按 E2 一起回滚。重复采用用原键原请求；超时后用 E4 请求查询核对原结果。
- 版式只允许当前首页 projects 区块从 rows 变 gallery。撤销重新预览、单独采用，核对本人同站同页、刚刚采用的请求号与版本，只有原字段可逆；有后续改动不得盲回退。丢弃未采用的预览只需本地移除候选，票据本身仍有时限，不能当作即时吊销。
- 翻译只面向已开启双语且英文标题为空的页面。固定词表只转通用标题，数值、单位、链接、品牌或任意未知文字均退回人工。保存到 en 草稿后显示待核；人工核准须另存非空英文标题并显式传 confirmEnglishTitle:true。仅 save-en-title 事件解除当前页先前的 assist-translate；中文或普通字段保存不算复核。

## 最终统一核验清单

1. 自动入口 `tests/builder/e10.test.ts` 为候选守卫及合成投影。首批 `site-plan-contract.test.ts` 已包含 17 项变更，`offline-planner.test.ts` 覆盖同内容换主题和授予边界；不重复拆跑。
2. E12 同版本实测 API-11/12、A04/05/19、编辑器和核准入口。覆盖重复建站、匿名不可读、撤权、过期、锁定路径、撤销、版本冲突、候选重放、超时/取消、英文核准前后发布和停用后人工编辑；对照草稿、公开摘要、事务回滚与脱敏事件。
3. 记录实际网络计数（规则返回值不代替网络观测）、无预算和坏响应、未授权原图拒绝、时间和视口。不得用离线规则代表真实模型效果，不得切到生产或连接实际供应商。
