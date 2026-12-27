import { createHash } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { hasAsciiControl } from '../ascii-controls'
import { fail, type Language } from './command-utils'

// Only inherit the transaction. In particular the operator, preview context
// and fallback locale must never determine what a recipient can read.
export function anonymous(req:PayloadRequest,site:number,locale:Language) {
  return {overrideAccess:false,depth:0,draft:false,locale,fallbackLocale:false,limit:0,pagination:false,
    context:{publicSiteScope:site},...(req.transactionID && {req:{transactionID:req.transactionID}})} as const
}

// Hash the actual compact JSON a recipient can reconstruct, including the
// omission of optional fields that were absent in an older source version.
export function digest(value:object) {
  return createHash('sha256').update(JSON.stringify(value),'utf8').digest('hex')
}

export type PortableAudit = ReturnType<typeof portableAudit>
export function portableAudit() {
  const errors = new Set<string>()
  const reasons = new Map<string,number>()
  let earliest = Infinity
  function expires(value?:string|null) {
    if (!value) return
    const timestamp = Date.parse(value)
    if (!Number.isFinite(timestamp)) errors.add('无法核定内容授权的有效期，请检查原稿。')
    else earliest = Math.min(earliest,timestamp)
  }
  function assertFresh() {
    if (Date.now()>=earliest) fail('STALE','/report','公开期限或原件授权已到期，请重新生成移交包。')
  }
  function omit(reason:string,count=1) {
    if (count>0) reasons.set(reason,(reasons.get(reason) ?? 0)+count)
  }
  // Only call on a public text field. Drop a suspect field entirely, so a
  // credential, contact or attachment URL cannot survive partial masking.
  function text(value:unknown) {
    if (typeof value!=='string' || !value.trim()) return ''
    const copy = value.trim().replace(/\r\n?/g,'\n')
    const normalized = copy.normalize('NFKC').toLowerCase()
    const compact = normalized.replace(/[\s\p{Cf}]/gu,'')
    if (hasAsciiControl(copy,'TAB+LF') || /[\p{Cs}<>@\\]/u.test(normalized) ||
        /(?:https?|mailto|tel|data|file):|\/\/|\/(?:api|admin|private|protected|preview|uploads|sites)\//u.test(compact) ||
        /(?:\d[-().+]*){10}|eyj[\w-]+\.[\w-]+\./u.test(compact) ||
        /[a-z0-9_+/=-]{36}|(?:sk|ghp|xox[baprs])[-_][\w-]{12,}|(?:phone|email|contact|author|writer)\s*:/u.test(normalized) ||
        /(?:bearer|password|passwd|secret|token|api[_-]?key|privatekey|authorization|cookie|credentials?|confidential|internalonly)/u.test(compact) ||
        /(?:内部(?:资料|文件|使用|信息)|仅供内部|禁止(?:转载|外传|迁出|转移)|不得(?:转载|外传|迁出|转移)|机密|密钥|口令|令牌|密码|身份证|个人住址|手机号|联系人|收件人|签收人|经办人|微信号|姓名|个人邮箱|回执号)/u.test(compact)) {
      omit('已排除含联系方式、受限信息或链接的字段')
      return ''
    }
    return copy
  }
  return {errors,reasons,omit,text,expires,assertFresh}
}
