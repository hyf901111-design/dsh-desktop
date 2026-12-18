import {isResearchGenerationPending,isHomeWorkbenchPlaceholder,isResearchGenerationActive} from '../../src/shared/research-generation-activity.mjs'
import {createResidentConversations} from './resident-conversations.mjs'
import {transferFactoryWorkspaceDraft} from './factory-workspace-draft.mjs'
import {classifyResearchCreationRequest} from '../../packages/dsh-research-task-runtime/component-delivery-intent.js'
import {createWorkspaceAgentGlow,isNoteWorkspaceOperation,useWorkspaceAgentGlow,workspaceAgentActivity,workspaceAgentToolMatches,workspaceAgentWorkbenchActive} from './workspace-agent-activity.mjs'

function ResidentMessages({sessionId,useStore,actions,renderSlot,bindDraftMirror}) {
  const draft = useStore(s => s.draft), drafts = useStore(s => s.workspaceDrafts)
  react.useLayoutEffect(() => bindDraftMirror(actions.setDraft,'chat',draft,drafts), [sessionId,bindDraftMirror])
  return renderSlot('conversation.view',{}, {only:'chat'})
}

// The panel still owns both DOM hosts. Its right-hand SessionProvider supplies
// the original chat timeline, native composer, draft, model and send actions.
function ResidentFactoryWorkspace({sessionId,useSessions,useWorkspaces,slot,t,disabled}) {
  const workspaces = useWorkspaces(state => state)
  const cwd = useSessions(state => state.byId[sessionId]?.cwd)
  const workspace = workspaces.items.find(item => item.sessionIds.includes(sessionId)) ??
    workspaces.items.find(item => cwd && item.path === cwd)
  const [open, setOpen] = react.useState(false), [switching, setSwitching] = react.useState(false)
  const anchor = react.useRef(null)
  const busy = disabled || switching || workspaces.phase !== 'ready'
  const pick = async workspaceId => {
    setOpen(false)
    anchor.current?.focus({preventScroll:true})
    if (busy || workspaceId === (workspace?.workspaceId ?? null)) return
    setSwitching(true)
    try { await eworkResidentChats.selectFactoryWorkspace(sessionId, workspaceId) }
    catch (failure) { sherlockBoardsAdapter?.showError(failure) }
    finally { setSwitching(false) }
  }
  return react.createElement('div',{className:ConversationRoot_module_css_default.heroWorkspaceRow,
    'data-odyssey-composer-workspace':'','data-research-empty-workspace-row':true},
    react.createElement(ComposerWorkLocation),
    react.createElement(ComposerProjectPicker,{buttonRef:anchor,label:workspace?.title,menuOpen:open,
      disabled:busy,onClick:()=>setOpen(!open),onClear:workspace&&!busy?()=>pick(null):undefined,t}),
    slot('conversation.hero.workspace',{open:open&&!busy,anchorRef:anchor,selectedId:workspace?.workspaceId,
      allowStandalone:true,onPick:pick,onClose:()=>setOpen(false)}))
}
function ResidentWorkspaceSkeleton() {
  const h = react.createElement
  return h('div',{className:ConversationRoot_module_css_default.heroWorkspaceRow,
    'data-odyssey-composer-workspace':'','data-mode-loading-workspace':'','aria-hidden':true},h('i'),h('i'))
}

function ResidentWelcomeSkeleton({mode,sessionId,label,residentStatus}) {
  const h = react.createElement
  const factoryMode = react.useSyncExternalStore(subscribeFactoryWelcomeMode,eworkFactoryWelcomeMode,eworkFactoryWelcomeMode)
  const hasPresentation = usePresentationDocument(sessionId)
  const language = react.useSyncExternalStore(subscribeEWorkModeLocale,eworkModeLocale,eworkModeLocale)
  const welcomeMode = mode === 'app-factory' ? factoryMode : mode
  const image = welcomeMode === 'image-factory'
  const standalone = welcomeMode === 'chat'
  const actions = standalone ? 0 : image ? 2 : welcomeMode === 'presentation' && !hasPresentation ? 1 : 3
  const copy = image
    ? (() => {
        const [title,description] = eworkImageFactoryWelcomeCopy(eworkImageFactory?.getSnapshot()?.current,language === 'en')
        return {heading:[title],body:[description]}
      })()
    : eworkModeWelcome[welcomeMode]?.[language]
  const lines = (tag, content, widths, className) => h(tag,{className}, content.map((line,index) =>
    h('span',{key:line,style:{'--welcome-placeholder-width':widths[index]}},h('span',null,line))))
  return h('div',{className:'ew-sheet-welcome','data-mode-welcome-skeleton':welcomeMode,
    'data-fit-panel-welcome':['app-factory','app-factory-run','browser','knowledge','messaging','scheduled','integrations'].includes(welcomeMode)?'':undefined,
    'data-resident-conversation-status':residentStatus?'':undefined,role:'status','aria-label':label,'aria-busy':true},
    h('div',{className:'ew-sheet-welcome-content','aria-hidden':true},
      lines('h2',copy?.heading??[''],['58%','75%'],'ew-welcome-placeholder-title'),
      copy && lines('p',copy.body,['94%','71%'],'ew-welcome-placeholder-copy'),
      h('div',{className:'ew-sheet-welcome-actions'},['49%','63%','55%'].slice(0,actions).map(width =>
        h('div',{key:width,className:'ew-sheet-welcome-action ew-welcome-placeholder-action'},
          h('i',{className:'ew-skeleton-block'}),h('span',{className:'ew-skeleton-block',style:{'--welcome-placeholder-width':width}}))))))
}

function ResidentConversation({sessionId,mode,owner,composerHost,seatResizeRef,renderSlot,renderSlotChain,useSession,useSessions,useWorkspaces,useInput,t,researchWorkspaces,researchFileReferences,researchArtifactReferences}) {
  const session = useSession(s => s), input = useInput(s => s), zone = {session,input}
  const slot = (key, props) => renderSlot(key,props,{sessionId})
  const chain = (key, props, options) => renderSlotChain(key,props,{...options,sessionId})
  const submitting = react.useSyncExternalStore(NativeConversationSubmissions.subscribe,()=>!!NativeConversationSubmissions.read(sessionId))
  const showWelcomeSkeleton = session.openState === 'loading' && session.chat.order.length === 0
  const vacant = !submitting && !input.researchContextPreparing && input.phase !== 'adjudicating' && input.phase !== 'submitting' &&
    session.openState !== 'loading' && session.openState !== 'error' &&
    !session.running && !session.queue.length && !session.chat.order.some(key => {
      const node = session.chat.nodes.get(key)
      return node?.kind === 'user' || node?.kind === 'steering' || node?.kind === 'assistant'
    })
  const workspace = mode === 'research' && owner ? researchWorkspaces.for(owner) : undefined
  const bar = slot('conversation.composer.bar',{
    variant:'composer',eworkSpreadsheet:mode === 'spreadsheet',eworkPresentation:mode === 'presentation',
    eworkWorkspaceDocument:owner,eworkResidentNoteContext:mode==='notes',
    eworkImageFactory:mode === 'image-factory',researchCanvasWorkspace:workspace,
    researchFileReferences,researchArtifactReferences,
    overlay:slot('conversation.input.overlay',zone),leftItems:slot('conversation.input.left',zone),
    rightItems:slot('conversation.input.right',zone),footer:slot('conversation.composer.dock',zone)
  })
  const composer = react.createElement(ComposerSurface,{zone,hero:false,research:mode === 'research',researchEmpty:vacant,
    heroWorkspaceRow:mode === 'app-factory' && !session.pending?.length &&
      (showWelcomeSkeleton ? react.createElement(ResidentWorkspaceSkeleton) :
        vacant && react.createElement(ResidentFactoryWorkspace,{key:sessionId,sessionId,useSessions,useWorkspaces,slot,t,
          disabled:input.phase === 'adjudicating' || input.phase === 'submitting' || input.researchContextPreparing})),
    inputBar:bar,pending:session.pending||[],session,renderSlot:slot,renderSlotChain:chain,seatResizeRef,t})
  const welcome = mode === 'app-factory' ? react.createElement(EWorkFactoryWelcome,{sessionId}) :
    mode === 'image-factory' ? react.createElement(EWorkImageFactoryWelcome) :
    eworkModeWelcome[mode] ? react.createElement(EWorkModeWelcome,{sessionId,mode}) :
    react.createElement('div',{className:'sRp_emptyState','data-research-empty-state':''},document.documentElement.dataset.odysseyLocale === 'en' ? 'Start new work' : '开始一项新工作')
  return react.createElement(react.Fragment,null,
    showWelcomeSkeleton && react.createElement(ResidentWelcomeSkeleton,{mode,sessionId,label:t('chat.loadingHistory')}),
    vacant && welcome,slot('conversation.session',{residentMessagesOnly:true}),
    react_dom.createPortal(composer,composerHost))
}

const MARKER='/* ework:resident-conversations:undo */'
const END='/* ework:resident-conversations:end */'
function replaceOne(source,before,after) {
  const start=source.indexOf(before)
  if (start<0) throw Error('Resident conversation anchor missing: '+before.slice(0,104))
  return source.slice(0,start)+after+source.slice(start+before.length)
}
export function stripResidentConversationClient(source) {
  const at=source.indexOf(MARKER)
  if (at<0) return source
  const end=source.indexOf(END,at)
  if (end<0) throw Error('Resident conversation restore record missing')
  const edits=JSON.parse(source.slice(at+MARKER.length,end))
  source=source.slice(0,at)+source.slice(end+END.length)
  for (const [before,after] of edits.reverse()) source=replaceOne(source,after,before)
  return source
}
export function patchResidentConversationClient(input) {
  let source=stripResidentConversationClient(input)
  const edits=[]
  const change=(before,after)=>{source=replaceOne(source,before,after);edits.push([before,after])}
  const before=(marker,code)=>change(marker,code+'\n'+marker)
  const after=(marker,code)=>change(marker,marker+'\n'+code)
  before('function HomeGuideNativeOriginalConversationRoot(',[
    'let eworkResidentChats;',ResidentMessages.toString(),ResidentFactoryWorkspace.toString(),ResidentWorkspaceSkeleton.toString(),ResidentWelcomeSkeleton.toString(),ResidentConversation.toString(),
    isNoteWorkspaceOperation.toString(),workspaceAgentToolMatches.toString(),workspaceAgentActivity.toString(),
    'const workspaceAgentWorkbenchActive=(()=>{'+[isResearchGenerationPending,isHomeWorkbenchPlaceholder,isResearchGenerationActive].map(fn=>fn.toString()).join('\n')+'\nreturn '+workspaceAgentWorkbenchActive.toString()+'})();',
    createWorkspaceAgentGlow.toString(),useWorkspaceAgentGlow.toString(),
    'const classifyWorkspaceAgentRequest='+classifyResearchCreationRequest.toString()+';'
  ].join('\n'))
  after('const pending=makePending(conversationOptions);',`
 const resident=(${createResidentConversations.toString()})({
  sessions,workspaces,doc:document,win:window,standalone:conversationOptions.standaloneDirectory,
  transferFactoryWorkspaceDraft:${transferFactoryWorkspaceDraft.toString()},
  inputFor:id=>inputHub.shell(id),prepare:async id=>{await preferences.apply(id)},
  error:failure=>sherlockBoardsAdapter?.showError(failure),
  isPrivate:id=>/^session-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)&&!sherlockShared(id)&&!sherlockBoardsAdapter?.isBoardOnly(id),
  makeDraft(entry,local,detached){
   const draft=makePending({...conversationOptions,sessions:local,initialWorkspace:entry.workspaceId,detached,
    initializeWorkspaceSession:undefined,onCreated:()=>{},setView:()=>{},prepareInput:undefined,prepareSession:undefined,
    getInput:id=>inputHub.shell(id)});
   draft.preferences=preferences;return draft
  }
 });
 eworkResidentChats=resident;`)
  after('return()=>{offSettings();','resident.dispose();if(eworkResidentChats===resident)eworkResidentChats=undefined;')
  before('const locksRightProject=',`
 const residentEligible=sidebarMode&&!subagentPanel&&(composerApp==='session-project-welcome'||rightProjectMode==='chat'&&eworkResidentChats?.hasChatHandoff(sessionId)||['research','notes','spreadsheet','presentation','browser','knowledge','image-factory','app-factory','messaging','scheduled','integrations'].includes(rightProjectMode));
 react.useSyncExternalStore(eworkResidentChats?.subscribe||(()=>()=>{}),eworkResidentChats?.snapshot||(()=>0));
 const resident=residentEligible?eworkResidentChats?.read(rightProjectMode,sessionId,messagingThread):undefined;
 const scopedResident=resident?.id;
 const awaitingResident=resident?.loading||!!resident?.failure;
 const loadingWelcomeMode=projectWelcomeMode||rightProjectMode;
 const loadingRightWelcome=residentEligible&&!scopedResident&&openState==='loading'&&!session.chat.order.length;
 const workspaceAgentMode=residentEligible&&!boundProjectWelcome&&(!composerApp||browserAppActive||composerApp==='notes')?rightProjectMode:undefined;
 const workspaceAgentSession=scopedResident&&scopedResident!==sessionId?eworkResidentChats?.sessionFor(scopedResident):undefined;
 const subscribeWorkspaceAgent=react.useCallback(notify=>workspaceAgentSession?.subscribe(notify)||(()=>{}),[workspaceAgentSession]);
 const readWorkspaceAgent=snapshot=>workspaceAgentActivity(snapshot,workspaceAgentMode,runningTurnInfo,(chat,turn)=>
  researchPlanningRequest(chat.order,chat.nodes,turn,classifyWorkspaceAgentRequest,parts=>parseResearchPrompt(contentParts(parts).text).text,true)?.kind==='workbench');
 const scopedWorkspaceAgent=react.useSyncExternalStore(subscribeWorkspaceAgent,()=>readWorkspaceAgent(workspaceAgentSession?.getSnapshot()));
 const subscribeWorkspacePlanning=react.useCallback(notify=>{
  window.addEventListener('odyssey:creation-progress',notify);
  window.addEventListener('ework:research-replay-state',notify);
  return ()=>{window.removeEventListener('odyssey:creation-progress',notify);window.removeEventListener('ework:research-replay-state',notify);};
 },[]);
 const workspaceWorkbenchPending=react.useSyncExternalStore(subscribeWorkspacePlanning,()=>workspaceAgentMode==='research'&&(
  workspaceAgentWorkbenchActive(odysseyCreationIntents.get(sessionId),researchWorkspaceSnapshot2.artifacts,window.__eworkResearchReplayStates?.get(sessionId)?.playing)||
  workspaceAgentWorkbenchActive(odysseyCreationIntents.get(scopedResident),[])));
 const workspaceAgentScope=workspaceAgentMode&&JSON.stringify([workspaceAgentMode,sessionId,scopedResident,browserTabId]);
 const workspaceAgentPhase=useWorkspaceAgentGlow(workspaceAgentScope,!awaitingResident&&(workspaceWorkbenchPending||
  (scopedResident&&scopedResident!==sessionId ? scopedWorkspaceAgent : readWorkspaceAgent(session))));`)
  after('"data-ework-turn-session": subagentPanel ? void 0 : sessionId,',`
    "data-ework-session-opening": !subagentPanel && openState==='loading' ? true : undefined,
    "data-ework-workspace-agent": workspaceAgentPhase ? workspaceAgentMode : undefined,
    "data-ework-workspace-agent-phase": workspaceAgentPhase,`)
  change('const rightProjectDraft=rightProjectContext&&rightDraft?', 'const projectPickerDraft=rightProjectContext&&rightDraft?')
  before('const rightPending=rightProjectDraft?.pending;',`
 const rightProjectDraft=resident ? (!resident.id&&resident.pending?resident:undefined) : projectPickerDraft;
 const nativeWorkspace=projectPickerDraft?.workspaceId!==undefined?projectPickerDraft.workspaceId
  :sessionId===undefined?pendingChatState?.workspaceId:sessionWorkspace?.workspaceId??workspaces.items.find(item=>cwd&&item.path===cwd)?.workspaceId??(workspaces.phase==='pending'?undefined:null);
 // A launcher inherits the workspace, never the open document's conversation.
 // A top tab and an explicit history selection still bind to their owner.
 const independentLaunch=(rightProjectMode==='knowledge'||rightProjectMode==='browser')&&
  sessionId!==undefined&&!sessionScopedWorkspace&&launchWorkspaceId!==undefined;
 const residentWorkspace=rightProjectMode==='messaging'?null:
  independentLaunch&&!projectPickerDraft?launchWorkspaceId:nativeWorkspace;
 const residentTabId=rightProjectMode==='messaging'?messagingThread:browserTabId;
 react.useLayoutEffect(()=>{
  if(subagentPanel)return;
  eworkResidentChats?.present(residentEligible?{mode:rightProjectMode,owner:sessionId,tabId:residentTabId,
   workspaceId:residentWorkspace,independentLaunch,vacant:conversationVacant||pendingConversation,pending:!!projectPickerDraft}:undefined);
 },[subagentPanel,residentEligible,rightProjectMode,sessionId,residentTabId,residentWorkspace,independentLaunch,conversationVacant,pendingConversation,projectPickerDraft]);`)
  change('const composerPortal = (0, react_dom.createPortal)(composerSurface, composerPortalHost);',`const composerPortal = scopedResident ? null : (0, react_dom.createPortal)(awaitingResident
    ? resident.loading ? react.createElement('div',{'data-odyssey-composer-project':'','aria-hidden':true},
        resident.placeholder && react.createElement(ResidentWorkspaceSkeleton),
        react.createElement('div',{className:'uV2eYG_card','data-mode-loading-composer':''},
          react.createElement('i'),react.createElement('span',null,react.createElement('i'),react.createElement('i'),react.createElement('i')))) : null
    : composerSurface,composerPortalHost);`)
  after('const researchConversationPortal = sidebarMode && researchSidebarSnapshot.conversationHost !== null ? (0, react_dom.createPortal)(',`awaitingResident ? resident.loading
     ? react.createElement(ResidentWelcomeSkeleton,{mode:loadingWelcomeMode,sessionId,residentStatus:true,
         label:resident.placeholder&&document.documentElement.dataset.odysseyLocale==='en'
           ? 'Creating a conversation for the new app…'
           : resident.placeholder ? '正在创建新应用会话…' : t('chat.loadingHistory')})
     : react.createElement('div',{role:'status','data-resident-conversation-status':'',className:ChatView_module_css_default.openError},
         resident.placeholder?'新应用会话创建失败，请在加号菜单重试。':'项目对话读取失败，请在加号菜单重试。')
   : scopedResident ? renderSlot('conversation.resident',{mode:rightProjectMode,owner:sessionId,composerHost:composerPortalHost,seatResizeRef,renderSlot,renderSlotChain,researchFileReferences,researchArtifactReferences},{sessionId:scopedResident})
   : loadingRightWelcome ? react.createElement(ResidentWelcomeSkeleton,{mode:loadingWelcomeMode,sessionId,label:t('chat.loadingHistory')})
   : resident?.pending&&['knowledge','browser','messaging','scheduled','integrations'].includes(rightProjectMode) ? react.createElement(EWorkModeWelcome,{mode:rightProjectMode,pending:true})
   : resident?.pending&&rightProjectMode==='app-factory' ? react.createElement(EWorkFactoryWelcome,{pending:true})
   : `)
  change("children:{...odysseyConversationOptions.children,'conversation.subagent.panel':", "children:{...odysseyConversationOptions.children,'conversation.resident':{kind:'single',scope:'session'},'conversation.subagent.panel':")
  after("slots.register({...odysseyConversationOptions,name:'conversation.subagent.panel',children:undefined},ConversationRoot);",
    "slots.register({...odysseyConversationOptions,name:'conversation.resident',children:undefined},ResidentConversation);")
  change('}, ConversationSession);','},props=>react.createElement(props.residentMessagesOnly?ResidentMessages:ConversationSession,props));')
  change('}, pendingView)\n  globalThis[', '}, pendingView ?? eworkResidentChats?.modeFor(id))\n  globalThis[')
  const capability='if(live&&current===visible()){boundMode=current;await bridge.bind({sessionId,mode:current,active:true})}'
  change(capability,`if(live&&current===visible()){
   const surface=document.body.dataset.workspaceSurface;
   const rightMode=current==='image'?'image-factory':current==='conversation'?(surface==='app-factory'?'app-factory':'chat'):current;
   const rightId=eworkResidentChats?.active(rightMode);
   boundMode=current;await bridge.bind({sessionId,mode:current,active:true,...rightId&&rightId!==sessionId?{conversationId:rightId}:{}});
  }`)
  after("document.addEventListener('sherlock:workspace-surface-change',bind);","document.addEventListener('sherlock:resident-chat-change',bind);")
  after("document.removeEventListener('sherlock:workspace-surface-change',bind);","document.removeEventListener('sherlock:resident-chat-change',bind);")
  const scopeAtSend="const residentSendMode=eworkResidentChats?.modeFor(session.sessionId);"
  before('const ownsWorkspaceDraft=()',scopeAtSend)
  change('const ownsWorkspaceDraft=()=>!admissionShell||','const ownsWorkspaceDraft=()=> (!residentSendMode||residentSendMode===eworkResidentChats?.modeFor(session.sessionId))&&(!admissionShell||')
  change('admissionShell.snapshot.draftRev===admissionSnapshot.draftRev);','admissionShell.snapshot.draftRev===admissionSnapshot.draftRev));')
  const canvasOwner="(eworkResidentChats?.ownerFor(session.sessionId,'research')??session.sessionId)"
  change('const workspace = this.researchWorkspaces.for(session.sessionId);\n\t\t\t\tconst researchActive', 'const workspace = this.researchWorkspaces.for('+canvasOwner+');\n\t\t\t\tconst researchActive')
  change("await window.dshDesktop?.researchCanvasActions?.bind({sessionId:session.sessionId,selectedIds:", "await window.dshDesktop?.researchCanvasActions?.bind({...(eworkResidentChats?.researchCanvasBinding(session.sessionId)??{sessionId:session.sessionId}),selectedIds:")
  change('=== controller && this.researchActiveSessions.has(session.sessionId) &&','=== controller && (this.researchActiveSessions.has(session.sessionId)||eworkResidentChats?.active("research")===session.sessionId) &&')
  const browserCheck="this.rootCtx.get('sessions')?.list.getSnapshot().current"
  const browserStart="!session.getSnapshot?.()?.subagent && "+browserCheck+"===session.sessionId"
  change(browserStart,"!session.getSnapshot?.()?.subagent && (eworkResidentChats?.active('browser')??"+browserCheck+")===session.sessionId")
  change("document.body.dataset.workspaceSurface!=='browser'||"+browserCheck+"!==session.sessionId","document.body.dataset.workspaceSurface!=='browser'||(eworkResidentChats?.active('browser')??"+browserCheck+")!==session.sessionId")
  for(const [name,mode] of [['Presentation','presentation'],['Spreadsheet','spreadsheet']]) {
    const dataset='document.body.dataset.ework'+name+'Session'
    const owner="(eworkResidentChats?.ownerFor(session.sessionId,'"+mode+"')??session.sessionId)"
    change("if(clientMode==='"+mode+"' && "+dataset+'===session.sessionId){',"if(clientMode==='"+mode+"' && "+dataset+'==='+owner+'){')
    change('await window.dshDesktop.'+mode+'Admission(session.sessionId,','await window.dshDesktop.'+mode+'Admission('+owner+',')
    const guard=dataset+'!==session.sessionId'
    change(guard,dataset+'!=='+owner)
  }
  const marks="if(presentationMarks?.length && document.body.dataset.eworkPresentationSession===session.sessionId)"
  change(marks,"if(presentationMarks?.length && document.body.dataset.eworkPresentationSession===(eworkResidentChats?.ownerFor(session.sessionId,'presentation')??session.sessionId))")
  change('sessionId:session.sessionId,documentId:presentationMarks[0].documentId','sessionId:document.body.dataset.eworkPresentationSession,documentId:presentationMarks[0].documentId')
  return source+MARKER+JSON.stringify(edits).replaceAll('*/','*\\/')+END
}

export function patchResidentConversationMenu(source) {
  const marker='/* ework:resident-new-chat-menu */'
  const start=source.indexOf('function TabBar(props) {'),end=source.indexOf('\n\t\t//#endregion',start)
  if(start<0||end<0) throw Error('Resident conversation tab menu missing')
  let bar=source.slice(start,end)
  const menuIcon='icon:researchTabIcon(residentChat,react_jsx_runtime.jsx)'
  const eligible='const canStartResident=!!residentChat&&!!residentMode;'
  const menuAction="if(id==='sherlock-new-resident-conversation'&&canStartResident)"
  if(bar.includes(marker)) {
    if(!bar.includes(menuIcon)) bar=replaceOne(bar,'icon:getTabIcon(residentChat)',menuIcon)
    bar=bar.replace("label:systemEnglish?'New chat':'新对话'", "label:systemEnglish?'New work':'新建工作'")
    if(bar.includes('onActivate(residentChat.id);')) {
      bar=replaceOne(bar,'onActivate(residentChat.id);','onActivate(residentChat.id,true);')
    }
  } else {
    const anchor="const residentChat = tabs.find(tab => tab.id === 'sherlock-research-conversation');"
    bar=replaceOne(bar,anchor,anchor+`
    ${marker}
    const residentMode=react.useSyncExternalStore(fn=>{
      document.addEventListener('sherlock:resident-chat-change',fn);
      return()=>document.removeEventListener('sherlock:resident-chat-change',fn);
    },()=>document.body.dataset.eworkResidentChatMode,()=>undefined);
    ${eligible}
    const startResidentChat=()=>{
      onActivate(residentChat.id,true);
      document.dispatchEvent(new CustomEvent('sherlock:resident-new-chat',{cancelable:true}));
    };`)
    const opts='items: newTabOptions.map((option) => ({'
    bar=replaceOne(bar,opts,`items:(canStartResident?[{id:'sherlock-new-resident-conversation',label:systemEnglish?'New work':'新建工作',${menuIcon}},...newTabOptions]:newTabOptions).map((option) => ({`)
    bar=replaceOne(bar,'onNewTab(id);',`${menuAction} startResidentChat(); else onNewTab(id);`)
  }
  // Existing installs may still have the standalone button next to the Work tab.
  if(bar.includes('data-odyssey-new-app-session')) {
    bar=replaceOne(bar,`
    const newChatLabel=systemEnglish?'New conversation in this app':'新建当前应用会话';`,'')
    bar=replaceOne(bar,`
      canStartResident && residentMode!=='chat' && document.body.dataset.workspaceSurface!=='app-welcome' &&
        react_jsx_runtime.jsx('button',{
          type:'button','data-odyssey-new-app-session':true,'aria-label':newChatLabel,title:newChatLabel,
          onClick:startResidentChat,
          children:react_jsx_runtime.jsx(_deepseek_ai_dsh_client_ui_primitives.IconNewChatOutline16,{})
        }),`,'')
  }
  return source.slice(0,start)+bar+source.slice(end)
}
