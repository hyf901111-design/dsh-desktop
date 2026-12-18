import {voyage,step,clamp,smooth,random,range,eta,distance,center,leadIn,duration,currentCourse,acts,onset} from './course.js'
import {orchestra} from './chant.js'
import recording from './siren-song.mp3?inline'
import {world,castSeconds} from './view.js'
import {crests} from './crests.js'
import {prologue} from './prologue.js'
import {beginVoyage,VoyageLog,tickSeconds} from './replay.js'

function sharedClock(result){
 if(result.pendingGame==='cyclops')return 'Your chest awaits in Cave of the Cyclops.'
 const time=new Date(result.nextAt*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})
 return 'Shared chest · Win after '+time+'.'
}

export function mountVoyage(root,{score,request,inspect,plates,makeChest}){
const controller=new AbortController()
const {signal}=controller
const on=(target,name,handler)=>target.addEventListener(name,handler,{signal})
const $=s=>root.querySelector(s)
const canvas=$('canvas'),overlay=document.createElement('canvas')
canvas.after(overlay);overlay.setAttribute('aria-hidden','true')
canvas.tabIndex=0
const embedded=!!request
const send=input=>request(input).catch(()=>({error:{code:'OFFLINE'}}))
let record,run,preparing,debt=0,starting=false,raf,observer
let visible=true
const art=$('#art'),label=$('#label'),hearts=$('#hearts'),route=$('#route'),destination=$('#destination'),sound=$('#sound'),pause=$('#pause'),menu=$('#menu'),controls=$('#controls'),panel=$('#panel'),heading=$('#heading'),caption=$('#caption'),go=$('#go'),alt=$('#alt')
const load=k=>{try{return localStorage.getItem('odyssey.song.'+k)}catch{}}
const save=(k,v)=>{try{localStorage.setItem('odyssey.song.'+k,v)}catch{}}
let scene='home',g,view,last=0,frozen=false
let ac,bus,ensemble,muted=false
const pads=[...controls.querySelectorAll('[data-key]')]
const padLabels=pads.map(p=>p.querySelector('span'))
const openingLine=caption.textContent
const article=$('article'),header=$('header'),footer=$('footer')
const pageSeconds=3,fadeSeconds=.64
let castTime=0
const chest=$('#chest')
const drawings=prologue(art,plates)
let sail=request?-1:crests.findIndex(([name])=>name===load('sail'))
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
function unlock(){
 if(muted)return
 try{
  if(!ac){ac=new (window.AudioContext||window.webkitAudioContext)();bus=ac.createGain();bus.gain.value=.55;bus.connect(ac.destination);ensemble=orchestra(ac,bus,score,recording)}
  if(ac.state==='suspended')ac.resume();bus.gain.setTargetAtTime(.55,ac.currentTime,.04)
 }catch{}
}
function silence(){if(ac&&bus)bus.gain.setTargetAtTime(0,ac.currentTime,.02)}
function note(m,len=.3,vol=.055,delay=0,type='triangle',slide=0,pan=0){
 if(muted||!bus)return
 const o=ac.createOscillator(),a=ac.createGain(),start=ac.currentTime+delay
 o.type=type;o.frequency.value=440*2**((m-69)/12)
 if(slide)o.frequency.exponentialRampToValueAtTime(o.frequency.value*2**(slide/12),start+len)
 a.gain.setValueAtTime(0,start);a.gain.linearRampToValueAtTime(vol,start+.012);a.gain.exponentialRampToValueAtTime(.00001,start+len)
 o.connect(a)
 if(ac.createStereoPanner&&pan){
  const p=ac.createStereoPanner();p.pan.value=clamp(pan,-1,1);a.connect(p);p.connect(bus)
 }else a.connect(bus)
 o.start(start);o.stop(start+len+.01)
}
let sprayNoise
function surf(len,vol,hz,pan=0,delay=0){
 if(muted||!bus||!ac.createBiquadFilter)return
 if(!sprayNoise){
   const rng=random(278)
   sprayNoise=ac.createBuffer(1,Math.ceil(ac.sampleRate*1.28),ac.sampleRate)
   const samples=sprayNoise.getChannelData(0)
   for(let j=0;j<samples.length;j++)samples[j]=rng()*2-1
 }
 const src=ac.createBufferSource(),filter=ac.createBiquadFilter(),a=ac.createGain()
 const start=ac.currentTime+delay
 src.buffer=sprayNoise
 filter.type='lowpass';filter.Q.value=.34
 filter.frequency.setValueAtTime(hz*.28,start)
 filter.frequency.exponentialRampToValueAtTime(hz,start+.29*len)
 filter.frequency.exponentialRampToValueAtTime(hz*.15,start+len)
 a.gain.setValueAtTime(0,start)
 a.gain.linearRampToValueAtTime(vol,start+len*.26)
 a.gain.exponentialRampToValueAtTime(.0001,start+len)
 src.connect(filter);filter.connect(a)
 if(ac.createStereoPanner){
   const p=ac.createStereoPanner()
   p.pan.setValueAtTime(pan,start)
   p.pan.linearRampToValueAtTime(pan*.42,start+len)
   a.connect(p);p.connect(bus)
 }else a.connect(bus)
 src.start(start,pan>0?.07:0);src.stop(start+len)
}
function chord(ns,len=.39){ns.forEach((m,i)=>note(m,len,.05,i*.1,'square'))}
function music(){
 if(!muted&&scene==='play')ensemble?.update(g)
}
function event(key,e){
 if(key==='swell'){
   const bank=Math.sign(e.swell.slant)
   surf(1.27,.31,690,-bank*.54)
   surf(.93,.29,1840,bank*.39,.22)
   surf(.54,.18,3610,-bank*.17,.43)
 }
 if(key==='surf'){
    surf(.79,.17,3800,-.74);surf(.86,.18,2600,.74,.06)
    // Spray rolls past the oars as the keel clears the breaking wave.
    for(const side of [-1,1]){
       view.splash(g.x+side*.98,.02,.32,13)
       note(60,.31,.045,side>0?.04:0,'triangle',-15,side*.75)
    }
 }
 if(key==='skim'){
   const dir=Math.sign(e.x-g.x)
   view.splash(g.x+dir,0,.98,18)
   surf(.37,.145,2400,dir*.64)
 }
 if(key==='warning'){
   const pan=e.side*.78
   if(e.kind==='maelstrom'){
     for(let j=0;j<3;j++)surf(1.04,.19,740+310*j,j%2?.79:-.79,j*.49)
     note(36,1.8,.13,0,'triangle',-12,pan)
   }else if(e.kind==='arm'){
     // Bubbles and a low, rising call from the root of the arm.
     surf(.92,.28,890,-pan)
     surf(.73,.21,2590,-pan,.32)
     note(31,1.04,.115,0,'triangle',7,-pan)
     note(38,.76,.065,.13,'triangle',-5,-pan)
   }else if(e.kind==='pursuit'){
     for(const t of [0,.68,1.18])note(33,.41,.137,t,'triangle',4,pan*.5)
   }else if(e.kind==='ship'||e.kind==='wreck'){
     // Water hissing through the breached timbers.
     surf(.82,.14,1330,pan*.45)
     surf(.63,.1,480,pan*.45,.27)
   }else if(e.kind==='cove'){
     for(const t of [0,.63])note(77,1.48,.114,t,'triangle',0,pan)
   }else if(e.kind==='shark')surf(1.02,.15,1700,-pan)
 }
 if(key==='lash'){
   surf(.57,.28,1920,-e.side*.63)
   surf(.49,.24,3230,e.side*.24,.28)
   note(43,.53,.105,0,'triangle',-18,-e.side*.45)
 }
 if(key==='rush'){
   surf(.63,.23,3400,0)
 }
 if(key==='escape'){
   view.splash(e.x,.11,2.68,18)
   surf(.78,.25,2430,Math.sign(e.x-g.x)*.77)
 }
 if(key==='splash'){
   surf(.51,.15,2620,e.side*.56)
   if(e.kind==='shark')view.splash(center(e,eta(g,e)),.06,-range(g,e),13)
   note(52,.24,.046,0,'triangle',-14,e.side*.51)
 }
 if(key==='hit'){
   g.impactSide=Math.sign(g.vx)||-e.side
   surf(.63,.28,1620,0);g.hurtAt=g.run
   note(45,.47,.125,0,'square',-19)
   view.splash(g.x,.5,.3,55)
 }
}
// Map insertion order gives the most recent turn priority. Pointer
// numbers and keyboard codes cannot alias one another.
const held=new Map()
const commands={ArrowLeft:-1,ArrowRight:1,KeyA:-1,KeyD:1}
function reset(){tap=0;strokeEnd=0;held.clear();refresh()}
let command=0
function refresh(){
 command=Array.from(held.values()).at(-1)||0
 for(const el of pads)el.classList.toggle('down',command===(el.dataset.key==='L'?-1:1))
}
function press(id,dir){
 if(held.get(id)===dir)return
 held.delete(id);held.set(id,dir);refresh();stroke(dir)
}
function release(id){
 if(!held.delete(id))return
 refresh()
 if(held.size)strokeEnd=0
}
function set(el,text){if(el.textContent!==text)el.textContent=text}
function show(el,yes){if(el.hidden===!!yes)el.hidden=!yes}
const cause={
 song:'The song drew your ship onto the rocks.',
 reef:'A reef tore through the hull.',wreck:'The broken keel tore through the hull.',
 island:'The ship ran aground beneath the shrine.',
 maelstrom:'The whirlpool dragged your ship under.',
 pursuit:'A shark smashed through the stern.',shark:'A shark rammed the hull.',
 ship:'You struck a sunken galley.',
 arm:'A tentacle crushed the hull.',cove:'The reef at the mouth of the cove tore the hull open.'
}
const sinkTime=2.74
function breakKeel(){
 g.sinking=0
 showScene('sinking')
 note(37,.41,.13,.04,'sawtooth',-21)
 for(const [j,at] of [.08,.13,.22,.34,.58].entries()){
   const pan=j%2?.47:-.48
   surf(.14,.31-j*.03,3630,pan,at)
   note(48+j*5,.18,.08,at,'square',-27,pan)
 }
 surf(1.19,.29,1700,-g.impactSide*.61,.49)
 surf(1.14,.22,930,g.impactSide*.52,1.24)
 for(const [j,n] of [53,50,45,38].entries())note(n,1.4,.11,.36+j*.34,'triangle',-2)
}
function founder(dt){
 const prev=g.sinking
 g.sinking=Math.min(sinkTime,g.sinking+dt)
 for(const [at,z,n] of [[.16,0,37],[.76,-1.4,31],[1.34,1.26,24],[1.73,1.7,16]]){
   if(prev<at&&g.sinking>=at)view.splash(g.x+.36*g.impactSide,z<0?.3:.05,z,n)
 }
 if(g.sinking>=sinkTime)showScene('lost')
}
const total=distance(duration)
const percentage=d=>d/total*100
route.style.setProperty('--first',percentage(distance(acts[1]))+'%')
route.style.setProperty('--second',percentage(distance(acts[2]))+'%')
const loot=makeChest({
 button:chest,go,caption,reduce,
 currentSail:()=>sail,
 markSail:index=>{sail=index;save('sail',crests[index][0])},
 sound(n){
   unlock()
   if(n===4){
     note(47,.58,.07,0,'triangle',12)
     chord([60,67,72,76,79,84],.78)
     return
   }
   surf(.13,.17,950+n*450,0)
   note(46+4*n,.26,.117,0,'triangle',-16)
   note(65+5*n,.32,.063,.034,'square',-3)
 }
})
function checkVictory(){
 const input=run?.state==='playing'?{
   op:'win',id:run.id,retry:!!g.retry,ticks:record.ticks,events:record.events
 }:null
 const result=run?.error?{error:{code:'NO_RUN'}}:run
 loot.begin(()=>input?send(input):Promise.resolve(result))
 g.loot=loot.state
}
function showScene(state){
 scene=state;root.setAttribute('mode',state)
 const playing=state==='play'||state==='departure',paused=state==='pause',home=state==='home'
 const won=state==='won',lost=state==='lost',story=state==='story'
 loot.reset()
 show($('h1'),home);show(label,home||story)
 if(story)canvas.setAttribute('aria-hidden','true')
 else canvas.removeAttribute('aria-hidden')
 canvas.tabIndex=story?-1:0
 if(!story)drawings.hide()
 for(const el of [hearts,route,destination])show(el,!home&&!story)
 show(pause,playing||paused)
 pause.title=paused?'Continue (Esc)':'Pause (Esc)'
 pause.setAttribute('aria-label',pause.title)
 $('#pausePath').setAttribute('d',paused?'M4 2l10 6-10 6z':'M3 2h3v12H3zM10 2h3v12h-3z')
 show(menu,!playing&&state!=='sinking');show(controls,playing);show(panel,paused||lost)
 show(go,!story);show(alt,paused||story||won||lost);show(heading,won||story)
 set(alt,story?'Skip':paused?'Quit':'Back to Title')
 if(!story){set(label,'ODYSSEY · II');storyOpacity('')}
 if(!playing){
   reset();ensemble?.stop()
 }
 if(home){
   set(caption,openingLine);set(go,'Set Sail')
 }else if(paused){
   silence();set($('#pt'),'Paused');set($('#pd'),'Hold either side of the sea or use the arrow keys to steer.')
   set(caption,'Reach the island beyond the storm.');set(go,'Continue')
 }else if(won){
   checkVictory()
   set(heading,'The Island');set(caption,'Safe in the cove, your crew unties you.')
   set(go,'Sail Again')
 }else if(state==='sinking'){
   set(caption,'The hull is breaking apart!')
 }else if(lost){
   set($('#pt'),'Shipwreck');set($('#pd'),cause[g.lastHit])
   set(caption,'A new route awaits.');set(go,'Try Again')
 }
 if(!home&&!story)hud()
}
// Lookouts name what they see. Only the two route choices get labels,
// both equally prominent, on the helm controls rather than on the sea.
function routes(e){
 const fork=e?.kind==='island'&&eta(g,e)<3.51
 const split=e?.fork&&eta(g,e)<3.41
 const labels=fork?['Shark Reef','The Wrecks']:split?['Whitecaps','Undertow']:['Left','Right']
 if(fork?g.sharkSide>0:split&&g.swellSide>0)labels.reverse()
 controls.classList.toggle('fork',!!(fork||split))
 for(let i=0;i<2;i++){
   if(padLabels[i].textContent===labels[i])continue
   set(padLabels[i],labels[i])
   pads[i].setAttribute('aria-label',(i?'Steer right':'Steer left')+(fork||split?' · '+labels[i]:''))
 }
}
function cue(e){
 const age=g.run+leadIn
 if(age<3.34&&run?.error)return 'Practice voyage · No quota reward.'
 if(age<3.34&&run?.state==='cooldown')return sharedClock(run)
 if(age<3.34)return 'Row for the island beyond the storm.'
 if(!g.brisk&&age<6.35)return 'The Sirens are singing.'
 if(!e)return 'Furl the sail. The beach is close.'
 const left=eta(g,e)
 if(e.swell&&left<onset(e)&&left>e.swell.peak-.42){
   if(e.kind==='reef')return 'Reef beyond the swell!'
   if(e.kind==='ship')return 'A wreck beyond the swell.'
   return 'A broken mast beyond the swell.'
 }
 if(e.kind==='cove')return e.struck?'The keel is caught on the reef.':'An island beyond the reefs!'
 if(e.kind==='arm'&&left<onset(e))return e.falling?'The tentacle strikes!':'A tentacle rises from the deep.'
 if(e.kind==='pursuit'&&e.warning)return 'A fin in our wake.'
 if(Math.abs(g.pull)>.05)return 'The song pulls at the helm.'
 if(e.kind==='island'&&left<3.51)return 'Two passages around the shrine.'
 if(e.fork&&left<3.41)return 'The currents divide.'
 if(e.kind==='ship'&&left<3.39)return 'A shattered bow above the water.'
 if(e.kind==='shark'&&left<2.96)return e.pack?'Two fins are closing in.':'A fin cuts across the bow.'
 if(e.kind==='maelstrom'&&left<3.15)return 'The water is spinning.'
 if(e.kind==='reef'&&left<3.14)return 'Gulls circle a reef.'
 if(e.kind==='wreck'&&left<3.14)return 'A broken mast in the shallows.'
 if(g.run-g.hurtAt<.7)return g.hp===1?'One more hit will sink us!':'The hull took a hit!'
 if(g.boost>1.04)return 'Clear of its grasp!'
 if(g.t>65)return 'The song is behind us.'
 return g.strait||g.path||'The strait lies ahead.'
}
function hud(){
 set(hearts,'♥'.repeat(g.hp)+'♡'.repeat(3-g.hp))
 const value=percentage(g.d)
 route.style.setProperty('--sailed',value.toFixed(2)+'%')
 const whole=Math.floor(value)
 if(g.pct!==whole){
    g.pct=whole;route.setAttribute('aria-valuenow',String(whole))
 }
 if(scene==='play'||scene==='departure'){
   const e=g.events.find(o=>!o.done)
   routes(e)
   // Warn while the previous singer trails off, before the next swell
   // hides the hazard. Never obscure a fork or an incoming attack.
   const lookout=e?.bank&&eta(g,e)<.42&&g.events.find(o=>o.swell&&!o.done&&eta(g,o)<3.32)
   set(caption,cue(lookout||e))
 }
}
function home(){
 const returning=!!g
 record=run=undefined
 g=voyage(1087)
 g.sail=sail;g.title=true;g.time=0;view.clear();showScene('home');view.draw(g,0)
 preparing=undefined
 if(returning)go.focus({preventScroll:true})
 if(request){
   const title=g
   send({op:'status'}).then(reply=>{
     if(signal.aborted||scene!=='home'||g!==title)return
     if(reply.state==='chest'){
       // A player who left the island can resume a partially opened chest
       // without having the receipt cover the title again.
       if(returning){
         title.pendingChest=reply
         set(alt,'Open Chest');show(alt,true)
       }else restoreChest(reply)
     }else if(reply.state==='cooldown')set(caption,sharedClock(reply))
     else if(reply.error)set(caption,reply.error.code==='LOGIN_REQUIRED'?'Sign in before sailing to earn a chest.':'Practice voyage · Account rewards unavailable.')
   })
 }
}
function restoreChest(reply){
 g.pendingChest=undefined;g.restoredChest=true
 loot.begin(()=>Promise.resolve(reply))
 loot.advance(1.15)
 set(alt,'Back to Title');show(alt,true)
}
const chapters=[
 ['The Ship','Odysseus sets sail for the island beyond the Sirens.'],
 ['The Wax','The crew seal their ears with wax against the deadly song.'],
 ['The Oath','“Tie me to the mast. Whatever I say, keep rowing.”']
]
function storyOpacity(alpha){
 for(const el of [art,heading,label,caption])el.style.opacity=alpha
}
function chapter(page){
 if(page===1){
   unlock()
   if(request)preparing=send({op:'start',course:currentCourse})
   showScene('story')
   alt.focus({preventScroll:true})
 }
 g.page=page;g.pageTime=0
 set(label,'PROLOGUE  ·  '+['I','II','III'][page-1]+' / III')
 set(heading,chapters[page-1][0]);set(caption,chapters[page-1][1])
 storyOpacity(reduce.matches?'1':'0')
 drawings.draw(page,0,reduce.matches)
}
function overture(seconds){
 if(!muted)ensemble?.intro(seconds)
}
async function start(skip=false){
 if(starting||go.disabled)return
 starting=true
 const retry=scene==='lost',fromOath=scene==='story'&&g.page===3&&!skip
 if(scene!=='story')unlock()
 if(request){
   go.disabled=alt.disabled=true
   if(!preparing)set(caption,'Preparing voyage…')
   run=await (preparing||send({op:'start',course:currentCourse}))
   preparing=undefined
   if(signal.aborted)return
   go.disabled=alt.disabled=false
 }
 const verified=run?.state==='playing'
 g=beginVoyage(verified?run.seed:crypto.getRandomValues(new Uint32Array(1))[0],retry,verified?(run.course??1):currentCourse)
 record=run?.state==='playing'?new VoyageLog():undefined
 g.sail=sail
 starting=false;debt=0
 last=performance.now()
 view.clear()
 if(fromOath&&!reduce.matches){
   // Keep the overture playing over the first strokes. The route
   // clock and account replay both start only once the boat is in view.
   scene='departure';castTime=-fadeSeconds
   go.disabled=true
   return
 }
 takeHelm()
}
function takeHelm(){
 go.disabled=false
 article.style.opacity=header.style.opacity=footer.style.opacity=''
 showScene('play');music();view.draw(g,0)
 if(embedded){
   if(!visible||document.hidden)toggle()
   else canvas.focus({preventScroll:true})
 }
}
function departure(dt){
 const outgoing=castTime<0
 castTime+=dt
 overture(3*pageSeconds+fadeSeconds+castTime)
 if(castTime+1e-8>=castSeconds||reduce.matches)return takeHelm()
 if(castTime<0){
   const alpha=String(smooth(-castTime/fadeSeconds))
   article.style.opacity=header.style.opacity=footer.style.opacity=alpha
   return
 }
 if(outgoing){
   showScene('departure')
   if(embedded)canvas.focus({preventScroll:true})
 }
 article.style.opacity=String(smooth(castTime/fadeSeconds))
 header.style.opacity=footer.style.opacity=String(smooth((castTime-castSeconds+.39)/.39))
 view.draw(g,dt,castTime-castSeconds)
}
function toggle(){
 if(scene==='pause'){
   last=performance.now();unlock();showScene('play');music()
 }else if(scene==='play')showScene('pause')
}
go.onclick=()=>{
 if(scene==='pause')toggle()
 else if(scene==='home')chapter(1)
 else if(scene==='won'||scene==='lost')start()
}
alt.onclick=()=>{
 if(scene==='story')start(true)
 else if(scene==='home'&&g.pendingChest)restoreChest(g.pendingChest)
 else home()
}
pause.onclick=()=>{if(scene==='departure')takeHelm();toggle()}
function soundIcon(){
 $('#speaker').setAttribute('d',muted?'M10 6l5 5m0-5-5 5':'M10 5q3 3 0 6m2-8q5 5 0 10')
 sound.title=muted?'Enable sound':'Mute music';sound.setAttribute('aria-label',sound.title)
}
muted=load('mute')==='true';soundIcon()
sound.onclick=()=>{muted=!muted;save('mute',muted);if(muted){ensemble?.stop();silence()}else unlock();soundIcon()}
if(!embedded){
 const scheme=matchMedia('(prefers-color-scheme: light)')
 const followSystem=()=>root.classList.toggle('light',scheme.matches)
 on(scheme,'change',followSystem)
 followSystem()
}
on(reduce,'change',()=>{
 if(scene==='story'){
   storyOpacity('')
   drawings.draw(g.page,g.pageTime,reduce.matches)
 }
})
// A quick tap still moves the oars for one short stroke on slower devices.
let tap=0,strokeEnd=0
function stroke(dir){
 tap=dir;strokeEnd=g.run+.105
}
const keys=embedded?root:window
on(keys,'keydown',e=>{
 if(starting||!visible)return
 if(e.altKey||e.ctrlKey||e.metaKey)return
 if(scene==='departure'){
   if(e.repeat||!(commands[e.code]||['Escape','Space','Enter'].includes(e.code)))return
   e.preventDefault();takeHelm()
   if(!commands[e.code])return
 }
 if(commands[e.code]&&scene==='play'){
    e.preventDefault()
    if(!e.repeat)press(e.code,commands[e.code])
 }else if(e.code==='Escape'&&!e.repeat){
    if(scene==='story')start(true)
    else if(scene==='lost'||(scene==='won'&&!go.disabled)||(scene==='home'&&g.restoredChest))home()
    else toggle()
 }else if((e.code==='Enter'||e.code==='Space')&&!e.repeat&&e.target.tagName!=='BUTTON'&&scene!=='play'){
    e.preventDefault()
    if(scene==='story')alt.click()
    else if(!chest.hidden&&!chest.disabled&&chest.getClientRects().length)chest.click()
    else go.click()
 }
})
on(keys,'keyup',e=>release(e.code))
for(const el of [art,...pads]){
 const point=e=>{
    // Pointer capture keeps reporting the original button on a drag.
    const box=(el===art?art:controls).getBoundingClientRect()
    if(embedded)canvas.focus({preventScroll:true})
    press(e.pointerId,e.clientX<box.left+box.width/2?-1:1)
 }
 el.onpointerdown=e=>{
   if(scene==='departure'&&castTime>=0&&e.button===0)takeHelm()
   if(scene!=='play'||e.button!==0)return
   e.preventDefault();el.setPointerCapture(e.pointerId);point(e)
 }
 el.onpointermove=e=>{if(held.has(e.pointerId))point(e)}
 el.onpointercancel=el.onlostpointercapture=el.onpointerup=e=>release(e.pointerId)
 if(el!==art)el.onclick=e=>{if(scene==='play'&&e.detail===0)stroke(el.dataset.key==='L'?-1:1)}
}
function blur(){if(scene==='play')toggle()}
on(window,'blur',blur)
function visibilityChanged(){
 last=performance.now()
 if(!visible||document.hidden){
   blur();ensemble?.stop();silence()
 }else if(scene==='story'||scene==='departure')unlock()
}
on(document,'visibilitychange',visibilityChanged)
function tick(dt,axis){
 if(scene==='play'){debt+=dt;dt=0}
 while(debt+1e-10>=tickSeconds&&scene==='play'){
  debt-=tickSeconds
  const helm=axis??(command||(!held.size&&g.run<strokeEnd?tap:0))
  record?.tick(helm)
  const end=step(g,tickSeconds,helm,event)
  if(end){
    dt=Math.max(0,debt);debt=0
    if(end==='lost')breakKeel()
    else{
       showScene('won')
       g.landed=0
       if(!muted)ensemble?.ending()
    }
  }
 }
 if(scene==='sinking'&&dt>0)founder(dt)
 if(scene==='won'&&dt>0){g.landed+=dt;loot.advance(dt)}
}
function frame(now){
 raf=requestAnimationFrame(frame)
 if(document.hidden||!visible||frozen||starting)return
 const dt=clamp((now-last)/1000,0,.08);last=now
 if(scene==='departure')departure(dt)
 else if(scene==='story'){
    g.pageTime+=dt
    overture((g.page-1)*pageSeconds+g.pageTime)
    if(!reduce.matches){
      g.time+=dt
      const fadeOut=g.page===3?1:(pageSeconds-g.pageTime)/fadeSeconds
      storyOpacity(String(smooth(Math.min(g.pageTime/fadeSeconds,fadeOut))))
      drawings.draw(g.page,g.pageTime,false)
    }
    if(g.pageTime+1e-8>=pageSeconds){
      if(g.page<3)chapter(g.page+1)
      else start()
    }
 }else if(scene==='home'){
    loot.advance(dt)
    if(!reduce.matches){g.time+=dt;view.draw(g,dt)}
 }else if(scene==='play'||scene==='won'||scene==='sinking'){
    tick(dt);hud();music();view.draw(g,dt)
 }
}
function paint(){
 if(scene==='departure')return departure(0)
 if(scene==='story')return drawings.draw(g.page,g.pageTime,reduce.matches)
 view.draw(g,0);if(scene!=='home')hud()
}
function init(){
 try{
  view=world(canvas,overlay)
  home()
 }catch(err){
  console.error(err);show(menu,false)
  set(caption,'Please enable WebGL 2 and reload the game.')
  go.onclick=null;return
 }
 observer=new ResizeObserver(paint);observer.observe(art)
 on(canvas,'webglcontextlost',blur)
 on(canvas,'webglcontextrestored',paint)
 raf=requestAnimationFrame(frame)
}
init()
inspect?.({state:()=>g,scene:()=>scene,freeze:()=>frozen=true,start,tick,paint,hud})
return {
 setLight(value){
   root.classList.toggle('light',value)
   loot.setDark(!value)
 },
 visible(value){
    if(visible===value)return
    visible=value;visibilityChanged()
    if(value&&view)paint()
 },
 dispose(){
    controller.abort();loot.reset();drawings.dispose()
    cancelAnimationFrame(raf)
    observer?.disconnect()
    ensemble?.dispose()
    ac?.close().catch(()=>{})
    view?.dispose()
 }
}
}
