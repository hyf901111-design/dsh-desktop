// Timelines use the simulation clock. Returning to the cover freezes both
// the shot and the action; skipping seeks to the same final world state.
function placeActor(a,u,v,angle=0,y=.12){
 const [x,z]=court(u,v)
 a.x=x;a.z=z;a.y=y;a.dir=PI/4+angle
 return a
}
function extra(properties={}){
 return {type:0,size:1,walk:0,strike:0,rest:true,...properties}
}
function march(a,t,start,seconds,u0,v0,u1,v1){
 const f=sat((t-start)/seconds)
 a.rest=f<=0||f>=1
 a.walk=f*Math.hypot(u1-u0,v1-v0)*4.28
 return placeActor(a,lerp(u0,u1,f),lerp(v0,v1,f),Math.atan2(u1-u0,v1-v0))
}
function deploySiege(){
 const {horse:[u,v,scale]}=G.district
 G.horse.rig.scale.setScalar(scale)
 G.horse.u=u;G.horse.v=v;G.horse.k=scale
 G.contact=G.route.L-.26
 G.epilogue=false;G.sceneTime=0;G.intro=true;G.extras=[];G.king=null
 G.citizens=[];G.greeks=[]
 if(G.chapter===finalChapter){
  G.king=extra({king:true,size:1.31})
  G.odysseus=extra({captain:true,unlatching:true,size:1.19})
  // Two sword ranks, followed by two torch ranks. The same actors wait
  // outside and enter the city, so nobody appears inside the gate.
  for(let j=0;j<8;j++)G.greeks.push(extra({raider:j<4,type:j<4?0:4,size:1}))
 }
 for(let j=0;j<10;j++)G.citizens.push(extra({civil:true,cloth:j%3,size:.92+(j%2)*.07}))
 G.watcher=extra({ally:true,archer:true,size:1.08})
 const [tu,tv]=G.district.target
 placeActor(G.watcher,tu-2.19,tv+.53,-1.07)
 G.cinematic=[]
 if(G.chapter===0){
  for(let j=0;j<11;j++)G.cinematic.push(extra({type:j%3===0?1:0,pusher:j<3}))
 }
 if(G.horse.ropes){
  G.horse.ropes.removeFromParent()
  G.horse.ropes.geometry.dispose()
  G.horse.ropes=null
 }
 if(G.chapter===1){
  G.cinematic=[extra({captain:true,size:1.16}),extra(),extra({type:4})]
  const ropes=new Soup()
  for(const k of [-1,1]){
   beam(ropes,[3.02,1.04,k*1.12],[7.46,.93,k*1.16],.053,bone)
   for(const d of [4.41,5.77,7.13])beam(ropes,[d,.93,k*.81],[d,.93,k*1.48],.052,bronze)
  }
  G.horse.ropes=solid(ropes);G.horse.rig.add(G.horse.ropes)
 }
 positionStory(0)
}
function positionStory(t){
 const h=G.horse,n=G.chapter,final=n===finalChapter
 const pull=n===1?1-smooth(.34,4.96,t):0
 const [x,z]=court(h.u-5.29*pull,h.v)
 h.rig.position.set(x,.115,z)
 for(const m of h.wheels)m.rotation.z=pull*7.61
 const hatch=n===1?smooth(5.83,7.04,t):0
 h.lid.rotation.x=-hatch*2.24
 h.steps.visible=hatch>.73
 h.steps.scale.y=Math.max(.01,smooth(6.62,7.46,t))
 G.door=final?smooth(6.13,8.33,t):0
 for(const {m,side} of G.doors)m.rotation.y=side*G.door*1.57
 if(G.bolt){
  const lifted=smooth(5.18,5.57,t),drop=sat((t-5.56)/.56)
  G.bolt.position.set(0,1.52+.22*lifted-1.61*drop*drop,.4)
  G.bolt.visible=drop<1
 }
 if(G.standard)G.standard.scale.y=final?Math.max(.001,1-G.door):1
 G.extras.length=0
 if(n===0)siegeTrain(h.u-5.32*(1-smooth(.12,5.84,t)),t)
 if(n===1){
  if(t<5.18)for(let j=0;j<6;j++){
   const d=4.41+Math.floor(j/2)*1.36,side=j%2?1:-1
   const a=placeActor(G.citizens[j],h.u-5.29*pull+d*h.k,h.v+(.109*d+side*1.16)*h.k,HPI)
   a.rest=pull===1||pull===0;a.walk=24*(1-pull)+j*.86
   G.extras.push(a)
  }
  for(const [j,a] of G.cinematic.entries()){
   const age=t-7.14-j*1.14
   if(age<0)continue
   const climb=sat(age/1.45)
   if(climb<1)placeActor(a,h.u-.24,h.v+1.28+climb*1.06,PI,lerp(3.7,.13,climb))
   else march(a,age,1.45,3.5,h.u-.24,h.v+2.34,h.u+5,h.v+2.26)
   a.walk=age*9;a.rest=false;G.extras.push(a)
  }
 }
 if(final)fallOfTroy(t)
}
function siegeTrain(u,t){
 const h=G.horse,retreat=G.epilogue
 const [x,z]=court(u,h.v)
 h.rig.position.set(x,.115,z)
 for(const wheel of h.wheels)wheel.rotation.z=(h.u-u)/.76
 G.extras.length=0
 for(const [j,a] of G.cinematic.entries()){
  if(!retreat&&!G.intro&&j>2)continue
  const side=(j%2?1:-1),row=Math.floor((j-3)/2)
  const du=j<3?-3.27:(row<2?3.42+row*1.21:-.52-(row-2)*1.22)
  const dv=j<3?(j-1)*.86:side*(row<2?.84:1.97)
  const run=retreat?sat((t-.09*(j%4))/3.86):0
  if(run>=1)continue
  placeActor(a,lerp(u+du,-14.7,run),h.v+dv+run*side*.56,run>0?-HPI:HPI)
  a.rest=!G.intro&&Math.abs(u-h.u)>=3.2
  a.walk=(u-14*run)*4.16+j*.67
  a.push=a.pusher&&!retreat
  G.extras.push(a)
 }
}
function withdraw(){
 closeMenu()
 G.epilogue=true;G.intro=true;G.sceneTime=0;G.duration=5.1
 G.deaths=[];G.shots=[]
 siegeTrain(G.horse.u+3.21,0);syncHUD()
}
// Follow a timed path in gate coordinates. Deriving stride from distance
// keeps the walk continuous at turns and allows an exact seek on skip.
function gateMarch(a,t,path){
 let distance=0
 for(let j=1;j<path.length;j++){
  const [start,x,z]=path[j-1],[end,u,v]=path[j]
  const f=sat((t-start)/(end-start))
  distance+=Math.hypot(u-x,v-z)*f
  if(t<=end||j===path.length-1){
   march(a,t,start,end-start,x,z,u,v)
   a.walk=distance*4.28
   return
  }
 }
}
function fallOfTroy(t){
 const k=G.king,spy=G.odysseus
 // Clear the full swing of both leaves before breaking off to the west.
 if(t<10.82){
  gateMarch(spy,t,[[3.17,2.17,-.37],[5.17,0,-3.58],[5.72,0,-3.58],
   [7.31,0,-.11],[8.05,-1.62,.28],[10.82,-9.24,.51]])
  if(t>=5.17&&t<7.31)spy.dir=PI/4+PI*(1-smooth(6.48,7.31,t))
  spy.strike=smooth(5.01,5.39,t)-smooth(5.72,6.14,t)
  G.extras.push(spy)
 }
 // The commander clears the arch and gives the order from the right.
 gateMarch(k,t,[[8.59,0,-9.19],[11.84,0,-1.36],[13.04,2.77,-.69],
  [19.08,2.77,-.69],[20.42,4.42,1.1]])
 k.stride=smooth(8.59,8.74,t)-smooth(12.89,13.04,t)+smooth(19.08,19.23,t)-smooth(20.27,20.42,t)
 // He looks over one shoulder towards the soldiers before turning back
 // to the gate. Both shots and the march use the same pose and clock.
 const turn=smooth(1.76,2.27,t)-smooth(3.97,5.26,t)
 k.y=.055+.051*smooth(10.07,10.58,t)-.042*smooth(11.92,12.61,t)
 k.look=.563*turn+.053*(smooth(2.74,3.83,t)-smooth(4,5.18,t))+
  .29*(smooth(8.42,9.48,t)-smooth(9.62,10.83,t))
 k.dir=PI/4-1.08*turn+.93*(smooth(11.56,12.11,t)-smooth(12.48,12.97,t))+
  .74*(smooth(18.78,19.22,t)-smooth(20.08,20.56,t))+.8*smooth(20.3,21.05,t)
 k.strike=smooth(7.53,8.59,t)-smooth(9.09,9.61,t)+smooth(12.23,13.05,t)-smooth(14.72,15.51,t)
 G.extras.push(k)

 // Leave 1.5 units between columns and 1.85 between moving ranks.
 // Turn only after passing the open leaves and the commander's sword.
 for(const [j,a] of G.greeks.entries()){
  const row=Math.floor(j/2),side=j%2?1:-1,lane=side*.75
  const start=9.36+row*.17,from=-11-row*1.43
  const turn=[1.49,3.32,5.52,7.48][row],at=start+(turn-from)/2.46
  const reach=[5.49,2.96,8.79,6.25][row],arrival=at+(reach-.75)/2.63
  gateMarch(a,t,[[5.72,lane,from-2.19],[start,lane,from],[at,lane,turn],[arrival,side*reach,turn]])
  a.dir=PI/4+side*HPI*smooth(at-.24,at+.24,t)
  if(a.raider){
   const victim=G.citizens[j],moment=arrival+.32
   a.strike=smooth(moment-.31,moment+.06,t)-smooth(moment+.12,moment+.63,t)
   // Residents scatter before the soldiers reach the end of the street.
   march(victim,t,12.36+j*.21,arrival-12.46-j*.21,side*(reach-.78),turn+.46,side*(reach+1.37),turn)
   victim.fallen=smooth(moment,moment+.42,t)
   if(t>=8.43&&t<moment+2.21)G.extras.push(victim)
  }
  if(t<arrival+2.45)G.extras.push(a)
 }
 // The last family clears the crossing before the torch bearers arrive.
 if(t>=8.43)for(let j=4;j<10;j++){
  const a=G.citizens[j],start=9.1,toExit=start+(9.41-(5.66-(j-4)*1.67))/2.36
  if(t>toExit+.46)continue
  gateMarch(a,t,[[start,5.66-(j-4)*1.67,6.25],[toExit-1.15,7.58,6.25],[toExit,9.41,4.57],[toExit+.46,10.1,3.89]])
  a.y=.12-1.03*smooth(toExit,toExit+.46,t)
  G.extras.push(a)
 }
 for(const {f,at} of G.burns)f.on=smooth(at,at+.68,t)
}
function evacuation(){
 closeMenu()
 G.epilogue=true;G.intro=true;G.sceneTime=0
 // Clear the last combat frame before time stops for the evacuation shot.
 G.deaths=[];G.shots=[]
 G.survivors=Array.from({length:G.lives},(_,i)=>extra({civil:true,cloth:i%3,size:.92+.085*(i%2)}))
 G.duration=4.5+G.lives*.31
 moveRefugees(0);syncHUD()
}
function moveRefugees(t){
 G.extras=[G.watcher]
 for(const [i,a] of G.survivors.entries()){
  const age=t-i*.31
  if(age<0||age>3.82)continue
  march(a,age,0,3.82,3.51+(i%3)*.44,9.94+(i%2)*.84,9.84,4.19)
  a.y=.15-1.19*smooth(3.34,3.83,age)
  G.extras.push(a)
 }
}
function startDefense(){
 if(!G.intro)return
 if(G.epilogue){
  G.intro=false;G.epilogue=false;G.extras=G.king?[G.king]:[];finish(true);return
 }
 G.sceneTime=VOYAGE[G.chapter].duration
 positionStory(G.sceneTime)
 G.intro=false;G.paused=false
 G.extras=G.king?[G.king]:[]
 nextWave()
 // The first troops come down the rope or through the opened gate.
 if(G.chapter===0){siegeTrain(G.horse.u,0);for(let j=0;j<5;j++)spawn(G.incoming.shift(),8-j*1.51)}
 else if(G.chapter===1)spawn(G.incoming.shift())
 else for(let j=0;j<3;j++)spawn(G.incoming.shift(),3-j*1.41)
 homeView(true);syncHUD()
}
function advanceStory(dt){
 const before=G.sceneTime,t=G.sceneTime+=dt
 if(G.epilogue){
  if(G.chapter===0)siegeTrain(G.horse.u+3.21,t)
  else moveRefugees(t)
  if(t>=G.duration)startDefense()
  return
 }
 positionStory(t)
 if(G.chapter===finalChapter){
  if(before<6.13&&t>=6.13){sfx('stone');fxDust(...gatePoint(.18),18,1.73)}
  if(before<8.4&&t>=8.4)sfx('horn')
  if(before<13.51&&t>=13.51)sfx('loss')
 }else if(G.chapter===1&&before<6.4&&t>=6.4)sfx('stone')
 if(t>=VOYAGE[G.chapter].duration)startDefense()
}
function gatePoint(y){
 const [x,z]=court(...G.district.gate)
 return [x,y,z]
}
function breach(e){
 const damage=e.boss?10:e.type===3?3:e.type===4?2:1
 e.hp=0;G.lives=Math.max(0,G.lives-damage)
 LT.beaconGutter=1
 const {x,z}=G.objective
 fxExplosion(x,1.04,z,.84);fxSparks(x,1.62,z,18,3.52,3,1,.1)
 lightFlash(x,1.7,z,0xff5c1b,154,.46);sfx('loss')
}
function commanderShot(){
 if(!G.king||G.cover||G.epilogue||!G.intro||G.sceneTime>=4.1)return 0
 return G.sceneTime<2.08?1:2
}
// The same camera and physical models are used in the story and in battle.
function storyShot(){
 const n=G.chapter,t=G.sceneTime,f=sat(t/VOYAGE[n].duration)
 // u, v, target height, view height, elevation and yaw relative to the city
 if(G.epilogue)return n===0?[-2.47,-1,2.98,17.1-.63*t,.42,0]:[8.66,4.99,1.1,11.8,.46,-.45]
 if(n===0)return [-8.34+6.15*f,-1.06,3.07,14.57+5.3*f,.42+.11*f,-.11+.11*f]
 if(n===1){
  if(t<5.46)return [-9.04+6.13*smooth(0,5.31,t),-3.42,3.14,14.02,.4,-.1]
  return [-6.2+1.54*smooth(7,11,t),-2.21,3.16,12.87+.41*(t-5.46),.44,-.09]
 }
 const shot=commanderShot()
 if(shot===1)return [0,-9.19,2.297+.024*t,2.31-.069*t,.048,PI-.224-.044*t]
 if(shot===2)return [0,-9.051,2.181,2.852-.082*(t-2.08),.028,-1.773-.058*(t-2.08)]
 if(t<8.43)return [.21,-3.59,1.69,10.76,.39,-.29+.049*(t-4.1)]
 if(t<13.52){
  // Track the commander through the arch. Rise above the street only
  // when the crest has cleared the lintel in the camera's sight line.
  const pull=smooth(8.43,13.52,t),depth=(G.king.x+G.king.z)*Math.SQRT1_2
  return [0,depth,lerp(1.83,1.58,pull),lerp(6.12,13.71,pull),.04+.385*smooth(9.48,13.52,t),0]
 }
 const zoom=smooth(13.52,22.7,t)
 return [zoom*1.27,1.05+zoom*1.37,1.23,14.16+zoom*11.75,.46+zoom*.21,.13*(1-zoom)]
}
