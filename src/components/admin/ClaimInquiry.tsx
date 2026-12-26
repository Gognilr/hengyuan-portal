'use client'
import React,{useRef,useState,useEffect} from 'react'
import {useRouter} from 'next/navigation'

/** The server owns the claimant and the immutable first-claim fields. */
export function ClaimInquiry({id,claimable,byName,claimedAt,binding}:{
  id:number;claimable:boolean;byName?:string|null;claimedAt?:string|null;binding:string
}) {
  const [state,setState]=useState<'ready'|'saving'|'done'|'closed'>('ready')
  const [message,setMessage]=useState('')
  const [ready,setReady]=useState(false)
  useEffect(()=>setReady(true),[])
  const locked=useRef(false)
  const router=useRouter()
  async function claim() {
    if(locked.current||!claimable)return
    locked.current=true;setState('saving');setMessage('')
    try {
      const res=await fetch('/api/inquiries/'+encodeURIComponent(id)+'/claim',{
        method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'X-Portal-Action':'claim','X-Portal-Account':binding},
      })
      if(res.ok){
        const result=await res.json()
        if(result.ok!==true||result.status!=='processing'||!Number.isSafeInteger(result.assignedTo))throw Error('Invalid response')
        setState('done');setMessage('当前由本人办理。');router.refresh();return
      }
      if(res.status===409||res.status===404||res.status===401||res.status===403){
        setState('closed');setMessage(res.status===409?'工单已变更，未再次认领。':res.status===401?'请重新登录后查看。':'该工单已无法访问。')
        router.refresh();return
      }
      throw Error('Request failed')
    }catch {locked.current=false;setState('ready');setMessage('未确认认领结果。请刷新工单核对后再试。')}
  }
  return <span style={{display:'inline-flex',gap:'.4rem',alignItems:'center',flexWrap:'wrap',marginInlineStart:'.5rem'}}>
    {claimable&&state!=='done'&&state!=='closed'&&<button type="button" className="hy-row-link" disabled={!ready||state==='saving'} onClick={claim}>{state==='saving'?'正在认领…':'认领'}</button>}
    <small aria-live="polite">{message || (claimedAt ? (byName||'经办人')+'首次认领 · '+new Date(claimedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）' : '')}</small>
  </span>
}
