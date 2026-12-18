import * as T from 'three'
import {aftBench,clamp,eta,onset,shelter,slope,smooth} from './course.js'

// A strip of dark skin with glints along the wet edges. The two rows of
// cups are small flared craters, attached to the same spine as the skin.
const bands=[.04,.05,.01,.06,.04,.36,.97,1,.64,.28,.17,.06,.13,.17,
             .08,.04,.02,.18,.03,.14,.21,.42,.94,.67,.18,.07,.03,.01]
const rings=80
const girth=u=>1.46*(1-u)**.93+.035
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
   const tilt=side*(.403+.041*Math.cos(k*1.58))+.082*Math.sin(18*u)
   const width=(.326-.062*u)*(1+.12*Math.sin(k*2.13+side))
   let last
   for(const [scale,depth,shade] of [[1.15,.96,0],[1,1.12,.73],[.79,1.18,1],[.59,1.18,.96],[.58,1.15,0],[0,1.10,0]]){
     const start=inkValues.length
     for(let j=0;j<12;j++){
       const a=j*Math.PI/6,r=width*scale
       const v=u+r*girth(u)*Math.sin(a)/19.5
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
 const frames=Array.from({length:rings+1},()=>new T.Vector3())
 const tangent=new T.Vector3(),normal=new T.Vector3(),face=new T.Vector3()
 const axes=new Float32Array((rings+1)*6)
 function flex(time,size){
   normal.set(1,0,0)
   for(let i=0;i<=rings;i++){
     tangent.subVectors(frames[Math.min(i+1,rings)],frames[Math.max(0,i-1)]).normalize()
     // Parallel transport keeps the underside continuous around the
     // hook, including when the tip points towards the viewer.
     normal.addScaledVector(tangent,-normal.dot(tangent)).normalize()
     face.crossVectors(normal,tangent)
     const u=i/rings
     const twist=.48+.62*Math.sin(8*u-time)+.33*Math.sin(time*.79-3*u)
     const muscle=size*(1+.074*Math.sin(16*u-time*2.2)+.04*Math.cos(8*u-time))
     const c=muscle*Math.cos(twist),s=muscle*Math.sin(twist)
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
 return {mesh,frames,flex}
}

// Integrate the tangent along the arm. Raising and retracting pay
// length through the waterline, without scaling a fixed silhouette.
export function tentacle(ink){
 const root=new T.Group(),arm=limb(ink)
 root.add(arm.mesh)
 root.userData.pose=(g,e,dz,clock,sink,waveY)=>{
   const left=eta(g,e),age=onset(e)-left
   const shape=((g.seed^Math.imul(31,e.id))>>>0)%17/16
   const phase=clock*3.13+e.id*1.7+shape*3.6
   const scale=e.at<21?.94:e.at<43?1:1.045
   const rise=smooth((age+.09)/1.09)
   const draw=smooth((1.12-left)/1.02)
   const slip=e.braced?smooth((g.d-e.slipAt)/2.4):0
   const length=21.6*scale
   const cut=1.09*(1-rise)+draw*(1-12.38/length)
   const rootX=-6.34+.27*Math.sin(phase)*(1-draw)
   root.scale.x=e.side
   root.position.z=dz
   let x=rootX,y=-cut*length,z=slope*rootX*draw
   for(let i=0;i<=rings;i++){
     const u=i/rings
     const du=clamp((u-cut)*rings,0,1)
     const pulse=phase-9.4*u
     // A slow undulation climbs the lower arm. A tighter bend runs
     // ahead of it at the tip and opens last during the downstroke.
     const reach=smooth((1.23-left-.53*u)/.69)
     const bend=.455+.095*shape+.047*Math.sin(phase*.84)
     const hook=smooth((u-bend)/.295)*(2.35+.38*Math.sin(phase-.7))
       +smooth((u-.754)/.258)*(3.75+.53*Math.sin(phase*1.37))
     const upright=1.36+.485*Math.sin(pulse)+.144*Math.sin(phase*1.48-16.2*u)
       -hook*smooth((rise-.16)/.75)
     const whip=.56*Math.cos(pulse*1.21)+.25*Math.sin(phase-20*u)
       +2.22*smooth((u-.864)/.136)*Math.sin(phase*.64-1)
     const theta=upright+(whip-upright)*reach
     const azimuth=(.31*Math.sin(pulse+.83)+.16*Math.sin(phase-5*u))*(1-reach)
       +Math.atan(slope)*reach
     const ds=length/rings*du
     x+=ds*Math.cos(theta)*Math.cos(azimuth)
     y+=ds*Math.sin(theta)+(i?1-du:0)*length/rings
     z+=ds*(reach*Math.cos(theta)*Math.sin(azimuth)+(1-reach)*Math.sin(azimuth))
     // The thicker base submerges first. The last few feet of the
     // tip recoil and slide under, leaving only foam astern.
     const v=clamp((u-cut)/Math.max(.01,1-cut),0,1)
     const reachX=rootX+(shelter-.74-rootX)*v
     const settle=smooth((.62-left-.22*v)/.4)
     const xx=x+settle*(reachX-x+.32*Math.sin(pulse)*Math.sin(Math.PI*v))
     const zz=z+settle*(slope*reachX-z+.53*Math.sin(pulse)*Math.sin(Math.PI*v))
     const surface=waveY(xx*e.side,dz+zz)
     const coil=.66+.48*Math.sin(pulse*1.46)+.34*Math.sin(phase*1.9-u*22)+.81*v**8
     const retreat=smooth((dz+slope*xx-aftBench-.08)/2.98)
     const waterline=Math.min(0,(u-cut)*length)+coil*smooth((u-cut)*12)
     const height=y+(waterline-y)*settle
     const wet=1-smooth(Math.max(0,height)/4.7)
     arm.frames[i].set(xx,height+surface*wet-4.3*(slip+retreat)-3.8*smooth(sink/.59),zz)
   }
   arm.flex(phase,scale)
 }
 return root
}
