// Only use event kinds, timestamps and allowlisted operations for live status.
export function conversationToolOperation(name, raw, english, preparing = false) {
 const say=(zh,en)=>english?en:zh
 // Some streams contain only a prefix of the arguments. Match a complete
 // first field without parsing a large or incomplete source document.
 const operation=/^\s*\{\s*"(?:op|action)"\s*:\s*"([a-z_]{1,36})"/u.exec(typeof raw==='string'?raw.slice(0,500):'')?.[1]
 if(name==='app_factory'){
  if(operation==='save')return preparing?say('正在生成应用草稿…','Generating the app draft…'):say('正在保存应用草稿…','Saving the app draft…')
  if(operation==='patch'||operation==='edit_mark')return preparing?say('正在生成应用修改…','Preparing app changes…'):say('正在应用修改…','Applying app changes…')
  if(preparing)return say('正在准备应用操作…','Preparing an app action…')
  if(operation==='read_source')return say('正在读取应用源码…','Reading the app source…')
  if(operation==='repository')return say('正在读取项目仓库…','Reading the project repository…')
  if(operation==='deploy')return say('正在构建应用…','Building the app…')
  if(['observe','click','select','input'].includes(operation))return say('正在检查应用预览…','Checking the app preview…')
  return say('正在操作应用…','Working on the app…')
 }
 if(name==='client_action'){
  let capability=/^\s*\{\s*"capability"\s*:\s*"([a-z.]{1,48})"/u.exec(typeof raw==='string'?raw.slice(0,500):'')?.[1]
  if(!capability&&!preparing&&typeof raw==='string'&&raw.length<=16000){
   try{capability=JSON.parse(raw)?.capability}catch{}
  }
  if(typeof capability==='string'){
   if(preparing){
    if(capability.startsWith('knowledge.'))return say('正在准备知识库操作…','Preparing a knowledge base action…')
   }else{
    if(['knowledge.local.search','knowledge.shared.search','knowledge.filter'].includes(capability))return say('正在检索知识库资料…','Searching the knowledge base…')
    if(['knowledge.file.read','knowledge.shared.read','knowledge.markdown.inspect','knowledge.inspect'].includes(capability))return say('正在读取知识库资料…','Reading knowledge base materials…')
    if(capability==='spreadsheet.inspect')return say('正在读取工作表…','Reading the spreadsheet…')
    if(capability==='spreadsheet.apply')return say('正在更新工作表…','Updating the spreadsheet…')
    if(capability==='presentation.inspect')return say('正在读取演示文稿…','Reading the presentation…')
    if(capability==='presentation.apply')return say('正在修改演示文稿…','Updating the presentation…')
    if(capability==='notes.blocks.read')return say('正在读取笔记…','Reading the note…')
    if(capability==='notes.blocks.apply')return say('正在修改笔记…','Updating the note…')
    if(capability==='conversation.components.create')return say('正在创建对话组件…','Creating a chat component…')
   }
  }
 }
 if(!preparing&&name==='image_generate')return say('正在生成图像…','Generating an image…')
 if(!preparing&&name==='research_workbench_create')return say('正在提交工作台组件计划…','Submitting the workbench component plan…')
 if(name==='browser_use'){
  if(preparing)return say('正在准备浏览器操作…','Preparing a browser action…')
  if(operation==='open')return say('正在打开网页…','Opening the page…')
  if(operation==='observe')return say('正在读取当前网页…','Reading the current page…')
  if(operation==='input')return say('正在填写网页输入框…','Filling a page field…')
  return say('正在操作网页…','Working on the page…')
 }
 if(preparing)return say('正在准备工具调用…','Preparing a tool call…')
 return null
}

export function conversationModelActivity(data,english) {
 if (!data || !['streaming','running','open'].includes(data.status)) return null
 const block=data.blocks?.findLast(value=>value?.kind==='tool-call' && (value.name||value.argsRaw) ||
   (value?.kind==='text'||value?.kind==='reasoning') && typeof value.text==='string' && value.text.length)
 if(!block)return null
 const language=(zh,en)=>english?en:zh
 const kind=block.kind==='tool-call'?'preparing-tool':block.kind==='text'?'reply':'thinking'
 const label=kind==='preparing-tool'?conversationToolOperation(block.name,block.argsRaw,english,true):
  kind==='reply'?language('正在整理回复…','Composing response…'):language('模型正在推理…','The model is reasoning…')
 return {kind,label,...Number.isFinite(data.lastActivityAt)?{lastEventAt:data.lastActivityAt}:{}}
}

export function conversationReceiptTiming(activity,now,english) {
 const at=activity?.lastEventAt
 if(!Number.isFinite(at)||!Number.isFinite(now))return ''
 const seconds=Math.floor(Math.max(0,now-at)/1000)
 if(seconds<15){
  const activeStream=activity.kind==='thinking'||activity.kind==='preparing-tool'
  return activeStream&&now-activity.startedAt>=15000?(english?'Model updated in the last 15s':'最近 15 秒内收到模型更新'):''
 }
 const elapsed=seconds<60?(english?seconds+'s':seconds+' 秒'):(english?Math.floor(seconds/60)+'m '+seconds%60+'s':Math.floor(seconds/60)+' 分 '+seconds%60+' 秒')
 return english?'Last update '+elapsed+' ago':'上次更新距今 '+elapsed
}

// Pending home drafts and all resident workspaces use this same native InputBar.
export function ConversationPreparingNotice({sessionId,english}) {
 const sent=react.useSyncExternalStore(NativeConversationSubmissions.subscribe,()=>!!NativeConversationSubmissions.read(sessionId))
 const [observedAt]=react.useState(Date.now)
 if(sent)return null
 return react.createElement('div',{'data-chat-preparing-send':'',role:'status'},
  english?'Preparing to send…':'正在准备发送…',react.createElement(ConversationReceiptTime,{activity:{lastEventAt:observedAt},english}))
}

export function ConversationReceiptTime({activity,english}) {
 const [now,setNow]=react.useState(Date.now)
 const hasTimestamp=Number.isFinite(activity.lastEventAt)
 react.useEffect(()=>{
   if(!hasTimestamp)return
   const id=setInterval(()=>setNow(Date.now()),1000)
   return()=>clearInterval(id)
 },[hasTimestamp])
 const text=conversationReceiptTiming(activity,now,english)
 return text?react.createElement('span',{'data-chat-progress-evidence':'','aria-live':'off'},text):null
}
