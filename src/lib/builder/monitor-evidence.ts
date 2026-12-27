import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { liveCase } from '../intake/desk-history'
import { fail, id, signature } from './command-utils'
import { continuityActions } from './continuity-contract'
import { exchangeActions } from './exchange-contract'
import { exitActions } from './exit-contract'
import { monitorQueues, type AuditEntry, type NotificationSummary } from './monitor-contract'
import { database, firstRow, isBuilderTransaction } from './store'
import { tlsActions } from './tls-contract'

type DB = Awaited<ReturnType<typeof database>>
type Channel = NotificationSummary['channel']
type NoticeEvidence = {failed:string[];sent:Map<string,string>;firstFailure:string|null}
type NoticeRow = {
  id:number;record_id:number;notification:'pending'|'sent'|'failed';attempts:number
  received:string|null;attempted:string|null;firstFailure:string|null
}
const channels = Object.keys(monitorQueues) as Channel[]
const pageSize = 100
const noticeBatch = 512

function timestamp(value:string|null) {
  if (!value) return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? value : null
}

// Match the ordinary desk's source and retention boundaries. Neither the
// notification flag alone nor an earlier attempt proves delivery of this case.
async function notifications(db:DB,siteId:string,transfer:number,since:string|null,channel:Channel) {
  const relation = channel === 'form' ? sql`form_submissions` : channel === 'supplier' ? sql`suppliers` : sql`inquiries`
  const scope = channel === 'form' ? sql`c.form_id=r.form_id AND r.form_id>0`
    : channel === 'supplier' ? sql`c.form_id IS NULL AND r.status IN ('pending','reviewing','approved','rejected')`
    : sql`c.form_id IS NULL AND r.category=${channel} AND COALESCE(r.is_anonymous,0)=0
      AND NOT EXISTS (SELECT 1 FROM intake_cases other WHERE other.record_id=r.id
        AND other.kind=${channel === 'career' ? 'inquiry' : 'career'})`
  const internal:NoticeEvidence = {failed:[],sent:new Map(),firstFailure:null}
  let cursor = 0, total = 0
  let lastAt:string|null = null, lastSuccess:string|null = null
  let version = signature('monitor-notifications',{siteId,transfer,channel})
  // Fold a bounded page at a time. A replacement with the same counts cannot
  // inherit an incident decision or discharge the original failed reminder.
  while (true) {
    const rows = await db.all<NoticeRow>(sql`
      SELECT c.id,c.record_id,c.notification,c.attempts,
        strftime('%Y-%m-%dT%H:%M:%fZ',r.created_at) AS received,
        CASE WHEN c.notification='failed' THEN (
          SELECT MIN(f.at) FROM intake_attempts f WHERE f.case_id=c.id AND f.outcome='failed'
          AND julianday(f.at)>=julianday(r.created_at) AND julianday(f.at)<=julianday('now')
        ) END AS firstFailure,
        CASE WHEN a.at=c.notified_at AND a.attempt>0 AND a.outcome=c.notification
          AND julianday(a.at)>=julianday(r.created_at)
          AND strftime('%Y-%m-%dT%H:%M:%fZ',a.at)=a.at AND julianday(a.at)<=julianday('now')
          THEN a.at END AS attempted
      FROM intake_cases c JOIN ${relation} r ON r.id=c.record_id AND r.site_id=c.site_id
      LEFT JOIN intake_attempts a ON a.case_id=c.id AND a.attempt=c.attempts
      WHERE c.site_id=${+siteId} AND c.kind=${channel} AND c.id>${cursor} AND ${scope} AND ${liveCase}
        AND c.request_key IS NOT NULL AND c.notification IN ('pending','sent','failed')
        ${since ? sql`AND julianday(r.created_at)>julianday(${since})` : sql``}
      ORDER BY c.id LIMIT ${noticeBatch}`)
    if (!rows.length) break
    version = signature('monitor-notification-page',{version,rows})
    total += rows.length
    for (const row of rows) {
      if (!Number.isSafeInteger(row.id) || row.id <= cursor) fail('RETRY_LATER')
      cursor = row.id
      const at = timestamp(row.attempted) ?? timestamp(row.received)
      if (at && (!lastAt || at > lastAt)) lastAt = at
      const sent = row.notification === 'sent' && timestamp(row.attempted)
      if (sent && (!lastSuccess || sent > lastSuccess)) lastSuccess = sent
      if (row.notification === 'failed') {
        const began = timestamp(row.firstFailure) ?? at
        if (!began) fail('RETRY_LATER')
        if (!internal.firstFailure || began < internal.firstFailure) internal.firstFailure = began
      }
      if (sent || row.notification === 'failed') {
        const fingerprint = signature('monitor-accepted-case',{
          siteId,transfer,channel,caseId:row.id,recordId:row.record_id,received:row.received,
        })
        if (sent) internal.sent.set(fingerprint,sent)
        else internal.failed.push(fingerprint)
      }
    }
    if (rows.length < noticeBatch) break
  }
  const delivered = internal.sent.size, failed = internal.failed.length
  const summary:NotificationSummary = {channel,total,delivered,failed,pending:total-delivered-failed,
    lastAt,lastSuccess,version}
  return {summary,internal}
}

const categories = new Map(Object.entries({
  site:'站点',page:'页面',account:'授权',post:'新闻', 'news-display':'新闻展示',product:'产品',
  supply:'供应',substance:'物质',document:'文档',certificate:'资质',media:'素材',footage:'影像',
  profiles:'企业资料',units:'成员单位',sharing:'资料许可',market:'业务发布',
  domain:'域名模拟',tls:'证书模拟',continuity:'隔离恢复安排',schedule:'定时作业',
  exchange:'本机数据交换',offboard:'站点移交与退出',
  'edition-target':'批量作业','edition-page-lock':'页面锁版','edition-policy':'站点配额与锁版',
}))
const actions = new Map(Object.entries({
  create:'新建',pause:'暂停站点',resume:'恢复开放',brand:'调整品牌',save:'保存草稿',restore:'生成恢复稿',
  publish:'发布','save-en-title':'校对英文标题','save-site-en':'保存英文设置','page-copy':'复制页面',
  'page-create':'创建页面','page-unpublish':'撤下页面','settings-draft':'保存设置','settings-publish':'发布设置',
  'directory-draft':'保存目录','directory-publish':'发布目录','release-rule':'调整核对规则',
  'release-submitted':'提交核对','release-approved':'核对通过','release-returned':'退回修改','release-withdrawn':'撤回提审',
  bind:'增加授权',revoke:'撤销授权',handover:'交接授权',
  'edition-policy':'调整站点策略','edition-pin':'调整锁版','edition-check':'作业预检','edition-pilot':'单站试点',
  'edition-apply':'应用配置','edition-skip':'跳过本站','edition-retry':'重试本站','edition-restore':'恢复配置草稿',
  'schedule-queued':'安排发布','schedule-published':'执行发布','schedule-expired':'结束有效期',
  'schedule-superseded':'被新版本替代','schedule-cancelled':'取消计划','schedule-paused':'暂停计划',
  'domain-apply':'申请绑定','domain-cancel':'取消申请','domain-approve':'核准申请','domain-requestDetach':'申请解绑',
  'domain-requestPrimary':'申请主域名','domain-reject':'退回申请','domain-rollback':'回退入口',
  'domain-activateAlias':'启用别名','domain-observe':'登记观测','domain-expiry':'登记有效期',
  'domain-filing':'核对备案','domain-switch':'切换主域名','domain-detach':'解除绑定',
  'news-translate':'翻译','news-proof':'校对','news-claim':'领取任务','news-defer':'延期处理',
  'news-return':'退回修改','news-rules':'调整展示规则','news-publishRules':'发布展示规则',
  'sharing-link':'建立互链','sharing-request':'申请许可','sharing-offer':'提供许可','sharing-accept':'接受许可',
  'sharing-revoke':'撤销许可','document-approve':'核准文档','document-upload':'上传文档',
  'image-upload':'上传图片','image-license':'调整图片授权','image-revoke':'撤销图片授权',
  'footage-license':'调整影像授权','footage-revoke':'撤销影像授权','certificate-renew':'续期',
  'certificate-discard':'放弃草稿','market-cancel':'取消计划','market-schedule':'核准排期',
  'assist-reference':'按参考资料创建','assist-revise':'辅助修改','assist-translate':'辅助翻译',
  'assist-undo':'撤销辅助修改','assist-undo-title':'撤销标题翻译',
}))
for (const [prefix,labels] of Object.entries({tls:tlsActions,continuity:continuityActions,exchange:exchangeActions,offboard:exitActions})) {
  for (const [name,label] of Object.entries(labels)) actions.set(prefix+'-'+name,label)
}
for (const kind of ['news','market','document','certificate','delivery','technical','supply',
  'profiles','units','footage','sharing','journal','tour','application','assist']) {
  for (const [name,label] of Object.entries({create:'新建',save:'保存草稿',submit:'提交核对',publish:'发布',
    withdraw:'撤下内容',restore:'生成恢复稿'})) actions.set(kind+'-'+name,label)
}
const outcomes = new Map(Object.entries({
  success:'已完成',recorded:'已登记',failure:'未完成',failed:'失败',blocked:'已阻止',
  ready:'预检就绪',conflict:'存在冲突',skipped:'已跳过',
}))

type Event = {
  id:string; kind:string; action:string; outcome:string; at:string; actor:string; target:string
  before:number|null; after:number|null; requestOk:number; job:number|null
}
const numeric = (value:string) => /^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(+value)

function entry(row:Event):AuditEntry {
  const at = timestamp(row.at)
  const category = categories.get(row.kind)
  const action = actions.get(row.action)
  const outcome = outcomes.get(row.outcome)
  const {before,after,job} = row
  const revision = after !== null && Number.isSafeInteger(after) && after > 0 &&
    (before === null || Number.isSafeInteger(before) && before >= 0 && before <= after)
    ? before === after || before === null ? 'v'+after : 'v'+before+' → v'+after : ''
  const auto = row.kind === 'schedule' && !['schedule-queued','schedule-cancelled'].includes(row.action)
  const actor = numeric(row.actor) ? (auto ? '系统 · 计划账号 ' : '账号 ')+row.actor : ''
  const task = job !== null && Number.isSafeInteger(job) && job > 0 ? '作业 '+job+' · ' : ''
  const jobMissing = (row.kind === 'edition-target' ||
    ((row.kind === 'site' || row.kind === 'page') && row.action.startsWith('edition-'))) && !task
  const target = row.kind === 'exchange' ? '本站连接' : row.kind === 'tls' ? '本站证书绑定' : row.kind === 'market' ? '本站业务记录' :
    numeric(row.target) && category ? (row.kind === 'edition-target' ? '' : task)+category+' '+row.target : ''
  return {id:row.id,at:at ?? '',category:category ?? '待核对',action:action ?? '操作待核对',
    actor:actor || '未记录',target:target || '未记录',outcome:outcome ?? '记录缺失',revision:revision || '未记录',
    gap:!at || !category || !action || !actor || !target || !outcome || !revision || !row.requestOk || jobMissing}
}

// Select only site-local metadata. Never return a request key, domain name,
// binding identifier, account reason, grant body, job report or release snapshot.
async function auditEvents(db:DB,siteId:string,transfer:number,since:string|null) {
  const rows = await db.all<Event>(sql`
    WITH referencesToCheck AS (
      SELECT 'schedule-' || id AS ref,
        CASE WHEN scope='market' AND version=1 THEN 'market' ELSE 'schedule' END AS kind,
        CASE WHEN scope='market' AND version=1 THEN
          CASE WHEN state='queued' THEN 'market-schedule' ELSE 'market-publish' END
          ELSE 'schedule-' || state END AS action,
        CASE WHEN scope='market' AND version=1 THEN object_id ELSE CAST(id AS TEXT) END AS target,
        event_id AS receipt,changed_at AS at
      FROM release_schedules WHERE site_id=${siteId}
      UNION ALL
      SELECT 'release-' || id,'site',CASE WHEN state='published' THEN 'publish' ELSE 'release-' || state END,
        site_id,CASE WHEN json_valid(snapshot) THEN json_extract(snapshot,'$.eventId') END,changed_at
      FROM release_changes WHERE site_id=${siteId}
    )
    SELECT CAST(id AS TEXT) AS id,object_kind AS kind,action,outcome,time AS at,actor_id AS actor,
      CASE WHEN object_kind IN ('tls','market','exchange') THEN '' ELSE object_id END AS target,from_rev AS before,to_rev AS after,
      length(request_id) BETWEEN 8 AND 64 AND request_id NOT GLOB '*[^a-zA-Z0-9_-]*' AS requestOk,
      CASE WHEN action LIKE 'edition-%' AND json_valid(details) THEN
        (SELECT t.job_id FROM edition_targets t WHERE t.site_id=${+siteId}
          AND t.job_id=json_extract(details,'$.jobId')) END AS job,
      id AS sequence
    FROM builder_events WHERE site_id=${siteId} AND id>${transfer}
      AND object_kind IN (SELECT value FROM json_each(${JSON.stringify([...categories.keys()])}))
      AND (object_kind<>'account' OR CASE WHEN json_valid(details) THEN
        json_extract(details,'$.grant.site')=${+siteId} AND json_extract(details,'$.grant.duty') IN
        ('site_admin','site_editor','publisher','designer','uploader','analyst','history_reader','news_translator',
         'technical_editor','technical_publisher','delivery_editor','delivery_publisher','supply_editor',
         'supply_reviewer','sharing_manager','link_editor','channel_editor','quality','run_auditor','responder',
         'integrator','custodian') END)
    UNION ALL
    SELECT ref,kind,action,'',at,'',CASE WHEN kind='market' THEN '' ELSE target END,NULL,NULL,0,NULL,0 FROM referencesToCheck r
      WHERE ${since ? sql`julianday(r.at)>julianday(${since}) AND` : sql``}
        NOT EXISTS (SELECT 1 FROM builder_events e WHERE e.site_id=${siteId} AND e.id>${transfer}
          AND e.id=r.receipt AND e.action=r.action AND
          ((r.kind IN ('schedule','market') AND e.object_kind=r.kind AND e.object_id=r.target) OR
           (r.kind='site' AND e.object_kind IN ('site','page'))))
    ORDER BY at DESC,sequence DESC,id DESC LIMIT ${pageSize+1}`)
  const audit = rows.slice(0,pageSize).map(entry)
  return {audit,gaps:audit.filter(event=>event.gap).length,truncated:rows.length>pageSize}
}

export async function monitorEvidence(req:PayloadRequest,siteId:string,transfer:number,audit:boolean):
  Promise<{audit:AuditEntry[];gaps:number;truncated:boolean;notifications:NotificationSummary[]
    internal:Partial<Record<Channel,NoticeEvidence>>}> {
  if (!req.user || !await isBuilderTransaction(req)) fail('DENIED')
  const db = await database(req)
  const boundary = transfer ? await firstRow<{time:string}>(db,sql`SELECT time FROM builder_events
    WHERE site_id=${id(siteId)} AND id=${transfer} AND object_kind='site' AND action='transfer' AND outcome='success'`) : null
  const since = timestamp(boundary?.time ?? null)
  if (transfer && !since) fail('RETRY_LATER')
  const allowedNotices = can(req.user,'notificationIncident',siteId,'sites') ||
    can(req.user,'synthetic',siteId,'sites') || can(req.user,'manualCheck',siteId,'sites')
  const visible = (channel:Channel) => allowedNotices && can(req.user,'statistics',siteId,channel)
  const summaries:NotificationSummary[] = []
  const internal:Partial<Record<Channel,NoticeEvidence>> = {}
  for (const channel of channels) {
    if (!visible(channel)) continue
    const evidence = await notifications(db,siteId,transfer,since,channel)
    summaries.push(evidence.summary)
    internal[channel] = evidence.internal
  }
  const allowed = () => audit && can(req.user,'runAudit',siteId,'sites')
  const events = allowed() ? await auditEvents(db,siteId,transfer,since) : null
  if (summaries.some(row=>!visible(row.channel))) fail('DENIED')
  return {...(events && allowed() ? events : {audit:[],gaps:0,truncated:false}),notifications:summaries,internal}
}
