import { platformNames, type ChannelContent, type ChannelKind, type ChannelReview } from '../../../lib/builder/channels-contract'
import { isoExpiry } from '../../../lib/builder/editorial-image'
import { isChoice } from './ImageLibrary'
import { isObject, isRevision, numericId } from './transport'

const texts = (v:unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string')
const locale = (v:unknown) => v === 'zh' || v === 'en'
const status = { pending:'待核', verified:'已核对', timeout:'超时', redirect:'改向待复核', broken:'失效', paused:'暂停' }
function content(value:unknown, kind:ChannelKind): value is ChannelContent {
  if (!isObject(value) || typeof value.enabled !== 'boolean' ||
      !Array.isArray(value.groups) || !Array.isArray(value.accounts) ||
      (kind === 'accounts' ? value.groups.length : value.accounts.length)) return false
  return value.groups.every(group => isObject(group) && texts([group.id,group.name]) && Array.isArray(group.links) &&
    group.links.every((row:unknown) => isObject(row) && locale(row.locale) && typeof row.status === 'string' &&
      Object.hasOwn(status,row.status) && texts([row.id,row.label,row.href,row.observed,row.note,row.owner,row.startsAt]) &&
      isoExpiry(row.until) && isoExpiry(row.reviewAt))) &&
    value.accounts.every(row => isObject(row) && typeof row.platform === 'string' && Object.hasOwn(platformNames,row.platform) &&
      texts([row.id,row.name,row.account,row.customPlatform,row.subject,row.purpose,row.basis,row.codeUntil,row.destination]) &&
      texts(row.positions) && row.positions.length > 0 && locale(row.locale) && isoExpiry(row.until) &&
      [row.accountApproved,row.originalChecked,row.displayChecked].every(v => typeof v === 'boolean') &&
      (row.mediaId === null ? row.mediaRevision === null && row.accountApproved :
        isRevision(row.mediaId) && isRevision(row.mediaRevision) && isoExpiry(row.codeUntil)))
}
export function validChannelReview(value: unknown, siteId: string, kind: ChannelKind): value is ChannelReview {
  if (!isObject(value) || value.siteId !== siteId || value.kind !== kind || !isRevision(value.revision) ||
      typeof value.subject !== 'string' || typeof value.bilingual !== 'boolean' || typeof value.pending !== 'boolean' ||
      typeof value.basis !== 'string' || !/^[a-f0-9]{64}$/.test(value.basis) ||
      !content(value.live,kind) || !content(value.draft,kind) || (value.previous !== null && !content(value.previous,kind))) return false
  const rights = value.permissions
  return isObject(rights) && [rights.configure,rights.edit,rights.publish,rights.restore].every(v => typeof v === 'boolean') &&
    texts(value.blockers) && texts(value.warnings) && texts(value.restoreIssues) &&
    [value.submitted,value.approved].every(item => item === undefined || isObject(item) && numericId(item.actor) && isoExpiry(item.at)) &&
    Array.isArray(value.positions) && value.positions.every(p => isObject(p) && texts([p.id,p.label])) &&
    Array.isArray(value.sites) && value.sites.every(p => isObject(p) && texts([p.name,p.href])) &&
    Array.isArray(value.images) && value.images.every(image => isChoice(image,siteId))
}

const when = (date:string) => date ? new Date(date).toLocaleString('zh-CN') : '即日起'
const lang = (value:string) => value === 'en' ? '英文' : '中文'

// Compare exactly the visible reference and language. Splitting an account
// leaves its untouched locations out of both the list and the confirmation.
function entries(view: ChannelReview, data: ChannelContent) {
  const values = new Map<string,{ label:string; value:string; footer:boolean }>()
  values.set('enabled',{ label:'展示位置',value:data.enabled ? '启用' : '关闭',
    footer:view.kind === 'links' || data.accounts.some(a => a.positions.includes('footer')) })
  data.groups.forEach((group,i) => {
    values.set('group/' + group.id,{ footer:true,label:'页脚分组',value:(i+1) + ' · ' + group.name })
    group.links.forEach((item,n) => {
      values.set('link/' + item.id,{ footer:true,label:'页脚 · ' + group.name + ' · ' + lang(item.locale),
        value:[group.name,(n+1) + '. ' + item.label,status[item.status],item.href,
          item.observed && '核到 ' + item.observed,when(item.startsAt) + ' 至 ' + when(item.until),
          '复查 ' + when(item.reviewAt),item.owner,item.note].filter(Boolean).join(' · ') })
    })
  })
  for (const item of data.accounts) for (const ref of item.positions) {
    const place = view.positions.find(p => p.id === ref)?.label ?? '已失效的位置 ' + ref
    const platform = item.customPlatform || platformNames[item.platform][0]
    const key = JSON.stringify([item.locale,ref,item.platform,platform,item.account || item.name])
    values.set(key,{ footer:ref === 'footer',label:lang(item.locale) + ' · ' + place, value:[platform,item.name,item.subject,item.purpose,
      item.accountApproved ? item.account : '不展示账号文字',
      item.mediaId ? '原码 #' + item.mediaId + ' v' + item.mediaRevision + ' 至 ' + when(item.codeUntil) : '不展示码图',
      item.destination,item.basis,'账号授权至 ' + when(item.until)].filter(Boolean).join(' · ') })
  }
  return values
}
export function channelDiff(view: ChannelReview, from: ChannelContent, to: ChannelContent) {
  const left = entries(view,from),right = entries(view,to)
  return [...new Set([...left.keys(),...right.keys()])].flatMap(key => {
    const before = left.get(key), after = right.get(key)
    if (before?.value === after?.value && before?.label === after?.label) return []
    return [{ key,footer:before?.footer || after?.footer,label:after?.label ?? before!.label,before:before?.value,after:after?.value }]
  })
}
