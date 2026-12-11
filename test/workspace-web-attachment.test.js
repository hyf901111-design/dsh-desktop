import {createHash} from 'node:crypto'
import {readdirSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,readdir,realpath,rm,symlink,unlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {basename,dirname,join} from 'node:path'
import {afterEach,expect,it,vi} from 'vitest'
import {downloadWorkspaceAttachment,prepareGeneratedVideoAttachment,saveGroupGeneratedImage,workspaceAttachmentWritable} from '../packages/dsh-research-task-runtime/workspace-web-attachment.js'
import {allowsWorkspaceAttachment} from '../packages/dsh-research-task-runtime/client-web-scope.js'
import {bindGroupDeliveryFolder} from '../packages/dsh-research-task-runtime/group-work-context.js'

const roots=[]
afterEach(async()=>{await Promise.all(roots.splice(0).map(root=>rm(root,{force:true,recursive:true})))})
const bytes=Buffer.from([0,1,2,3,0,255])
const hash=createHash('sha256').update(bytes).digest('hex')
const env={SHERLOCK_LOCAL_SEARCH_URL:'http://127.0.0.1:18901',SHERLOCK_LOCAL_SEARCH_TOKEN:'fixture'}
const body=()=>new Response(bytes,{headers:{'content-length':String(bytes.length),'x-odyssey-file-type':'application/octet-stream','x-odyssey-file-name':encodeURIComponent('公开资料.bin')}})
async function fixture(){
  const root=await realpath(await mkdtemp(join(tmpdir(),'conversation-file-test-')))
  roots.push(root)
  const session={id:'one',header:{cwd:root}},other={id:'two',header:{cwd:root}}
  const state={mode:'workspace-write',registered:true,epoch:'v1'}
  const fetch=vi.fn(async()=>body())
  const ctx={
    sessions:new Map([[session.id,session],[other.id,other]]),
    workspaceRegistry:{resolveByPath:async path=>state.registered&&path===root?{id:'registered',path}:undefined},
    get:name=>name==='sandboxPolicy'?{resolve:({session})=>({mode:state.mode,sessionId:session.id,workspaceRoot:state.workspaceRoot??root})}:
      name==='eworkIntegrations'?{snapshot:{ownerAccountId:'owner',runtimeEpoch:state.epoch}}:undefined,
  }
  const args={url:'https://files.example.org/research/survey.bin?sig=private',sourceUrl:'https://example.org/author?token=private',license:'CC0'}
  const save=(target=session,input=args,scope={})=>downloadWorkspaceAttachment(ctx,{session:target,prompt:'找到并保存调查原文件作为附件。',...scope},input,{env,fetch})
  return {root,ctx,state,session,other,fetch,args,save}
}

it('writes and rereads exact bytes, reuses duplicate imports and separates sessions sharing a workspace',async()=>{
  const f=await fixture()
  const [first,again,second]=await Promise.all([f.save(),f.save(),f.save(f.other)])
  expect(first).toEqual(again)
  expect(first).toMatchObject({saved:true,kind:'workspace-attachment',sha256:hash,bytes:bytes.length,name:'公开资料.bin',source:'https://files.example.org/research/survey.bin',sourceUrl:'https://example.org/author',license:'CC0'})
  expect(await readFile(first.path)).toEqual(bytes)
  expect(await readdir(dirname(first.path))).toEqual([basename(first.path)])
  expect(dirname(second.path)).not.toBe(dirname(first.path))
  const [endpoint,call]=f.fetch.mock.calls[0]
  expect(endpoint).toBe(env.SHERLOCK_LOCAL_SEARCH_URL+'/download')
  expect(call.headers.authorization).toBe('Bearer fixture')
  expect(JSON.parse(call.body)).toEqual({url:f.args.url})
})

it('publishes generated MP4 under the original session and revokes delivery if the account changes',async()=>{
  const f=await fixture()
  const video=Buffer.from('000000186674797069736f6d00000000','hex')
  const save=await prepareGeneratedVideoAttachment(f.ctx,{session:f.session})
  const result=await save(video)
  expect(result.path).toMatch(/^附件-[a-f0-9]{16}\/[a-f0-9]{16}-生成视频\.mp4$/)
  expect(await readFile(join(f.root,result.path))).toEqual(video)
  expect(await save(video)).toEqual(result)
  await expect(save(bytes)).rejects.toThrow(/视频格式/)
  f.state.epoch='new-account'
  await expect(save(video)).rejects.toThrow(/工作区已变化/)
})

it('publishes generated media to the original group task delivery folder alongside the work session result', async () => {
  const f = await fixture()
  const outputFolder = '交付-12345678-1234-1234-1234-123456789abc'
  const requestId = '22345678-1234-1234-1234-123456789abc'
  await mkdir(join(f.root, outputFolder))
  f.session.events = [{ type: 'user/message', data: { id: 'group-request', role: 'user',
    source: { kind: 'user', clientMode: 'group-work', rpcId: requestId },
    content: [{ type: 'text', text: '制作一段沙滩海浪的视频和封面图片' }] } }]
  expect(() => bindGroupDeliveryFolder(f.session, outputFolder.slice(3), outputFolder)).toThrow(/交付目录无效/)
  bindGroupDeliveryFolder(f.session, requestId, outputFolder)
  const video = Buffer.from('000000186674797069736f6d00000000', 'hex')
  const save = await prepareGeneratedVideoAttachment(f.ctx, { session: f.session })
  const original = await save(video)
  expect(await readFile(join(f.root, original.path))).toEqual(video)
  expect(await readFile(join(f.root, outputFolder, '生成视频.mp4'))).toEqual(video)
  await saveGroupGeneratedImage(f.ctx, { session: f.session }, bytes)
  expect(await readFile(join(f.root, outputFolder, '生成图片.png'))).toEqual(bytes)
})

it('saves generated video in a standalone conversation with a writable session directory',async()=>{
  const f=await fixture()
  f.state.registered=false
  const video=Buffer.from('000000186674797069736f6d00000000','hex')
  const save=await prepareGeneratedVideoAttachment(f.ctx,{session:f.session})
  const result=await save(video)
  expect(await readFile(join(f.root,result.path))).toEqual(video)
  await expect(f.save()).rejects.toThrow(/工作区/)
  expect(f.fetch).not.toHaveBeenCalled()

  f.state.mode='read-only'
  await expect(prepareGeneratedVideoAttachment(f.ctx,{session:f.session})).rejects.toThrow(/写入权限/)
  f.state.mode='workspace-write'
  f.state.workspaceRoot=dirname(f.root)
  await expect(save(video)).rejects.toThrow(/工作区已变化/)
})

it.each(['只读模式，正文字体是什么？','请勿联网，保存字体。','只从本地工作区查找。','先读报告，仅提供链接。','只给链接。','不要在当前工作区写文件。','无需保存任何文件。','Read-only. Find the report.','Do not save anything locally.'])('keeps the workspace untouched under %s',async prompt=>{
  const f=await fixture()
  await expect(f.save(f.session,f.args,{prompt})).rejects.toThrow()
  expect(f.fetch).not.toHaveBeenCalled()
  expect(await readdir(f.root)).toEqual([])
})

it('distinguishes a document edit restriction from a separately requested workspace file',()=>{
  expect(allowsWorkspaceAttachment('不要保存笔记，把公开的原文下载为会话附件。')).toBe(true)
  expect(allowsWorkspaceAttachment('做一个离线报告，先上网找字体并下载。')).toBe(true)
  expect(allowsWorkspaceAttachment('请找一个公开字体。',true)).toBe(false)
})

it('requires the current registered writable session and rejects file names or URLs outside its contract before network access',async()=>{
  const f=await fixture()
  for(const override of [{url:'file:///outside'},{url:'https://user:secret@example.org/x'},{name:'../outside'},{sourceUrl:'http://example.org/'},{name:'.private'},{path:'/other/private'},{sessionId:'two'}]){
    await expect(f.save(f.session,{...f.args,...override})).rejects.toThrow()
  }
  for(const change of [()=>{f.state.mode='read-only'},()=>{f.state.mode='workspace-write';f.state.registered=false},()=>{f.state.registered=true;f.session.header.origin='subagent'},()=>{delete f.session.header.origin;f.ctx.sessions.delete(f.session.id)}]){
    change();expect(await workspaceAttachmentWritable(f.ctx,f.session,env)).toBe(false)
    await expect(f.save()).rejects.toThrow()
  }
  expect(f.fetch).not.toHaveBeenCalled()
})

it.each(['workspace','account','cancellation'])('revokes an in-flight transfer on %s change without leaving bytes',async reason=>{
  const f=await fixture(),controller=new AbortController()
  f.fetch.mockImplementation(async()=>{
    if(reason==='workspace')f.state.registered=false
    if(reason==='account')f.state.epoch='v2'
    if(reason==='cancellation')controller.abort()
    return body()
  })
  await expect(f.save(f.session,f.args,{signal:controller.signal})).rejects.toThrow()
  expect(await readdir(f.root)).toEqual([])
})

it('never follows an existing destination symlink or confirms an altered file',async()=>{
  const f=await fixture(),first=await f.save(),outside=join(f.root,'existing.bin')
  await writeFile(outside,'keep')
  await unlink(first.path);await symlink(outside,first.path)
  await expect(f.save()).rejects.toThrow()
  expect(await readFile(outside,'utf8')).toBe('keep')
  await unlink(first.path);await writeFile(first.path,'broken')
  await expect(f.save()).rejects.toThrow(/校验/)
  expect(await readFile(first.path,'utf8')).toBe('broken')
  expect(await readdir(dirname(first.path))).toEqual([basename(first.path)])
})

it('preserves the second receipt when the original publisher loses authority after linking identical bytes',async()=>{
  const f=await fixture()
  let retry
  const assertCurrent=()=>{
    const [folder]=readdirSync(f.root)
    if(folder&&readdirSync(join(f.root,folder)).some(name=>name.startsWith(hash.slice(0,16)))){
      retry??=f.save()
      throw Error('first request ended')
    }
  }
  await expect(f.save(f.session,f.args,{assertCurrent})).rejects.toThrow('first request ended')
  const receipt=await retry
  expect(await readFile(receipt.path)).toEqual(bytes)
  expect(await readdir(dirname(receipt.path))).toEqual([basename(receipt.path)])
})
