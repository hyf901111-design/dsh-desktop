// Serialized into each sandbox. The trusted parent serves a fixed bundled library on demand.
export function createPreviewLibraries(post:Window['postMessage'],getNonce:()=>string) {
  let loaded:Promise<unknown>|undefined
  function load(id:string):Promise<unknown> {
    if(id!=='three')return Promise.reject(Error('此离线预览库不可用。'))
    if(loaded)return loaded
    loaded=new Promise((resolve,reject)=>{
      const {port1,port2}=new MessageChannel()
      const timeout=setTimeout(()=>{port1.close();reject(Error('本地预览库读取超时。'))},30000)
      port1.onmessage=event=>{
        clearTimeout(timeout)
        port1.close()
        const {source,error}=event.data??{}
        if(typeof source!=='string'){reject(Error(typeof error==='string'?error:'本地预览库无法读取。'));return}
        const script=document.createElement('script') as HTMLScriptElement & {odysseyLibrary?:(library:unknown)=>void}
        let initialized=false
        script.odysseyLibrary=library=>{initialized=true;resolve(library)}
        script.textContent=source
        try{
          document.head.appendChild(script)
          if(!initialized)reject(Error('本地预览库初始化失败。'))
        }catch(error){reject(error)}
        finally{script.remove();delete script.odysseyLibrary}
      }
      post({channel:'odyssey:app-library-read',nonce:getNonce(),id},'*',[port2])
    }).catch(error=>{loaded=undefined;throw error})
    return loaded
  }
  return Object.freeze({load})
}
