'use client'
import React, { useEffect, useRef, useState } from 'react'

type Size = [number,number,number]
type Layer = { resize:(...size:Size)=>void;draw:(t:number,x:number,y:number,z:number)=>void;dispose:()=>void }
const clamp=(n:number)=>Math.max(0,Math.min(1,n))

// This cover follows the approved autoplay scene. The manual control and
// visibility govern the clock, never the browser's choice of a renderer.
function start(stage:HTMLDivElement,photo:HTMLImageElement,failed:()=>void) {
  const cover=stage.closest<HTMLElement>('.hy-display-stage') ?? stage
  const header=stage.closest('.hyb-frame')?.querySelector<HTMLElement>('.hyb-head')
  let disposed=false,visible=false,pageHidden=false,started=false,paused=false
  let worker:Worker|undefined,layer:Layer|undefined,canvas:HTMLCanvasElement|undefined
  let pendingDepth=false,framePending=false,recovered=false
  let raf=0,timer=0,depthTimer=0,prev=0,clock=0,x=.5,y=.5,dx=.5,dy=.5,w=0,h=0,zoom=0,at=0
  const active=()=>!disposed && visible && !paused && !pageHidden && !document.hidden
  function makeCanvas(){
    const node=document.createElement('canvas')
    node.setAttribute('aria-hidden','true')
    return node
  }
  function size(depth:boolean):Size {
    const pixels=depth?800000:1240000
    return [w,h,Math.min(devicePixelRatio||1,depth?1.12:1.45,Math.sqrt(pixels/(w*h)))]
  }
  function measure() {
    w=Math.max(1,stage.clientWidth)
    h=Math.max(1,stage.clientHeight)
    if (!paused) layer?.resize(...size(stage.dataset.layer==='depth'))
    scroll()
  }
  function scroll() {
    if (!visible) return
    // Use the initial header height. Its live bottom can scroll with the
    // cover, which would cancel all camera travel on a non-sticky page.
    const top=header?.offsetHeight ?? 0
    const p=clamp(((top-cover.getBoundingClientRect().top)/Math.max(1,cover.clientHeight)-.025)/.935)
    zoom=.71*p*p*(3-2*p)
  }
  function mouse(e:PointerEvent) {
    if (!active()) return
    const box=stage.getBoundingClientRect()
    dx=clamp((e.clientX-box.left)/w)
    dy=clamp((e.clientY-box.top)/h)
  }
  function reset() {dx=dy=.5}
  function release(e:PointerEvent) {if (e.pointerType!=='mouse') reset()}
  function stopWorker() {
    clearTimeout(timer)
    worker?.terminate()
    worker=undefined
    framePending=false
  }
  function unavailable() {
    stopWorker()
    layer?.dispose()
    layer=undefined
    canvas?.remove()
    delete stage.dataset.layer
    started=false
    paused=true
    failed()
  }
  function install(node:HTMLCanvasElement,next:Layer,kind:'webgl'|'depth') {
    layer?.dispose()
    canvas?.remove()
    canvas=node
    layer=next
    stage.dataset.layer=kind
    stage.appendChild(node)
    measure()
    sync()
  }
  // Keep the original four-plane renderer for devices without worker WebGL.
  // A slow startup must never permanently displace a healthy 3D scene.
  async function depth() {
    if (disposed || pendingDepth || layer) return
    pendingDepth=true
    const node=makeCanvas()
    try {
      const next=await Promise.race([
        import('./depth').then(({depthField})=>disposed || layer ? undefined : depthField(node)),
        new Promise<never>((_,reject)=>{
          depthTimer=window.setTimeout(()=>reject(new Error('Material loading timed out')),6500)
        }),
      ])
      if (!next) return
      if (disposed || layer) {next.dispose();return}
      node.addEventListener('contextlost',()=>{
        if (!disposed && canvas===node) restart()
      },{once:true})
      install(node,next,'depth')
    } catch {
      if (!disposed && !layer && !worker) unavailable()
    } finally {
      clearTimeout(depthTimer)
      pendingDepth=false
    }
  }
  function restart() {
    if (disposed) return
    stopWorker()
    layer?.dispose()
    layer=undefined
    started=false
    sync()
  }
  function loseWorker() {
    if (disposed) return
    stopWorker()
    // Recreate the worker after a context loss, keeping the scene time.
    if (stage.dataset.layer==='webgl' && layer && !recovered) {
      recovered=true
      restart()
      return
    }
    if (stage.dataset.layer==='webgl') layer=undefined
    void depth()
  }
  function frame(ms:number) {
    raf=0
    if (!active() || !layer) return
    const first=prev===0
    const elapsed=first?16:ms-prev
    if (framePending && ms-at>1500) {loseWorker();return}
    // Back pressure limits submissions to one frame. Frame cadence is
    // not evidence of context loss (notably on 30 Hz and background tabs).
    if (!framePending && (first || elapsed>=(stage.dataset.layer==='depth'?28:12))) {
      prev=ms
      const dt=Math.min(.075,elapsed/1000),mix=1-Math.exp(-6.2*dt)
      clock+=dt
      x+=(dx-x)*mix
      y+=(dy-y)*mix
      try {layer.draw(clock,x,y,zoom)}
      catch {
        if (stage.dataset.layer==='webgl') loseWorker()
        else unavailable()
        return
      }
    }
    raf=requestAnimationFrame(frame)
  }
  async function launch() {
    started=true
    const node=makeCanvas()
    if (!node.transferControlToOffscreen || !window.Worker || !window.createImageBitmap) {
      return void depth()
    }
    let image:ImageBitmap|undefined,owner:Worker|undefined
    try {
      const task=new Worker('/qianyu/industry/structure.worker.js')
      owner=task
      worker=task
      const fault=()=>{if (worker===task) loseWorker()}
      timer=window.setTimeout(()=>{
        if (worker!==task) return
        timer=window.setTimeout(fault,6500)
        void depth()
      },1800)
      task.onerror=task.onmessageerror=fault
      let pending:Size|undefined
      task.onmessage=({data})=>{
        if (disposed || worker!==task) return
        if (data==='depth') return fault()
        if (data==='drawn') {framePending=false;return}
        if (data!=='ready') return
        clearTimeout(timer)
        install(node,{
          resize(...v){pending=v},
          draw(...v){framePending=true;at=performance.now();task.postMessage({frame:v,size:pending});pending=undefined},
          dispose(){task.terminate()},
        },'webgl')
      }
      await photo.decode()
      if (disposed || worker!==task) return
      image=await createImageBitmap(photo,{imageOrientation:'flipY',premultiplyAlpha:'none'})
      if (disposed || worker!==task) {image.close();return}
      const surface=node.transferControlToOffscreen()
      task.postMessage({init:true,canvas:surface,image,size:size(false),frame:[clock,x,y,zoom]},[surface,image])
    } catch {
      image?.close()
      if (owner===worker) loseWorker()
    }
  }
  function sync() {
    if (disposed) return
    cancelAnimationFrame(raf)
    prev=0
    at=performance.now()
    if (!active()) return
    scroll()
    if (!started) void launch()
    else if (layer) raf=requestAnimationFrame(frame)
  }
  const hide=()=>{pageHidden=true;sync()}
  const show=()=>{pageHidden=false;sync()}
  const observer=window.IntersectionObserver && new IntersectionObserver(entries=>{
    visible=entries.at(-1)?.isIntersecting===true
    sync()
  })
  const resize=window.ResizeObserver && new ResizeObserver(measure)
  measure()
  if (observer) observer.observe(stage)
  else {visible=true;sync()}
  if (resize) resize.observe(stage)
  else window.addEventListener('resize',measure)
  window.addEventListener('pagehide',hide)
  window.addEventListener('pageshow',show)
  document.addEventListener('visibilitychange',sync)
  window.addEventListener('scroll',scroll,{passive:true})
  cover.addEventListener('pointermove',mouse,{passive:true})
  cover.addEventListener('pointerdown',mouse,{passive:true})
  cover.addEventListener('pointerup',release)
  cover.addEventListener('pointerleave',reset)
  window.addEventListener('blur',reset)
  return {
    pause(value:boolean) {
      paused=value
      if (!value) measure()
      sync()
    },
    dispose() {
      disposed=true
      cancelAnimationFrame(raf)
      clearTimeout(depthTimer)
      observer?.disconnect()
      resize?.disconnect()
      window.removeEventListener('resize',measure)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',show)
      document.removeEventListener('visibilitychange',sync)
      window.removeEventListener('scroll',scroll)
      cover.removeEventListener('pointermove',mouse)
      cover.removeEventListener('pointerdown',mouse)
      cover.removeEventListener('pointerup',release)
      cover.removeEventListener('pointerleave',reset)
      window.removeEventListener('blur',reset)
      layer?.dispose()
      stopWorker()
      canvas?.remove()
      delete stage.dataset.layer
    },
  }
}

export function Structure({still,en}:{still:boolean;en:boolean}) {
  const stage=useRef<HTMLDivElement>(null)
  const photo=useRef<HTMLImageElement>(null)
  const player=useRef<ReturnType<typeof start> | undefined>(undefined)
  const [paused,pause]=useState(false)
  useEffect(()=>{
    const root=stage.current,image=photo.current
    if (still || !root || !image) return
    const current=start(root,image,()=>pause(true))
    player.current=current
    return ()=>{current.dispose();player.current=undefined}
  },[still])
  useEffect(()=>{player.current?.pause(paused)},[paused,still])
  return <>
    <div ref={stage} className="hy-display-structure" aria-hidden="true">
      <img ref={photo} alt="" src="/qianyu/industry/structure.png" fetchPriority="high"/>
    </div>
    {!still && <button type="button" className="hy-display-play" onClick={()=>pause(!paused)} aria-pressed={paused}
      aria-label={paused ? en?'Play':'播放动效' : en?'Pause':'暂停动效'}>{paused?'▶':'Ⅱ'}</button>}
  </>
}
