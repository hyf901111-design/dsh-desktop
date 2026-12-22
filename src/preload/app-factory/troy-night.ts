import type { TroyReply, TroyService } from '../../shared/troy-night'
import { captureComposerMicrophone } from '../composer-microphone'

// Serialized into the sandbox like the other built-in frame bootstraps. No
// imports inside this function. Each reply has its own private message port.
export function installTroyFrame(nonce:string) {
  type Events = {
    scope:()=>unknown; meter:(n:number)=>void; status:(s:string)=>void
    result:(s:string,scope:unknown)=>void; fail:(s:string)=>void; notice:(s:string)=>void
  }
  const open=(kind:string,body?:string)=>{
    const {port1,port2}=new MessageChannel()
    parent.postMessage({channel:'odyssey:troy-night',nonce,kind,body},'*',[port2])
    return port1
  }
  function request(url:string,init:RequestInit):Promise<Response>{
    return new Promise((resolve,reject)=>{
      if((url!=='/command'&&url!=='/tts')||init.method!=='POST'||typeof init.body!=='string'||init.body.length>49152) {
        reject(Error('无效军令'))
        return
      }
      init.signal?.throwIfAborted()
      const port=open(url==='/tts'?'line':'text',init.body)
      const clean=()=>{init.signal?.removeEventListener('abort',stop);port.close()}
      const stop=()=>{
        port.postMessage('cancel')
        clean()
        reject(new DOMException('Cancelled','AbortError'))
      }
      init.signal?.addEventListener('abort',stop,{once:true})
      port.onmessage=({data}:MessageEvent<TroyReply>)=>{
        clean()
        const body=typeof data.body==='string'?data.body:data.body?new Uint8Array(data.body):null
        resolve(new Response(body,{status:data.status}))
      }
    })
  }
  function listen(held:boolean,events:Events,ready:(stop:()=>void)=>void) {
    const port=open(held?'hold':'continuous')
    const scopes=new Map<number,unknown>()
    port.onmessage=({data:e})=>{
      switch(e.kind){
        case 'ready': ready(()=>port.postMessage('finish'));events.status('听令中');break
        case 'meter': events.meter(e.level);break
        case 'speaking': scopes.set(e.index,events.scope());events.status('正在听');break
        case 'status': events.status(e.label);break
        case 'notice': scopes.delete(e.index);events.notice(e.label);break
        case 'result':
          events.result(e.line,scopes.get(e.index)??events.scope())
          scopes.delete(e.index)
          break
        case 'error': events.fail(e.label);break
      }
    }
    return ()=>{port.postMessage('cancel');port.close();scopes.clear()}
  }
  Object.defineProperty(globalThis,'troyNight',{value:Object.freeze({request,listen})})
  document.documentElement.setAttribute('data-cloud','')
}

export function mountTroyService(frame:HTMLIFrameElement,invoke:TroyService){
  const doc=frame.ownerDocument, win=doc.defaultView!
  const jobs=new Set<string>()
  const uuid=()=>win.crypto.randomUUID()
  const cancel=(id:string)=>{
    if(jobs.delete(id))void invoke({kind:'cancel',id}).catch(()=>{})
  }
  let stopMic:((error?:string)=>void)|undefined
  const hidden=()=>doc.hidden||!frame.isConnected||!frame.getClientRects().length
  const check=()=>{if(hidden())stopMic?.('游戏已切到后台，听令已关闭。')}
  doc.addEventListener('visibilitychange',check)

  function listen(port:MessagePort,held:boolean){
    const reject=(label:string)=>{port.postMessage({kind:'error',label});port.close()}
    if(hidden()||doc.activeElement!==frame||!win.navigator.userActivation.isActive||!doc.hasFocus()){
      reject('请在游戏里点击语音，或按住 T 开启麦克风。')
      return
    }
    if(stopMic){reject('麦克风已在使用。');return}
    const abort=new AbortController(),lease=uuid()
    let capture:Awaited<ReturnType<typeof captureComposerMicrophone>>|undefined
    let audioJob:string|undefined
    let finished=false,leased=false
    function release(){
      if(!leased)return
      leased=false
      void invoke({kind:'release',id:lease}).catch(()=>{})
    }
    let chunks:Uint8Array[]=[],index=0,loud=0,quiet=0,noise=.002,meter=0
    const queue:{pcm:Uint8Array;index:number}[]=[]
    const stop=stopMic=(error?:string)=>{
      if(abort.signal.aborted)return
      if(error)port.postMessage({kind:'error',label:error})
      abort.abort()
      chunks=[];queue.length=0
      if(audioJob)cancel(audioJob)
      release()
      stopMic=undefined
      port.close()
    }
    async function drain(){
      if(audioJob||abort.signal.aborted)return
      while(queue.length&&!abort.signal.aborted){
        const job=queue.shift()!
        const id=audioJob=uuid()
        jobs.add(id)
        port.postMessage({kind:'status',label:'识别中'})
        try{
          const reply=await invoke({kind:'listen',id,pcm:job.pcm})
          if(abort.signal.aborted)return
          if(reply.status!==200||typeof reply.body!=='string')throw Error()
          const line=JSON.parse(reply.body).text
          if(typeof line!=='string')throw Error()
          port.postMessage({kind:'result',line,index:job.index})
        }catch{
          if(held){stop('本次语音识别未完成，请重试。');return}
          port.postMessage({kind:'notice',index:job.index,label:'本句转写没有完成，仍在听令。'})
        }finally{jobs.delete(id);audioJob=undefined}
      }
      if(!held&&!abort.signal.aborted)port.postMessage({kind:'status',label:'听令中'})
    }
    function flush(){
      const length=chunks.reduce((n,c)=>n+c.length,0)
      if((held||loud>=3)&&length>0){
        if(queue.length>=4)port.postMessage({kind:'notice',index,label:'前几句还在识别，请稍后重复这句。'})
        else{
          const pcm=new Uint8Array(length)
          let offset=0
          for(const c of chunks){pcm.set(c,offset);offset+=c.length}
          queue.push({index,pcm})
          void drain()
        }
        index++
      }else if(held)stop('没有收到声音，请重试。')
      chunks=[];loud=quiet=0
    }
    // 512 samples per chunk, 256 ms of pre-roll and 576 ms of quiet.
    function onAudio(bytes:Uint8Array,peak:number){
      if(abort.signal.aborted)return
      check()
      if(abort.signal.aborted)return
      const samples=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
      let power=0
      for(let i=0;i<bytes.length;i+=2)power+=Math.pow(samples.getInt16(i,true)/32768,2)
      const rms=Math.sqrt(power/(bytes.length/2))
      meter=Math.max(meter*.73,Math.min(1,Math.max(0,(20*Math.log10(peak+.00001)+59)/53)))
      port.postMessage({kind:'meter',level:meter})
      chunks.push(bytes)
      if(rms>Math.max(.008,noise*3)){
        quiet=0
        if(++loud===3)port.postMessage({kind:'speaking',index})
      }else{
        quiet++
        if(!loud)noise=noise*.96+rms*.04
      }
      if(held){
        if(chunks.length>=367)stop('单条指令过长，请分句重试。')
        return
      }
      if(!loud&&chunks.length>8)chunks.shift()
      if(quiet>=18&&loud||chunks.length>=300)flush()
    }
    port.onmessage=({data})=>{
      if(data==='cancel')stop()
      else if(data==='finish'&&held&&capture&&!finished){
        finished=true
        capture.stop(true)
        flush()
      }
    }
    void (async()=>{
      try{
        const grant=await invoke({kind:'lease',id:lease})
        leased=grant.status===200
        if(!leased||hidden())throw Error()
        abort.signal.throwIfAborted()
        capture=await captureComposerMicrophone(abort.signal,onAudio,()=>stop('麦克风已断开。'),512)
        if(!abort.signal.aborted)port.postMessage({kind:'ready'})
      }catch{stop('无法开启麦克风，请检查麦克风权限。')}
      finally{release()}
    })()
  }
  return {
    receive(port:MessagePort,kind:unknown,body:unknown){
      if(kind==='hold'||kind==='continuous'){listen(port,kind==='hold');return}
      if(hidden()||jobs.size>=8||(kind!=='text'&&kind!=='line')||typeof body!=='string'||body.length>49152){
        port.postMessage({status:400});port.close();return
      }
      const id=uuid()
      jobs.add(id)
      port.onmessage=()=>{cancel(id);port.close()}
      void invoke({kind,id,body}).then(reply=>{
        if(jobs.has(id))port.postMessage(reply)
      }).catch(()=>port.postMessage({status:503})).finally(()=>{jobs.delete(id);port.close()})
    },
    dispose(){
      doc.removeEventListener('visibilitychange',check)
      stopMic?.()
      for(const id of jobs)cancel(id)
    }
  }
}
