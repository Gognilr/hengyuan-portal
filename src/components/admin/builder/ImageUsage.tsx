import React, { useEffect, useState } from 'react'
import { ChevronRight, CircleCheck, Crop, Images, PanelsTopLeft, ShieldCheck } from 'lucide-react'
import type { FootageImageUse } from '../../../lib/builder/footage-contract'
import type { DeliveryImageUse } from '../../../lib/builder/delivery-contract'
import type { SampleImageUse } from '../../../lib/builder/technical-contract'
import type { RecordImageUse } from '../../../lib/builder/page-images'
import { validGradeCode } from '../../../lib/site/materials/grade-matrix'
import { validFormKey } from '../../../lib/trust/document-policy'
import type { BuilderAccess, Locale, SiteContext } from './contracts'
import { accessLost, api, isObject, isRevision, numericId, validSegment } from './transport'
import { recordKinds, recordLink, recordPositions, recordUses } from './image-details'
import { Notice } from './ui'
import s from './studio.module.css'
import css from './image-library.module.css'

export type LocateImage = (pageId: string, locale: Locale, blockKey: string, slot: string) => void
type Usage = {
  pageId: string; title: string; blockKey: string; slot: string; label: string
  scope: Locale | 'shared'; device: 'common' | 'desk' | 'tablet' | 'phone'
  hidden: boolean; editable: boolean; revision: number; stage: 'draft' | 'published'
  devices?: ('desk' | 'tablet' | 'phone')[]
}
const device = { common: '通用', desk: '电脑', tablet: '平板', phone: '手机' }
const scope = { zh: '中文', en: '英文', shared: '本站共用' }
type AccountUse = {
  label: string; position: string; revision: number; enabled: boolean; stage: 'draft' | 'published'
}

function readUses(body: unknown, siteId: string, locale: Locale, id: number): Usage[] | undefined {
  if (!isObject(body) || body.siteId !== siteId || body.locale !== locale || body.mediaId !== id ||
      !Array.isArray(body.uses) || !body.uses.every((item): item is Usage =>
        isObject(item) && numericId(item.pageId) && isRevision(item.revision) &&
        typeof item.title === 'string' && typeof item.label === 'string' &&
        validSegment(item.blockKey) && (item.slot === 'media' ||
          item.slot === 'locations.left.media' || item.slot === 'locations.right.media') &&
        (item.scope === locale || item.scope === 'shared') &&
        typeof item.device === 'string' && Object.hasOwn(device, item.device) &&
        (item.devices === undefined || Array.isArray(item.devices) && item.devices.length <= 3 &&
          item.devices.every(d => d === 'desk' || d === 'tablet' || d === 'phone')) &&
        typeof item.hidden === 'boolean' && typeof item.editable === 'boolean' &&
        (item.stage === 'draft' || item.stage === 'published'))) return
  return body.uses
}

/** Each detail view is keyed by site, language, image and version. Never keep a
 * previous image's locations on screen during a new read. */
export function ImageUsage({ request, session, site, locale, id, locate, onCount }: BuilderAccess & {
  site: SiteContext; locale: Locale; id: number; locate?: LocateImage; onCount: (id: number, count: number) => void
}) {
  const [uses, setUses] = useState<Usage[]>()
  const [accounts,setAccounts] = useState<AccountUse[]>([])
  const [footage,setFootage] = useState<FootageImageUse[]>([])
  const [delivery,setDelivery] = useState<DeliveryImageUse[]>([])
  const [samples,setSamples] = useState<SampleImageUse[]>([])
  const [records,setRecords] = useState<RecordImageUse[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState(-1)
  const { onAccessLost } = session
  const siteId = site.id
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(); setFailed(true) }, 15000)
    const path = api + '/sites/' + siteId + '/images/' + locale + '/usage/' + id
    async function read() {
      try {
        const reply = await request({ method: 'GET', path }, controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status) && reply.status !== 404) { onAccessLost(); return }
        const rows = reply.status === 200 && readUses(reply.body, siteId, locale, id)
        if (!rows) { setFailed(true); return }
        const refs = isObject(reply.body) ? reply.body.accounts ?? [] : []
        if (!Array.isArray(refs) || !refs.every((ref): ref is AccountUse => isObject(ref) &&
            typeof ref.label === 'string' && typeof ref.position === 'string' && isRevision(ref.revision) &&
            typeof ref.enabled === 'boolean' && (ref.stage === 'draft' || ref.stage === 'published'))) {
          setFailed(true)
          return
        }
        const albums = isObject(reply.body) ? reply.body.footage ?? [] : []
        if (!Array.isArray(albums) || !albums.every((ref): ref is FootageImageUse => isObject(ref) &&
            isRevision(ref.id) && typeof ref.title === 'string' && isRevision(ref.revision) &&
            (ref.stage === 'draft' || ref.stage === 'published') &&
            (ref.position === 'poster' ? ref.index === null :
              (ref.position === 'photo' || ref.position === 'cover') && isRevision(ref.index)))) {
          setFailed(true)
          return
        }
        const forms = isObject(reply.body) ? reply.body.delivery ?? [] : []
        if (!Array.isArray(forms) || !forms.every((ref):ref is DeliveryImageUse => isObject(ref) &&
            isRevision(ref.productId) && typeof ref.productName === 'string' && validFormKey(ref.formKey) &&
            typeof ref.formName === 'string' && isRevision(ref.revision) &&
            (ref.stage === 'draft' || ref.stage === 'published'))) {
          setFailed(true)
          return
        }
        const items = isObject(reply.body) ? reply.body.samples ?? [] : []
        if (!Array.isArray(items) || !items.every((item):item is SampleImageUse => isObject(item) &&
            isRevision(item.productId) && typeof item.productName==='string' && validGradeCode(item.sampleId) &&
            typeof item.name==='string' && isRevision(item.revision) &&
            (item.stage==='draft' || item.stage==='published'))) {
          setFailed(true)
          return
        }
        const business = isObject(reply.body) && recordUses(reply.body.records)
        if (!business) { setFailed(true); return }
        setRecords(business)
        setSamples(items)
        setDelivery(forms)
        setFootage(albums)
        setAccounts(refs)
        setUses(rows)
        setPicked(rows.findIndex(row => row.editable))
        onCount(id, rows.length + refs.length + albums.length + forms.length + items.length + business.length)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally { clearTimeout(timer) }
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [attempt, id, locale, onAccessLost, onCount, request, siteId])
  const selected = uses?.[picked]
  const total = (uses?.length ?? 0) + accounts.length + footage.length + delivery.length + samples.length + records.length
  return <section className={css.uses} aria-label="引用位置">
    <div className={s.split}>
      <h3>可见引用 {uses && !failed && total > 0 && <span className={css.count}>{total}</span>}</h3>
      <small>{scope[locale]} · 含共用图位</small>
    </div>
    <small className={css.coverage}>仅统计{site.name}内有权查看的图位，草稿与已发布记录分别计数。登记的图片可能未在前台显示。
      其他语言、历史版本、静态链接等未完整核对，请勿据此删除图片。</small>
    {!failed && records.map(ref => <a key={[ref.kind,ref.id,ref.stage,ref.position,ref.stopIndex].join('/')}
      href={recordLink(ref,locale,siteId)} target="_blank" rel="noopener noreferrer" className={css.usage}>
      <Images size={16} /><span>{ref.kind==='page' && ref.position==='cover' ? '期刊' : recordKinds[ref.kind]}{recordPositions[ref.position]}
        {ref.position==='stop' && ' · 点位 '+ref.stopIndex} · {ref.title || '未填'+scope[locale]+'标题'} #{ref.id}
        <small>{scope[locale]} · 共用图位 · {ref.stage==='draft' ? '草稿' : '已发布记录'}
          {ref.englishUnpublished && ' · 英文未发布'}
          {ref.revision ? ' · 图片 v'+ref.revision : ref.position!=='share' && ' · 图片版本未记录'}</small>
        <small>打开{recordKinds[ref.kind]}档案</small>
      </span><ChevronRight size={16} />
    </a>)}
    {!failed && accounts.map((ref,index) => <div className={css.usage} key={index}>
      <ShieldCheck size={16} /><span>官方原码 · {ref.label}
        <small>{ref.position === 'footer' ? '全站页脚' : ref.position.replace('contact:','联系页 #').replace('sidebar:','侧栏 · 页面 #')}
          {' · '}{ref.stage === 'draft' ? '草稿' : '已发布'} · 原件 v{ref.revision}{!ref.enabled && ' · 已关闭'}</small>
        <small>请在“社交账号与二维码”按位置换码，保留完整原件。</small>
      </span>
    </div>)}
    {!failed && footage.map(ref => <div className={css.usage} key={[ref.id,ref.stage,ref.position].join('/')}>
      <Images size={16} /><span>相册与视频 · {ref.title}
        <small>{ref.position === 'poster' ? '视频海报' : '第 ' + ref.index + ' 张' + (ref.position === 'cover' ? ' · 封面' : '')}
          {' · '}{ref.stage === 'draft' ? '草稿' : '已发布'} · 影像 v{ref.revision}</small>
        <small>请在“相册与视频”中按位置更换图片。</small>
      </span>
    </div>)}
    {!failed && delivery.map(ref => <div className={css.usage} key={[ref.productId,ref.formKey,ref.stage].join('/')}>
      <Images size={16}/><span>交付形态 · {ref.productName} #{ref.productId} · {ref.formName}
        <small>{ref.formKey} · {ref.stage === 'draft' ? '草稿' : '已发布'} · 图片 v{ref.revision}</small>
        <small>请在“物质、形态与包装”中按形态更换图片。</small>
      </span>
    </div>)}
    {!failed && samples.map(ref => <div className={css.usage} key={JSON.stringify([ref.productId,ref.sampleId,ref.stage])}>
      <Images size={16}/><span>样品 · {ref.productName} #{ref.productId} · {ref.name}
        <small>{ref.sampleId} · {ref.stage==='draft' ? '草稿' : '已发布'} · 图片 v{ref.revision}</small>
        <small>请在“用途、牌号与技术指标”中更换样品原图。</small>
      </span>
    </div>)}
    {failed ? <Notice tone="warning">引用位置读取失败。
      <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1) }}>重试</button>
    </Notice> : !uses ? <small role="status">正在读取引用位置…</small> :
      total===0 ? <small role="status">当前可见范围内未发现引用，无法判断全站使用情况。</small> : uses.map((use, index) => {
        const selected = index === picked
        const text = <><PanelsTopLeft size={16} />
          <span>{use.title || '页面 #' + use.pageId} · {use.label || use.slot}
            <small>区段 {use.blockKey}</small>
            <small>{scope[use.scope]} · {device[use.device]} · {use.stage === 'draft' ? '草稿' : '已发布'} v{use.revision}
              {use.hidden ? ' · 隐藏区段' : ''}{!use.editable ? ' · 只读' : ''}</small>
            {use.devices && <small>{use.devices.length ? '显示于' + use.devices.map(d => device[d]).join('、') : '当前各端均未采用'}</small>}
          </span>
        </>
        return locate && use.editable ?
          <button type="button" key={index} className={css.usage} aria-pressed={selected} onClick={() => setPicked(index)}>
            {text}{selected ? <><b>已选</b><CircleCheck size={17} /></> : <ChevronRight size={16} />}
          </button> : <div key={index} className={css.usage}>{text}</div>
      })}
    {locate && selected?.editable && <>
      <div className={css.tip}><Notice>可单独调整手机焦点。保存到草稿后，先预览再发布。</Notice></div>
      <div className={css.end}>
        <small><ShieldCheck size={15} />仅替换选中位置，保留共享原图</small>
        <button type="button" className={s.primary} onClick={() =>
          locate(selected.pageId, locale, selected.blockKey, [selected.slot, selected.scope, selected.device].join('/'))}>
          <Crop size={17} />裁切与替换
        </button>
      </div>
    </>}
  </section>
}
