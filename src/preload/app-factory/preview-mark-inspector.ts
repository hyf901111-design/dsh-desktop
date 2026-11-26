import type { FactoryPreviewMarkRegion as Region, FactoryPreviewMarkTarget as Target } from '../../shared/app-factory-preview-marks'
import type { MarkFrameCommand, MarkLayoutChange } from './preview-mark-frame'

function region(value:unknown):value is Region {
  if(!value || typeof value!=='object')return false
  const r=value as Region
  return [r.x,r.y,r.width??0,r.height??0].every(n=>Number.isFinite(n) && n>=-.002 && n<=1.002)
}
function target(value:unknown):value is Target {
  if(!value || typeof value!=='object')return false
  const t=value as Target,v=t.viewport
  return (t.kind==='rect'||t.kind==='point') && region(t.region) && !!v &&
    [v.width,v.height].every(n=>Number.isInteger(n)&&n>0&&n<=100000) && [v.scrollX,v.scrollY].every(Number.isFinite) &&
    typeof t.path==='string' && t.path.length<=512 && Array.isArray(t.elements) && t.elements.length<=12 &&
    t.elements.every(e=>e && typeof e.tag==='string' && e.tag.length<=40 && typeof e.selector==='string' && e.selector.length<=512 && typeof e.text==='string' && e.text.length<=180) &&
    (!t.anchor || typeof t.anchor.selector==='string' && t.anchor.selector.length<=512 && region(t.anchor.region))
}

export function createPreviewMarkInspector(frame:HTMLIFrameElement,nonce:string,origin:()=>string,ready:Promise<void>) {
  const win=frame.ownerDocument.defaultView!
  const jobs=new Map<string,{finish:(value:unknown)=>void; fail:(e:Error)=>void}>()
  let onChange:((reason:MarkLayoutChange)=>void)|undefined,disposed=false
  const send=(command:MarkFrameCommand,id?:string)=>{
    if(!disposed && origin())frame.contentWindow?.postMessage({channel:'odyssey:app-preview-marks',command,id},origin())
  }
  function request(command:MarkFrameCommand) {
    if(disposed)return Promise.reject(Error('应用预览已关闭。'))
    return new Promise<unknown>((resolve,reject)=>{
      const id=win.crypto.randomUUID()
      const timeout=win.setTimeout(()=>{jobs.delete(id);reject(Error('应用预览未响应标注，请重试。'))},3500)
      const finish=()=>{win.clearTimeout(timeout);jobs.delete(id)}
      jobs.set(id,{finish:value=>{finish();resolve(value)},fail:e=>{finish();reject(e)}})
      void ready.then(()=>{if(jobs.has(id))send(command,id)})
    })
  }
  async function locate(kind:Target['kind'],area:Region) {
    const data=await request({op:'locate',kind,region:area})
    if(!target(data) || data.kind!==kind)throw Error('无法读取该标注位置。')
    return data
  }
  async function positions(marks:Array<{id:string;target:Target}>) {
    const data=await request({op:'positions',marks})
    const result=new Map<string,Region>()
    if(Array.isArray(data))for(const item of data)if(item && typeof item.id==='string' && region(item.region))result.set(item.id,item.region)
    return result
  }
  function watch(listener:(reason:MarkLayoutChange)=>void) {
    onChange=listener
    void ready.then(()=>{if(onChange===listener)send({op:'watch',enabled:true})})
    return ()=>{if(onChange===listener){onChange=undefined;send({op:'watch',enabled:false})}}
  }
  return {locate,positions,watch,
    reveal:(target:Target)=>send({op:'reveal',target}),
    scroll:(x:number,y:number,dx:number,dy:number)=>send({op:'scroll',x,y,dx,dy}),
    loaded(){if(onChange){send({op:'watch',enabled:true});onChange('viewport')}},
    receive(data:MessageEvent['data']) {
      if(data?.nonce!==nonce)return
      if(data.channel==='odyssey:app-preview-mark-layout') {
        if(data.reason==='viewport' || data.reason==='content')onChange?.(data.reason)
      } else if(data.channel==='odyssey:app-preview-mark-result') {
        const job=jobs.get(data.id)
        if(data.error)job?.fail(Error('无法读取该标注位置。'))
        else job?.finish(data.result)
      }
    },
    dispose(){disposed=true;onChange=undefined;for(const job of jobs.values())job.fail(Error('应用预览已关闭。'))}
  }
}
export type FactoryPreviewMarkInspector=ReturnType<typeof createPreviewMarkInspector>
