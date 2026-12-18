import React from 'react'
import * as jsx from 'react/jsx-runtime'
import * as dom from 'react-dom'
import {createRoot} from 'react-dom/client'
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import {createResidentConversations} from '../../scripts/lib/resident-conversations.mjs'
import {createPendingConversation} from '../../scripts/lib/pending-conversation.mjs'

const other = new Proxy(function(){},{get:()=>other,apply:()=>other,construct:()=>({})})
const modules = name => ({react:React,'react/jsx-runtime':jsx,'react-dom':dom,'@deepseek-ai/dsh-client-ui-primitives':primitives,
  '@deepseek-ai/dsh-client-ui-attachment':{ImageGallery:()=>null},
  '@deepseek-ai/cordis':{Context:{filter:Symbol()},Service:class{constructor(ctx){this.ctx=ctx}}}})[name] ?? other
const [runtimeModule,clientModule]=window.descriptors
const runtime=runtimeModule.factory(modules)
const client=clientModule.factory(name=>name==='@deepseek-ai/dsh-client-runtime/client'?runtime:modules(name))
const ui=client.statusFixture
const noop=()=>{}
const ctx={get:()=>undefined,reflect:{provide(){}},effect:fn=>fn()??noop}
const events=new runtime.ConversationEventRegistry(ctx), views=new runtime.ConversationViewRegistry(ctx)
ui.registerConversationNodes({...ctx,conversationEvents:events,conversationViews:views})
const waits=new Map()
const hold=name=>{const gate=Promise.withResolvers();waits.set(name,gate);return gate}
const wait=async name=>{const gate=waits.get(name);if(gate)await gate.promise}
const workspace={workspaceId:'work',title:'项目',path:'/work',sessionIds:['owner','history']}
const catalog=runtime.createSnapshotStore({current:'owner',phase:'ready',byId:{owner:{id:'owner'},history:{id:'history'}},ids:['owner','history']})
const workspaces={list:runtime.createSnapshotStore({items:[workspace],phase:'ready'})}
const message={seq:0,time:1,type:'user/message',surfaceOp:'append',data:{id:'first',role:'user',source:{kind:'user'},content:[{type:'text',text:'原有项目对话'}]}}
const manager=new runtime.SessionRuntime(ctx,{sessions:{async history({sessionId}){
  await wait('history')
  return {result:{ok:true,value:{events:sessionId==='history'?[{event:message}]:[],hasMore:false}}}
}}},{},{events,views}).manager
const sessions={list:catalog,binding:id=>({session:manager.get(id)}),open:id=>catalog.set({...catalog.getSnapshot(),current:id}),
  async create({sessionId}){
    await wait('create')
    const state=catalog.getSnapshot()
    workspace.sessionIds.push(sessionId)
    catalog.set({...state,ids:[...state.ids,sessionId],byId:{...state.byId,[sessionId]:{id:sessionId,blank:true}}})
    return sessionId
  }}
let sendReceipt=()=>{}
const shells=new Map()
const shell=id=>{
  if(!shells.has(id)){
    const input=new client.SessionInputShell({actx:{get:()=>undefined},defaultSink:(text,images,_mode,admission)=>{
      const session=manager.get(id),seq=(session.windowTailSeq()??-1)+1
      if(waits.has('prepare')){
        input.setResearchContextPreparing(true)
        void (async()=>{
          await wait('prepare');sendReceipt([{type:'client-request',method:'session.prompt',rpcId:'resident-turn',payload:{sessionId:id,mode:'queue',content:[{type:'text',text}]}}])
          input.setResearchContextPreparing(false)
          await wait('ack');sendReceipt([{type:'server-response',rpcId:'resident-turn',result:{ok:true,value:{accepted:true}}}])
          await wait('settled')
          session.acceptLiveEvent({...message,seq,data:{...message.data,source:{kind:'user',rpcId:'resident-turn'},id:'user-'+seq,content:[{type:'text',text}]}})
          input.commitSend(images,admission.draft)
        })()
        return
      }
      session.acceptLiveEvent({...message,seq,data:{...message.data,id:'user-'+seq,content:[{type:'text',text}]}})
      input.commitSend(images,admission.draft)
    }})
    shells.set(id,input)
  }
  return shells.get(id)
}
const errors=[]
window.dshDesktop={async appFactoryConversations(){await wait('switch');return ['history']},appFactoryBindConversation:async()=>{}}
const route=createResidentConversations({sessions,workspaces,inputFor:shell,isPrivate:()=>true,prepare:async()=>{},doc:document,win:window,error:e=>errors.push(e.message),
  makeDraft:(entry,local,detached)=>createPendingConversation({sessions:local,workspaces,initialWorkspace:entry.workspaceId,detached,
    makeShell:deps=>new client.SessionInputShell({...deps,actx:{get:()=>undefined}}),getInput:shell,onCreated:noop,setView:noop,currentSurface:()=>document.body.dataset.workspaceSurface})})
ui.setRoute(route)
ui.watchReceipt({api:{subscribeEnvelopes(listener){sendReceipt=listener;return noop}},sessions,inputHub:{shells}})
ui.installModeWelcomeShortcuts(sessions,{shell})
const sidebar=new client.ResearchSidebarCoordinator(),registry=new client.ResearchWorkspaceRegistry(localStorage)
sidebar.sessions=sessions
sidebar.sourceWorkspaces=workspaces
const useCatalog=select=>select(React.useSyncExternalStore(catalog.subscribe,catalog.getSnapshot))
const useWorkspaces=select=>select(workspaces.list.getSnapshot())
const useStore=select=>select({view:'chat',draft:'',workspaceDrafts:{}})
const actions={select:noop,setResearchRightTab:noop,setResearchConversationUnread:noop}
const t=(key,args={})=>String(ui.zh[key]??key).replace(/\{(\w+)\}/g,(_,name)=>String(args[name]??''))
const chain=(_name,_props,options)=>options.fallback
const owners=new Map(),viewsForHome={subscribe:()=>noop,version:()=>0,list:()=>[{id:'chat',title:'对话'}]}
let ordinaryHome=false
function owner(id) {
  if(owners.has(id))return owners.get(id)
  const session=manager.get(id), input=shell(id)
  const useSession=select=>select(React.useSyncExternalStore(fn=>session.subscribe(fn),()=>session.getSnapshot()))
  const useInput=select=>select(React.useSyncExternalStore(input.state.subscribe,input.state.getSnapshot))
  function renderSlot(name,props,scope){
    // The native slot host renders a display:contents element at each of these boundaries.
    const slot=child=><div data-slot={name} style={{display:'contents'}}>{child}</div>
    if(name==='conversation.resident')return slot(<ui.ResidentConversation {...props} {...owner(scope.sessionId)}/>)
    if(name==='conversation.session' && props.residentMessagesOnly)return slot(<ui.ResidentMessages {...owner(id)} actions={actions} bindDraftMirror={noop}/>)
    if(ordinaryHome&&name==='conversation.session')return slot(<ui.ConversationSession {...owner(id)} {...props} views={viewsForHome} actions={actions} inputActions={input.actions}
      bindDraftMirror={noop} releaseSessionImages={noop} releaseResearchWorkspace={noop}/>)
    if(name==='conversation.view')return slot(<ui.ChatView {...owner(id)} chatScroll={{read:()=>null,save:noop}} openFile={noop} loadImage={noop} retryOpen={()=>{hold('history');void session.open()}} loadOlder={noop} fileMentions={()=>[]}/>)
    if(name==='conversation.chat.node' && props.node.kind==='user')return <ui.UserMessageNodeView {...props} useSession={useSession} t={t}/>
    if(name==='conversation.chat.node'&&props.node.kind==='assistant-step')
      return <ui.AssistantNodeView {...props} useTurnData={()=>undefined} fileMentions={()=>[]} t={t}/>
    if(name==='conversation.composer.bar'){
      const Bar=props.rightProjectDraft?ui.EWorkPendingInputBar:ui.InputBar
      return <Bar {...props} {...owner(id)} inputActions={input.actions} keyboard={input}
        useNotices={()=>null} useLexicon={()=>new Map()} useMenuLauncher={()=>null} useProjection={noop} resolveSubmitMode={()=> 'queue'}/>
    }
    return null
  }
  const props={sessionId:id,useSession,useSessions:useCatalog,useWorkspaces,useInput,useStore,t,renderSlot,renderSlotChain:chain}
  owners.set(id,props)
  return props
}
function Workspace(){
  const id=useCatalog(value=>value.current)
  return <>
    <main className="pI_x6G_centerCol"><ui.HomeGuideNativeOriginalConversationRoot {...owner(id)} useComposerBlock={noop} useProjection={noop}
      actions={actions} researchSidebar={sidebar} researchWorkspaces={registry}/></main>
    <aside id="odyssey-right-workspace-panel"><header>对话</header><div className="panel-body">
      <ui.ResearchSidebarConversationTab scope={{sessionId:id}} visible coordinator={sidebar}/>
    </div></aside>
  </>
}
const root=createRoot(document.getElementById('fixture'))
const dispatch=(action,detail)=>document.dispatchEvent(new CustomEvent('sherlock:'+action,{detail,cancelable:true}))
document.getElementById('create').onclick=()=>{
  hold('create')
  Object.assign(document.body.dataset,{workspaceSurface:'app-factory',appFactoryProject:'project',appFactoryNewProject:'project'})
  dispatch('app-factory-chat-scope',{projectId:'project',createSession:true})
  root.render(<Workspace/>)
}
document.getElementById('switch').onclick=()=>{
  hold('switch')
  dispatch('app-factory-open-chat',{projectId:'project',sessionId:'history'})
}
window.statusProbe={errors,readHistory(){
    ordinaryHome=true
    hold('history')
    void manager.get('history').open()
    sessions.open('history')
    root.render(<Workspace/>)
  },async home(){
    ordinaryHome=true;await manager.get('owner').open()
    manager.get('owner').handleBlank(true)
    catalog.set({...catalog.getSnapshot(),byId:{...catalog.getSnapshot().byId,owner:{id:'owner',blank:true}}})
    delete document.body.dataset.workspaceSurface
    dispatch('workspace-surface-change',{surface:'chat'});root.render(<Workspace/>)
  },modelReport(text){
    const session=manager.get(catalog.getSnapshot().current)
    const append=(type,data)=>session.acceptLiveEvent({seq:(session.windowTailSeq()??-1)+1,time:Date.now(),type,data})
    const turn=1,step=1
    append('turn/start',{turn});append('step/start',{turn,step})
    append('assistant/chunk',{turn,step,chunk:{type:'text-delta',index:0,text}})
  },holdSend(){for(const name of ['prepare','ack','settled'])hold(name)},finish(name,failure){const gate=waits.get(name);waits.delete(name);failure?gate.reject(Error(failure)):gate.resolve()},
  async openFromHistory(mode){
    await manager.get('history').open()
    sessions.open('history')
    document.body.dataset.workspaceSurface=mode
    dispatch('workspace-surface-change',{surface:mode})
    root.render(<Workspace/>)
  },
  openPending(){document.body.dataset.workspaceSurface='app-factory';dispatch('app-factory-chat-scope',{projectId:null});root.render(<Workspace/>)},
  retry(){dispatch('resident-new-chat')},reload(){hold('history');void manager.get(catalog.getSnapshot().current).resync()}}


// Exercise the native trajectory timeline control inside the same Chromium page.
let trajectoryRoot, trajectoryUI
window.statusProbe.trajectoryBoundary = loading => {
  trajectoryRoot ??= createRoot(document.body.appendChild(document.createElement('section')))
  trajectoryUI ??= window.descriptors[2].factory(modules)
  const {Boundary} = trajectoryUI
  trajectoryRoot.render(React.createElement(Boundary, {loading, onHover:noop,
    onLoad:()=>window.statusProbe.trajectoryBoundary(true)}))
}
