import type { AppFactoryStorageChange } from '../../shared/app-factory-storage'

// Standard synchronous Web Storage operations in an isolated in-frame mirror.
// Only bounded deltas travel to the account/project store in the outer document.
export function installAppFactoryStorage(
  initial:[string,string][], nonce:string,
  apply:(entries:Record<string,string>,change:AppFactoryStorageChange)=>Record<string,string>
) {
  let entries:Record<string,string>=Object.create(null),revision=0
  for(const [key,value] of initial)entries=apply(entries,{op:'set',key,value})
  function change(delta:AppFactoryStorageChange) {
    entries=apply(entries,delta)
    parent.postMessage({channel:'odyssey:app-storage',nonce,revision:++revision,delta},'*')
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
}
