import {range,smooth} from './course.js'

// The helm can recover before the last note dies away. Measure from
// the actual keel to the singer so steering past her changes the mix.
export function voiceAt(g,e){
 const ahead=range(g,e),across=e.x-g.x
 const distance=Math.hypot(across,ahead)
 const gain=(1-smooth(distance/(ahead<0?39:46)))*(1-.29*smooth(Math.abs(across)/14))
 // Distant calls converge towards the bow. Soften the turn at abeam.
 const pan=.86*across/Math.hypot(across,.31*ahead,1.65)
 const cutoff=1250+6300*gain*(1-.69*smooth(-ahead/18))
 return {gain,pan,cutoff}
}

// Three eight-second, wordless phrases with baked-in stereo reflections.
// CC0 vocals by maurolupo, arranged from "Aaahh" and "Ahohe":
// https://freesound.org/people/maurolupo/sounds/211628/
// https://freesound.org/people/maurolupo/sounds/211961/
export function choir(ctx,bus,recording){
 const active=new Map(),began=new WeakMap()
 let buffer
 const bytes=Uint8Array.from(atob(recording.split(',')[1]),c=>c.charCodeAt(0))
 ctx.decodeAudioData(bytes.buffer).then(decoded=>{buffer=decoded}).catch(()=>{
   console.warn('Unable to decode the Sirens. Keeping the instrumental score.')
 })
 function start(e,now,offset,pan,cutoff){
   const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
   const position=ctx.createStereoPanner(),level=ctx.createGain()
   src.buffer=buffer;src.loop=true
   filter.type='lowpass';filter.Q.value=-3
   filter.frequency.value=cutoff;position.pan.value=pan;level.gain.value=0
   src.connect(filter).connect(position).connect(level).connect(bus)
   src.onended=()=>{
     src.disconnect();filter.disconnect();position.disconnect();level.disconnect()
   }
   src.start(now,offset%buffer.duration)
   const voice={src,filter,position,level}
   active.set(e,voice)
   return voice
 }
 function release(e,now){
   const voice=active.get(e)
   if(!voice)return
   voice.level.gain.setTargetAtTime(0,now,.026)
   voice.src.stop(now+.15)
   active.delete(e)
 }
 function stop(){
   for(const e of active.keys())release(e,ctx.currentTime)
 }
 function update(g,now){
   if(!buffer)return 0
   let power=0,index=0
   for(const e of g.events){
     if(e.kind!=='song')continue
     const cue=((index+++(g.seed>>>0))%3)*8
     const {gain,pan,cutoff}=voiceAt(g,e)
     if(gain<.0001){release(e,now);continue}
     // Game time freezes while paused. Each bank keeps its own phrase
     // when the tab returns or a second voice enters over a fading one.
     if(!began.has(e))began.set(e,g.played)
     const voice=active.get(e)??start(e,now,cue+g.played-began.get(e),pan,cutoff)
     voice.position.pan.setTargetAtTime(pan,now,.047)
     voice.filter.frequency.setTargetAtTime(cutoff,now,.078)
     voice.level.gain.setTargetAtTime(.79*gain,now,.065)
     power+=gain*gain
   }
   return Math.sqrt(power)
 }
 return {update,stop}
}
