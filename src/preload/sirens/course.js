// Course time is a distance coordinate. Riding a crest advances it faster.
// The music and moving water use the independent running clock.
export const leadIn=4.2,duration=83
export const tempos=[
 {start:0, bars:10, q:21/40},
 {start:21,bars:12, q:22/48},
 {start:43,bars:14, q:22/56},
 {start:65,bars:12, q:18/48}
]
export function measure(t){
 if(t<0){
   const bar=t< -leadIn/2?0:1
   return {section:-1,bar,q:leadIn/8,at:-leadIn+bar*leadIn/2}
 }
 const section=t<21?0:t<43?1:t<65?2:3
 const {q,start}=tempos[section]
 const bar=Math.floor((t-start)/(4*q)+1e-8)
 return {section,bar,q,at:start+bar*4*q}
}
export const onset=e=>e.warningTime??(e.kind==='arm'?2.76:e.kind==='maelstrom'?3.1:2.75)
export const vortex=(g,e)=>{
 const left=eta(g,e)
 if(e.fork){
   const delta=e.x-g.x
   const pull=clamp(2.6*delta,-3.48,3.48)+e.side*.86*Math.sin(left*2.18)
   return pull*smooth((3.1-left)/1.68)*smooth((left+.78)/.86)
 }
 return clamp((e.x-g.x)*1.22,-2.85,2.85)*smooth((3.1-left)/1.5)*smooth((left+.43)/.97)
}

export const clamp=(n,l,h)=>Math.max(l,Math.min(h,n))
export const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
export function random(seed){return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)>>>0)/4294967296}
// A shared travelling surface for the sea, foam sheets and hull. Phases use
// world space so the galley overtakes crests on a following sea.
export const wind=[
  [.137,.406,-1.94,.32],[-.54,.25,-2.41,.162],
  [.64,.88,-3.22,.095],[-1.22,1.45,-4.23,.044],
  [.51,.047,-1.19,.37],[-.484,.037,-.84,.212]
]
export function heightAt(x,z,s,t,windScale){
 let y=0
 for(const [u,v,w,r] of wind){
   const h=Math.sin(u*x+v*(z-s)+t*w)
   y+=r*(h+.24*(h*h-.5))
 }
 return y*windScale
}

export const seaState=t=>.54+.21*smooth((t-17)/5)+.34*smooth((t-41)/4)-.65*smooth((t-73)/8)
export function crossSea(g){
 // Sample opposite sides of the waterline. The hull accelerates down
 // the face of the wave. Inertia carries it past the trough before it rolls back.
 const time=g.run+leadIn+(g.time||0),state=seaState(g.t)
 const port=heightAt(g.x-1,0,g.d,time,state),starboard=heightAt(g.x+1,0,g.d,time,state)
 return clamp((port-starboard)*4.82,-2.58,2.58)*smooth((g.t+leadIn)/3.9)
}
export function distance(t){
 const m=Math.min(80,Math.max(0,t))
 // Breaking seas lift the stern and send the ship surging into the bends.
 const race=(start,span,run)=>run*smooth((t-start)/span)
 return 7.7*(t+leadIn)+.044*m*(t-.5*m)+race(19,11,20)+race(49,10,28)+race(74,9,17)
}
export const eta=(g,e)=>e.at-g.t
export const range=(g,e)=>distance(e.at)-g.d
export function call(dt){return smooth((4.05-dt)*1.37)*smooth((dt-.12)/.91)}
export const acts=[0,21,43,duration]
export const actAt=t=>t<acts[1]?1:t<acts[2]?2:3
export const radius={island:3.18,maelstrom:2.18,song:3.08,reef:2.43,wreck:2.57,shark:1.97,pursuit:1.38,ship:3.29}
export const center=(e,left)=>e.x-(e.speed||0)*clamp(left,-1.12,6.7)
// Usable room between the visible tips of the breakwaters, less the beam.
export const entrance=3.34
export const slope=.54
export const sweepAt=(g,e,x)=>-range(g,e)+slope*e.side*x
export const lockTime=e=>e.at<43?1.89:1.73
// The tentacle lashes across the wake on this diagonal. It can reach
// the hull until the last rowing bench passes the tip. Keep the helm
// and distance coordinates identical to previously issued chest replays.
export const aftBench=1.63
export const taperStart=1.05,taperEnd=4.65,shelter=3.45
export const waveStrength=x=>1-smooth((x-taperStart)/(taperEnd-taperStart))

// Different problems use the same helm. A sweeping arm needs a turn, pursuit
// rewards a late change of course and grounded hulls narrow the passage.
export const currentCourse=3
function stretch(seed,leg,choice,course){
 const brisk=course>=2,banks=course>=3
 const rng=random(seed^Math.imul(leg,0x70ed31d))
 const side=()=>rng()<.5?-1:1,pick=(a,b)=>a+(b-a)*rng()
 const events=[]
 const add=(kind,at,x,options={})=>events.push({id:leg*20+events.length,kind,at,x,side:Math.sign(x)||1,...options})
 const lash=(at,s=side())=>add('arm',at,0,{side:s,amplitude:leg===1?1.38:pick(1.77,2.46),warningTime:leg===1?3.09:2.38})
 const rock=(at,s)=>add('reef',at,s*pick(.38,2.31))
 const wreck=(at,s)=>add('wreck',at,s*pick(.5,1.92),{rake:side()*pick(.58,.96)})
 const shoal=(at,s)=>add('maelstrom',at,s*pick(.78,2.47))
 const chase=at=>add('pursuit',at,0,{side:side(),warningTime:3.21})
 const hulk=(at,s)=>add('ship',at,s*pick(.24,1.22),{rake:s*pick(3.13,4.15),warningTime:3.21})
 const shark=(at,s)=>add('shark',at,s*pick(.84,2.05),{speed:s*pick(2.21,2.86)})
 // Alternate banks from a seed-selected starting side. Use a separate
 // stream so embellishing a reef never moves the mobile hazards.
 const banksRng=random(seed^Math.imul(leg,0x27d4eb2d))
 const singer=(at,s)=>add('song',at,s*(banks?5.86+banksRng()*.57:6.46),banks?{bank:true}:{})
 const between=(lo,hi)=>lo+banksRng()*(hi-lo)
 const a=side(),b=side()
 if(leg===1){
   // The first arm rises alone, before the Sirens join in.
   if(brisk)lash(pick(1.92,2.12),-a)
   singer(pick(4.89,5.41),a)
   const first=side()>0
   if(banks){
     ;(first?rock:wreck)(pick(8.18,8.52),a)
     singer(pick(11.05,11.29),-a)
     rock(pick(13.23,13.45),a)
     lash(pick(15.41,15.68),b)
   }else{
     ;(first?rock:wreck)(pick(8.27,8.75),-a)
     ;(first?wreck:rock)(pick(11.63,11.92),a)
     lash(pick(14.5,14.9),b)
   }
   add('island',pick(18.38,18.82),pick(-.44,.44))
 }else if(leg===2){
   if(choice){
     shark(pick(22.56,23.1),a)
     if(banks)singer(between(24.72,24.86),a)
     chase(pick(26.56,27.06))
     ;(rng()<.5?rock:wreck)(banks?pick(29.86,30.19):pick(29.28,29.68),b)
     const pass=pick(-1.78,1.78),at=pick(32.32,32.87)
     for(const s of [-1,1])add('shark',at,pass+s*3.59,{speed:-s*pick(1.67,1.96),pack:true})
     // Clear the rear fin before bracing, then allow a full change of bank.
     if(banks)singer(between(34.54,34.68),-a)
     chase(brisk?pick(36.26,36.56):pick(36.56,37.11))
     if(brisk)lash(pick(38.36,38.53),b)
   }else{
     // A graveyard of grounded galleys, alternating across the channel.
     hulk(pick(22.6,23.18),a)
     if(banks)singer(between(24.83,24.94),a)
     hulk(banks?pick(26.63,26.87):pick(25.82,26.2),-a)
     lash(pick(28.67,29.13),b)
     // Allow time for the stern to clear the last hulk before the reef.
     wreck(pick(31.26,31.59),a)
     hulk(pick(34.55,34.77),b)
     if(banks)singer(between(36.39,36.48),-a)
     rock(banks?pick(38.13,38.34):pick(37.68,37.94),-b)
   }
   add('maelstrom',pick(40.61,41.02),side()*pick(.12,.43),{fork:true,warningTime:3.18})
 }else if(leg===3){
   if(choice){
     lash(pick(44.62,45),a)
     lash(banks?pick(46.83,47.04):pick(47.11,47.52),-a)
     if(banks)singer(between(48.52,48.62),b)
     ;(rng()<.5?hulk:wreck)(banks?pick(50.81,50.94):pick(50.25,50.54),b)
     lash(pick(52.52,52.85),b)
     shark(pick(55.05,55.38),-b)
     lash(pick(57.42,57.84),a)
     rock(pick(59.8,60.24),-a)
   }else{
     // Leave room to change banks after fighting an eddy. Even the
     // shortest random spacing includes the time to clear its trailing rim.
     shoal(pick(44.64,44.86),a)
     rock(pick(47.65,47.87),-a)
     shoal(pick(50.19,50.4),-b)
     hulk(pick(53.24,53.47),b)
     if(banks)singer(between(55.08,55.27),-b)
     chase(pick(56.94,57.39))
     ;(rng()<.5?wreck:rock)(pick(59.9,60.28),a)
   }
   // The last singer occupies a single point in the world. Once past
   // the rock her call falls away and there is only open sea ahead.
   if(brisk)lash(pick(62.29,62.48),b)
   singer(pick(64.54,65.06),banks&&choice?-b:b)
   if(banks)add('reef',between(66.99,67.19),(choice?b:-b)*between(1.68,2.51))
   chase(pick(69.12,69.6))
   const shore=side()
   lash(pick(72.52,72.9),-shore)
   wreck(pick(75.64,75.98),shore)
   if(brisk)rock(pick(78.37,78.64),-shore)
   add('cove',81.98,shore*pick(2.19,3.33),{warningTime:5.96})
 }
 // A separate sea-state seed keeps the order and the motion of every
 // obstacle intact. Swells are water, never entries in collision detection.
 if(banks){
   const dice=random(seed^Math.imul(leg,0x64ceec37))
   const setSea=(from,to)=>{
     const candidates=events.filter(e=>e.at>=from&&e.at<to&&
       (e.kind==='reef'||e.kind==='wreck'||e.kind==='ship'))
     if(!candidates.length)return
     const e=candidates[Math.floor(dice()*candidates.length)]
     e.swell={peak:1.77-.084*(leg-1)+dice()*.074,slant:(dice()<.5?-1:1)*(.052+dice()*.079),
       height:.97+dice()*.12,phase:dice()*Math.PI*2}
     // The lookout calls the actual object while the waterline is still visible.
     e.warningTime=3.91
   }
   if(leg===1&&dice()<.55)setSea(8,14)
   if(leg===2)setSea(21,37)
   if(leg===3){setSea(45,56);setSea(59,68)}
 }
 return events
}

// Time along the route changes continuously. Surge into open water, ease
// slightly before the two forks and bleed off speed entering the cove.
// Helm, current and contact all use the same interval, including on replay.
export function cadence(t){
 const drive=1.24+.15*smooth((t-13)/8)+.15*smooth((t-36)/9)
 const sail=(start,crest,end)=>smooth((t-start)/(crest-start))*smooth((end-t)/(end-crest))
 return drive+.43*(1-smooth((t+3)/3))+.16*sail(3,9,15)+.15*sail(20,27,35)
   +.12*sail(44,53,60)+.13*sail(65,69,73)-.38*smooth((t-78)/5)
}
export function voyage(seed,course=currentCourse){
 const events=stretch(seed,1,false,course)
 return {events,seed,course,brisk:course>=2,played:0,fork:events.at(-1),sharkSide:random(seed^0x3f98a)()<.5?-1:1,
   swellSide:random(seed^0x5f0282)()<.5?-1:1,
   t:-leadIn,run:-leadIn,rate:1,boost:0,surfGain:1,d:0,hp:3,x:0,vx:0,steer:0,pull:0,flow:0,drift:0,seaPush:0,
   act:1,wind:random(seed^0x73aa)()*Math.PI*2,immunity:0,damage:0,lean:0}
}
function choose(g,signal){
 if(!g.path&&g.t>=g.fork.at){
   const sharks=(g.x-g.fork.x)*g.sharkSide>0
   g.path=sharks?'Shark Reef':'The Wrecks'
   g.events.push(...stretch(g.seed,2,sharks,g.course))
   g.whirl=g.events.at(-1)
   signal('fork')
 }
 if(g.whirl&&!g.strait&&g.t>=g.whirl.at){
   const surf=(g.x-g.whirl.x)*g.swellSide>0
   g.strait=surf?'Whitecaps':'Undertow'
   g.events.push(...stretch(g.seed,3,surf,g.course))
   g.cove=g.events.at(-1)
   signal('fork')
 }
}

export function step(g,dt,command,signal){
 g.played+=dt
 if(g.brisk)dt*=cadence(g.t)
 g.run+=dt
 g.boost=Math.max(0,g.boost-dt)
 const aground=g.cove&&g.t>=g.cove.at&&!g.cove.done
 g.rate=aground?0:1+.54*g.surfGain*smooth(g.boost/1.53)-.34*smooth(g.damage/.32)
 g.t=Math.min(duration,g.t+dt*g.rate)
 g.d=distance(g.t)
 choose(g,signal)
 if(g.act!==actAt(g.t)){g.act=actAt(g.t);signal('stage')}
 g.damage=Math.max(0,g.damage-dt);g.immunity=Math.max(0,g.immunity-dt)
 let pull=0,spin=0,surge=0
 for(const e of g.events){
   const left=e.at-g.t
   if(left>6)break
   if(left< -1)continue
   if(e.kind==='song'){
     pull+=call(left)*e.side
     if(left<4&&!e.heard){e.heard=true;signal('song',e)}
     continue
   }
   if(e.kind==='arm'){
     // The displaced water shoves the bow. Only the arm can cause damage.
     const a=sweepAt(g,e,g.x)
     surge+=e.side*e.amplitude*waveStrength(g.x*e.side)*.73*a*Math.exp(-.22*a*a)
   }
   if(e.swell&&!e.roaring&&left<=e.swell.peak+.72){
     e.roaring=true
     signal('swell',e)
   }
   if(e.kind==='arm'&&!e.falling&&left<.79){
     e.falling=true;signal('lash',e)
   }
   if(e.kind==='maelstrom')spin+=vortex(g,e)
   if(left<=onset(e)&&!e.warning){
     e.warning=true;signal('warning',e)
   }
   if(e.kind==='pursuit'&&e.warning&&!e.locked){
     e.x=clamp(g.x,-5.84,5.84)
     if(left<lockTime(e)){
       // The pursuit commits to the stern's position. Either side of
       // the wake can be clear, depending on the boat and the current.
       e.locked=true
       signal('rush',e)
     }
   }
   if((e.kind==='shark'||e.kind==='pursuit')&&left<.28&&!e.landed){
      e.landed=true;signal('splash',e)
   }
 }
 const tide=Math.sin(.82*g.t+g.wind)+.24*Math.cos(1.61*g.t-g.wind)
 g.seaPush+=(crossSea(g)-g.seaPush)*(1-Math.exp(-dt*5.7))
 const tidalFlow=clamp(tide,-1,1)*(g.act===1?0:g.act===2?.49:.76)
 g.flow=clamp(tidalFlow+g.seaPush*.48,-1,1)
 g.drift+=dt*g.flow
 g.pull=pull
 g.force=clamp((3.33+.65*(g.act-1))*pull+1.31*tidalFlow+spin+surge+g.seaPush,-4.26,4.26)*(1-smooth((g.t-77)/5))
 if(g.cove?.done){
   // The oarsmen take in the oars and let the boat coast to the quay.
   g.x+=(g.cove.x-g.x)*(1-Math.exp(-dt*2.6))
   g.vx*=Math.exp(-dt*8)
   command=0
 }
 // The starting rock sits off the starboard beam as the oars go in.
 if(!g.brisk&&g.t< -1.88)g.x=Math.min(g.x,.89+5.67*smooth((g.t+2.48)/.6))
 // A sustained pull brings the whole bank into the stroke. Keep enough
 // authority against a head current to cross from the previous passage.
 const drive=smooth((command*g.steer-.81)/.185)
 const resistance=command*g.force<0?1-.24*drive:1
 const target=command*(6.68+.74*drive)+g.force*resistance-Math.sign(g.x)*Math.pow(Math.abs(g.x)/6.3,6)*4.7
 // Backwater on one bank of oars brakes a turn before the next stroke.
 const braking=command*g.vx<0
 g.vx+=(target-g.vx)*(1-Math.exp(-dt*(braking?9.6:5.2)))
 g.x=clamp(g.x+g.vx*dt,-6.56,6.56)
 if(Math.abs(g.x)>=6.56&&g.vx*g.x>0)g.vx=0
 g.steer+=(command-g.steer)*(1-Math.exp(-dt*10))
 g.lean+=(clamp(g.vx*.089+.17*g.steer+.041*g.seaPush,-.77,.77)-g.lean)*(1-Math.exp(-dt*6))
 for(const e of g.events){
   if(e.done)continue
   const left=e.at-g.t
   if(left>.66)break
   const z=range(g,e)
   if(e.kind==='arm'){
     const sweep=sweepAt(g,e,g.x)
     // A turn away from the base, anywhere between bow and stern,
     // lets the ship slip over the arm before it curls around the hull.
     if(!e.braced&&sweep>=-3.12&&g.steer*e.side>.36){
       e.braced=true;e.slipAt=g.d
     }
     if(sweep<0)continue
     const clear=g.x*e.side>=shelter
     if(!e.braced&&!clear&&sweep<aftBench)continue
     e.done=true
     if(e.braced){
       // Beyond the tip the wake gives only a small push.
       // A full surge there would erase the next crossing's steering time.
       g.surfGain=.18+.82*waveStrength(g.x*e.side)
       g.boost=1.54;signal('surf',e)
     }else if(!clear){
       g.vx=-e.side*4.6;e.hit=true;e.hitAt=g.t
       if(damage(g,e,signal))return 'lost'
     }
     continue
   }
   if(e.kind==='cove'){
     if(left>0)continue
     if(Math.abs(g.x-e.x)>entrance){
        if(!e.struck){
           g.vx=.92*Math.sign(e.x-g.x)
           e.struck=true
           if(damage(g,e,signal))return 'lost'
        }
     }else{e.done=true;signal('land',e)}
     continue
   }
   if(e.kind==='pursuit'){
     if(left>0)continue
     e.done=true
     if(Math.abs(g.x-e.x)<radius.pursuit){
       e.hit=true;e.hitAt=g.t;g.vx=3.4*(Math.sign(g.x-e.x)||e.side)
       if(damage(g,e,signal))return 'lost'
     }else signal('escape',e)
     continue
   }
   // A wreck's origin is fixed. Its tilted waterline has a different
   // cross-section at each longitudinal station (in course units).
   // Preserve the exact signed-course contact envelope for chest replays.
   const c=e.rake?e.x-e.rake*left:center(e,left),off=g.x-c
   const solid=['island','reef','song','wreck','ship'].includes(e.kind)
   const length=e.bank?6.08:e.fork?4.12:e.kind==='ship'?2.96:e.kind==='wreck'?3.24:solid?3.95:2.32
   const limit=e.fork?3.37:radius[e.kind]
   if((off/limit)**2+(z/length)**2<1){
      e.hitAt??=g.t;e.hit=true
      if(!solid)e.done=true
      let out=off<0?-1:1
      if(solid&&Math.abs(e.x+out*limit)>6.5)out=-out
      if(solid){
        e.out??=out
        g.x=clamp(c+e.out*limit*Math.sqrt(Math.max(0,1-(z/length)**2)),-6.56,6.56)
      }
      if(!e.struck){
         e.struck=true;g.vx=out*3.3
         if(damage(g,e,signal))return 'lost'
      }
   }
   if(z< -length){
     e.done=true
     if(!e.hit&&e.close)signal('skim',e)
   }else if(Math.abs(z)<.32&&Math.abs(off)-limit<.46)e.close=true
 }
 if(g.t===duration)return 'won'
}
function damage(g,e,signal){
 if(g.immunity>0)return false
 g.immunity=1.3;g.hp--;g.damage=.32;g.lastHit=e.kind
 signal('hit',e)
 return g.hp===0
}
