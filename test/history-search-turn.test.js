import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime,{LlmAdapter,createUserMessage} from '@deepseek-ai/dsh-llm'
import ToolRuntime,{defineTool} from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import {it,expect} from 'vitest'
import {registerModelTaskReplies,allowTaskOpening} from '../packages/dsh-research-task-runtime/model-task-replies.js'
import {clientModeTurn} from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import {registerConversationComponentsPolicy} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'

function* publicText(index,text) {
 yield {type:'block-start',index,blockType:'text'}
 yield {type:'text-delta',index,text}
 yield {type:'block-end',index,block:{type:'text',text}}
}

it('preserves real lookups and hides false drafts across a cold-index turn',async()=>{
 const ctx=new Context(),requests=[],queries=[]
 const citation='sherlock-history://session/session-00000000-0000-0000-0000-000000000001/7'
 try {
  new SessionStore(ctx);new AgentRegistry(ctx);new SystemPrompt(ctx,{});new ToolRuntime(ctx);new LlmRuntime(ctx)
  new AgentLoop(ctx,{agents:[],maxParallelToolCalls:1})
  ctx.tools.register(defineTool({name:'client_action',description:'Test the real client-action receipt protocol',
   parameters:{requestId:{type:'string',required:true},capability:{type:'string',required:true},arguments:{type:'object',additionalProperties:true,required:true}},
   output:{schema:{type:'string'},render:(_args,text)=>[{type:'text',text}]},
   execute({requestId,capability,arguments:args}){
    queries.push(args.query)
    const items=queries.length===2?[{role:'user',excerpt:'北辰灰鹭移交定在周三。',citation}]:[]
    return JSON.stringify({status:'succeeded',requestId,capability,data:{items,indexing:queries.length===1}})
   }
  }))
  registerModelTaskReplies(ctx)
  registerConversationComponentsPolicy(ctx)
  ctx.on('agent/request-context',async({agent},next)=>{
   const wire=await next()
   allowTaskOpening(clientModeTurn(agent.session))
   return wire
  })
  class Fixture extends LlmAdapter {
   async resolveModel(provider,id){return{provider,id,name:id,defaultMaxTokens:1500}}
   async *stream(request) {
    const step=requests.push(request)
    if(step>2){
     yield* publicText(0,`核对原文，周三执行。[原消息](${citation})`)
     yield {type:'finish',reason:{kind:'stop'}}
     return
    }
    yield* publicText(0,'未找到原消息。')
    yield {type:'block-start',index:1,blockType:'tool-call'}
    yield {type:'block-end',index:1,block:{type:'tool-call',id:'call-'+step,name:'client_action',
     arguments:JSON.stringify({requestId:'search-'+step,capability:'history.search',arguments:{query:'北辰灰鹭'}})}}
    yield {type:'finish',reason:{kind:'tool-calls'}}
   }
  }
  ctx.llm.registerAdapter(['fixture'],new Fixture())
  const {agent}=await ctx.agents.create({sessionId:'cold-history-turn',agentOptions:{provider:'fixture',model:'selected',maxTokens:1500}})
  agent.followup(createUserMessage({source:{kind:'user',clientMode:'conversation'},content:[{
   type:'text',text:'请查找其他会话里北辰灰鹭的移交日期，并引用原消息。'
  }]}))
  await agent.whenIdle()
  expect(queries).toEqual(['北辰灰鹭','北辰灰鹭'])
  expect(requests).toHaveLength(3)
  expect(requests.every(request=>request.tools.some(tool=>tool.name==='client_action'))).toBe(true)
  const reply=agent.session.events.filter(event=>event.type==='assistant/message')
   .flatMap(event=>event.data.message.content).filter(block=>block.type==='text')
  expect(reply).toEqual([{type:'text',text:`核对原文，周三执行。[原消息](${citation})`}])
  expect(JSON.stringify(requests[2].messages)).toContain('本轮历史检索回执汇总')
 }finally{await ctx.fiber.dispose()}
})
