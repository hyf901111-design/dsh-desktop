export type AppFactoryStorageChange =
  | {op:'set'; key:string; value:string}
  | {op:'remove'; key:string}
  | {op:'clear'}

export type AppFactoryStorage = {
  initial:Record<string,string>
  apply:(change:AppFactoryStorageChange)=>void|Promise<void>
}

// Serialized into the opaque document as well as used by its owner. Always
// preserve string keys literally, including "__proto__" and "constructor".
export function applyAppFactoryStorageChange(entries:Record<string,string>, change:AppFactoryStorageChange):Record<string,string> {
  const next:Record<string,string> = Object.create(null)
  if (change?.op==='clear') return next
  if (!change || !['set','remove'].includes(change.op) || typeof change.key!=='string' ||
      change.op==='set' && typeof change.value!=='string') throw new TypeError('无效的应用存储更新。')
  const quota=()=>new DOMException('应用本地数据达到容量限制。','QuotaExceededError')
  if (change.key.length>256 && change.op==='set') throw quota()
  let bytes=0,count=0
  function add(key:string,value:string) {
    bytes+=2*(key.length+value.length)
    if (key.length>256 || typeof value!=='string' || bytes>512*1024 || ++count>256) throw quota()
    next[key]=value
  }
  for (const [key,value] of Object.entries(entries)) {
    if (key!==change.key) add(key,value)
    else if (change.op==='set') add(key,change.value)
  }
  if (change.op==='set' && !Object.hasOwn(entries,change.key)) add(change.key,change.value)
  return next
}
