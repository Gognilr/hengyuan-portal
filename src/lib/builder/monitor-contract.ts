// The desk records local observations only. Labels double as the allow-list for
// evidence. No URL, free-form log, network target or visitor identifier is input.
export const monitorTitles = {
  quality:'体验与关键路径', runAudit:'运行与审计', incident:'故障与应急',
} as const
export type MonitorSection = keyof typeof monitorTitles
export const monitorSections = Object.keys(monitorTitles) as MonitorSection[]
export const monitorPaths = {
  home:'首页内容与本站身份正确',
  industry:'首页进入产业，塑编校验服务指向核准去向',
  journal:'期刊索引与原件查阅资格一致',
  technical:'用途筛选、技术表对比与返回，列名、单位、差异、方法及资料完整',
  delivery:'顺酐切换固酐，文件及供应说明正确，生成本机清单且未提示收到',
  intake:'隔离模拟提交，私有接收端可受理',
  notice:'模拟受理后，站内提醒可达',
  withdrawal:'已撤原件、旧链接及派生文件均不可读取',
  identity:'访问入口到达正确企业',
  keyboard:'键盘菜单、焦点顺序与弹层返回可用',
  reader:'读屏可识别表头、单位与替代内容',
  translation:'手机长译文、放大和错误提示可读',
  fallback:'弱网或分镜加载失败时静态内容与导航可用',
} as const
export type MonitorPath = keyof typeof monitorPaths
export const monitorTasks:Record<MonitorPath,string> = {
  home:'首页内容和身份', industry:'产业与塑编校验', journal:'期刊与原件', technical:'技术表对比与返回',
  delivery:'顺酐与固酐切换', intake:'隔离受理', notice:'模拟站内提醒', withdrawal:'撤回后旧件访问',
  identity:'入口与企业匹配', keyboard:'键盘操作', reader:'读屏与表头', translation:'手机长译文', fallback:'弱网与静态后备',
}
export const monitorSources = {synthetic:'本机合成',manual:'人工核对'} as const
export const monitorDevices = {phone:'手机',desktop:'桌面'} as const
export const monitorPoints = {origin:'源站',edge:'边缘入口',alternate:'备用入口'} as const
export const monitorResults = {pass:'符合判据',fail:'未符合判据',offline:'检查失联',maintenance:'维护中'} as const
export const monitorStates = {normal:'正常',affected:'存在影响',abnormal:'异常',unknown:'未知',maintenance:'维护中'} as const
export const monitorFreshMs = 24 * 60 * 60 * 1000
export const monitorCauses = {single:'单站独立核查',sharedEdge:'本机演练共用边缘入口',sharedBackup:'本机演练共用备用入口'} as const
export const monitorActions = {
  observe:'登记观测', claim:'认领', mitigate:'登记缓解措施', verify:'登记人工复验', resolve:'解除告警', review:'登记复盘',
} as const
export const monitorMeasures = {
  isolate:'已限制受影响入口',rollback:'已回退到兼容版本',repair:'已修复任务环节',
  reconnect:'已恢复观测链路',retry:'已核对站内通知重试',
} as const
export const monitorReviews = {
  coverage:'补充逐入口检查',alert:'完善失联提醒与值守交接',release:'加强变更前后复验',delivery:'跟进受理与通知差异',
} as const
export const monitorQueues = {inquiry:'商务询价',career:'招聘投递',supplier:'供方',form:'表单来件'} as const
export type MonitorAction = keyof typeof monitorActions
type Conditions = {
  path:MonitorPath; source:keyof typeof monitorSources; device:keyof typeof monitorDevices
  locale:'zh'|'en'; point:keyof typeof monitorPoints; cause:keyof typeof monitorCauses
}
type Performance = {lcp:number|null; inp:number|null; cls:number|null}
export type MonitorSample = Conditions & Performance & {
  id:string; at:string; revision:number; result:keyof typeof monitorResults
}
export type MonitorObservation = Omit<MonitorSample,'id'|'at'|'revision'>
export type MonitorMetric = Conditions & Performance & {
  revision:number; state:keyof typeof monitorStates; reason:string; lastAt:string|null; lastSuccess:string|null
  total:number; passed:number; previous:string|null
}
export type AuditEntry = {
  id:string; at:string; category:string; action:string; actor:string; target:string; outcome:string; revision:string; gap:boolean
}
export type NotificationSummary = {
  channel:keyof typeof monitorQueues; total:number; delivered:number; failed:number; pending:number
  lastAt:string|null; lastSuccess:string|null; version:string
}
export type Incident = {
  id:string; title:string; condition:string; source:string; simulated:boolean; level:string; state:string
  owner:string|null; since:string; next:string; criterion:string; actions:Exclude<MonitorAction,'observe'>[]
  measures:(keyof typeof monitorMeasures)[]
  affected:{siteId:string;name:string;impact:string}[]
  timeline:{id:string;at:string;actor:string;message:string}[]
}
export type MonitorView = {
  siteId:string; version:string; revision:number; asOf:string; access:Record<MonitorSection,boolean>
  sources:MonitorSample['source'][]; paths:MonitorPath[]; metrics:MonitorMetric[]
  notifications:NotificationSummary[]; incidents:Incident[]; audit:AuditEntry[]; gaps:number; truncated:boolean
}
export type MonitorReceipt = {siteId:string;eventId:string;version:string;action:MonitorAction}
export type MonitorCommand = {requestId:string;version:string} & (
  | {action:'observe';observation:MonitorObservation}
  | {action:'claim'|'resolve';incidentId:string}
  | {action:'mitigate';incidentId:string;measure:keyof typeof monitorMeasures}
  | {action:'verify';incidentId:string;passed:boolean}
  | {action:'review';incidentId:string;improvement:keyof typeof monitorReviews}
)
