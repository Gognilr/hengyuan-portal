'use client'

import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { scenePoster } from '../../../lib/design/scene-posters'
import type { Locale } from '../../../lib/design/public-model'
import { motionOptions, type MotionConfig } from '../../../lib/motion/options'
import { attachPlayback, type MotionState, type Playback } from '../../../lib/motion/playback'
import { stillOnly } from '../../../lib/motion/scenes'

type Props = {
  lang:Locale
  screen:string
  mobile:MotionConfig['mobile']
  disabled:boolean
  children:ReactNode
}
const views = ['RD84','RD85','RD86']
const seconds = motionOptions.ribbon.duration / 1000

// Three original rendered views, not an artificial rotation of a flat image.
// RD01 stays still until requested. The shared clock handles page visibility,
// reduced motion and low bandwidth. The four storyboard pages have no clock.
export function HomeMotion({lang,screen,mobile,disabled,children}:Props) {
  const en = lang === 'en'
  const group = useId()
  const surface = useRef<HTMLDivElement>(null)
  const playback = useRef<Playback | undefined>(undefined)
  const [active,setActive] = useState(false)
  const [failed,setFailed] = useState(false)
  const [angle,setAngle] = useState(0)
  const [clock,setClock] = useState({time:0,state:'still' as MotionState})
  const storyboard = stillOnly(screen)
  const canPlay = !disabled && !storyboard && !failed
  useEffect(() => {
    const host = surface.current
    if (!active || !canPlay || !host) return
    let last = -1
    let previous:MotionState | undefined
    const player = attachPlayback(host,{
      devices:['desktop','mobile'],loops:false,
      async open(signal) {
        const device = window.matchMedia('(width < 768px)').matches ? 'phone' : 'desk'
        const frames = views.slice(1).map(screen => {
          const poster = scenePoster('molecule',screen,lang,device)
          if (!poster) throw new Error('Missing model view')
          const image = new Image()
          image.src = poster.src
          return image
        })
        const release = () => frames.forEach(image=>image.removeAttribute('src'))
        signal.addEventListener('abort',release,{once:true})
        await Promise.all(frames.map(image=>image.decode()))
        signal.throwIfAborted()
        let current = 0
        return {
          // CSS scales all three views with the original 25:18 bounds.
          resize(){},
          draw(fraction) {
            const next = Math.floor(fraction * (views.length-1))
            if (next && !frames[next-1]?.naturalWidth) return false
            if (next !== current) {
              current = next
              setAngle(current)
            }
            return true
          },
          dispose() { signal.removeEventListener('abort',release) },
        }
      },
    },(fraction,state) => {
      const time = Math.floor(fraction * seconds)
      if (time === last && previous === state) return
      last = time
      previous = state
      if (state === 'still') setAngle(0)
      setClock({time,state})
    })
    playback.current = player
    player?.update({periodMs:motionOptions.ribbon.duration,intensity:1,mobile})
    return () => {
      playback.current = undefined
      player?.dispose()
    }
  },[active,canPlay,mobile,lang])

  const time = storyboard ? Math.max(0,views.indexOf(screen)) * seconds / 2 : active && canPlay ? clock.time : 0
  const playing = active && clock.state === 'playing'
  const frame = storyboard ? screen : views[active && canPlay ? angle : 0]
  const poster = !failed && (frame === 'RD85' || frame === 'RD86') ? scenePoster('molecule',frame,lang) : undefined
  const toggle = () => {
    if (!canPlay) return
    if (!active) return setActive(true)
    if (playing) playback.current?.pause()
    else playback.current?.play()
  }
  const label = playing ? en ? 'Pause' : '暂停' : en ? 'Play' : '播放'
  const reduced = en ? 'Reduced motion · Still view' : '减少动态 · 静态视图'
  const caption = (en ? 'Model view' : '模型视角') + '　' + String(time).padStart(2,'0') + ' s　/　12 s'
  return <div className="rd-motion" data-mode={mobile} data-frame={poster ? frame : 'RD84'}
    data-still={screen === 'RD87' || undefined} data-playback={active ? clock.state : undefined}>
    <div className="rd-model-surface" ref={surface}>
      {poster && <picture className="rd-angle">
        <source media="(width < 768px)" srcSet={scenePoster('molecule',frame,lang,'phone')?.src}/>
        <img key={frame} src={poster.src} width={poster.width} height={poster.height} alt={poster.alt}
          onError={() => setFailed(true)}/>
      </picture>}
      <div className="rd-formula">{children}</div>
    </div>
    <div className="modelkey row" role="group" aria-label={en ? 'Molecular structure' : '分子结构'}>
      <label><input type="radio" name={group} value="3D" defaultChecked onClick={toggle}
        aria-label={canPlay ? '3D · ' + label : '3D'}/><span>3D</span></label>
      <label><input type="radio" name={group} value="2D" onChange={() => {
        setActive(false)
        setAngle(0)
        setClock({time:0,state:'still'})
      }}/><span>2D</span></label>
    </div>
    {storyboard && screen !== 'RD87' && <div className="framecap rd-storyboard">{caption}</div>}
    {active && canPlay && clock.state !== 'still' && <button type="button" className="framecap"
      aria-label={label + ' · ' + caption} title={label} onClick={toggle}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        playback.current?.seek((time + (event.key === 'ArrowRight' ? seconds / 2 : -seconds / 2)) / seconds)
      }}>{caption}</button>}
    <div className="framecap rd-reduced">{reduced}</div>
  </div>
}
