// Small, integer-aligned layers keep the sky crisp at the game's native resolution.
import * as T from 'three'
import {random,clamp} from './course.js'

function layer(w,h){
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const p=canvas.getContext('2d')
 p.imageSmoothingEnabled=false
 p.fillStyle='#fff'
 return p
}
const px=(p,x,y,w=1,h=1)=>p.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))
const wrap=(x,w)=>x-Math.floor(x/w)*w

function moon(radius){
 const r=radius,k=Math.ceil(r*1.84),p=layer(2*k+1,2*k+1)
 const rnd=random(1901)
 // Mare Imbrium, the western ocean, the eastern seas and the rays of Tycho.
 const seas=[[-.33,-.40,.28,.22],[-.55,-.15,.22,.25],[-.7,.15,.13,.30],[-.43,.18,.18,.12],
             [.16,-.30,.19,.14],[.37,-.12,.23,.18],[.58,.03,.11,.12],[.67,-.36,.10,.09],[.32,.19,.14,.11]]
 const holes=[[-.29,.58,.092],[-.25,.08,.081],[.51,.40,.095],[.57,.52,.046],[.015,-.59,.071],[-.57,-.52,.046],[-.14,.36,.055]]
 const screen=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]
 for(let j=-k;j<=k;j++)for(let i=-k;i<=k;i++){
   const x=i/r,y=j/r,d=Math.hypot(x,y)
   if(d>1){
     if(d>1.07 && rnd()<.32*Math.exp(-5.5*(d-1.07)))px(p,k+i,k+j)
     continue
   }
   p.fillStyle='#000';px(p,k+i,k+j)
   let shade=.01+.27*Math.max(0,.62*x+.64*y+.18-Math.sqrt(1-d*d))
   const rough=.14*Math.sin(17*x+8*y)+.07*Math.cos(27*y-22*x)+.16*rnd()
   for(const [cx,cy,a,b] of seas){
     if(Math.hypot((x-cx)/a,(y-cy)/b)<.98+rough)shade=Math.max(shade,.26+.18*rnd())
   }
   for(const [cx,cy,a] of holes){
     const len=Math.hypot(x-cx,y-cy)/a
     if(len<1.27)shade=len>.85?(y<cy?.73:.02):.13
   }
   const ray=Math.atan2(y-.58,x+.29)
   if(Math.sin(ray*12+1.7*Math.sin(ray*7))>.97&&Math.hypot(x+.29,y-.58)<.62)shade*=.28
   if(d>.957)shade=0
   p.fillStyle='#fff'
   if((screen[(j&3)*4+(i&3)]+.65)/16>shade)px(p,k+i,k+j)
 }
 return {image:p.canvas,k}
}

// Dark billows edged in moonlight. Lower winds move more quickly than high cirrus.
function cloud(rnd,w,h){
 const p=layer(w,h),lobes=[]
 for(let i=0;i<12;i++)lobes.push([.11+rnd()*.78,.045+rnd()*.18,.22+rnd()*.7])
 for(let i=0;i<w;i++){
   const x=i/w
   let y=0
   for(const [cx,r,a] of lobes){
     y=Math.max(y,a*Math.sqrt(Math.max(0,1-((x-cx)/r)**2)))
   }
   const edge=Math.sin(Math.PI*x)**.65
   const depth=Math.round(h*(.15+y*.84)*edge)
   const low=h-1-Math.floor(1.3+.72*Math.sin(x*8)+.52*Math.cos(x*16))
   if(depth<1)continue
   p.fillStyle='#000';px(p,i,low-depth,1,depth+1)
   p.fillStyle='#fff'
   if(rnd()<.86)px(p,i,low-depth)
   if(depth>3&&rnd()<.42)px(p,i,low-depth+1+Math.floor(rnd()*depth*.33))
   if(rnd()<.44)px(p,i,low)
 }
 for(let i=0;i<9;i++)px(p,rnd()*w*.75,h-1-rnd()*h*.29,1+rnd()*w*.24)
 return p.canvas
}

export function sky(w,height){
 const h=Math.round(.255*height),p=layer(w,height),rng=random(2501)
 const texture=new T.CanvasTexture(p.canvas)
 texture.minFilter=texture.magFilter=T.NearestFilter;texture.generateMipmaps=false
 const radius=Math.max(7,Math.round(Math.min(.265*h,.11*w)))
 const disk=moon(radius)
 const stars=[]
 for(let n=0;n<w*h/245;n++){
   const x=rng(),y=rng()
   stars.push([w*x,h*y,rng()*6.28,rng()*.9+.7,n%18===0])
 }
 const mist=layer(w,h)
 for(let i=0;i<w*2.6;i++){
   const x=rng(),q=rng()+rng()+rng()-1.5
   const y=.65-x*.78+.13*Math.sin(x*4.6)+q*.18
   if(rng()<.56)px(mist,x*w,y*h)
 }
 const clouds=[
  [.07,.435,.39,.083,.018],[.33,.78,.21,.047,.033],[.72,.676,.34,.068,.024],
  [.96,.39,.29,.07,.018],[.15,.85,.36,.092,.032],[.85,.85,.32,.092,.035],
  [.48,.24,.14,.032,.015],[.75,.33,.18,.033,.013]
 ].map(([x,y,a,b,speed])=>({x,y,speed,image:cloud(rng,Math.round(a*w),Math.max(4,Math.round(b*h)))}))
 const banks=[0,.32,.63,.96,1.3].map((x,i)=>({x,image:cloud(rng,Math.round(w*(.34+.12*rng())),Math.round(h*(.11+.10*rng())))}))
 const mountains=layer(w*2,h+2)
 for(let i=0;i<w*2;i++){
   const x=i/w-1,edge=clamp((Math.abs(x)-.115)*2.74,0,1)
   const peak=Math.max(0,.74+.23*Math.sin(x*31)+.18*Math.cos(x*79)+.078*Math.sin(x*131)+.056*rng())
   const n=Math.round(h*(.012+.245*edge**1.46*peak))
   mountains.fillStyle='#000';px(mountains,i,h-n,1,n+2)
   mountains.fillStyle='#fff';px(mountains,i,h-n)
   for(let j=1;j<n;j++)if(rng()<.18*(1-j/n))px(mountains,i,h-n+j)
 }
 let stamp=-1,prevPan=0
 function draw(t,pan,storm,reduce){
   const clock=reduce?0:Math.floor(t*15)/15
   const shift=Math.round(w*pan)
   const mx=Math.round(w*.236+shift*.44)
   if(stamp===clock&&prevPan===shift)return mx/w
   stamp=clock;prevPan=shift
   p.fillStyle='#000';p.fillRect(0,0,w,height);p.fillStyle='#fff'
   p.drawImage(mist.canvas,shift,0)
   for(const [x,y,phi,hz,big] of stars){
     const v=Math.sin(phi+clock*hz),a=wrap(x+shift,w)
     if(v<-.78&&!big)continue
     px(p,a,y)
     if(big&&v>-.35){
       px(p,a-1,y,3)
       const r=v>.67?3:1;px(p,a,y-r,1,2*r+1)
     }
   }
   // A brief, tapered meteor, well above the steering cues.
   const cycle=Math.floor((clock+4)/11),age=wrap(clock+4,11)
   if(age<.96){
     const a=wrap(.91-cycle*.271,1)
     for(let j=0;j<38;j++){
       const u=age-j*.012
       if(u<0||u>.54||j>19&&j%3)continue
       px(p,(a-.47*u)*w+shift,(.07+.42*u)*h)
     }
   }
   p.drawImage(disk.image,mx-disk.k,Math.round(h*.502)-disk.k)
   const wind=clock+Math.max(0,clock-43)*1.4
   for(const c of clouds){
     const x=Math.round(w*(wrap(c.x+c.speed*wind+.5,1.5)-.5)+shift-c.image.width/2)
     const y=Math.floor(c.y*h)-c.image.height
     p.drawImage(c.image,x,y)
     p.drawImage(c.image,x+Math.round(w*1.5),y)
   }
   if(storm>0){
     for(const c of banks){
       const x=Math.round(w*(wrap(c.x+.071*clock+.5,1.6)-.5)+shift-c.image.width/2)
       const y=Math.round(h-(h*.12)*storm-c.image.height*storm)
       p.drawImage(c.image,x,y)
       p.drawImage(c.image,x+Math.round(w*1.6),y)
     }
   }
   if(storm>.3&&!reduce){
     const bolt=wrap(clock+4.38,7.2)
     if(bolt<.2){
       let x=Math.round((Math.floor((clock+4.38)/7.2)%2?.23:.83)*w)+shift
       for(let y=Math.round(h*.54);y<h;y++){
         x+=Math.sign(Math.cos(y*.41)+.22*Math.sin(y*.17))
         px(p,x,y)
         if(y>h*.75&&bolt<.1)px(p,x-(y-h*.75)*.72,y)
       }
     }
   }
   p.drawImage(mountains.canvas,-Math.round(w/2)+shift,0)
   for(let x=0;x<w;x++)if((x*7%13)<8)px(p,x,h+1)
   // Connect the horizon to the far edge of the 3D water plane.
   for(let j=0;j<h*.47;j++){
     const a=mx+Math.round(w*.022*Math.sin(j*5.51+clock*1.82))
     const width=(.006+.023*(.5+.49*Math.sin(3.81*j+clock*2.7)))*w
     if(Math.sin(.92*clock+j*5.32)>.04)px(p,a-width*.5,h+2+j,width)
   }
   texture.needsUpdate=true
   return mx/w
 }
 return {texture,draw}
}
