import {EventEmitter} from 'node:events'
import {randomUUID} from 'node:crypto'
import {expect,it,vi} from 'vitest'
import {registerAppFactory} from '../packages/dsh-research-task-runtime/app-factory.js'
import {factoryConversationHistory,previousFactoryGoalReply} from '../packages/dsh-research-task-runtime/app-factory-goal.js'

it('answers a human in the original app after hundreds of goal calls while retaining manual context and current tool pairs',()=>{
  const human = id => ({id,role:'user',source:{kind:'user'},content:[{type:'text',text:id}]})
  const goal = {role:'user',source:{kind:'goal'},content:[]}
  const result = {role:'user',source:{kind:'tool'},content:[{type:'tool-result'}]}
  const call = {role:'assistant',content:[{type:'tool-call',arguments:'old draft'}]}
  const initial = human('product brief'), current = human('fix these three issues')
  const prior = {id:'saved',role:'assistant',source:{model:'m',provider:'p',replayState:'internal'},content:[
    {type:'reasoning',text:'private'},{type:'text',text:'已保存角色模型。'},{type:'tool-call',arguments:'inspect'}]}
  const fresh = [current,call,result]
  const long = [initial,call,result,...Array.from({length:220},()=>[goal,call,result]).flat(),prior,...fresh]
  const projected=factoryConversationHistory(long,current)
  expect(projected.slice(0,3)).toEqual([initial,call,result])
  expect(projected.at(3)).toEqual({role:'assistant',id:'saved',source:{model:'m',provider:'p'},content:[{type:'text',text:'已保存角色模型。'}]})
  expect(projected.slice(4)).toEqual(fresh)
  expect(factoryConversationHistory(fresh,current)).toBe(fresh)
  expect(factoryConversationHistory([initial,goal,call,result],goal)).toEqual([goal,call,result])
})

it('carries only public text across adjacent continuations of the same goal',()=>{
  const source={kind:'goal',goalId:'goal-a',revision:3,round:5}
  const current={role:'user',source}
  const prior={role:'user',source:{...source,round:4}}
  const shown={role:'assistant',content:[{type:'reasoning',text:'private'},{type:'text',text:'已修正鞋底朝向。'}]}
  const tool={role:'assistant',content:[{type:'tool-call',name:'app_factory',arguments:'internal'}]}
  const continuation=messages=>previousFactoryGoalReply([...messages,current],current)
  expect(continuation([prior,shown,tool])).toBe('已修正鞋底朝向。')
  expect(continuation([prior,tool])).toBeUndefined()
  expect(continuation([shown])).toBeUndefined()
  for(const boundary of [{kind:'user'},{...prior.source,goalId:'other'},{...prior.source,revision:2},{...prior.source,round:2}]) {
    expect(continuation([prior,shown,{role:'user',source:boundary},shown])).toBeUndefined()
  }
  const priorActivation={role:'user',source:{...prior.source,revision:1}}
  const changes=['pause','resume'].map((operation,i)=>({type:'goal/change',data:{operation,goal:{id:'goal-a',revision:i+2}}}))
  expect(previousFactoryGoalReply([priorActivation,shown,current],current,changes)).toBe('已修正鞋底朝向。')
  changes[0].data.operation='update'
  expect(previousFactoryGoalReply([priorActivation,shown,current],current,changes)).toBeUndefined()
})

it('bounds historical source snapshots without changing the transcript or the current turn',()=>{
  const human = id => ({id,role:'user',source:{kind:'user'},content:[{type:'text',text:id}]})
  const exchange = (id, name='app_factory', op='read_source', isError=false) => {
    const call = {role:'assistant',content:[{type:'tool-call',id,name,arguments:JSON.stringify({op})}]}
    const tool = {role:'user',source:{kind:'tool',callId:id},content:[{type:'tool-result',toolCallId:id,isError,content:[{type:'text',
      text:JSON.stringify({source:'文'.repeat(20_000),offset:0,total:20_000})}]}]}
    return [call,tool]
  }
  const current = human('继续当前项目')
  const newest = exchange('newest')
  const prior = [human('已有任务'), ...exchange('first'), ...exchange('external','external'),
    ...exchange('failed','app_factory','read_source',true), ...newest]
  const active = [current, ...exchange('current')]
  const projected = factoryConversationHistory([...prior,...active],current)
  expect(projected).toHaveLength(prior.length+active.length)
  expect(projected[1]).toBe(prior[1])
  expect(JSON.parse(projected[2].content[0].content[0].text)).toEqual(
    {offset:0,total:20_000,note:expect.stringContaining('read_source')})
  expect(JSON.parse(prior[2].content[0].content[0].text).source).toHaveLength(20_000)
  expect(projected.slice(3)).toEqual([...prior.slice(3),...active])
})

function scenario({unbound=false,names=['app_factory','get_goal','update_goal','create_goal','bash']}={}) {
  const hooks={}, routes={}
  const session={id:'session-'+randomUUID(),header:{},events:[]}, agent={session}
  const projectId='factory-app-'+randomUUID()
  const goal={id:'goal-a',revision:1,phase:'active',activation:'armed',roundsStarted:0}
  let tool, guard, html='<html>Initial</html>', opened=0, switchProject=false
  const actions=[]
  const ctx={sessions:{get:id=>id===session.id?session:undefined},goals:{get:()=>goal},on(n,f){hooks[n]=f;return ()=>{}},
    webServer:{register({path,handler}){routes[path]=handler;return ()=>{}}},
    tools:{schemas:()=>names.map(name=>({name})),register(t){tool=t;return ()=>{}},guard(f){guard=f;return ()=>{}}}}
  const res=()=>Object.assign(new EventEmitter(),{writeHead(status,headers){this.status=status;this.headers=headers},end(){this.ended=true}})
  const rpc=(body,out=res())=>routes['/sherlock/app-factory/turn']({method:'POST',body},out)
  async function prepareGoal(sessionId) {
    opened++
    if(unbound)return {projectId:null}
    const out=res()
    let secret
    out.write=s=>{
      const m=JSON.parse(s)
      if(m.ready){secret=m.key;return}
      actions.push(m.args.op)
      if(m.args.op==='save')html=m.args.html
      void rpc({op:'ack',id:out.headers['x-app-turn'],key:secret,requestId:m.requestId,result:m.args.op==='save'?{saved:true}:{verified:true}})
    }
    await rpc({op:'open',goal:true,sessionId,prompt:'',context:{id:projectId,title:'App',html,description:'current project',mode:'author'}},out)
    return {projectId:switchProject?'factory-app-'+randomUUID():projectId,turnId:out.headers['x-app-turn']}
  }
  const dispose=registerAppFactory(ctx,{isTrustedRequest:()=>true,checkPrivate:()=>{},readBody:r=>r.body,prepareGoal})
  const human={role:'user',id:'earlier-human',source:{kind:'user'},content:[{type:'text',text:'private instructions https://github.com/private/original\n<odyssey-app-turn id="'+randomUUID()+'"/>'}]}
  session.events.push({type:'user/message',data:human})
  const request=(number,step=0,offered=names)=>hooks['agent/request-context']({agent,turn:number,step,signal:AbortSignal.timeout(3000)},()=>({messages:session.events.filter(e=>e.type==='user/message').map(e=>e.data),tools:offered.map(name=>({name})),system:'base'}))
  const exec={agent,signal:AbortSignal.timeout(3000)}
  function round(n){goal.roundsStarted=n;session.events.push({type:'user/message',data:{role:'user',id:'round-'+n,source:{kind:'goal',goalId:goal.id,revision:1,round:n},content:[{type:'text',text:'Complete the ongoing app change'}]}})}
  return {agent,goal,round,request,exec,tool,guard,dispose,actions,get html(){return html},get opened(){return opened},changeProject:()=>{switchProject=true},end:n=>hooks['session/event'](session,{type:'turn/end',data:{turn:n,reason:{kind:'stop'}}})}
}
it('explains a closed manual app connection without resending an oversized goal history or reopening tools',async()=>{
 const t=scenario()
 try{
   const events=t.agent.session.events, human=events[0].data
   for(let i=1;i<=520;i++) t.round(i)
   const current={...human,id:'current'}
   events.push({type:'user/message',data:current})
   const response=await t.request(522)
   expect(response.messages).toEqual([current])
   expect(response.tools).toEqual([])
   expect(response.system).toContain('原应用请求已关闭')
 }finally{t.dispose()}
})
it('keeps a claimed goal workspace available during a long model or tool step',async()=>{
 vi.useFakeTimers()
 const t=scenario()
 try {
  t.round(1)
  await t.request(2)
  vi.advanceTimersByTime(16*60*1000)
  await expect(t.tool.execute({op:'patch',edits:[{find:'Initial',replace:'Saved'}]},t.exec)).resolves.toMatchObject({saved:true})
  expect(t.html).toContain('Saved')
  t.end(2)
  await expect(t.tool.execute({op:'read_source'},t.exec)).rejects.toThrow()
 } finally {t.dispose();vi.useRealTimers()}
})

it('obtains the live original draft anew on two admitted goal rounds and keeps scoped goal controls available',async()=>{
 const t=scenario()
 try{
  t.round(1)
  const first=await t.request(2)
  expect(first.tools.map(x=>x.name).sort()).toEqual(['app_factory','get_goal','update_goal'])
  expect(JSON.stringify(first.messages)).not.toContain('private instructions')
  expect(JSON.stringify(first.messages)).not.toContain('private/original')
  expect(JSON.stringify(first.messages)).toContain('<html>Initial</html>')
  await expect(t.tool.execute({op:'patch',edits:[{find:'Initial',replace:'Saved'}]},t.exec)).resolves.toMatchObject({saved:true})
  await t.request(2,1)
  expect(t.opened).toBe(1)
  expect(t.guard({...t.exec,name:'bash'})).toBeTruthy()
  expect(t.guard({...t.exec,name:'get_goal'})).toBeUndefined()
  t.end(2)
  await expect(t.tool.execute({op:'read_source'},t.exec)).rejects.toThrow()
  t.round(2)
  const last=await t.request(3)
  expect(t.opened).toBe(2)
  expect(JSON.stringify(last.messages)).toContain('<html>Saved</html>')
  expect(await t.tool.execute({op:'observe',surface:'test'},t.exec)).toEqual({verified:true})
  expect(t.guard({...t.exec,name:'update_goal'})).toBeUndefined()
  t.goal.phase='complete'
  await expect(t.tool.execute({op:'save',html:'<html>Late</html>'},t.exec)).rejects.toThrow()
  expect(t.html).toBe('<html>Saved</html>')
 }finally{t.dispose()}
})
it('rejects a mismatched native project receipt and retains only goal controls actually authorized for the agent',async()=>{
 const t=scenario()
 try{
  t.changeProject();t.round(1)
  const req=await t.request(2,0,['app_factory','get_goal','bash'])
  expect(req.tools.map(s=>s.name)).toEqual(['get_goal'])
  await expect(t.tool.execute({op:'read_source'},t.exec)).rejects.toThrow()
  expect(t.guard({...t.exec,name:'bash'})).toBeTruthy()
 }finally{t.dispose()}
})

it('uses offered web tools during a bound goal and revokes them when project binding is lost',async()=>{
 const t=scenario({names:['app_factory','get_goal','update_goal','web_search','web_fetch','bash']})
 try {
   t.round(1)
   const first=await t.request(2)
   expect(first.tools.map(s=>s.name)).toEqual(['app_factory','get_goal','update_goal','web_search','web_fetch'])
   expect(t.guard({...t.exec,name:'web_search'})).toBeUndefined()
   t.end(2);t.changeProject();t.round(2)
   expect((await t.request(3)).tools.map(s=>s.name)).toEqual(['get_goal','update_goal'])
   expect(t.guard({...t.exec,name:'web_fetch'})).toBeTruthy()
 } finally {t.dispose()}
})

it('applies the actual goal objective to web access on an automatic continuation',async()=>{
 const t=scenario({names:['app_factory','get_goal','web_search','web_fetch']})
 try{
  t.goal.objective='制作离线应用，先查网上资料并核对原文。'
  t.round(1)
  expect((await t.request(2)).tools.map(s=>s.name)).toContain('web_search')
  t.end(2)
  t.goal.objective='请勿联网，仅参考本地草稿。'
  t.round(2)
  expect((await t.request(3)).tools.map(s=>s.name)).toEqual(['app_factory','get_goal'])
  expect(t.guard({...t.exec,name:'web_fetch'})).toBeTruthy()
 }finally{t.dispose()}
})

it('keeps a new unrelated goal in its normal workspace and refuses app operations for disarmed or delegated rounds', async()=>{
 const ordinary=scenario({unbound:true})
 try {
  ordinary.agent.session.events[0].data.content=[{type:'text',text:'independent human request'}]
  ordinary.round(1)
  const request=await ordinary.request(1)
  expect(request.tools.map(t=>t.name)).toContain('bash')
  expect(request.tools.map(t=>t.name)).not.toContain('app_factory')
  await ordinary.request(1,1)
  expect(ordinary.opened).toBe(1)
  expect(ordinary.guard({...ordinary.exec,name:'bash'})).toBeUndefined()
  expect(ordinary.guard({name:'other'})).toBeUndefined()
 } finally {ordinary.dispose()}
 const app=scenario()
 try {
  app.round(1)
  app.goal.activation='disarmed'
  expect((await app.request(1)).tools.map(t=>t.name)).toEqual(['get_goal','update_goal'])
  app.goal.activation='armed'
  app.agent.session.header.parentSession='another-session'
  app.round(2)
  expect((await app.request(2)).tools.map(t=>t.name)).toEqual(['get_goal','update_goal'])
  expect(app.opened).toBe(0)
  await expect(app.tool.execute({op:'save',html:'<html>Out of scope</html>'},app.exec)).rejects.toThrow()
 } finally {app.dispose()}
})
