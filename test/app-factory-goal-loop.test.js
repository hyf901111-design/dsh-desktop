import {EventEmitter} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {it,expect,vi} from 'vitest'
import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime,{LlmAdapter,createUserMessage} from '@deepseek-ai/dsh-llm'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import GoalService from '@deepseek-ai/dsh-goal'
import {apply as goalTools} from '@deepseek-ai/dsh-tool-goal'
import {apply as goalDriver} from '@deepseek-ai/dsh-goal-round-driver'
import {registerAppFactory} from '../packages/dsh-research-task-runtime/app-factory.js'
import {FactoryProjectStore} from '../src/main/app-factory-projects'
import {ResearchContextBridge} from '../src/main/state/research-context-bridge'

it('completes a goal created after an app turn by saving and verifying the same SQLite draft across two native rounds',async()=>{
  const root=await mkdtemp(join(tmpdir(),'odyssey-goal-app-'))
  const projects=new FactoryProjectStore(root), owner='qa-profile', projectId='factory-app-'+randomUUID(), sessionId='session-'+randomUUID()
  const original={owner,id:projectId,name:'Goal app',description:'',icon:'',html:'<html>Initial</html>',
    board:{viewport:{x:0,y:0,zoom:1},items:[]},updatedAt:Date.now()}
  projects.request('save',owner,projectId,{project:original,expected:0})
  projects.request('bindConversation',owner,projectId,sessionId)
  const ctx=new Context()
  new SessionStore(ctx);new AgentRegistry(ctx);new LlmRuntime(ctx);new SystemPrompt(ctx,{});new ToolRuntime(ctx)
  new AgentLoop(ctx,{agents:[],maxParallelToolCalls:1});new GoalService(ctx);goalTools(ctx,{});goalDriver(ctx)
  // The in-memory native sessions still use real events and the driver's flush fence.
  vi.spyOn(ctx.sessions,'flush').mockResolvedValue(true)
  const routes=new Map(), stages=[], reads=[], actions=[], failures=[]
  ctx.on('agent/error',({error})=>failures.push(error.message))
  const remove=registerAppFactory({on:ctx.on.bind(ctx),tools:ctx.tools,inject:ctx.inject.bind(ctx),
    webServer:{register({path,handler}){routes.set(path,handler);return ()=>routes.delete(path)}}},{isTrustedRequest:()=>true,checkPrivate:()=>{},readBody:r=>r.body})
  const route=routes.get('/sherlock/app-factory/turn')
  const submit=(body,resp)=>route({method:'POST',body},resp)
  async function open(goal) {
    const draft=projects.request('load',owner,projectId), resp=new EventEmitter()
    let id,key
    resp.writeHead=(status,headers)=>{expect(status).toBe(200);id=headers['x-app-turn']}
    resp.end=()=>{}
    resp.write=wire=>{
      const message=JSON.parse(wire)
      if(message.ready){key=message.key;return}
      const a=message.args
      actions.push(a.op)
      let result
      if(a.op==='save'){
        const current=projects.request('load',owner,projectId)
        projects.request('save',owner,projectId,{project:{...current,html:a.html},expected:current.revision})
        result={saved:true}
      }else if(a.op==='observe'){
        const saved=projects.request('load',owner,projectId)
        result={text:saved.html}
      }
      void submit({op:'ack',id,key,requestId:message.requestId,result},{writeHead(){},end(){}})
    }
    await submit({op:'open',goal,sessionId,prompt:goal?'':'earlier private text',context:{id:projectId,title:draft.name,html:draft.html,description:'',mode:'author'}},resp)
    return id
  }
  const bridge=new ResearchContextBridge({readCanvas:()=>({}),resolveFile:async()=>null,appFactoryGoal:async id=>{
    const bound=projects.projectForGoal(owner,id)
    if(!bound)return {projectId:null}
    reads.push(projects.request('load',owner,bound).html)
    return {projectId:bound,turnId:await open(true)}
  }})
  const endpoint=await bridge.start()
  vi.stubEnv('SHERLOCK_RESEARCH_CONTEXT_URL',endpoint.url);vi.stubEnv('SHERLOCK_RESEARCH_CONTEXT_TOKEN',endpoint.token)
  let agent
  try{
    ;({agent}=await ctx.agents.create({sessionId,agentOptions:{provider:'fixture',model:'fixture'}}))
    const steps=[null,['app_factory',{op:'patch',edits:[{find:'Initial',replace:'Verified'}]}],null,
      ['app_factory',{op:'observe',surface:'test'}],['get_goal',{}],['update_goal',{}],null]
    ctx.llm.registerAdapter(['fixture'],new class extends LlmAdapter {
      async resolveModel(provider,id){return {provider,id,name:id}}
      async listModels(){return []}
      async *stream(req){
        const index=stages.length;stages.push(req)
        if(index>=steps.length)throw Error('Unexpected extra model call')
        const call=steps[index]
        if(call){
          let [name,args]=call
          expect(req.tools.some(t=>t.name===name)).toBe(true)
          if(name==='update_goal'){
            const ref=ctx.goals.get(agent)
            args={action:'complete',goal_id:ref.id,revision:ref.revision}
          }
          yield {type:'block-start',index:0,blockType:'tool-call'}
          yield {type:'block-end',index:0,block:{type:'tool-call',id:'call-'+index,name,arguments:JSON.stringify(args)}}
          yield {type:'finish',reason:{kind:'tool-calls'}}
        }else{
          const text=index===0?'Private reply before the goal.':index===2?'Saved the updated title. The preview still needs verification.':'Verified the title in the saved app.'
          yield {type:'block-start',index:0,blockType:'text'}
          yield {type:'text-delta',index:0,text}
          yield {type:'block-end',index:0,block:{type:'text',text}}
          yield {type:'finish',reason:{kind:'stop'}}
        }
      }
    }())
    const humanId=await open(false)
    agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:'earlier private text\n<odyssey-app-turn id="'+humanId+'"/>'}]}))
    await agent.whenIdle()
    ctx.goals.create(agent,{objective:'Save and verify the app.',maxGoalRounds:2})
    await vi.waitFor(()=>expect({phase:ctx.goals.get(agent)?.phase,failures}).toEqual({phase:'complete',failures:[]}),{timeout:4000,interval:20})
    await agent.whenIdle()
    expect(ctx.goals.get(agent).roundsStarted).toBe(2)
    expect(reads).toEqual(['<html>Initial</html>','<html>Verified</html>'])
    expect(actions).toEqual(['save','observe'])
    expect(stages).toHaveLength(7)
    expect(stages.slice(1).every(req=>!JSON.stringify(req.messages).includes('earlier private text'))).toBe(true)
    const resumed=stages[3].messages.find(message=>message.source?.kind==='goal')
    expect(JSON.stringify(resumed)).toContain('Saved the updated title. The preview still needs verification.')
    expect(JSON.stringify(stages[1].messages)).not.toContain('Private reply before the goal.')
    expect(resumed.content.filter(block=>block.text?.includes('Saved the updated title.'))).toHaveLength(1)
    expect(agent.session.events.filter(e=>e.type==='tool/result').every(e=>!e.data.error)).toBe(true)
  }finally{remove();await ctx.fiber.dispose();await bridge.stop();projects.close();vi.unstubAllEnvs();await rm(root,{recursive:true,force:true})}
})
