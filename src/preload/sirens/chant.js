// Odysseus (Ludwig Göransson). A four-note figure binds the opening,
// the rowing rhythm and its much slower, sung answer on the rocks.
import {measure,random,smooth,leadIn} from './course.js'
const figure=[68,62,67,60]
const chords={
 c:[36,48,55,60,63],a:[32,48,56,60,63],f:[41,48,56,60,65],
 e:[39,51,55,58,63],b:[34,50,53,58,62],g:[31,50,55,59,62]
}
const changes=['ccaaefbgcc','caffebcgabgc','caebfccgaefbgc','cacabefbgagc']
const tau=2*Math.PI,rate=24000
function edge(t,d){
 if(t<d)return -((t/d-1)**2)
 if(t>1-d)return ((t-1)/d+1)**2
 return 0
}
// A pair of short 8-bit wavetables for each sung pitch. Timbre travels
// from a rounded vowel to an open one, keeping formants at fixed frequencies.
const voices=new Map()
function vowels(midi){
 if(voices.has(midi))return voices.get(midi)
 const hz=440*2**((midi-69)/12)
 const pair=[[396,814,2340],[810,1280,2630]].map(([a,b,c])=>{
   const wave=new Float32Array(256)
   for(let n=1;n<=Math.min(44,Math.floor(7200/hz));n++){
     const f=n*hz
     const peak=(m,w)=>1/(1+((f-m)/w)**2)
     const strength=(.1/n+.85*peak(a,101)+.50*peak(b,126)+.21*peak(c,165))/n**.27
     for(let i=0;i<256;i++)wave[i]+=strength*Math.sin(tau*n*i/256+n*.34)
   }
   const k=118/Math.max(...wave.map(Math.abs))
   return wave.map(x=>Math.round(k*x)/118)
 })
 voices.set(midi,pair);return pair
}

// Pulse width, vibrato and a pair of moving formants give each vowel a
// distinct articulation. Plucked strings use shorter, inharmonic attacks.
function staff(ctx,length,seed){
 const audio=ctx.createBuffer(2,Math.ceil(length*rate),rate)
 const L=audio.getChannelData(0),R=audio.getChannelData(1)
 const rng=random(seed)
 function play(kind,start,note,len,gain,pan=0,bend=0){
   const first=Math.round(start*rate),count=Math.min(L.length-first,Math.ceil(len*rate))
   const left=gain*Math.sqrt((1-pan)*.5),right=gain*Math.sqrt((1+pan)*.5)
   const vowelPair=kind==='aria'?vowels(note):null
   const vox=!!vowelPair||kind==='siren'||kind==='chorus',bass=kind==='bass',pad=kind==='bow',pluck=kind==='lyre'
   const drum=kind==='kick'||kind==='tom',noise=kind==='foam'||kind==='snare'||kind==='hat'
   const attack=rate*(vowelPair?.045:pad?.085:vox?.013:drum?.001:.0035)
   const release=Math.min(.4*count,rate*(vowelPair?.122:pad?.19:vox?.059:.019))
   const freq=440*2**((note-69)/12)/rate,flute=kind==='pipe'
   let phase=0,body=0,silk=0,air=0
   for(let j=0;j<count;j++){
     const t=j/rate,f=j/count
     let dy=freq,v,env=Math.min(1,j/attack,(count-j)/release)
     if(noise){
       const white=rng()*2-1
       body+=.154*(white-body)
       const high=white-body
       if(kind==='foam')v=(body*.7+.12*high)*Math.sin(Math.PI*f)**2
       else if(kind==='hat')v=high*Math.exp(-6*f)
       else v=(high*.56+body*.62+.42*Math.sin(tau*(191*t+1.33*Math.sin(12*t))))*Math.exp(-4.1*f)
     }else{
       if(drum)dy*=1+(kind==='kick'?2.9:1.08)*Math.exp(-t*40)
       else if(vox||flute||pad)dy*=2**((bend*Math.exp(-29*t)+.14*Math.min(1,6*t)*Math.sin(tau*(5.47*t+note*.13)))/12)
       phase+=dy
       const a=phase%1,rad=phase*tau
       if(drum){
         v=(Math.sin(rad)+.24*Math.sin(rad*2.07)+.18*(rng()-.5)*Math.exp(-t*67))*Math.exp(-4.55*f)
       }else if(vowelPair){
         const w=.5-.49*Math.cos(4.84*f+.37)
         const k=Math.floor(256*a)
         v=.97*((1-w)*vowelPair[0][k]+w*vowelPair[1][k])+.21*Math.sin(rad)
         env*=.86+.14*Math.sin(Math.PI*f)
       }else if(bass){
         v=(.84*(4*Math.abs(a-.5)-1)+.28*Math.cos(rad*2))*Math.exp(-f)
       }else if(pluck){
         v=(Math.sin(rad)+.51*Math.sin(rad*2.004)*Math.exp(-t*7)+.38*Math.sin(rad*3.002)*Math.exp(-t*12)+.14*Math.sin(rad*5)*Math.exp(-t*27))*Math.exp(-3.25*f)
       }else if(flute){
         v=.83*Math.sin(rad)+.14*Math.sin(rad*3)+.085*Math.sin(rad*2)
       }else if(pad){
         v=.41*Math.sin(rad)+.35*Math.sin(rad*1.006)+.19*Math.sin(rad*2.005)+.07*(2*a-1)
       }else{
         const duty=vox?.29+.075*Math.sin(6*t+note):.19
         const bit=(a<duty?1:-1)+1-2*duty+edge(a,dy)-edge((a+1-duty)%1,dy)
         if(vox){
           const vowel=.48+.35*Math.sin(note*2.12+f*3.3)
           const voice=.52*Math.sin(rad)+.23*Math.sin(rad*2)+.18*vowel*Math.sin(rad*3)+.12*(1-vowel)*Math.sin(rad*5)
           v=kind==='siren'?.34*bit+.82*voice+.073*Math.sin(.5*rad):voice+.09*bit
           env*=.79+.21*Math.exp(-t*10)
         }else if(kind==='horn'){
           const swell=Math.min(1,t/.024)*(.74+.26*Math.sin(Math.PI*f))
           v=(.5*bit+.54*Math.sin(rad)+.15*Math.sin(rad*.5))*swell
         }else v=bit*Math.exp(-3.7*f)
       }
     }
     if(!noise){
       air+=.63*(Math.round(v*86)/96-air)
       silk+=.72*(air-silk)
       v=silk
     }
     L[first+j]+=left*v*env
     R[first+j]+=right*v*env
   }
 }
 return {audio,play}
}
// A single 11.2-second prelude spans all three illustrations and the
// pullback. Its downbeats are independent of page changes.
function prelude(put,bar){
 const c=chords['ccag'[bar]]
 const answer=[[68,62,67,60],[68,62,67,60],[72,67,68,63],[62,67,65,59]][bar]
 put('bow',0,36,4.46,.16)
 for(const i of [1,2,4])put('bow',.03*i,c[i],4.29,.068+.012*bar,i===1?-.46:.42)
 for(const [j,n] of answer.entries()){
   put('lyre',j,n,1.61,.21,-.21)
   put('lyre',j+.36,n+12,.96,.067,.45)
   put('pipe',j+.02,n,.96,.083+.017*bar,.13)
   if(bar)put('spark',j+.5,c[1+j%3],.63,.072,-.46)
 }
 if(bar>=2){
   put('horn',0,c[2]-12,3.82,.13,-.27)
   for(const t of bar===2?[0,2.5]:[0,1.5,2,2.75,3,3.5,3.75])
     put('tom',t,39+bar,.86,.13+.018*t,.21)
 }
 put('foam',.06,0,4.4,.12+.052*bar,-.26)
}
function song(put,bar,c){
 // The singer sustains a pair of notes across four strokes. No drums
 // or transient cues on this stem. The wind carries it across the bow.
 const line=bar%4<2?figure:[72,70,68,67]
 put('bow',0,c[1],4.95,.105,-.4)
 put('bow',0,c[3],4.83,.069,.56)
 for(let i=0;i<2;i++){
   const n=line[bar%2*2+i]
   put('aria',2*i,n,2.43,.267,0,i?-.42:-.83)
   put('chorus',2*i+.09,n-12,2.38,.069,.33)
   put('lyre',2*i+.52,c[i+2],2.31,.085,-.46)
   put('lyre',2*i+1.41,n+12,1.39,.05,.5)
 }
}
function crossing(put,section,bar,c){
 const level=Math.max(0,section),turn=bar%4===3
 const lead=section<0||bar%4<2?figure:[
   [72,70,67,63],[75,72,70,67],[67,70,72,75],[79,75,72,70]
 ][level]
 const reply=[67,65,63,62,60,58,55,60]
 const root=c[0]
 put('bow',0,c[2],4.55,.13,-.47)
 put('bow',0,c[1],4.55,.14,.39)
 // Antiphonal pulse leads over a triangle pedal. Leave space on the
 // second pass for the lower brass to take up the figure.
 for(let j=0;j<4;j++){
   const n=turn?reply[j*2]:lead[j]
   const octave=bar%4===1?-12:0
   put('horn',j,n+octave,turn?.53:.96,.205,-.14)
   put('pipe',j+.035,n,turn?.51:.94,.123,.17)
   if(turn)put('horn',j+.5,reply[j*2+1],.48,.17,.18)
   else put('lyre',j+.405,n+12,1.24,.103,.55)
   if(level>=1&&bar%2===0)put('spark',j+.5,n+12,.43,.078,-.41)
 }
 const pulse=level<2?[0,1.5,2,3.5]:[0,.75,1.5,2,2.75,3.5]
 for(const t of pulse){
   put('bass',t,root,t%1===0?.98:.54,.275)
   put('horn',t,root+12,.42,.112,.25)
 }
 for(let j=0;j<8;j++){
   const n=c[[1,2,3,4,2,3,4,3][j]]
   put('lyre',.5*j,n,.98,.118,j%2?.59:-.59)
   if(level>1)put('spark',.5*j+.25,n+12,.32,.054,j%2?-.54:.54)
   if(j%2||level>=1)put('hat',.5*j,0,.39,j%2?.066:.038,j%2?.56:-.43)
 }
 for(const t of level<2?[0,1.5,2.5]:[0,1.5,2,3.25])
   put('kick',t,33,.89,t===0?.445:.363)
 for(const t of [1,3]){
   put('snare',t,0,.77,.201)
   put('tom',t+.022,45,.72,.198,-.21)
 }
 if(turn||level===3){
   for(let j=0;j<4;j++)put('tom',3+.25*j,49-3*j,.66,.132+.019*j,.57-.36*j)
   put('foam',2.25,0,2.46,.29,-.34)
 }
 put('foam',0,0,3.96,bar%2?.175:.248,.35)
}
// Both layers share the exact same bar grid. The gameplay clock can
// surge ahead of the music without a change of pitch or a late cue.
export function compose(ctx,section,q,bar,soft=false){
 const {audio,play}=staff(ctx,4*q+.34,1711+section*137+bar)
 const gain=soft?1:section===-2?1.16:1.48
 const put=(k,t,n,d,v,p,b)=>play(k,t*q,n,d*q,v*gain,p,b)
 if(section===-2)prelude(put,bar)
 else{
   const progression=changes[section]||'cc'
   const c=chords[progression[bar%progression.length]]
   if(soft)song(put,bar,c)
   else crossing(put,section,bar,c)
 }
 return audio
}

// Schedule overlapping measures on the audio clock. A stall, tab change, or
// pause seeks into the correct measure and never piles missed notes together.
export function orchestra(ctx,bus,makeWorker){
 let origin=null,part=null,last=null,pull=null
 const drums=ctx.createGain(),singers=ctx.createGain(),position=ctx.createStereoPanner()
 drums.connect(bus);singers.connect(position);position.connect(bus)
 singers.gain.value=0
 const active=new Set(),cache=new Map()
 let worker
 const pending=new Set()
 function save(id,buffer){
   if(cache.size>=32)cache.delete(cache.keys().next().value)
   cache.set(id,buffer);pending.delete(id)
 }
 function disable(){
   worker?.terminate();worker=null;pending.clear()
 }
 try{
   worker=makeWorker()
   worker.onerror=disable
   worker.onmessage=({data:{id,left,right}})=>{
     const buf=ctx.createBuffer(2,left.length,rate)
     buf.copyToChannel(left,0);buf.copyToChannel(right,1);save(id,buf)
   }
 }catch{disable()}
 function stop(){
   for(const pair of active){
     pair.volume.gain.cancelScheduledValues(ctx.currentTime)
     pair.volume.gain.setTargetAtTime(0,ctx.currentTime,.02)
     pair.src.stop(ctx.currentTime+.11)
   }
   active.clear();origin=null;last=null;pull=null
 }
 function emit(buffer,at,offset=0,destination=bus){
   const src=ctx.createBufferSource(),volume=ctx.createGain(),pair={src,volume}
   active.add(pair);src.buffer=buffer;src.connect(volume);volume.connect(destination)
   volume.gain.value=0;volume.gain.setTargetAtTime(1,at,.009)
   src.onended=()=>{src.disconnect();volume.disconnect();active.delete(pair)}
   src.start(at,offset)
 }
 function buffer(params,near){
   const id=params.join('/')
   if(!cache.has(id)){
     if(worker){
       if(!pending.has(id)){pending.add(id);worker.postMessage({id,params})}
     }else if(near)save(id,compose(ctx,...params))
   }
   return cache.get(id)
 }
 function schedule(t,game,pace=1){
   const now=ctx.currentTime
   if(origin===null||part!==game||Math.abs(now-origin-t)>.12){
     stop();part=game;origin=now-t
   }
   if(game&&pull!==game.pull){
     pull=game.pull
     const sung=smooth(Math.min(1,Math.abs(pull)*1.17))
     drums.gain.setTargetAtTime(1-sung,now,.036)
     singers.gain.setTargetAtTime(sung,now,.036)
     position.pan.setTargetAtTime(.52*pull,now,.05)
   }
   for(const ahead of [0,.17,.9,1.47,2.19,3.24]){
     const clock=(t+ahead)*pace
     if(!game&&clock>=11.2)continue
     const introBar=Math.floor(clock/2.8)
     const m=game?measure(clock):{section:-2,q:.7,bar:introBar,at:introBar*2.8}
     const at=m.at/pace,near=ahead<=.17
     if(last!==null&&at<=last+.001)continue
     const params=[m.section,m.q/pace,m.bar]
     const main=buffer(params,near)
     const soft=game&&buffer([...params,true],near)
     if(!near||!main||(game&&!soft))continue
     const start=Math.max(origin+at,ctx.currentTime),offset=start-origin-at
     emit(main,start,Math.max(0,offset),game?drums:bus)
     if(soft)emit(soft,start,Math.max(0,offset),singers)
     last=at
   }
 }
 function intro(seconds){schedule(seconds,null)}
 function update(g){
   const pace=g.brisk?1.44:1
   schedule(g.brisk?g.played-(g.retry?0:leadIn/pace):g.run,g,pace)
 }
 function ending(){
   const {audio,play}=staff(ctx,2.92,27)
   const third=64
   for(const [j,n] of [36,48,55,third,72].entries()){
     play('bow',j*.031,n,2.32,.097,.24*(j-2))
     play('lyre',.33+j*.119,n,1.75,.164,.25*(2-j))
   }
   for(const [t,n] of [[0,72],[.43,67],[.89,third],[1.25,60]]){
     play('pipe',t,n,t>1?1.19:.49,.124)
     play('lyre',t,n+12,.88,.091,-.29)
   }
   play('foam',.22,0,2.7,.22,.26)
   emit(audio,ctx.currentTime)
 }
 return {stop,intro,update,ending,dispose(){stop();disable();cache.clear();drums.disconnect();singers.disconnect();position.disconnect()}}
}
