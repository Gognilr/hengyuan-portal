import React, { useId } from 'react'

// R14 tech.cjs · wave and lineArt, with per-instance paint servers for the canvas.
export function Wave({index}:{index:number}) {
  const id = useId()
  const fill = 'url(#'+id+')'
  return <svg viewBox="0 0 800 476" fill="none" className="tx-glass" aria-hidden="true">
    <defs><linearGradient id={id} x2=".25" y2="1">
      <stop stopColor="white" stopOpacity=".95"/><stop offset=".85" stopColor="white" stopOpacity=".14"/>
      <stop offset="1" stopColor="white" stopOpacity=".05"/>
    </linearGradient></defs>
    <g stroke="#fff" strokeWidth="1">
      {index===0 && Array.from({length:39},(_,j)=><path key={j}
        d={`M${82+j*8} ${287-j*4} c -51 -106 145 -160 ${433-j*1.9} ${3+j*.4} C${350+j*4} ${291-j*3} ${133+j*8} ${396-j*5} ${82+j*8} ${287-j*4}Z`}
        fill={!j?fill:'none'} opacity={j%6?'.29':'.96'}/>)}
      {index===1 && Array.from({length:33},(_,j)=><path key={j}
        d={`M${97+j*9} ${150-j*2.4} C${131+j*8} ${253-j*2.4} ${173+j*8} ${378-j*3.8} ${231+j*11} ${391-j*4} Q${483+j*7} ${337-j*4} ${509+j*6} ${193-j*2.4}`}
        strokeOpacity={j%4?'.34':'1'} fill={!j?fill:'none'}/>)}
      {index===2 && Array.from({length:3},(_,j)=><g key={j} transform={'translate(0 '+j*77+')'}>
        <path d="M75 165Q204 140 375 55L739 121Q568 205 439 231Z" fill={fill}/>
        {Array.from({length:20},(_,u)=><path key={u} opacity=".39" d={`M${75+u*18.2} ${165+u*3.3}q129 -25 300 -110`}/>)}
      </g>)}
    </g>
  </svg>
}

export function LineArt({index}:{index:number}) {
  const id = useId()
  const fill = 'url(#'+id+')'
  const plane = (y:number,red:boolean) => <g transform={'translate(306 '+y+') scale(1.19)'}>
    <path d="M-178 0L-25 -89L175 -3L27 91Z" stroke="#213b4b" fill={fill}/>
    <g transform="matrix(1 .43 -1 .575 -18 -65)">
      <path d="M0 0H75M0 14H35" stroke={red?'#ed3223':'#2d465b'} strokeWidth="7"/>
      <g stroke="#516678">
        {Array.from({length:7},(_,k)=><path key={k} d={'M0 '+(38+k*11)+'H160'}/>)}
        {Array.from({length:3},(_,k)=><path key={k} d={'M'+(44+k*44)+' 38v66'}/>)}
      </g>
    </g>
  </g>
  return <svg className="tx-diag" viewBox="0 0 600 415" fill="none" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" y1="0" x2=".45" y2="1">
      <stop stopColor="#fff"/><stop offset="1" stopColor="#8ca3b5" stopOpacity=".4"/>
    </linearGradient></defs>
    <g stroke="#a7b7c3" strokeWidth="1" fill="none">
      <path d="M0 205H600M300 0V415" strokeDasharray="5 8"/>
      <path d="M0 48H600M0 360H600M64 0V415M536 0V415" strokeOpacity=".46"/>
      <path d="M50 48H78M522 48H550M50 360H78M522 360H550M64 34V62M536 34V62M64 346V374M536 346V374" stroke="#566873"/>
    </g>
    {index===0 && <>{plane(279,false)}{plane(139,true)}
      <path d="M94 140V280M339 248V387M514 136V277" stroke="#ed3223" strokeWidth="1.4" strokeDasharray="5 4"/>
    </>}
    {index===1 && <g transform="translate(45 7)"><g transform="translate(250 60) rotate(-18)">
      {Array.from({length:6},(_,j)=><rect key={j} width="298" height="188" x="-150" y={j*19} rx="5" stroke="#687d8e" fill={fill}/>)}
      <rect width="298" height="188" x="-150" y="95" rx="4" fill="#f5f8fa" stroke="#354459"/>
      <path d="M-124 128H-50" stroke="#e12521" strokeWidth="9"/>
      {Array.from({length:78},(_,j)=><path key={j} d={'M'+(-120+j*3.1)+' 162v85'} stroke="#213040" strokeWidth={[1,2,3,1,3,1,1][j%7]}/>)}
      <path d="M-168 204H168" stroke="#ed3223" strokeWidth="3"/>
    </g></g>}
    {index===2 && <g transform="translate(300 197) rotate(-26)" fill="none" stroke="#364d60">
      <circle r="181" strokeDasharray="4 5"/><circle r="132"/><circle r="98" fill={fill}/>
      {Array.from({length:58},(_,j)=><path key={j} d={'M0 -152v'+(j%4?9:21)} transform={'rotate('+360*j/58+')'}/>)}
      {Array.from({length:26},(_,j)=><ellipse key={j} rx="98" ry={j*3.8} opacity=".6"/>)}
      <path d="M0 -162V-92M-10 -177H10" stroke="#ea3020" strokeWidth="4"/><circle cy="-97" r="9" fill="#ea3020" stroke="none"/>
      <path d="M-270 0H270" strokeDasharray="5 4" stroke="#ea3020"/>
    </g>}
    {index===3 && <g transform="translate(271 196) rotate(14)">
      {Array.from({length:6},(_,j)=><g key={j} transform={'translate('+j*12+' '+j*-7+')'}>
        <path d="M-128 -126H81L128 -79V166H-128Z" fill={j===5?'white':fill} stroke="#4e6171"/>
        <path d="M81 -126v47h47" fill={fill} stroke="#4e6171"/>
      </g>)}
      <g transform="translate(60 -35)">
        <path d="M-100 -89H16" stroke="#324a5a" strokeWidth="10"/>
        {Array.from({length:7},(_,j)=><path key={j} d={'M-100 '+(-47+j*24)+'H87'} stroke="#7e909e"/>)}
        <circle cx="95" cy="93" r="64" fill="#e72b1b"/><path d="M62 94l22 22 48 -50" stroke="#fff" strokeWidth="7"/>
      </g>
    </g>}
  </svg>
}
