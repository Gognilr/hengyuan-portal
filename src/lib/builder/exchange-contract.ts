// S12 is an inbound, manual, local adapter. It never polls or publishes.
export const exchangeFields = {
  title:'页面标题', summary:'首屏摘要', metaTitle:'搜索标题', metaDescription:'搜索描述',
} as const
export type ExchangeField = keyof typeof exchangeFields
export type ExchangeMapping = {column:string;field:ExchangeField}
export type ExchangeConfig = {
  source:string;pageId:string;mappings:ExchangeMapping[];validUntil:string;intervalHours:number
}
export type ExchangeInput = {
  batchId:string;updatedAt:string;rows:{column:string;value:string}[]
}
export const exchangeActions = {
  configure:'启用本地连接', preview:'试映射', receive:'送入待核', replay:'重放',
  accept:'采纳到草稿', resolve:'确认用来源值替换草稿', keep:'保留本站值',
  offline:'登记断联', online:'登记恢复', pause:'停用', resume:'启用', revoke:'撤销授权',
} as const
export type ExchangeCommand =
  | ({action:'configure'} & ExchangeConfig)
  | ({action:'preview'|'receive';connectionId:string} & ExchangeInput)
  | {action:'replay';connectionId:string;batchId:string;column?:string}
  | {action:'accept'|'resolve'|'keep';connectionId:string;batchId:string;column:string}
  | {action:'offline'|'online'|'pause'|'resume'|'revoke';connectionId:string}
export const exchangeStates = {
  active:'已启用', offline:'来源断联', paused:'已停用', revoked:'已撤销',
  expired:'授权到期', denied:'负责人权限已变', blocked:'站点暂停交换',
} as const
export const exchangeRowStates = {
  pending:'待核对', conflict:'本站字段已改', failed:'映射失败', unchanged:'与本站一致',
  accepted:'已采纳到草稿', kept:'已保留本站值', superseded:'已有更新批次', stale:'来源已过期',
  denied:'送入授权已失效',
} as const
export type ExchangeRow = ExchangeMapping & {
  value:string;baseline:string;current:string;state:keyof typeof exchangeRowStates;reason:string
  attempts:number;actions:('accept'|'resolve'|'keep'|'replay')[]
}
export type ExchangeBatch = {
  batchId:string;updatedAt:string;rows:ExchangeRow[];canReplay:boolean
}
export type ExchangeConnection = ExchangeConfig & {
  connectionId:string;ownerId:string;state:keyof typeof exchangeStates
  lastUpdatedAt:string|null;fresh:boolean;next:string;batches:ExchangeBatch[]
  actions:('preview'|'receive'|'offline'|'online'|'pause'|'resume'|'revoke')[]
}
export type ExchangeView = {
  siteId:string;revision:number;version:string;asOf:string;blocked:boolean
  pages:{pageId:string;title:string;revision:number}[];connections:ExchangeConnection[]
}
export type ExchangeReceipt = {
  siteId:string;version:string;action:ExchangeCommand['action'];connectionId:string
  message:string;eventId?:string;duplicate?:boolean;preview?:ExchangeBatch
}
