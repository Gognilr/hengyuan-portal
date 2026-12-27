export const exitActions = {
  prepare:'生成移交清单', download:'下载移交包', accept:'核对并签收', cancel:'撤销本次移交',
  close:'演练关站', reopen:'演练重开',
}
export const exitPhases = {
  new:'待准备', prepared:'待签收', accepted:'已签收', changed:'清单已失效',
  closed:'已模拟关站', expired:'恢复期已过，保留待处理', reopened:'已模拟重开', cancelled:'已撤销',
}
export const exitChecks = {
  addresses:'旧址逐项核对，仅等价内容跳转，下架项不跳转',
  domains:'域名、别名和解析已安排接管或解除',
  certificates:'证书托管与续期已安排交接或停止',
  tokens:'外部账号、回调与令牌已安排移交或撤销',
  cases:'未结业务与私件已安排专人另行接续',
  retention:'恢复期与到期保留待审方案已核定，不自动删除',
}
export type ExitAction = keyof typeof exitActions
export type ExitMapping = {from:string; to:string|null}
export type ExitCommand =
  | {action:'prepare'; recipientId:string; days:number; mappings:ExitMapping[]; equivalent:true}
  | {action:'accept'; digest:string; readable:true}
  | {action:'close'; checks:(keyof typeof exitChecks)[]}
  | {action:'cancel'|'reopen'|'download'}
export type ExitReceipt = {
  siteId:string; eventId:string; version:string; action:ExitAction; digest:string|null
  file?:string
}
export type ExitView = {
  siteId:string; revision:number; version:string; phase:keyof typeof exitPhases
  next:string; actions:ExitAction[]; recipients:{id:string;name:string}[]
  senderId:string|null; recipientId:string|null; days:number|null; recoverUntil:string|null
  digest:string|null; mappings:ExitMapping[]; targets:string[]
  counts:{entries:number;assets:number;excluded:number}; warnings:string[]; errors:string[]
  inventory:{domains:number;certificates:number;aliases:number;connections:number}
  history:{eventId:string;action:ExitAction;at:string;accountId:string;digest:string|null}[]
}
