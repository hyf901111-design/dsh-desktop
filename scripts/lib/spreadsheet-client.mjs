import {pptxAnnotationAssets} from './pptx-annotation-assets.mjs'
import {addPresentationReplyDestination} from './presentation-reply-action.mjs'
import {presentationCodec,installPresentationReferences,presentationMessageParts} from './presentation-references.mjs'
import {spreadsheetRangeCodec,collectSpreadsheetReferences,installSpreadsheetReferences,spreadsheetMessageParts} from './spreadsheet-inline-references.mjs'
import {SPREADSHEET_QUICK_PROMPTS} from '../../packages/dsh-research-task-runtime/spreadsheet-quick-prompts.js'
import {eworkWorkspaceDraftText,eworkWorkspaceDraftRevision,eworkActivateWorkspaceDraft,eworkBindWorkspaceDraft,eworkRestoreWorkspaceDraft,eworkWorkspaceDraftImages} from './workspace-draft-state.mjs'

const modeWelcome={
 'app-factory':{
  zh:{heading:['从一个想法，','开始创建应用。'],body:['说说你想做什么，或在中间画板绘制原型。','生成后可以在工作区试玩、修改和发布。'],
   labels:['部署 GitHub 项目','创建打砖块游戏','根据当前原型生成应用'],
   prompts:['请构建并部署下面的 GitHub 项目，在中间工作区预览原项目并验证主要交互。\n','请创建一个打砖块游戏。用左右方向键移动挡板，击碎砖块得分，游戏结束后可以重新开始。','请读取中间画板上的原型，根据布局、按钮和连接关系生成可交互的应用，并在中间工作区预览。']},
  en:{heading:['Start with an idea,','build an app.'],body:['Describe what you want or sketch it on the canvas.','Try the app in the workspace, refine it, and publish it.'],
   labels:['Deploy a GitHub project','Build a brick-breaker game','Build from this prototype'],
   prompts:['Build and deploy the following GitHub project. Preview the original project in the workspace and verify its main interactions.\n','Build a brick-breaker game with arrow-key paddle controls, scoring, and a restart button.','Read the current prototype and build an interactive app from its layout, controls, and connections. Show it in the workspace.']}
 },
 'app-factory-run':{
  zh:{heading:['打开了应用，','想先做什么？'],body:['可以直接操作中间的应用，','也可以让我帮你找到入口、完成操作。'],
   labels:['介绍这个应用','查看当前可用操作','带我完成第一步'],
   prompts:['请根据当前应用实际呈现的内容，介绍它的主要用途。','请查看当前应用，告诉我现在有哪些可以操作的控件。','请查看当前应用能做什么，带我完成一个常用操作。']},
  en:{heading:['Your app is open.','What’s next?'],body:['Use the app directly,','or ask how it works.'],
   labels:['Introduce this app','Show available actions','Guide me through a first step'],
   prompts:['Read the current app and explain what it does.','Inspect the current app and list the controls I can use.','Look at the current app and guide me through one common task.']}
 },
 browser:{
  zh:{heading:['在这个网页上，','想做些什么？'],body:['打开要处理的网页，告诉我你的目标。','我会参考当前标签页的内容。'],
   labels:['总结当前页面','帮我填写表单','提取页面表格'],
   prompts:['请阅读当前网页，用几句话概括主要内容，再列出值得关注的要点。','请查看当前网页的表单，告诉我需要提供哪些信息，再根据我的回复填写。填好后留给我核对。','请提取当前网页中的表格，保留表头、单位和行列顺序，在对话中整理成可复制的表格。如果有多张表，请先让我选择。']},
  en:{heading:['What would you like','to do on this page?'],body:['Open a webpage and tell me what you need.','I’ll use the content of your current tab.'],
   labels:['Summarize this page','Help me fill out a form','Extract a table'],
   prompts:['Summarize the current webpage in a few sentences, then list its key points.','Look at the form on this page, ask me for the information it needs, then fill it in with my answers. Leave the completed form for me to review.','Extract the table from this webpage into a table I can copy. Keep the headings, units, and row and column order. If there are several tables, ask which one I want.']}
 },
 scheduled:{
  zh:{heading:['安排任务，','按时执行。'],body:['我可以查看执行记录、填写任务，','也能调整计划、暂停或立即运行。'],
   labels:['查看今天的任务','检查暂停的任务','安排每日任务'],
   prompts:['列出今天还要执行的定时任务。','哪些任务目前已暂停？','帮我新建一个每日任务，请先询问工作区、执行时间和任务内容。']},
  en:{heading:['Plan your tasks,','stay on schedule.'],body:['Check run history, fill in a task,','or reschedule, pause and run tasks.'],
   labels:['Review today’s tasks','Check paused tasks','Plan a daily task'],prompts:['List tasks due today.','List paused tasks.','Help me create a daily task. Ask for the workspace, time and instructions first.']}
 },
 integrations:{
  zh:{heading:['创建插件，','连接应用。'],body:['我可以帮你编写技能、配置 MCP，','也能检查连接和调整工具权限。'],
   labels:['创建个人插件','编写一个技能','配置应用或 MCP'],
   prompts:['帮我创建个人插件，先问我希望它完成什么工作。','帮我写一个整理会议纪要的技能，列出结论、负责人和截止日期。','帮我配置应用或 MCP 连接，先问我要连接什么服务。']},
  en:{heading:['Create plugins,','connect apps.'],body:['Write skills, configure MCP servers,','check connections and manage access.'],
   labels:['Create a plugin','Write a skill','Connect an app or MCP server'],prompts:['Help me create a personal plugin. Ask what I want it to do first.','Write a skill that turns meeting notes into decisions, owners and deadlines.','Help me connect an app or MCP server. Ask which service I use first.']}
 },
 messaging:{
  zh:{heading:['整理消息，','起草回复。'],body:['我可以帮你总结当前会话，提取待办。','起草的回复会写入聊天输入框，等你确认发送。'],
   inactiveBody:['先在左侧打开一个单聊或群聊。','选中会话后，可以用下面的示例开始。'],
   labels:['总结当前会话','提取待办事项','起草一条回复'],
   prompts:['请总结当前聊天会话的主要进展、已确认的决定和未解决的问题。','请从当前聊天会话中提取待办事项，列出已明确的负责人和截止时间。未提及的信息标为待确认。','请根据当前聊天会话起草一条简洁的回复，写入这段会话的草稿，留给我确认发送。']},
  en:{heading:['Summarize messages,','draft a reply.'],body:['Summarize the current conversation or extract its action items.','Review your draft in the message composer before sending it.'],
   inactiveBody:['Open a direct or group conversation on the left.','Then choose an example below to get started.'],
   labels:['Summarize this conversation','Extract action items','Draft a reply'],
   prompts:['Summarize the main developments, confirmed decisions, and open questions in this conversation.','Extract action items from this conversation with any stated owners and deadlines. Mark missing details as open.','Draft a concise reply based on this conversation and put it in the message composer for me to review before sending.']}
 },
 knowledge:{
  zh:{heading:['关于这些资料，','你想了解什么？'],body:['可以按主题查找文件，也可以对照原文，','梳理几份资料的观点和出处。'],
   labels:['查找主题资料','比较两份资料','汇总要点与来源'],
   prompts:['请在知识库中查找与以下主题相关的资料，列出文件名并简要说明每份资料与主题的关系。\n','请对比两份知识库资料，列出共同点、主要差异和各自的依据，并注明文件名。如果我还没指定文件，请先问我想比较哪两份。','请阅读我指定的知识库资料，按主题汇总要点，在每条要点旁注明对应的文件和出处。如果我还没指定资料，请先让我选择。']},
  en:{heading:['What would you like','to learn from your files?'],body:['Find documents on a topic or read them side by side.','Trace each takeaway back to its source.'],
   labels:['Find files on a topic','Compare two documents','Summarize with sources'],
   prompts:['Find files in my knowledge base about the following topic. List the filenames and briefly explain why each one is relevant.\n','Compare two documents in my knowledge base. Identify where they agree, where they differ, and the evidence each gives. Name the source files. If I haven’t specified the documents, ask which two to compare.','Read the knowledge base files I specify and group the takeaways by topic. Cite the source file for each point. If I haven’t chosen the files, ask me which ones to use.']}
 },
 presentation:{
  zh:{heading:['从一个主题，','开始一份演示。'],body:['描述汇报主题，或导入已有 PowerPoint。','可以编排幻灯片、修改图表，也可以撰写讲稿。'],
   labels:['起草季度经营汇报','优化当前页的标题','为当前页撰写讲稿'],
   prompts:['请用易方达版式起草一份季度经营汇报，包含封面、经营表现和下一季度行动。请先向我确认汇报的季度和可用资料。','请阅读当前幻灯片，把标题改成一句有依据的结论，保留原始数据与其他内容。','请根据当前幻灯片的内容撰写一段一分钟讲稿，写入本页备注。如果还没有幻灯片，请先问我要讲什么。']},
  en:{heading:['Start with a topic,','build a presentation.'],body:['Describe your presentation or import a PowerPoint file.','Arrange slides, revise charts, or write speaker notes.'],
   labels:['Draft a quarterly review','Improve this slide’s title','Write speaker notes'],
   prompts:['Draft a quarterly business review using the E Fund layouts, including a cover, performance and next-quarter actions. First ask me which quarter and source materials to use.','Read the current slide and give it a clear takeaway title supported by the data. Keep the figures and other content intact.','Write one minute of speaker notes for the current slide and save them in its notes. If there is no slide yet, ask what I want to present.']}
 },
 spreadsheet:{
  zh:{heading:['从一个问题，','开始一张表格。'],body:['导入已有 Excel，或直接描述需要的分析。','我可以创建工作表、填写公式、整理格式。'],
   labels:['制作消费行业可比估值表','整理上传的数据并去重','创建现金流预测模型'],prompts:SPREADSHEET_QUICK_PROMPTS.zh},
  en:{heading:['Start with a question,','build a spreadsheet.'],body:['Import an Excel workbook or describe the analysis you need.','Create worksheets, fill in formulas, and format data.'],
   labels:['Build a consumer-sector valuation table','Clean up and deduplicate imported data','Create a cash flow forecast'],prompts:SPREADSHEET_QUICK_PROMPTS.en}
 },
 notes:{
  zh:{heading:['从一份材料，','开始一篇笔记。'],body:['导入资料或说说你想写什么。','可以整理要点、起草正文，也可以润色现有笔记。'],
   labels:['整理会议纪要','把资料整理成阅读笔记','润色当前笔记'],
   prompts:['请根据我提供的会议记录起草一份纪要，整理主要决定、待办事项、负责人和截止日期。没有提及的信息标为待确认。','请把我提供的资料整理成一篇阅读笔记。提炼核心观点、对应证据和待核实的问题，并标出资料出处。','请润色当前笔记，清理重复表述，调整段落结构，保留原有事实和术语。如果笔记还没有正文，请先询问主题。']},
  en:{heading:['Start with your material,','turn it into a note.'],body:['Import a document or describe what you want to write.','Organize key points, draft a note, or polish an existing one.'],
   labels:['Draft meeting minutes','Turn source material into reading notes','Polish the current note'],
   prompts:['Draft minutes from my meeting notes. Organize decisions, action items, owners, and deadlines. Mark unspecified details as open.','Turn the materials I provide into reading notes. Highlight the main claims, supporting evidence, and open questions, and cite the source materials.','Polish the current note by removing repetition and improving its structure while preserving facts and terminology. If it is empty, ask me for a topic.']}
 },
 research:{
  zh:{heading:['从一个问题，','开始一次研究。'],body:['告诉我想研究的行业、公司或假设。','可以在看板上整理证据、指标和待验证的问题。'],
   labels:['搭建行业研究看板','跟踪公司关键指标','梳理投资逻辑与风险'],
   prompts:['请围绕我指定的行业搭建研究看板，整理行业规模、竞争格局和关键指标，标注数据来源和日期。如果缺少行业名称，请先询问我。','请为我指定的公司搭建跟踪看板，汇总关键指标、近期财报和重要事件，标注数据来源和时间。如果缺少公司名称或代码，请先询问我。','请为我指定的研究对象梳理投资逻辑与风险，在看板上列出支持证据、反证和待验证事项，并标明来源。如果目标不明确，请先询问我。']},
  en:{heading:['Start with a question,','build a research board.'],body:['Name a sector, company, or hypothesis to investigate.','Organize evidence, metrics, and open questions on the board.'],
   labels:['Build an industry research board','Track key company metrics','Map an investment thesis and its risks'],
   prompts:['Build a research board for the industry I specify. Organize market size, competitors, and key metrics, with sources and dates. Ask for the industry if I have not supplied it.','Build a tracking board for the companies I specify. Summarize key metrics, recent results, and material events with sources and dates. Ask for company names or tickers if missing.','Map the investment thesis and risks for the subject I specify. Use the board to show supporting evidence, counterevidence, and checks still needed, with sources. Ask for the subject if it is unclear.']}
 }
}
function installModeWelcomeShortcuts(sessions,inputHub) {
 const lastInspiration=new WeakMap()
 const inputFor=({mode,sessionId,pending,tabId})=>{
  const surface=document.body.dataset.workspaceSurface
  if(surface==='app-welcome'){
   if(eworkProjectWelcomeMode(sessionId)!==mode||sessions.list.getSnapshot().current!==sessionId)return
   return sessionId===undefined?eworkPendingConversation?.shell:inputHub.shell(sessionId)
  }
  const rightMode=mode==='app-factory-run'?'app-factory':mode
  const factory=rightMode==='app-factory'
  const appSurface=factory||['browser','knowledge','scheduled','integrations'].includes(mode)
  if((appSurface&&surface!==rightMode)||(factory&&mode!==eworkFactoryWelcomeMode()))return
  if(mode==='browser'&&tabId!==document.body.dataset.browserActiveTab)return
  // A separate right-hand session can be active while the center still owns another session.
  const resident=typeof eworkResidentChats==='undefined'?undefined:eworkResidentChats
  if(mode==='messaging'){
   if(surface!==mode||!tabId||tabId!==document.body.dataset.eworkMessagingConversation||
      document.body.dataset.eworkMessagingAiVisible!=='true'||
      !resident?.read(mode,sessions.list.getSnapshot().current,tabId)||resident.active(mode)!==sessionId)return
   return resident.input(mode)
  }
  const residentInput=resident?.input(rightMode)
  if(residentInput)return resident.active(rightMode)===sessionId?residentInput:undefined
  if(sessions.list.getSnapshot().current!==sessionId)return
  if(!appSurface&&(mode==='notes'?surface!=='notes':surface))return
  if(mode==='spreadsheet'&&document.body.dataset.eworkSpreadsheetSession!==sessionId)return
  if(mode==='presentation'&&document.body.dataset.eworkPresentationSession!==sessionId)return
  if(appSurface&&pending){
   const right=eworkRightProjects?.getSnapshot()
   if(right?.mode===rightMode&&right.sessionId===sessionId&&right.tabId===tabId)return right.pending.shell
   return !right&&sessionId===undefined?eworkPendingConversation?.shell:undefined
  }
  if(sessionId===undefined)return
  const ordinary=inputHub.shell(sessionId)
  return appSurface?ordinary:eworkActiveInput(sessionId,ordinary)
 }
 const fill=({detail})=>{
  if(!detail)return
  const copy=eworkModeWelcome[detail.mode]?.[eworkModeLocale()]
  const inspiration=detail.mode==='app-factory'&&detail.action==='random-inspiration'
  const prompt=inspiration?detail.prompt:copy?.prompts[detail.index]
  if(typeof prompt!=='string')return
  const shell=inputFor(detail),draft=shell?.snapshot
  if(!draft||shell.disposed||draft.phase!=='plain'||draft.researchContextPreparing)return
  const end=draft.draft.length
  const previous=inspiration?lastInspiration.get(shell):undefined
  const replace=previous && draft.draft.slice(previous.start)===previous.prompt
  const start=replace?previous.start:end
  const separator=!replace && draft.draft.trim() && !(inspiration&&draft.draft.endsWith('\n'))?'\n':''
  if(!shell.insertText(separator+prompt,{start,end,draftRev:draft.draftRev}))return
  if(inspiration)lastInspiration.set(shell,{start:start+separator.length,prompt})
  requestAnimationFrame(()=>{
   if(inputFor(detail)!==shell)return
   const messaging=detail.mode==='messaging'
   const panel=(inspiration||messaging)?document.getElementById('odyssey-right-workspace-panel'):null
   const root=messaging?panel:panel||document
   const fields=root?.querySelectorAll('[data-research-composer-host] textarea:not([disabled])')??[]
   const field=[...fields].find(input=>{
    const matches=detail.pending?input.hasAttribute('data-pending-conversation-input'):input.dataset.odysseyFileReferenceSession===detail.sessionId
    return matches&&input.getClientRects().length
   })
   field?.focus({preventScroll:true})
   if(inspiration&&field)field.setSelectionRange(field.value.length,field.value.length)
  })
 }
 window.addEventListener('sherlock:mode-quick-prompt',fill)
 return ()=>window.removeEventListener('sherlock:mode-quick-prompt',fill)
}
const marker='/* ework:spreadsheet-client:v2 */'
const restore='/* ework:spreadsheet-client:restore '
function replace(source,before,after,label){
 const actual=source.split('/* browser-app-native:v1 */')[0]
 if(actual.split(before).length!==2)throw Error('Spreadsheet client anchor drift: '+label)
 return source.replace(before,()=>after)
}
export function stripSpreadsheetClient(source){
 const at=source.indexOf(restore);if(at<0)return source
 const end=source.indexOf(' */',at)
 if(end<0)throw Error('Spreadsheet restore record missing')
 const entries=JSON.parse(source.slice(at+restore.length,end))
 source=source.slice(0,source[at-1]==='\n'?at-1:at)+source.slice(end+3)
 for(const [before,after,label] of entries.reverse())source=replace(source,after,before,label)
 return source
}
export function patchSpreadsheetClient(source){
 source=stripSpreadsheetClient(source)
 const entries=[]
 const change=(before,after,label)=>{source=replace(source,before,after,label);entries.push([before,after,label])}
 const register='registerResearchCanvasView(slots, t, researchWorkspaces, researchOfficePreview);'
 change(register,register+`
${marker}
function EWorkSpreadsheetView({sessionId}){
 return react.createElement(react.Fragment,null,react.createElement('div',{'data-ework-spreadsheet-view':sessionId}),react.createElement(EWorkNoteComponentViews,{sessionId,active:false,spreadsheet:true}));
}
function EWorkPresentationView({sessionId}){
 return react.createElement('div',{'data-ework-presentation-view':sessionId});
}
slots.register({name:'conversation.view',id:'presentation',order:11,label:()=>document.documentElement.dataset.odysseyLocale==='en'?'Presentation':'演示',inject:sessionId=>({sessionId})},EWorkPresentationView);
ctx.inject(['inputTriggers'],scope=>scope.effect(()=>scope.get('inputTriggers').registerSource((${presentationCodec.toString()})()),'Presentation reference codec'));
ctx.effect(()=>(${installPresentationReferences.toString()})({win:window,doc:document,sessions,getInput:id=>eworkActiveInput(id,inputHub.shell(id))}),'Presentation inline references');
slots.register({name:'conversation.view',id:'spreadsheet',order:10,label:()=>document.documentElement.dataset.odysseyLocale==='en'?'Spreadsheet':'表格',inject:sessionId=>({sessionId})},EWorkSpreadsheetView);
ctx.effect(()=>{
 return installModeWelcomeShortcuts(sessions,inputHub);
},'Workspace mode composer shortcuts');
ctx.inject(['inputTriggers'],scope=>scope.effect(()=>scope.get('inputTriggers').registerSource((${spreadsheetRangeCodec.toString()})()),'Spreadsheet range codec'));
ctx.effect(()=>(${installSpreadsheetReferences.toString()})({win:window,doc:document,sessions,getInput:id=>inputHub.shell(id)}),'Spreadsheet range insertion');`,'registration')
 const draftHub='var InputHub = class {'
 change(draftHub,[eworkWorkspaceDraftText,eworkWorkspaceDraftRevision,eworkActivateWorkspaceDraft,eworkBindWorkspaceDraft,eworkRestoreWorkspaceDraft,eworkWorkspaceDraftImages].map(fn=>fn.toString()).join('\n')+'\n'+draftHub,'mode draft state')
 const draftWrite='setDraft: (d, text) => {\n\t\t\t\t\t\td.draft = text;\n\t\t\t\t\t},'
 change(draftWrite,`setDraft: (d,text,mode='chat')=>{
  d.workspaceDrafts={...d.workspaceDrafts,[mode]:text};
  if(mode==='chat')d.draft=text;
 },`,'persist workspace draft text')
 const savedDraft='const storedDraft = useStore((s) => s.draft);'
 // The workspace mirror below owns live edits. This view only reads the
 // persisted drafts when it binds; subscribing to every input change is redundant.
 change('const inputState = useInput((s) => s);\n\t\t\t'+savedDraft,
   savedDraft+'\nconst workspaceDrafts=useStore(s=>s.workspaceDrafts);','saved workspace drafts')
 // Each draft write can also notify useStore or re-render the parent. Keep
 // the live slot mounted so its own subscriptions still deliver new messages.
 const sessionComponent='function ConversationSession({'
 change(sessionComponent,`const ActiveConversationView = react.memo(function ActiveConversationView({ renderSlot, viewId, inspect, selectionGeneration, onInspectDone }) {
   return renderSlot("conversation.view", { inspect, selectionGeneration, onInspectDone }, { only: viewId });
 });
 `+sessionComponent,'isolate the active view from draft updates')
 const activeViewSlot=`renderSlot("conversation.view", {
\t\t\t\t\tinspect,
\t\t\t\t\tselectionGeneration,
\t\t\t\t\tonInspectDone: () => {
\t\t\t\t\t\tactions.setInspect(null);
\t\t\t\t\t}
\t\t\t\t}, { only: active.id })`
 change(activeViewSlot,'react.createElement(ActiveConversationView, { renderSlot, viewId: active.id, inspect, selectionGeneration, onInspectDone })','retain the current view across draft updates')
 const draftEffect=`(0, react.useEffect)(() => {
				if (inputState.draft === "" && storedDraft !== "") inputActions.setDraft(storedDraft);
				const unmirror = bindDraftMirror(actions.setDraft);
				return () => {
					unmirror();
				};
			}, [inputActions]);`
 change(draftEffect,`react.useLayoutEffect(()=>bindDraftMirror(actions.setDraft,view,storedDraft,workspaceDrafts),[inputActions,sessionId,view]);`,'activate draft with current workspace mode')
 const bindDraft='bindDraftMirror: (write) => inputHub.shell(sessionId).bindMirror(write)'
 change(bindDraft,`bindDraftMirror:(write,view,legacyDraft,savedDrafts)=>{
 const shell=inputHub.shell(sessionId);
 if(sherlockShared(sessionId)){
  if(!shell.snapshot.draft&&legacyDraft)shell.setDraft(legacyDraft);
  return shell.bindMirror(write);
 }
 return eworkBindWorkspaceDraft(shell,view,legacyDraft,savedDrafts,write,()=>new InputMachine({now:()=>Date.now()}));
 }`,'bind editor to mode drafts')
 const releaseDrafts='const drafts = shell.snapshot.imageIds;'
 change(releaseDrafts,'const drafts = eworkWorkspaceDraftImages(shell);','release every mode draft attachment')
 const draftAdmission='const admissionSnapshot = admissionShell?.snapshot;'
 change(draftAdmission,draftAdmission+`
    const admissionCore=admissionShell?.core;
    const ownsWorkspaceDraft=()=>!admissionShell||(!admissionShell.disposed&&admissionShell.core===admissionCore&&admissionShell.snapshot.draftRev===admissionSnapshot.draftRev);`,'pin submission to originating mode')
 const submissionState='const shellSnapshot = annotationAdmission?.pptxAnnotation===true?annotationAdmission:shell?.snapshot;'
 change(submissionState,'if(!ownsWorkspaceDraft())return;\n'+submissionState,'reject stale submission after preparing references')
 const restoreDraft=`shell?.restoreImages(attempt.imageIds);
						const restoreDraft = shell?.snapshot.draft === "" && shell.snapshot.draftRev === committedDraftRev;
						if (restoreDraft) shell.restoreDraftState(attempt.draftState);`
 change(restoreDraft,'const restoreDraft=eworkRestoreWorkspaceDraft(shell,admissionCore,committedDraftRev,attempt.draftState,attempt.imageIds);','restore failed send to original mode')
 const committedRev='const committedDraftRev = shell?.snapshot.draftRev;'
 change(committedRev,'const committedDraftRev = admissionCore ? eworkWorkspaceDraftRevision(admissionCore) : undefined;','remember original draft revision after send')
 const mode="const sidebarMode=(research || activeView==='notes' || browserAppActive || pendingRight || boundProjectWelcome || projectWelcomeMode)&&(!homeGuideResident||homeGuideSidebar||browserAppActive||pendingRight);"
 change(mode,mode.replace("research || activeView==='notes'","research || activeView==='notes' || !subagentPanel&&['presentation','spreadsheet'].includes(activeView)").replace('||homeGuideSidebar||browserAppActive','||homeGuideSidebar||[\'presentation\',\'spreadsheet\'].includes(activeView)||browserAppActive'),'shared conversation')
 const page='"data-phase": phase,\n\t\t\t\t"data-odyssey-page": research ? "research" : hero ? "home" : "conversation",'
 change(page,page.replace('research ?','[\'presentation\',\'spreadsheet\'].includes(activeView)&&!subagentPanel ? activeView : research ?'),'resident layout')
 const welcomeAnchor='function HomeGuideNativeOriginalConversationRoot('
 change(welcomeAnchor,`const eworkModeWelcome=${JSON.stringify(modeWelcome)};
${installModeWelcomeShortcuts.toString()}
const eworkSheetContextOptOut=new WeakSet(),eworkPresentationContextOptOut=new WeakSet();
const eworkModeLocale=()=>document.documentElement.dataset.odysseyLocale==='en'?'en':'zh';
function subscribeEWorkModeLocale(notify){
 const observer=new MutationObserver(notify);
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-odyssey-locale']});
 return()=>observer.disconnect();
}
 function subscribePresentationReplyTarget(listener){
   document.addEventListener('sherlock:presentation-reply-target',listener);
   return ()=>document.removeEventListener('sherlock:presentation-reply-target',listener);
 }
function usePresentationDocument(sessionId){
 const read=()=>document.body.dataset.eworkPresentationSession===sessionId && ['editable','readonly'].includes(document.body.dataset.eworkPresentationReply);
 return react.useSyncExternalStore(subscribePresentationReplyTarget,read,read);
}
function eworkFactoryWelcomeMode(){
 return document.body.dataset.appFactoryAppId?'app-factory-run':'app-factory';
}
function subscribeFactoryWelcomeMode(notify){
 const observer=new MutationObserver(notify);
 observer.observe(document.body,{attributes:true,attributeFilter:['data-app-factory-app-id']});
 return()=>observer.disconnect();
}
function EWorkFactoryWelcome({sessionId,pending}){
 const mode=react.useSyncExternalStore(subscribeFactoryWelcomeMode,eworkFactoryWelcomeMode,eworkFactoryWelcomeMode);
 return react.createElement(EWorkModeWelcome,{sessionId,mode,pending});
}
function EWorkModeWelcome({sessionId,mode,pending=false}){
 const hasPresentation=usePresentationDocument(sessionId);
 const language=react.useSyncExternalStore(subscribeEWorkModeLocale,eworkModeLocale,eworkModeLocale);
 const {heading,body,inactiveBody,labels}=eworkModeWelcome[mode][language];
 const tabId=mode==='browser'?document.body.dataset.browserActiveTab:mode==='messaging'?document.body.dataset.eworkMessagingConversation:undefined;
 const idle=mode==='messaging'&&!tabId;
 const copy=idle?inactiveBody:body;
 const choose=index=>window.dispatchEvent(new CustomEvent('sherlock:mode-quick-prompt',{detail:{sessionId,mode,index,pending,tabId}}));
 const h=react.createElement,br=()=>h('br');
 return h('div',{className:'ew-sheet-welcome','data-mode-welcome':mode,'data-fit-panel-welcome':['app-factory','app-factory-run','browser','knowledge','messaging','scheduled','integrations'].includes(mode)?'':undefined,'data-research-empty-state':['notes','research'].includes(mode)?'':undefined,'data-note-empty-state':mode==='notes'?'':undefined},
  h('div',{className:'ew-sheet-welcome-content'},
  h('h2',null,heading[0],br(),heading[1]),
  h('p',null,copy[0],br(),copy[1]),
  h('div',{className:'ew-sheet-welcome-actions'},(mode==='presentation'&&!hasPresentation?labels.slice(0,1):labels).map((title,i)=>h('button',{key:i,className:'ew-sheet-welcome-action',type:'button','data-prompt':i,disabled:idle,onClick:()=>choose(i)},
   h('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,strokeLinejoin:'round','aria-hidden':true},
    h('path',{d:'M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3z'})),
   h('span',null,title))))));
}
function EWorkSpreadsheetContextBadge({sessionId,keyboard,input,disabled,presentation=false}){
 const hasPresentation=usePresentationDocument(sessionId);
 const language=react.useSyncExternalStore(subscribeEWorkModeLocale,eworkModeLocale,eworkModeLocale);
 const preference=presentation?eworkPresentationContextOptOut:eworkSheetContextOptOut;
 const [,update]=react.useReducer(n=>n+1,0),optOut=preference.has(keyboard);
 const hasRange=input?.occurrences?.some(item=>item.source===(presentation?'presentation-reference':'spreadsheet-range'));
 if(!keyboard||hasRange||presentation&&!hasPresentation)return null;
 const [use,skip]=presentation?(language==='en'?['Use current slide','Skip current slide']:['参考当前幻灯片内容','不参考当前幻灯片内容']):language==='en'?['Use current workbook','Skip current workbook']:['参考当前表格内容','不参考当前表格内容'];
 const toggle=()=>{
  if(optOut)preference.delete(keyboard);
  else preference.add(keyboard);
  update();
 };
 return react.createElement(EWorkContextToggle,{use,skip,optOut,disabled,toggle});
}
function EWorkImageCanvasContextBadge({input,disabled}){
 const app=eworkImageFactory;
 const snapshot=react.useSyncExternalStore(app?.subscribe??(()=>()=>{}),app?.getSnapshot??(()=>null),()=>null);
 const language=react.useSyncExternalStore(subscribeEWorkModeLocale,eworkModeLocale,eworkModeLocale);
 const reference=snapshot?.reference;
 if(!reference || input?.occurrences?.some(item=>item.source==='image-factory-layer'))return null;
 const [use,skip]=language==='en'?['Use current canvas','Skip current canvas']:['参考当前画板内容','不参考当前画板内容'];
 return react.createElement(EWorkContextToggle,{key:reference.scope??reference.sceneId,image:true,use,skip,
  optOut:!reference.enabled,disabled:disabled||snapshot.switchingWorkspace,toggle:()=>app.toggleReference(reference)});
}
function EWorkContextToggle({image,use,skip,optOut,disabled,toggle}){
 const [open,setOpen]=react.useState(false),id=react.useId();
 const h=react.createElement;
 return h('div',{'data-sheet-context-anchor':'','data-image-context-anchor':image?'':undefined,
  onBlur:event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)},
  onKeyDown:event=>{if(event.key==='Escape'&&open){event.stopPropagation();setOpen(false);event.currentTarget.firstElementChild?.focus()}}},
  h('button',{type:'button','data-sheet-context-badge':'','data-opt-out':optOut||undefined,disabled,'aria-expanded':open,'aria-controls':open?id:undefined,onClick:()=>setOpen(!open)},optOut?skip:use),
  open&&h('div',{id,'data-sheet-context-directory':'',role:'region','aria-label':use},
   h('button',{type:'button',disabled,onClick:()=>{toggle();setOpen(false)}},optOut?use:skip)));
}
${welcomeAnchor}`,'right pane welcome component')
 const portal='pendingRight ? researchConversationView : activeView === \'notes\' && document.body.dataset.workspaceSurface!==\'browser\' ?'
 change(portal,"pendingRight ? researchConversationView : activeView==='presentation'&&!browserAppActive&&!subagentPanel ? (conversationVacant ? react.createElement(EWorkModeWelcome,{sessionId,mode:'presentation'}) : sessionPresentation.conversationView) : activeView==='spreadsheet'&&!browserAppActive&&!subagentPanel ? (conversationVacant ? react.createElement(EWorkModeWelcome,{sessionId,mode:'spreadsheet'}) : sessionPresentation.conversationView) : activeView==='notes'&&!browserAppActive&&!subagentPanel ?",'right pane welcome')
 const notePortal='EWorkNotesConversation,{sessionId,t,empty:conversationVacant,children:sessionPresentation.conversationView}'
 change(notePortal,"EWorkNotesConversation,{sessionId,t,empty:conversationVacant,welcomeView:react.createElement(EWorkModeWelcome,{sessionId,mode:'notes'}),children:sessionPresentation.conversationView}",'notes welcome without replacing native history')
 const researchWelcome=': researchEmpty ? (0, react_jsx_runtime.jsx)("div", {\n\t\t\t\tclassName: "sRp_emptyState",'
 change(researchWelcome,`: researchEmpty && ['browser','knowledge'].includes(composerApp) ? react.createElement(EWorkModeWelcome,{sessionId,mode:composerApp,pending:!!rightProjectDraft||pendingRight})
  : researchEmpty && research && !browserAppActive && !subagentPanel ? react.createElement(EWorkModeWelcome,{sessionId,mode:'research'}) `+researchWelcome,'workspace welcome without replacing personal history')
 const replyStart=source.indexOf('function ResearchAssistantCanvasAction(')
 const replyEnd=source.indexOf('function registerResearchAssistantActions(',replyStart)
 if(replyStart<0||replyEnd<0)throw Error('Presentation reply action missing')
 const replyAction=source.slice(replyStart,replyEnd)
 // The conversation is portalled into a resident sidebar. React context follows
 // the portal when switching apps, even while an earlier editor is still mounted.
 change('composerPortal, researchConversationPortal,',
   "composerPortal, react.createElement(WorkbenchReplyMode.Provider,{value:{mode:rightProjectMode,sessionId,workspace:rightProjectMode==='research'?researchWorkspace:undefined}},researchConversationPortal),",
   'scope sidebar reply actions to the visible app')
 change(replyAction,`const WorkbenchReplyMode=react.createContext(null);
 `+addPresentationReplyDestination(replyAction),'insert the assistant reply on the current presentation slide')
 const inputBar='function InputBar({ subagentPanel=false,'
 change(inputBar,inputBar.replace('subagentPanel=false','eworkSpreadsheet=false, eworkPresentation=false, eworkWorkspaceDocument, eworkNoteContext, eworkImageFactory:eworkImageCanvas=false, subagentPanel=false'),'spreadsheet context composer input')
 const barProps='eworkNotes:activeView === "notes",'
 change(barProps,barProps+"\n eworkPresentation:activeView==='presentation'&&!browserAppActive&&!pendingRight&&!subagentPanel, eworkSpreadsheet:activeView==='spreadsheet'&&!browserAppActive&&!pendingRight&&!subagentPanel,", 'spreadsheet context surface')
 const canvasContext='researchCanvasWorkspace: research && sessionId !== void 0 ? researchWorkspace : void 0,'
 change(canvasContext,canvasContext.replace('research &&','research && !browserAppActive && !pendingRight && !subagentPanel &&'),'research context surface')
 const badge='researchCanvasWorkspace !== void 0 && (0, react_jsx_runtime.jsx)(ResearchCanvasContextBadge, { workspace: researchCanvasWorkspace, input, keyboard, t, disabled }, sessionId),'
 change(badge,"eworkNoteContext,\n eworkImageCanvas && react.createElement(EWorkImageCanvasContextBadge,{key:sessionId,input,disabled}),\n "+badge+"\n (eworkSpreadsheet||eworkPresentation) && react.createElement(EWorkSpreadsheetContextBadge,{key:(eworkWorkspaceDocument??sessionId)+String(eworkPresentation),sessionId:eworkWorkspaceDocument??sessionId,keyboard,input,disabled,presentation:eworkPresentation}),",'spreadsheet context badge')
 for(const [before,after] of [["notes:'新笔记',trajectory:", "notes:'新笔记',spreadsheet:'新表格',presentation:'新演示',trajectory:"],["notes:'New Note',trajectory:", "notes:'New Note',spreadsheet:'New Spreadsheet',presentation:'New Presentation',trajectory:"]]){
  const nativeTitle=source.split('/* browser-app-native:v1 */')[0]
  if(nativeTitle.split(before).length===2)change(before,after,'spreadsheet blank title '+before)
 }
 const utilities=`children: [active?.id === 'notes' && (0,react_jsx_runtime.jsx)(EWorkNoteExportMenu,{sessionId}), renderSlot("conversation.session.header.utilities", {})]`
 change(utilities,utilities.replace('children: [', "children: [active?.id==='presentation' && react.createElement('div',{'data-ework-presentation-actions':sessionId}),active?.id==='spreadsheet' && react.createElement('div',{'data-ework-spreadsheet-actions':sessionId,'data-ework-spreadsheet-title':explicitSessionTitle?.trim()||(!blankResearchTitle&&ancestry.at(-1)?.displayTitle)||(document.documentElement.dataset.odysseyLocale==='en'?'New Spreadsheet':'新表格')}),"),'spreadsheet top bar actions')
 const binding="const mode=active.id==='notes'?'notes':active.id==='research'?'research':'conversation';"
 change(binding,binding.replace(":'conversation'",":['presentation','spreadsheet'].includes(active.id)?active.id:'conversation'"),'tool mode')
 const select='const selectView = (0, react.useCallback)((viewId) => {'
 change(select,select+`
                const leavingPresentation=active?.id==='presentation'&&viewId!=='presentation'&&document.body.dataset.eworkPresentationSession===sessionId;
                if(leavingPresentation||active?.id==='spreadsheet'&&viewId!=='spreadsheet'&&document.body.dataset.eworkSpreadsheetSession===sessionId){
                  void (leavingPresentation?window.dshDesktop.presentationFlush(sessionId):window.dshDesktop.spreadsheetFlush(sessionId)).then(()=>{if((leavingPresentation?document.body.dataset.eworkPresentationSession:document.body.dataset.eworkSpreadsheetSession)===sessionId){
                    explicitHomeViewSessions.delete(sessionId);explicitResearchViewSessions.add(sessionId);
                    if(viewId!=='research')clearInitialResearchSession(sessionId);
                    actions.setView(viewId);
                  }}).catch(()=>{});
                  return;
                }
 `,'flush before leaving')
 const selectEnd='}, [actions, sessionId]);\n\t\t\tconst ancestry ='
 change(selectEnd,selectEnd.replace('[actions, sessionId]','[actions, sessionId, active?.id]'),'view lifecycle')
 const chip='children: [chip.source === "pptx-annotation" && renderPptxAnnotationPin'
 const gridIcon=`react.createElement('svg',{width:14,height:14,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,'aria-hidden':true},react.createElement('rect',{x:4,y:4,width:16,height:16,rx:2}),react.createElement('path',{d:'M4 9h16M4 14h16M10 4v16'}))`
 change(chip,chip.replace('children: [',`children: [chip.source==='app-factory-mark' && renderFactoryMarkPin(react,eworkImageFactory?.previewMarks?.info(chip.ref)?.ordinal,pptxReferenceAssets[selectedResearchOccurrenceId===chip.occurrenceId?'pin18-selected':'pin18-normal']), chip.source==='image-factory-layer' && react.createElement('svg',{width:14,height:14,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,'aria-hidden':true},react.createElement('path',{d:'m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5'})), chip.source==='presentation-reference' && react.createElement('span',{'aria-hidden':true,className:'ew-presentation-chip-icon'}), chip.source==='spreadsheet-range' && ${gridIcon}, chip.source==='knowledge-reference' && react.createElement('svg',{width:14,height:14,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,'aria-hidden':true},react.createElement('path',{d:'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zm0 0v14'})), `),'range chip icon')
 const remove='(researchReference !== null || chip.source === "pptx-annotation") && selectedResearchOccurrenceId'
 change(remove,remove.replace('|| chip.source', '|| chip.source === "app-factory-mark" || chip.source === "presentation-reference" || chip.source === "spreadsheet-range" || chip.source === "knowledge-reference" || chip.source === "image-factory-layer" || chip.source'),'range chip removal')
 const nativeDrag='draggable: researchReference !== null && !provisionalResearchReferences.has(chip.occurrenceId) && !locked && !machineBusy,'
 change(nativeDrag,nativeDrag.replace('researchReference !== null', '(researchReference !== null || chip.source === "image-factory-layer")')
  .replace('&& !locked', '&& !isImageLayerPreview(chip) && !locked'),'layer chip dragging')
 const provisionalMark='"data-provisional": provisionalResearchReferences.has(chip.occurrenceId) || void 0,'
 change(provisionalMark,provisionalMark.replace('|| void 0', '|| isImageLayerPreview(chip) || void 0'),'layer chip provisional state')
 for(const kind of ['onDragStart','onDragEnd']){
  const disabled=kind+': researchReference === null ? void 0 :'
  change(disabled,disabled.replace('researchReference === null','researchReference === null && chip.source !== "image-factory-layer"'),'layer chip '+kind)
 }
 const reveal='if(chip.source === "pptx-annotation") window[Symbol.for("sherlock:pptx-annotation-input")]?.selectReference?.(chip.ref);'
 change(reveal,reveal+'\n                                if(chip.source === "app-factory-mark") eworkImageFactory?.previewMarks.reveal(chip.ref);','reveal preview mark')
 const history='function projectUserText(text, openFile) {'
 change(history,history+`
 const appMarks=typeof factoryMarkMessageParts==='function' && factoryMarkMessageParts(text)
 if(appMarks)return react.createElement(react.Fragment,null,appMarks.map((part,i)=>part.label?
  react.createElement('span',{key:i,className:MessageItem_module_css_default.refChip,'data-ref-chip':'app-factory-mark',title:'应用标记 '+part.ordinal+' · '+part.label},renderFactoryMarkPin(react,part.ordinal,${JSON.stringify(pptxAnnotationAssets['pin18-normal'])}),part.label):
  react.createElement(react.Fragment,{key:i},projectUserText(part.text,openFile))))
 const sheetParts=(${presentationMessageParts.toString()})(text)??(${spreadsheetMessageParts.toString()})(text)
 if(sheetParts)return react.createElement(react.Fragment,null,sheetParts.map((part,i)=>part.label?
  react.createElement('span',{key:i,className:MessageItem_module_css_default.refChip,'data-ref-chip':part.source||'spreadsheet-range',title:part.label},part.source==='presentation-reference'?react.createElement('span',{className:'ew-presentation-chip-icon','aria-hidden':true}):${gridIcon},part.label):
  react.createElement(react.Fragment,{key:i},projectUserText(part.text,openFile))))
 `,'sent range chip')
 const commit='shell?.commitSend(attempt.imageIds, attempt.draftState.draft);'
 change(commit,`if(!ownsWorkspaceDraft())return;
                let presentationMarks;
                if(document.body.dataset.eworkPresentationSession===session.sessionId){
                  try{
                    const refs=attempt.draftState.occurrences.filter(o=>o.source==='presentation-reference').map(o=>JSON.parse(o.ref));
                    presentationMarks=refs.filter(ref=>ref.kind==='mark');
                    await window.dshDesktop.presentationAdmission(session.sessionId,attempt.text,refs,!eworkPresentationContextOptOut.has(shell));
                    if(!ownsWorkspaceDraft()||document.body.dataset.eworkPresentationSession!==session.sessionId||this.researchSendAttempts.get(session.sessionId)!==sendAttempt)return;
                  }catch(error){shell?.notify('error',error?.message??'演示尚未同步，草稿已保留。');return}
                }else if(attempt.draftState.occurrences.some(o=>o.source==='presentation-reference')){shell?.notify('error','请回到演示发送选区引用。');return}
                if(document.body.dataset.eworkSpreadsheetSession===session.sessionId){
                  try{
                    const sheetRefs=(${collectSpreadsheetReferences.toString()})(attempt.draftState);
                    if(!window.dshDesktop?.spreadsheetAdmission)throw Error('表格尚未就绪，草稿已保留。');
                    await window.dshDesktop.spreadsheetAdmission(session.sessionId,attempt.text,sheetRefs,!eworkSheetContextOptOut.has(shell));
                    if(shell?.disposed||this.researchSendAttempts.get(session.sessionId)!==sendAttempt||
                       shell&&shell.snapshot.draftRev!==shellSnapshot?.draftRev||
                       document.body.dataset.eworkSpreadsheetSession!==session.sessionId)return;
                  }catch(error){shell?.notify("error",error?.message??"表格尚未同步，草稿已保留。");return}
                } else if(attempt.draftState.occurrences.some(o=>o.source==='spreadsheet-range')){
                  shell?.notify("error","请回到表格发送选区引用，或先移除选区。");return;
                }
                if(!ownsWorkspaceDraft())return;
                `+commit,'capture before composer commits')
 const acceptedCleanup='if (this.researchSendAttempts.get(session.sessionId) === sendAttempt) {\n\t\t\t\t\t\tthis.researchContextRetries.delete(session.sessionId);'
 change(acceptedCleanup,`if(presentationMarks?.length && document.body.dataset.eworkPresentationSession===session.sessionId){
                  window.dispatchEvent(new CustomEvent('sherlock:presentation-marks-submitted',{detail:{
                    sessionId:session.sessionId,documentId:presentationMarks[0].documentId,ids:presentationMarks.map(ref=>ref.id)
                  }}));
                }
                `+acceptedCleanup,'dismiss accepted presentation mark comments')
 return source+'\n'+restore+JSON.stringify(entries).replaceAll('*/','*\\/')+' */'
}

export function hideTrajectoryTab(source){
 const tag='/* ework:trajectory-tab-hidden */'
 if(source.includes(tag))return source
 const start=source.indexOf('ctx.slots.inject("conversation.view", () => ctx.slots.register({')
 const end=source.indexOf('}, TrajectoryView));',start)
 if(start<0||end<0||!source.slice(start,end).includes('id: "trajectory"'))throw Error('Trajectory tab registration missing')
 // Keep trajectory event types, tool details and history processing registered.
 return source.slice(0,start)+tag+'\n\t\t'+source.slice(end+'}, TrajectoryView));'.length)
}
