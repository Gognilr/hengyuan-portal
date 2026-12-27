import { createHash } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { channelOwner } from './channel-access'
import { publishedChannels } from './channel-records'
import { platformNames } from './channels-contract'
import { fail, signature } from './command-utils'
import { domainLedger, ownsDomain } from './domain-store'
import { exchangeCount } from './exchange-events'
import { exitAddresses } from './exit-addresses'
import { exitChecks, type ExitMapping, type ExitView } from './exit-contract'
import { portableContent } from './portable-content'
import { database, firstRow } from './store'

const hash = (text:string) => createHash('sha256').update(text,'utf8').digest('hex')

// Project only the tasks needed by the recipient. Never serialize a domain
// book, DNS record, TLS material, callback URL, channel record or login.
async function handover(req:PayloadRequest,siteId:string,transfer:number,epoch:number) {
  const db = await database(req)
  const owner = await channelOwner(db,siteId)
  if (!owner || owner.id !== +siteId) fail('NOT_FOUND')
  const ledger = await domainLedger(req,siteId,transfer)
  const domains = ledger.book.entries.filter(row => row.route !== 'cooling')
  const reference = await firstRow<{domain:string|null}>(db,sql`SELECT domain FROM sites WHERE id=${+siteId}`)
  const separate = !!reference?.domain && !domains.some(row => row.host === reference.domain)
  const warnings:string[] = [], errors:string[] = []
  const custody = []
  for (const row of domains) {
    if (row.route !== 'pending' && !await ownsDomain(db,siteId,transfer,row)) {
      errors.push('域名登记与当前归属不一致，请由域名负责人先核对本站绑定。')
    }
    custody.push({role:row.role === 'alias' ? '别名' : '主域名',
      dns:row.route === 'pending' ? '撤回待办申请' : '接管或解除解析，核对旧入口',
      certificate:row.tls ? '交接证书托管或停止续期' : '另核证书归属'})
  }
  if (separate) {
    custody.push({role:'原站入口',dns:'另核托管和解析',certificate:'另核证书归属'})
    warnings.push('原站入口未纳入本站本机域名登记，请另核解析和证书。')
  }
  const claims = await firstRow<{total:number}>(db,sql`
    SELECT COUNT(*) AS total FROM domain_claims WHERE site_id=${+siteId} AND transfer_id=${transfer}
      AND environment='local' AND release_after IS NULL`)
  if (claims?.total !== domains.filter(row => row.route !== 'pending').length) {
    errors.push('有未对齐的域名占位，须先由域名负责人核对。')
  }
  const channel = (await publishedChannels(db,owner)).get('accounts')
  const now = Date.now()
  const active = (channel?.value.accounts ?? []).filter(item =>
    item.subject === owner.subject?.trim() && Date.parse(item.until) > now)
  const accounts = active.map(item => ({platform:platformNames[item.platform][0],locale:item.locale,
    task:'另行移交平台管理权并撤销旧授权'}))
  const connections = await exchangeCount(req,siteId,transfer,epoch)
  const exchange = await firstRow<{last:number}>(db,sql`
    SELECT COALESCE(MAX(id),0) AS last FROM builder_events WHERE site_id=${siteId} AND id>${transfer}
      AND object_kind='exchange' AND outcome='success'`)
  const inventory:ExitView['inventory'] = {domains:custody.length,aliases:domains.filter(r => r.role === 'alias').length,
    certificates:domains.filter(r => r.tls).length,connections}
  const checklist = {inventory,custody,accounts,actions:Object.values(exitChecks),
    integrations:'撤销旧连接权限，回调与外部令牌由负责人另行停用或轮换，重开需重新授权。'}
  const stamp = signature('exit-custody',{owner:owner.owner,domainVersion:ledger.version,epoch,
    channelVersion:channel?.revision ?? null,exchange:exchange?.last ?? null,checklist})
  const assertFresh = () => {
    if (active.some(item => Date.parse(item.until) <= Date.now())) fail('STALE','/accounts','账号使用期限已变，请重新核对。')
  }
  return {inventory,checklist,warnings,errors,stamp,assertFresh}
}

export async function exitPackage(req:PayloadRequest,siteId:string,transfer:number,revision:number,epoch:number) {
  const source = await portableContent(req,siteId)
  const addresses = await exitAddresses(req,siteId,source.paths)
  const tasks = await handover(req,siteId,transfer,epoch)
  const warnings = [...new Set([...source.warnings,...addresses.warnings,...tasks.warnings])]
  const errors = [...new Set([...source.errors,...addresses.errors,...tasks.errors])]
  if (!source.counts.entries && !errors.length) errors.push('没有可移交的公开内容。')
  const report = {counts:source.counts,warnings,errors,contentSha256:hash(JSON.stringify(source.content)),
    scope:'仅含本站获准移交的公开内容与原件。来件、私件、人员、凭据、内部资料和受限资源另行处理。'}
  const binding = signature('exit-snapshot',{siteId,transfer,revision,report,addresses:addresses.stamp,tasks:tasks.stamp})
  function assertFresh() {
    source.assertFresh()
    tasks.assertFresh()
  }
  function build(plan:{packageId:string;mappings:ExitMapping[];days:number}) {
    if (errors.length) fail('INVALID_PLAN','/report',errors[0])
    const redirects = addresses.resolve(plan.mappings)
    const file = JSON.stringify({format:'qianyu-portable-v1',packageId:plan.packageId,siteId,revision,
      mode:'本机离线移交，地址表及退出清单均未应用到公开站点。',
      revisionScope:'revision 是移交时的站点核对版本。各项公开版次与更新时间见内容清单。',content:source.content,
      redirects,report:{...report,redirects:redirects.filter(item => item.to !== null).length,
        retired:redirects.filter(item => item.to === null).length,
        checksum:'按原键序的 UTF-8 紧凑 JSON 核对 SHA-256。条目不含自身摘要，内容清单不含 assets 和 report，contentSha256 覆盖完整 content。原件按解码字节核对，整包摘要见站内回执。'},
      handover:tasks.checklist,recovery:{days:plan.days,after:'到期保留待审，不自动清理。'}},null,2)+'\n'
    if (Buffer.byteLength(file,'utf8') > 32*1024*1024) {
      fail('INVALID_PLAN','/report','移交包超过 32 MiB，无法生成完整文件。原站保持不变。')
    }
    const digest = hash(file)
    assertFresh()
    return {file,digest}
  }
  return {binding,build,assertFresh,inventory:tasks.inventory,counts:source.counts,warnings,errors,
    mappings:addresses.mappings,targets:addresses.targets}
}
