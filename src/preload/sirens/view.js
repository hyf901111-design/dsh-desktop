import * as T from 'three'
import * as M from './forms.js'
import {sky} from './sky.js'
import {ocean,disturbance,rollerHeight} from './seascape.js'
import {clamp,smooth,heightAt,seaState,leadIn,duration,distance,slope,lockTime,onset,eta,range,call,random,center} from './course.js'
export function world(canvas,overlay){
 const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'low-power'})
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,1,.2,180)
 const {sea,frame}=ocean();scene.add(sea)
 const {ship,mast,yard,captain,canvas:linen,marks,oars,bow,stern,splinters}=M.galley()
 const wood=M.flotsam(),froth=disturbance('breakup',frame)
 scene.add(wood,froth)
 const cove=M.cove(),swash=disturbance('beach',frame)
 scene.add(ship,cove,swash)
 const p=overlay.getContext('2d')
 let W,H,aspect,tilt,refW,refH,heavens
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const models={song:M.siren,reef:M.shoal,island:M.island,maelstrom:()=>new T.Group(),
   shark:M.shark,pursuit:M.shark,wreck:M.wreck,ship:M.merchant}
 const pool=Object.fromEntries(Object.keys(models).map(k=>[k,[]]))
 const rain=random(7912)
 const drops=Array.from({length:95},()=>[rain(),rain(),rain()+.72])
 function place(e){
   const poolOf=pool[e.kind]
   let o=poolOf.find(a=>!a.mesh.visible)
   if(!o){
     const mesh=models[e.kind](poolOf.length)
     const foam=disturbance(e.kind,frame)
     scene.add(mesh)
     scene.add(foam)
     o={mesh,foam};poolOf.push(o)
   }
   o.mesh.visible=true;o.foam.visible=true
   return o
 }
 function resize(){
   refW=canvas.clientWidth;refH=canvas.clientHeight
   if(!refW||!refH)return
   aspect=refW/refH
   W=Math.round(clamp(refW*.9,246,442));H=Math.min(660,Math.round(W/aspect))
   W=Math.round(H*aspect)
   renderer.setSize(W,H,false);overlay.width=W;overlay.height=H
   cam.aspect=aspect
   const tan=clamp(.412/aspect,.518,.865)
   cam.fov=2*Math.atan(tan)*180/Math.PI
   tilt=Math.atan(tan*.49)
   cam.updateProjectionMatrix()
   scene.background?.dispose();heavens=sky(W,H);scene.background=heavens.texture
 }
 resize()
 const point=new T.Vector3()
 const dolly=new T.Vector3(),focus=new T.Quaternion(),look=new T.Euler()
 const bonds=captain.getObjectByName('Bindings')
 function coord(x,y,z){
    point.set(x,y,z).project(cam)
    return [Math.round(W*(point.x+1)/2),Math.round(H*(1-point.y)/2)]
 }
 const particles=[]
 function splash(x,y=0,z=0,n=12){
    for(let i=0;i<n;i++)particles.push({x,y,z,vx:(Math.random()-.5)*6,vy:1+Math.random()*3,life:.24+.26*Math.random()})
 }
 function draw(g,dt){
   if(canvas.clientWidth!==refW||canvas.clientHeight!==refH)resize()
   if(!W||!H)return
   const sink=g.sinking??0,broken=g.sinking!=null
   const t=g.t,elapsed=g.run+leadIn,coast=g.landed||0,clock=elapsed+coast+sink+(g.time||0)
   const close=reduced.matches?0:smooth(sink/.61)
   const recoil=broken?Math.max(0,.32-sink):g.damage
   const arrive=1-Math.exp(-coast*1.09)
   const s=g.d+2.12*arrive
   const rock=reduced.matches?0:recoil*Math.sin((t+sink)*78)*(broken?.63:.38)
   const intro=g.title?1:reduced.matches?0:1-smooth(elapsed/3.65)
   const calm=smooth((t-73)/8)
   const storm=smooth((t-41)/4)*(1-calm)
   const windScale=(seaState(t)+.09*intro)*(1-.52*calm)
   const eddy=g.events.find(e=>e.kind==='maelstrom'&&e.warning&&Math.abs(range(g,e))<38)
   const pit=frame.pit.value
   if(eddy)pit.set(eddy.x,-range(g,eddy),smooth((onset(eddy)-eta(g,eddy))/.6)*smooth((eta(g,eddy)+.67)/.46)*(eddy.fork?1:.58)*(1-.86*smooth(sink/.92)))
   else pit.set(0,0,0)
   const whirl=eddy?.fork?smooth((2.51-eta(g,eddy))/1.57)*smooth((eta(g,eddy)+.64)/.74):0
   // Consecutive swells can be visible together, one in the wake and
   // one at the horizon. Let them pass independently without a cut.
   const rolls=frame.rolls.value
   let visible=0
   for(const e of g.events){
     if(e.kind!=='wave')continue
     const left=eta(g,e)
     if(left>=3.36||left<=-1.18)continue
     const height=e.amplitude*smooth((3.36-left)/1.1)*smooth((left+1.18)/.72)*(1-smooth(sink/.5))
     rolls[visible++].set(-range(g,e),slope*e.side,height)
   }
   for(let j=visible;j<rolls.length;j++)rolls[j].set(0,0,0)
   const waveY=(x,z)=>{
     const r=Math.hypot(pit.x-x,pit.y-z)
     let h=heightAt(x,z,s,clock,windScale)
     for(let i=0;i<visible;i++)h+=rollerHeight(x,z,rolls[i])
     return h+pit.z*(.34*Math.exp(-2.46*(r-3.65)**2)-2.32*Math.exp(-r*r*.174))
   }
   const x=g.x+((g.cove?.x??g.x)-g.x)*arrive,lean=g.lean*(1-arrive)
   const fore=waveY(x,-1.75),aft=waveY(x,1.75),mid=waveY(x,0)
   const heave=.29*(fore+aft)+.42*mid
   const pitch=Math.atan2(fore-aft,3.5),bank=.5*(waveY(x+1,0)-waveY(x-1,0))
   ship.position.set(x,heave-.035,0)
   ship.rotation.set(pitch*(reduced.matches?.32:.82),-lean*.66-.21*intro,bank*(reduced.matches?.36:.83)-lean*.23+rock)
   // Pull the camera out to show the stern when a fin enters the wake.
   const hunt=g.events.find(e=>e.kind==='pursuit'&&eta(g,e)<3.53&&eta(g,e)>-1.26)
   const race=hunt?smooth((3.53-eta(g,hunt))/1.18)*smooth((eta(g,hunt)+1.26)/1.29):0
   const ride=reduced.matches?0:g.surfGain*smooth(g.boost/1.54)*smooth((1.54-g.boost)/.33)
   const camZ=(11.25+race*4.12+whirl*3.42+ride*.88+clamp((.55-aspect)*7,0,2.3))*(1-.417*intro)*(1-.182*close)
   const y=camZ*Math.tan(tilt+Math.atan(Math.tan(cam.fov*Math.PI/360)*(.52-.084*intro-.52*race-.156*close)))
   cam.position.set(x*(.78-.29*whirl+(.22+.29*whirl)*close)+rock+intro*.92,y+rock*.33+heave*.31,camZ)
   cam.rotation.set(-tilt,x*.0021-lean*.016-g.pull*.027,0,'YXZ')
   // A continuous move down to the after benches shows why the captain
   // cannot steer. Return to the chase view before the first call.
   const reveal=g.title||g.retry?0:reduced.matches?+(elapsed<2.6):smooth(elapsed/1.18)*(1-smooth((elapsed-2.38)/1.88))
   // A longer lens avoids exaggerating the nearest rowers' heads.
   const page=g.page||0,progress=reduced.matches?.48:smooth(g.pageTime/6||0)
   const zoom=page===1?.88+.19*progress:page===2?2.25:page===3?3.1:1+reveal*1.32
   if(cam.zoom!==zoom){cam.zoom=zoom;cam.updateProjectionMatrix()}
   if(reveal>0){
     const azimuth=.47-.142*elapsed,reach=(2.16+.8*smooth((aspect-.72)/.38))*zoom
     const angle=Math.min(.36,tilt+.041)
     dolly.set(reach*Math.sin(azimuth),1.355+reach*Math.tan(angle),reach*Math.cos(azimuth)-.25)
     dolly.applyQuaternion(ship.quaternion).add(ship.position)
     focus.setFromEuler(look.set(-angle,azimuth,0,'YXZ')).premultiply(ship.quaternion)
     cam.position.lerp(dolly,reveal);cam.quaternion.slerp(focus,reveal)
   }
   if(page===1){
     // Stay well clear of the ship. The first cut shows the singer at the reef.
     cam.position.set(1.84+progress*1.8,5.75+.09*Math.sin(clock),-2.98)
     cam.lookAt(4.16,3.82,-11.4)
   }else if(page===2||page===3){
     // A long lens on the starboard bench, then a reverse angle on the mast.
     const king=page===3
     const az=king?-.54+.38*progress:.19+.18*progress
     const pitch=king?.18+.075*progress:.19
     const range=(king?.87+.23*progress:1.12+.21*progress)*zoom*(1+.32*smooth((aspect-.67)/.54))
     dolly.set((king?0:.45)+range*Math.sin(az),(king?1.675:1.23)+range*Math.tan(pitch),(king?-.215:1.105)+range*Math.cos(az))
     cam.position.copy(dolly.applyQuaternion(ship.quaternion).add(ship.position))
     cam.quaternion.setFromEuler(look.set(-pitch,az,0,'YXZ')).premultiply(ship.quaternion)
   }
   cam.updateMatrixWorld()
   const U=sea.material.uniforms
   U.s.value=s;U.clock.value=clock;U.windScale.value=windScale;U.ship.value=x
   U.drift.value=g.vx*(1-arrive);U.idle.value=+(!!g.landed||!!g.title||sink>.22)
   const pan=Math.tan(cam.rotation.y)*Math.cos(tilt)/Math.tan(cam.fov*Math.PI/360)/aspect*.5
   U.width.value=W;U.flow.value=g.flow*(1-arrive);U.tide.value=g.drift
   U.moon.value=heavens.draw(clock,pan,storm,reduced.matches)
   for(const q of Object.values(pool))for(const {mesh,foam} of q){mesh.visible=false;foam.visible=false}
   cove.visible=swash.visible=!!g.cove&&t>69
   if(cove.visible){
     cove.position.set(g.cove.x,0,-13.4+s-distance(duration))
     swash.position.set(g.cove.x,.013,cove.position.z+7.18)
     swash.material.uniforms.age.value=clock
     swash.material.uniforms.strength.value=calm
   }
   const encounters=g.events.slice()
   if(intro>0)encounters.push({kind:'song',cover:true,side:1,x:4.16,at:t+2})
   for(const e of encounters){
     if(e.kind==='wave'||e.kind==='cove')continue
     const left=eta(g,e),song=e.kind==='song',pursuit=e.kind==='pursuit'
     // Neither singer tracks the ship. Each rock has the same fixed
     // world coordinate before and after the ship draws level with it.
     const dz=e.cover?-11.4+s:-range(g,e)-(s-g.d)
     if(pursuit?e!==hunt:dz< -57||dz>7)continue
     const {mesh:o,foam}=place(e)
     const F=foam.material.uniforms
     const since=onset(e)-left
     foam.position.set(e.x,.026,dz)
     F.age.value=Math.max(0,song?4.1-left:since)
     F.side.value=e.side
     F.strength.value=song?call(left):smooth((since+.45)*1.6)
     if(e.kind==='maelstrom'){
       F.age.value*=1.68;F.gap.value=e.fork?1.82:1
       continue
     }
     if(pursuit){
       const lock=lockTime(e),rise=smooth(since/.77),charge=smooth((lock-left)/lock)
       const dive=smooth((.21-left+sink)/.51)
       // The fin cuts across the wake before lining up for a straight run.
       // Its heading and the widening wake are the only attack tells.
       const sway=e.side*smooth((left-lock)/.98)
       const u=e.x+sway*(1.63+.44*Math.sin(clock*4))
       const z=6.23-.68*rise-2.8*charge+Math.min(0,left)*9.2
       const yaw=Math.PI/2+.54*sway+(.136-.096*charge)*Math.cos(clock*6)
       o.position.set(u,waveY(u,z)-1.96+1.45*rise+.69*charge-2.35*dive,z)
       o.scale.setScalar(1.24)
       o.rotation.set(0,yaw,.09*Math.cos(7.18*clock)-.36*dive)
       o.children[1].rotation.y=.73*Math.sin((e.locked?14:9)*clock)
       foam.position.set(u,.04,z)
       foam.rotation.order='YXZ';foam.rotation.y=yaw
       F.side.value=1;F.strength.value=rise*(1-dive);F.gap.value=e.locked?1:0
       continue
     }
     if(e.kind==='shark'||e.kind==='wreck'||e.kind==='ship'){
       const u=center(e,left),dir=Math.sign(e.speed)
       const tide=clock*3.94+e.id
       foam.position.x=u
       F.side.value=dir
       o.position.set(u,waveY(u,dz),dz)
       if(e.kind==='shark'){
         // Tail stays submerged. The leading fin precedes a low, arcing breach.
         const breach=1.87+.12*Math.cos(e.id+g.wind)
         const breakWater=smooth((breach-left)*1.63)*smooth((left+.002)*1.65)
         const dive=e.hit?smooth((t+sink-e.hitAt)/.21):smooth((.07-left)/.57)
         o.scale.set(dir*1.19,1.18,1.12)
         o.position.y+=-.67-1.74*dive+.87*breakWater+.061*Math.sin(tide)-1.46*(1-smooth((since+.06)/.56))
         o.rotation.y=dir*(-.22+.13*Math.sin(7.5*clock))
         o.rotation.z=dir*(.05*Math.sin(tide)-.12*Math.sin(3.7*(1.03-left))*breakWater)
         o.children[1].rotation.y=.61*Math.sin(10*clock+g.wind)
       }else if(e.kind==='ship'){
         o.scale.x=dir
         o.rotation.set(.062*Math.sin(.65*tide),-.09*dir,.064*Math.sin(tide*.62))
         foam.scale.x=1.59
       }else{
         o.position.y-=.12
         o.rotation.z=.19*dir+.085*Math.sin(tide*.78)
         o.rotation.y=-.38*dir+.14*Math.cos(1.65*clock+g.wind)
         o.rotation.x=.097*Math.sin(tide*.82)
       }
       continue
     }
     o.position.set(e.x,0,dz)
     if(song){
        const singer=o.children[1],head=singer.children[1]
        const singing=e.cover?.93:F.strength.value
        head.getObjectByName('lips').scale.y=.18+singing*(.73+.19*Math.sin(12*clock))
        head.rotation.y=-e.side*.39+.13*Math.sin(2.1*clock)
        head.rotation.x=.069-.37*singing+.11*Math.sin(7.14*clock)
        o.scale.setScalar(e.cover?1.272:1)
        o.rotation.y=-e.side*.36
        singer.rotation.x=-.07*singing
        singer.rotation.z=.05*Math.sin(2.42*clock)
        for(const limb of singer.children){
          const side=Math.sign(limb.position.x)
          if(limb.name==='wing'){
             limb.rotation.z=side*(-1.35+singing*(1.71+.195*Math.sin(clock*2.75)))
             limb.rotation.y=side*(1-singing)*.72
          }
          if(limb.name==='arm')limb.rotation.z=side*(-1.12+singing*(.99+.116*Math.cos(clock*2.3)))
        }
     }else if(e.kind==='island'){
        o.rotation.y=.27
     }else{
        const rock=o.children[0]
        rock.scale.set(1.15,.86,1.09)
        rock.rotation.y=.78*Math.sin(e.id*2.53+g.wind)
        const flock=o.userData.flock
        if(flock){
          // Startled birds fly out from the reef, not from the navigable gap.
          const leave=clamp(3.48-left,0,3.44),side=e.side
          for(const [j,bird] of flock.children.entries()){
            const u=Math.max(0,leave-j*.155),up=1-Math.exp(-u*1.35)
            bird.visible=u>.04&&u<3.4
            bird.position.set(side*((j-1)*.61+u*(2.22+j*.36)),1.16+(4.2+j)*up+.25*Math.cos(u*4+j),-u*(2.34+j*.58))
            const beat=(u+j*.72)*13.42
            bird.children[0].rotation.z=-.21-Math.sin(beat)*.68
            bird.children[1].rotation.z=.21+Math.sin(beat)*.68
          }
        }

        o.position.y=-.27+.038*Math.sin(t*3.82)
     }
   }
   const furl=g.cove?.done?smooth((t-g.cove.at+coast)/1.31):0
   for(let j=0;j<marks.length;j++)marks[j].visible=j===g.sail+1
   linen.scale.y=1-.87*furl
   linen.position.y=2.58*(1-linen.scale.y)
   linen.scale.z=1-.75*furl
   // Only the yard swings. The bound figure, ropes and mast form one
   // rigid assembly, even as the bow breaks away in a shipwreck.
   bonds.visible=coast<.55&&page!==2
   captain.position.z=.215+.39*smooth((coast-.55)/.98)
   captain.rotation.y=-.9*smooth((coast-.7)/.89)
   yard.rotation.y=.09*Math.sin(clock*.94)+lean*.23
   mast.rotation.z=-.018*g.pull
   let fold=0
   for(const e of encounters){
     if(e.kind==='wave'||e.cover||e.kind==='pursuit')continue
     fold=Math.max(fold,smooth((5.73-Math.abs(range(g,e)))/2.41))
   }
   fold=Math.max(fold,furl)
   // Keep each half on its original frames until the keel snaps. The
   // middle drops first, then the heavier bow takes the mast down with it.
   const side=g.impactSide||1,split=smooth((sink-.062)/.51)
   const plunge=smooth((sink-.81)/1.23),list=smooth((sink-1.05)/1.26)
   ship.visible=sink<2.36
   for(const s of splinters)s.visible=split>.02
   bow.position.set(.76*side*split,.24*Math.sin(split*Math.PI)-.19*split-3.64*plunge,-.62*split)
   stern.position.set(-side*1.03*split,-.18*split-3.7*list,.85*split)
   bow.rotation.set(.31*split-.67*plunge,-side*.48*split,-side*.32*split)
   stern.rotation.set(-.24*split+.74*list,-side*.38*split,-side*(.52*split+.79*list))
   mast.rotation.z-=side*1.4*smooth((sink-.26)/.86)
   mast.rotation.x=-.37*split
   wood.visible=froth.visible=broken
   if(broken){
     froth.position.set(x,.012,0)
     froth.material.uniforms.age.value=sink
     froth.material.uniforms.strength.value=1-smooth((sink-1.89)/1.23)
     for(const part of wood.children){
       const {x:dx,z,start,rise,spin,phase,soak}=part.userData
       const age=sink-start
       part.visible=age>0&&age<soak+.47
       if(!part.visible)continue
       const radius=1-Math.exp(-age*2.12)
       const u=x+dx*radius+age*.12*Math.cos(phase),v=z*(.51+radius)+.25*age
       const flight=.46+age*(rise-5.3*age),wet=smooth((.24-flight)*3.8)
       const a=age*(1-wet),float=waveY(u,v)+.101
       part.position.set(u,float+Math.max(0,flight)-.94*smooth((age-soak)/.47),v)
       part.rotation.set(a*spin+.13*Math.sin(clock*4+phase),phase+age*.46,a*spin*.57+.13*wet*Math.cos(age*4+phase))
     }
   }
   const phase=elapsed*5.23+arrive*2.3+(g.time||0)*2.6
   for(const {crew,blade,k,arms,hands} of oars){
     hands.visible=page===2;arms.visible=!hands.visible
     const effort=(1-.4*fold)*(1-arrive)*(.94+k*g.steer*.29)
     const reach=Math.cos(phase)*effort
     crew.rotation.x=page===2?.05*Math.sin(clock*1.3)-.06:.24*reach-.036
     if(page===2)hands.rotation.x=.04*Math.sin(clock*1.75+k)
     blade.rotation.y=k*(.39*reach+.81*fold)
     blade.rotation.z=k*(.154*Math.sin(phase)*effort+.06+.28*fold-.58*split)
   }
   renderer.render(scene,cam)
   p.clearRect(0,0,W,H)
   p.fillStyle='#fff'
   if(storm&&!reduced.matches){
      for(let j=0;j<drops.length*storm;j++){
        const [x,y,k]=drops[j],u=Math.floor(W*((x+10-((t+sink)*.22*k)%1)%1)),v=Math.floor(H*((y+(t+sink)*.67*k)%1))
        for(let d=0;d<3.4*k;d++)p.fillRect(u-Math.floor(d*.34),v+d,1,1)
      }
   }
   if(dt&&!broken&&!g.title&&coast<1&&Math.random()<.54+ride*.41)splash(x+(Math.random()<.5?-1:1)*.89,heave+.02,.15,1)
   for(let i=particles.length-1;i>=0;i--){
     const a=particles[i];a.life-=dt;a.x+=dt*a.vx;a.y+=dt*a.vy;a.z+=dt*(broken?1.2:8.5);a.vy-=dt*10
     if(a.life<=0||a.y<waveY(a.x,a.z)-.14){particles.splice(i,1);continue}
     const [x,y]=coord(a.x,a.y,a.z);p.fillStyle='#fff'
     p.fillRect(x,y,2,a.life>.24?3:1)
   }
 }
 return {draw,splash,dispose(){
    const buffers=new Set(),materials=new Set()
    scene.traverse(node=>{
       if(node.geometry)buffers.add(node.geometry)
       if(node.material)materials.add(node.material)
    })
    for(const b of buffers)b.dispose()
    for(const m of materials)m.dispose()
    scene.background?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
 },clear(){
    particles.length=0
 }}
}
