import {expect,it} from 'vitest'
import {registerSessionCompletionNotifications} from '../packages/dsh-research-task-runtime/session-completion-notifications.js'
import {clientModeTurn,modeProfilePrompt} from '../packages/dsh-research-task-runtime/client-mode-profile.js'

const human=(text,clientMode='conversation')=>({type:'user/message',data:{id:'human',role:'user',source:{kind:'user',clientMode},content:[{type:'text',text}]}})
const answer=text=>({type:'assistant/message',data:{message:{content:[{type:'text',text}]}}})
const start={type:'turn/start',data:{turn:2}}
const end={type:'turn/end',data:{reason:{kind:'completed'}}}
const savedComponent={type:'tool/result',data:{turn:1,message:{source:{kind:'tool',callId:'call1'},content:[{type:'tool-result',toolCallId:'call1',isError:false,content:[{
  type:'text',text:JSON.stringify({capability:'conversation.components.create',requestId:'r',status:'succeeded',effect:{kind:'conversation-component',state:'saved',componentId:'timer'},data:{renderManifest:{version:1,kind:'conversation-component',componentId:'timer',sessionId:'chat',turnId:'1',requestId:'r',status:'ready'}}})
}]}]}}}
async function packet(rows) {
  let emit, result
  const events=[...rows,end].map((row,index)=>({...row,seq:index+1}))
  const session={id:'chat',header:{cwd:'/project'},events}
  const dispose=registerSessionCompletionNotifications({on(_,callback){emit=callback;return ()=>{}}},{
    env:{SHERLOCK_RESEARCH_CONTEXT_URL:'http://127.0.0.1:2456',SHERLOCK_RESEARCH_CONTEXT_TOKEN:'fixture'},
    request:async(_url,init)=>{result=JSON.parse(init.body)}
  })
  emit(session,events.at(-1))
  await new Promise(resolve=>setImmediate(resolve))
  dispose()
  expect(result.sessionId).toBe('chat')
  return result.publication
}
it('carries actual prior chat outputs, newest first, for a spoken request without a repeated file link',async()=>{
  const earlier=[start,human('做工具'),savedComponent,answer('[番茄钟](./钟.html) [说明](notes.md) [网页](https://example.com/a.html)'),end]
  const latest=[start,human('把刚才做的这个工具发布到我的应用里'),answer('请核对预览。')]
  expect(await packet([...earlier,...latest])).toEqual({intent:'publish',sources:[{kind:'file',value:'钟.html'},{kind:'component',value:'timer'}]})
  const guidance=modeProfilePrompt(clientModeTurn({id:'chat',events:latest}))
  expect(guidance).toMatch(/发布.*预览/)
  expect(guidance).toMatch(/localStorage.*storage 事件/)
})
it('prefers the file edited in this turn and excludes failed or out-of-workspace files',async()=>{
  const events=[start,human('把报表加上筛选并发布新版本'),
    {type:'tool/call',data:{callId:'write1',name:'edit_file',arguments:{path:'web/index.html'}}},
    {type:'tool/result',data:{message:{source:{callId:'write1'},content:[{type:'tool-result',isError:false}]}}},
    answer('[无关](../other.html) [配置](/project/.git/x.html)')]
  expect(await packet(events)).toEqual({intent:'update',sources:[{kind:'file',value:'web/index.html'}]})
  expect(await packet([start,human('Publish this as a new app'),answer('[project](./calculator/package.json)')]))
    .toMatchObject({intent:'new',sources:[{kind:'file',value:'calculator/package.json'}]})
})
it('ignores discussion, external releases, examples, withdrawn requests, and other workspaces',async()=>{
  for(const prompt of ['怎么发布到我的应用？','先不要发布为应用','帮我把这个项目发布到 GitHub','介绍一下「发布为应用」的作用','> 把这个发布到我的应用','这个 App 发布新版本了吗？','把它发布到应用商店','please do not publish this as an app','把这个做成工具','发布新版本\n<odyssey-app-turn id="de6ba431-6d60-46cf-a6b5-04ec63a23c81"/>'])
    expect(await packet([start,human(prompt),answer('发布为应用')]),prompt).toBeUndefined()
  expect(await packet([start,human('发布为应用'),human('算了，先放着')])).toBeUndefined()
  expect(await packet([start,human('发布为应用','research')])).toBeUndefined()
  expect(await packet([start,human('发布为应用'),end,start,answer('发布为应用')])).toBeUndefined()
})
it('routes right panel installation and removal separately from permanent deletion, always through review',async()=>{
  for(const [prompt,intent] of [
    ['把刚才开发的这个应用加入到右侧屏的加号按钮菜单里，以后方便打开','panel-add'],
    ['帮我加到右边栏的＋里','panel-add'],
    ['把这个应用添加到右侧「＋」菜单','panel-add'],
    ['把工具加到右边的“+”里','panel-add'],
    ['加到右侧','panel-add'],
    ['从右侧移除','panel-remove'],
    ['将这个应用从右边删掉','panel-remove'],
    ['从右侧「＋」菜单移除这个应用','panel-remove'],
    ['把这个工具固定到右侧栏','panel-add'],
    ['请从右侧屏的加号菜单删掉这个应用','panel-remove'],
    ['从右边的 + 菜单移除这个工具','panel-remove'],
    ['取消右侧栏固定','panel-remove'],
    ['删掉这个应用','delete'],['删除刚才发布的应用吧','delete'],
    ['Add this app to the right sidebar','panel-add'],['Remove this app from the right panel','panel-remove'],
    ['Delete this app','delete']]){
    const rows=[start,human(prompt)]
    expect(await packet(rows),prompt).toMatchObject({intent})
    expect(modeProfilePrompt(clientModeTurn({id:'chat',events:rows}))).toContain('确认')
  }
  expect(await packet([start,human('请删除应用「专注钟」')])).toMatchObject({intent:'delete',targetName:'专注钟'})
  for(const prompt of ['不要删除这个应用','如何添加到右侧栏？','在这个应用的右侧添加菜单','删除这个应用里的记录','把这个应用里的删除按钮移到右侧','清空右侧聊天记录','从右侧删除这条聊天记录','帮我把删除图标加到右侧工具栏','把筛选列表放到右边','别把它加到右侧屏','Do not remove this app from the right panel','做个计算器应用，右边增加加号按钮']){
    expect(await packet([start,human(prompt)]),prompt).toBeUndefined()
  }
})

it('reviews an explicit combined release and panel request as one transaction and accepts common plus menu wordings',async()=>{
  for(const prompt of ['改好后发布新版本并加入右侧屏的加号菜单','发布更新版本，同时添加到右边的＋菜单','Publish a new version and pin to the right sidebar']){
    const rows=[start,human(prompt),answer('[项目](./timer.html)')]
    expect(await packet(rows),prompt).toMatchObject({intent:'update',addToPanel:true,sources:[{kind:'file',value:'timer.html'}]})
    expect(modeProfilePrompt(clientModeTurn({id:'chat',events:rows}))).toContain('发布预览')
  }
  expect(await packet([start,human('把这个应用放进右侧屏的加号中')])).toMatchObject({intent:'panel-add'})
  expect(await packet([start,human('把它发布为新应用并添加到右侧栏')])).toMatchObject({intent:'new',addToPanel:true})
  expect(await packet([start,human('把刚才的小工具发布到我的应用，再放进右侧的加号菜单')])).toMatchObject({intent:'publish',addToPanel:true})
  expect(await packet([start,human('取消固定右侧栏中的应用')])).toMatchObject({intent:'panel-remove'})
})

it('resolves the last human request before runtime context and the skill catalog in a live turn',async()=>{
  const context=(kind,text)=>({type:'user/message',data:{role:'user',source:{kind},content:[{type:'text',text}]}})
  const injected=[
    context('plugin','Current runtime context. 请在预览中确认 [说明](./other.html)'),
    context('skill-catalog','<system-reminder>可用技能</system-reminder>')
  ]
  const requested=human('把刚做好的蓝莓计数器发布到我的应用，并加入右侧屏的加号菜单')
  const reply=answer('请核对 [蓝莓计数器](./index.html) 的预览。')
  expect(await packet([start,requested,...injected,reply])).toEqual({
    intent:'publish',addToPanel:true,sources:[{kind:'file',value:'index.html'}]
  })
  expect(await packet([start,human('删掉这个应用'),...injected,reply])).toMatchObject({intent:'delete'})
  expect(await packet([start,requested,human('先不用了'),...injected,reply])).toBeUndefined()
  expect(await packet([start,human('介绍应用'),context('plugin','删掉这个应用'),reply])).toBeUndefined()
  expect(await packet([start,requested,reply,end,start,...injected,reply])).toBeUndefined()
})
