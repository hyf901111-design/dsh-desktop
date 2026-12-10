import {defineTool} from '@deepseek-ai/dsh-tools'
import {createHash,randomUUID} from 'node:crypto'
import {constants} from 'node:fs'
import {link,lstat,mkdir,open,realpath,unlink} from 'node:fs/promises'
import {basename,extname,isAbsolute,join,relative,sep} from 'node:path'
import {appFactoryTurnId} from './app-factory-turn.js'
import {activeFactoryGoal,latestAppTurn} from './app-factory-goal.js'
import {allowsWorkspaceAttachment,workspaceAttachmentTool} from './client-web-scope.js'
import {claimedWorkspaceMessage,clientModeTurn} from './client-mode-profile.js'
import {canvasHumanRequest} from './canvas-task-routing.js'
import {directWorkspaceAttachmentScope} from './workspace-attachment-scope.js'
import {maxVideoBytes} from './seedance-profile.js'
export {withWorkspaceAttachmentScope} from './workspace-attachment-scope.js'

const maxBytes=64*1024*1024
const publications=new Map()
const digest=value=>createHash('sha256').update(value).digest('hex')
const switched=()=>Error('本次附件操作的会话、账户或工作区已变化。')
const fileId=(a,b)=>a.dev===b.dev&&a.ino===b.ino
const extensions={'application/pdf':'.pdf','model/gltf-binary':'.glb','image/png':'.png','image/jpeg':'.jpg','image/svg+xml':'.svg','application/zip':'.zip','audio/mpeg':'.mp3','font/woff2':'.woff2','font/woff':'.woff','font/otf':'.otf','font/ttf':'.ttf','text/csv':'.csv','application/json':'.json'}
function basenameFor(name,mimeType) {
  const value=typeof name==='string'?name.trim():''
  if(value && (value!==basename(value)||/[\\/:*?"<>|\p{Cc}\p{Cf}]/u.test(value)||value.startsWith('.')||Buffer.byteLength(value)>160))throw Error('附件名称请使用单个文件名，限 160 字节。')
  const safe=value||'附件'
  return extname(safe)?safe:safe+(extensions[mimeType]||'.bin')
}
function sourceUrl(value) {
  if(typeof value!=='string'||value.length>8192)throw Error('请提供公开文件的 HTTPS 直链。')
  let url
  try{url=new URL(value)}catch{throw Error('请提供有效的公开文件 HTTPS 直链。')}
  if(url.protocol!=='https:'||url.username||url.password)throw Error('附件需要公开、无内嵌凭据的 HTTPS 直链。')
  return url
}
function endpoint(env){
  try{const url=new URL(env.SHERLOCK_LOCAL_SEARCH_URL)
    if(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/'&&!url.username&&!url.password&&!url.search&&!url.hash&&env.SHERLOCK_LOCAL_SEARCH_TOKEN)return url.origin
  }catch{}
}
async function getBytes(url,signal,{env=process.env,fetch:request=globalThis.fetch}){
  const origin=endpoint(env)
  if(!origin)throw Error('当前客户端未连接公开文件下载服务。')
  const response=await request(origin+'/download',{method:'POST',redirect:'error',signal,
    headers:{authorization:'Bearer '+env.SHERLOCK_LOCAL_SEARCH_TOKEN,'content-type':'application/json'},body:JSON.stringify({url:url.href})})
  if(!response.ok){
    const issue=await response.json().then(data=>data?.error).catch(()=>undefined)
    throw Error(typeof issue==='string'?issue.slice(0,450):'附件服务返回 HTTP '+response.status)
  }
  const length=Number(response.headers.get('content-length'))
  if(!Number.isSafeInteger(length)||length<=0||length>maxBytes){await response.body?.cancel();throw Error('附件长度无效或超过 64 MiB。')}
  const bytes=Buffer.from(await response.arrayBuffer());signal?.throwIfAborted()
  if(bytes.length!==length)throw Error('附件接收不完整。')
  return {bytes,mimeType:response.headers.get('x-odyssey-file-type')||'application/octet-stream',name:decodeURIComponent(response.headers.get('x-odyssey-file-name')||'')}
}
const canonical=url=>url.origin+url.pathname
function account(ctx){return ctx.get?.('eworkIntegrations')?.snapshot}

// A cancelling writer may remove its own unacknowledged link. Serialize
// identical destinations so a second caller cannot acknowledge that link first.
function publishFile(path,publish){
  const previous=publications.get(path)??Promise.resolve()
  const current=previous.then(publish,publish)
  publications.set(path,current)
  return current.finally(()=>{if(publications.get(path)===current)publications.delete(path)})
}
function sessionOwner(ctx,session,env){
  if(!session?.id||session.header?.parentSession||session.header?.origin==='subagent'||session.header?.delegationDepth>0||
    ctx.sessions?.get(session.id)!==session||typeof session.header?.cwd!=='string'||!isAbsolute(session.header.cwd))throw switched()
  const scope=account(ctx)
  if((ctx.get?.('eworkIntegrations')||env.EWORK_INTEGRATION_BRIDGE)&&(!scope?.ownerAccountId||!scope.runtimeEpoch))throw switched()
  return {cwd:session.header.cwd,accountId:scope?.ownerAccountId,epoch:scope?.runtimeEpoch}
}
async function writableWorkspace(ctx,session,cwd,allowSessionDirectory=false){
  const policy=await ctx.get?.('sandboxPolicy')?.resolve({session})
  if(!['workspace-write','danger-full-access'].includes(policy?.mode)||typeof policy.workspaceRoot!=='string'||
    policy.sessionId!==undefined&&policy.sessionId!==session.id)throw Error('当前会话工作区未授予写入权限，未保存附件。')
  const workspace=await ctx.workspaceRegistry?.resolveByPath(cwd)
  const standalone=allowSessionDirectory&&!workspace&&policy.sessionId===session.id
  if(!standalone&&(!workspace?.id||typeof workspace.path!=='string'))throw Error('没有可用于保存附件的当前会话工作区。')
  const root=await realpath(cwd)
  if(await realpath(policy.workspaceRoot)!==root||workspace&&await realpath(workspace.path)!==root)throw switched()
  return {root,id:workspace?.id}
}
export async function workspaceAttachmentWritable(ctx,session,env=process.env){
  try{
    const owner=sessionOwner(ctx,session,env)
    await writableWorkspace(ctx,session,owner.cwd)
    return true
  }catch{return false}
}

async function attachmentPublication(ctx,{session,signal,assertCurrent},env,allowSessionDirectory=false){
  const owner=sessionOwner(ctx,session,env)
  const check=()=>{
    signal?.throwIfAborted()
    assertCurrent?.()
    const now=sessionOwner(ctx,session,env)
    if(now.cwd!==owner.cwd||now.accountId!==owner.accountId||now.epoch!==owner.epoch)throw switched()
  }
  check()
  const workspace=await writableWorkspace(ctx,session,owner.cwd,allowSessionDirectory)
  const writable=async()=>{
    check()
    const now=await writableWorkspace(ctx,session,owner.cwd,allowSessionDirectory)
    if(now.id!==workspace.id||now.root!==workspace.root)throw switched()
    check()
  }
  return { session, owner, workspace, check, writable }
}

async function publishWorkspaceAttachment({session,owner,workspace,check,writable},file,name,deliveryFolder){
  const sha256=digest(file.bytes)
  await writable()
  const directory=join(workspace.root,deliveryFolder??'附件-'+digest(JSON.stringify([owner.accountId??'',session.id])).slice(0,16))
  if(!deliveryFolder)await mkdir(directory,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e})
  const folder=await lstat(directory)
  const verifyFolder=async()=>{
    const current=await lstat(directory)
    if(!current.isDirectory()||!fileId(folder,current)||await realpath(directory)!==directory)throw switched()
    check()
  }
  const path=join(directory,deliveryFolder ? name : sha256.slice(0,16)+'-'+name),temp=join(directory,'.'+randomUUID()+'.part')
  return publishFile(path,async()=>{
    await writable()
    await verifyFolder()
    let own,committed=false
    const handle=await open(temp,constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW|constants.O_RDWR,0o600)
    try{
      own=await handle.stat()
      await handle.writeFile(file.bytes)
      await handle.sync()
      await writable()
      await verifyFolder()
      try{await link(temp,path);committed=true}catch(e){if(e.code!=='EEXIST')throw e}
      const actual=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW)
      try{
        const stat=await actual.stat()
        if(!stat.isFile()||stat.size!==file.bytes.length||digest(await actual.readFile())!==sha256||!fileId(stat,await lstat(path)))throw Error('附件回读校验失败，未确认保存。')
      }finally{await actual.close()}
      await writable()
      await verifyFolder()
      return {kind:'workspace-attachment',saved:true,name,path,bytes:file.bytes.length,sha256,mimeType:file.mimeType}
    }catch(error){
      if(committed && own && fileId(own,await lstat(path).catch(()=>({}))))await unlink(path).catch(()=>{})
      throw error
    }finally{
      await handle.close()
      if(own&&fileId(own,await lstat(temp).catch(()=>({}))))await unlink(temp).catch(()=>{})
    }
  })
}

export async function downloadWorkspaceAttachment(ctx,execution,args,options={}){
  if(!allowsWorkspaceAttachment(execution.prompt))throw Error('此请求未授权在会话工作区保存公开文件。')
  const scope=await attachmentPublication(ctx,execution,options.env??process.env)
  if(!args||Object.getPrototypeOf(args)!==Object.prototype||Object.keys(args).some(key=>!['url','name','sourceUrl','license'].includes(key)))throw Error('附件操作只能指定公开文件、文件名、来源与许可。')
  const url=sourceUrl(args.url),source=args.sourceUrl===undefined?undefined:canonical(sourceUrl(args.sourceUrl))
  if(args.license!==undefined&&(typeof args.license!=='string'||args.license.length>600))throw Error('许可或署名说明限 600 个字符。')
  if(args.name!==undefined&&(typeof args.name!=='string'||!args.name.trim()))throw Error('请提供有效的附件名称。')
  if(args.name!==undefined)basenameFor(args.name,'')
  scope.check()
  const file=await getBytes(url,execution.signal,options)
  let name
  try{name=basenameFor(args.name||file.name,file.mimeType)}catch(e){if(args.name)throw e;name=basenameFor('',file.mimeType)}
  const saved=await publishWorkspaceAttachment(scope,file,name)
  return {...saved,source:canonical(url),...(source&&{sourceUrl:source}),...(args.license&&{license:args.license})}
}

function groupDeliveryFolder(session) {
  if (!clientModeTurn(session)?.backgroundWork) return
  const admitted = claimedWorkspaceMessage(session, 'conversation')?.message
  return admitted?.content?.[1]?.text?.match(/^<group-work-context>\n<delivery-folder>(交付-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})<\/delivery-folder>\n/u)?.[1]
}

async function saveGroupGeneratedAttachment(scope, file, name) {
  const directory = groupDeliveryFolder(scope.session)
  if (!directory || file.bytes.length > 20 * 1024 * 1024) return
  await publishWorkspaceAttachment(scope, file, name, directory)
}

export async function saveGroupGeneratedImage(ctx, execution, bytes) {
  if (!groupDeliveryFolder(execution.session)) return
  const scope = await attachmentPublication(ctx, execution, process.env)
  await saveGroupGeneratedAttachment(scope, { bytes: Buffer.from(bytes), mimeType: 'image/png' }, '生成图片.png')
}

export async function prepareGeneratedVideoAttachment(ctx,execution){
  // Standalone conversations have an assigned sandbox directory but no project.
  const scope=await attachmentPublication(ctx,execution,process.env,true)
  return async bytes=>{
    if(!Buffer.isBuffer(bytes)||bytes.length<16||bytes.length>maxVideoBytes||bytes.toString('ascii',4,8)!=='ftyp')
      throw Error('视频格式无效或超出大小限制。')
    const file={bytes,mimeType:'video/mp4'}
    const saved=await publishWorkspaceAttachment(scope,file,'生成视频.mp4')
    await saveGroupGeneratedAttachment(scope,file,saved.name)
    return {name:saved.name,path:relative(scope.workspace.root,saved.path).split(sep).join('/'),bytes:saved.bytes}
  }
}

export function registerWorkspaceWebAttachment(ctx,options={}){
  if(!endpoint(options.env??process.env))return ()=>{}
  const projection=ctx.on('agent/request-context',async({agent},next)=>{
    const request=await next()
    if(!request.tools?.some(tool=>tool.name===workspaceAttachmentTool)||
      await workspaceAttachmentWritable(ctx,agent?.session,options.env))return request
    return {...request,tools:request.tools.filter(tool=>tool.name!==workspaceAttachmentTool)}
  })
  const tool=ctx.tools.register(defineTool({name:workspaceAttachmentTool,description:'按用户需要把公开 HTTPS 文件保存为当前会话工作区的附件。先查来源页和可复用许可，使用实际文件直链。回执会给本地 path、格式、大小与回读校验 SHA-256。最终回复用 [文件名](<本地绝对路径>) 交付。只需来源或链接时使用网页工具。',
    parameters:{url:{type:'string',required:true,description:'公开文件的实际 HTTPS 下载直链'},name:{type:'string',description:'可选的文件名，含扩展名，不含目录'},sourceUrl:{type:'string',description:'可选的公开作者或来源页面'},license:{type:'string',description:'实读的许可或署名说明'}},
    output:{schema:{type:'object',properties:{
      kind:{type:'string',required:true,enum:['workspace-attachment']},saved:{type:'boolean',required:true},name:{type:'string',required:true},path:{type:'string',required:true},
      bytes:{type:'integer',required:true},sha256:{type:'string',required:true},mimeType:{type:'string',required:true},source:{type:'string',required:true},sourceUrl:{type:'string'},
      license:{type:'string'},callId:{type:'string'},turnId:{type:'string'},sessionId:{type:'string'}},additionalProperties:false},
      render:(_args,result)=>[{type:'text',text:JSON.stringify(result)}]},
    presentCall:()=>({card:'generic',kind:'write',title:'保存会话附件'}),async execute(args,exec){
      const direct=directWorkspaceAttachmentScope(exec.agent)
      if(direct){
        const signal=exec.signal&&direct.signal?AbortSignal.any([exec.signal,direct.signal]):exec.signal??direct.signal
        const receipt=await downloadWorkspaceAttachment(ctx,{...direct,signal},args,options)
        direct.assertCurrent()
        await direct.onSaved?.(receipt)
        return receipt
      }
      const agent=exec.agent,session=agent?.session,boundary=session&&latestAppTurn(session),start=session?.events?.findLast(e=>e.type==='turn/start')
      if(!boundary||!start||!agent||agent.id!==session.id||ctx.agents?.get(agent.id)!==agent||appFactoryTurnId(boundary))throw switched()
      if(!session.events.slice(session.events.lastIndexOf(start)+1).some(event=>event.type==='user/message'&&event.data===boundary))throw switched()
      const goal=boundary.source?.kind==='goal'
      if(goal&&!activeFactoryGoal(ctx.get?.('goals'),agent,boundary))throw switched()
      const mode=clientModeTurn(session)
      const prompt=goal?ctx.get('goals').get(agent).objective:mode?.text??canvasHumanRequest(session)?.text
      const assertCurrent=()=>{
        if(ctx.agents.get(agent.id)!==agent||agent.session!==session||latestAppTurn(session)?.id!==boundary.id||
          session.events.findLast(event=>event.type==='turn/start'||event.type==='turn/end')!==start||
          goal&&!activeFactoryGoal(ctx.get?.('goals'),agent,boundary))throw switched()
      }
      const file=await downloadWorkspaceAttachment(ctx,{session,prompt,signal:exec.signal,assertCurrent},args,options)
      return {...file,callId:exec.callId,turnId:String(start.data.turn),sessionId:session.id}
    }}))
  return ()=>{tool();projection()}
}
