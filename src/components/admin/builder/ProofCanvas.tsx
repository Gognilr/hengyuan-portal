'use client'

import React, { useEffect, useLayoutEffect, useState } from 'react'
import { proofDevices, proofWidths, type ProofDetail, type ProofPoint } from '../../../lib/builder/proof-contract'
import { deviceHeight, readPreviewDocument } from './DraftPreview'
import { Notice, Viewport } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = {
  proof:ProofDetail; point:ProofPoint; onPoint:(next:ProofPoint)=>void
  onReady:(ready:boolean)=>void; locked:boolean
}
const fraction = (value:number,size:number)=>Math.min(10000,Math.max(0,Math.round(value/Math.max(1,size)*10000)))
function region(doc:Document,path:string) {
  if (path==='/page') return doc.documentElement
  if (path.startsWith('/layout/')) {
    const [,,key,field] = path.split('/')
    const block = Array.from(doc.querySelectorAll<HTMLElement>('[data-block-key]'))
      .find(el=>el.dataset.blockKey===key && el.getBoundingClientRect().height)
    if (!block) return
    if (field==='title') return block.querySelector<HTMLElement>('h1,h2,h3') ?? block
    if (field==='body') return block.querySelector<HTMLElement>('p,blockquote,li') ?? block
    return block
  }
  return Array.from(doc.querySelectorAll<HTMLElement>('[data-page-field]'))
    .find(el=>el.dataset.pageField===path.slice(1).replace('/','.')) ?? (path==='/title'?doc.querySelector<HTMLElement>('h1'):null)
}
function anchorAt(proof:ProofDetail,el:Element) {
  const field = el.closest<HTMLElement>('[data-page-field]')?.dataset.pageField
  const key = el.closest<HTMLElement>('[data-block-key]')?.dataset.blockKey
  const path = field ? '/'+field.replace('.','/') : key ? '/layout/'+key : '/page'
  return proof.anchors.some(a=>a.path===path) ? path : '/page'
}

// Script-free, same-origin iframe. Isolate the real publication renderer and
// bind coordinates to its unscaled document, even inside a narrow workbench.
export function ProofCanvas({proof,point,onPoint,onReady,locked}:Props) {
  const [doc,setDoc] = useState<Document|null>()
  const [missing,setMissing] = useState(false)
  const width = proofWidths[point.device]
  const height = deviceHeight(width)
  const selected = proof.anchors.find(item=>item.path===point.anchor)
  useEffect(()=>{
    onReady(!!doc && !missing)
    if (doc!==undefined) return
    const timeout = setTimeout(()=>setDoc(null),20000)
    return ()=>clearTimeout(timeout)
  },[doc,missing,onReady])
  useLayoutEffect(()=>{
    if (!doc) return
    const stop = (e:Event)=>{e.preventDefault();e.stopPropagation()}
    const choose = (event:MouseEvent)=>{
      stop(event)
      if (locked || !proof.canComment || Date.now()>=Date.parse(proof.ticketUntil)) return
      const target = event.target as Element|null
      if (!target?.closest) return
      const anchor = anchorAt(proof,target)
      const rect = region(doc,anchor)?.getBoundingClientRect()
      if (!rect?.width || !rect.height) return
      onPoint({device:point.device,anchor,x:fraction(event.clientX-rect.left,rect.width),
        y:fraction(event.clientY-rect.top,rect.height)})
    }
    for (const node of doc.querySelectorAll('a[href],area[href]')) node.removeAttribute('href')
    for (const control of doc.querySelectorAll('input,textarea,button,select')) control.setAttribute('disabled','')
    doc.addEventListener('click',choose,true)
    doc.addEventListener('auxclick',stop,true)
    doc.addEventListener('submit',stop,true)
    return ()=>{
      doc.removeEventListener('click',choose,true)
      doc.removeEventListener('auxclick',stop,true)
      doc.removeEventListener('submit',stop,true)
    }
  },[doc,proof,point.device,onPoint,locked])
  useLayoutEffect(()=>{
    if (!doc?.defaultView) return
    const view = doc.defaultView
    const node = region(doc,point.anchor)
    if (!node || !node.getBoundingClientRect().height) {setMissing(true);return}
    setMissing(false)
    const pin = doc.createElement('span')
    pin.setAttribute('aria-hidden','true')
    Object.assign(pin.style,{position:'absolute',width:'14px',height:'14px',border:'2px solid white',
      boxShadow:'0 0 0 2px var(--qy-accent)',background:'var(--qy-accent)',pointerEvents:'none',borderRadius:'50%',
      transform:'translate(-50%,-50%)',zIndex:'2147483646'})
    doc.body.appendChild(pin)
    function locate() {
      const rect = node!.getBoundingClientRect()
      const left = rect.left+view.scrollX+rect.width*point.x/10000
      const top = rect.top+view.scrollY+rect.height*point.y/10000
      pin.style.left = Math.max(10,Math.min(doc!.documentElement.clientWidth-10,left))+'px'
      pin.style.top = Math.max(10,Math.min(doc!.documentElement.scrollHeight-10,top))+'px'
      return top
    }
    const observer = new ResizeObserver(locate)
    observer.observe(node)
    observer.observe(doc.body)
    const top = locate()-view.scrollY
    if (top<0 || top>height-20) view.scrollBy({top:top-height/2,behavior:'instant'})
    return ()=>{observer.disconnect();pin.remove()}
  },[doc,point,height])
  return <article className={a.panel}>
    <header className={a.head}>
      <h2>试阅原版 · v{proof.revision}</h2>
      <div className={s.row}>{(Object.keys(proofDevices) as ProofPoint['device'][]).map(device=>
        <button type="button" key={device} disabled={locked} aria-pressed={device===point.device}
          onClick={()=>onPoint({...point,device})}>{proofDevices[device]}</button>)}</div>
    </header>
    <div className={a.body}>
      <small>{proof.scene} · {width} px · {selected?.label}　{proof.canComment?'点选画面或选择区段添加批注。':'仅可处理分派给你的批注。'}</small>
      {doc===null ? <Notice tone="warning">原版未能载入。请重新打开并核对试阅范围和有效期。</Notice> : <>
        {doc===undefined && <small role="status">正在读取原版…</small>}
        {missing && <Notice tone="warning">该位置在当前设备未显示，请切换设备或选择其他位置。</Notice>}
        <Viewport width={width} height={height} actual={false} label="试阅画面">
          <iframe className={s.frame} title="受邀查看原版" width={width} height={height}
            src={proof.previewPath} sandbox="allow-same-origin" referrerPolicy="no-referrer"
            style={{visibility:doc?'visible':'hidden'}}
            onLoad={e=>setDoc(readPreviewDocument(e.currentTarget,{path:proof.previewPath,
              candidateId:proof.candidateId,expiresAt:Date.parse(proof.ticketUntil)}))}
            onError={()=>setDoc(null)} />
        </Viewport>
      </>}
    </div>
  </article>
}
