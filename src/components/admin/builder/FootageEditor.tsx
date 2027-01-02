import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { validPhotoText } from '../../../lib/builder/editorial-image'
import {
  footageLimits as limits, type FootageDraft, type FootageEntry, type FootageKind, type FootageLibrary,
} from '../../../lib/builder/footage-contract'
import { language, type Locale, type MediaChoice } from './contracts'
import { assetStatus, expiry, FootageAssets, kindName, statusName } from './FootageAssets'
import { FootageWrite, type FootageAccess, type FootageResult } from './FootageWrite'
import { ImageLibrary } from './ImageLibrary'
import { same } from './merge'
import { Notice } from './ui'
import s from './studio.module.css'
import f from './footage.module.css'

type Props = FootageAccess & FootageResult & {
  entry?:FootageEntry; updated:(next:FootageLibrary) => void; time:number
}
type Placement = 'add' | 'poster' | number
const current = (image:MediaChoice, time:number) => !image.expiresAt || Date.parse(image.expiresAt) > time
export const pageName = (library:FootageLibrary, locale:Locale, id:number) =>
  library.pages.find(page => page.locale === locale && page.id === id)?.title ?? '页面 #' + id + ' 暂不可用'

export function footageWarning(draft:FootageDraft, library:FootageLibrary, locale:Locale, time:number, publish = true) {
  if (!library.pages.some(page => page.locale === locale && page.id === draft.pageId)) return '请选择本站已发布的同一语言页面。'
  if (!validPhotoText(draft.title,limits.title)) return '请填写影像标题。'
  if (publish && !draft.photos.length && !draft.videoId) return '发布前请至少添加一张照片或选择片源。'
  if (draft.photos.length && !draft.photos.some(photo => photo.mediaId === draft.coverId)) return '请设置相册封面。'
  if (draft.photos.some(photo => photo.caption && !validPhotoText(photo.caption,limits.caption))) return '请核对照片题注，或将题注留空。'
  if (draft.photos.some(photo => !library.images.some(image => image.id === photo.mediaId && current(image,time))))
    return '相册里有不可用的图片，请重选或移除。'
  if (draft.posterId && !library.images.some(image => image.id === draft.posterId && current(image,time)))
    return '海报已不可用，请重选或移除。'
  if (!draft.videoId && (draft.posterId || draft.captionsId)) return '海报和字幕需要片源。'
  if (draft.videoId && !draft.transcript.trim()) return '请补全视频文字稿，供影片无法播放时阅读。'
  for (const kind of ['video','captions'] as const) {
    const id = kind === 'video' ? draft.videoId : draft.captionsId
    if (id && !library.assets.some(asset => asset.id === id && asset.locale === locale && asset.kind === kind &&
        assetStatus(asset,time) === 'active')) return kindName[kind] + '不可用，请核对授权或更换。'
  }
}

function Picture({ image,id }: { image?:MediaChoice; id:number }) {
  const [failed,setFailed] = useState(false)
  return <div className={s.imageSummary}>
    {image && !failed && <img src={image.src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
    <div>
      <strong>#{id} · {image ? image.label : '图片不可用'}</strong>
      {failed && <small>预览失败，请重新选图。</small>}
      {image && <small>{image.source} · {image.license} · {expiry(image.expiresAt)}</small>}
    </div>
  </div>
}

export function FootageEditor(props:Props) {
  const { entry,library,locale,site,request,session,time } = props
  const pages = library.pages.filter(page => page.locale === locale)
  const [initial] = useState<FootageDraft>(() => entry?.draft ?? {
    title:'',pageId:pages.length === 1 ? pages[0].id : 0,photos:[],coverId:null,videoId:null,
    posterId:null,captionsId:null,transcript:'',
  })
  const [draft,setDraft] = useState(initial)
  const [picked,setPicked] = useState<MediaChoice[]>([])
  const [place,setPlace] = useState<Placement>()
  const [error,setError] = useState('')
  const [upload,setUpload] = useState<FootageKind>()
  const images = [...picked,...library.images.filter(image => !picked.some(item => item.id === image.id))]
  const photo = (id:number) => images.find(image => image.id === id && current(image,time))
  const changed = !same(initial,draft)
  const obsolete = entry ? !library.entries.some(row => row.id === entry.id && row.version === entry.version &&
    row.locale === locale && row.canEdit) : !library.canCreate
  const warning = obsolete ? '当前影像版本或权限有变，请保留输入并重新读取。' :
    footageWarning(draft,{ ...library,images },locale,time,false)
  const update = (patch:Partial<FootageDraft>) => setDraft(old => ({ ...old,...patch }))
  const oldId = place === 'poster' ? draft.posterId : typeof place === 'number' ? place : null
  function choose(image:MediaChoice) {
    setPlace(undefined)
    if (place !== 'poster' && image.id !== oldId && draft.photos.some(item => item.mediaId === image.id)) {
      setError('这张图片已在相册中，原有题注和顺序已保留。')
      return
    }
    setError('')
    setPicked(old => [image,...old.filter(item => item.id !== image.id)])
    if (place === 'poster') update({ posterId:image.id })
    else if (place === 'add') update({
      photos:[...draft.photos,{ mediaId:image.id,caption:'' }],coverId:draft.coverId ?? image.id,
    })
    else update({
      photos:draft.photos.map(item => item.mediaId === place ? { ...item,mediaId:image.id } : item),
      coverId:draft.coverId === place ? image.id : draft.coverId,
    })
  }
  function move(index:number, offset:number) {
    const photos = draft.photos.slice()
    const [item] = photos.splice(index,1)
    photos.splice(index+offset,0,item)
    update({ photos })
  }
  function remove(id:number) {
    const photos = draft.photos.filter(item => item.mediaId !== id)
    update({ photos,coverId:id === draft.coverId ? photos[0]?.mediaId ?? null : draft.coverId })
  }
  function select(kind:FootageKind, id:number | null) {
    if (kind === 'captions') update({ captionsId:id })
    else update({ videoId:id })
  }
  function assetField(kind:FootageKind) {
    const selected = kind === 'video' ? draft.videoId : draft.captionsId
    const assets = library.assets.filter(item => item.locale === locale && item.kind === kind)
    const asset = assets.find(item => item.id === selected)
    return <div className={s.stack}>
      <div className={f.choice}>
        <label>{kindName[kind]}
          <select value={selected ?? ''} onChange={e => select(kind,Number(e.target.value) || null)}>
            <option value="">不使用{kindName[kind]}</option>
            {selected && !asset && <option value={selected} disabled>#{selected} · 不可用</option>}
            {assets.map(item => <option key={item.id} value={item.id} disabled={assetStatus(item,time) !== 'active'}>
              {item.name} · #{item.id} · {statusName[assetStatus(item,time)]}
            </option>)}
          </select>
        </label>
        {library.canUpload && <button type="button" onClick={() => setUpload(kind)}><SymbolIcon name="upload"/>上传{kindName[kind]}</button>}
      </div>
      {asset && <small>来源　{asset.source}　许可　{asset.license}　失效　{expiry(asset.expiresAt)}</small>}
    </div>
  }
  return <FootageWrite {...props} title={entry ? '编辑影像' : '新建影像'} label="保存草稿" wide
    changed={changed} valid={changed && !warning}
    prepare={requestId => ({
      requestId,locale,action:'save',id:entry?.id ?? null,version:entry?.version ?? 0,
      draft:{ ...draft,title:draft.title.trim(),photos:draft.photos.map(item => ({ ...item,caption:item.caption.trim() })) },
    })}>
    {locked => <>
      <fieldset disabled={locked || obsolete} className={s.stack}>
        <legend>{site.name} · {language(locale)}{entry && ' · 版本 ' + entry.version}</legend>
        <div className={f.columns}>
          <label>影像标题<input required maxLength={limits.title} value={draft.title}
            onChange={e => update({ title:e.target.value })} /></label>
          <label>展示页面
            <select value={draft.pageId} required onChange={e => update({ pageId:Number(e.target.value) })}>
              <option value={0}>选择本站已发布页面</option>
              {!!draft.pageId && !pages.some(page => page.id === draft.pageId) &&
                <option value={draft.pageId} disabled>原页面 #{draft.pageId} 暂不可用</option>}
              {pages.map(page => <option key={page.id} value={page.id}>{page.title} · #{page.id}</option>)}
            </select>
          </label>
        </div>
        <div className={f.columns}>
          <section className={s.stack} aria-label="相册">
            <div className={s.split}>
              <h3>相册 · {draft.photos.length} / {limits.photos}</h3>
              <button type="button" disabled={draft.photos.length >= limits.photos} onClick={() => setPlace('add')}>
                <SymbolIcon name="add_photo_alternate"/>添加照片
              </button>
            </div>
            {error && <Notice tone="warning">{error}</Notice>}
            {draft.photos.map((item,index) => <div key={item.mediaId} className={f.photo}>
              <Picture key={item.mediaId} id={item.mediaId} image={photo(item.mediaId)} />
              <label>第 {index + 1} 张题注
                <input maxLength={limits.caption} value={item.caption} onChange={e => update({
                  photos:draft.photos.map(row => row === item ? { ...row,caption:e.target.value } : row),
                })} />
              </label>
              <div className={s.row} role="group" aria-label={'第 ' + (index + 1) + ' 张照片'}>
                <label className={s.check}>
                  <input type="radio" name="footage-cover" checked={draft.coverId === item.mediaId}
                    onChange={() => update({ coverId:item.mediaId })} />封面
                </label>
                <button type="button" disabled={!index} onClick={() => move(index,-1)}>上移</button>
                <button type="button" disabled={index === draft.photos.length-1} onClick={() => move(index,1)}>下移</button>
                <button type="button" onClick={() => setPlace(item.mediaId)}>换图</button>
                <button type="button" onClick={() => remove(item.mediaId)}>移除</button>
              </div>
            </div>)}
            {!draft.photos.length && <small>可单独发布视频。选入的第一张照片默认用作封面。空草稿仅保存，不可发布。</small>}
          </section>
          <section className={s.stack} aria-label="视频">
            <h3>视频</h3>
            {assetField('video')}
            {(draft.videoId || draft.captionsId || draft.posterId || draft.transcript) ? <>
              {assetField('captions')}
              {draft.posterId && <Picture key={draft.posterId} id={draft.posterId} image={photo(draft.posterId)} />}
              <div className={s.row}>
                <button type="button" onClick={() => setPlace('poster')}>{draft.posterId ? '更换' : '选择'}海报</button>
                {draft.posterId && <button type="button" onClick={() => update({ posterId:null })}>移除海报</button>}
              </div>
              <label>视频文字稿
                <textarea rows={8} required={!!draft.videoId} maxLength={limits.transcript} value={draft.transcript}
                  onChange={e => update({ transcript:e.target.value })} />
                <small>播放失败时，访客仍可阅读文字稿并浏览相册。更换片源后请核对字幕、海报和文字稿。</small>
              </label>
            </> : <small>只发布相册时，片源留空即可。</small>}
          </section>
        </div>
      </fieldset>
      {warning && <Notice tone="warning">{warning}</Notice>}
      {place !== undefined && <ImageLibrary {...{site,session,request,locale}} position={place === 'add' ? 'insert' : 'default'}
        positionLabel={place === 'poster' ? '视频海报' : place === 'add' ? '新增相册照片' : '替换相册照片'}
        basis={entry?.version ?? 0} current={oldId} shared figure={false}
        pageTitle={draft.title || '新建影像'} close={() => setPlace(undefined)} apply={choose} />}
      {upload && <FootageAssets {...props} kind={upload} close={() => setUpload(undefined)}
        done={(next,receipt) => { props.updated(next); select(upload,receipt.id); setUpload(undefined) }} />}
    </>}
  </FootageWrite>
}
