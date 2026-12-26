import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { platformNames, type AccountInput, type ChannelAccount, type PublicAccount } from './channels-contract'
import { fail, fields, key, language, positive, type Language } from './command-utils'
import { isoExpiry } from './editorial-image'
import type { SiteImageChoice } from './media-picker'
import { publicWebAddress } from './channel-links'

const inputs = ['platform','customPlatform','name','subject','locale','account','purpose','until','basis',
  'accountApproved','mediaId','mediaRevision','codeUntil','destination','originalChecked','displayChecked']
const invalid = (message: string): never => fail('INVALID_PLAN','/channels/accounts',message)

function text(value: unknown, limit: number, label: string) {
  if (typeof value !== 'string' || !value || value.trim() !== value || value.length > limit ||
      /[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(value)) {
    return invalid('请核对' + label + '，限 ' + limit + ' 字单行文字。')
  }
  return value
}
function accountInput(raw: unknown): AccountInput {
  const row = fields(raw,inputs)
  const { platform, accountApproved, until, originalChecked, displayChecked } = row
  if (typeof platform !== 'string' || !Object.hasOwn(platformNames,platform) ||
      typeof accountApproved !== 'boolean' || !isoExpiry(until)) fail('FORMAT')
  const customPlatform = platform === 'other' ? text(row.customPlatform,32,'平台') : ''
  const account = accountApproved ? text(row.account,100,'可公开账号') : ''
  if (account !== row.account || customPlatform !== row.customPlatform) fail('FORMAT')
  const base = { platform:platform as AccountInput['platform'], customPlatform,
    name:text(row.name,80,'账号名称'), subject:text(row.subject,120,'所属主体'),
    locale:language(row.locale), account, purpose:text(row.purpose,160,'用途'),
    until, basis:text(row.basis,300,'授权依据'), accountApproved }
  if (row.mediaId === null) {
    if (!accountApproved || row.mediaRevision !== null || row.codeUntil !== '' || row.destination !== '' ||
        originalChecked !== false || displayChecked !== false) return invalid('没有有效原码时，只能单独核准公开账号。')
    return { ...base, mediaId:null, mediaRevision:null, codeUntil:'', destination:'', originalChecked, displayChecked }
  }
  const destination = text(row.destination,500,'原码去向')
  if ((/^[a-z][\w+.-]*:/i.test(destination) || /^[/\\]/.test(destination)) && !publicWebAddress(destination)) {
    return invalid('请填写核对过的公开网页或平台内账号名称。')
  }
  if (!isoExpiry(row.codeUntil) || row.codeUntil > until) return invalid('码图有效期不能晚于账号授权期限。')
  if (originalChecked !== true || displayChecked !== true) {
    return invalid('请核实主体、官方原码和实际去向，并在另一台手机上试扫展示成品后再送核。')
  }
  return { ...base, mediaId:positive(row.mediaId), mediaRevision:positive(row.mediaRevision),
    codeUntil:row.codeUntil, destination, originalChecked, displayChecked }
}

function positions(raw: unknown) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 24 || new Set(raw).size !== raw.length ||
      !raw.every((item): item is string => typeof item === 'string' &&
        /^(?:footer|(?:contact|sidebar):[1-9]\d{0,15})$/.test(item))) {
    return invalid('请明确选择 1 至 24 个不同的本站展示位置。')
  }
  return raw
}

export function parseAccounts(value: unknown): ChannelAccount[] {
  if (!Array.isArray(value) || value.length > 32) return invalid('本站最多保留 32 项账号配置。')
  const ids = new Set<string>()
  const occupied = new Set<string>()
  const sources = new Map<number,string>()
  return value.map(raw => {
    const { id:entryId, positions:refs, ...data } = fields(raw,[...inputs,'id','positions'])
    const id = key(entryId)
    if (ids.has(id)) fail('FORMAT')
    ids.add(id)
    const item = accountInput(data)
    const locations = positions(refs)
    const identity = JSON.stringify([item.platform,item.customPlatform,item.account || item.name])
      .normalize('NFKC').toLowerCase()
    if (item.mediaId !== null) {
      const bound = sources.get(item.mediaId)
      if (bound && bound !== identity) return invalid('同一原码不能代用为其他平台或账号的官方码。')
      sources.set(item.mediaId,identity)
    }
    for (const ref of locations) {
      const target = JSON.stringify([ref,item.locale,identity])
      if (occupied.has(target)) return invalid('同一位置已经展示此账号，请从原有记录中选择更新位置。')
      occupied.add(target)
    }
    return { ...item,id,positions:locations }
  })
}

// Only this command can split a version. Unselected locations keep their exact
// previous fields, original, revision, approvals and dates.
export function changeAccount(accounts: ChannelAccount[], input: unknown, available: Set<string>,
  subject: string, bilingual: boolean) {
  const command = fields(input,['type','id','positions','data'])
  const remove = command.type === 'remove'
  if ((!remove && command.type !== 'account') || (remove && ('data' in command || command.id === null))) fail('FORMAT')
  const id = command.id === null ? null : key(command.id)
  const current = accounts.find(row => row.id === id)
  if (id !== null && !current) fail('STALE','/channels/accounts','账号或所选位置已更新。')
  const selected = positions(command.positions)
  const remaining = current?.positions.filter(ref => !selected.includes(ref)) ?? []
  if (remove) {
    if (!current || selected.some(ref => !current.positions.includes(ref))) fail('STALE')
    return accounts.flatMap(row => row !== current ? [row] : remaining.length ? [{ ...row,positions:remaining }] : [])
  }
  if (selected.some(ref => !available.has(ref))) return invalid('位置不属于本站或页面已下线，请重新选择。')
  const data = accountInput(command.data)
  if (current && (data.platform !== current.platform || data.customPlatform !== current.customPlatform)) {
    return invalid('更换平台请另建独立渠道，不能改写其他平台的原码。')
  }
  if (!subject || data.subject !== subject) return invalid('账号主体与本站当前主办者不符。')
  if (data.locale === 'en' && !bilingual) return invalid('本站未开启英文版。')
  const next = { ...data,id:current && !remaining.length ? current.id : randomUUID(),positions:selected }
  if (!current) return parseAccounts([...accounts,next])
  const { id:_id,positions:original,...before } = current
  if (isDeepStrictEqual(data,before)) {
    const refs = [...new Set([...original,...selected])]
    if (refs.length === original.length) return invalid('未选择新的位置，账号资料也没有变化。')
    return parseAccounts(accounts.map(row => row === current ? { ...current,positions:refs } : row))
  }
  return parseAccounts(accounts.flatMap(row => row !== current ? [row] :
    remaining.length ? [{ ...current,positions:remaining },next] : [next]))
}

export function validCode(row: ChannelAccount, image: SiteImageChoice | undefined, now: number) {
  return !!image && row.mediaId === image.id && row.mediaRevision === image.revision &&
    !image.brandBackground && row.originalChecked && row.displayChecked && Date.parse(row.codeUntil) > now &&
    (!image.expiresAt || Date.parse(image.expiresAt) > now)
}

export function accountIssues(accounts: ChannelAccount[], live: ChannelAccount[], positions: Set<string>,
  subject: string, images: Map<number,SiteImageChoice>, now: number) {
  const blockers: string[] = [], warnings: string[] = []
  for (const row of accounts) {
    const { id, positions:refs, ...fields } = row
    const existing = live.find(old => old.id === id)
    // Expired or withdrawn material in another position must not prevent
    // taking down an account, or force an unrelated account to be rewritten.
    const unchanged = existing && refs.every(ref => existing.positions.includes(ref)) &&
      isDeepStrictEqual({ ...fields,id,positions:existing.positions },existing)
    const messages = unchanged ? warnings : blockers
    const prefix = '「' + row.name + '」'
    if (row.subject !== subject || Date.parse(row.until) <= now) messages.push(prefix + '主体不符或授权已到期，整项停止展示。')
    if (refs.some(ref => !positions.has(ref))) messages.push(prefix + '有展示位置已不可用，请撤下失效引用。')
    if (row.mediaId === null) continue
    const image = images.get(row.mediaId)
    if (!validCode(row,image,now)) messages.push(prefix + '原码缺失、已变更或过期。' +
      (row.accountApproved ? '仅保留单独核准的账号。' : '此项停止展示。'))
    else if (image?.expiresAt && image.expiresAt < row.codeUntil) {
      messages.push(prefix + '码图到期时间超出原件授权，请缩短展示期限。')
    }
  }
  return { blockers,warnings }
}

export function publicAccount(row: ChannelAccount, locale: Language, subject: string,
  image: SiteImageChoice | undefined, now: number): PublicAccount | undefined {
  if (row.locale !== locale || row.subject !== subject || !subject || Date.parse(row.until) <= now) return
  const show = validCode(row,image,now)
  if (!show && !row.accountApproved) return
  return { platform:row.customPlatform || platformNames[row.platform][locale === 'zh' ? 0 : 1],
    name:row.name, until:row.until, ...(row.accountApproved && { account:row.account }),
    ...(show && image && { src:image.src,
      codeUntil:image.expiresAt && image.expiresAt < row.codeUntil ? image.expiresAt : row.codeUntil }) }
}
