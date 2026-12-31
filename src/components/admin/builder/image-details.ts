import type { ManagedSiteImage } from '../../../lib/builder/media-picker'
import type { RecordImageUse } from '../../../lib/builder/page-images'
import type { Locale } from './contracts'
import { productWorkspaceHref } from './content-modules'
import { isObject, isRevision } from './transport'

export const recordKinds = {product:'产品',service:'服务',news:'新闻',notice:'公告',page:'页面'}
export const recordPositions = {main:'主图',cover:'封面',body:'正文配图',share:'分享图',stop:'导览图'}

export function recordUses(input:unknown):RecordImageUse[]|undefined {
  if (Array.isArray(input) && input.every((item):item is RecordImageUse => isObject(item) &&
    isRevision(item.id) && typeof item.title==='string' &&
    typeof item.kind==='string' && Object.hasOwn(recordKinds,item.kind) &&
    (item.position==='share' || item.position==='main' && (item.kind==='product' || item.kind==='service') ||
      item.position==='cover' && (item.kind==='news' || item.kind==='notice' || item.kind==='page') ||
      item.position==='body' && item.kind==='news' ||
      item.position==='stop' && item.kind==='page' && isRevision(item.stopIndex)) &&
    (item.revision===null || isRevision(item.revision)) &&
    (item.stage==='draft' || item.stage==='published') &&
    (item.englishUnpublished===undefined || item.englishUnpublished===true))) return input
}

export function recordLink(item:RecordImageUse,locale:Locale,siteId?:string) {
  if (siteId && (item.kind==='product' || item.kind==='service')) return productWorkspaceHref(siteId,locale,item.id)
  const collection = item.kind==='page' ? 'pages' : item.kind==='product' || item.kind==='service' ? 'products' : 'posts'
  return '/admin/collections/'+collection+'/'+item.id+'?locale='+locale
}

export const imageStatuses = {
  active:'请核对许可范围',expired:'已过期',unlicensed:'待授权',revoked:'已撤回',missing:'原图缺失',
}

// Match whole restrictions only. A quoted fragment, negation or a restriction
// on downloads is not sufficient evidence of the permitted display scope.
export function imageRestriction(license:string) {
  const clauses = license.replace(/\s+/g,'').split(/[，,；;。！!：:]/)
  for (const clause of clauses) {
    if (/^仅(?:供|限|用于)(?:本机|本地)(?:内部)?测试(?:使用)?$/.test(clause)) return '仅限本机内部测试'
    if (/^仅(?:供|限|用于)内部测试(?:使用)?$/.test(clause)) return '仅限内部测试'
    if (/^仅(?:供|限|用于)测试(?:使用)?$/.test(clause)) return '仅限测试'
    if (/^仅(?:供|限|用于)内部(?:使用|展示)?$/.test(clause)) return '仅限内部使用'
    if (/^(?:禁止|不得|不可|不允许)(?:公开|对外)(?:使用|展示|发布)?$/.test(clause)) return '禁止对外展示'
  }
}

// A public file flag does not grant permission. Only label an explicit,
// unqualified declaration as public. Always show the original wording too.
export function imagePermission(status: ManagedSiteImage['status'], license: string) {
  const restricted = (label: string, hint: string) => ({label,hint})
  if (status === 'missing') return restricted(imageStatuses.missing,'请另行上传原图，并到下方列出的使用位置逐一更换。')
  if (status !== 'active') return restricted(imageStatuses[status],'请先核实并更新许可，或到下方列出的使用位置更换图片。')
  const text = license.replace(/\s+/g,'')
  const restriction = imageRestriction(license)
  if (restriction) return restricted(restriction,'对外发布前，请取得公开使用许可或更换图片。')
  if (/^(?:允许|可)(?:本站)?(?:对外|公开)(?:使用|展示)。?$/.test(text)) return {label:'可对外展示',hint:''}
  return restricted(imageStatuses.active,'请按许可原文核对使用范围，确认允许对外展示后再发布。')
}
