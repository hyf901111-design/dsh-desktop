import * as T from 'three'
import * as M from './forms.js'
import {tentacle} from './tentacle.js'
import {voiceAt} from './siren-voice.js'
import {sky} from './sky.js'
import {ocean,disturbance,rollerHeight,swellHeight,crestZ,updateSwell} from './seascape.js'
import {clamp,smooth,heightAt,seaState,leadIn,duration,distance,slope,lockTime,onset,eta,range,call,random,center} from './course.js'
export const castSeconds=1.55
export function world(canvas,overlay){
 const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'low-power'})
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,1,.2,1800)
 const {sea,frame}=ocean();scene.add(sea)
 const {ship,mast,yard,captain,canvas:linen,shaft,marks,oars,bow,stern,splinters}=M.galley()
 const wood=M.flotsam(),froth=disturbance('breakup',frame)
 scene.add(wood,froth)
 const cove=M.cove(),swash=disturbance('beach',frame)
 scene.add(ship,cove,swash)
 const p=overlay.getContext('2d')
 let W,H,aspect,tilt,refW,refH,heavens
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const models={arm:()=>tentacle(M.ink),song:M.siren,reef:M.shoal,island:M.island,maelstrom:()=>new T.Group(),
   shark:M.shark,pursuit:M.shark,wreck:()=>M.wreck(false),ship:()=>M.wreck(true),hulk:()=>M.wreck(true,true)}
 const pool=Object.fromEntries(Object.keys(models).map(k=>[k,[]]))
 const rain=random(7912)
 const drops=Array.from({length:95},()=>[rain(),rain(),rain()+.72])
 function place(e){
   const type=e.kind==='ship'&&Math.abs(e.rake)>3.65?'hulk':e.kind
   const poolOf=pool[type]
   let o=poolOf.find(a=>!a.mesh.visible)
   if(!o){
     const mesh=models[type](poolOf.length)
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
   // Project the vanishing line once. Dolly and heave change the framing
   // of the deck, never the angle between the sky and the water.
   const horizon=.255
   tilt=Math.atan(tan*(1-2*horizon))
   cam.updateProjectionMatrix()
   scene.background?.dispose();heavens=sky(W,H,horizon);scene.background=heavens.texture
 }
 resize()
 const point=new T.Vector3()
 const bonds=captain.getObjectByName('Bindings')
 function coord(x,y,z){
    point.set(x,y,z).project(cam)
    return [Math.round(W*(point.x+1)/2),Math.round(H*(1-point.y)/2)]
 }
 const particles=[]
 function splash(x,y=0,z=0,n=12){
    for(let i=0;i<n;i++)particles.push({x,y,z,vx:(Math.random()-.5)*6,vy:1+Math.random()*3,life:.24+.26*Math.random()})
 }
 function draw(g,dt,lead=0){
   if(canvas.clientWidth!==refW||canvas.clientHeight!==refH)resize()
   if(!W||!H)return
   const sink=g.sinking??0,broken=g.sinking!=null
   // Negative lead is visual time only. Finish on the exact ocean phase,
   // oar stroke and camera transform of the first playable frame.
   const pullback=smooth(-lead/castSeconds)
   const t=g.t,elapsed=g.run+leadIn,coast=g.landed||0,clock=elapsed+coast+sink+(g.time||0)+lead*1.61
   const close=reduced.matches?0:smooth(sink/.61)
   const recoil=broken?Math.max(0,.32-sink):g.damage
   const arrive=1-Math.exp(-coast*1.09)
   const s=g.d+2.12*arrive+lead*(12.6+lead*2.5)
   const rock=reduced.matches?0:recoil*Math.sin((t+sink)*78)*(broken?.63:.38)
   const intro=g.title?1:reduced.matches||g.retry?0:.29*(1-smooth(elapsed/2.6))+.66*pullback
   const calm=smooth((t-73)/8)
   const storm=smooth((t-41)/4)*(1-calm)
   const windScale=(seaState(t)+.09*intro)*(1-.52*calm)
   const eddy=g.events.find(e=>e.kind==='maelstrom'&&e.warning&&eta(g,e)>-.68&&range(g,e)<44)
   const pit=frame.pit.value
   if(eddy)pit.set(eddy.x,-range(g,eddy),smooth((onset(eddy)-eta(g,eddy))/.6)*smooth((eta(g,eddy)+.67)/.46)*(eddy.fork?1:.58)*(1-.86*smooth(sink/.92)))
   else pit.set(0,0,0)
   const whirl=eddy?.fork&&!reduced.matches?smooth((3.08-eta(g,eddy))/2.2)*smooth((eta(g,eddy)+.68)/1.49):0
   // Consecutive swells can be visible together, one in the wake and
   // one at the horizon. Let them pass independently without a cut.
   const rolls=frame.rolls.value
   let visible=0
   for(const e of g.events){
     if(e.kind!=='arm')continue
     const left=eta(g,e)
     if(left>=1.12||left<=-1.18)continue
     const height=.17*e.amplitude*smooth((1.12-left)/.98)*smooth((left+1.18)/.72)*(1-smooth(sink/.5))
     rolls[visible++].set(-range(g,e),slope*e.side,height)
   }
   for(let j=visible;j<rolls.length;j++)rolls[j].set(0,0,0)
   const swell=frame.swell.value
   updateSwell(swell,g,sink)
   const waveY=(x,z)=>{
     const r=Math.hypot(pit.x-x,pit.y-z)
     let h=heightAt(x,z,s,clock,windScale)+swellHeight(x,z,swell)
     for(let i=0;i<visible;i++)h+=rollerHeight(x,z,rolls[i])
     return h+pit.z*(.34*Math.exp(-2.46*(r-3.65)**2)-2.32*Math.exp(-r*r*.174))
   }
   if(dt&&swell.y>3&&swell.x<4&&!reduced.matches){
     for(let j=0;j<3;j++){
       const u=g.x+18*(Math.random()-.5),v=crestZ(u,swell)
       splash(u,waveY(u,v)+.04,v,2)
     }
   }
   const x=g.x+((g.cove?.x??g.x)-g.x)*arrive,lean=g.lean*(1-arrive)
   // Sample out to the ends of the waterline. The hull rides up bow
   // first, balances on the crest, then tips forward as the stern lifts.
   const fore=waveY(x,-2.14),aft=waveY(x,2.14),mid=waveY(x,0)
   const heave=.27*(fore+aft)+.46*mid
   const pitch=Math.atan2(fore-aft,4.28)
   const bank=Math.atan2(waveY(x+1,0)-waveY(x-1,0),2)
   ship.position.set(x,heave-.035,0)
   ship.rotation.set(pitch*(reduced.matches?.54:.88),-lean*.52-.21*intro,bank*(reduced.matches?.36:.74)-lean*.23+rock,'YXZ')
   if(dt&&!broken&&swell.y>3&&Math.abs(pitch)>.23&&!reduced.matches){
     const z=pitch>0?-1.94:1.64
     for(const side of [-1,1]){
       const u=x+side*.73
       splash(u,waveY(u,z)+.03,z,1)
     }
   }
   // Pull the camera out to show the stern when a fin enters the wake.
   const hunt=g.events.find(e=>e.kind==='pursuit'&&eta(g,e)<4.14&&eta(g,e)>-1.77)
   const race=hunt?smooth((4.14-eta(g,hunt))/1.94)*smooth((eta(g,hunt)+1.77)/1.86):0
   const ride=reduced.matches?0:g.surfGain*smooth(g.boost/1.54)*smooth((1.54-g.boost)/.61)
   const dock=reduced.matches?0:smooth((t-79+Math.min(2,coast))/5.6)
   // Keep the ship in the lower third while leaving the stern in frame
   // during pursuit. No roll or pitch is inherited from the mast.
   // A little delayed lift keeps the horizon steady without cancelling
   // the climb. As the crest passes aft, the camera clears its shoulder.
   const lift=swellHeight(x,0,swell),wakeLift=swellHeight(x,5,swell)
   const clearance=Math.max(0,swellHeight(x,8,swell))*.21
   const clear=clearance+(reduced.matches?.7*lift+.12*wakeLift:.17*lift+.25*wakeLift)
   const camZ=(11.25+.13*Math.max(0,lift)+race*3.12+whirl*2.04+ride*.47+clamp((.55-aspect)*7,0,2.3))*(1-.417*intro-.14*close-.085*dock)
   const aim=.52-.084*intro-.38*race-.104*close+.06*dock
   const y=camZ*Math.tan(tilt+Math.atan(Math.tan(cam.fov*Math.PI/360)*aim))
   const follow=.78-.21*whirl+(.22+.21*whirl)*close
   // Start over the starboard quarter, then arc behind the mast. The
   // horizon stays level and the moon and reflection pan together.
   const orbit=.255*pullback
   cam.position.set(x*follow+rock+intro*.92+camZ*Math.sin(orbit),y+rock*.33+heave*(g.title?.31:.13)+clear,camZ*Math.cos(orbit))
   cam.rotation.set(-tilt,orbit+x*.0018-lean*.008-g.pull*.014,0,'YXZ')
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
   if(g.title)encounters.push({kind:'song',cover:true,side:1,x:4.16,at:t+2})
   for(const e of encounters){
     if(e.kind==='cove')continue
     const left=eta(g,e),song=e.kind==='song',pursuit=e.kind==='pursuit'
     // Neither singer tracks the ship. Each rock has the same fixed
     // world coordinate before and after the ship draws level with it.
     const dz=e.cover?-11.4+s:-range(g,e)-(s-g.d)
     if(pursuit?e!==hunt:dz< -80||dz>9)continue
     if(e.kind==='arm'&&(left>onset(e)+.55||left< -1.24))continue
     const {mesh:o,foam}=place(e)
     const F=foam.material.uniforms
     const since=onset(e)-left
     foam.position.set(e.x,.026,dz)
     F.age.value=Math.max(0,song?4.1-left:since)
     F.side.value=e.side
     F.strength.value=song?call(left):smooth((since+.45)*1.6)
     if(e.swell&&left>e.swell.peak){
       // Lift breaking spray at the obstacle before the intervening crest.
       F.strength.value=Math.max(F.strength.value,smooth((4.18-left)/.65))
     }
     if(e.kind==='arm'){
       o.userData.pose(g,e,dz,clock,sink,waveY)
       foam.position.set(0,.04,dz)
       F.age.value=since+.55
       F.strength.value=smooth((since+.55)/.43)*smooth((left+1.23)/.56)*(1-smooth(sink/.88))
       F.gap.value=smooth((.91-left)/.77)
       if(dt&&!broken&&!reduced.matches){
         if(since>.16&&since<.85)splash(-6.3*e.side,waveY(-6.3*e.side,dz)+.25,dz,3)
         if(left<.48&&left>.09){
           const u=-6.3+9*smooth((.48-left)/.39),v=dz+slope*u
           splash(u*e.side,waveY(u*e.side,v)+.22,v,3)
         }
       }
       continue
     }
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
       o.userData.swim(clock*8.1+3.7*charge+e.id)
       foam.position.set(u,.04,z)
       foam.rotation.order='YXZ';foam.rotation.y=yaw
       F.side.value=1;F.strength.value=rise*(1-dive);F.gap.value=e.locked?1:0
       continue
     }
     if(e.kind==='wreck'||e.kind==='ship'){
       const large=e.kind==='ship',side=Math.sign(e.rake)
       const yaw=Math.atan(e.rake/9.6)
       // Grounded on the seabed. The water covers the broken timbers,
       // while the stem and the snapped mast keep their bearing.
       o.position.set(e.x,0,dz)
       o.scale.set(side,1+.048*Math.sin(g.wind+e.id*3.74),1)
       o.rotation.set(0,yaw,.045*Math.sin(e.id+g.wind),'YXZ')
       foam.rotation.order='YXZ';foam.rotation.y=yaw
       foam.scale.x=large?1.47:1
       F.side.value=side
       F.age.value=clock
       if(dt&&!reduced.matches&&dz> -27&&dz<3&&Math.random()<.35){
         const u=e.x+side*(Math.random()*2.8-1.4),v=dz+1
         splash(u,waveY(u,v),v,2)
       }
       continue
     }
     if(e.kind==='shark'){
       const u=center(e,left),dir=Math.sign(e.speed)
       const tide=clock*3.94+e.id
       foam.position.x=u
       F.side.value=dir
       o.position.set(u,waveY(u,dz),dz)
       // Tail stays submerged. The leading fin precedes a low, arcing breach.
       const breach=1.84+.17*Math.cos(e.id+g.wind)
       const breakWater=smooth((breach-left)*1.52)*smooth((left+.17)*1.17)
       const dive=e.hit?smooth((t+sink-e.hitAt)/.21):smooth((.07-left)/.57)
       o.scale.set(dir*1.19,1.18,1.12)
       const shoulder=waveY(u+dir,dz),fluke=waveY(u-dir,dz)
       o.position.y=.32*(shoulder+fluke)+.36*o.position.y-.63-1.74*dive+.64*breakWater+.054*Math.sin(tide)-1.46*(1-smooth((since+.06)/.56))
       o.rotation.y=dir*(-.22+.13*Math.sin(7.5*clock))
       o.rotation.z=dir*(.36*Math.atan2(shoulder-fluke,2)+.16*Math.sin(3.7*(left-.88))*breakWater)
       foam.rotation.order='YXZ';foam.rotation.y=o.rotation.y
       o.userData.swim(8.4*clock+g.wind+e.id)
       continue
     }
     o.position.set(e.x,0,dz)
     if(song){
        const singer=o.children[1],head=singer.children[1]
        const singing=e.cover?.93:Math.max(F.strength.value,voiceAt(g,e).gain)
        head.getObjectByName('lips').scale.y=.18+singing*(.73+.19*Math.sin(12*clock))
        head.rotation.y=-e.side*.39+.13*Math.sin(2.1*clock)
        head.rotation.x=.069-.37*singing+.11*Math.sin(7.14*clock)
        o.scale.setScalar(e.cover?1.272:1)
        o.userData.shelf.visible=!!e.bank
        o.rotation.y=e.bank?0:-e.side*.36
        singer.rotation.y=e.bank?-e.side*.36:0
        singer.rotation.x=-.07*singing
        singer.rotation.z=.05*Math.sin(2.42*clock)
        for(const limb of singer.children){
          const side=Math.sign(limb.position.x)
          if(limb.name==='wing'){
             limb.rotation.z=side*(-1.35+singing*(1.71+.195*Math.sin(clock*2.75+(e.id||0))))
             limb.rotation.y=side*(1-singing)*.72
          }
          if(limb.name==='arm')limb.rotation.z=side*(-1.12+singing*(.99+.116*Math.cos(clock*2.3)))
        }
     }else if(e.kind==='island'){
        o.rotation.y=.27
     }else{
        const rock=o.children[0]
        const strata=Math.sin(e.id*11.08+g.wind)
        rock.scale.set(1.1+.08*strata,(e.swell?1.34:.96)+.15*strata,1.02-.09*strata)
        rock.rotation.y=.78*Math.sin(e.id*2.53+g.wind)
        const flock=o.userData.flock
        if(flock){
          // Startled birds fly out from the reef, not from the navigable gap.
          const leave=clamp((e.swell?3.92:3.48)-left,0,3.44),side=e.side
          for(const [j,bird] of flock.children.entries()){
            const u=Math.max(0,leave-j*.155),up=1-Math.exp(-u*1.35)
            bird.visible=u>.04&&u<3.4
            // On a rising sea the birds wheel over the submerged rocks
            // before scattering. Their starting point marks the shoal.
            const launch=e.swell?Math.max(.1*u,u-1.26):u
            const arc=e.swell?1.11*Math.sin(u*2.7+j*1.95):0
            bird.scale.setScalar(e.swell?1.64:1)
            bird.position.set(side*((j-1)*.61+arc+launch*(2.22+j*.36)),(e.swell?2.35:1.16)+(4.2+j)*up+.25*Math.cos(u*4+j),-launch*(2.34+j*.58))
            const beat=(u+j*.72)*13.42
            bird.children[0].rotation.z=-.21-Math.sin(beat)*.68
            bird.children[1].rotation.z=.21+Math.sin(beat)*.68
          }
        }

        o.position.y=-.27
     }
   }
   const furl=g.cove?.done?smooth((t-g.cove.at+coast)/1.31):0
   for(let j=0;j<marks.length;j++)marks[j].visible=j===g.sail
   linen.scale.y=1-.87*furl
   linen.position.y=2.58*(1-linen.scale.y)
   linen.scale.z=1-.75*furl
   shaft.scale.y=.024+furl
   // Only the yard swings. The bound figure, ropes and mast form one
   // rigid assembly, even as the bow breaks away in a shipwreck.
   bonds.visible=coast<.55
   captain.position.z=.215+.39*smooth((coast-.55)/.98)
   captain.rotation.y=-.9*smooth((coast-.7)/.89)
   yard.rotation.y=.09*Math.sin(clock*.94)+lean*.23
   mast.rotation.z=-.018*g.pull
   let fold=0
   for(const e of encounters){
     if(e.cover||e.kind==='pursuit')continue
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
   const phase=lead*(8.12+lead*1.4)+(g.brisk?g.played*3.27+elapsed*2.93:elapsed*5.23)+arrive*2.3+(g.time||0)*2.6
   for(const {crew,blade,k} of oars){
     const effort=(1-.4*fold)*(1-arrive)*(.94+k*g.steer*.29)
     const reach=Math.cos(phase)*effort
     crew.rotation.x=.24*reach-.036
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
