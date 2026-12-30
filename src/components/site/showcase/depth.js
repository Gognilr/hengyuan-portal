// Four-plane version of the original scene for browsers without worker WebGL.
// Only hand it to the clock once the material textures can actually be drawn.
export async function depthField(canvas){
 const faces=[],planes=[
  {slot:2,z:-110,side:1},{slot:0,z:-80,side:-1},
  {slot:3,z:102,side:1},{slot:1,z:176,side:-1}
 ]
 for(const {slot} of planes){
   const image=new Image()
   image.alt='';image.decoding='async'
   image.src='/qianyu/industry/c'+slot+'.webp'
   faces.push(image)
 }
 await Promise.all(faces.map(im=>im.decode()))
 const fg=canvas.getContext('2d',{alpha:true,desynchronized:true})
 const paint=fg
 if(!fg)throw Error('No canvas')
 const limits=[[0,267,855,543],[0,465,780,345],[665,0,775,526],[885,0,555,410]]
 let seed=19317
 const rnd=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
 const flakes=Array.from({length:208},(_,i)=>({x:rnd()*1544-100,y:rnd()*880-60,depth:rnd(),phase:6.283*rnd(),radius:i%12?.62+rnd()*1.15:4+rnd()*7}))
 const dot=document.createElement('canvas');dot.width=dot.height=96
 const fill=dot.getContext('2d'),g=fill.createRadialGradient(48,48,0,48,48,48)
 for(let [a,v] of [[0,1],[.13,.83],[.4,.36],[1,0]])g.addColorStop(a,'rgba(204,231,255,'+v+')')
 fill.fillStyle=g;fill.fillRect(0,0,96,96)
 const sun=document.createElement('canvas');sun.width=336;sun.height=226
 const ctx=sun.getContext('2d'),tex=ctx.createImageData(336,226)
 for(let i=0;i<tex.data.length;i+=4){
   const fx=((i/4)%336-168)/168,fy=Math.floor(i/1344)/226
   const d=fx/(.24+.21*fy)
   const shaft=(.48*Math.exp(-2.3*d*d)+.36*Math.exp(-.69*d*d)+.16*Math.exp(-.205*d*d))*Math.exp(-2.87*fy)
   const a=shaft*(1+.069*Math.cos(d*5.3)+.033*Math.sin(d*13.5)+.01*Math.sin(d*37))
   tex.data[i]=Math.min(255,183*a);tex.data[i+1]=Math.min(255,221*a);tex.data[i+2]=Math.min(255,253*a);tex.data[i+3]=255
 }
 ctx.putImageData(tex,0,0)
 const sparks=[[580,305,1],[784,465,3],[605,549,3],[311,362,1],[714,160,0],[663,184,0],[872,155,2],[897,474,2],[1048,268,2],[557,443,3],[740,337,0],[446,432,1],[694,488,1],[400,517,3]]
 let w,h,fit,cw,ch,x0,y0,transforms=[]
 function glow(cx,cy,len,thick,rot,strength){
    if(strength<.008)return
    fg.save();fg.globalAlpha=Math.min(1,strength);fg.translate(cx,cy);fg.rotate(rot)
    fg.drawImage(dot,-len,-thick,len*2,thick*2);fg.restore()
 }
 function resize(width,height,dpr){
    w=width;h=height;fit=Math.max(w/1344,h/756)
    x0=(w-fit*1344)*.5;y0=(h-fit*756)*.5
    cw=canvas.width=Math.max(1,Math.round(w*dpr));ch=canvas.height=Math.max(1,Math.round(h*dpr))
 }
 function draw(t,x,y,k){
    const u=(x-.5)*2,v=(y-.5)*2
    const sway=Math.sin(t*.76),turn=Math.cos(t*.63+.3)
    const offset=130*Math.sin(t*.86-.64)+96*u
    const start=330+offset,slant=.894+(.11*Math.sin(t*.61)+.18*u-.054*v)
    const energy=.95+.09*Math.sin(t*1.57)
    const zoom=1.069+(.024*Math.sin(t*.67-.38)+.26*k)
    const baseX=(-12*u-6*sway+12*k),baseY=(-7*v+2*turn-12*k)
    const bScale=cw/w,scale=fit*cw/w
    fg.setTransform(1,0,0,1,0,0);fg.clearRect(0,0,cw,ch)
    paint.setTransform(bScale*fit,0,0,bScale*fit,bScale*x0,bScale*y0)
    paint.fillStyle='#03070b';paint.fillRect(-5,-5,1354,766)
    paint.save();paint.globalCompositeOperation='lighter';paint.globalAlpha=Math.min(1,energy)
    paint.transform(1,0,slant,1,start,0)
    paint.drawImage(sun,-430,-4,860,847);paint.restore()
    for(let i=0;i<4;i++){
       const {side,z}=planes[i],pz=z/(1260-z)
       const rx=(baseX-(u*112+sway*55)*pz+side*(2.2*sway+54*k))
       const ry=(baseY-(v*83+turn*35)*pz+side*(1.68*turn+41*k))
       const rz=(.007*sway+.012*u+side*.004*turn-.05*k)
       const s=zoom+pz*(.032*Math.cos(t*.77)+k*.24)
       const C=Math.cos(rz)*s,S=Math.sin(rz)*s
       transforms[i]=[rx,ry,C,S]
       const [a,b,sw,sh]=limits[planes[i].slot]
       fg.setTransform(scale*C,scale*S,-scale*S,scale*C,cw*.5+scale*rx,ch*.5+scale*ry)
       fg.drawImage(faces[i],a,b,sw,sh,(a-720)*14/15,(b-405)*14/15,sw*14/15,sh*14/15)
    }
    fg.setTransform(scale,0,0,scale,x0*cw/w,y0*ch/h)
    const mx=(x*w-x0)/fit,my=(y*h-y0)/fit
    const bx=start+slant*386
    const r=.15+.043*Math.sin(t*1.4)
    glow(bx,380,495,99,Math.atan2(1,slant),r)
    glow(bx,366,235,40,-.56,r*1.3)
    glow(mx,my,182,182,0,.207)
    for(const [a,b,i] of sparks){
       const [dx,dy,C,S]=transforms[i]
       let xi=672+dx+C*(a-672)-S*(b-378),yi=378+dy+C*(b-378)+S*(a-672)
       let q=(xi-start-yi*slant)/73
       let lit=.75*Math.exp(-q*q)+.64*Math.exp(-((xi-mx)**2+(yi-my)**2)/18225)
       let L=(.55+.45*Math.cos(t*1.73+.42*a))*lit
       glow(xi,yi,83,62,0,L*.32);glow(xi,yi,42,3,-.57,L*.63);glow(xi,yi,5,5,0,L)
    }
    for(const p of flakes){
       let d=p.depth,px=p.x+(Math.sin(p.phase+t*(.32+d*.26))*19-u*41*d)
       let py=((p.y+150+t*(3+13*d))%916)-84-v*25*d
       if(px<0||py<0||px>1344||py>756)continue
       let q=(px-start-slant*py)/180,light=(.15+.85*Math.exp(-q*q))*(.7+.3*Math.sin(t*.86+p.phase))
       const r=p.radius
       fg.globalAlpha=light*(r<4?.91:.19)
       if(r<4){fg.fillStyle='#d3eaff';fg.fillRect(px,py,r,r)}
       else fg.drawImage(dot,px-r,py-r,2*r,2*r)
    }
    fg.globalAlpha=1
 }
 return {resize,draw,dispose(){faces.length=0}}
}
