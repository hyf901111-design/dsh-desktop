const START='/* pending-conversation-panel:start:v1 */',END='/* pending-conversation-panel:end:v1 */'
const exact=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Pending conversation panel anchor drift: '+a.slice(0,100));return s.replace(a,b)}
export function stripPendingConversationPanel(source, recordedVariant) {
 const at=source.indexOf(START)
 if(at<0)return source
 const end=source.indexOf(END,at)
 if(end<0)throw Error('Pending panel journal missing')
 const pairs=JSON.parse(source.slice(at+START.length,end))
 source=source.slice(0,at)+source.slice(end+END.length)
 for(const [before,after] of pairs.reverse()) {
  const expected = recordedVariant && !source.includes(after) ? recordedVariant(after) : after
  source=exact(source,expected,before)
 }
 return source
}
/** Keep a sessionless draft in the existing global store; all UI stays native. */
export function patchPendingConversationPanel(input){
 let source=stripPendingConversationPanel(input);const pairs=[],replace=(a,b)=>{source=exact(source,a,b);pairs.push([a,b])}
 const storeStart=source.indexOf('var SidebarStore = class {'),storeEnd=source.indexOf('\n\t\t//#endregion',storeStart);
 let store=source.slice(storeStart,storeEnd),original=store;
 store=exact(store,'var SidebarStore = class {',`function seedRightTab(state){
 const pane=allLeaves(state.splits)[0];
 return {...state,rightTabDefault:true,rightFilesSelectedByUser:false,activePane:pane.id,splits:mapLeaf(state.splits,pane.id,leaf=>{
  const chat=leaf.tabs.find(tab=>tab.id==='sherlock-research-conversation');
  leaf.active=chat?.id??leaf.tabs[0]?.id??null;
 })};
}
function isRightFilesTab(tab) {
 return tab?.type === 'editor' && !tab.path;
}
function restoreResearchRightTab(state) {
 const chatId = 'sherlock-research-conversation';
 const chatPane = leafWithTab(state.splits, chatId);
 if (!chatPane) return state;
 const pane = allLeaves(state.splits).find(leaf => leaf.id === state.activePane) ?? chatPane;
 const active = pane.tabs.find(tab => tab.id === pane.active);
 if (isRightFilesTab(active) && !state.rightFilesSelectedByUser) return activateTab(state, chatPane.id, chatId);
 if (active?.id === chatId && state.rightFilesSelectedByUser) {
  const files = pane.tabs.find(isRightFilesTab);
  if (files) return activateTab(state, pane.id, files.id);
 }
 return state;
}
function makePendingPanelState(){
 const state=withKnowledgeLibrary(makeDefaultState(340,false,'editor-home'));
 try{state.width=Number(localStorage.getItem('odyssey-global-panel-width'))||340;state.panelOpen=localStorage.getItem('odyssey-pending-chat-open')==='true'}catch{}
 const chat={id:'sherlock-research-conversation',type:'sherlock-research-conversation',title:'工作',meta:{sherlockPinned:true,sherlockClosable:false}};
 state.splits.tabs.unshift(chat);state.splits.active=chat.id;return state;
}
function withKnowledgeLibrary(state){
 if(state.knowledgeLibrarySeeded)return state;
 const id='sherlock-knowledge-library';
 const panes=allLeaves(state.splits);
 const trees=[['splits',panes],['bottomSplits',state.bottomSplits?allLeaves(state.bottomSplits):[]]];
 const marked={...state,knowledgeLibrarySeeded:true};
 for(const [tree,leaves] of trees){
  const pane=leaves.find(leaf=>leaf.tabs.some(tab=>tab.type===id));
  if(!pane)continue;
  const library=pane.tabs.find(tab=>tab.type===id);
  // The old default was a pinned tab appended after Files. User-created tabs keep their position.
  if(library.meta?.sherlockPinned!==true||library.meta?.sherlockClosable!==false)return marked;
  const {sherlockPinned,sherlockClosable,...meta}=library.meta;
  return {...marked,[tree]:mapLeaf(state[tree],pane.id,leaf=>{
   const index=leaf.tabs.indexOf(library);
   leaf.tabs.splice(index,1);
   const files=leaf.tabs.findIndex(isRightFilesTab);
   leaf.tabs.splice(tree==='splits'&&files>=0?Math.min(index,files):index,0,{...library,meta});
  })};
 }
 const pane=panes.find(leaf=>leaf.tabs.some(isRightFilesTab))??panes[0];
 return {...marked,splits:mapLeaf(state.splits,pane.id,leaf=>{
  const files=leaf.tabs.findIndex(isRightFilesTab);
  leaf.tabs.splice(files<0?leaf.tabs.length:files,0,{id,type:id,title:'知识库',meta:{sherlockPanel:'right'}});
  if(!leaf.active)leaf.active=id;
 })};
}
var SidebarStore = class {
 pendingState = makePendingPanelState();
 savePending(state){this.pendingState=state;try{localStorage.setItem('odyssey-pending-chat-open',String(state.panelOpen));localStorage.setItem('odyssey-global-panel-width',String(state.width))}catch{}}
 adoptPending(sessionId){if(typeof sessionId!=='string'||!sessionId||this.snapshot.sessionId!==undefined)return;const state=seedRightTab(persistableSidebarState(this.pendingState));this.bySession.set(sessionId,state);this.schedulePersist(sessionId,state)}
`);
 store=store.replaceAll('state = loadState(sessionId, this.prefs);','state = withKnowledgeLibrary(loadState(sessionId, this.prefs));');
 if(store.split('state: void 0,').length!==3)throw Error('Pending store empty state drift');store=store.replaceAll('state: void 0,','state: this.pendingState,');
 store=store.replaceAll('if (sessionId === void 0 || state === void 0) return;','if (state === void 0) return;');
 store=exact(store,'this.bySession.set(sessionId, draft);','if(sessionId===undefined)this.savePending(draft);else this.bySession.set(sessionId, draft);');
 store=exact(store,'this.schedulePersist(sessionId, draft);','if(sessionId!==undefined)this.schedulePersist(sessionId, draft);');
 store=store.replace('this.bySession.set(sessionId, next);','if(sessionId===undefined)this.savePending(next);else this.bySession.set(sessionId, next);');
 store=store.replace('this.schedulePersist(sessionId, next);','if(sessionId!==undefined)this.schedulePersist(sessionId, next);');
 store=exact(store,'reduceFor(sessionId, reducer) {',`reduceFor(sessionId, reducer) {
    if(sessionId===undefined){
     const next=reducer(this.pendingState);
     if(next!==this.pendingState)this.savePending(next);
     return;
    }`);
 replace(original,store);
 replace('function loadState(sessionId, prefs) {',`function persistableSidebarState(state) {
 const trees=[state.splits,state.bottomSplits];
 const tabs=trees.flatMap(tree=>tree?allLeaves(tree).flatMap(leaf=>leaf.tabs??[]):[]);
 return tabs.reduce((next,tab)=>{
  if(!tab.id?.startsWith('knowledge-file:messaging:')&&!tab.id?.startsWith('knowledge-file:cloud:'))return next;
  const paneId=findPaneIdOf(next,tab.id);
  return paneId?closeTab(next,paneId,tab.id):next;
 },state);
 }
 function readSessionPanelState(key, storage) {
  try {
   const raw=storage?.getItem(key);
   if(typeof raw!=='string')return;
   const parsed=JSON.parse(raw);
   nextIdCounter=maxCounterId(parsed);
   const recovered=sanitizeState(parsed);
   if(!recovered)return;
   const state=persistableSidebarState(recovered);
   return {raw:state===recovered?raw:JSON.stringify(state),state};
  } catch {}
 }
 function loadState(sessionId, prefs) {`);
 const loadAnchor = source.indexOf('function loadState(sessionId, prefs) {');
 const oldRead = source.slice(loadAnchor + 'function loadState(sessionId, prefs) {'.length, source.indexOf('\n\t\t\tconst viewport =', loadAnchor));
 if (!oldRead.includes('localStorage.getItem')) throw Error('Sidebar storage read anchor drift');
 replace(oldRead,`
  const key=\`\${STORAGE_PREFIX}:\${sessionId}\`;
  const storage=window.dshDesktop?.researchCanvasStorage;
  const saved=readSessionPanelState(key,storage);
  if(saved)return saved.state;
  const legacy=readSessionPanelState(key,localStorage);
  if(legacy){
   try{storage?.setItem(key,legacy.raw)}catch{}
   return legacy.state;
  }`);
 replace('localStorage.setItem(`\${STORAGE_PREFIX}:\${sessionId}`, JSON.stringify(state));',`const key=\`\${STORAGE_PREFIX}:\${sessionId}\`;
      const raw=JSON.stringify(persistableSidebarState(state));
      try{if(window.dshDesktop?.researchCanvasStorage?.setItem(key,raw))return}catch{}
      localStorage.setItem(key,raw);`);
 const fresh = 'makeDefaultState(viewport === void 0 ? 400 : defaultWidthFor(viewport, prefs.defaultWidthPercent), prefs.openByDefault && (viewport === void 0 || !isNarrowWidth(viewport)), prefs.tabsEnabled["editor"] === false ? "none" : "editor-home")';
 replace('return '+fresh+';', 'return seedRightTab(withKnowledgeLibrary('+fresh+'));');
 replace('panelOpen: record.panelOpen,','panelOpen: record.panelOpen,\n                knowledgeLibrarySeeded: record.knowledgeLibrarySeeded === true,\n                rightTabDefault: record.rightTabDefault === true,\n                rightFilesSelectedByUser: record.rightFilesSelectedByUser === true,');
 const activation = '...state,\n\t\t\t\tactivePane: paneId,\n\t\t\t\t[key]: mapLeaf';
 if(source.split(activation).length<2)throw Error('Right tab activation anchor missing');
 const startActivation=source.indexOf('function activateTab(state, paneId, tabId)');
 const endActivation=source.indexOf('function patchTab(',startActivation);
 const activate=source.slice(startActivation,endActivation);
 const explicitActivation=exact(activate,'function activateTab(state, paneId, tabId)', 'function activateTab(state, paneId, tabId, userSelected = false)');
 replace(activate,exact(explicitActivation,activation,`...state,
                rightTabDefault: false,
                ...(userSelected && key === 'splits' ? {
                 rightFilesSelectedByUser: isRightFilesTab(leafWithTab(state.splits, tabId)?.tabs.find(tab => tab.id === tabId))
                } : {}),
\t\t\t\tactivePane: paneId,
\t\t\t\t[key]: mapLeaf`));
 replace('const activateTab$1 = (tabId, scope) => {','const activateTab$1 = (tabId, scope, userSelected = false) => {');
 replace('return activateTab(state, paneId, tabId);','return activateTab(state, paneId, tabId, userSelected);');
 const tabClick='onClick: () => {\n\t\t\t\t\t\t\tonActivate(tab.id);\n\t\t\t\t\t\t},';
 replace(tabClick,`onClick: (event) => {
\t\t\t\t\t\t\tonActivate(tab.id, event.isTrusted);
\t\t\t\t\t\t},
      onKeyDown: (event) => {
       if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
       event.preventDefault();
       onActivate(tab.id, event.isTrusted);
      },`);
 replace('onClick: () => {\n\t\t\t\t\t\t\t\tif (tab.id === componentTabId)', 'onClick: (event) => {\n\t\t\t\t\t\t\t\tif (tab.id === componentTabId)');
 replace('else onActivate(tab.id);','else onActivate(tab.id, event.isTrusted);');
 replace('onActivate: (tabId) => {\n\t\t\t\t\t\t\tactions.activateTab(leaf.id, tabId);','onActivate: (tabId, userSelected) => {\n\t\t\t\t\t\t\tactions.activateTab(leaf.id, tabId, userSelected);');
 const apply=source.indexOf('function applyDedupe(state, tab, descriptor)');
 const endApply=source.indexOf('function findPaneIdOf',apply);
 const dedupe=source.slice(apply,endApply);
 let resident=exact(dedupe,'const dedupeKey = descriptor.dedupeKey',`if(tab.id==='sherlock-research-conversation'&&tab.meta?.sherlockPinned===true){
  // Installing or refreshing the resident tab is not a user selection.
  if(leafWithTab(state.splits,tab.id))
   return patchTab(state,tab.id,{title:tab.title,path:tab.path,meta:tab.meta});
  const landed=openTabInActivePane(state,tab);
  const pane=allLeaves(state.splits)[0];
  if(state.rightTabDefault===true||!pane.active)return landed;
  return {...landed,activePane:state.activePane??landed.activePane,splits:mapLeaf(landed.splits,pane.id,leaf=>{
   leaf.active=pane.active;
  })};
 }
 const dedupeKey = descriptor.dedupeKey`);
 replace(dedupe,exact(resident,'return openTabInActivePane(state, tab);','return {...openTabInActivePane(state, tab),rightTabDefault:false};'));
 replace('if (targetSessionId === void 0) return;','if (targetSessionId === void 0 && store.getSnapshot().state === void 0) return;');
 replace('if (!targetsInactiveSession && typeof window !== "undefined" && (seed.path !== void 0 || seed.url !== void 0)) {', `// Installing the resident conversation must not reveal its drawer.
 if (seed.type === 'sherlock-research-conversation' && seed.meta?.sherlockPinned === true) return landed;
 if (!targetsInactiveSession && typeof window !== "undefined" && (seed.path !== void 0 || seed.url !== void 0)) {`);
 const workbenchStart=source.indexOf('function Workbench(props) {'),workbenchEnd=source.indexOf('\n\t\t//#endregion',workbenchStart);
 const workbench=source.slice(workbenchStart,workbenchEnd);
 let rendered=exact(workbench,'function Workbench(props) {',`function subscribePendingPanelSurface(callback) {
 document.addEventListener('sherlock:workspace-surface-change',callback);
 document.addEventListener('sherlock:history-opening-preview-change',callback);
 return () => {
  document.removeEventListener('sherlock:workspace-surface-change',callback);
  document.removeEventListener('sherlock:history-opening-preview-change',callback);
 };
}
function subscribeAbsentConversationPlacement(){return ()=>{};}
function Workbench(props) {`);
 rendered=exact(rendered,'const { state, tree, newTabOptions, actions, onNewTab, renderTab, getTabIcon, getTabBadge } = props;',`const { state, tree, newTabOptions, actions, onNewTab, renderTab, getTabIcon, getTabBadge, conversationPlacement, sessionId } = props;
 const surface=react.useSyncExternalStore(subscribePendingPanelSurface,
  ()=>document.body.dataset.workspaceSurface==='app-welcome'&&
   (document.body.dataset.workspaceWelcomeSession||document.documentElement.hasAttribute('data-workspace-mode-navigation'))
   ? 'session-project-welcome' : document.body.dataset.workspaceSurface,()=>undefined);
 const conversationActive=react.useSyncExternalStore(conversationPlacement?.subscribe??subscribeAbsentConversationPlacement,
  ()=>conversationPlacement?.getSnapshot().binding?.active,()=>undefined);
 const openingProject=react.useSyncExternalStore(subscribePendingPanelSurface,()=>{
  const opening=sessionId&&document.querySelector('.history-opening-preview')?.dataset;
  return !!opening&&opening.sessionOpeningId===sessionId&&
   ['image','app-factory','spreadsheet','presentation','research','notes'].includes(opening.sessionOpeningMode);
 },()=>false);
 let visibleTree=tree ?? state.splits;
 // The saved Chat tab stays selected while its project is opening.
 if(surface==='app-welcome' || (!tree && conversationActive !== true && !openingProject)){
  const chatId='sherlock-research-conversation';
  const panes=allLeaves(visibleTree).filter(leaf=>leaf.tabs.some(tab=>tab.id===chatId));
  for(const pane of panes)visibleTree=mapLeaf(visibleTree,pane.id,leaf=>{
   leaf.tabs=leaf.tabs.filter(tab=>tab.id!==chatId);
   if(leaf.active===chatId)leaf.active=leaf.tabs[0]?.id ?? null;
  });
 }`);
 replace(workbench,exact(rendered,'node: tree ?? state.splits,','node: visibleTree,'));
 const start=source.indexOf('function Sidebar(props) {'),end=source.indexOf('\n\t\t//#endregion',start);if(start<0||end<0)throw Error('Pending panel Sidebar missing');const before=source.slice(start,end);let part=before;
 part=exact(part,'const current = sessionList.current;',`const current = sessionList.current;
 react.useEffect(()=>{const created=event=>store.adoptPending(event.detail?.sessionId);window.addEventListener('sherlock:pending-conversation-created',created);return()=>window.removeEventListener('sherlock:pending-conversation-created',created)},[store]);`);
 part=exact(part,'(0, react.useEffect)(() => {\n\t\t\t\tstore.setSession(current);','(0, react.useLayoutEffect)(() => {\n\t\t\t\tstore.setSession(current);');
 part=exact(part,'const sessionId = snapshot.sessionId;',`const sessionId = snapshot.sessionId;
 const rightConversationPlacement = ctx.betterSidebar?.getTab('sherlock-research-conversation')?.conversationPlacement?.(sessionId);
 const researchConversation = react.useSyncExternalStore(rightConversationPlacement?.subscribe ?? subscribeAbsentConversationPlacement,
  () => {
   const binding = rightConversationPlacement?.getSnapshot().binding;
   return binding?.active === true && binding.presentation?.view === 'research';
  }, () => false);
 const enteringResearch = react.useSyncExternalStore(subscribePendingPanelSurface, () => {
  const opening = sessionId && document.querySelector('.history-opening-preview')?.dataset;
  if (opening && opening.sessionOpeningId === sessionId) return opening.sessionOpeningMode === 'research';
  return researchConversation && !document.body.dataset.workspaceSurface;
 }, () => false);
 const restoreResearchTab = sessionId !== undefined && sessionId === current && enteringResearch
  && !!nativeSnapshot.state && !!leafWithTab(nativeSnapshot.state.splits, 'sherlock-research-conversation');
 react.useLayoutEffect(() => {
  if (restoreResearchTab) store.reduce(restoreResearchRightTab);
 }, [store, sessionId, restoreResearchTab]);`);
 part=exact(part,'activateTab: (paneId, tabId) => {','activateTab: (paneId, tabId, userSelected) => {');
 const tabActivation='activateTab: (paneId, tabId, userSelected) => {\n\t\t\t\t\tctx.betterSidebar?.activateTab(tabId, sessionId === void 0 ? void 0 : {\n\t\t\t\t\t\tsessionId,\n\t\t\t\t\t\tcwd\n\t\t\t\t\t});';
 part=exact(part,tabActivation,tabActivation.replace('});','}, userSelected);'));
 part=exact(part,'if (state === void 0 || (!scheduledPanel.active && !workspacePanel.active && sessionId === void 0))','if (state === void 0)');
 const rightWorkbench='(Workbench, {\n\t\t\t\t\t\t\t\t\tstate,\n\t\t\t\t\t\t\t\t\tnewTabOptions:';
 part=exact(part,rightWorkbench,rightWorkbench.replace('newTabOptions:',`sessionId,
                  conversationPlacement: rightConversationPlacement,
                  newTabOptions:`));
 part=exact(part,'const collapsed = state === void 0 || !state.panelOpen;',`const collapsed = state === void 0 || !state.panelOpen;
 const publishRightPanel=()=>window.dispatchEvent(new window.Event('sherlock:global-right-panel-state'));
 react.useLayoutEffect(()=>{
  document.body.dataset.odysseyGlobalRightOpen=String(!collapsed);
  publishRightPanel();
 },[collapsed]);
 react.useLayoutEffect(()=>()=>{delete document.body.dataset.odysseyGlobalRightOpen;publishRightPanel()},[]);`);

 const fallbackStart=part.indexOf('if (state === void 0) return'),fallbackEnd=part.indexOf('const onNewTab',fallbackStart),fallback=part.slice(fallbackStart,fallbackEnd);
 if(fallbackStart<0||fallbackEnd<0)throw Error('Pending panel fallback missing');
 const clickStart=fallback.indexOf('onClick: () => {'),clickEnd=fallback.indexOf('children: /* @__PURE__ */',clickStart);
 if(clickStart<0||clickEnd<0)throw Error('Pending panel fallback click missing');
 part=part.slice(0,fallbackStart)+fallback.slice(0,clickStart)+"onClick: () => store.reduce(state=>({...state,panelOpen:true})),\n"+fallback.slice(clickEnd)+part.slice(fallbackEnd);
 part=exact(part,'(0, react.useEffect)(()=>setCompactPanelOpen(false),[sessionId]);',`const pendingCompactHandoff=react.useRef(false);
 const knowledgeCompactHandoff=react.useRef();
 react.useLayoutEffect(()=>{
  const showChat=({detail})=>{
   const id=detail?.sessionId;
   if(detail?.pending===true&&id===undefined&&store.getSnapshot().sessionId===undefined){setCompactPanelOpen(true);return;}
   if(typeof id!=='string'||!id)return;
   if(store.getSnapshot().sessionId===id)setCompactPanelOpen(true);
   else knowledgeCompactHandoff.current=id;
  };
  const handoff=({detail})=>{
   const {from,to}=detail??{};
   const {sessionId,state}=store.getSnapshot();
   if(!state||from!==sessionId||typeof to!=='string'||to===sessionId)return;
   const target=ctx.sessions.list.getSnapshot().byId[to];
   if(!target||target.removed)return;
   store.reduceFor(to,next=>next.panelOpen===state.panelOpen?next:{...next,panelOpen:state.panelOpen});
  };
  document.addEventListener('sherlock:knowledge-session-chat',showChat);
  document.addEventListener('sherlock:workspace-session-panel-handoff',handoff);
  return()=>{
   document.removeEventListener('sherlock:knowledge-session-chat',showChat);
   document.removeEventListener('sherlock:workspace-session-panel-handoff',handoff);
  };
 },[store,ctx]);
 react.useLayoutEffect(()=>{
  const collapseHomePanel=event=>{
   const collapse=value=>value.panelOpen?{...value,panelOpen:false}:value;
   const current=store.getSnapshot().sessionId;
   if(current===undefined)store.reduce(collapse);
   else store.savePending(collapse(store.pendingState));
   const id=event.detail?.sessionId;
   if(typeof id==='string'&&id){
    if(current===id)store.reduce(collapse);
    else store.reduceFor(id,collapse);
   }
   pendingCompactHandoff.current=false;
   setCompactPanelOpen(false);
  };
  document.addEventListener('sherlock:sidebar-home-opened',collapseHomePanel);
  window.addEventListener('sherlock:conversation-initial-chat',collapseHomePanel);
  return()=>{
   document.removeEventListener('sherlock:sidebar-home-opened',collapseHomePanel);
   window.removeEventListener('sherlock:conversation-initial-chat',collapseHomePanel);
  };
 },[store]);
 const pendingChatOpen=state?.panelOpen===true;
 if(current===undefined)pendingCompactHandoff.current=pendingChatOpen;
 react.useLayoutEffect(()=>{
  const root=document.documentElement;
  const demo=root.dataset.homeGuideTransitionSession===sessionId&&root.hasAttribute('data-home-guide-transition');
  if(sessionId===undefined) setCompactPanelOpen(false);
  else if(demo) setCompactPanelOpen(root.hasAttribute('data-home-guide-transition-sidebar'));
  else if(pendingCompactHandoff.current||knowledgeCompactHandoff.current===sessionId) setCompactPanelOpen(true);
  knowledgeCompactHandoff.current=undefined;
  if(sessionId!==undefined)pendingCompactHandoff.current=false;
 },[sessionId]);`);
 replace(before,part);
 return source+START+JSON.stringify(pairs)+END
}
