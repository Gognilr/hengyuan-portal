'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { Maximize, Minimize, Play, VideoOff, ZoomIn, ZoomOut } from 'lucide-react'
import type { BlockBinding, PortalLink } from '../../../lib/design/public-model'
import { PublicFigure } from '../builder-primitives'
import { Action, Eyebrow, Icon } from './HomeParts'

export type JournalStill = {
  key:string; title:string; image:BlockBinding['image']; time?:string; location?:string; action?:PortalLink
}
const number = (i:number) => String(i).padStart(2,'0')

// The same released photo list drives the grid and the enlarged view. Keep
// ordinary in-page targets so a still can also be enlarged without scripting.
export function JournalAlbum({photos,title,en,standalone = false,preview = false}:{
  photos:JournalStill[]; title:string; en:boolean; standalone?:boolean; preview?:boolean
}) {
  const prefix = useId()
  const [selected,pick] = useState<number|null>(standalone ? photos.length-1 : null)
  const [zoomed,zoom] = useState(false)
  const [full,expand] = useState(false)
  const [canExpand,enable] = useState(false)
  const [active,enhance] = useState(false)
  const stage = useRef<HTMLElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const open = selected != null && !!photos[selected]
  const item = selected != null ? photos[selected] : undefined
  const image = item?.image
  const phoneFocus = image?.phone?.focalX != null || image?.phone?.focalY != null ||
    (image && !('tablet' in image) && (image.focalX != null || image.focalY != null))
  useEffect(() => {
    const changed = () => expand(!!stage.current && document.fullscreenElement === stage.current)
    enhance(true)
    enable(document.fullscreenEnabled)
    document.addEventListener('fullscreenchange',changed)
    return () => document.removeEventListener('fullscreenchange',changed)
  },[])
  useEffect(() => {
    const node = dialog.current
    if (!node || !open || standalone) return
    const before = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (before instanceof HTMLElement && before.isConnected) before.focus({preventScroll:true})
    }
  },[open,standalone])
  function select(index:number|null) {
    zoom(false)
    pick(index == null ? null : (index+photos.length)%photos.length)
  }
  async function fullscreen() {
    try {
      if (full) await document.exitFullscreen()
      else await stage.current?.requestFullscreen()
    } catch { enable(false) }
  }
  const step = (delta:number) => photos.length > 1 && <button className="md-round" type="button"
    onClick={() => select((selected ?? 0)+delta)}
    aria-label={delta < 0 ? en ? 'Previous photo' : '上一张' : en ? 'Next photo' : '下一张'}>
    <span className="circle"><Icon type="arrow" left={delta < 0}/></span>
  </button>
  const close = en ? 'Close' : '关闭'
  const album = item && selected != null && <section className="ac-album night pad" ref={stage} data-group-state="GD59"
    aria-label={title} onKeyDown={event => {
      if (event.key === 'ArrowLeft') select(selected-1)
      if (event.key === 'ArrowRight') select(selected+1)
      if (event.key === 'Escape' && standalone && !full) select(null)
    }}>
    <div className="ac-alhead flex">
      <div className="row"><Eyebrow>FIELD NOTES</Eyebrow><b>{title}</b></div>
      {active && <div className="row md-tools">
        <button type="button" onClick={() => zoom(!zoomed)} aria-pressed={zoomed}
          aria-label={zoomed ? en ? 'Zoom out' : '缩小' : en ? 'Zoom in' : '放大'}>
          {zoomed ? <ZoomOut/> : <ZoomIn/>}
        </button>
        {canExpand && <button type="button" onClick={fullscreen} aria-pressed={full}
          aria-label={full ? en ? 'Exit fullscreen' : '退出全屏' : en ? 'Fullscreen' : '全屏'}>
          {full ? <Minimize/> : <Maximize/>}
        </button>}
        <button type="button" onClick={() => select(null)} aria-label={close}>
          <span className="circle"><Icon type="close"/></span>
        </button>
      </div>}
    </div>
    <article className="ac-alphoto">{active && step(-1)}
      <div className="md-zoom" data-zoom={zoomed || undefined} data-phone-focus={phoneFocus || undefined}
        tabIndex={zoomed ? 0 : undefined} data-block-key={item.key}>
        <PublicFigure image={item.image} lead slot="media"/>
      </div>
      {active && step(1)}
    </article>
    <div className="ac-details">
      <div aria-live="polite">
        {item.location && <small className="row"><Icon type="pin"/>{item.location}</small>}
        {item.time && <small>{item.time}</small>}
        {standalone ? <h1>{item.title}</h1> : <h2>{item.title}</h2>}
      </div>
      <aside>{!preview && <Action to={item.action}/>}
        <div className="ac-control row">{active && step(-1)}
          <span><em>{number(selected+1)}</em>　/　{number(photos.length)}</span>{active && step(1)}
        </div>
      </aside>
      {active && <div className="ac-deck">{photos.map((photo,i) =>
        <button type="button" key={photo.key} onClick={() => select(i)} aria-label={photo.title}
          aria-current={selected === i ? 'true' : undefined} data-block-key={photo.key}>
          <PublicFigure image={photo.image} slot="media"/><small>{number(i+1)}</small>
        </button>)}</div>}
    </div>
  </section>
  const grid = <div className="md-stills">{photos.map((photo,i) => <div key={photo.key} id={prefix+i}
    data-block-key={photo.key} className="md-still">
    <a href={'#'+prefix+i} aria-label={photo.title} onClick={event => {
      if (!active || event.ctrlKey || event.metaKey || event.shiftKey || !photo.image) return
      event.preventDefault()
      select(i)
    }}>
      <PublicFigure image={photo.image} slot="media"/>
      <span>{photo.time && <time>{photo.time}</time>}{photo.title}</span>
    </a>
  </div>)}</div>
  if (standalone) return <>
    {album}
    {(!open || !active) && <section className="pad md-sec">{open ? <h2>{title}</h2> : <h1>{title}</h1>}{grid}</section>}
  </>
  return <>{grid}
    {open && <dialog ref={dialog} className="md-dialog" aria-label={title}
      onCancel={event => { event.preventDefault();select(null) }}>{album}</dialog>}
  </>
}

export function JournalPlayer({title,en,source,poster,captions,description,hasPhotos,reload}:{
  title:string; en:boolean; source?:string; poster?:string; captions?:string
  description?:string; hasPhotos:boolean; reload:string
}) {
  const [failed,fail] = useState(false)
  const [trackFailed,failTrack] = useState(false)
  const [paused,pause] = useState(false)
  const player = useRef<HTMLVideoElement>(null)
  const heading = en ? 'Video unavailable' : '影片暂时无法播放'
  useEffect(() => {
    if (player.current?.error) fail(true)
    else pause(!!player.current?.paused)
  },[source])
  if (!source || failed) return <div className="md-fail" role="status" data-group-state="GD75">
    <VideoOff className="ic" aria-hidden="true"/><h2>{heading}</h2>
    {description && hasPhotos && <p>{en ? 'The film description and stills are still available.' :
      '本页仍可浏览影片简介与现场选帧。'}</p>}
    <div className="md-action">
      <a href={reload} className="btn">{en ? 'Reload' : '重新加载'}<Icon/></a>
      {(description || hasPhotos) && <a className="link" href={description ? '#film-description' : '#film-stills'}>
        {en ? 'Read more' : '阅读图文'}<Icon type="arrow"/></a>}
    </div>
  </div>
  return <>
    <figure>
      <video controls playsInline preload="metadata" ref={player} src={source} poster={poster} aria-label={title}
        aria-describedby={description ? 'film-description' : undefined}
        onPlay={() => pause(false)} onPause={() => pause(true)}
        onError={event => { if (event.target === event.currentTarget) fail(true) }}>
        {captions && <track kind="captions" src={captions} default srcLang={en ? 'en' : 'zh-CN'}
          label={en ? 'English' : '中文'} onError={() => failTrack(true)}/>}
        {heading}
      </video>
      {paused && <button className="md-roundplay" type="button" aria-label={en ? 'Play' : '播放'}
        onClick={() => { void player.current?.play().catch(() => { if (player.current?.error) fail(true) }) }}>
        <Play className="ic" fill="currentColor" aria-hidden="true"/>
      </button>}
    </figure>
    {trackFailed && <p role="status">{en ? 'Captions unavailable.' : '字幕暂不可用。'}</p>}
  </>
}
