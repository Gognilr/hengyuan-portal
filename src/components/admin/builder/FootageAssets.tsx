import React, { useState } from 'react'
import { validPhotoText } from '../../../lib/builder/editorial-image'
import {
  footageLimits, type FootageAsset, type FootageKind, type FootageLibrary, type FootageRights,
} from '../../../lib/builder/footage-contract'
import { language } from './contracts'
import { FootageWrite, type FootageAccess, type FootageResult } from './FootageWrite'
import { same } from './merge'
import { Notice } from './ui'
import s from './studio.module.css'

export const kindName = { video:'片源',captions:'字幕' }
export const statusName = { active:'已授权',expired:'已过期',revoked:'已撤回',missing:'原件缺失' }
export function assetStatus(asset:FootageAsset, time:number):FootageAsset['status'] {
  if (asset.status !== 'active') return asset.status
  if (!asset.authorized) return 'revoked'
  return asset.expiresAt && Date.parse(asset.expiresAt) <= time ? 'expired' : 'active'
}
export function usedBy(library:FootageLibrary, asset:FootageAsset) {
  const field = asset.kind === 'video' ? 'videoId' : 'captionsId'
  return library.entries.filter(row => row.locale === asset.locale).flatMap(({ id,draft,published }) => [
    ...(published?.[field] === asset.id ? [{ id,stage:'公开版',title:published.title,page:published.pageId }] : []),
    ...(draft[field] === asset.id ? [{ id,stage:'草稿',title:draft.title,page:draft.pageId }] : []),
  ])
}
export function expiry(at:string | null) {
  return at ? new Date(at).toLocaleString('zh-CN') : '未设期限'
}
function localDate(at:string | null) {
  if (!at) return ''
  const date = new Date(at)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16)
}
const rightsOf = (asset?:FootageAsset):FootageRights => asset ? {
  source:asset.source,license:asset.license,expiresAt:asset.expiresAt,authorized:asset.authorized,
} : { source:'',license:'',expiresAt:null,authorized:true }

export function FootageAssets(props:FootageAccess & FootageResult & { kind:FootageKind; asset?:FootageAsset }) {
  const { asset,kind,site,locale,library } = props
  const [file,setFile] = useState<File>()
  const [rights,setRights] = useState(() => rightsOf(asset))
  const [confirmed,setConfirmed] = useState(false)
  const name = kindName[kind]
  const changed = !!file || !same(rights,rightsOf(asset))
  const video = kind === 'video'
  const invalidFile = file && (!file.size || file.size > footageLimits[kind] ||
    !(video ? /\.mp4$/i : /\.vtt$/i).test(file.name))
  const expired = rights.expiresAt !== null && Date.parse(rights.expiresAt) <= Date.now()
  const valid = library.canUpload && confirmed && changed && (!!asset || !!file && !invalidFile) &&
    (!rights.authorized || !expired) && validPhotoText(rights.source) && validPhotoText(rights.license)
  const update = (patch:Partial<FootageRights>) => {
    setRights(old => ({ ...old,...patch }))
    setConfirmed(false)
  }
  const references = asset ? usedBy(library,asset) : []
  return <FootageWrite {...props} valid={valid} changed={changed} title={asset ? '修改' + name + '许可' : '上传' + name}
    label={asset ? rights.authorized ? '保存许可' : '撤回许可' : '上传' + name}
    prepare={requestId => {
      if (asset) return { action:'license',requestId,locale,id:asset.id,version:asset.version,rights:{
        ...rights,source:rights.source.trim(),license:rights.license.trim(),
      } }
      const body = new FormData()
      body.set('requestId',requestId)
      body.set('kind',kind)
      body.set('locale',locale)
      body.set('file',file!)
      body.set('source',rights.source.trim())
      body.set('license',rights.license.trim())
      body.set('expiresAt',rights.expiresAt ?? '')
      return body
    }}>
    {locked => <fieldset className={s.stack} disabled={locked}>
      <legend>{site.name} · {language(locale)} · {name}</legend>
      {asset ? <>
        <strong>{asset.name} · #{asset.id} · 版本 {asset.version}</strong>
        <label className={s.check}><input type="checkbox" checked={rights.authorized}
          onChange={e => update({ authorized:e.target.checked })} />允许本站公开使用</label>
        <Notice tone="warning">更改许可后，已发布影像中该{name}的旧引用将失效。取得授权后需重新发布影像。
          {references.length > 0 && <>引用位置包括{references.map(item => item.stage + '「' + item.title + '」').join('、')}。</>}
        </Notice>
      </> : <label>选择{name}
        <input type="file" accept={video ? '.mp4,video/mp4' : '.vtt,text/vtt'}
          onChange={e => { setFile(e.target.files?.[0]); setConfirmed(false) }} />
        <small>{video ? 'MP4，最大 128 MiB。' : 'UTF-8 编码的 WebVTT 字幕，最大 1 MiB。'}上传后请在影像草稿中选用。</small>
        {invalidFile && <small role="alert">文件为空、扩展名不符或超过大小限制，请重新选择。</small>}
      </label>}
      <label>来源<input value={rights.source} required maxLength={300} placeholder="制作单位、出处和版本"
        onChange={e => update({ source:e.target.value })} /></label>
      <label>使用许可<input value={rights.license} required maxLength={300} placeholder="许可依据及允许公开使用的范围"
        onChange={e => update({ license:e.target.value })} /></label>
      <label>授权失效时间（本地时间）
        <input type="datetime-local" value={localDate(rights.expiresAt)}
          onChange={e => update({ expiresAt:e.target.value ? new Date(e.target.value).toISOString() : null })} />
        <small>{expired && rights.authorized ? '授权已过期，请按新许可填写未来的失效时间。' : '仅在授权没有期限时留空。'}</small>
      </label>
      <label className={s.check}><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        {rights.authorized ? '已核对来源、用途、语言和授权期限' : '已核对撤回许可的影响'}</label>
    </fieldset>}
  </FootageWrite>
}
