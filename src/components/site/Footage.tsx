'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Maximize, Minimize, VideoOff, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { FootageLocale, PublicFootage } from '../../lib/builder/footage-contract'
import { isPublicPath } from './links'
import css from './Footage.module.css'

type Photo = PublicFootage['photos'][number]
type Archive = { entry:PublicFootage; locale:FootageLocale }
const number = (index:number) => String(index).padStart(2,'0')
const picture = (path:string | null):path is string =>
  isPublicPath(path) && /^\/api\/media\/file\/[^/?#]+$/.test(path)

function Player({ entry,locale }:Archive) {
  const en = locale === 'en'
  const transcript = useId()
  const [attempt,setAttempt] = useState(0)
  const [failed,setFailed] = useState(false)
  const [noCaptions,setNoCaptions] = useState(false)
  const player = useRef<HTMLVideoElement>(null)
  const parts = entry.video?.match(/^\/api\/footage\/[1-9]\d*\/(zh|en)\/[1-9]\d*\/([1-9]\d*)\/[1-9]\d*\/video$/)
  const source = parts && parts[1] === locale && Number(parts[2]) === entry.id ? entry.video : null
  const captions = source && entry.captions === source.slice(0,-5) + 'captions' ? entry.captions : null
  useEffect(() => {
    if (player.current?.error) setFailed(true)
  },[attempt])
  return <section className={css.archive} aria-label={entry.title}>
    <div className="hyb-wrap">
      <span className={css.kicker} lang="en">Film archive</span>
      <h2>{entry.title}</h2>
      {source && !failed ? <video key={attempt} controls playsInline preload="metadata" ref={player}
        src={source} poster={picture(entry.poster) ? entry.poster : undefined} aria-label={entry.title}
        aria-describedby={entry.transcript ? transcript : undefined}
        onError={e => { if (e.target === e.currentTarget) setFailed(true) }}>
        {captions && <track kind="captions" src={captions} srcLang={en ? 'en' : 'zh-CN'}
          label={en ? 'English' : '中文'} default onError={() => setNoCaptions(true)} />}
        {en ? 'Video unavailable. Read the transcript below.' : '影片暂时无法播放，请阅读下方文字稿。'}
      </video> : <div className={css.failure} role="status">
        <VideoOff aria-hidden="true" />
        <h3>{en ? 'Video unavailable' : '影片暂时无法播放'}</h3>
        {!!entry.transcript && <p>{en ? 'The transcript is available below.' : '本页仍可阅读影片文字稿。'}</p>}
        <div>
          {source && <button type="button" onClick={() => {
            setFailed(false); setNoCaptions(false); setAttempt(value => value+1)
          }}>{en ? 'Reload' : '重新加载'}</button>}
          {entry.transcript && <a href={'#' + transcript}>{en ? 'Read transcript' : '阅读图文'}</a>}
        </div>
      </div>}
      {noCaptions && !failed && <p role="status">{en ? 'Captions unavailable. See the transcript below.' :
        '字幕暂不可用，请阅读下方文字稿。'}</p>}
      {entry.transcript && <p className={css.transcript} id={transcript} tabIndex={-1}
        aria-label={en ? 'Transcript' : '视频文字稿'}>{entry.transcript}</p>}
    </div>
  </section>
}

function AlbumViewer({ photos,selected,title,en,close,select,unavailable }: {
  photos:Photo[]; selected:number; title:string; en:boolean; close:() => void
  select:(id:number) => void; unavailable:(id:number) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [zoom,setZoom] = useState(false)
  const [full,setFull] = useState(false)
  const [canExpand,setCanExpand] = useState(false)
  const index = photos.findIndex(item => item.id === selected)
  const photo = photos[index]
  useEffect(() => {
    const node = dialog.current!
    const previous = document.activeElement
    const changed = () => setFull(node.contains(document.fullscreenElement))
    setCanExpand(document.fullscreenEnabled)
    document.addEventListener('fullscreenchange',changed)
    node.showModal()
    return () => {
      document.removeEventListener('fullscreenchange',changed)
      node.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll:true })
    }
  },[])
  function pick(id:number) {
    setZoom(false)
    select(id)
  }
  function step(by:number) {
    pick(photos[(index+by+photos.length) % photos.length].id)
  }
  async function toggleFull() {
    try {
      if (full) await document.exitFullscreen()
      else await dialog.current?.querySelector('article')?.requestFullscreen()
    } catch { setCanExpand(false) }
  }
  return <dialog className={css.viewer} ref={dialog} aria-label={title} onCancel={close}
    onKeyDown={e => {
      if (zoom || !['ArrowLeft','ArrowRight'].includes(e.key)) return
      e.preventDefault()
      step(e.key === 'ArrowRight' ? 1 : -1)
    }}>
    <article>
      <header>
        <span className={css.kicker} lang="en">Field notes</span>
        <strong>{title}</strong>
        <button type="button" aria-pressed={zoom} aria-label={en ? 'Zoom' : '放大图片'} onClick={() => setZoom(!zoom)}>
          {zoom ? <ZoomOut /> : <ZoomIn />}
        </button>
        {canExpand && <button type="button" aria-pressed={full} aria-label={en ? 'Fullscreen' : '全屏浏览'}
          onClick={() => void toggleFull()}>{full ? <Minimize /> : <Maximize />}</button>}
        <button type="button" aria-label={en ? 'Close' : '关闭相册'} onClick={close}><X /></button>
      </header>
      <div key={photo.id} className={css.stage} data-zoom={zoom} tabIndex={zoom ? 0 : undefined}>
        <img src={photo.src} alt={photo.alt} referrerPolicy="no-referrer" onError={() => unavailable(photo.id)} />
      </div>
      <footer>
        <strong aria-live="polite">{photo.caption || photo.alt}</strong>
        {photos.length > 1 && <>
          <div className={css.strip}>
            {photos.map((item,i) => <button key={item.id} type="button" aria-pressed={photo.id === item.id}
              aria-label={number(i+1) + ' · ' + (item.caption || item.alt)} onClick={() => pick(item.id)}>
              <img src={item.src} alt="" loading="lazy" referrerPolicy="no-referrer" />
            </button>)}
          </div>
          <button type="button" aria-label={en ? 'Previous photo' : '上一张'} onClick={() => step(-1)}><ArrowLeft /></button>
          <span>{number(index+1)} / {number(photos.length)}</span>
          <button type="button" aria-label={en ? 'Next photo' : '下一张'} onClick={() => step(1)}><ArrowRight /></button>
        </>}
      </footer>
    </article>
  </dialog>
}

function ArchiveEntry({ entry,locale }:Archive) {
  const en = locale === 'en'
  const [failed,setFailed] = useState<number[]>([])
  const [selected,select] = useState<number>()
  const film = !!(entry.video || entry.transcript.trim())
  const photos = entry.photos.filter(photo => picture(photo.src) && photo.alt.trim() && !failed.includes(photo.id))
  const cover = photos.find(photo => photo.id === entry.coverId)
  // Stills follow the editor's sequence. Only a stand-alone album opens with its cover.
  const gallery = !film && cover ? [cover,...photos.filter(photo => photo !== cover)] : photos
  function unavailable(id:number) {
    setFailed(old => old.includes(id) ? old : [...old,id])
    if (id === selected) select(undefined)
  }
  if (!photos.length && !film) return null
  return <>
    {film && <Player key={entry.video} entry={entry} locale={locale} />}
    {!!gallery.length && <section className={css.album} aria-label={entry.title}>
      <div className="hyb-wrap">
        <span className={css.kicker} lang="en">{film ? 'Film stills' : 'Field notes'}</span>
        <h2>{film ? en ? 'Film stills' : '影片选帧' : entry.title}</h2>
        <div className="hyp-lead-gallery">
          {gallery.map(photo => <figure key={photo.id} className="hyb-figure">
            <button type="button" aria-label={(en ? 'Enlarge ' : '放大查看') + (photo.caption || photo.alt)}
              aria-haspopup="dialog" onClick={() => select(photo.id)}>
              <img loading="lazy" decoding="async" src={photo.src} alt={photo.alt} referrerPolicy="no-referrer"
                onError={() => unavailable(photo.id)} />
            </button>
            {photo.caption && <figcaption className="hyb-caption">{photo.caption}</figcaption>}
          </figure>)}
        </div>
      </div>
      {selected && photos.some(photo => photo.id === selected) && <AlbumViewer en={en} title={entry.title} photos={photos}
        selected={selected} select={select} close={() => select(undefined)} unavailable={unavailable} />}
    </section>}
  </>
}

/** Only receives the server's public projection, never the editor's asset records. */
export function Footage({ entries,locale }:{ entries:readonly PublicFootage[]; locale:FootageLocale }) {
  if (!entries.length) return null
  return <>{entries.map(entry => <ArchiveEntry key={locale + '/' + entry.id} entry={entry} locale={locale} />)}</>
}
