import {isAbsolute,relative,resolve,sep} from 'node:path'
import {appFactoryTurnId} from './app-factory-turn.js'
import {canvasHumanText} from './canvas-task-routing.js'
import {authoredInstruction} from './client-web-scope.js'
import {parseConversationComponentManifest} from './conversation-component-contract.js'
import {deliveryPathsFromFinalText} from './delivery-file-model.js'

// A request can only open a review. Publishing always takes a separate click.
export function chatAppIntent(text,{ignorePanel=false}={}) {
  const prompt = authoredInstruction(text?.replace(/[「“《"]\s*((?:我的)?应用(?:程序)?|[＋+]|加号)\s*[」”》"]/gu,'$1'))
    .replace(/^\s*>.*$|[\x60][^\x60\n]*[\x60]/gmu,' ').trim()
  if (!prompt || /(?:如何|怎么|怎样|能否|是否|为什么|介绍|示例|比如|举例|什么意思|能不能|[了么]吗|[？?]$)|(?:别|勿|禁止|不用|无需|暂不|不要|不必|取消|停止|先不|不想)[^，。！？\n]{0,20}(?:发布|上架|添加|放到|保存|安装)|(?:应用商店|正式版|外网|公网|推送到|全公司|所有人|全员|对外发布)|\b(?:github|npm|vercel|cloudflare|app store|google play|how to|how (?:do|can)|don't|do not|never|without|example)\b/iu.test(prompt)) return
  if (/(?:别|不要|不用|勿|不必|先不|不想|无需|请勿)[^，。\n]{0,36}(?:移除|删除|删掉|卸载|固定|加入|加到|添加)|别把|删除按钮|移除按钮|删除功能/u.test(prompt)) return
  const right=/(?:右侧|右边)(?:栏|屏|面板|边栏|窗口|区|的?\s*(?:[＋+]|加号|菜单))|右栏|\bright[- ](?:side(?:bar)?|panel|pane|drawer)\b/iu.test(prompt) ||
    // Allow brief follow-up commands, without treating layout edits as installation.
    /^(?:请|麻烦|帮我|再|也|把|将|它|这个|该|当前|刚才|的|小|应用(?:程序)?|工具|app|\s)*(?:(?:加(?:入|上)?|添加|固定|放)(?:到|至|在|进|入)右[侧边]|从右[侧边](?:移除|删掉|删除|拿掉)(?:这个应用|这个工具|它)?)(?:吧|一下|[。！!]|\s)*$/iu.test(prompt)
  if(right && !ignorePanel) {
    if(/取消.{0,15}固定|(?:移除|删除|删掉|去掉|拿掉|取消固定|撤下|卸载)(?:吧|。|$|.{0,12}(?:这个|入口|菜单|应用|工具|右侧|右边))|\b(?:unpin|remove|delete)\b/iu.test(prompt))return 'panel-remove'
    if(/(?:加(?:入|上)?|添加|固定|放|安装|发布|保存|移动)(?:一下)?(?:到|至|在|进|入).{0,16}右|右(?:侧|边).{0,16}(?:添加|加入|固定|安装|放入).{0,10}(?:这个|应用|工具)|\b(?:add|pin|install|put|save)\b.{0,80}\bright\b/iu.test(prompt))return 'panel-add'
  }
  if(/(?:移除|删除|删掉|卸载)(?:一下)?(?:我|这个|该|当前|刚刚|刚才|的|发布|开发|做好|创建|已|本地|小|\s|[「“《"][^」”》"]{1,128}[」”》"])*(?:应用(?:程序)?|app)(?:[「“《"][^」”》"]{1,128}[」”》"])?(?:吧|一下|[。！!，,]|$)|(?:把|将).{0,35}(?:应用|app)(?:程序)?(?:永久)?(?:删除|删掉|卸载)(?:吧|[。！!]|$)|\b(?:delete|uninstall|remove) (?:this|the|my) app[.!]?$/iu.test(prompt))return 'delete'
  if (/发布(?:为|成|一个)?(?:一个)?新应用|另存为(?:一个)?(?:新)?应用|\bas (?:a )?new app\b/iu.test(prompt)) return 'new'
  if (/发布(?:一个)?(?:新的?|更新|下一)版本|重新发布|再发布一次|更新(?:到|至)(?:我的)?应用|更新已发布的应用|\b(?:republish|publish (?:a |the )?(?:new version|update))\b/iu.test(prompt)) return 'update'
  if (/(?:发布|上架|安装|添加|放|加入|保存|加)(?:一下)?(?:为|成|到|至|进|入)(?:一个)?(?:我[的]?|本地|这个|当前|客户端|EWork|Odyssey|个人|桌面|里|的|\s)*(?:应用(?:程序)?|apps?\b)|发布(?:一下)?(?:这个|当前|刚才的|我的|该)?(?:小)?应用(?:程序)?(?:吧|一下|。|$)|(?:把|将).{0,30}(?:工具|应用|网页|组件|小程序).{0,8}(?:发布|上架)(?:吧|一下|。|$)|\b(?:publish|save|add|install)\b.{0,80}\b(?:as (?:an? )?app|(?:to|in) (?:my |the )?(?:ework |odyssey )?apps|this app)\b/iu.test(prompt)) return 'publish'
}

function publicationPlan(text) {
  const intent=chatAppIntent(text)
  if(!intent)return
  if(intent==='panel-add' && /发布|上架|另存为|我的应用|\b(?:publish|republish|my apps)\b/iu.test(text)) {
    const release=chatAppIntent(text,{ignorePanel:true})
    if(['new','update','publish'].includes(release))return {intent:release,addToPanel:true}
  }
  return {intent}
}

export function chatAppGuidance(turn) {
  if (turn.mode !== 'conversation' || turn.appFactory || turn.backgroundWork || turn.quickCommand || turn.welcome) return ''
  const plan=publicationPlan(turn.text)
  if (!plan)return ''
  const {intent,addToPanel}=plan
  if (intent==='delete'||intent==='panel-remove')return '\n【管理本机应用】本轮结束后客户端会弹窗，请用户确认'+(intent==='delete'?'永久删除应用及其项目、版本和运行数据':'仅移除右侧「＋」菜单入口，保留应用和数据')+'。不得自行删除文件、执行删除命令、编辑数据库或宣称已完成。'
  if (intent==='panel-add')return '\n【添加右侧应用】本轮结束后客户端会弹窗确认添加至右侧「＋」菜单。已有发布版时直接沿用。首次发布请提供当前项目 HTML、package.json 的 Markdown 链接或沿用可运行的对话 HTML 组件，供用户预览并确认发布。不要自行编辑客户端配置或宣称已添加。'
  return '\n【发布到本机应用】本轮成功结束后客户端会打开发布预览，由用户确认。'+(addToPanel?'同一弹窗会一并确认添加到右侧「＋」菜单。':'')+'已有可运行成果时沿用原文件或对话 HTML 组件，无需重写。若同时要求修改，先按要求改完原项目并验证。只有代码片段时在当前工作区保存为独立 HTML，内联脚本、样式和资源，保留原有 localStorage 键。新写或改动持久化逻辑时，监听 storage 事件以刷新同时打开的另一处视图，写入前读取最新数据。多文件项目提供 index.html 或含依赖锁的 Vite / Next.js 项目的 package.json。在最终答复中用 Markdown 链接标明实际入口文件，组件可直接沿用。说明需要用户核对预览后确认，不要宣称已经发布、上传代码或操作客户端数据库。'
}

function componentFromResult(message,sessionId,turn) {
  if (message?.source?.kind!=='tool') return
  for (const block of message.content ?? []) {
    if (block.type!=='tool-result' || block.isError!==false || block.toolCallId!==message.source.callId) continue
    for (const part of block.content ?? []) {
      if (part.type!=='text' || typeof part.text!=='string' || part.text.length>16384 || !part.text.includes('renderManifest')) continue
      try {
        const result=JSON.parse(part.text), manifest=parseConversationComponentManifest(result?.data?.renderManifest)
        if (manifest && manifest.sessionId===sessionId && manifest.turnId===String(turn) &&
            result.capability==='conversation.components.create' && result.requestId===manifest.requestId &&
            result.status==='succeeded' && result.effect?.kind==='conversation-component' && result.effect.state==='saved' &&
            result.effect.componentId===manifest.componentId) return manifest.componentId
      } catch { /* Plain tool responses aren't receipts. */ }
    }
  }
}

// Only identity hints cross the loopback bridge. The main process resolves the
// selected file under the active workspace or re-reads an owned HTML component.
export function chatAppPublication(session,endSeq) {
  const {events,header,id}=session
  let cursor=events.length-1
  while (cursor>=0 && events[cursor].seq>=endSeq) cursor--
  let request
  for (let i=cursor;i>=0;i--) {
    const row=events[i]
    if (row.type==='turn/start' || row.type==='turn/end') break
    // Runtime context and the skill catalog are also user/message events.
    // Only a human instruction can request a review or supersede an earlier one.
    if (row.type==='user/message' && row.data?.source?.kind==='user') {request=row.data; break}
  }
  if (request?.source.clientMode!=='conversation' || appFactoryTurnId(request) ||
      /^(?:quick-command|athena|scheduled)-/.test(id)) return
  const text=canvasHumanText(request.content.filter(part=>part.type==='text').map(part=>part.text).join('\n')
    .replace(/<browser-source>[\s\S]*?<\/browser-source>|<group-work-context>[\s\S]*?<\/group-work-context>/gu,''))
  const plan=publicationPlan(text)
  if (!plan) return
  const {intent}=plan
  const sources=[], seen=new Set(), succeeded=new Set()
  let bytes=0, completed=true, final=true
  function add(kind,value) {
    if (!value || value.length>1024 || seen.has(kind+':'+value) || sources.length>=16) return
    const item={kind,value}, size=Buffer.byteLength(JSON.stringify(item))
    if (bytes+size>5000) return
    bytes+=size
    seen.add(kind+':'+value)
    sources.push(item)
  }
  function file(path) {
    if (typeof path!=='string' || !/(?:\.html?|(?:^|[\\/])package\.json)$/iu.test(path)) return
    const name=relative(header.cwd,resolve(header.cwd,path))
    if (!name || isAbsolute(name) || name.split(sep).some(part=>part.startsWith('.') || part==='node_modules')) return
    add('file',name.split(sep).join('/'))
  }
  for (let i=cursor;i>=Math.max(0,cursor-3000) && sources.length<16;i--) {
    const {type,data}=events[i]
    if (type==='turn/end') {completed=data.reason?.kind==='completed';final=true;succeeded.clear();continue}
    if (!completed) continue
    const message=data?.message
    if (type==='assistant/message' && final && message?.content) {
      final=false
      const answer=message.content.filter(p=>p.type==='text').map(p=>p.text).join('\n')
      for (const path of deliveryPathsFromFinalText(answer,header.cwd)) file(path)
    } else if (type==='tool/result') {
      add('component',componentFromResult(message,id,data.turn))
      if (message?.source?.callId && message.content?.some(p=>p.type==='tool-result' && p.isError===false)) succeeded.add(message.source.callId)
    } else if (type==='tool/call' && succeeded.has(data.callId) &&
      (/^(?:write_file|edit_file|create_file)$/.test(data.name) || data.name==='str_replace_editor' && /^(?:create|insert|str_replace)$/.test(data.arguments?.command))) {
      file(data.arguments?.path ?? data.arguments?.file_path)
    }
  }
  const named = item=>item.kind==='file' && text.includes(item.value.split('/').at(-1))
  sources.sort((a,b)=>Number(named(b))-Number(named(a)))
  const targetName=/^(?:delete|panel-)/.test(intent) && [...text.matchAll(/[「“《"]([^」”》"\x00-\x1f]{1,128})[」”》"]/gu)]
    .map(m=>m[1].trim()).find(name=>name&&!/^(?:[+＋]|我的应用|应用|加号|右侧屏)$/u.test(name))
  return {...plan,sources,...(targetName&&{targetName})}
}
