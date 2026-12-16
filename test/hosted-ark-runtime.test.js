import {createServer} from 'node:http'
import {test,expect,vi} from 'vitest'
import {registerHostedAi,HOSTED_ARK_PROVIDER} from '../packages/dsh-research-task-runtime/hosted-ai.js'
import {apply as installRetry} from '@deepseek-ai/dsh-llm-retry'

test('background catalog checks wait between requests and stop on disposal', async () => {
  vi.useFakeTimers()
  const request = vi.fn(async () => Response.json({ models: [], image: false }))
  const service = registerHostedAi({}, {
    request, bridge: JSON.stringify({ url: 'http://127.0.0.1:6789/fund-research', token: 'a'.repeat(64) })
  })
  try {
    await service.refresh()
    await vi.advanceTimersByTimeAsync(9_999)
    expect(request).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(request).toHaveBeenCalledTimes(2)
    service.dispose()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    service.dispose()
    vi.useRealTimers()
  }
})

test('hosted chat keeps waiting after two minutes without model output and completes without replay', async () => {
  const model = { id: 'doubao-seed-2.1-lite', name: 'Doubao Seed 2.1 Lite', contextWindow: 1024000 }
  let adapter, finish, pending, requestSignal
  const requested = new Promise(resolve => { pending = resolve })
  const calls = vi.fn(async (url, options) => {
    requestSignal = options.signal
    const body = new ReadableStream({
      start(controller) {
        finish = () => {
          const frame = { id: 'test', model: model.id, choices: [{ index: 0, delta: { content: '完成' }, finish_reason: 'stop' }] }
          controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(frame) + '\n\ndata: [DONE]\n\n'))
          controller.close()
        }
        pending()
      }
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  })
  vi.useFakeTimers()
  vi.stubGlobal('fetch', calls)
  const service = registerHostedAi({ llm: { registerAdapter: (_, value) => { adapter = value; return () => {} } } }, {
    request: async () => Response.json({ models: [model], image: false, generation: 1 }),
    bridge: JSON.stringify({ url: 'http://127.0.0.1:6789/fund-research', token: 'a'.repeat(64) })
  })
  const abort = new AbortController()
  try {
    await service.refresh()
    const result = (async () => {
      const events = []
      try {
        for await (const event of adapter.stream({
          provider: HOSTED_ARK_PROVIDER, model: model.id, signal: abort.signal,
          messages: [{ role: 'user', content: [{ type: 'text', text: '等待较慢的模型' }] }]
        })) events.push(event)
        return events
      } catch (error) { return error }
    })()
    await requested
    await vi.advanceTimersByTimeAsync(121_000)
    expect(requestSignal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(190_000)
    expect(requestSignal.aborted).toBe(false)
    finish()
    const events = await result
    expect(events.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'stop' } })
    expect(events.some(event => event.type === 'usage')).toBe(false)
    expect(calls).toHaveBeenCalledTimes(1)
  } finally {
    abort.abort()
    service.dispose()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

test('the real model adapter only registers entitled chat models and uses its captured loopback generation',async()=>{
  const token='a'.repeat(64), requests=[]
  const model={id:'doubao-seed-2.1-lite',name:'Doubao Seed 2.1 Lite',contextWindow:1024000}
  let catalog={models:[],image:false}
  let catalogStatus=200
  const image = (id,bytes) => ({type:'image',attachment:{attachmentId:String(id),bytes,mediaType:'image/png'}})
  const server=createServer(async(req,res)=>{
    if(req.url==='/hosted-ai/catalog'){
      expect(req.headers.authorization).toBe('Bearer '+token)
      res.writeHead(catalogStatus,{'content-type':'application/json'}).end(JSON.stringify(catalog));return
    }
    const chunks=[]
    for await(const chunk of req)chunks.push(chunk)
    requests.push({path:req.url,auth:req.headers.authorization,requestId:req.headers['x-ework-request-id'],data:JSON.parse(Buffer.concat(chunks))})
    if (requests.at(-1).data.messages[0].content === 'quota-denied') {
      res.writeHead(429,{'content-type':'application/json'}).end(JSON.stringify({error:{code:'AI_QUOTA_FIVE_HOUR',message:'本 5 小时可用额度不足'}}))
      return
    }
    if (requests.at(-1).data.messages[0].content === 'already-admitted') {
      res.writeHead(409,{'content-type':'application/json'}).end(JSON.stringify({error:{code:'HOSTED_AI_DUPLICATE',message:'请求已受理，请勿重复提交。'}}))
      return
    }
    if (requests.at(-1).data.messages[0].content === 'upstream-timeout') {
      res.writeHead(504,{'content-type':'application/json'}).end(JSON.stringify({error:{code:'HOSTED_AI_UPSTREAM_TIMEOUT',message:'方舟模型未在上游时限内开始响应。'}}))
      return
    }
    if (['HOSTED_AI_UNAVAILABLE','HOSTED_AI_STREAM_ROUTE_UNAVAILABLE'].includes(requests.at(-1).data.messages[0].content)) {
      const code=requests.at(-1).data.messages[0].content
      res.writeHead(503,{'content-type':'application/json'}).end(JSON.stringify({error:{code,message:'暂时无法连接云端模型服务。'}}))
      return
    }
    if (requests.at(-1).data.messages[0].content === 'legacy-upstream-failure') {
      res.writeHead(502,{'content-type':'application/json'}).end(JSON.stringify({error:{code:'HOSTED_AI_UPSTREAM',message:'方舟暂时未能完成请求。'}}))
      return
    }
    res.writeHead(200,{'content-type':'text/event-stream'})
    const frame=(choices,usage)=>({id:'test',created:1,model:model.id,object:'chat.completion.chunk',choices,...usage?{usage}:{}})
    if (['partial-tool','partial-timeout'].includes(requests.at(-1).data.messages[0].content)) {
      const partial = frame([{index:0,delta:{tool_calls:[{index:0,id:'call-1',type:'function',function:{name:'write_cells',arguments:'{"value":'}}]},finish_reason:null}])
      const timeout = requests.at(-1).data.messages[0].content==='partial-timeout'
      res.end('data: '+JSON.stringify(partial)+'\n\ndata: '+JSON.stringify({error:{
        code:timeout?'HOSTED_AI_UPSTREAM_TIMEOUT':'HOSTED_AI_STREAM_INTERRUPTED',message:'方舟输出中断，未自动重试。'
      }})+'\n\n')
      return
    }
    const rows=[frame([{index:0,delta:{role:'assistant',content:'你好'},finish_reason:null}]),
      frame([{index:0,delta:{},finish_reason:'stop'}]),frame([],{prompt_tokens:20,completion_tokens:5,total_tokens:25})]
    res.end(rows.map(row=>'data: '+JSON.stringify(row)+'\n\n').join('')+'data: [DONE]\n\n')
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const route=new Map()
  const service=registerHostedAi({get:()=>({readImage:async ref=>({ref,data:Buffer.alloc(ref.bytes,Number(ref.attachmentId))})}),llm:{registerAdapter(ids,adapter){
    ids.forEach(id=>route.set(id,adapter));return()=>ids.forEach(id=>route.delete(id))
  }}},{bridge:JSON.stringify({url:'http://127.0.0.1:'+server.address().port+'/fund-research',token}),pollMs:10000})
  try{
    await service.refresh()
    expect(route.size).toBe(0)
    catalog={models:[model],image:true,generation:7}
    await service.refresh()
    const adapter=route.get(HOSTED_ARK_PROVIDER)
    expect(adapter.providerRetryPolicy(HOSTED_ARK_PROVIDER)).toMatchObject({
      mode:'normal',maxRetries:1,
      retryableCodes:['HOSTED_AI_UPSTREAM_TIMEOUT','HOSTED_AI_UPSTREAM_BEFORE_OUTPUT','HOSTED_AI_BUSY']
    })
    expect(await adapter.listModels(HOSTED_ARK_PROVIDER)).toEqual([{provider:HOSTED_ARK_PROVIDER,id:model.id,name:model.name,inputModalities:['text']}])
    const chunks=[]
    for await(const chunk of adapter.stream({provider:HOSTED_ARK_PROVIDER,model:model.id,maxTokens:512,
      messages:[{role:'user',content:[{type:'text',text:'说你好'}]}]}))chunks.push(chunk)
    expect(JSON.stringify(chunks)).toContain('你好')
    expect(chunks).toContainEqual({ type: 'usage', usage: { inputTokens: 20, outputTokens: 5 } })
    expect(requests[0]).toMatchObject({path:'/hosted-ai/chat/completions',auth:'Bearer '+token+'.7',data:{model:model.id,stream:true}})
    expect(requests[0].requestId).toMatch(/^[0-9a-f-]{36}$/)
    expect(service.image.available()).toBe(true)
    catalog={...catalog,models:[{...model,supportsImageInput:true}]}
    await service.refresh()
    const visionAdapter=route.get(HOSTED_ARK_PROVIDER)
    const run=async (messages,purpose,tools)=>{
      const events=[]
      for await(const event of visionAdapter.stream({provider:HOSTED_ARK_PROVIDER,model:model.id,maxTokens:512,messages,purpose,tools}))events.push(event)
      return events.at(-1)
    }
    const history=[image(1,3_000_000),image(2,3_000_000),image(3,4_000_000)]
    expect(await run(history.map(part=>({role:'user',content:[part]})))).toMatchObject({type:'finish',reason:{kind:'stop'}})
    const contents=requests[1].data.messages.map(message=>message.content)
    expect(contents[0]).toEqual([{type:'text',text:'[较早的图片未随本次请求发送]'}])
    expect(contents.slice(1).every(content=>content[0].type==='image_url')).toBe(true)
    expect(Buffer.byteLength(JSON.stringify(requests[1].data))).toBeLessThan(12_000_000)
    expect(await run([{role:'user',content:[image(4,9_000_000)]}])).toMatchObject({
      type:'finish',reason:{kind:'error',failure:{message:expect.stringContaining('请压缩图片')}}
    })
    const beforePressure=requests.length
    const longHistory=Array.from({length:501},(_,i)=>({role:'user',content:[{type:'text',text:'历史段 '+i}]}))
    for(const messages of [
      longHistory,
      [{role:'user',content:[{type:'text',text:'研究材料'.repeat(160_000)}]}]
    ]){
      expect(await run(messages)).toMatchObject({type:'finish',reason:{kind:'error',failure:{code:'CONTEXT_WINDOW_EXCEEDED'}}})
    }
    expect(requests).toHaveLength(beforePressure)
    expect(await run(longHistory,'compaction')).toMatchObject({type:'finish',reason:{kind:'stop'}})
    expect(requests.at(-1).data.messages).toHaveLength(501)
    const receipt = [
      {role:'assistant',source:{kind:'model',provider:HOSTED_ARK_PROVIDER,model:model.id},
        content:[{type:'tool-call',id:'saved',name:'save',arguments:'{}'}]},
      {role:'tool',content:[{type:'tool-result',toolCallId:'saved',isError:false,content:[{type:'text',text:'evidence.md'}]}]}
    ]
    const definitions = [{name:'save',description:'Save result. '.repeat(10_000),parameters:{type:'object'}}]
    const shortPrefix = {role:'user',content:[{type:'text',text:'Brief background'}]}
    expect(await run([shortPrefix,...receipt],'compaction',definitions)).toMatchObject({reason:{kind:'stop'}})
    expect(requests.at(-1).data.tools).toHaveLength(1)
    const longPrefix = {role:'user',content:[{type:'text',text:'x'.repeat(1_915_000)}]}
    expect(await run([longPrefix,...receipt],'compaction',definitions)).toMatchObject({reason:{kind:'stop'}})
    const summaryRequest = requests.at(-1).data
    expect(Buffer.byteLength(JSON.stringify(summaryRequest))).toBeLessThan(2_000_000)
    expect(summaryRequest.tools ?? []).toHaveLength(0)
    expect(summaryRequest.messages).toMatchObject([
      {role:'user',content:longPrefix.content[0].text},
      {role:'assistant',tool_calls:[{id:'saved',function:{name:'save'}}]},
      {role:'tool',tool_call_id:'saved',content:'evidence.md'}
    ])
    expect(await run([{role:'user',content:[{type:'text',text:'quota-denied'}]}])).toMatchObject({
      type:'finish',reason:{kind:'error',failure:{code:'AI_QUOTA_FIVE_HOUR',message:'5 小时剩余额度不足以开始本次模型调用。'}}
    })
    expect(await run([{role:'user',content:[{type:'text',text:'partial-tool'}]}])).toMatchObject({
      type:'finish',reason:{kind:'error',failure:{code:'TRANSPORT'}}
    })
    expect(await run([{role:'user',content:[{type:'text',text:'partial-timeout'}]}])).toMatchObject({
      type:'finish',reason:{kind:'error',failure:{code:'TRANSPORT'}}
    })
    expect(await run([{role:'user',content:[{type:'text',text:'already-admitted'}]}])).toMatchObject({
      type:'finish',reason:{kind:'error',failure:{code:'HOSTED_AI_DUPLICATE'}}
    })
    const beforeTimeout = requests.length
    expect(await run([{role:'user',content:[{type:'text',text:'upstream-timeout'}]}])).toMatchObject({
      type:'finish',reason:{kind:'error',failure:{code:'HOSTED_AI_UPSTREAM_TIMEOUT'}}
    })
    expect(requests).toHaveLength(beforeTimeout+1)
    expect(await run([{role:'user',content:[{type:'text',text:'legacy-upstream-failure'}]}])).toMatchObject({
      type:'finish',reason:{kind:'error',failure:{code:'HOSTED_AI_UPSTREAM'}}
    })
    expect(requests).toHaveLength(beforeTimeout+2)
    for(const code of ['HOSTED_AI_UNAVAILABLE','HOSTED_AI_STREAM_ROUTE_UNAVAILABLE'])
      expect(await run([{role:'user',content:[{type:'text',text:code}]}])).toMatchObject({
        type:'finish',reason:{kind:'error',failure:{code:'TRANSPORT'}}
      })
    const oldGenerate=service.image.capture()
    const lastCatalog=catalog
    catalogStatus=502
    catalog={error:{code:'BAD_GATEWAY'}}
    await service.refresh()
    expect(route.get(HOSTED_ARK_PROVIDER)).toBe(visionAdapter)
    expect(service.image.available()).toBe(true)
    catalogStatus=503
    catalog={generation:8,status:'unavailable'}
    await service.refresh()
    expect(route.size).toBe(0)
    expect(service.image.available()).toBe(false)
    expect(service.image.unavailable()).toBe(true)
    await expect(oldGenerate({},{signal:new AbortController().signal,maxBytes:100})).rejects.toThrow('账号已切换')
    catalogStatus=200
    catalog={...lastCatalog,generation:8}
    await service.refresh()
    expect(service.image.available()).toBe(true)
    catalog={models:[],image:false}
    await service.refresh()
    expect(route.size).toBe(0)
    expect(service.image.available()).toBe(false)
    expect(service.image.unavailable()).toBe(false)
    await expect(oldGenerate({},{signal:new AbortController().signal,maxBytes:100})).rejects.toThrow('账号已切换')
    expect(requests).toHaveLength(13)
    expect(new Set(requests.map(request=>request.requestId)).size).toBe(requests.length)
  }finally{service.dispose();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
})

test('a late legacy gateway rejection retries only the unfinished native step, with a smaller request ceiling', async () => {
  const model = { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', contextWindow: 1024000, maxOutputTokens: 384000 }
  const token = 'a'.repeat(64), handlers = new Map(), posts = []
  let adapter, disposeRetry, requestArrived
  const admitted = new Promise(resolve => { requestArrived = resolve })
  const method = (name,handler) => { handlers.set(name,handler); return () => handlers.delete(name) }
  const ctx = { on:method, effect(start) { disposeRetry = start() }, llm:{ registerAdapter:(_,value) => { adapter=value; return () => {} } } }
  const failure = { error:{ code:'HOSTED_AI_UPSTREAM', message:'方舟暂时未能完成请求。' } }
  const success = () => new Response('data: '+JSON.stringify({
    id:'fixture',model:model.id,choices:[{index:0,delta:{content:'已有工具结果，验证完成'},finish_reason:'stop'}]
  })+'\n\ndata: [DONE]\n\n',{ headers:{'content-type':'text/event-stream'} })
  const messages = [
    {role:'user',content:[{type:'text',text:'继续现有验证'}]},
    {role:'assistant',source:{kind:'model',provider:HOSTED_ARK_PROVIDER,model:model.id},
      content:[{type:'tool-call',id:'saved-call',name:'app_factory',arguments:'{"op":"observe"}'}]},
    {role:'tool',source:{kind:'tool',callId:'saved-call',name:'app_factory'},
      content:[{type:'text',text:'已经保存的工具结果'}]}
  ]
  const signal = new AbortController()
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn(async (_url, request) => {
    posts.push({body:JSON.parse(request.body),id:new Headers(request.headers).get('x-ework-request-id')})
    if(posts.length!==1)return success()
    requestArrived()
    await new Promise(resolve => setTimeout(resolve, 133_600))
    return Response.json(failure,{status:502})
  }))
  installRetry(ctx,{}, { random:() => .5 })
  const service = registerHostedAi(ctx,{
    request:async()=>Response.json({models:[model],image:false,generation:1}),
    bridge:JSON.stringify({url:'http://127.0.0.1:6789/fund-research',token})
  })
  const events = [{type:'tool/result',data:{step:4}},{type:'step/start',data:{turn:5,step:5}}]
  const agent = {session:{events,append:(type,data) => events.push({type,data})}}
  const context = {agent,turn:5,step:5,provider:HOSTED_ARK_PROVIDER,signal:signal.signal}
  const request = {provider:HOSTED_ARK_PROVIDER,model:model.id,maxTokens:65_536,messages,signal:signal.signal}
  const collect = async options => { const chunks=[];for await(const chunk of adapter.stream(options))chunks.push(chunk);return chunks }
  try {
    await service.refresh()
    const pending = collect(request)
    await Promise.race([admitted,pending.then(()=>{throw Error('Hosted fixture did not dispatch its model request')})])
    await vi.advanceTimersByTimeAsync(133_600)
    const chunks = await pending
    expect(chunks.some(event=>event.type==='text-delta')).toBe(false)
    const first = chunks.at(-1).reason.failure
    expect(first.code).toBe('HOSTED_AI_UPSTREAM_BEFORE_OUTPUT')
    const recovery = {...context,failure:first,retryPolicy:adapter.providerRetryPolicy(HOSTED_ARK_PROVIDER)}
    const decision = handlers.get('agent/request-error')(recovery,()=>undefined)
    await vi.advanceTimersByTimeAsync(1200)
    expect(await decision).toEqual({kind:'retry'})
    expect(events.at(-1)).toMatchObject({type:'llm/retry-started',data:{turn:5,step:5,retry:1}})
    const retry = await handlers.get('agent/request-context')(context,()=>request)
    expect(retry.maxTokens).toBe(65_536)
    expect((await collect(retry)).at(-1)).toMatchObject({type:'finish',reason:{kind:'stop'}})
    expect(posts.map(post=>post.body.max_tokens)).toEqual([65_536,16_384])
    expect(posts[1].body.messages).toEqual(posts[0].body.messages)
    expect(posts[1].id).not.toBe(posts[0].id)
    await expect(handlers.get('agent/request-error')(recovery,()=>undefined)).resolves.toBeUndefined()
    expect(events.filter(event=>event.type==='tool/result')).toHaveLength(1)
    events.push({type:'step/start',data:{turn:5,step:6}})
    expect(await handlers.get('agent/request-context')({...context,step:6},()=>request)).toBe(request)
  } finally {
    signal.abort(); service.dispose(); await disposeRetry(); vi.unstubAllGlobals(); vi.useRealTimers()
  }
},12_000)

test('a Seedream response completed after the account changes is discarded', async () => {
  const token = 'a'.repeat(64)
  const model = { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', contextWindow: 200000 }
  let generation = 1
  let complete
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1XQAAAAASUVORK5CYII='
  const response = new Response(new ReadableStream({
    start(controller) {
      complete = () => {
        controller.enqueue(Buffer.from(JSON.stringify({ data: png })))
        controller.close()
      }
    }
  }))
  const request = vi.fn(async path => path.endsWith('/catalog')
    ? Response.json({ models: [model], image: true, generation }) : response)
  const service = registerHostedAi({ llm: { registerAdapter: () => () => {} } }, {
    bridge: JSON.stringify({ url: 'http://127.0.0.1:6789/fund-research', token }),
    request, pollMs: 60000
  })
  try {
    await service.refresh()
    expect(service.image.models.map(model => model.id)).toEqual(['doubao-seedream-5.5'])
    expect(service.image.resolveModel('doubao-seedream-5.0-flash')).toBe('doubao-seedream-5.5')
    expect(service.image.resolveModel('doubao-seedream-5-0-pro')).toBe('doubao-seedream-5.5')
    const pending = service.image.capture()({ model: service.image.models[0].id, references: [] }, {
      signal: new AbortController().signal, maxBytes: 100, requestId: 'f'.repeat(64)
    })
    const rejected = expect(pending).rejects.toThrow('账号已切换')
    await vi.waitFor(() => expect(response.body.locked).toBe(true))
    expect(JSON.parse(request.mock.lastCall[1].body).model).toBe('doubao-seedream-5.5')
    expect(request.mock.lastCall[1].headers).toMatchObject({ 'x-ework-request-id': 'f'.repeat(64) })
    generation++
    await service.refresh()
    complete()
    await rejected
  } finally { service.dispose() }
})

test('account changes synchronize the catalog before the runtime acknowledges them', async () => {
  const token = 'a'.repeat(64)
  const model = { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', contextWindow: 200000 }
  let catalog = { models: [model], image: true, generation: 1 }
  let handler
  const request = vi.fn(async () => Response.json(catalog))
  const service = registerHostedAi({
    llm: { registerAdapter: () => () => {} },
    webServer: { register: route => { handler = route.handler; return () => { handler = undefined } } }
  }, {
    request, bridge: JSON.stringify({ url: 'http://127.0.0.1:6789/fund-research', token }),
    pollMs: 60000
  })
  const notify = async (authorization = 'Bearer ' + token) => {
    const result = { status: 0 }
    await handler({
      method: 'POST', socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:6789', authorization }
    }, {
      writeHead(status) { result.status = status; return this },
      end() {}
    })
    return result.status
  }
  try {
    await service.refresh()
    const oldGenerate = service.image.capture()
    catalog = { models: [], image: false }
    expect(await notify('Bearer ' + 'b'.repeat(64))).toBe(403)
    expect(service.image.available()).toBe(true)
    expect(await notify()).toBe(204)
    expect(service.image.available()).toBe(false)
    await expect(oldGenerate({},{signal:new AbortController().signal,maxBytes:100})).rejects.toThrow('账号已切换')

    catalog = { models: [model], image: true, generation: 3 }
    expect(await notify()).toBe(204)
    expect(service.image.available()).toBe(true)
    expect(request).toHaveBeenCalledTimes(3)
  } finally { service.dispose() }
  expect(handler).toBeUndefined()
})

test('retries a cold catalog at the bridge deadline and cancels the retry on disposal', async () => {
  vi.useFakeTimers()
  const request = vi.fn(async () => Response.json({status:'unavailable'}, {status:503,headers:{'retry-after':'2'}}))
  const service = registerHostedAi({}, {
    request, bridge: JSON.stringify({ url: 'http://127.0.0.1:6789/fund-research', token: 'a'.repeat(64) })
  })
  try {
    await service.refresh()
    await vi.advanceTimersByTimeAsync(1999)
    expect(request).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(request).toHaveBeenCalledTimes(2)
    service.dispose()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    service.dispose()
    vi.useRealTimers()
  }
})
