const hud=$('hud').getContext('2d'),point=new V()
function homeView(snap=false){
 CAM.tzoom=1;CAM.tx=CAM.tz=0;CAM.free=false
 if(snap){CAM.zoom=1;CAM.x=CAM.z=0}
}
function zoom(f,x=innerWidth/2,y=innerHeight/2){
 const k=CAM.height/innerHeight*Math.SQRT1_2*CAM.zoom
 const next=clamp(CAM.tzoom*f,.71,3.7),dx=x-innerWidth/2,dy=(y-innerHeight/2)/Math.sin(CAM.elev)
 const u=k*(1/CAM.tzoom-1/next)
 CAM.tx=clamp(CAM.tx+(dx+dy)*u,-15,15)
 CAM.tz=clamp(CAM.tz+(dy-dx)*u,-15,15)
 CAM.free=true;CAM.tzoom=next
}
function view(dt){
 const cam=R.cam,a=innerWidth/innerHeight
 CAM.zoom=damp(CAM.zoom,CAM.tzoom,12,dt)
 if(!G.cover&&!G.intro&&!CAM.free&&!G.selected){
  const focus=G.units.reduce((best,e)=>!best||e.boss||(!best.boss&&best.s<e.s)?e:best,null)
  const bias=a<.68?.13:.068
  CAM.tx=(focus?.x||0)*bias;CAM.tz=(focus?.z||0)*bias
 }
 CAM.x=damp(CAM.x,CAM.tx,CAM.free?12:1.08,dt)
 CAM.z=damp(CAM.z,CAM.tz,CAM.free?12:1.08,dt)
 const wide=a>1
 const [u,v,cy,ch,ce,angle]=storyShot()
 const scene=G.intro&&!G.cover
 const h=CAM.height=G.cover?(wide?Math.max(14,19.8/a):Math.max(21.6,12.9/a))*G.horse.k:scene?Math.max(ch,ch*.94/a):Math.max(28.9,(a<.68?32:38)/a)/CAM.zoom,w=h*a
 const horse=G.horse.rig.position
 const [dx,dz]=court(wide?-.179*w:0,0)
 const [x,z]=G.cover?[horse.x+dx,horse.z+dz]:scene?court(u,v):[CAM.x+FX.shakeX,CAM.z+FX.shakeY]
 const center=G.cover?4.42*G.horse.k:scene?cy:1.62
 const elev=G.cover?.368+.018*Math.sin(G.anim*.31):scene?ce:CAM.elev
 const d=90*Math.cos(elev),yaw=PI/4+(scene?angle:0)
 cam.position.set(x+d*Math.sin(yaw),90*Math.sin(elev)+center,z+d*Math.cos(yaw))
 cam.lookAt(x,center,z);cam.left=-w/2;cam.right=w/2;cam.top=h/2;cam.bottom=-h/2
 cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
 R.px=h/R.ih;R.focusZ=90;R.dofScale=h/27;R.dofD=14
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
 if(G.cover||G.intro)return
 const k=innerHeight/CAM.height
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
 if(document.hidden)return
 frameId=requestAnimationFrame(frame)
 // Follow the display during play. Throttle only when the game is idle.
 if(now<=last||(G.modal&&now-last<95)||(G.paused&&now-last<32))return
 const dt=Math.min(.08,(now-last)/1000);last=now
 if(G.cover&&!G.modal)G.anim+=dt
 if(!G.cover&&!G.paused&&!G.modal){
  if(G.intro)advanceStory(dt)
  else for(let i=0;i<G.speed&&!G.intro&&G.phase==='play';i++)battle(dt)
  G.anim+=dt
 }
 const fxdt=(!G.cover&&G.paused)||G.modal?0:dt
 SH.uTime.value=G.anim
 G.ship.position.set(16.67+Math.sin(G.anim*.23)*.24,-2.22+Math.sin(G.anim*1.97)*.113,-.48+Math.sin(G.anim*.13)*.66)
 G.ship.rotation.z=Math.sin(G.anim*1.57)*.034;G.ship.rotation.x=Math.cos(G.anim*1.76)*.054
 if(fxdt>0){
  // Keep the particle budget independent of the display refresh rate.
  weather+=fxdt*(G.chapter===2||G.chapter===3?180:60)
  while(weather>=1){
   weather--
   const x=rr(-13,13),z=rr(-13,13)
   if(G.chapter===3)fxPart(x,rr(3,13),z,-2,-5,.42,2,.045,.53,1.16,2,{streak:1})
   else if(G.chapter===2)fxPart(x,rr(.18,.76),z,rr(-.42,.42),.51,rr(-.33,.33),2,.061,1.9,.66,.17,{wob:1})
   else fxPart(x,rr(.26,.6),z,-.81,.44,.55,1.75,.036,1.44,.66,.16,{wob:1})
  }
 }
 if(G.bases)G.bases.visible=!G.intro&&!G.cover
 G.horse.rig.visible=G.chapter<2||G.cover
 if(G.horse.ropes)G.horse.ropes.visible=!G.cover&&G.sceneTime<5.18
 beginParts()
 if(!G.cover){
  if(!G.intro){
   for(const a of G.wallGuard)animateActor(a)
   for(const b of G.shots)if(b.volley&&b.t>0)animateArrow(b)
   if(G.king)G.king.strike=Math.max(0,Math.sin(G.t*1.36))**6
  }
  for(const a of G.extras)animateActor(a)
  for(const e of G.units)animateActor(e)
  for(const e of G.deaths)animateActor(e)
 }
 for(const p of G.pads)if(p.mesh){
  const foreground=G.cover||G.intro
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
  play(clamp((parseInt(HASH.chapter)||1)-1,0,4))
  if(!HASH.chapter){G.started=false;showCover()}
  // Compile the character material for the same target as the world before
  // the first chapter. The title screen normally hides every actor.
  R.renderer.setRenderTarget(R.rt.scene)
  R.renderer.compile(R.scene,R.cam)
  R.renderer.setRenderTarget(null)
  addEventListener('resize',resizeRenderer)
  document.addEventListener('visibilitychange',()=>{
   if(document.hidden){cancelAnimationFrame(frameId);audio?.suspend()}
   else{last=performance.now();cancelAnimationFrame(frameId);frameId=requestAnimationFrame(frame);if(!muted)audio?.resume()}
  })
  R.canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
  R.canvas.addEventListener('webglcontextrestored',()=>location.reload())
  frame(performance.now());$('wait').remove()
  preloadIslands()
 }catch(err){$('wait').innerHTML='烽火未能点燃<small>请用支持 WebGL 2 的浏览器打开</small>';throw err}
}
init()
