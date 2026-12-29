import { randomUUID } from 'node:crypto'
import { NO_BOUND_CANVAS } from '../../../packages/dsh-research-task-runtime/client-visible-binding.js'
import { registerTrustedMainWindowHandler, type TrustedWindow, type TrustedWindowEvent } from '../ipc-trust'
type ResidentTarget = {documentSessionId:string;lease:AbortSignal;signal:AbortSignal}
type Binding = { selectedIds: string[]; expires: number; resident?:ResidentTarget }
type Pending = {sessionId:string; conversationId?:string; resolve(value:unknown):void; reject(error:Error):void; timer:ReturnType<typeof setTimeout>;cleanup():void}
const validId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=256
export class CanvasActionBridge {
  private bindings=new Map<string,Binding>()
  private pending=new Map<string,Pending>()
  private account=new AbortController()
  private stopped=false
  constructor(private options:{send(value:unknown):void;canRead(sessionId:string):boolean;residentLease?(conversationId:string,documentSessionId:string):AbortSignal|undefined}){}
  bind(value:any): {ok:true} {
    if(this.stopped||!validId(value?.sessionId)||!Array.isArray(value.selectedIds)||value.selectedIds.length>1000||!value.selectedIds.every(validId)||!this.options.canRead(value.sessionId))throw Error('画板绑定不可用。')
    const binding={selectedIds:[...value.selectedIds],expires:Date.now()+30*60*1000}
    const chat=value.conversationId
    let resident:ResidentTarget|undefined
    if(chat!==undefined&&chat!==value.sessionId){
      const lease=validId(chat)&&this.options.canRead(chat)?this.options.residentLease?.(chat,value.sessionId):undefined
      const previous=this.bindings.get(chat)
      if(!lease||lease.aborted||previous?.resident&&previous.expires>=Date.now()&&previous.resident.documentSessionId!==value.sessionId)throw Error('当前研究对话或画板已变化。')
      resident={documentSessionId:value.sessionId,lease,signal:AbortSignal.any([lease,this.account.signal])}
    }
    for(const [key,b]of this.bindings)if(b.expires<Date.now())this.bindings.delete(key)
    this.remember(value.sessionId,binding)
    if(resident)this.remember(chat,{...binding,resident})
    return {ok:true}
  }
  private remember(id:string,binding:Binding){
    if(!this.bindings.has(id)&&this.bindings.size>=100)this.bindings.delete(this.bindings.keys().next().value!)
    this.bindings.set(id,binding)
  }
  resetResident(){this.account.abort();this.account=new AbortController()}
  isAvailable(sessionId:string):boolean {
    const binding=this.bindings.get(sessionId),resident=binding?.resident
    return !this.stopped&&!!binding&&binding.expires>=Date.now()&&this.options.canRead(sessionId)&&(!resident||
      !resident.signal.aborted&&this.options.canRead(resident.documentSessionId)&&this.options.residentLease?.(sessionId,resident.documentSessionId)===resident.lease)
  }
  residentTarget(sessionId:string,signal?:AbortSignal){
    const resident=this.bindings.get(sessionId)?.resident
    if(!resident)return
    if(!this.isAvailable(sessionId))throw Error('当前研究对话或画板已变化。')
    return {sessionId:resident.documentSessionId,signal:signal?AbortSignal.any([signal,resident.signal]):resident.signal}
  }
  async execute(value:any,signal?:AbortSignal):Promise<unknown> {
    if(value?.guardId!==undefined&&(!validId(value.guardId)||value.source!=='component-data-refresh'||!['inspect','apply'].includes(value.method)))throw Error('画板操作内部校验标识无效。')
    const binding=this.bindings.get(value?.sessionId)
    if(!binding||!this.isAvailable(value.sessionId)||binding.resident&&value.scheduled)throw Error(NO_BOUND_CANVAS)
    if(!['inspect','apply','undo','use'].includes(value.method))throw Error('画板操作类型无效。')
    if(this.pending.size>=20)throw Error('画板操作繁忙，请稍后再试。')
    const resident=binding.resident
    const sessionId=resident?.documentSessionId??value.sessionId
    if(resident)signal=signal?AbortSignal.any([signal,resident.signal]):resident.signal
    return this.dispatch(value,sessionId,binding.selectedIds,signal,resident?value.sessionId:undefined)
  }
  // Follow the current document without overwriting references from a
  // conversation. The visible lease is short-lived, and excludes 'use'.
  async executeVisible(chat:string,sessionId:string,method:string,args:unknown,signal?:AbortSignal){
    const lease=this.options.residentLease?.(chat,sessionId)
    if(this.stopped||this.pending.size>=20||!lease||lease.aborted||!this.options.canRead(chat)||
        !this.options.canRead(sessionId)||!['inspect','apply','undo'].includes(method))throw Error('当前研究看板不可用。')
    return this.dispatch({method,args},sessionId,[],AbortSignal.any(signal?[lease,signal]:[lease]),undefined,true)
  }
  private dispatch(value:any,sessionId:string,selectedIds:string[],signal?:AbortSignal,conversationId?:string,liveSelection=false){
    signal?.throwIfAborted()
    const requestId=randomUUID()
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.get(requestId)?.cleanup();this.pending.delete(requestId);try{this.options.send({requestId,cancel:true})}catch{}reject(Error('画布操作响应超时。请先查看当前状态；重试变更须沿用原 requestId。'))},40000)
      const abort=()=>{clearTimeout(timer);this.pending.delete(requestId);try{this.options.send({requestId,cancel:true})}catch{}reject(Error('画布操作已取消。'));signal?.removeEventListener('abort',abort)}
      const cleanup=()=>signal?.removeEventListener('abort',abort)
      signal?.addEventListener('abort',abort,{once:true})
      this.pending.set(requestId,{sessionId,...(conversationId&&{conversationId}),resolve,reject,timer,cleanup})
      try{this.options.send({requestId,sessionId,method:value.method,args:value.args,scheduled:value.scheduled===true,...(value.source==='component-data-refresh'?{source:'component-data-refresh'}:{}),...(value.guardId!==undefined?{guardId:value.guardId}:{}),selectedIds,...(liveSelection?{liveSelection:true}:{}),expiresAt:Date.now()+35000})}catch{clearTimeout(timer);cleanup();this.pending.delete(requestId);reject(Error('画板窗口不可用。'))}
    })
  }
  respond(value:any):void {
    const pending=this.pending.get(value?.requestId)
    if(!pending||pending.sessionId!==value.sessionId)return
    clearTimeout(pending.timer);this.pending.delete(value.requestId);pending.cleanup()
    if(pending.conversationId&&!this.isAvailable(pending.conversationId))pending.reject(Error('当前研究对话或画板已变化。'))
    else if(typeof value.error==='string')pending.reject(Error(value.error.slice(0,600)))
    else pending.resolve(value.result)
  }
  dispose():void {this.stopped=true;this.bindings.clear();for(const p of this.pending.values()){clearTimeout(p.timer);p.cleanup();p.reject(Error('画布服务已停止。'))}this.pending.clear()}
}
export function registerCanvasActionHandlers(options:{ipcMain:{removeHandler(channel:string):void;handle(channel:string,handler:(event:TrustedWindowEvent,value:any)=>unknown):unknown};getMainWindow():TrustedWindow|undefined;bridge:CanvasActionBridge}) {
  const channels=['research:canvas-actions:bind','research:canvas-actions:reply']
  let stopped = false
  for (const channel of channels) {
    options.ipcMain.removeHandler(channel)
    registerTrustedMainWindowHandler(options.ipcMain, channel, options.getMainWindow, (_event, value) => {
      if (stopped) return {ok:false}
      return channel.endsWith(':bind') ? options.bridge.bind(value) : options.bridge.respond(value)
    })
  }
  const stop = () => {
    if (stopped) return
    stopped = true
    options.bridge.dispose()
  }
  const close = () => {
    stop()
    for (const channel of channels) options.ipcMain.removeHandler(channel)
  }
  return Object.assign(close, {stop})
}
