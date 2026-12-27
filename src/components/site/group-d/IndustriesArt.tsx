import React from 'react'

// R14 / Group-Complete-Studio / industry.cjs: wood and dial.
export function Wood() {
  return <svg className="wood" aria-hidden="true" viewBox="0 0 750 750" fill="none">
    {Array.from({length:29},(_,i) => <ellipse key={i} cx="375" cy="375" rx={180+i*6.3} ry={340-i*3}
      transform={`rotate(${i*3} 375 375)`} stroke="currentColor" opacity={.15+i*.008}/>)}
  </svg>
}

export function Dial({id}:{id:string}) {
  const rim = 'url(#'+id+'-rim)'
  return <svg className="meter" aria-hidden="true" viewBox="0 0 540 540" fill="none">
    <defs>
      <radialGradient id={id+'-rad'}>
        <stop stopColor="#1b364f"/><stop offset=".95" stopColor="#071520"/><stop offset="1" stopColor="#0e283e"/>
      </radialGradient>
      <linearGradient id={id+'-rim'} x1="0" x2=".8" y1="0" y2="1">
        <stop stopColor="#f4e9cc"/><stop offset=".28" stopColor="#d9ab60"/><stop offset=".42" stopColor="#584534"/>
        <stop offset=".6" stopColor="#f5d495"/><stop offset="1" stopColor="#726044"/>
      </linearGradient>
    </defs>
    <circle cx="270" cy="270" r="243" stroke={rim} strokeWidth="6" fill={'url(#'+id+'-rad)'}/>
    {[255,236,224,155,131,116,38].map(r => <circle key={r} cx="270" cy="270" r={r} stroke="#d0b178" opacity=".55"/>)}
    {Array.from({length:121},(_,i) => <path key={i} transform={`rotate(${i*2.25-135} 270 270)`}
      d={`M270 53v${i%10 ? i%5 ? 13 : 22 : 40}`} stroke={i%5 ? '#bac7d4' : '#ffdca8'} strokeWidth={i%10 ? 1 : 3}/>)}
    <path stroke="#e2bb76" strokeWidth="4" d="M155 386A163 163 0 1 1 385 386" opacity=".6"/>
    <path fill={rim} d="M309 308l-48-46 145-121-128 139z"/>
    <circle fill="#11283e" stroke={rim} strokeWidth="6" cx="270" cy="270" r="20"/>
    <path stroke="#d9b989" d="M270 370V490M210 436H330" strokeWidth="2"/>
    <circle fill="#eed3a2" cx="270" cy="436" r="8"/>
  </svg>
}
