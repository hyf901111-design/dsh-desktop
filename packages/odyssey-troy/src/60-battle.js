let audio, muted=remember('muted')!=='0'
function sfx(name){
 if(!audio||muted||document.hidden||audio.state!=='running')return
 const notes={build:[330,495,660],gold:[960,1280],horn:[147,220,294,392],wave:[196,247,294],hit:[120],bolt:[540],stone:[78],loss:[165,123,82],won:[330,392,494,587,784]}[name]||[440]
 notes.forEach((freq,i)=>{
  const o=audio.createOscillator(),v=audio.createGain(),t=audio.currentTime+i*(name==='build'?.084:.145),d=notes.length===1?.135:.52
  o.type=name==='bolt'?'sawtooth':'triangle';o.frequency.setValueAtTime(freq,t)
  o.frequency.exponentialRampToValueAtTime(notes.length===1?freq*.23:freq*.986,t+d)
  v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(name==='bolt'?.023:.062,t+.01);v.gain.exponentialRampToValueAtTime(.0001,t+d)
  o.connect(v).connect(audio.destination);o.start(t);o.stop(t+d+.01)
 })
}
function sound(){
 muted=!muted
 if(!muted){
  audio??=new AudioContext()
  audio.resume().then(()=>sfx('wave'))
 }else audio?.suspend()
 remember('muted',+muted);syncHUD()
}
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
 disposeWorld()
 Object.assign(G,{chapter:i,phase:'play',t:0,paused:false,auto:true,wave:0,lives:20,kills:0,coins:180,units:[],shots:[],deaths:[],incoming:[],timer:0,gap:0,aid:0,plan:9,serial:0,anim:0,hover:null,selected:null,modal:false})
 $('layer').hidden=true;hideCover()
 closeMenu();homeView(true);buildIsland(i)
 for(const [id,kind] of [[1,0],[5,2],[3,3]])changeTower(G.pads[id],kind,0,true)
 deploySiege();mountSites()
 for(let k=0;k<20;k++)updateFX(.036,k*.036)
 endFX()
 syncHUD()
}
function nextWave(){
 G.wave++;G.gap=0;G.timer=.5
 const n=9+G.wave*3+G.chapter
 for(let i=0;i<n;i++){
  let type=i%3===0?opening[G.chapter]:0
  if(i%5===2)type=G.wave===1?0:1
  if(G.wave>=3&&i%4===3)type=2
  if(G.wave>=4&&i%6===1)type=G.chapter===2?4:3
  if(G.chapter>=3&&i%4===0)type=4
  if(G.chapter<2&&i===(G.wave===1?2:1))type=4
  const boss=G.wave===5&&i===3
  G.incoming.push({type:boss?bosses[G.chapter]:type,boss})
 }
 sfx('wave')
}
function spawn({type,boss},s=0){
 const cfg=creatures[type],id=++G.serial
 if(G.chapter===1&&s===0)s=-2.23
 const max=boss?830+389*G.chapter:Math.ceil(cfg.hp*(.92+.18*(G.wave-1)+.18*G.chapter))
 const size=boss?1.98:type===3?1.23:type===4?1.08:1
 const lateral=boss?0:Math.sin(id*2.74)*.64
 G.units.push({id,type,boss,size,s,side:lateral,walk:id*.81,strike:0,slow:0,flash:0,hp:max,max,v:(boss?1.12:cfg.v)*(G.chapter===2?1.46:1),rest:false,y:.11,skill:3.3, ...G.route.pos(s,lateral)})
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
   fxExplosion(x,.17,z,.68);sfx('stone')
   for(const target of G.units)if(dist2(x,z,target.x,target.z)<6.1) hit(target,b.dmg,1)
  }else hit(e,b.dmg,b.kind)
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
  launch(post,e,0,51+G.chapter*9,true)
 })
}
function divinePlan(){
 const order=[[0,0],[2,1],[7,0],[4,2],[6,2],[8,1],[9,0],[10,0],[11,3]]
 for(const [i,k] of order) {
  const p=G.pads[i]
  if(p.kind>=0)continue
  if(G.coins>=towers[k].cost){buy(p,k);return}
  if(G.wave<3)return
  break
 }
 for(const i of [1,5,2,7,3,0,6,4,8,10,9,11]){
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
const frontFirst=(a,b)=>b.s-a.s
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
  else if(!e||unit.s>e.s)e=unit
 }
 if(kind>=2){targets.sort(frontFirst);e=targets[0]}
 if(!e&&kind!==3)return
 const damage=power(p)
 if(kind===3){
  p.guards.forEach((a,i)=>{
   const target=targets[i]||e
   const dest=target?target.s-.01:p.s+i*.82-.49
   const q=G.route.pos(dest,(i%2?.54:-.54))
   const d=Math.hypot(q.x-a.x,q.z-a.z)
   a.rest=d<.18;a.strike=Math.max(0,a.strike-dt*3.28)
   if(!a.rest){
    a.walk+=dt*9;a.dir=Math.atan2(q.x-a.x,q.z-a.z);a.x=lerp(a.x,q.x,Math.min(1,4*dt/d));a.z=lerp(a.z,q.z,Math.min(1,4*dt/d))
   }
   if(target&&dist2(a.x,a.z,target.x,target.z)<2.48){
    a.dir=Math.atan2(target.x-a.x,target.z-a.z)
    if(!(a.ready>G.t)){a.ready=G.t+.9;hit(target,damage,3);a.strike=1}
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
  lightFlash(e.x,1.71,e.z,0x519fff,102,.29);sfx('bolt')
 }else{
  launch(from,e,kind,damage)
  lightFlash(from.x,from.y,from.z,0xff8822,36,.18);sfx('hit')
 }
}
function bossMove(e,dt){
 if((e.skill-=dt)>0)return
 e.skill=6.6;e.strike=1
 if(G.chapter===1||G.chapter===4){
  const p=G.pads.filter(p=>p.kind>=0).sort((a,b)=>dist2(a.x,a.z,e.x,e.z)-dist2(b.x,b.z,e.x,e.z))[0]
  if(p){p.stun=G.t+2.9;fxBolt([e.x,3,e.z],[p.x,2,p.z]);fxExplosion(p.x,1,p.z,.55)}
 }
 if(G.chapter===2)for(let k=0;k<2;k++)spawn({type:2},Math.max(.01,e.s-k*.88))
 if(G.chapter===3)for(const t of G.units)if(t!==e&&t.s>e.s)t.song=G.t+3
}
function battle(dt){
 G.t+=dt
 for(const a of G.wallGuard)a.strike=Math.max(0,a.strike-2*dt)
 if(G.chapter===0)siegeTrain(G.horse.u+3.21*sat(G.t/113),G.t)
 if(!G.lives){finish(false);return}
 G.aid=Math.max(0,G.aid-dt)
 if(G.auto&&(G.plan-=dt)<=0){G.plan=4.65;divinePlan()}
 if(G.incoming.length&&(G.timer-=dt)<=0){spawn(G.incoming.shift());G.timer=.9-.055*G.wave}
 for(const e of G.units){
  if(e.hp<=0)continue
  if(e.boss)bossMove(e,dt)
  e.flash=Math.max(0,e.flash-5*dt);e.slow=Math.max(0,e.slow-dt);e.strike=Math.max(0,e.strike-dt*1.8)
  const v=e.v*(e.slow?(e.boss?.74:.32):1)*(e.song>G.t?1.56:1)
  e.s+=dt*v;e.walk+=dt*v*4.2
  if(e.s<0){
   const f=sat(1+e.s/2.23)
   placeActor(e,G.horse.u-.28,G.horse.v+1.35+f*1.15,PI,lerp(3.61,.11,f))
   continue
  }
  e.y=.11
  const p=G.route.pos(e.s,e.side)
  e.x=p.x;e.z=p.z;e.dir=angDamp(e.dir,p.dir,17,dt)
  if(e.s>=G.contact){
   breach(e)
   if(!G.lives){finish(false);return}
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
   if(G.chapter===0)withdraw()
   else if(G.chapter===4)evacuation()
   else finish(true)
   return
  }
  if(!G.gap){G.gap=5;G.coins+=28}
  if((G.gap-=dt)<=0)nextWave()
 }
}
function callNext(){
 if(G.gap>0&&!G.paused&&!G.modal&&G.phase==='play'){G.coins+=Math.ceil(G.gap*4);nextWave()}
}
