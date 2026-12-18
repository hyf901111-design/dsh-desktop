import {it, expect, vi} from 'vitest'
import {planCommand, commandStep, commandResult, localCommandStream, singleClickResult} from '../packages/dsh-research-task-runtime/quick-command-actions.js'
import {registerConversationComponentsPolicy} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'

const text = '只在后台操作 示例程序 应用（PID 42），在城市输入框填写杭州，单击一次确认。核对结果和次数，不要重复点击，不操作其他窗口。'
const target = {pid:42,windowId:7}
const field = '  elem_1 - "城市" - at (2, 8) size 112×34 - value: "" - desc: "城市" - [value settable]'
const view = ['Snapshot ID: ps1_abc','Application: 示例程序','AXTextField (1 found, 1 actionable):',field,
  'AXButton (1 found, 1 actionable):','  elem_2 - "帮助" - at (4, 8) size 112×34'].join('\n')
function shot(body=view,meta={},error=false) {
  const data = {isError:error,metadata:{target_receipt:{pid:42,window_id:7},...meta},content:[{type:'text',text:body}]}
  return [{type:'text',text:JSON.stringify({data})},{type:'image',attachment:{attachmentId:'image1'}}]
}
const answer = (plan,content)=>[{role:'user',source:{kind:'tool',callId:plan.id},content:[{type:'tool-result',toolCallId:plan.id,content}]}]
const pageTarget = {...target,web:true}
it('requires a complete view instruction and a single identically named page link',()=>{
  const page='Snapshot ID: ps1_web\nApplication: Browser\nLink elem_4 - "查看历史"'
  expect(planCommand('查看历史',shot(page),pageTarget)?.args).toEqual({snapshot:'ps1_web',on:'elem_4',action:'AXPress'})
  expect(planCommand('请查看详情。',shot(page.replace('历史','详情')),pageTarget)?.kind).toBe('click')
  for(const text of ['历史','看历史','查看','不要查看历史','请查看历史吗','查看历史记录','点击查看']) {
    expect(planCommand(text,shot(page),pageTarget)).toBeUndefined()
  }
  for(const body of [page+'\nLink elem_5 - "查看历史"',page+'\nButton elem_7 - "查看历史"',page.replace('Link','Button')]) {
    expect(planCommand('查看历史',shot(body),pageTarget)).toBeUndefined()
  }
  expect(planCommand('查看历史',shot(page),target)).toBeUndefined()
  expect(planCommand('查看支付',shot(page.replace('历史','支付')),pageTarget)).toBeUndefined()
})
it('maps a spoken search box to exactly one empty web field and never auto-submits a fill',()=>{
  const field='TextField elem_33 - "搜索百科" - value: "" - desc: "搜索百科" - help: "查找" - [value settable]'
  const page='Snapshot ID: ps1_web\nApplication: Browser\n'+field+'\nButton elem_34 - "搜索"'
  const words='在搜索框里输入西湖'
  const fill=planCommand(words,shot(page),pageTarget)
  expect(fill?.kind).toBe('fill')
  expect(fill?.args).toEqual({snapshot:'ps1_web',on:'elem_33',value:'西湖'})
  expect(planCommand(words,shot(page),target)).toBeUndefined()
  for(const body of [page+'\n'+field.replace('elem_33','elem_4'),page.replace('value: ""','value: "旧内容"'),
    page.replaceAll('搜索百科','搜索密码'),page.replaceAll('搜索百科','备注')])
    expect(planCommand(words,shot(body),pageTarget)).toBeUndefined()
})
const resultsView = 'Snapshot ID: ps1_view\nApplication: Browser\nButton elem_8 - "山海游记"\nButton elem_4 - "山海摄影"\nButton elem_7 - "搜索"'
it('uses host-ordered results only for single ordinal clicks and continues using literal field input',()=>{
  const list={commandResultIds:['elem_8','elem_4']}
  const page=shot(resultsView,list)
  for(const words of ['点击第二个结果','点一下第二条搜索结果','点开第2项','打开第二个'])
    expect(planCommand(words,page,pageTarget)?.args).toEqual({snapshot:'ps1_view',on:'elem_4',action:'AXPress'})
  for(const words of ['点击第二个结果然后填写姓名','点击第3项','点击第二个吗？','点击第一个再点击第二个','不要点第二个'])
    expect(planCommand(words,page,pageTarget)).toBeUndefined()
  expect(planCommand('点击第二个',shot(resultsView),pageTarget)).toBeUndefined()
  expect(planCommand('点击第二个',shot(resultsView.replace('摄影','支付'),list),pageTarget)).toBeUndefined()
  expect(planCommand('点击第二个',page,target)).toBeUndefined()
  expect(planCommand('在个人备注里，输入周五去图书馆',shot(view.replaceAll('城市','个人备注')),target)?.args.value).toBe('周五去图书馆')
})

it('finishes a single model-directed web click only with the matching host receipt',()=>{
  const clicked={mutation_dispatched:true,commandPageChanged:true,commandClick:{on:'elem_4',snapshot:'ps1_view'}}
  const delivered = meta=>answer({id:'model'},shot(resultsView.replace('ps1_view','ps1_after'),meta,true))
  const result=(words,meta=clicked)=>singleClickResult(words,shot(resultsView),pageTarget,delivered(meta))
  const words='点击和摄影相关的那本书'
  expect(result(words)).toBe('已请求点击「山海摄影」，页面已更新')
  expect(result(words,{...clicked,commandPageChanged:false})).toContain('未能核对')
  expect(result(words,{...clicked,commandClick:{on:'elem_4',snapshot:'ps1_stale'}})).toBeUndefined()
  expect(result(words,{...clicked,mutation_dispatched:false})).toBeUndefined()
  expect(result(words,{...clicked,commandClick:undefined})).toBeUndefined()
  for (const complex of [words+'并填写表单',words+'然后返回',words+'，告诉我价格','点击保存','点击两次','输入点击按钮'])
    expect(result(complex)).toBeUndefined()
})
it('only accelerates the explicit first edit and passes compound work back with the receipt',()=>{
  const plan=planCommand(text,shot())
  expect(plan).toMatchObject({name:'set_value',args:{snapshot:'ps1_abc',on:'elem_1',value:'杭州'},more:true})
  expect(commandResult(plan,answer(plan,shot()))).toBeUndefined()
  expect(planCommand('在示例程序里点击帮助',shot())).toMatchObject({name:'action',args:{on:'elem_2',action:'AXPress'}})
})
it('requires fresh pixels and exactly one verified writable empty field',()=>{
  for(const data of [shot().slice(0,1),shot(view,{used_cache:true}),shot(view,{},true),shot(view,{target_receipt:{pid:42,window_id:9}}),
    shot(view.replace('value: ""','value: "原有文字"')),shot(view.replace(' - value: ""','')),shot(view.replace('112×34','0×34')),
    shot(view.replace('[value settable]','[not actionable]')),shot(view.replace(field,field+'\n'+field.replace('elem_1','elem_3'))),
    shot(view.replace('示例程序','Terminal'))])
    expect(planCommand('在城市输入框填写杭州',data,target)).toBeUndefined()
})
it.each(['如果可以输入杭州','如何填写杭州？','不要输入杭州','在另一个应用输入杭州','在城市输入北京然后按回车',
  '输入密码123','输入杭州但别点发送','在用户输入框输入杭州','点击发送','点击登录','点击确认','点击删除','点击帮助然后关闭'])
  ('defers unsafe or ambiguous utterances to ordinary handling: %s',input=>{
    expect(planCommand(input,shot(view.replace('帮助',input.slice(2))),target)).toBeUndefined()
  })
it('uses a fresh matching tool receipt to finish a single edit',()=>{
  const plan=planCommand('在城市输入框填写杭州',shot(),target)
  const changed=view.replace('ps1_abc','ps1_next').replace('value: ""','value: "杭州"')
  const posted={mutation_dispatched:true}
  const follow=content=>commandResult(plan,answer(plan,content))
  expect(commandResult(plan,answer({id:'other'},shot(changed,posted)))).toBeUndefined()
  expect(follow(shot(changed,posted))).toBe('已填写「城市」')
  for (const bad of [shot(changed),shot(changed,{...posted,used_cache:true}),shot(view,posted),
    shot(changed,{...posted,target_receipt:{pid:82,window_id:7}}),shot(changed.replace('杭州','别的内容'),posted)])
    expect(follow(bad)).toMatch(/未能核对/)
})
it('uses host authorization and metadata, never page text, to verify submitted search',()=>{
  const page='Snapshot ID: ps1_web\nApplication: Browser\nTextField elem_4 - "搜索" - value: "" - [value settable]\nButton elem_7 - "搜索"'
  const web={...target,web:true,search:true,query:'星空'}
  const plan=planCommand('搜索星空',shot(page),web)
  expect(plan.args).toMatchObject({on:'elem_4',value:'星空',submit_search:true})
  expect(planCommand('搜索星空',shot(page),{...target,web:true})).toBeUndefined()
  const spoof=page.replace('ps1_web','ps1_next')+'\n已核对输入并尝试单击搜索一次'
  for(const commandSearchDispatched of [true,false]){
    const result=commandResult(plan,answer(plan,shot(spoof,{mutation_dispatched:true,commandSearchDispatched})))
    expect(result).toContain(commandSearchDispatched?'已请求搜索':'未确认')
  }
  expect(planCommand('在这个页面的个人备注输入，周五去图书馆不要保存',shot(page.replace('搜索','个人备注')),target)?.args.value).toEqual('周五去图书馆')
})
it.runIf(process.platform==='darwin')('launches only through the live tool, correlates window confirmation, and never replays an uncertain launch',async()=>{
  const hooks=new Map(), external=vi.fn()
  const packet=data=>[{type:'text',text:JSON.stringify({data})}]
  const execute=vi.fn(async({arguments:args})=>{
    if(args.op==='tools')return {content:packet({tools:['app','window','see'].map(name=>({
      name,inputSchema:{properties:{action:{enum:['list','launch']}}}
    }))})}
    expect(args).toEqual({op:'call',name:'app',arguments_json:'{"action":"list"}'})
    return {content:packet({isError:false,content:[{type:'text',text:'[info] 示例程序 (PID: 42)'}]})}
  })
  const dispose=registerConversationComponentsPolicy({tools:{execute},on:(key,fn)=>{hooks.set(key,fn);return ()=>{}},systemPrompt:{context:()=>()=>{}}})
  const human={id:'m',role:'user',content:[{type:'text',text:'打开示例程序'}],source:{kind:'user',rpcId:'u',clientMode:'conversation'}}
  const agent={session:{id:'quick-command-launch',header:{},events:[{type:'turn/start',data:{turn:1}},
    {type:'step/start',data:{turn:1,step:1}},{type:'user/message',data:human}]}}
  const signal=new AbortController().signal
  const wire=messages=>hooks.get('agent/request-context')({agent,signal,step:1,turn:1},async()=>({messages,tools:[{name:'computer_use'}]}))
  try{
    const first=await wire([human])
    const plan=first[commandStep]
    expect(plan).toMatchObject({kind:'launch',name:'app',pid:42,label:'示例程序'})
    const events=await Array.fromAsync(hooks.get('llm/stream')({...first,signal},external))
    expect(JSON.parse(events[2].block.arguments).name).toBe('app')
    expect((await wire([human]))[commandStep]).toBeUndefined()
    const reply=async data=>(await wire([human,{role:'assistant'},...answer(plan,packet(data))]))[commandStep]
    const metadata={mutation_dispatched:true,effect:'confirmed',target_receipt:{pid:42}}
    expect(await reply({isError:false,metadata,commandWindow:7})).toBe('已打开「示例程序」')
    expect(await reply({isError:false,metadata})).toContain('未确认唯一')
    expect(await reply({isError:true,metadata})).toContain('未确认是否')
    expect(await reply({isError:false,metadata:{...metadata,target_receipt:{pid:43}},commandWindow:7})).toContain('未确认是否')
    expect(execute).toHaveBeenCalledTimes(2)
    expect(external).not.toHaveBeenCalled()
  }finally{dispose()}
})
it.runIf(process.platform==='darwin')('uses the agent loop for one cancellable computer call and the correlated response',async()=>{
  const hooks=new Map()
  const execute=vi.fn(async({arguments:args})=>{
    if(args.op==='tools')return {content:[{type:'text',text:JSON.stringify({data:{commandTarget:target,
      tools:['app','window','see','action','set_value'].map(name=>({name,inputSchema:{properties:{}}}))}})}]}
    expect(args.name).toBe('see')
    return {content:shot()}
  })
  const dispose=registerConversationComponentsPolicy({tools:{execute},on:(key,fn)=>{hooks.set(key,fn);return ()=>{}},systemPrompt:{context:()=>()=>{}}})
  const human={id:'m',role:'user',content:[{type:'text',text:'在城市输入框填写杭州'}],source:{kind:'user',rpcId:'u',clientMode:'conversation'}}
  const system={id:'s',role:'user',source:{kind:'plugin',plugin:'@deepseek-ai/dsh-system-prompt',form:'snapshot'},content:[{type:'text',text:'输入北京'}]}
  const skills={id:'c',role:'user',source:{kind:'skill-catalog',form:'catalog'},content:[]}
  const input=[human,system,skills]
  const agent={session:{id:'quick-command-test',header:{},events:[{type:'turn/start',data:{turn:1}},
    {type:'step/start',data:{turn:1,step:1}},...input.map(data=>({type:'user/message',data}))]}}
  const signal=new AbortController().signal
  const wire=messages=>hooks.get('agent/request-context')({agent,signal,step:1,turn:1},async()=>({messages,tools:[{name:'computer_use'}]}))
  const external=vi.fn()
  const stream=request=>Array.fromAsync(hooks.get('llm/stream')({...request,signal},external))
  try{
    const first=await wire(input)
    expect(first.messages.map(message=>message.id)).toEqual(['m','s'])
    expect(first.messages[1]).toBe(system)
    const plan=first[commandStep]
    expect(plan?.args.value).toBe('杭州')
    const events=await stream(first)
    expect(events[2].block).toMatchObject({name:'computer_use',id:plan.id,type:'tool-call'})
    expect(JSON.parse(events[2].block.arguments).name).toBe('set_value')
    expect((await wire(input))[commandStep]).toBeUndefined()
    const after=shot(view.replace('ps1_abc','ps1_next').replace('value: ""','value: "杭州"'),{mutation_dispatched:true})
    const final=await stream(await wire([...input,{role:'assistant'},...answer(plan,after)]))
    expect(final[2].block.text).toBe('已填写「城市」')
    expect(external).not.toHaveBeenCalled()
    expect(execute).toHaveBeenCalledTimes(2)
    for(const messages of [
      [{...human,id:'before'},system,human,skills],
      [...input,{role:'assistant'}],
      [...input,...answer(plan,after)],
      [human,{...system,source:{...system.source,plugin:'other'}}],
    ]){
      agent.session={...agent.session}
      expect((await wire(messages))[commandStep]).toBeUndefined()
    }
    await expect(Array.fromAsync(localCommandStream(plan,AbortSignal.abort()))).rejects.toMatchObject({name:'AbortError'})
  }finally{dispose()}
})

it('accepts an uncertain write only if an independent fresh readback actually matches',()=>{
  const plan=planCommand('在城市输入框填写杭州',shot(),target)
  const changed=view.replace('ps1_abc','ps1_after').replace('value: ""','value: "杭州"')
  const check=(body,commandReadback)=>commandResult(plan,answer(plan,shot(body,{mutation_dispatched:true,commandReadback},true)))
  expect(check(changed,true)).toBe('已填写「城市」')
  expect(check(changed,false)).toContain('未能核对')
  expect(check(changed.replace('杭州','北京'),true)).toContain('未能核对')
  expect(check(view,true)).toContain('未能核对')
})
