import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { isAssistantRuntimeSession, unboundAssistantRecall, type AssistantMemories } from './assistant-memories'
type RuntimeService={recall(input:any):Promise<unknown>;capture(input:any):Promise<unknown>;commitExtraction(input:any):Promise<unknown>;validate(input:any):Promise<unknown>;usage(input:any):Promise<unknown>;failure(input:any):Promise<unknown>;pending():Promise<unknown>;attempt(input:any):Promise<unknown>;summaryInput?():Promise<unknown>;summaryCommit?(input:any):Promise<unknown>;summaryFailure?(input:any):Promise<unknown>}
const runtimeRoutes: Record<string, (target: RuntimeService, input: any) => Promise<unknown>> = {
  '/recall': (target, input) => target.recall(input),
  '/capture': (target, input) => target.capture(input),
  '/commit': async (target, input) => { await target.commitExtraction(input); return { ok: true } },
  '/validate': (target, input) => target.validate(input),
  '/usage': (target, input) => target.usage(input),
  '/failure': (target, input) => target.failure(input),
  '/pending': target => target.pending(),
  '/attempt': (target, input) => target.attempt(input)
}
const summaryRoutes: Record<string, (target: RuntimeService, input: any) => Promise<unknown>> = {
  '/summary-input': target => target.summaryInput?.() ?? Promise.resolve({ enabled: false }),
  '/summary-commit': (target, input) => target.summaryCommit?.(input) ?? Promise.resolve({ ok: false }),
  '/summary-failure': (target, input) => target.summaryFailure?.(input) ?? Promise.resolve({ ok: false })
}
const unboundResponses: Record<string, unknown> = {
  '/recall': unboundAssistantRecall, '/capture': { enabled: false }, '/pending': { items: [] },
  '/validate': { valid: false }, '/attempt': { allowed: false }
}

export async function startMemoryBridge(service:RuntimeService, assistants?: AssistantMemories) {
  const token=randomBytes(32).toString('hex')
  let expectedHost=''
  const server=createServer(async(req,res)=>{
    const send=(status:number,value:unknown)=>{if(!res.destroyed){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))}}
    const actual=Buffer.from(req.headers.authorization??''),expected=Buffer.from('Bearer '+token)
    if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==expectedHost||req.headers.origin!==undefined||['forwarded','x-forwarded-for','x-forwarded-host','x-real-ip'].some(h=>req.headers[h]!==undefined)||actual.length!==expected.length||!timingSafeEqual(actual,expected))return send(403,{error:'记忆调用被拒绝。'})
    const path = req.url ?? ''
    const route = Object.hasOwn(runtimeRoutes, path) ? runtimeRoutes[path] : undefined
    const summary = Object.hasOwn(summaryRoutes, path) ? summaryRoutes[path] : undefined
    if (req.method !== 'POST' || (!route && !summary)) return send(404, { error: '未知记忆调用。' })
    try {
      if(Number(req.headers['content-length'])>128000)return send(413,{error:'记忆来源过大。'})
      const chunks:Buffer[]=[];let size=0
      for await(const part of req){const chunk=Buffer.from(part);size+=chunk.length;if(size>128000)return send(413,{error:'记忆来源过大。'});chunks.push(chunk)}
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if(!input||typeof input!=='object'||Array.isArray(input))return send(400,{error:'记忆调用无效。'})
      if (route && isAssistantRuntimeSession(input.sessionId)) {
        if (path === '/pending') return send(200, await assistants?.pending(input.sessionId) ?? unboundResponses[path])
        const capture = ['/capture', '/attempt', '/commit', '/failure'].includes(path)
        const target = await assistants?.forSession(input.sessionId, capture)
        if (target && path === '/recall' && assistants?.isGroupSession(input.sessionId))
          return send(200, { ...await target.recall(input), groupMemory: true })
        return send(200, target ? await route(target, input) : unboundResponses[path] ?? { ok: false })
      }
      send(200, await (route ?? summary!)(service, input))
    }catch{send(400,{error:'记忆调用未完成，请重新读取当前状态。'})}
  })
  server.requestTimeout=15000;server.headersTimeout=10000
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.off('error',reject);resolve()})})
  const address=server.address() as AddressInfo;expectedHost='127.0.0.1:'+address.port
  let disposed=false
  return {url:'http://'+expectedHost,token,async dispose(){if(disposed)return;disposed=true;server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}}
}
