// Local fixtures only. Neither the command nor the workbench accepts a URL,
// a certificate, a clock value or a caller-supplied observation.
export const tlsLayouts = { direct:'仅源站', distributed:'源站与边缘入口' } as const
export const tlsPoints = { origin:'源站', edge:'边缘入口' } as const
export const tlsActions = {
  enroll:'确认管理方与入口', run:'执行到期计划', renew:'提前续签', retry:'重试未完成步骤',
  manual:'人工更新', sample:'读取外管结果', inspect:'复查全部入口', restore:'恢复有效旧版',
  claim:'认领告警', authorize:'重新授权计划',
} as const
export const tlsEvents = {
  ok:'正常', challenge:'域名验证失败', limited:'签发端限流', san:'主机名不匹配',
  chain:'证书链不可信', wrongTarget:'部署目标不匹配', clock:'时钟偏差，尚未生效',
  expired:'证书过期', edgeOld:'边缘仍使用旧版', edgeFailed:'边缘切换失败',
  offline:'检查失联', wrongSite:'入口到达其他站点', revoked:'证书已撤销',
  leaked:'凭据泄露，停用证书', soon:'有效期仅剩七天',
} as const
export type TlsLayout = keyof typeof tlsLayouts
export type TlsPoint = keyof typeof tlsPoints
export type TlsAction = keyof typeof tlsActions
export type TlsEvent = keyof typeof tlsEvents
export type TlsCommand = {
  requestId:string; baseRevision:number; version:number; host:string; bindingId:string
  action:TlsAction; event?:TlsEvent; layout?:TlsLayout
}
export type TlsReceipt = {siteId:string; revision:number; version:number; eventId:string; message:string}
export type TlsSummary = {status:string; expiresAt:string|null; checkedAt:string|null; next:string}
export type TlsDesk = {
  bindingId:string; owner:string; layout:TlsLayout|null; validation:string; issuer:string
  plannedAt:string|null; attemptedAt:string|null; retryAt:string|null
  candidate:string|null; previous:string|null; actions:TlsAction[]; events:Partial<Record<TlsAction,TlsEvent[]>>
  points:{point:TlsPoint; id:string|null; expiresAt:string|null; checkedAt:string|null; status:string}[]
  alert:{level:string; message:string; claimed:boolean; since:string; related:number; sites:{siteId:string;name:string;host:string}[]}|null
  history:{at:string;message:string}[]
}
