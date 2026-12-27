import React, { useId } from 'react'
import type { PublicQuote } from '@/lib/trust/quotes'
import { comparableSeries } from '@/lib/trust/records'
import type { Locale } from '@/lib/design/public-model'

/** RD42. Only the independent approved observations are plotted. Every
 * amount, effective date and source remains available in the adjacent table. */
export function QuoteTrend({rows,lang,color,ruilai=false}:{
  rows:readonly PublicQuote[]; lang:Locale; color:string;ruilai?:boolean
}) {
  const id = useId()
  if (!comparableSeries(rows)) return null
  const low = Math.min(...rows.map(row=>row.price)), high = Math.max(...rows.map(row=>row.price))
  const times = rows.map(row=>ruilai ? new Date(Date.parse(row.quotedAt)+8*3600000).toISOString() : row.quotedAt)
  const dates = times.map(time=>time.slice(0,10))
  const years = dates[0].slice(0,4) !== dates[dates.length-1].slice(0,4)
  const intraday = new Set(dates).size !== rows.length
  const pad = Math.max(32,...rows.map(row=>String(row.price).length * 5),intraday ? 74 : years ? 48 : 32)
  const width = Math.max(ruilai?510:500,2*pad*rows.length + 22*(rows.length-1))
  const points = rows.map((row,index)=>({
    x:pad+(width-2*pad)*index/(rows.length-1),
    y:high===low ? 101 : (ruilai?165:163)-(ruilai?120:124)*((row.price-low)/(high-low)),
    label:intraday ? times[index].slice(ruilai && years ? 0 : 5,16).replace('T',' ') : dates[index].slice(years ? 0 : 5).replaceAll('-','.'),
    row,
  }))
  const path = points.map(({x,y})=>x+','+y).join(' ')
  const title = (lang==='en' ? 'Comparable quotes' : '同口径价格') + ' · ' + rows[0].currency + ' / ' + rows[0].unitCode
  return <div style={{maxWidth:'100%',overflowX:'auto'}} role="region" tabIndex={0} aria-label={title}>
    <svg viewBox={'0 0 '+width+(ruilai?' 228':' 222')} style={{width:'100%',minWidth:Math.round(width*.62),display:'block'}}
      role="img" aria-label={title}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity=".14"/>
        <stop offset="100%" stopColor={color} stopOpacity=".015"/>
      </linearGradient></defs>
      {(ruilai?[47,113,179]:[40,108,176]).map(y=><path key={y} d={'M18 '+y+'H'+(width-18)} stroke="currentColor" opacity=".25" strokeDasharray="4 5"/>)}
      <polygon points={pad+',176 '+path+' '+(width-pad)+',176'} fill={'url(#'+id+')'}/>
      <polyline points={path} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round"/>
      {points.map(({x,y,label,row})=><g key={row.id} fill="currentColor" textAnchor="middle">
        <circle cx={x} cy={y} r="6.5" fill="#fff" stroke={color} strokeWidth="3"/>
        <text x={x} y={y-17} fontSize="17" fontWeight="650">{row.price}</text>
        <text x={x} y="209" fontSize="15" opacity=".8">{label}</text>
      </g>)}
    </svg>
  </div>
}
