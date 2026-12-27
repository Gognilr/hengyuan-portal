import React from 'react'

const paths = {
  ar:'M2 12 H21 M14 5l7 7-7 7',ne:'M4 20L20 4M6 4H20V18',chev:'M6 9l6 6 6-6',
  menu:'M1 7H23M1 16H23',download:'M12 2v13m-6-6 6 6 6-6M3 15v6h18v-6',
  down:'M12 1v21m-7-7 7 7 7-7',play:'M6 3L21 12 6 21Z',close:'M4 4l16 16M4 20L20 4',
  doc:'M4 2h10l6 6v14H4ZM14 2v6h6M8 12h8m-8 4h5',search:'M15.2 15.2L21.5 21.5',
  pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 0 1 16 0',globe:'M2 12H22',
}
export function Icon({name,className=''}:{name:keyof typeof paths;className?:string}) {
  return <svg className={'ic '+className} viewBox="0 0 24 24" aria-hidden="true"
    fill={name==='play'?'currentColor':'none'} stroke={name==='play'?'none':'currentColor'}
    strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
    {name==='search' && <circle cx="10" cy="10" r="7.2"/>}
    {name==='pin' && <circle cx="12" cy="10" r="2.8"/>}
    {name==='globe' && <><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.7" ry="10"/></>}
    <path d={paths[name]}/>
  </svg>
}

export function Threads() {
  return <svg className="thread" viewBox="0 0 1440 560" fill="none" aria-hidden="true">
    {Array.from({length:18},(_,i)=><path key={i} stroke="#74808f" opacity={.39-i*.015} strokeWidth={i?1:1.35}
      d={`M${120+i*2} 650C${732+10*i} 640 ${699+i*31} ${68+15*i} 1510 ${-40+i*7}`}/>)}
  </svg>
}
