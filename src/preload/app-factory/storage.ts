import type { AppFactoryStorageChange } from '../../shared/app-factory-storage'

// Standard synchronous Web Storage operations in an isolated in-frame mirror.
// Only bounded deltas travel to the account/project store in the outer document.
export function installAppFactoryStorage(
  initial:[string,string][], nonce:string,
  apply:(entries:Record<string,string>,change:AppFactoryStorageChange)=>Record<string,string>,
  shared=false
) {
  let entries:Record<string,string>=Object.create(null),revision=0
  for(const [key,value] of initial)entries=apply(entries,{op:'set',key,value})
  const pending=new Map<number,AppFactoryStorageChange>()
  function change(delta:AppFactoryStorageChange) {
    entries=apply(entries,delta)
    revision++
    if(shared)pending.set(revision,delta)
    parent.postMessage({channel:'odyssey:app-storage',nonce,revision,delta},'*')
  }
  const methods={
    getItem(key:unknown) {return Object.hasOwn(entries,String(key)) ? entries[String(key)] : null},
    setItem(key:unknown,value:unknown) {
      const k=String(key),v=String(value)
      if(entries[k]!==v)change({op:'set',key:k,value:v})
    },
    removeItem(key:unknown) {const k=String(key);if(Object.hasOwn(entries,k))change({op:'remove',key:k})},
    clear() {if(Object.keys(entries).length)change({op:'clear'})},
    key(index:unknown) {return Object.keys(entries)[Number(index)>>>0]??null}
  }
  const storage=new Proxy(Object.create(Storage.prototype),{
    get(_target,key) {
      if (key===Symbol.toStringTag) return 'Storage'
      if (key==='length') return Object.keys(entries).length
      if (typeof key!=='string')return undefined
      if (Object.hasOwn(methods,key)) return methods[key as keyof typeof methods]
      return Object.hasOwn(entries,key)?entries[key]:Reflect.get(Object.prototype,key)
    },
    has:(_target,key)=>typeof key==='string' && (key==='length'||Object.hasOwn(methods,key)||Object.hasOwn(entries,key)),
    set(_target,key,value) {if(typeof key!=='string')return false;methods.setItem(key,value);return true},
    deleteProperty(_target,key) {if(typeof key==='string')methods.removeItem(key);return true},
    ownKeys:()=>Object.keys(entries),
    getOwnPropertyDescriptor:(_target,key)=>typeof key==='string' && Object.hasOwn(entries,key)?
      {value:entries[key],enumerable:true,writable:true,configurable:true}:undefined
  })
  Object.defineProperty(window,'localStorage',{configurable:false,enumerable:true,value:storage})
  if(!shared)return

  // Use a dedicated port. A later navigation of this opaque iframe must not
  // receive the original app's storage values via window.postMessage('*').
  const channel=new MessageChannel()
  let committed=entries
  channel.port1.onmessage=({data}:{data:{ack?:number;ok?:boolean;delta?:AppFactoryStorageChange}})=>{
    const {ack,ok}=data
    const delta=ack ? ok && pending.get(ack) : data.delta
    if(ack)pending.delete(ack)
    if(delta)committed=apply(committed,delta)
    if(ack && delta)return // already applied synchronously by this document
    const before=entries
    entries=committed
    // Rebase in-flight writes on the committed state without echoing them.
    for(const local of pending.values()) {
      try {entries=apply(entries,local)} catch { /* The host will reject over-quota writes. */ }
    }
    if(ack || !delta)return
    const key=delta.op==='clear'?null:delta.key
    const oldValue=key===null?null:before[key]??null
    const newValue=key===null?null:entries[key]??null
    if(key===null?!Object.keys(before).length:oldValue===newValue)return
    const event=new StorageEvent('storage',{key,oldValue,newValue,url:location.href})
    Object.defineProperty(event,'storageArea',{value:storage})
    window.dispatchEvent(event)
  }
  parent.postMessage({channel:'odyssey:app-storage-join',nonce},'*',[channel.port2])
}

const publishedViews=new WeakMap<Document,Map<string,Set<MessagePort>>>()

// Only the trusted host supplies the sharing coordinates. Never join a preview,
// a draft, or a multi-file bundle (which has native origin-scoped storage).
export function joinPublishedStorage(doc:Document, owner:string, projectId:string, port:MessagePort) {
  const key=JSON.stringify([owner,projectId])
  let groups=publishedViews.get(doc)
  if(!groups)publishedViews.set(doc,groups=new Map())
  let group=groups.get(key)
  if(!group)groups.set(key,group=new Set())
  const peers=group
  peers.add(port)
  return {
    saved(ack:number,delta?:AppFactoryStorageChange) {
      for(const peer of peers) {
        if(peer===port)peer.postMessage({ack,ok:!!delta})
        else if(delta)peer.postMessage({delta})
      }
    },
    dispose(){
      port.close()
      peers.delete(port)
      if(!peers.size)groups.delete(key)
    }
  }
}
