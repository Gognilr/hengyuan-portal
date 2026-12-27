'use client'

import React, { useRef, useState } from 'react'
import { proofActions, proofDevices, proofStates, type ProofDetail, type ProofNote, type ProofPoint,
  type ProofState } from '../../../lib/builder/proof-contract'
import { ProofCanvas } from './ProofCanvas'
import { proofTime } from './proof-reader'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = { proof:ProofDetail; locked:boolean; send:(body:Record<string,unknown>)=>void }
const locationText = (pos:ProofPoint)=>proofDevices[pos.device]+' · 横向 '+Math.round(pos.x/100)+'% · 纵向 '+Math.round(pos.y/100)+'%'

function Thread({proof,note,locked,send,locate}:Props & {note:ProofNote;locate:()=>void}) {
  const [text,setText] = useState('')
  const [handler,setHandler] = useState('')
  const anchor = proof.anchors.find(a=>a.path===note.point.anchor)
  function reply(action:'reply'|'handled'|'retained'|'recheck') {
    if (text.trim()) send({action,threadId:note.id,text})
  }
  return <article className={a.panel}>
    <header className={a.head}>
      <h3>{proofStates[note.state]} · {anchor?.label}</h3>
      <button type="button" disabled={locked} onClick={locate}>定位原版</button>
    </header>
    <div className={a.body}>
      <small>{locationText(note.point)} · {note.author} · {proofTime(note.time)}</small>
      <p style={{whiteSpace:'pre-wrap'}}>{note.text}</p>
      <div className={a.summary}>
        <strong>试阅时 · v{proof.revision}</strong>{anchor?.before}
        {anchor?.current!==undefined && <><strong>当前保存稿 · v{proof.currentRevision}</strong>{anchor.current}</>}
      </div>
      <small>{note.handler ? '处理人　'+note.handler : '由发起人负责处理'}</small>
      {note.canResolve && proof.people.length>0 && <div className={s.row}>
        <label>分派处理人
          <select value={handler} disabled={locked} onChange={event=>setHandler(event.target.value)}>
            <option value="">选择本站编辑</option>
            {proof.people.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <button type="button" disabled={locked || !handler} onClick={()=>send({action:'assign',
          threadId:note.id,handlerId:handler})}>确认分派</button>
        <small>处理人可查看本版及这条批注，截止时间不变。</small>
      </div>}
      {note.responses.map((row,index)=><div key={index}>
        <small>{row.author} · {proofActions[row.action]} · {proofTime(row.time)}</small>
        <p style={{whiteSpace:'pre-wrap'}}>{row.text}</p>
      </div>)}
      <label>回复或处理说明
        <textarea value={text} rows={2} maxLength={1200} disabled={locked} onChange={e=>setText(e.target.value)} />
      </label>
      <div className={s.row}>
        <button type="button" disabled={locked || !text.trim()} onClick={()=>reply('reply')}>回复</button>
        {note.canResolve && <>
          <button type="button" disabled={locked || !text.trim()} onClick={()=>reply('handled')}>标为已处理</button>
          <button type="button" disabled={locked || !text.trim()} onClick={()=>reply('retained')}>保留意见</button>
        </>}
        {note.canRecheck && <button type="button" disabled={locked || !text.trim()} onClick={()=>reply('recheck')}>重新核对</button>}
      </div>
    </div>
  </article>
}

export function ProofNotes({proof,locked,send}:Props) {
  const [ready,setReady] = useState(false)
  const [point,setPoint] = useState<ProofPoint>(()=>({device:window.innerWidth<768?'phone':window.innerWidth<1200?'tablet':'desk',
    anchor:'/page',x:5000,y:0}))
  const [text,setText] = useState('')
  const [filter,setFilter] = useState<ProofState|'all'>('all')
  const canvas = useRef<HTMLDivElement>(null)
  const notes = proof.threads.filter(note=>filter==='all' || filter===note.state)
  return <div className={a.layout}>
    <div className={s.stack} ref={canvas}>
      <ProofCanvas proof={proof} point={point} onPoint={setPoint} onReady={setReady} locked={locked}/>
      {proof.revision!==proof.currentRevision &&
        <Notice>页面已保存新稿。这里始终显示 v{proof.revision}，旧批注保留在原位置。</Notice>}
    </div>
    <aside className={s.stack}>
      {proof.canComment && <article className={a.panel}>
        <header className={a.head}><h2>添加批注</h2></header>
        <div className={a.body}>
          <label>区段或字段
            <select value={point.anchor} disabled={locked} onChange={e=>setPoint({...point,anchor:e.target.value,x:5000,y:5000})}>
              {proof.anchors.map(item=><option key={item.path} value={item.path}>{item.label}</option>)}
            </select>
          </label>
          <small>{locationText(point)}</small>
          <label>批注意见
            <textarea value={text} rows={3} disabled={locked} maxLength={1200} onChange={e=>setText(e.target.value)} />
          </label>
          <button type="button" className={s.primary} disabled={!ready || locked || !text.trim()}
            onClick={()=>send({action:'comment',point,text})}>保存到原版</button>
        </div>
      </article>}
      <nav className={a.tabs} aria-label="批注处理状态">
        <button type="button" aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>全部 {proof.threads.length}</button>
        {(Object.keys(proofStates) as ProofState[]).map(state=>
          <button type="button" key={state} aria-pressed={filter===state} onClick={()=>setFilter(state)}>
            {proofStates[state]} {proof.threads.filter(note=>note.state===state).length}</button>)}
      </nav>
      {!notes.length && <p>本版暂无{filter==='all'?'':proofStates[filter]}批注。</p>}
      {notes.map(note=><Thread key={note.id} proof={proof} note={note} locked={locked || !ready} send={send}
        locate={()=>{setPoint({...note.point});canvas.current?.scrollIntoView({block:'start'})}}/>)}
    </aside>
  </div>
}
