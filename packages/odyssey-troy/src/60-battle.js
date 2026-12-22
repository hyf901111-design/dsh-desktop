function disposeWorld(){
 if(!G.group)return
 R.scene.remove(G.terrain,G.group)
 G.group.traverse(m=>{m.geometry?.dispose()})
 LT.emitters.forEach(e=>{if(e)e.alive=false})
 LT.emitters.length=0;LT.spotTimer=0
 for(const s of LT.spots){s.owner=s.want=null;s.fade=0}
 for(const f of LT.flashes)f.t=1
 clearFX();FX.flames.length=0;FX.shake=0
}
function play(i){
 orchestra?.stop()
 if(i===0){enterNight();return}
 G.layout=G.layout==null?Math.floor(Math.random()*flanks.length):(G.layout+1)%flanks.length
 parkedNight=false
 document.body.dataset.scene=String(i+1)
 disposeWorld()
 Object.assign(G,{chapter:i,level:VOYAGE[i],phase:'play',t:0,paused:false,auto:false,speed:1,ended:0,acc:0,wave:0,lives:20,kills:0,coins:180,units:[],shots:[],deaths:[],incoming:[],timer:0,gap:0,aid:0,plan:9,serial:0,anim:0,hover:null,selected:null,modal:false})
 $('layer').hidden=true;hideCover()
 closeMenu();homeView(true);buildIsland(i)
 for(const [id,kind] of [[3,0],[7,2],[13,0]])changeTower(G.pads[id],kind,0,true)
 deploySiege();mountSites()
 for(let k=0;k<20;k++)updateFX(.036,k*.036)
 endFX()
 syncHUD()
}
function nextWave(){
 G.wave++;G.gap=0;G.timer=.5
 const n=14+G.wave*3
 for(let i=0;i<n;i++){
  let type=i%3===0?G.level.opening:0
  if(i%5===2)type=G.wave===1?0:1
  if(G.wave>=3&&i%4===3)type=2
  if(G.wave>=4&&i%6===1)type=3
  if(i%4===0)type=4
  const boss=G.wave===5&&i===3
  // Rotate the lead file every three soldiers so no street always gets the
  // same troop type. Each full file uses all three streets exactly once.
  const lane=(i+Math.floor(i/3)+G.wave-1)%3
  G.incoming.push({type:boss?G.level.bossType:type,boss,lane})
 }
 sfx('wave')
}
function spawn({type,boss,lane=1},s=0){
 const cfg=creatures[type],id=++G.serial
 const route=G.routes[lane]
 const max=boss?830+389*G.level.id:Math.ceil(cfg.hp*(.92+.18*(G.wave-1)+.18*G.level.id))
 const size=boss?1.48:type===3?1.23:type===4?1.08:1
 const lateral=boss?0:Math.sin(id*2.74)*.53
 const file=boss||type===3?0:(id%2?-.61:.61)
 G.units.push({id,type,boss,size,s,side:lateral,file,walk:id*.81,strike:0,slow:0,flash:0,hp:max,max,v:boss?1.12:cfg.v,rest:false,y:.11,skill:3.3, lane,route,...route.pos(s,s<route.fork?file:lateral)})
}
function hit(e,damage,kind=-1) {
 if(!e||e.hp<=0)return
 if(e.type===1&&kind===0)damage*=.5
 if(kind===3)e.slow=.84
 e.hp-=damage;e.flash=.85
 fxSparks(e.x,e.y+.82,e.z,4,2.8,2,.72,.24)
 if(e.hp<=0) {
  G.kills++;G.coins+=e.boss?90:creatures[e.type].bounty
  e.death=.001;G.deaths.push(e)
  fxEmbers(e.x,e.y+.6,e.z,9,.33)
  if(e.boss)fxExplosion(e.x,e.y,e.z,1.6)
  if(G.kills%4===0)sfx('gold')
 }
}
function launch(a,e,kind,dmg,volley=false){
 const x=a.x,y=a.y,z=a.z
 const dur=Math.max(volley?.56:.15,Math.sqrt(dist2(x,z,e.x,e.z))/(volley?17:kind===1?8:23))
 G.shots.push({x,y,z,e,kind,dmg,dur,t:0,volley,pos:volley?[x,y,z]:null,dir:volley?[0,0,0]:null})
}
function advanceShots(dt){
 for(let i=G.shots.length-1;i>=0;i--){
  const b=G.shots[i],e=b.e
  const trailTick=Math.floor(b.t*60+1e-6)
  b.t+=dt
  const f=sat(b.t/b.dur),x=lerp(b.x,e.x,f),z=lerp(b.z,e.z,f),y=lerp(b.y,e.y+.82*e.size,f)+(b.volley?9:b.kind===1?12:2)*f*(1-f)
  if(b.volley){
   b.pos[0]=x;b.pos[1]=y;b.pos[2]=z
   b.dir[0]=e.x-b.x;b.dir[1]=e.y+.82*e.size-b.y+9*(1-2*f);b.dir[2]=e.z-b.z
  }
  // Keep the glowing trail density steady on high-refresh displays.
  if(Math.floor(b.t*60+1e-6)>trailTick){
   if(b.volley)fxPart(x,y,z,0,0,0,.14,.116,5,2.7,.42)
   else fxPart(x,y,z,0,0,0,.085,b.kind===1?.39:.139,5,2,.26)
  }
  if(f<1)continue
  if(b.kind===1) {
   fxExplosion(x,.17,z,.68);sfx('stone',{x,z})
   for(const target of G.units)if(dist2(x,z,target.x,target.z)<6.1) hit(target,b.dmg,1)
  }else {if(e.hp>0)sfx('impact',e);hit(e,b.dmg,b.kind)}
  swapRemove(G.shots,i)
 }
}
const volleyCooldown=23
function horn(){
 if(G.aid>0||G.phase!=='play'||G.paused||G.modal||G.cover||G.intro)return
 const targets=G.units.filter(e=>e.hp>0)
 if(!targets.length)return
 G.aid=volleyCooldown;syncHUD();sfx('horn')
 const posts=G.pads.filter(p=>p.kind===0&&p.growth>=1&&!(p.stun>G.t))
  .map(p=>({x:p.x,y:3.54+.4*p.level,z:p.z}))
 // Fixed ramparts stay manned even when every arrow tower has been sold.
 for(const archer of G.wallGuard){
  archer.strike=1
  posts.push({x:archer.x,y:archer.y+1.21,z:archer.z})
 }
 targets.forEach((e,j)=>{
  const post=posts[j%posts.length]
  if(j<posts.length)lightFlash(post.x,post.y,post.z,0xffbc51,64,.28)
  launch(post,e,0,51+G.level.id*9,true)
 })
}
function divinePlan(){
 const order=[[8,1],[9,0],[15,3],[1,2],[11,2],[5,0],[6,0],[4,1],[14,1],[0,0],[10,0],[2,0],[12,0]]
 for(const [i,k] of order) {
  const p=G.pads[i]
  if(p.kind>=0)continue
  if(G.coins>=towers[k].cost){buy(p,k);return}
  if(G.wave<3)return
  break
 }
 for(const i of [8,9,7,15,3,13,1,11,4,14,5,6,0,10,2,12]){
  const p=G.pads[i]
  if(p.kind>=0&&p.level<2&&G.coins>=price(p)){upgrade(p);return}
 }
}
function buy(p,k){
 if(p.kind>=0||G.coins<towers[k].cost)return false
 G.coins-=towers[k].cost;p.spent=towers[k].cost;changeTower(p,k);return true
}
function upgrade(p){
 if(p.kind<0||p.level>=2||G.coins<price(p))return false
 const cost=price(p);G.coins-=cost;p.spent+=cost;changeTower(p,p.kind,p.level+1);return true
}
const remaining=e=>e.route.L-e.s
const frontFirst=(a,b)=>remaining(a)-remaining(b)
function defend(p,dt){
 if(p.kind<0)return
 p.growth=Math.min(p.growth+dt*1.88,1);p.mesh.scale.y=Math.max(.01,easeOutBack(p.growth))
 p.cool-=dt
 const ice=p.stun>G.t
 if(p.growth<1||ice)return
 const kind=p.kind
 if(kind!==3&&p.cool>0)return
 // Only guards and chain lightning need the whole ordered list.
 const range2=radius(p)**2,targets=p.targets
 let e
 for(const unit of G.units){
  if(unit.hp<=0||dist2(unit.x,unit.z,p.x,p.z)>=range2)continue
  if(kind>=2)targets.push(unit)
  else if(!e||remaining(unit)<remaining(e))e=unit
 }
 if(kind>=2){targets.sort(frontFirst);e=targets[0]}
 if(!e&&kind!==3)return
 const damage=power(p)
 if(kind===3){
  p.guards.forEach((a,i)=>{
   const target=targets[i]||e
   const dest=target?target.s-.01:p.s+i*.82-.49
   const q=(target?.route||p.route).pos(dest,(i%2?.54:-.54))
   const d=Math.hypot(q.x-a.x,q.z-a.z)
   a.rest=d<.18;a.strike=Math.max(0,a.strike-dt*3.28)
   if(!a.rest){
    a.walk+=dt*9;a.dir=Math.atan2(q.x-a.x,q.z-a.z);a.x=lerp(a.x,q.x,Math.min(1,4*dt/d));a.z=lerp(a.z,q.z,Math.min(1,4*dt/d))
   }
   a.y=Math.max(.11,.018+stairHeight(a.x,a.z))
   if(target&&dist2(a.x,a.z,target.x,target.z)<2.48){
    a.dir=Math.atan2(target.x-a.x,target.z-a.z)
    if(!(a.ready>G.t)){a.ready=G.t+.9;hit(target,damage,3);sfx('clash',a);a.strike=1}
   }
  })
  targets.length=0
  return
 }
 p.cool=towers[kind].delay*(1-p.level*.082)
 const from={x:p.x,y:[3.55,3,4][kind]+p.level*.4,z:p.z}
 if(kind===2){
  let a=[from.x,from.y,from.z]
  for(let i=0;i<targets.length&&i<3+p.level;i++){
   const f=targets[i]
   const b=[f.x,f.y+f.size,f.z]
   fxBolt(a,b,.2,[.36,1.04,2.81],.092)
   hit(f,damage*(f===e?1:.62),2);a=b
  }
  targets.length=0
  lightFlash(e.x,1.71,e.z,0x519fff,102,.29);sfx('bolt',p)
 }else{
  launch(from,e,kind,damage)
  lightFlash(from.x,from.y,from.z,0xff8822,36,.18);sfx(kind===1?'sling':'arrow',p)
 }
}
function bossMove(e,dt){
 if((e.skill-=dt)>0)return
 e.skill=6.6;e.strike=1
 const p=G.pads.filter(p=>p.kind>=0).sort((a,b)=>dist2(a.x,a.z,e.x,e.z)-dist2(b.x,b.z,e.x,e.z))[0]
 if(p){p.stun=G.t+2.9;fxBolt([e.x,3,e.z],[p.x,2,p.z]);fxExplosion(p.x,1,p.z,.55)}
}
function battle(dt){
 G.t+=dt
 for(const a of G.wallGuard)a.strike=Math.max(0,a.strike-2*dt)
 if(!G.lives){fallSequence();return}
 G.aid=Math.max(0,G.aid-dt)
 if(G.auto&&(G.plan-=dt)<=0){G.plan=4.65;divinePlan()}
 if(G.incoming.length&&(G.timer-=dt)<=0){
  // Keep the column outside the arch until the preceding rank has moved.
  if(!G.units.some(e=>e.hp>0&&e.s<(e.boss||G.incoming[0].boss?1.88:1.14))){
   spawn(G.incoming.shift());G.timer=.9-.055*G.wave
  }
 }
 for(const e of G.units){
  if(e.hp<=0)continue
  if(e.boss)bossMove(e,dt)
  e.flash=Math.max(0,e.flash-5*dt);e.slow=Math.max(0,e.slow-dt);e.strike=Math.max(0,e.strike-dt*1.8)
  const v=e.v*(e.slow?(e.boss?.74:.32):1)
  let stride=dt*v
  if(e.s<e.route.fork){
   for(const front of G.units){
    if(front===e)break
    if(front.hp<=0||front.s>e.route.fork+.58||Math.abs(e.file-front.file)>1)continue
    stride=Math.min(stride,Math.max(0,front.s-e.s-(front.boss||e.boss?1.86:1.25)))
   }
  }
  stride=Math.min(stride,Math.max(0,remaining(e)-.18))
  e.s+=stride;e.walk+=stride*4.2
  const fan=lerp(e.file,e.side,smooth(e.route.fork-.83,e.route.fork+1.98,e.s))
  const side=lerp(fan,e.file,smooth(e.route.join-1.6,e.route.join+1.8,e.s))
  const p=e.route.pos(e.s,side)
  e.x=p.x;e.z=p.z;e.dir=angDamp(e.dir,p.dir,17,dt)
  e.y=e.s>=e.route.join?Math.max(.11,.018+stairHeight(e.x,e.z)):.11
  // Climb the steps and wind up for a visible blow. A defender can still
  // drop the attacker during the wind-up, even on the very last step.
  if(remaining(e)<=.181){
   e.siege=(e.siege||0)+dt
   e.rest=true;e.strike=smooth(0,.32,e.siege)-smooth(.39,.64,e.siege)
   if(e.siege<.63)continue
   breach(e)
   if(!G.lives){fallSequence();return}
  }
 }
 let keep=0
 for(const e of G.deaths)if((e.death+=dt)<.48)G.deaths[keep++]=e
 G.deaths.length=keep
 for(const p of G.pads)defend(p,dt)
 advanceShots(dt)
 // Preserve army order for ties and the next volley.
 keep=0
 for(const e of G.units)if(e.hp>0)G.units[keep++]=e
 G.units.length=keep
 if(!G.incoming.length&&!G.units.length){
  if(G.wave===5){
   finish(true)
   return
  }
  if(!G.gap){G.gap=5;G.coins+=28}
  if((G.gap-=dt)<=0)nextWave()
 }
}
function callNext(){
 if(G.gap>0&&!G.paused&&!G.modal&&G.phase==='play'){G.coins+=Math.ceil(G.gap*4);nextWave()}
}
