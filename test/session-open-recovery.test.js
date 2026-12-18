import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { retrySessionRead } from '../src/main/history/retry-session-read'
import { openingResponse, patchSessionOpenRecovery } from '../scripts/lib/session-open-recovery.mjs'
import { existingOfficeSession } from '../packages/dsh-research-task-runtime/office-session-access.js'
import { registerNoteSessions } from '../packages/dsh-research-task-runtime/notes-session.js'

const sessionId = 'session-11111111-1111-4111-8111-111111111111'
const first = {method:'session.history',rpcId:'read',payload:{sessionId,maxMessages:50}}
const stored = {meta:{id:sessionId,cwd:'/demo'},events:[{type:'workspace-note/conversation',seq:4,
  data:{requestId:'saved',prompt:'历史',phase:'replied'}}]}

it('rebuilds a cold note from its own journal without a live agent or a model request',async()=>{
  const models=vi.fn(), inspect=vi.fn(async()=>stored)
  let handler
  const ctx={sessions:{get:()=>undefined},apiProxy:{sessions:{models}},sessionPersistence:{inspect},
    webServer:{register:route=>{handler=route.handler}}}
  registerNoteSessions(ctx,{isTrustedRequest:()=>true,readJsonBody:async()=>({sessionId,action:'conversation-load'})})
  let response,status
  const read=()=>handler({method:'POST'},{writeHead:s=>{status=s},end:text=>{response=JSON.parse(text)}})
  await read()
  expect(status).toBe(200)
  expect(response.rows).toMatchObject([{requestId:'saved',prompt:'历史'}])
  inspect.mockResolvedValueOnce({...stored,events:[]})
  await read()
  expect(response.rows).toEqual([])
  expect(models).not.toHaveBeenCalled()
})

it('prefers a newly attached session on a race and rejects other, deleted and child sessions',async()=>{
  const live={events:[]}, get=vi.fn(()=>undefined)
  const ctx={sessions:{get},workspaceRegistry:{deletedSessionIds:[]},sessionPersistence:{inspect:vi.fn(async()=>stored)}}
  const read=()=>existingOfficeSession(ctx,sessionId,'笔记',true)
  get.mockReturnValueOnce(undefined).mockReturnValueOnce(live)
  expect(await read()).toBe(live)
  ctx.sessionPersistence.inspect.mockResolvedValueOnce({...stored,meta:{...stored.meta,id:'other'}})
  await expect(read()).rejects.toThrow('不可用')
  ctx.sessionPersistence.inspect.mockResolvedValueOnce({...stored,meta:{...stored.meta,origin:'subagent'}})
  await expect(read()).rejects.toThrow('不可用')
  ctx.sessionPersistence.inspect.mockImplementationOnce(async()=>{ctx.workspaceRegistry.deletedSessionIds.push(sessionId);return stored})
  await expect(read()).rejects.toThrow('不可用')
})

it.each(['笔记','演示','表格'])('resumes an existing %s for writeback only, without fabricating a new conversation',async noun=>{
  let entry
  const models=vi.fn(async()=>{entry={header:{id:sessionId}}})
  const ctx={sessions:{get:()=>entry},apiProxy:{sessions:{models}}}
  expect(await existingOfficeSession(ctx,sessionId,noun)).toBe(entry)
  expect(await existingOfficeSession(ctx,sessionId,noun)).toBe(entry)
  expect(models).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({payload:{sessionId}}))
})

it('patches the real transport once and keeps the server response and method schema validation',()=>{
  const connection=readFileSync('node_modules/@deepseek-ai/dsh-client-connection/lib/client.js','utf8')
  const patched=patchSessionOpenRecovery(connection)
  expect(patchSessionOpenRecovery(patched)).toBe(patched)
  expect(()=>new Script(patched)).not.toThrow()
  expect(patched).toContain('serverResponseSchema.parse(await openingResponse')
  expect(patched).toContain('UNARY_VALUE_SCHEMAS[method].parse')
})

it.each([first,{...first,method:'session.models',payload:{sessionId}}])('recovers stalled $method on the host, retaining the original rpc identity',async message=>{
  const deadline = new AbortController()
  const timer = vi.spyOn(AbortSignal,'timeout').mockReturnValueOnce(deadline.signal)
  try {
    const rpc=vi.fn(async()=>({events:[]}))
    const read=openingResponse(message,undefined,signal=>new Promise((_,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason))
    }),(method,id)=>retrySessionRead(rpc,method,id))
    expect(timer).toHaveBeenCalledWith(3000)
    deadline.abort()
    await expect(read).resolves.toEqual({type:'server-response',rpcId:'read',result:{ok:true,value:{events:[]}}})
    expect(rpc).toHaveBeenCalledExactlyOnceWith(message.method,message.payload,undefined,expect.any(AbortSignal))
  } finally {timer.mockRestore()}
})

it('keeps canceled reads, earlier pages, server errors and mutations out of the alternate transport',async()=>{
  const retry=vi.fn(), controller=new AbortController()
  controller.abort()
  const fail=async()=>{throw new TypeError('offline')}
  await expect(openingResponse(first,controller.signal,fail,retry)).rejects.toThrow()
  for (const value of [{...first,method:'session.prompt'},{...first,payload:{...first.payload,beforeSeq:44}}])
    await expect(openingResponse(value,undefined,fail,retry)).rejects.toThrow()
  const error={result:{ok:false}}
  expect(await openingResponse(first,undefined,async()=>error,retry)).toBe(error)
  await expect(retrySessionRead(retry,'session.prompt',sessionId)).rejects.toThrow()
  await expect(retrySessionRead(retry,'session.history','../bad')).rejects.toThrow()
  expect(retry).not.toHaveBeenCalled()
})
