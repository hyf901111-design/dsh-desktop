import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, expect, vi } from 'vitest'
import { cleanSpeech, stopCommand } from '../src/main/quick-command/utterance'
import { CommandController } from '../src/main/quick-command/controller'
import { CommandExecution } from '../src/main/quick-command/execution'
import type { ResearchVoiceEvent, ResearchVoiceRequest } from '../src/shared/research-voice'
import type { Rpc } from '../src/main/scheduled/task-runner'

it('distinguishes a spoken interruption from the object of an instruction', () => {
  expect(cleanSpeech('[BLANK_AUDIO] (music) ♪')).toBe('')
  expect(cleanSpeech('填入（已确认）')).toBe('填入（已确认）')
  for (const s of ['先停一下！','停，停，停。','别点了','取消操作','请 停 止。','ok stop, stop please']) expect(stopCommand(s)).toBe(true)
  for (const s of ['帮我停止计时器','点取消按钮','输入“停止”','stop the timer','取消订单']) expect(stopCommand(s)).toBe(false)
})

function panel() {
  let send!: (text:string, final?:boolean) => void
  const voice = {
    startCommand: vi.fn((req:ResearchVoiceRequest, receive:(e:ResearchVoiceEvent)=>void) => {
      send = (text, final) => receive({...req, type:final?'final':'partial', text})
      receive({...req,type:'state',state:'listening'})
      return {ok:true}
    }),
    cancel:vi.fn(()=>({ok:true})), stop:vi.fn(()=>({ok:true}))
  }
  const run = vi.fn(async (_text:string, _signal:AbortSignal) => '完成')
  const draw = vi.fn()
  const controller = new CommandController(voice, {run, dispose:vi.fn()}, draw)
  return {voice, run, controller, draw, send:()=>send}
}

it('starts on shortcut down, keeps listening after release and ignores partial, stale or duplicate speech', async () => {
  vi.useFakeTimers()
  try {
    const {voice, run, controller:c, send} = panel()
    c.key(true); c.key(true)
    expect(voice.startCommand).toHaveBeenCalledTimes(1)
    const old = send()
    old('搜索'); c.submit('无法并发')
    await vi.advanceTimersByTimeAsync(600)
    c.key(false)
    expect(voice.stop).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    old('搜索上海', true); old('搜索上海', true)
    await Promise.resolve()
    expect(run).toHaveBeenCalledTimes(1)
    c.key(true); c.key(false)
    expect(voice.stop).not.toHaveBeenCalled()
    old('旧内容', true)
    c.dispose()
    send()('迟到的结果', true)
    await Promise.resolve()
    expect(run).toHaveBeenCalledTimes(1)
    expect(voice.cancel).toHaveBeenCalledOnce()
  } finally { vi.useRealTimers() }
})

it('serializes correction behind cancellation, stops by voice without model calls', async () => {
  const {controller:c, run, send, draw} = panel()
  let release!: () => void
  run.mockImplementationOnce(() => new Promise(resolve => {release = () => resolve('旧结果')}))
  c.submit('第一条')
  await Promise.resolve()
  c.microphone()
  send()('先停一下。',true)
  expect(run.mock.calls[0]![1].aborted).toBe(true)
  c.submit('第二条')
  await Promise.resolve()
  expect(run).toHaveBeenCalledTimes(1)
  release()
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
  expect(run.mock.calls[1]![0]).toBe('第二条')
  expect(draw.mock.calls.some(([state]) => state.message === '旧结果')).toBe(false)
})

it('keeps a dedicated session and does not retry an ambiguous prompt acknowledgement', async () => {
  const path = await mkdtemp(join(tmpdir(),'command-'))
  let id = ''
  const rpc = vi.fn(async (method:string, args:any, rpcId?:string) => {
    if (method==='workspace.create') return {workspace:{workspaceId:'private'}}
    if (method==='session.create') return args
    if (method==='session.models') return {current:{provider:'p',model:'m'},groups:[{id:'p',models:[{id:'m',supportsImageInput:true}]}]}
    if (method==='session.prompt') { id = rpcId!; throw new TypeError('lost response') }
    if (method==='session.history') return {events:[
      {event:{seq:1,type:'turn/end',data:{reason:{kind:'failed'}}}},
      {event:{seq:2,type:'user/message',data:{source:{rpcId:id}}}},
      {event:{seq:3,type:'assistant/message',data:{message:{content:[{type:'text',text:'已核对'}]}}}},
      {event:{seq:4,type:'turn/end',data:{reason:{kind:'completed'}}}}
    ]}
  })
  const exec = new CommandExecution(rpc as Rpc,path)
  try {
    for (const text of ['打开','再看看']) expect(await exec.run(text,new AbortController().signal,vi.fn())).toBe('已核对')
    const prompts = rpc.mock.calls.filter(([name])=>name==='session.prompt')
    expect(prompts).toHaveLength(2)
    expect(prompts[0]![1].sessionId).toMatch(/^quick-command-/)
    expect(prompts[0]![1].sessionId).toBe(prompts[1]![1].sessionId)
    expect(() => exec.signalFor(prompts[0]![1].sessionId,new AbortController().signal)).toThrow()
  } finally { exec.dispose(); await rm(path,{recursive:true}) }
})

it.runIf(process.platform==='darwin').each(['visible','hidden','mismatch','interrupted'])('only binds a verified launch to later speech (%s)',async scenario=>{
  const path=await mkdtemp(join(tmpdir(),'command-'))
  let id='',target:unknown,launchResult:any,exec:CommandExecution
  const stop=new AbortController()
  const tool=vi.fn(async (_signal:AbortSignal,input:any)=>{
    if(input.op==='tools')return {data:{}}
    if(input.name==='app')return {data:{isError:false,metadata:{mutation_dispatched:true,effect:'confirmed',target_receipt:{pid:42}}}}
    expect(input).toMatchObject({name:'window',arguments:{action:'list',app:'PID:42'},commandRpcId:id})
    if(scenario==='interrupted')throw Error('lost')
    const bounds=scenario==='hidden'?'0×0':'450×300'
    const text='[ok] Found 1 window for 示例程序 (qa) - PID: '+(scenario==='mismatch'?43:42)+'\nWindows:\n1. "标题" [ID: 7, ON-SCREEN, Bounds: 12, 0 '+bounds+', Observation: combined_eligible]'
    return {data:{isError:false,content:[{type:'text',text}]}}
  })
  const rpc=vi.fn(async(method:string,args:any,rpcId?:string)=>{
    if(method==='workspace.create')return {workspace:{workspaceId:'test'}}
    if(method==='session.create')return args
    if(method==='session.models')return {current:{provider:'p',model:'m'},groups:[]}
    if(method==='session.prompt'){
      id=rpcId!
      if(args.content[0].text==='打开示例程序') launchResult=await exec.runTool(args.sessionId,stop.signal,
        {op:'call',name:'app',arguments:{action:'launch',name:'PID:42',foreground:true},commandRpcId:id},tool)
      else target=(await exec.runTool(args.sessionId,stop.signal,{op:'tools',commandRpcId:id},tool) as any).data.commandTarget
    }
    if(method==='session.history')return {events:[{event:{seq:1,type:'user/message',data:{source:{rpcId:id}}}},
      {event:{seq:2,type:'turn/end',data:{reason:{kind:'completed'}}}}]}
  })
  exec=new CommandExecution(rpc as Rpc,path)
  try {
    await exec.run('打开示例程序',stop.signal,vi.fn())
    await exec.run('点击帮助',stop.signal,vi.fn())
    expect(launchResult.data.commandWindow).toBe(scenario==='visible'?7:undefined)
    if(scenario==='visible') expect(target).toMatchObject({pid:42,windowId:7})
    else expect(target).toBeUndefined()
    expect(tool.mock.calls.map(([,call])=>call.name??call.op)).toEqual(['app','window','tools'])
  }finally{exec.dispose();await rm(path,{recursive:true})}
})

it.each(['ready','stop','no-vision'])('waits for cold model registration without replay or fallback (%s)', async scenario => {
  const path = await mkdtemp(join(tmpdir(),'command-'))
  const stop = new AbortController()
  let available = false, id = ''
  const refresh = vi.fn(async () => {
    if (scenario === 'stop') stop.abort()
    available = true
    return 'ready'
  })
  const rpc = vi.fn(async (method:string, args:any, rpcId?:string) => {
    if (method==='workspace.create') return {workspace:{workspaceId:'private'}}
    if (method==='session.create') return args
    if (method==='session.models') return available
      ? {routable:true,current:{provider:'p',model:'m'},groups:[{id:'p',models:[{id:'m',supportsImageInput:scenario!=='no-vision'}]}]}
      : {routable:false,current:null,groups:[]}
    if (method==='session.prompt') id = rpcId!
    if (method==='session.history') return {events:[
      {event:{seq:1,type:'user/message',data:{source:{rpcId:id}}}},
      {event:{seq:2,type:'turn/end',data:{reason:{kind:'completed'}}}}
    ]}
  })
  const exec = new CommandExecution(rpc as Rpc,path,refresh)
  try {
    const result = exec.run('查看窗口',stop.signal,vi.fn())
    if (scenario==='ready') await expect(result).resolves.toContain('本轮结束')
    else if (scenario==='stop') await expect(result).rejects.toMatchObject({name:'AbortError'})
    else await expect(result).rejects.toThrow('不支持图片')
    expect(refresh).toHaveBeenCalledOnce()
    expect(rpc.mock.calls.filter(([method]) => method==='session.create')).toHaveLength(1)
    expect(rpc.mock.calls.filter(([method]) => method==='session.prompt')).toHaveLength(scenario==='ready'?1:0)
  } finally { exec.dispose(); await rm(path,{recursive:true,force:true}) }
})

it('ties an observation to the active prompt and reports analysis only after a screenshot returns', async()=>{
  const path = await mkdtemp(join(tmpdir(),'command-'))
  const progress = vi.fn(), stop = new AbortController()
  const capture = vi.fn(async()=>({data:{isError:false},screenshots:[{}]}))
  let id = ''
  const rpc = async (method:string, args:any, rpcId?:string) => {
    if (method==='workspace.create') return {workspace:{workspaceId:'private'}}
    if (method==='session.create') return args
    if (method==='session.models') return {current:{provider:'p',model:'m'},groups:[]}
    if (method==='session.prompt') {
      id = rpcId!
      const observe=(commandRpcId?:string)=>exec.runTool(args.sessionId, stop.signal,{op:'call',name:'see',commandRpcId},capture)
      await expect(observe()).rejects.toThrow('指令已变化')
      await expect(observe('previous')).rejects.toThrow('指令已变化')
      await observe(id)
    }
    if (method==='session.history') return {events:[
      {event:{seq:1,type:'user/message',data:{source:{rpcId:id}}}},
      {event:{seq:2,type:'turn/end',data:{reason:{kind:'completed'}}}}
    ]}
  }
  const exec = new CommandExecution(rpc as Rpc,path)
  try {
    await exec.run('查看窗口', stop.signal, progress)
    expect(capture).toHaveBeenCalledOnce()
    expect(progress.mock.calls.map(([label])=>label)).toEqual(['正在理解指令','正在观察目标窗口','正在分析窗口'])
  } finally { exec.dispose(); await rm(path,{recursive:true,force:true}) }
})

it('keeps listening through execution, serializes utterances and interrupts the whole queue without muting', async()=>{
  const draw = vi.fn()
  let speak!: (text:string)=>void
  const cancel=vi.fn(()=>({ok:true}))
  const releases: (()=>void)[]=[]
  const run=vi.fn((_text:string,_signal:AbortSignal)=>new Promise<string>(resolve=>releases.push(()=>resolve('完成'))))
  const c=new CommandController({startCommand(req,send){
    send({...req,type:'state',state:'listening'})
    speak=text=>send({...req,type:'utterance',text})
    return {ok:true}
  },stop:vi.fn(),cancel},{run,dispose:vi.fn()},draw)
  c.key(true); c.key(false)
  speak('打开网页')
  await Promise.resolve()
  speak('搜索星空')
  expect(run).toHaveBeenCalledOnce()
  expect(run.mock.calls[0]![1].aborted).toBe(false)
  releases.shift()!()
  await vi.waitFor(()=>expect(run).toHaveBeenCalledTimes(2))
  speak('点击第二条')
  speak('停止。')
  expect(run.mock.calls[1]![1].aborted).toBe(true)
  expect(draw.mock.calls.at(-1)![0]).toMatchObject({speech:'listening',running:false})
  releases.shift()!()
  speak('打开另一个网页')
  await vi.waitFor(()=>expect(run).toHaveBeenCalledTimes(3))
  expect(run.mock.calls[2]![0]).toBe('打开另一个网页')
  expect(cancel).not.toHaveBeenCalled()
  speak('停止监听。')
  expect(cancel).toHaveBeenCalledOnce()
  speak('迟到的语音')
  releases.shift()!()
  c.dispose()
  expect(run).toHaveBeenCalledTimes(3)
})

it('admits rapid speech during a running step and ignores the earlier turn ending during handoff',async()=>{
  const path=await mkdtemp(join(tmpdir(),'command-steer-'))
  const prompts: {id:string; text:string; mode:string}[]=[]
  let release!: ()=>void, notify!: ()=>void
  const history = new Promise<void>(resolve=>{release=resolve})
  const entered = new Promise<void>(resolve=>{notify=resolve})
  const draw=vi.fn()
  let speak!: (text:string)=>void
  let session=''
  const rpc=vi.fn(async(method:string,args:any,rpcId?:string)=>{
    if (method==='workspace.create') return {workspace:{workspaceId:'private'}}
    if (method==='session.create') {session=args.sessionId;return args}
    if (method==='session.models') return {current:{provider:'p',model:'m'},groups:[]}
    if (method==='session.prompt') {
      prompts.push({id:rpcId!,text:args.content[0].text,mode:args.mode})
      if (prompts.length===3) throw new TypeError('ack lost')
    }
    if (method==='session.history') {
      notify()
      await history
      const events: {type:string;data:unknown}[] = prompts.flatMap(({id},i)=>[
        {type:'user/message',data:{source:{rpcId:id}}},
        ...(i===0 ? [{type:'turn/end',data:{reason:{kind:'completed'}}}] : [])
      ])
      events.push({type:'assistant/message',data:{content:[{type:'text',text:'已填好'}]}},
        {type:'turn/end',data:{reason:{kind:'completed'}}})
      return {events:events.map((e,seq)=>({event:{...e,seq}}))}
    }
  })
  const exec=new CommandExecution(rpc as Rpc,path)
  const c=new CommandController({startCommand(req,send){
    speak=text=>send({...req,type:'utterance',text})
    send({...req,type:'state',state:'listening'})
    return {ok:true}
  },stop:vi.fn(),cancel:vi.fn()},exec,draw)
  try {
    c.microphone()
    const commands=['查看窗口','搜索星空','点击第二条','向下滚动','点击备注','输入上海','按下回车']
    speak(commands[0]!)
    speak(commands[1]!) // still establishing the session
    await entered
    for (const text of commands.slice(2)) speak(text)
    await vi.waitFor(()=>expect(prompts.map(p=>p.text)).toEqual(commands))
    expect(prompts.every(p=>p.mode==='steer')).toBe(true)
    expect(draw.mock.calls.some(([view])=>/排队|稍后再说/.test(view.message))).toBe(false)
    const observe=(i:number)=>exec.runTool(session,new AbortController().signal,
      {op:'call',name:'see',commandRpcId:prompts[i]!.id},async()=>({}))
    await observe(0)
    await observe(6)
    if (process.platform==='darwin') {
      const set = vi.fn(async (_signal:AbortSignal,_input:unknown)=>({}))
      const args={on:'elem_1',snapshot:'ps1_test',text:'上海'}
      const edit=(parameters:typeof args)=>exec.runTool(session,new AbortController().signal,
        {op:'call',name:'set_value',arguments:parameters,commandRpcId:prompts[6]!.id},set)
      await edit(args)
      expect(set.mock.calls[0]![1]).toMatchObject({arguments:{on:'elem_1',snapshot:'ps1_test',value:'上海'}})
      const ambiguous={...args,value:'杭州'}
      await edit(ambiguous)
      expect(set.mock.calls[1]![1]).toMatchObject({arguments:ambiguous})
      expect(set).toHaveBeenCalledTimes(2)
    }
    await expect(observe(0)).rejects.toThrow('指令已变化')
    release()
    await vi.waitFor(()=>expect(draw.mock.calls.at(-1)![0]).toMatchObject({message:'已填好',running:false,speech:'listening'}))
    expect(rpc.mock.calls.filter(([name])=>name==='session.create')).toHaveLength(1)
  } finally { release(); c.dispose(); await rm(path,{recursive:true,force:true}) }
})

it('ends repeated rejected computer calls promptly, without running a fourth input',async()=>{
  const path=await mkdtemp(join(tmpdir(),'command-'))
  const blocked=vi.fn().mockRejectedValue(Error('参数错误'))
  const stop=new AbortController()
  const rpc=async(method:string,args:any,rpcId?:string)=>{
    if(method==='workspace.create')return {workspace:{workspaceId:'test'}}
    if(method==='session.create')return args
    if(method==='session.models')return {current:{provider:'p',model:'m'},groups:[]}
    if(method==='session.prompt'){
      const click=()=>exec.runTool(args.sessionId,stop.signal,{op:'call',name:'click',commandRpcId:rpcId},blocked)
      for(let i=0;i<3;i++)await expect(click()).rejects.toThrow('参数错误')
      await expect(click()).rejects.toThrow('连续被拒绝')
    }
  }
  const exec=new CommandExecution(rpc as Rpc,path)
  try{
    await expect(exec.run('点击第二项',stop.signal,vi.fn())).rejects.toThrow('连续被拒绝')
    expect(blocked).toHaveBeenCalledTimes(3)
  }finally{exec.dispose();await rm(path,{recursive:true,force:true})}
})
