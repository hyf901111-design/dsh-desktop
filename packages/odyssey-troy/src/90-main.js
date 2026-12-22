const stillMotion=window.matchMedia('(prefers-reduced-motion: reduce)')
const hud=$('hud').getContext('2d'),point=new V()
const [cityX,cityZ]=court(0,14.67)
function homeView(snap=false){
 CAM.tzoom=1;CAM.tx=cityX;CAM.tz=cityZ;CAM.free=false
 if(snap){CAM.zoom=1;CAM.x=cityX;CAM.z=cityZ}
}
function viewOffset(dx,dy,k){
 const c=Math.cos(CAM.yaw),s=Math.sin(CAM.yaw),v=dy/Math.sin(CAM.elev)
 return [k*(dx*c+v*s),k*(v*c-dx*s)]
}
function zoom(f,x=innerWidth/2,y=innerHeight/2){
 const k=CAM.height/innerHeight*CAM.zoom
 const next=clamp(CAM.tzoom*f,.71,3.7)
 const [dx,dz]=viewOffset(x-innerWidth/2,y-innerHeight/2,k*(1/CAM.tzoom-1/next))
 CAM.tx=clamp(CAM.tx+dx,-islandSize,islandSize)
 CAM.tz=clamp(CAM.tz+dz,-islandSize,islandSize)
 CAM.free=true;CAM.tzoom=next
}
function view(dt){
 const cam=R.cam,a=innerWidth/innerHeight
 CAM.zoom=damp(CAM.zoom,CAM.tzoom,12,dt)
 if(!G.cover&&!G.intro&&G.phase==='play'&&!CAM.free&&!G.selected){
  const focus=G.units.reduce((best,e)=>!best||e.boss||(!best.boss&&remaining(e)<remaining(best))?e:best,null)
  const bias=a<.68?.105:.037
  CAM.tx=lerp(cityX,focus?.x??cityX,bias);CAM.tz=lerp(cityZ,focus?.z??cityZ,bias)
 }
 CAM.x=damp(CAM.x,CAM.tx,CAM.free?12:1.08,dt)
 CAM.z=damp(CAM.z,CAM.tz,CAM.free?12:1.08,dt)
 const wide=a>1
 const [u,v,cy,ch,ce,angle]=storyShot()
 const scene=(G.intro||G.phase==='defeat')&&!G.cover
 const h=CAM.height=G.cover?(wide?Math.max(14,19.8/a):Math.max(21.6,12.9/a))*G.horse.k:scene?Math.max(ch,ch*.94/a):Math.max(35.47,(a<.68?43:47.5)/a)/CAM.zoom,w=h*a
 const horse=G.horse.rig.position
 const [dx,dz]=court(wide?-.179*w:0,0)
 const [x,z]=G.cover?[horse.x+dx,horse.z+dz]:scene?court(u,v):[CAM.x+FX.shakeX,CAM.z+FX.shakeY]
 const center=G.cover?4.42*G.horse.k:scene?cy:1.62
 const elev=G.cover?.368+.018*Math.sin(G.anim*.31):scene?ce:CAM.elev
 const d=90*Math.cos(elev),yaw=scene?PI/4+angle:G.cover?PI/4:CAM.yaw
 cam.position.set(x+d*Math.sin(yaw),90*Math.sin(elev)+center,z+d*Math.cos(yaw))
 cam.lookAt(x,center,z);cam.left=-w/2;cam.right=w/2;cam.top=h/2;cam.bottom=-h/2
 cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
 R.px=h/R.ih;R.focusZ=90;R.dofScale=scene||G.cover?h/27:h/19;R.dofD=14
}
function screenPos(x,y,z){
 point.set(x,y,z).project(R.cam)
 return {x:(point.x+1)*innerWidth/2,y:(1-point.y)*innerHeight/2}
}
function pickSite(x,y){
 let result=null,d=Infinity
 for(const p of G.pads) {
  const base=screenPos(p.x,.23,p.z),top=screenPos(p.x,p.kind<0?.23:(p.kind===2?4.45:3.6)+p.level*.4,p.z)
  const dy=y-clamp(y,top.y,base.y)
  const r=Math.hypot(x-base.x,dy*1.19)
  if(r<Math.max(16,innerHeight/CAM.height*1.48)&&r<d){result=p;d=r}
 }
 return result
}
function overlay(){
 const ctx=hud
 ctx.setTransform(R.dpr,0,0,R.dpr,0,0);ctx.clearRect(0,0,innerWidth,innerHeight)
 if(G.cover||G.intro||G.phase!=='play')return
 const k=innerHeight/CAM.height
 if(G.t<10&&!G.selected){
  ctx.save()
  ctx.globalAlpha=1-smooth(7,10,G.t)
  const s=clamp(Math.round(k*.45),6,13)
  ctx.lineJoin='round'
  for(const route of G.routes){
   const q=route.pos(route.fork+2.7),r=route.pos(route.fork+3.8)
   const pt=screenPos(q.x,.31,q.z),to=screenPos(r.x,.31,r.z)
   ctx.save();ctx.translate(pt.x,pt.y)
   ctx.rotate(Math.atan2(to.y-pt.y,to.x-pt.x)-HPI)
   const x=0,y=stillMotion.matches?0:2.8*Math.sin(G.anim*4)
   for(let i=0;i<2;i++){
    const h=y-i*s*.73
    ctx.beginPath();ctx.moveTo(x-s,h);ctx.lineTo(x,h+.51*s);ctx.lineTo(x+s,h)
    ctx.strokeStyle='#401e15';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle=i?'#f6a146':'#fff2bb';ctx.lineWidth=2.65;ctx.stroke()
   }
   ctx.restore()
  }
  ctx.restore()
 }
 const p=G.selected||G.hover
 if(p){
  const pt=screenPos(p.x,.27,p.z),r=k*(p.kind===-1?towers[G.preview??0].reach:radius(p))
  for(const [v,alpha] of [[r,.085],[1.35*k,.18]]){
   ctx.beginPath();ctx.ellipse(pt.x,pt.y,v,v*Math.sin(CAM.elev),0,0,TAU)
   ctx.fillStyle='rgba(243,190,86,'+alpha+')';ctx.fill();ctx.lineWidth=1.6;ctx.strokeStyle='#ecc880cf';ctx.stroke()
  }
 }
 for(const e of G.units){
  if(e.hp<=0||(!e.boss&&e.hp===e.max))continue
  const pt=screenPos(e.x,e.y+e.size*2.15,e.z),w=Math.round(clamp(k*.94,14,42)*(e.boss?2.3:1)),x=Math.round(pt.x-w/2),y=Math.round(pt.y)
  ctx.fillStyle='#150e12';ctx.fillRect(x-1,y-1,w+2,5)
  ctx.fillStyle=e.boss?'#ffaf35':e.slow?'#9eddfa':'#cb5039';ctx.fillRect(x,y,Math.ceil(w*e.hp/e.max),3)
  if(e.boss){ctx.font='17px Pixel';ctx.textAlign='center';ctx.fillStyle='#110d15';ctx.fillText(VOYAGE[G.chapter].boss,pt.x+1,y-5);ctx.fillStyle='#ffdf93';ctx.fillText(VOYAGE[G.chapter].boss,pt.x,y-6)}
 }
}
let last=0,frameId=0,weather=0
function frame(now){
 if(nightActive||document.hidden)return
 frameId=requestAnimationFrame(frame)
 // Follow the display during play. Throttle only when the game is idle.
 if(now<=last||(G.modal&&now-last<95)||(G.paused&&now-last<32))return
 const dt=Math.min(.08,(now-last)/1000);last=now
 if(G.cover&&!G.modal)G.anim+=dt
 if(!G.cover&&!G.paused&&!G.modal){
  if(G.intro)advanceStory(dt)
  else if(G.phase==='play'){
   // Run tower cooldowns and movement at a fixed tick, including at 3x.
   G.acc+=dt*G.speed
   while(G.acc>=1/60&&!G.intro&&G.phase==='play'){G.acc-=1/60;battle(1/60)}
  }
  if(nightActive)return
  G.anim+=dt
 }
 if(audio?.state==='running')orchestra.frame()
 const fxdt=(!G.cover&&G.paused)||G.modal?0:dt
 SH.uTime.value=G.anim
 if(fxdt>0){
  // Keep the particle budget independent of the display refresh rate.
  weather+=fxdt*60
  while(weather>=1){
   weather--
   const x=rr(-islandSize,islandSize),z=rr(-islandSize,islandSize)
   fxPart(x,rr(.26,.6),z,-.81,.44,.55,1.75,.036,1.44,.66,.16,{wob:1})
  }
 }
 const foreground=G.cover||G.intro||G.phase==='defeat'
 G.bases.visible=!foreground
 G.houses.visible=!foreground||!G.cover&&G.intro&&G.sceneTime<4.1
 showKeep(!foreground)
 G.horse.rig.visible=G.cover
 beginParts()
 if(!G.cover){
  if(!foreground){
   for(const a of G.wallGuard)animateActor(a)
   for(const b of G.shots)if(b.volley&&b.t>0)animateArrow(b)
   if(G.king)G.king.strike=Math.max(0,Math.sin(G.t*1.36))**6
  }
  for(const a of G.extras)animateActor(a)
  for(const e of G.units)animateActor(e)
  for(const e of G.deaths)animateActor(e)
 }
 for(const p of G.pads)if(p.mesh){
  p.mesh.visible=!foreground
  p.flame.on=p.light.on=foreground||p.stun>G.t?0:1
  if(!foreground)for(const a of p.guards)animateActor(a)
 }
 endParts()
 // A zero-instance batch also prepares the depth and distance shaders.
 // No characters are drawn on the title screen.
 if(G.cover&&LT.shadowsAt<0)cast.hero.mesh.visible=true
 updateFX(fxdt,G.anim);endFX()
 LT.beaconLevel=.44+.56*G.lives/20
 updateLights(fxdt,G.anim,CAM.x,CAM.z);coastalLights();collectMistLights()
 view(dt);R.fade=1
 renderFrame();overlay();syncHUD()
}
function init(){
 try{
  initRenderer()
  const tex=makeDetailTextures()
  SH.uTexA.value=tex.albedo;SH.uTexH.value=tex.height
  MAT.world=litMaterial('world');MAT.inst=litMaterial('inst')
  MAT.water=litMaterial('water',{roughness:.22})
  resizeRenderer();initLights();initFX();sculpt();loadIcons();listen()
  const firstChapter=clamp((parseInt(HASH.chapter)||1)-1,0,finalChapter)
  play(finalChapter)
  if(!HASH.chapter){G.started=false;showCover()}
  // Compile the character material for the same target as the world before
  // the first chapter. The title screen normally hides every actor.
  R.renderer.setRenderTarget(R.rt.scene)
  R.renderer.compile(R.scene,R.cam)
  R.renderer.setRenderTarget(null)
  addEventListener('resize',()=>{if(!nightActive)resizeRenderer()})
  document.addEventListener('visibilitychange',()=>{
   if(nightActive)return
   if(document.hidden){cancelAnimationFrame(frameId);quietDefense()}
   else{last=performance.now();cancelAnimationFrame(frameId);frameId=requestAnimationFrame(frame);if(!G.cover)unlockDefense()}
  })
  R.canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
  R.canvas.addEventListener('webglcontextrestored',()=>location.reload())
  frame(performance.now());$('wait').remove()
  if(HASH.chapter&&firstChapter===0)enterNight()
 }catch(err){if($('wait'))$('wait').innerHTML='烽火未能点燃<small>请用支持 WebGL 2 的浏览器打开</small>';throw err}
}
init()
