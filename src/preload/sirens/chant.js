// The nine-note refrain is from Suffering.
// All other lines, responses, and the overture are written for the voyage.
import {measure,random,duration,smooth,leadIn} from './course.js'
const chords={
 f:[41,53,56,60,65,68],d:[37,53,56,61,65,68],a:[32,51,56,60,63,68],
 e:[39,51,55,58,63,67],b:[34,53,58,61,65,70],c:[36,52,55,58,64,67],
 g:[31,53,55,58,62,67],s:[36,53,55,60,65,67],F:[41,53,57,60,65,69]
}
const changes=['fdaebdfdcc','fbdeafgbdcsc','fdefbdcsfadcsc','fdbcfdesbdcF']
// Rows use eighth-note positions.
// Longer notes leave room for the second voice and the sound of the sea.
const tune={
 A:[[0,72,1],[1,70,2],[3,68,2],[5,67,2],[7,68,1]],
 B:[[0,63,1],[1,68,2],[3,67,2],[5,65,3]],
 C:[[1,65,1],[2,68,2],[4,72,2],[6,75,1],[7,72,1]],
 D:[[0,70,3],[4,67,1],[5,63,1],[6,65,2]],
 E:[[0,65,2],[2,68,1],[3,70,2],[5,73,2],[7,72,1]],
 G:[[0,68,3],[3,65,1],[5,61,1],[6,60,2]],
 H:[[0,60,1],[2,65,2],[4,68,3],[7,70,1]],
 I:[[0,72,5],[6,67,1],[7,68,1]],
 J:[[0,67,1],[1,65,1],[2,64,4],[7,60,1]],
 K:[[0,77,3],[3,75,1],[4,72,1],[5,68,1],[6,65,2]],
 L:[[0,70,1],[1,73,2],[3,70,1],[4,68,2],[7,65,1]],
 M:[[0,68,1],[1,72,1],[2,75,2],[4,77,3],[7,75,1]],
 N:[[0,72,2],[2,70,1],[3,68,1],[4,65,3]],
 O:[[0,63,2],[2,67,2],[4,70,3],[7,67,1]],
 P:[[0,72,1],[1,75,1],[2,77,2],[4,80,2],[6,77,2]],
 Q:[[0,76,3],[3,75,1],[4,72,2],[6,67,1],[7,64,1]],
 R:[[0,73,1],[1,72,1],[2,70,1],[3,65,2],[5,68,1],[6,70,2]],
 S:[[0,65,2],[3,60,3],[6,65,1],[7,67,1]],
 T:[[0,64,2],[2,67,1],[3,72,2],[5,76,1],[6,79,2]],
 U:[[0,77,6],[6,72,1],[7,69,1]],
 V:[[0,65,1],[2,65,1],[3,68,1],[4,70,2],[6,72,2]],
 X:[[0,60,6]],Z:[]
}
const lines=['HABOEGRKIJ','VLROMNCEGQXT','ABOKERIJPMNQST','ABELKGMXRJTU']
const answer=['ZZHZZSZZHJ','SHZOZCGZEGZT','HGOZSLXZCGZJZT','SGLZXHCOXSTU']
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
// The pipes take over the melody once the last rock falls astern.
function landfall(put,bar,c,harmonyUp){
 const phrase=[
   [[0,72,1],[1,70,1],[2,68,2.2]], [[0,67,1.5],[1.5,68,.5],[2,65,2]],
   [[0,65,.66],[.75,68,.66],[1.5,70,2.48]], [[0,67,1.9],[2,64,1.1],[3,60,.8]],
   [[0,77,2.66],[3,75,1]], [[0,73,1],[1,72,1],[2,68,2]],
   [[0,70,2.9],[3,67,.96]], [[0,67,.8],[1,65,2.41]],
   [[0,70,.7],[.75,73,.67],[1.5,77,1.46],[3,75,.63]],
   [[0,73,1.5],[1.5,72,.48],[2,68,1.5],[3.5,65,.55]],
   [[0,67,1],[1,72,1.2],[2.5,76,1.6]], [[0,77,4.15]]
 ][bar]
 const bare=bar<2||bar===7
 for(const [t,n,d] of phrase){
    put('pipe',t,n,d+.11,.172,0,-.56)
    put('bow',t+.095,n-12,d+.22,.132,.53,-.19)
    put('lyre',t+.18,n,d,.113,-.66,.31)
 }
 // Suspended fifths split wide, then contract into the centre on the cadence.
 put('bow',0,c[3],4.33,.085,-.72,.29)
 put('bow',.28,c[4],3.88,.096,.52,-.34)
 put('bass',0,c[0],bare?3.74:1.72,.248)
 if(!bare){
   put('bass',2,c[0]+7,1.72,.216)
   for(const t of [0,1.5,2.5,3])put('tom',t,t===0?40:47,.91,t===0?.245:.151,t===3?.4:-.2)
   put('kick',0,33,.94,.256)
   put('snare',2,0,.73,.177)
   for(const [j,k] of [1,3,4,5,3,4,5,4].entries()){
      put('lyre',j/2,c[k],1.65,.139,j%2?.46:-.54)
      if(harmonyUp&&j%2)put('spark',j/2+.23,c[k]+12,.37,.051,-.38)
   }
   if(bar%2===1||bar===10){
     for(let i=0;i<3;i++){
       put('lyre',2+i*.67,c[i+2]-12,.58,.186,i*.27-.45,.33)
       put('tom',2.02+i*.67,48-i*4,.64,.112,.33-i*.3)
     }
   }
 }else{
    put('foam',0,0,3.74,.164,.41)
    if(bar===1)for(let j=0;j<4;j++)put('tom',3+j/4,49-j*4,.6,.103+j*.04,j/3-.6)
 }
 if([2,4,8,11].includes(bar))put('foam',0,0,1.42,.29,-.28)
}

export function compose(ctx,key,q,bar,side,harmonyUp,opening,remaining=5,pace=1){
 const beat=4*q
 const {audio,play}=staff(ctx,beat+.34,171*bar+1173*key)
 const section=opening?0:key
 const harmony=opening?'fb':changes[key]
 const c=chords[harmony[bar%harmony.length]],wind=side||((bar%2)*2-1)*.24
 const put=(k,t,m,l,v,p,b)=>play(k,t*q,m,l*q,v,p,b)
 if(section===3){landfall(put,bar,c,harmonyUp);return audio}
 const flourish=bar%4===3,quiet=opening||key===0&&bar<2||key===2&&bar===6
 const volume=quiet?.64:1
 // Pulsed cello, staggered bowed notes and a lyre moving between the channels.
 const bass=quiet?[[0,0,3.75]]:section===1?[[0,0,1.23],[1.5,7,.41],[2,12,.8],[3.25,7,.69]]:
   section>1?[[0,0,.83],[1,12,.45],[1.5,0,.92],[2.67,7,.26],[3,0,.67],[3.75,12,.22]]:[[0,0,1.9],[2,7,.88],[3,12,.83]]
 for(const [t,n,l] of bass)put('bass',t,c[0]+n,l,.225*volume)
 for(let i=1;i<4;i++)put('bow',(i-1)*.034,c[i],4.32,.066+(quiet?.029:0),.55*(i-2))
 const harp=bar%2?[1,3,4,3,5,4,2,3]:[1,2,3,5,4,3,2,4]
 for(let n=0;n<8;n++){
   if(quiet&&n%2===1&&n!==7)continue
   put('lyre',n*.5,c[harp[n]]+(n===5&&flourish?12:0),1.16,n%4?.081:.112,(n%3-1)*.59)
   if(harmonyUp&&n%2&&n<7)put('spark',n*.5+.25,c[harp[n]]+12,.44,.032,-.58)
 }
 const solo=opening?['H','E'][bar]:lines[key][bar]
 const echo=opening?'Z':answer[key][bar]
 function line(code,part,pitch,offset,gain,panning,perform=play){
    let previous
    for(const [n,m,d] of tune[code]){
      const at=n*.5+offset,f=m+pitch,glide=previous===undefined?-.51:Math.max(-1.18,Math.min(1.18,(previous-f)*.23))
      perform(part,at*q,f,d*.495*q,gain,panning,glide)
      previous=f
    }
 }
 line(solo,'pipe',opening?-12:0,0,opening?.118:side?.055:.162,wind*.42)
 line(solo,'lyre',-12,.043,opening?.048:.11,wind*.55)
 line(echo,'bow',-12,.11,harmonyUp?.138:.083,side?-.32*side:-.46)
 if(side){
   // Render the voices as a separate layer. Fade that layer according
   // to distance from the rock, even if we pass it halfway through a bar.
   const voices=staff(ctx,beat+.34,369+bar)
   line(solo,'aria',0,0,.293,side*.71,voices.play)
   line(solo,'siren',0,.034,.118,side*.51,voices.play)
   line(solo,'chorus',-12,.113,.101,side*.31,voices.play)
   for(const channel of [0,1]){
     const dry=audio.getChannelData(channel),voice=voices.audio.getChannelData(channel)
     for(let i=0;i<voice.length;i++){
       const left=remaining-i/rate*pace
       dry[i]+=voice[i]*smooth((4.26-left)*1.42)*smooth((left-.12)/1.03)
     }
   }
 }
 if(!quiet){
   const beats=section===0?[0,2.5]:section===1?[0,1.5,2.5,3.5]:[0,1.5,2.25,3]
   for(const t of beats)put('kick',t,35,.68,t===0?.202:.133)
   if(section>0){
     for(const t of (section===1?[1,3]:[1,2.75,3.5]))put('snare',t,0,.48,.137,.15)
     for(let i=0;i<8;i++)put('hat',i*.5,0,i%4===3?.34:.16,i%2?.072:.034,i%2?-.4:.4)
     if(section>=2)for(const k of [0,1,2,3])put('tom',k===3?3.55:k*.75,47-k,.66,.129,k%2?.4:-.4)
   }
   if(flourish&&section>0)for(let k=0;k<4;k++)put('tom',3+.25*k,52-3*k,.57,.115,-.5+.32*k)
 }
 if(bar%4===0||quiet)put('foam',0,0,3.58,quiet?.21:.136,.36)
 if(flourish)put('foam',2.61,0,1.84,.19,-.4)
 return audio
}

// Schedule overlapping measures on the audio clock. A stall, tab change, or
// pause seeks into the correct measure and never piles missed notes together.
export function orchestra(ctx,bus,makeWorker){
 let origin=null,part=null,last=null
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
     pair.volume.gain.setTargetAtTime(0,ctx.currentTime,.009)
     pair.src.stop(ctx.currentTime+.043)
   }
   active.clear();origin=null;last=null
 }
 function emit(buffer,at,offset=0,level=1){
   const src=ctx.createBufferSource(),volume=ctx.createGain(),pair={src,volume}
   active.add(pair);src.buffer=buffer;src.connect(volume);volume.connect(bus)
   volume.gain.value=0;volume.gain.setTargetAtTime(level,at,.006)
   src.onended=()=>{src.disconnect();volume.disconnect();active.delete(pair)}
   src.start(at,offset)
 }
 function update(g){
   // Compress note lengths and bar spacing, never the pitch of the voices.
   // Keep the audio clock independent of the little surges on each crest.
   const pace=g.brisk?1.44:1
   const t=g.brisk?g.played-(g.retry?0:leadIn/pace):g.run,now=ctx.currentTime
   if(origin===null||part!==g||Math.abs(now-origin-t)>.12){
     stop();part=g;origin=now-t
   }
   for(const ahead of [0,.17,1.46,2.19,3.24]){
     const clock=(t+ahead)*pace
     if(clock>=duration)continue
     const measureNow=measure(clock)
     const {section,bar}=measureNow,q=measureNow.q/pace,at=measureNow.at/pace
     const opening=section<0
     if(last!==null&&at<=last+.001)continue
     const courseAtBar=g.t+(at-t)*pace
     const singer=!opening&&g.events.find(e=>e.kind==='song'&&e.at>courseAtBar+.12&&e.at<courseAtBar+4.26+4*q*pace)
     const remaining=singer?Math.round((singer.at-courseAtBar)*20)/20:0
     const side=singer?.side||0
     const harmonyUp=section>=2||section===1&&(g.path==='Shark Reef'||bar>=5)||section===0&&bar>=6
     const id=[pace,section,bar,side,+harmonyUp,remaining].join('/')
     if(!cache.has(id)){
       const params=[section,q,bar,side,harmonyUp,opening,remaining,pace]
       if(worker){
         if(!pending.has(id))worker.postMessage({id,params})
         pending.add(id);continue
       }
       if(ahead>.17)continue
       save(id,compose(ctx,...params))
     }
     if(ahead>.17)continue
     const offset=Math.max(0,ctx.currentTime-origin-at)
     emit(cache.get(id),Math.max(origin+at,ctx.currentTime),offset)
     last=at
   }
 }
 function ending(){
   const {audio,play}=staff(ctx,2.92,27)
   const third=69
   for(const [j,n] of [41,53,60,third,72].entries()){
     play('bow',j*.031,n,2.32,.097,.24*(j-2))
     play('lyre',.33+j*.119,n,1.75,.164,.25*(2-j))
   }
   for(const [t,n] of [[0,77],[.43,72],[.89,third],[1.25,65]]){
     play('pipe',t,n,t>1?1.19:.49,.124)
     play('lyre',t,n+12,.88,.091,-.29)
   }
   play('foam',.22,0,2.7,.22,.26)
   emit(audio,ctx.currentTime)
 }
 return {stop,update,ending,dispose(){stop();disable();cache.clear()}}
}
