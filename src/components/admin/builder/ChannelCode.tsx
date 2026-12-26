import React, { useEffect, useRef, useState } from 'react'
import type { AccountInput } from '../../../lib/builder/channels-contract'
import { photoFileType } from '../../../lib/builder/editorial-image'
import type { ChannelEditorProps } from './ChannelEditors'
import { ChannelDate } from './ChannelFields'
import type { MediaChoice } from './contracts'
import { ImageLibrary } from './ImageLibrary'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './channels.module.css'

type Props = ChannelEditorProps & {
  data: AccountInput
  positions: string[]
  edit: (patch: Partial<AccountInput>) => void
}
type Reader = new (options: { formats: string[] }) => {
  detect: (source: HTMLImageElement) => Promise<{ rawValue: string }[]>
}
type Reading = { width: number; height: number; text?: string; ambiguous?: boolean }

function original(image: MediaChoice, siteId: string) {
  const root = '/api/media/file/'
  if (image.owner.siteId !== siteId || image.brandBackground || !image.src.startsWith(root)) return false
  try {
    const filename = decodeURIComponent(image.src.slice(root.length))
    return photoFileType(filename,image.mimeType) && root + encodeURIComponent(filename) === image.src
  } catch { return false }
}

// Never open a decoded address or send it to another service. The browser
// check supplements the operator's independent scan of the displayed result.
async function readImage(img: HTMLImageElement): Promise<Reading> {
  const size = { width:img.naturalWidth, height:img.naturalHeight }
  const Detector = (window as Window & { BarcodeDetector?: Reader }).BarcodeDetector
  if (!Detector) return size
  try {
    const codes = await new Detector({ formats:['qr_code'] }).detect(img)
    return codes.length > 1 ? { ...size,ambiguous:true } : { ...size,text:codes[0]?.rawValue }
  } catch { return size }
}

function webAddress(text?: string) {
  if (!text || !/^https?:\/\//i.test(text)) return
  try { return new URL(text) } catch { return }
}

function CodePreview({ data, edit, image, positions, locked }: Pick<Props,'data'|'edit'|'positions'|'locked'> & { image: MediaChoice }) {
  const source = useRef<HTMLImageElement>(null)
  const [reading,setReading] = useState<Reading>()
  const [failed,setFailed] = useState(false)
  const [preview,setPreview] = useState<'phone'|'original'>()
  useEffect(() => {
    const img = source.current!
    let active = true
    function check() {
      if (!img.naturalWidth || !img.naturalHeight) { setFailed(true); return }
      void readImage(img).then(result => { if (active) setReading(result) })
    }
    if (img.complete) check()
    else img.addEventListener('load',check)
    return () => { active = false; img.removeEventListener('load',check) }
  },[image.src])

  const decoded = webAddress(reading?.text)
  const registered = webAddress(data.destination)
  const mismatch = decoded && registered && decoded.href !== registered.href
  const invalidSize = reading && image.width && image.height &&
    (reading.width !== image.width || reading.height !== image.height)
  const expired = Date.parse(data.codeUntil) <= Date.now()
  const beyond = data.codeUntil && (data.codeUntil > data.until || image.expiresAt && data.codeUntil > image.expiresAt)
  const blocked = failed || !reading || invalidSize || reading.ambiguous || mismatch || expired || beyond ||
    !data.name.trim() || !data.basis.trim() || !data.purpose.trim() || !data.destination.trim() || !data.codeUntil
  return <>
    <div className={c.figure}>
      <div className={c.code}>
        <img ref={source} src={image.src} width={120} height={120} alt={data.name + '官方原码'}
          referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      </div>
      <div className={s.stack}>
        <strong>{image.label} · #{image.id} · 版本 {image.revision}</strong>
        <small>{reading && '原图 ' + reading.width + ' × ' + reading.height + ' px · '}桌面与平板 120 × 120 px</small>
        <div className={s.row}>
          <button type="button" disabled={failed || !reading} onClick={() => setPreview('phone')}>查看手机放大尺寸</button>
          <button type="button" disabled={failed || !reading} onClick={() => setPreview('original')}>核对原图</button>
        </div>
      </div>
    </div>
    <div>
      <small>来源　{image.source}</small>
      <small>许可　{image.license}{image.expiresAt && ' · 有效至 ' + new Date(image.expiresAt).toLocaleString('zh-CN')}</small>
    </div>
    <fieldset disabled={locked}>
      <ChannelDate label="码图失效时间（本地）" value={data.codeUntil}
        change={codeUntil => edit({ codeUntil,originalChecked:false,displayChecked:false })} />
    </fieldset>
    {(expired || beyond) && <Notice tone="warning">请填写未来的失效时间，且不能超过账号或原件的授权期限。</Notice>}
    <label>原码实际去向
      <input value={data.destination} maxLength={500} readOnly={locked} aria-invalid={!!mismatch}
        onChange={e => edit({ destination:e.target.value,originalChecked:false,displayChecked:false })} />
      <small>{locked ? data.destination : '填写已核对的完整网页地址或应用内账号名称。请勿填写口令或个人信息。'}</small>
    </label>
    {failed || invalidSize ? <Notice tone="warning">原图读取失败或尺寸有变化，请重新选择本站原码。</Notice> :
      !reading ? <small role="status">正在本机读取原码…</small> :
      reading.ambiguous ? <Notice tone="warning">图中检测到多个码，请选择只含一个官方码的原件。</Notice> :
      mismatch ? <Notice tone="warning">原码中的网址与登记去向不一致，请核对原件和登记信息。</Notice> :
      !reading.text ? <Notice>本机未能解码。请人工核对原码、主体与实际去向，确认无误后再试扫成品。</Notice> :
      <small>本机已识别原码{decoded && '，网址主机为 ' + decoded.hostname}。仍需人工核对主体和实际去向。</small>}
    <label className={a.switch}>
      <input type="checkbox" disabled={locked || !!blocked} checked={data.originalChecked} onChange={e =>
        edit({ originalChecked:e.target.checked,displayChecked:false })} />
      已核实官方原码、主体、用途、授权期限及实际去向
    </label>
    <label className={a.switch}>
      <input type="checkbox" disabled={locked || !!blocked || !data.originalChecked || !positions.length} checked={data.displayChecked}
        onChange={e => edit({ displayChecked:e.target.checked })} />
      已用另一台手机试扫所选位置的展示成品，核对结果与登记一致
    </label>
    {preview && <Dialog title={preview === 'phone' ? '手机放大尺寸' : '核对原图'} close={() => setPreview(undefined)}>
      <div className={preview === 'phone' ? c.zoom : c.original}><div className={c.code}>
        <img src={image.src} alt={data.name + '官方原码'} referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      </div></div>
      <small>{preview === 'original' ? image.label + ' · #' + image.id + ' · 版本 ' + image.revision :
        '图宽最多 288 px，窄屏随可用宽度缩小。请按原比例试扫，不要裁切、拉伸或遮挡白边。'}</small>
    </Dialog>}
  </>
}

export function ChannelCode(props: Props) {
  const { site, view, session, request, data, edit, locked, positions } = props
  const [picking,setPicking] = useState(false)
  const [choice,setChoice] = useState<MediaChoice>()
  const [error,setError] = useState('')
  const image = [choice,...view.images].find(item => item && item.id === data.mediaId &&
    item.revision === data.mediaRevision && original(item,site.id) &&
    (!item.expiresAt || Date.parse(item.expiresAt) > Date.now()))
  function assign(item?: MediaChoice) {
    setPicking(false)
    if (locked) return
    if (item && !original(item,site.id)) {
      setError('请使用本站的官方原码，不能使用品牌标志或其他站点的图片。')
      return
    }
    setError('')
    setChoice(item)
    edit({ mediaId:item?.id ?? null, mediaRevision:item?.revision ?? null, codeUntil:'', destination:'',
      originalChecked:false, displayChecked:false })
  }
  return <>
    <div className={a.body + ' ' + c.divider}>
      <div className={s.split}>
        <h3>官方原码</h3>
        <div className={s.row}>
          <button type="button" disabled={locked} onClick={() => setPicking(true)}>
            {site.permissions.upload ? '从本站选择或上传原码' : '从本站选择原码'}
          </button>
          {data.mediaId && <button type="button" disabled={locked} onClick={() => assign()}>撤下码图</button>}
        </div>
      </div>
      {error && <Notice tone="warning">{error}</Notice>}
      {image ? <CodePreview key={image.id + '/' + image.revision} image={image} {...{ data,edit,positions,locked }} /> :
        data.mediaId ? <Notice tone="warning">原码 #{data.mediaId} 版本 {data.mediaRevision} 已不可用。
          请重新选用有效原件，或撤下码图并保留单独核准的公开账号。</Notice> :
        <small>只使用平台提供的官方原件，保留原比例和完整白边。无原码时，只能展示单独核准的公开账号。</small>}
    </div>
    {picking && !locked && <ImageLibrary {...{ site,session,request }} locale={data.locale}
      pageTitle="社交账号与二维码" position="default" positionLabel={positions.join('、') || '官方原码 · 待指定位置'}
      current={data.mediaId} basis={view.basis} shared figure={false}
      close={() => setPicking(false)} apply={assign} />}
  </>
}
