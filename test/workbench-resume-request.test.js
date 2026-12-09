import {describe, expect, it, vi} from 'vitest'
import {componentCreationRequest} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'
import {planningPrototypeEvidence, workbenchSourceText} from '../packages/dsh-research-task-runtime/workbench-prototype-evidence.js'

const message = (id,text,mode='research') => ({
  type:'user/message',data:{id,role:'user',source:{kind:'user',clientMode:mode},content:[{type:'text',text}]}
})
const original = message('plan','📎 文件：`/report.md` 根据这个文档，做一个工作台看板')
const retry = message('retry','继续')
function session({prior=original, current=retry, reason='max-tokens', operations=[], intervening=[]}={}) {
  return {header:{},events:[
    {type:'turn/start',data:{turn:1}},prior,...operations,{type:'turn/end',data:{turn:1,reason:{kind:reason}}},
    ...intervening,{type:'turn/start',data:{turn:2}},current
  ]}
}

describe('手动续作上次截断的看板',()=>{
  it('opens a new turn with the same board request and exact original attachment',()=>{
    const state=session({operations:[{type:'tool/call',data:{name:'read',callId:'read-file'}}]})
    const human=componentCreationRequest(state)
    expect(human).toMatchObject({messageId:'retry',resumedFromMessageId:'plan',target:'workbench'})
    expect(planningPrototypeEvidence(state,human,{messages:[retry.data]}).files).toEqual(['/report.md'])
    expect(planningPrototypeEvidence(state,human,{messages:[original.data]}).files).toEqual([])
    expect(workbenchSourceText(state,human)).toBe(original.data.content[0].text)
  })

  it.each([
    ['a completed turn',{reason:'completed'}],
    ['a canceled turn',{reason:'aborted'}],
    ['an unrelated completed turn',{intervening:[
      {type:'turn/start',data:{turn:9}},message('different','今天星期几'),
      {type:'turn/end',data:{turn:9,reason:{kind:'completed'}}}
    ]}],
    ['an acknowledged or unconfirmed creation',{operations:[{type:'tool/call',data:{name:'research_workbench_create'}}]}],
    ['a different side effect',{operations:[{type:'tool/call',data:{name:'write'}}]}],
    ['a rejected read',{operations:[{type:'tool/result',data:{error:{code:'PERMISSION_DENIED'}}}]}],
    ['a normal explanation',{prior:message('plan','解释利率变化')}],
    ['a different current workspace',{current:message('retry','继续','conversation')}],
    ['an attachment alongside continue',{current:{...retry,data:{...retry.data,content:[...retry.data.content,{type:'image'}]}}}],
    ['a new unprocessed human instruction',{intervening:[message('other','停止看板任务')]}],
  ])('does not restart %s',(_label,options)=>{
    expect(componentCreationRequest(session(options))?.resumedFromMessageId).toBeUndefined()
  })
})

const resumeLabel = '请从上次中断的地方继续。先核对已有结果和已执行的操作，再完成剩余工作。'
const desktopResume = message('desktop-resume', resumeLabel)
const failedPlan = [
  {type:'tool/call',data:{name:'research_workbench_create',callId:'create',turn:1}},
  {type:'tool/result',data:{turn:1,error:{code:'UNKNOWN'},message:{source:{kind:'tool',callId:'create'},content:[
    {type:'tool-result',toolCallId:'create',isError:true,content:[{type:'text',text:'面板参数无效'}]}
  ]}}}
]

it('keeps the original creation and attachment available after the desktop resume action',async()=>{
  const resumed=session({current:desktopResume,reason:'interrupted',operations:failedPlan})
  const human=componentCreationRequest(resumed)
  expect(human).toMatchObject({messageId:'desktop-resume',resumedFromMessageId:'plan',target:'workbench'})
  expect(planningPrototypeEvidence(resumed,human,{messages:[desktopResume.data]}).files).toEqual(['/report.md'])
  const {registerConversationComponentsPolicy}=await import('../packages/dsh-research-task-runtime/conversation-components-policy.js')
  let context
  registerConversationComponentsPolicy({systemPrompt:{context:()=>()=>{}},on:(event,handler)=>{
    if(event==='agent/request-context')context=handler
    return ()=>{}
  }})
  const tools=[{name:'research_workbench_create'},{name:'public_data_query'}]
  expect((await context({agent:{session:resumed}},async()=>({messages:[desktopResume.data],tools}))).tools).toEqual(tools)
})

it('does not recover an earlier board across a cancelled turn or an unrelated human message',()=>{
  expect(componentCreationRequest(session({current:desktopResume,reason:'aborted'}))).toBeNull()
  expect(componentCreationRequest(session({current:desktopResume,reason:'interrupted',intervening:[message('other','停止建看板')]}))).toBeNull()
})

it('accepts only a matching current-turn question receipt for the named manual canvas option',async()=>{
  const {registerCanvasUseTool}=await import('../packages/dsh-research-task-runtime/canvas-use-tools.js')
  let canvas
  registerCanvasUseTool({tools:{register:tool=>{canvas=tool}}})
  const prior=message('create-board','生成固收工作台')
  const label='用画布手动容器建'
  const choose={type:'tool/call',data:{name:'ask_user_question',callId:'ask',turn:1,arguments:JSON.stringify({
    questions:[{id:'delivery',question:'选哪种交付方式？',options:[{label},{label:'导出 HTML'}]}]
  })}}
  const answer=(selected,extra={})=>({type:'tool/result',data:{turn:1,message:{source:{kind:'tool',callId:'ask'},content:[
    {type:'tool-result',toolCallId:'ask',isError:false,content:[{type:'text',text:JSON.stringify({answers:[{id:'delivery',selected}]})}],...extra}
  ]}}})
  const events=[{type:'turn/start',data:{turn:1}},prior,choose,answer([label])]
  const args={op:'create',args:JSON.stringify({kind:'component'})}
  const execute=(events)=>canvas.execute(args,{agent:{session:{events}}})
  // The fixture has no canvas host. Reaching the host proves the write gate
  // accepted the explicit choice before any canvas request is sent.
  vi.stubEnv('SHERLOCK_RESEARCH_CONTEXT_URL','http://127.0.0.1:2031')
  vi.stubEnv('SHERLOCK_RESEARCH_CONTEXT_TOKEN','fixture')
  const host=vi.fn(async()=>({ok:true,json:async()=>({})}))
  vi.stubGlobal('fetch',host)
  try {
    expect(componentCreationRequest({events})).toBeNull()
    await expect(execute(events)).resolves.toContain('操作已发送')
    expect(host).toHaveBeenCalledTimes(2)
    await expect(execute([...events.slice(0,-1),answer(['导出 HTML'])])).rejects.toThrow(/手动容器/)
    await expect(execute([...events.slice(0,-1),answer([label],{toolCallId:'unmatched'})])).rejects.toThrow(/手动容器/)
    await expect(execute([...events,message('new','现在解释利率')])).rejects.toThrow(/手动容器/)
    expect(host).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})


it('inherits offline and attachment restrictions from the interrupted research request',async()=>{
  const {clientModeTurn,routeModeTools}=await import('../packages/dsh-research-task-runtime/client-mode-profile.js')
  const offline=message('plan','根据附件生成固收工作台。禁止联网。')
  const restored=session({prior:offline,current:desktopResume,reason:'interrupted'})
  const turn=clientModeTurn(restored)
  expect(turn).toMatchObject({messageId:'desktop-resume',mode:'research',offline:true})
  const tools=[{name:'research_workbench_create'},{name:'public_data_query'},{name:'web_search'}]
  expect(routeModeTools({tools},turn).tools).toEqual([tools[0]])
})

it('keeps the Electron main workbench planner independent of the agent SDK',async()=>{
  const {build}=await import('esbuild')
  const {metafile}=await build({
    entryPoints:['packages/dsh-research-task-runtime/workbench-plan.js'],
    bundle:true,platform:'node',format:'esm',write:false,metafile:true,logLevel:'silent'
  })
  expect(Object.keys(metafile.inputs).some(path=>path.includes('/dsh-llm/'))).toBe(false)
})
