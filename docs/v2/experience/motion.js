/* Offline design study. Canvas geometry only. No library, network, external texture or telemetry. */
(function(host){
const PI=Math.PI,TAU=PI*2,{sin,cos,pow,min,max}=Math
function create(canvas,mode=1,change=()=>{}){
 const ctx=canvas.getContext('2d',{alpha:false})
 if(!ctx)return null
 const win=canvas.ownerDocument.defaultView, reduce=host.matchMedia('(prefers-reduced-motion: reduce)')
 let width=0,height=0,compact=false,clock=0,rate=1,px=0,py=0,dx=0,dy=0,last=null,job=0
 let running=!reduce.matches,visible=true,observer,disposed=false
 const point=(e)=>{const rect=canvas.getBoundingClientRect();dx=max(-1,min(1,(e.clientX-rect.x)/rect.width*2-1));dy=max(-1,min(1,(e.clientY-rect.y)/rect.height*2-1))}
 const rest=()=>{dx=dy=0}
 function resize(){
  const rect=canvas.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  compact=rect.width<750
  const dpr=min(win.devicePixelRatio||1,1.8,Math.sqrt(2350000/(rect.width*rect.height)))
  width=rect.width;height=rect.height
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr)
  ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0)
  paint()
 }
 function field(color){ctx.fillStyle=color;ctx.fillRect(0,0,width,height)}
 function glow(x,y,r,first,last){
  const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,first);g.addColorStop(1,last);field(g)
 }
 function horizon(t){
  field('#07192e')
  glow(width*.8,height*.54,width*.64,'#174778','#07182d00')
  const rows=compact?62:100
  const c=compact?.737:.55
  const gain=compact?.51:.99
  ctx.globalCompositeOperation='lighter'
  for(let j=0;j<rows;j++){
   const k=j/rows,m=k*TAU
   const hue=207-22*sin(k*PI)+8*cos(t*.7)
   const light=46+26*pow(sin(k*PI),4)
   const warm=j>rows*.78&&j<rows*.86
   ctx.beginPath()
   ctx.strokeStyle=warm?'rgba(246,164,88,.43)':'hsla('+hue+',90%,'+light+'%,'+(.15+.3*pow(sin(m*1.5+t*.3),4))+')'
   ctx.lineWidth=j%9===0?1.35:.74
   for(let i=0;i<=168;i++){
    const u=i/168,x=u*width
    const a=sin(5.8*u+t*.46+1.5*k)*.11+sin(9*u+k*2.7-t*.45)*.13
    const b=sin(10*u-k*2.3+t*.52)*.14+sin(k*PI+u*5.2+t*.38)*.17
    const y=height*(c+gain*(a+b+.26*(k-.5)+.1*py+.06*px*cos(m)+.07*sin(14*u+k*4+t*.6)))
    if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)
   }
   ctx.stroke()
  }
  ctx.globalCompositeOperation='source-over'
  const shade=compact?ctx.createLinearGradient(0,0,0,height):ctx.createLinearGradient(0,0,width,0)
  shade.addColorStop(0,'#05172c');shade.addColorStop(.27,'#05172ce0');shade.addColorStop(.68,'#05172c05');if(compact)shade.addColorStop(1,'#05172cda');field(shade)
 }
 function plates(t){
  field('#090e18')
  const x0=width*(compact?.51:.71),y0=(compact?height-min(height*.27,width*.47):height*.5)
  const scale=compact?min(width*.245,height*.14):min(width*.184,height*.277)
  glow(x0,y0,scale*2,'#163453','#090e1800')
  const angle=.46+.22*cos(t*.49)+px*.17,tilt=.43+py*.12+.1*sin(t*.4)
  const ct=cos(tilt),st=sin(tilt)
  const space=.095+.052*(.5+.5*sin(t*.8))
  const project=(x,y,z,rot)=>{
   const X=x*cos(rot)-z*sin(rot),Z=x*sin(rot)+z*cos(rot)
   const Y=y*ct-Z*st,depth=y*st+Z*ct,d=scale*5.6/(5.6+depth)
   return [x0+X*d,y0+Y*d]
  }
  for(let j=6;j>=-6;j--){
   const rot=angle+j*(.04*sin(t*.7)+.035),Y=j*space
   const outline=[[-.88,-.75],[.88,-.75],[.95,-.68],[.95,.68],[.88,.75],[-.88,.75],[-.95,.68],[-.95,-.68]]
   const top=outline.map(([x,z])=>project(x,Y,z,rot)),bottom=outline.map(([x,z])=>project(x,Y+.052,z,rot))
   function face(points,fill,stroke){
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath()
    ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=.85;ctx.stroke()
   }
   for(let i=0;i<8;i++){
    const r=(i+1)%8
    face([top[i],top[r],bottom[r],bottom[i]],i===0?'#142b44':'#0a111d','#466282')
   }
   const metal=ctx.createLinearGradient(x0-scale,y0-scale+j*space*scale,x0+scale,y0+scale+j*space*scale)
   metal.addColorStop(0,'#6187a8');metal.addColorStop(.24,'#1d334c');metal.addColorStop(.49+.12*sin(t+j*.18),'#6888a5');metal.addColorStop(.7,'#10233a');metal.addColorStop(1,'#0e1929')
   face(top,metal,j===-6?'#e1faff':'#76b8dd')
   for(let i=1;i<17;i++){
    const z=-.68+1.36*i/17
    ctx.beginPath();ctx.moveTo(...project(-.945,Y,z,rot));ctx.lineTo(...project(.945,Y,z,rot))
    ctx.strokeStyle='#b8e3ff35';ctx.lineWidth=.7;ctx.stroke()
   }
   const pulse=pow(.5+.5*cos(t*1.45+j*.5),7)
   ctx.beginPath();ctx.moveTo(...top[0]);ctx.lineTo(...top[1]);ctx.lineTo(...top[2])
   ctx.lineWidth=1+1.45*pulse;ctx.strokeStyle='rgba(151,235,255,'+(.34+.66*pulse)+')'
   ctx.shadowBlur=14*pulse;ctx.shadowColor='#44d2ff';ctx.stroke();ctx.shadowBlur=0
  }
 }
 function loop(t){
  field('#f0f5ff')
  const x0=width*(compact?.51:.716),y0=(compact?height-min(height*.27,width*.47):height*.5)
  const scale=compact?min(width*.245,height*.128):min(width*.173,height*.254)
  glow(x0,y0,scale*1.8,'#c7e4ff','#f0f5ff00')
  const phase=t*.42,tilt=.6+.24*sin(t*.47)+.22*py
  const lines=[],count=compact?38:64
  for(let j=0;j<count;j++){
   const v=j/count*TAU
   let part
   for(let i=0;i<=288;i++){
    const a=TAU*i/288
    const radius=1+.38*cos(3*a+phase)+.19*cos(v+2*a+phase)
    const x=radius*cos(2*a),y=radius*sin(2*a),z=.53*sin(3*a+phase)+.2*sin(v+2*a+phase)
    const Y=y*cos(tilt)-z*sin(tilt),Z=y*sin(tilt)+z*cos(tilt)
    const turn=.32+px*.27+.15*sin(t*.3),d=scale*5/(5+Z)
    const point=[x0+(x*cos(turn)-Y*sin(turn))*d,y0+(x*sin(turn)+Y*cos(turn))*d]
    if(part)part.points.push(point)
    if(i%12===0&&i!==288){
     part={z:Z,points:[point],h:212+19*cos(v+a+phase),s:37+18*Z+7*sin(a+v),a:.41-.17*Z}
     lines.push(part)
    }
   }
  }
  lines.sort((a,b)=>b.z-a.z)
  ctx.lineWidth=compact?.82:1.04
  for(const l of lines){
   ctx.strokeStyle='hsla('+l.h+',90%,'+l.s+'%,'+l.a+')'
   ctx.beginPath();for(const p of l.points)ctx.lineTo(p[0],p[1]);ctx.stroke()
  }
 }
 function paint(){
  if(!width||disposed)return
  ;[horizon,plates,loop][mode-1](clock)
 }
 const active=()=>!disposed&&visible&&!host.document.hidden&&running
 function tick(now){
  job=0
  if(!active())return
  if(last===null)last=now
  if(now-last>=1000/32){
   clock+=min(.085,(now-last)/1000)*rate;last=now
   px+=(dx-px)*.075;py+=(dy-py)*.075;paint()
  }
  job=host.requestAnimationFrame(tick)
 }
 function sync(){
  if(job)host.cancelAnimationFrame(job)
  job=0;last=null
  if(active())job=host.requestAnimationFrame(tick)
  change({running,clock})
 }
 function preference(){if(reduce.matches){running=false;sync()}}
 const obs=new ResizeObserver(resize);obs.observe(canvas)
 if(host.IntersectionObserver){observer=new IntersectionObserver(e=>{visible=e[0].isIntersecting;sync()});observer.observe(canvas)}
 host.document.addEventListener('visibilitychange',sync)
 reduce.addEventListener('change',preference)
 canvas.parentElement.addEventListener('pointermove',point);canvas.parentElement.addEventListener('pointerleave',rest)
 resize();sync()
 return {
  currentTime(){return clock},
  play(v){running=v;sync()},
  rate(v){rate=v},
  seek(seconds){clock=seconds;paint()},
  mode(n){mode=n;clock=0;paint()},
  destroy(){disposed=true;sync();obs.disconnect();observer?.disconnect();host.document.removeEventListener('visibilitychange',sync);reduce.removeEventListener('change',preference);canvas.parentElement?.removeEventListener('pointermove',point);canvas.parentElement?.removeEventListener('pointerleave',rest)}
 }
}
host.SiteMotion={create}
})(window)
