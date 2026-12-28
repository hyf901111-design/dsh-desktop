import {it, expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {registerWorkbenchExecutionPolicy} from '../packages/dsh-research-task-runtime/workbench-execution-policy.js'

const marketRequest=process.env.EWORK_VERIFY_PUBLIC_PLANNING
it.runIf(marketRequest)('keeps the real public planning request and dispatch inside the available data tools', async()=>{
  const {events,schemas,provider,request}=JSON.parse(readFileSync(marketRequest,'utf8'))
  const human=events.find(event=>event.type==='user/message')
  expect(human.data.content[0].text).toBe(request)
  expect(provider).toBe('ework-ark')
  expect(human.data.source.clientMode).toBe('research')
  const agent={session:{header:{},events:[human]}}, hooks=new Map()
  let guard
  const dispose=registerWorkbenchExecutionPolicy({
    tools:{guard(fn){guard=fn;return ()=>{}}},
    systemPrompt:{context:()=>()=>{}},
    on(name,fn){hooks.set(name,fn);return ()=>{}}
  })
  try {
    const payload={agent,turn:1,signal:new AbortController().signal}
    const request=()=>hooks.get('agent/request-context')(payload,async()=>({system:'',messages:[human.data],tools:schemas}))
    const planned=await request()
    const names=planned.tools.map(t=>t.name)
    const initial=schemas.map(t=>t.name)
    expect(names).toContain('public_data_query')
    for(const name of ['read','grep','edit','write','bash','subagent','send_message','client_action', ...initial.filter(n=>n.startsWith('ework__'))]){
      expect(initial).toContain(name)
      expect(names).not.toContain(name)
      expect(guard({...payload,name,arguments:{}})).toMatch(/本次查询|研究看板/u)
    }
    expect(guard({...payload,name:'public_data_query',arguments:{operation:'catalog'}})).toBeUndefined()
    expect(guard({...payload,name:'research_workbench_create',arguments:{}})).toBeUndefined()
    // A new human turn with an explicit file request restores the normal
    // workspace path. No shell command, file read or generation is performed.
    const next={...human.data,id:'file-request',content:[{type:'text',text:'结合工作区文件和盘中行情创建研究看板'}]}
    agent.session.events.push({type:'user/message',data:next})
    const local=await hooks.get('agent/request-context')({...payload,turn:2},async()=>({system:'',messages:[next],tools:schemas}))
    expect(local.tools.map(t=>t.name)).toContain('read')
  } finally {dispose()}
})
