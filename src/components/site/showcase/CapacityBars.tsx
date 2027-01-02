import React from 'react'
import type { BlockBinding } from '../../../lib/design/public-model'

type Facts = NonNullable<BlockBinding['highlights']>
type Point = {fact:Facts[number];value:number}

// A scale only compares figures with the same published unit, qualifiers
// and scope. Formatting and significant zeroes stay intact in the labels.
function scales(facts:Facts) {
  const groups = new Map<string,Point[]>()
  for (const fact of facts) {
    const key = JSON.stringify([fact.unit,fact.scope,fact.prefix,fact.suffix])
    const value = Number(fact.value.replaceAll(',',''))
    const group = groups.get(key) ?? []
    group.push({fact,value})
    groups.set(key,group)
  }
  return [...groups.values()]
}

function Radar({rows,max,title}:{rows:Point[];max:number;title:string}) {
  function point(index:number,radius:number) {
    const angle = 2*Math.PI*index/rows.length
    return {x:120+Math.sin(angle)*radius,y:120-Math.cos(angle)*radius}
  }
  function polygon(radius:(row:Point)=>number) {
    return rows.map((row,i)=>{
      const {x,y}=point(i,radius(row))
      return x.toFixed(3)+','+y.toFixed(3)
    }).join(' ')
  }
  return <svg className="ed-radar" role="img" aria-label={title} viewBox="0 0 240 240">
    <title>{title}</title>
    {[22,44,66,88].map(r=><polygon key={r} points={polygon(()=>r)} />)}
    {rows.map(({fact},i)=>{
      const end=point(i,88)
      return <g key={fact.key}>
        <line x1={120} y1={120} x2={end.x} y2={end.y}/>
        <text {...point(i,106)} textAnchor="middle" dominantBaseline="central">{i+1}</text>
      </g>
    })}
    <polygon className="ed-readings" points={polygon(({value})=>88*value/max)} />
  </svg>
}

export function CapacityBars({facts,en}:{facts:Facts;en:boolean}) {
  return <div className="ed-scales">{scales(facts).map(group=>{
    const first = group[0].fact
    const peak = group.reduce((a,b)=>a.value>b.value?a:b)
    const comparable = group.every(row=>Number.isFinite(row.value) && row.value>=0)
    const radar = comparable && group.length>=3 && peak.value>0
    return <div key={first.key} className="ed-scale" data-radar={radar}>
      <div>
        {first.scope && <p>{first.scope}</p>}
        <ol>{group.map(({fact,value},i)=><li key={fact.key}>
          <div>
            <span>{radar && <small>{i+1}</small>}{fact.title}</span>
            <span>{fact.prefix}<strong>{fact.value}</strong>{fact.suffix} {fact.unit}</span>
          </div>
          {comparable && <div className="ed-ruler" aria-hidden="true">
            <span style={{width:(peak.value>0 ? 100*value/peak.value : 0)+'%'}} />
          </div>}
        </li>)}</ol>
        {comparable && peak.value>0 && <small>{en?'Scale maximum':'标尺上限'}　{peak.fact.display}</small>}
      </div>
      {radar && <Radar rows={group} max={peak.value} title={(en?'Capacity comparison':'产能对比')+' · '+group.map(({fact})=>fact.title+' '+fact.display).join(' · ')}/>}
    </div>
  })}</div>
}
