import * as T from 'three'
import {aftBench,clamp,eta,onset,shelter,slope,smooth} from './course.js'

// A strip of dark skin with glints along the wet edges. The two rows of
// cups are small flared craters, attached to the same spine as the skin.
const bands=[.04,.05,.01,.06,.04,.36,.97,1,.64,.28,.17,.06,.13,.17,
             .08,.04,.02,.18,.03,.14,.21,.42,.94,.67,.18,.07,.03,.01]
const rings=80
const girth=u=>1.42*(1-u)**.89+.037
function limb(ink){
 const axial=[],inkValues=[],indices=[]
 function vertex(u,a,r,shade){
   axial.push(u,Math.sin(a)*r,Math.cos(a)*r)
   return inkValues.push(shade)-1
 }
 function join(a,b,n){
   for(let i=0;i<n;i++){
     const j=(i+1)%n
     indices.push(a+i,a+j,b+i,b+i,a+j,b+j)
   }
 }
 const n=bands.length
 for(let i=0;i<=rings;i++){
   const u=i/rings,start=inkValues.length
   const r=girth(u)*(1+.037*Math.sin(43*u)+.021*Math.sin(91*u))
   for(let j=0;j<n;j++){
     const a=j*2*Math.PI/n
     const ridge=Math.cos(7*a+u*13)
     vertex(u,a,r*(1+.026*ridge),bands[j]+.084*ridge)
   }
   if(i)join(start-n,start,n)
 }
 // Tighter, smaller suckers towards the curl. The raised lip and the
 // dark well both remain legible when the arm rolls away from the moon.
 for(let k=0;k<17;k++)for(const side of [-1,1]){
   const u=.09+.87*(1-(1-(k+.23*side)/17)**1.48)
   const tilt=side*.434+.032*Math.sin(36*u)
   const width=.374-.073*u
   let last
   for(const [scale,depth,shade] of [[1.15,.96,0],[1,1.14,.95],[.79,1.23,1],[.61,1.23,1],[.58,1.15,0],[0,1.10,0]]){
     const start=inkValues.length
     for(let j=0;j<12;j++){
       const a=j*Math.PI/6,r=width*scale
       const v=u+r*girth(u)*Math.sin(a)/17.7
       vertex(v,tilt+r*Math.cos(a),depth*girth(v),shade)
     }
     if(last!==undefined)join(last,start,12)
     last=start
   }
 }
 const geo=new T.BufferGeometry()
 const position=new T.Float32BufferAttribute(new Float32Array(axial.length),3)
 position.setUsage(T.DynamicDrawUsage)
 geo.setAttribute('position',position)
 geo.setAttribute('ink',new T.Float32BufferAttribute(inkValues,1))
 geo.setIndex(indices)
 const mesh=new T.Mesh(geo,ink)
 mesh.frustumCulled=false
 const spine=Array.from({length:13},()=>new T.Vector3())
 const curve=new T.CatmullRomCurve3(spine)
 const frames=Array.from({length:rings+1},()=>new T.Vector3())
 const tangent=new T.Vector3(),normal=new T.Vector3(),face=new T.Vector3()
 const axes=new Float32Array((rings+1)*6)
 function flex(time,size){
   for(let i=0;i<=rings;i++)curve.getPoint(i/rings,frames[i])
   for(let i=0;i<=rings;i++){
     tangent.subVectors(frames[Math.min(i+1,rings)],frames[Math.max(0,i-1)]).normalize()
     normal.set(tangent.y,-tangent.x,0).normalize()
     face.crossVectors(normal,tangent)
     // A travelling twist presents the underside as the tip uncoils.
     const twist=.19+.29*Math.sin(7*i/rings-time)+.13*Math.sin(time*.71)
     const c=size*Math.cos(twist),s=size*Math.sin(twist)
     for(let k=0;k<3;k++){
       const a=normal.getComponent(k),b=face.getComponent(k)
       axes[6*i+k]=c*a-s*b;axes[6*i+k+3]=s*a+c*b
     }
   }
   const out=position.array
   for(let i=0;i<out.length;i+=3){
     const t=axial[i]*rings,k=Math.min(rings-1,Math.floor(t)),v=t-k
     const j=k*6,a=frames[k],b=frames[k+1],x=axial[i+1],z=axial[i+2]
     for(let d=0;d<3;d++){
       const l=j+d
       const from=a.getComponent(d)+axes[l]*x+axes[l+3]*z
       const to=b.getComponent(d)+axes[l+6]*x+axes[l+9]*z
       out[i+d]=from+v*(to-from)
     }
   }
   position.needsUpdate=true
 }
 return {mesh,spine,flex}
}

// One towering hooked arm, not a gate. Alternating curls change the
// silhouette without moving the safe end of the sweep.
const hooks=[
 [[-7,-3],[-6.5,.2],[-5.1,2.4],[-4.8,4.8],[-5.3,7.3],[-4.5,9.9],[-2.7,11.5],[-.53,11.72],[1.08,10.66],[1.23,9.21],[.35,8.41],[-.7,8.67],[-.89,9.52]],
 [[-7,-3],[-6.2,.1],[-6.3,2.4],[-5,4.6],[-2.8,5.95],[-1.79,7.91],[-2.42,9.75],[-2.3,11.18],[-1.08,12.41],[.7,12.32],[1.44,11.32],[1.15,10.53],[.38,10.48]]
]
export function tentacle(ink){
 const root=new T.Group()
 const arm=limb(ink)
 root.add(arm.mesh)
 root.userData.pose=(g,e,dz,clock,sink,waveY)=>{
   const left=eta(g,e),age=onset(e)-left
   const variant=(g.seed^Math.imul(31,e.id))&1
   const curl=hooks[variant],phase=e.id+clock*2.42
   const scale=e.at<21?.91:e.at<43?1:1.08
   const rise=smooth((age+.06)/.88)
   const slip=e.braced?smooth((g.d-e.slipAt)/2.4):0
   root.scale.x=e.side
   root.position.z=dz
   for(let i=0;i<curl.length;i++){
     const u=i/(curl.length-1)
     // Acceleration travels up the arm. The far end uncurls last and
     // comes down along precisely the diagonal tested by the helm.
     const lash=smooth((.92-left-.24*u)/.66)
     const [x,y]=curl[i]
     const whip=phase-u*5
     const strike=-8.36+(8.36+shelter-.73)*u
     const swing=x+.46*Math.sin(whip)+.69*u*Math.sin(phase*.87)
     const px=swing+(strike-swing)*lash
     const z=(.87*Math.sin(whip+2)-1.32+u*2.27)*(1-lash)+slope*strike*lash
     const surface=waveY(px*e.side,dz+z)
     const retreat=smooth((dz+slope*strike-aftBench-.38)/2.86)
     const high=scale*(y+.32*u*Math.sin(whip*.79)-15*(1-rise))
     const low=.52+.27*Math.sin(whip)+.23*Math.sin(9*u)-3.4*(retreat+slip)
     const height=high+(low-high)*lash-3.8*smooth(sink/.59)
     arm.spine[i].set(px,height+surface*(.23+.77*lash),z)
   }
   arm.flex(phase,scale*(.93+.07*rise))
 }
 return root
}
