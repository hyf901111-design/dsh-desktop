import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { generationSource } from '../scripts/lib/figma-generation-client.mjs'
import { ResearchContextBridge } from '../src/main/state/research-context-bridge'
import { assertPrivateResearchSession } from '../packages/dsh-research-task-runtime/board-runtime.js'
import { registerWorkbench, WORKBENCH_PATH } from '../packages/dsh-research-task-runtime/workbench.js'
import { ResearchTaskRuntime, registerResearchTaskRoutes, readJsonBody, isTrustedRequest, INSPECT_PATH, CANCEL_PATH } from '../packages/dsh-research-task-runtime/index.js'

it('delivers and acknowledges only on the admitted canvas while keeping each generated task under its author', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'resident-workbench-'))
  const plans = join(directory, 'plans.json')
  let visible = 'A'
  const shared = new Set()
  const bridge = new ResearchContextBridge({
    readCanvas: () => ({files:[], artifacts:[]}), resolveFile: async () => null,
    isSharedSession: id => shared.has(id),
    workbenchDocumentFor: id => {
      if (id !== 'chat') return
      if (visible !== 'A') throw Error('not active')
      return 'A'
    }
  })
  const endpoint = await bridge.start()
  vi.stubEnv('SHERLOCK_RESEARCH_CONTEXT_URL', endpoint.url)
  vi.stubEnv('SHERLOCK_RESEARCH_CONTEXT_TOKEN', endpoint.token)
  const routes = new Map(), tools = new Map()
  const webServer = {register: ({path, handler}) => {routes.set(path, handler);return () => routes.delete(path)}}
  const ctx = {agents:{get:() => ({})}, tools:{register:tool => {tools.set(tool.name,tool); return () => tools.delete(tool.name)}}, webServer}
  const runtime = new ResearchTaskRuntime({adapter:{start(){throw Error('offline')}}, storage:{save:async () => {}},
    createId:randomUUID, authorizeParent:id => assertPrivateResearchSession(id)})
  const options = {filePath:plans, isTrustedRequest, readJsonBody}
  let dispose = await registerWorkbench(ctx, runtime, options)
  const stopRoutes = registerResearchTaskRoutes(webServer, runtime)
  const server = createServer((req, res) => routes.get(req.url)(req,res))
  await new Promise(r => server.listen(0,'127.0.0.1',r))
  const origin = 'http://127.0.0.1:'+server.address().port
  async function post(path, input) {
    const r = await fetch(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(input)})
    return {status:r.status,...await r.json()}
  }
  const list = (parentSessionId,extra) => post(WORKBENCH_PATH,{parentSessionId,...extra})
  const create = (id,requestId) => tools.get('research_workbench_create').execute({
    requestId,title:'临时对照',dataMode:'simulated',panels:[{title:'合成指标',prompt:'展示模拟数据',type:'kpi',size:'small'}]
  },{agent:{session:{id}},signal:new AbortController().signal})
  try {
    const creation = create('chat','first')
    let pending
    await vi.waitFor(async () => {pending=(await list('A')).plans[0];expect(pending?.ready).toBe(false)})
    const node = pending.panels[0].nodeId
    expect((await list('B',{mounted:[pending.id]})).plans).toEqual([])
    expect(await post(INSPECT_PATH,{parentSessionId:'A',canvasNodeId:node})).toMatchObject({pending:true,planId:pending.id})
    visible='B'
    await list('A',{mounted:[pending.id]})
    const receipt=await creation
    expect(receipt).toMatchObject({planId:pending.id,status:'prepared'})
    await expect(create('chat','new-after-switch')).rejects.toThrow()
    const ready=(await list('A')).plans[0],taskId=ready.panels[0].taskId
    expect(ready.panels[0].preparedOutput).toBeTruthy()
    expect(runtime.tasks.get(taskId).parentSessionId).toBe('chat')
    expect((await list('chat',{acknowledged:[ready.id]})).plans).toEqual([])
    expect((await list('B',{acknowledged:[ready.id]})).plans).toEqual([])
    expect((await post(INSPECT_PATH,{parentSessionId:'B',taskId})).status).toBe(404)
    expect((await post(CANCEL_PATH,{parentSessionId:'B',taskId})).status).toBe(404)
    expect(await post(INSPECT_PATH,{parentSessionId:'A',canvasNodeId:node})).toMatchObject({taskId,workbenchParentSessionId:'chat',state:'completed'})
    expect((await post(INSPECT_PATH,{parentSessionId:'A',taskId,canvasNodeId:'other-node'})).status).toBe(404)
    expect((await post(INSPECT_PATH,{parentSessionId:'A',canvasNodeId:node,createdAfter:Date.now()+5000})).status).toBe(404)
    expect(await post(CANCEL_PATH,{parentSessionId:'A',taskId})).toMatchObject({taskId,state:'completed'})
    const own = await create('other','legacy')
    expect((await list('other')).plans[0].id).toBe(own.planId)
    const history=JSON.parse(await readFile(plans,'utf8'))
    expect(history[0]).toMatchObject({parentSessionId:'chat',canvasSessionId:'A'})
    expect(history[1]).not.toHaveProperty('canvasSessionId')
    await dispose(); dispose=await registerWorkbench(ctx,runtime,options)
    expect((await list('A')).plans.map(p=>p.id)).toEqual([ready.id])
    shared.add('chat')
    expect((await list('A')).plans).toEqual([])
    expect((await post(INSPECT_PATH,{parentSessionId:'A',taskId})).status).not.toBe(200)
    shared.clear()
    expect((await list('A',{acknowledged:[ready.id]})).plans).toEqual([])
    expect((await list('other')).plans.map(p=>p.id)).toEqual([own.planId])
  } finally {
    server.closeAllConnections();await new Promise(r=>server.close(r));stopRoutes()
    await dispose();await runtime.dispose();await bridge.stop();vi.unstubAllEnvs();await rm(directory,{recursive:true,force:true})
  }
})


it('opens the component process only for the host-verified task and child, and leaves direct processes untouched', async () => {
  const action = generationSource.slice(generationSource.indexOf('const openProcess = '), generationSource.indexOf('  const glyph = '))
  const invoke = new Function('window','fetch','node','sessionId','epoch','setRequestError','onProcess',action+';return openProcess()')
  const node = {id:'panel', workbenchId:'plan', generationTaskId:'task', generationChildSessionId:'child'}
  const errors=[],addresses=[],epoch={current:1}
  const window={CustomEvent, dispatchEvent(event) {
    const state=event.detail
    addresses.push(state.parentSessionId)
    state.handled=true
    if(state.parentSessionId==='chat')state.resolve()
    else state.reject(Error('无对应子任务'))
  }}
  const inspect = vi.fn(async (_path,options) => {
    expect(JSON.parse(options.body)).toEqual({parentSessionId:'A',canvasNodeId:'panel',taskId:'task'})
    return Response.json({canvasNodeId:'panel',taskId:'task',childSessionId:'child',workbenchParentSessionId:'chat'})
  })
  const run = (sessionId,read) => invoke(window,read,node,sessionId,epoch,error=>{if(error)errors.push(error)})
  await run('chat',inspect)
  expect(inspect).not.toHaveBeenCalled()
  await run('A',inspect)
  expect(addresses).toEqual(['chat','A','chat'])
  await run('A',async()=>Response.json({canvasNodeId:'panel',taskId:'task',childSessionId:'other',workbenchParentSessionId:'chat'}))
  await run('A',async(...args)=>{epoch.current++;return inspect(...args)})
  expect(addresses).toEqual(['chat','A','chat','A','A'])
  expect(errors).toEqual(['无对应子任务','无对应子任务'])
})
