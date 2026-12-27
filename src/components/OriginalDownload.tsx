import React from 'react'
import {hasOriginal} from '@/lib/trust/records'

/** Display the published attestation, never an ungoverned asset URL or an invented PDF. */
export function OriginalDownload({row, endpoint, siteSlug, lang, attachment, label, version}: {
  row:any; endpoint:string; siteSlug:string; lang:'zh'|'en'; attachment?:string; label?:string; version?:number
}) {
  const a=row.originalApproval
  if (!hasOriginal(a)) return <span className="text-sm" role="note">{lang==='en'?'Approved original unavailable':'暂无核准原件'}</span>
  const params=new URLSearchParams({site:siteSlug})
  if(lang==='en') params.set('lang','en')
  if(attachment) params.set('attachment',attachment)
  if(version) params.set('version',String(version))
  return <a className="inline-flex flex-col text-sm font-semibold underline underline-offset-4" href={endpoint+'?'+params.toString()}>
    <span>{label || (lang==='en'?'Download original PDF':'下载核准 PDF 原件')}</span>
    <small>{a.revision} · {a.issuedAt.slice(0,10)}</small>
  </a>
}
