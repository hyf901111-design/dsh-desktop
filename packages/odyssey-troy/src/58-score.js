// One defense orchestra. The night raid owns its own mixer and speech bus.
// A user gesture opens the device. No audio files, downloads or wall timers.
let audio,orchestra,muted=remember('muted')==='1'
function unlockDefense(){
 if(nightActive||muted||document.hidden||!window.AudioContext)return
 if(!audio){
  audio=new AudioContext()
  orchestra=defenseScore(audio)
 }
 if(audio.state!=='running')audio.resume().catch(()=>{})
}
function quietDefense(){
 orchestra?.stop()
 audio?.suspend().catch(()=>{})
}
function sound(){
 muted=!muted
 if(muted)quietDefense()
 else unlockDefense()
 remember('muted',+muted)
 syncHUD()
}
function sfx(name,where){
 if(!orchestra||muted||nightActive||document.hidden||audio.state!=='running')return
 orchestra.event(name,where)
}
function defenseScore(ctx){
 const time=()=>ctx.currentTime
 function bus(out,level=1){
  const node=ctx.createGain()
  node.gain.value=level
  node.connect(out)
  return node
 }
 const limit=ctx.createDynamicsCompressor()
 limit.threshold.value=-11
 limit.knee.value=6
 limit.ratio.value=5
 limit.attack.value=.003
 limit.release.value=.16
 limit.connect(ctx.destination)
 // Keep the score independent of the random sequence used for gameplay.
 let seed=11931
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
 const samples=noise.getChannelData(0)
 for(let i=0;i<samples.length;i++)samples[i]=2*random()-1
 const wave=partials=>ctx.createPeriodicWave(new Float32Array(partials.length),Float32Array.from(partials))
 const gut=wave([0,1,.48,.27,.21,.08,.052,.057,.021])
 const viol=wave([0,.95,.56,.28,.24,.15,.14,.11,.04,.02])
 const reed=wave([0,1,.16,.23,.06,.029,.01])
 const brass=wave([0,.67,1,.72,.52,.4,.26,.14,.12,.06,.047,.023])
 const hz=n=>440*2**((n-69)/12)
 let section='',master,music,fx,next=0,index=0,previous=-1,round=0
 const cooldown=new Map()
 function stop(){
  if(!master)return
  // Disconnect even if the browser has already frozen its audio clock.
  master.disconnect()
  master=music=fx=null
  section=''
  cooldown.clear()
 }
 function begin(key){
  stop()
  section=key
  master=bus(limit)
  music=bus(master,.81)
  fx=bus(master,.78)
  const tail=ctx.createDelay(.5)
  tail.delayTime.value=G.chapter===0?.192:.126
  music.connect(tail).connect(bus(master,.128))
  next=time()+.015
  index=0;previous=-1;round=0
 }
 function envelope(out,t,v,d,a,hold){
  const node=bus(out,0),g=node.gain
  g.setValueAtTime(0,t)
  g.linearRampToValueAtTime(v,t+a)
  if(hold)g.linearRampToValueAtTime(v*.72,t+d*hold)
  g.exponentialRampToValueAtTime(.00001,t+d)
  return node
 }
 function note(out,t,f,v,d,wave,to=f,a=.005,hold=0){
  const src=ctx.createOscillator()
  if(wave)src.setPeriodicWave(wave)
  src.frequency.setValueAtTime(f,t)
  if(to!==f)src.frequency.exponentialRampToValueAtTime(to,t+Math.min(d*.48,.14))
  src.connect(envelope(out,t,v,d,a,hold))
  src.start(t);src.stop(t+d+.01)
 }
 function rush(out,t,f,to,v,d,q=1,a=.004){
  const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
  src.buffer=noise;src.loop=true
  filter.type='bandpass'
  filter.Q.value=q
  filter.frequency.setValueAtTime(f,t)
  filter.frequency.exponentialRampToValueAtTime(to,t+d*.68)
  src.connect(filter).connect(envelope(out,t,v,d,a))
  src.start(t,random());src.stop(t+d+.01)
 }
 function drum(out,t,f,v){
  note(out,t,f*2.16,v,.54,null,f)
  note(out,t,f*3.48,v*.36,.31,gut,f*1.86)
  rush(out,t,1350,355,v*.75,.147)
 }
 function string(t,n,v){
  const f=hz(n)
  note(music,t,f*1.01,v,1.83,gut,f)
  note(music,t+.006,f*2.005,v*.32,.67)
  rush(music,t,1680,2700,v*.42,.082)
 }
 function wind(out,t,n,v,d,call=false){
  const f=hz(n)
  note(out,t,f*.964,v,d,call?brass:reed,f,.068,.69)
  note(out,t+.009,f*1.009,v*.28,d,call?brass:reed,f*1.004,.094,.63)
  rush(out,t+.005,1540,910,v*.62,d*.84,1.6,.06)
 }
 // The same D-A-F cell is announced by horns at the wall, then answered
 // in descending thirds by a reed across the burning city.
 const wallBass=[38,38,34,36,38,41,36,33,38,36,34,31,34,36,33,38]
 const streetBass=[38,34,36,33,38,31,34,33,38,41,36,31,34,36,33,33]
 const wallCall=[
  [50,57,65],[62,60],[58,53],[55,57,60],
  [],[],[],[52,57],[62,65,69],[67,64],[65,62],[58,55],
  [],[60,55],[57,64],[62]
 ]
 const streetCall=[
  [69,65,62],[65,62],[67,64],[60,57],[],[],[62,58],[57],
  [62,65],[69,72],[67,64,60],[62,58],[65,62],[64,60],[],[57,64]
 ]
 function pulse(t,i){
  const street=G.chapter===finalChapter
  const count=street?6:8,b=i%count,bar=Math.floor(i/count)%16
  const story=G.intro,leaving=G.epilogue
  const danger=!story&&(G.wave>=4||G.lives<8||G.units.some(u=>u.boss))
  const attack=!story&&G.gap<=0
  const dur=leaving?.358:story?(street?.32:.31):street?(danger?.212:.25):(danger?.23:.279)
  const n=(street?streetBass:wallBass)[bar]
  const minor=n===38||n===31||n===33
  const chord=[n+12,n+19,n+(minor?15:16),n+24,n+31]
  if(!b){
   const len=count*dur
   note(music,t,hz(n),.088,len*1.33,viol,hz(n)*.996,.21,.63)
   note(music,t+.03,hz(n+7),.044,len*1.24,viol,hz(n+7)*1.004,.27,.54)
   if(street&&story&&!leaving&&G.sceneTime>12){
    rush(fx,t,470,264,.081,2.67,.88,.38)
    for(let j=0;j<4;j++)rush(fx,t+random()*1.45,2150,740,.059,.108)
   }
  }
  // Let the lyre carry the evacuation, with no marching percussion.
  if(leaving){
   const tune=street?[69,65,62,57,62,65]:[50,57,62,65,62,57,50,45]
   if(b%2===0)string(t,tune[b],.078)
   if(!b)wind(music,t,street?[69,65,62,57,62][bar%5]:[57,62,65][bar%3],.072,dur*count)
   return dur
  }
  const stride=street?3:4
  if(b%stride===0||(attack&&b===count-1&&bar%2)||(danger&&b===2))
   drum(music,t,b?84:56,(b?.106:.18)*(story?.65:attack?1:.49))
  if(attack&&b===stride-1)rush(music,t,2360,1000,.065,.14)
  const run=street?[0,1,2,3,1,2]:[0,1,2,1,3,1,2,1]
  if(!(b%2)||attack&&danger||street&&attack||bar%4===3)
   string(t,chord[run[b]],b?.059:.104)
  if(story&&street&&G.sceneTime>4&&G.sceneTime<10)return dur
  const voice=(street?streetCall:wallCall)[bar]
  const slots=voice.length===3?(street?[0,2,3]:[0,3,4]):[0,stride]
  const j=slots.indexOf(b)
  if(j>=0&&voice[j]!==undefined){
   const beats=(slots[j+1]&&voice[j+1]?slots[j+1]:count)-b
   const call=!street&&(bar<4||danger)
   wind(music,t,voice[j]+(Math.floor(i/(count*16))%2&&bar<4?-12:0),call?.059:.075,dur*beats*1.14,call)
  }
  return dur
 }
 function clang(out,t,f,v){
  rush(out,t,3100,1170,v*1.88,.102)
  for(const [i,ratio] of [1,1.47,2.11,3.22].entries())
   note(out,t+.004,f*ratio,v/(i+1),.58-.06*i,null,f*ratio*.993)
 }
 function signal(out,t,notes,v){
  notes.forEach((n,j)=>wind(out,t+j*.254,n,v,j===notes.length-1?1.2:.36,true))
 }
 // Rate limits belong to the audio clock, including at 3x simulation speed.
 const gap={arrow:.136,stone:.22,bolt:.23,clash:.23,impact:.16,sling:.2,gold:.46,breach:.4,build:.18}
 function event(name,where){
  const key=state()
  if(!key)return
  if(key!==section)begin(key)
  const t=time()+.008
  if((cooldown.get(name)||0)>t)return
  cooldown.set(name,t+(gap[name]||.09))
  let out=fx
  if(where){
   out=ctx.createStereoPanner()
   out.pan.value=clamp((where.x-CAM.x-where.z+CAM.z)/23,-.8,.8)
   out.connect(fx)
  }
  const detune=.9+random()*.2
  switch(name){
   case 'build':
    for(let k=0;k<3;k++)drum(out,t+.082*k,123+18*k,.13)
    clang(out,t+.22,565,.061)
    break
   case 'gold':
    for(let k=0;k<2;k++)note(out,t+k*.06,932+k*312,.037,.24,gut)
    break
   case 'horn':
    signal(out,t,[50,57,62],.128)
    for(let k=0;k<5;k++)rush(out,t+.123+.069*k,3700,670,.109,.46,1.25,.045)
    break
   case 'wave':
    drum(out,t,48,.244);drum(out,t+.19,73,.174)
    signal(out,t+.09,G.chapter===0?[50,57]:[57,53],.089)
    break
   case 'arrow':
    note(out,t,396*detune,.074,.225,gut,154)
    rush(out,t+.026,3570,610,.116,.282,1.53,.03)
    break
   case 'sling':
    drum(out,t,92,.168)
    note(out,t,186,.059,.36,gut,440)
    rush(out,t+.032,620,2340,.149,.494)
    break
   case 'impact':drum(out,t,147*detune,.086);break
   case 'clash':
    drum(out,t,106,.128)
    clang(out,t+.012,739*detune,.05)
    break
   case 'stone':
   case 'breach':
    drum(out,t,46,.26)
    rush(out,t,774,132,.293,.59)
    for(let k=0;k<5;k++)rush(out,t+.06+.068*k,730+random()*2020,340,.111,.167)
    if(name==='breach')signal(out,t+.07,[53,50],.085)
    break
   case 'bolt':
    rush(out,t,4730,374,.26,.328)
    rush(out,t+.037,1350,242,.19,.59)
    note(out,t,270,.093,.39,viol,48)
    break
   case 'fire':
    rush(out,t,354,921,.28,1.74,.72,.21)
    clang(out,t+.19,380,.072)
    break
   case 'won':
   case 'loss':
    drum(out,t,57,.193)
    signal(out,t+.08,name==='won'?[50,57,62,65,69]:[58,57,52,50],.113)
    break
  }
 }
 function state(){
  if(G.cover||nightActive||G.paused||document.hidden||muted)return ''
  if(G.phase!=='play')return G.phase
  if(G.modal)return ''
  return G.chapter+(G.epilogue?'out':G.intro?'in':'play')
 }
 function frame(){
  const key=state()
  if(!key){stop();return}
  if(key!==section)begin(key)
  if(G.phase!=='play')return
  const now=time()
  // A stalled frame or a background tab must never replay a backlog.
  if(next<now-.06)next=now+.01
  while(next<now+.164)next+=pulse(next,index++)
  if(G.intro){
   const q=G.sceneTime
   const run=G.epilogue||(G.chapter===0?q<5.92:q<1.94||q>8.56&&q<19.2)
   const beat=G.epilogue?.279:G.chapter===0?.423:.354
   const cycle=Math.floor(q/beat)
   if(run&&cycle!==round){
    drum(fx,now,109+random()*26,.094)
    rush(fx,now+.037,1820,640,.089,.18)
    if(G.chapter===0&&!G.epilogue&&cycle%3===1)note(fx,now,115,.054,.5,gut,192,.08)
    round=cycle
   }
   if(G.chapter===finalChapter&&!G.epilogue){
    if(previous<4.92&&q>=4.92&&q<5.42)signal(fx,now,[62,57],.06)
    for(const at of [15.41,16.27])if(previous<at&&q>=at&&q<at+.5)clang(fx,now,661*random()+610,.048)
   }
   previous=q
  }
 }
 return {stop,frame,event}
}
