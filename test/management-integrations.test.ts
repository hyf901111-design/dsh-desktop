import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import {Window} from 'happy-dom'
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {IntegrationService} from '../src/main/integrations/service'
import {manifestDigest} from '../src/main/integrations/manifest'
import {IntegrationView} from '../src/preload/integrations/view'
import {managementCapabilities} from '../src/main/state/management-capabilities'
import {createCapabilityExecutor,createClientCapabilityRegistry,type ClientCapabilityContext} from '../packages/dsh-research-task-runtime/client-capabilities'
import {emptyConnectionDraft} from '../src/shared/integration-ui'

const encryption={isEncryptionAvailable:()=>true,encryptString:(s:string)=>Buffer.from(s),decryptString:(b:Buffer)=>b.toString()}
const ctx:ClientCapabilityContext={owner:'one',sessionId:'chat',documentId:'integrations',mode:'integrations',editable:true,selectedBlockIds:[]}
const review=vi.fn(async (_args:unknown)=>true),changed=vi.fn()
let root:string,service:IntegrationService,view:IntegrationView,live:boolean,w:Window
const skill='---\nname: 报告\ndescription: 生成报告\n---\n根据资料写作。'
const toolsJson=JSON.stringify([{id:'read',name:'Read',description:'Read',method:'GET',path:'/read',effect:'read',inputSchema:{type:'object',properties:{},additionalProperties:false}}])

beforeEach(async()=>{
  review.mockReset().mockResolvedValue(true);changed.mockReset();live=true
  root=await mkdtemp(join(tmpdir(),'odyssey-plugin-chat-'))
  const bundledCatalogRoot=join(root,'catalog')
  const manifest={schemaVersion:1,id:'report',name:'测试技能',description:'报告',version:'1.0.0',skills:[{id:'reports',name:'报告',description:'生成报告',files:{'SKILL.md':skill}}]}
  await mkdir(bundledCatalogRoot)
  await writeFile(join(bundledCatalogRoot,'catalog.json'),JSON.stringify({schemaVersion:1,entries:[{id:'test-skill',kind:'skill',name:manifest.name,description:manifest.description,publisher:'开发者',version:'1.0.0',permissions:[],manifest,digest:manifestDigest(manifest)}]}))
  await mkdir(join(root,'source'))
  await writeFile(join(root,'source','SKILL.md'),skill)
  service=await IntegrationService.open({root,encryption,getOwnerId:()=>ctx.owner,bundledCatalogRoot,selectSkill:async()=>join(root,'source')})
  w=new Window()
  const doc=w.document as unknown as Document
  doc.body.innerHTML='<main class="pI_x6G_centerCol"></main>'
  view=new IntegrationView(doc,{request:command=>service.request(command)})
  await view.open()
})
afterEach(async()=>{
  view.dispose();await w.happyDOM.close();await service.dispose()
  await rm(root,{recursive:true,force:true})
})

function turn(instruction:string) {
  const handlers=managementCapabilities({
    tasks:vi.fn(),integrations:command=>service.request(command),changed,review,
    workspace:async command=>{
      if(command.app!=='integrations')throw Error('wrong workspace')
      return view.workspace(command)
    }
  },instruction,()=>live)
  const registry=createClientCapabilityRegistry(handlers)
  const executor=createCapabilityExecutor(registry,()=>live?ctx:undefined)
  return async (name:string,args:Record<string,unknown>={},requestId=randomUUID() as string):Promise<any>=>{
    const result=await executor.execute({capability:'integrations.'+name,arguments:args,requestId} as any,ctx)
    if(changed.mock.calls.length) await view.refresh(true)
    return result
  }
}
async function ok(text:string,name:string,args:Record<string,unknown>={}) {
  const result=await turn(text)(name,args)
  expect(result.status,result.message).toBe('succeeded')
  return result.data
}
it('authors and revises a standalone skill through the active chat, retaining its metadata, and uninstalls after review',async()=>{
  const create=turn('帮我创建一个会议纪要技能')
  const args={name:'会议纪要',description:'整理会议纪要',body:'分组列出结论',dependencies:['records']}
  const first=await create('save_skill',args,'first')
  expect(first.status,first.message).toBe('succeeded')
  expect(await create('save_skill',args,'first')).toEqual(first)
  expect(review).toHaveBeenCalledOnce()
  const {id,revision}=first.data
  const row=await ok('查看会议纪要','inspect',{id,includeContent:true})
  expect(row.content).toContain('分组列出结论')
  expect(row.content).toContain('records')
  const edited=await ok('修改会议纪要技能，补充下一步','save_skill',{id,revision,body:'分组列出结论和下一步'})
  expect(edited).toMatchObject({id,name:args.name})
  expect(edited.revision).toBeGreaterThan(revision)
  expect((await ok('查看会议纪要','inspect',{id,includeContent:true})).content).toContain('records')
  expect((await turn('修改会议纪要')('save_skill',{id,revision,body:'过时'})).status).toBe('failed')
  expect((await turn('查看会议纪要，不要卸载')('manage',{action:'uninstall',id,revision:edited.revision})).status).toBe('failed')
  await ok('卸载会议纪要','manage',{action:'uninstall',id,revision:edited.revision})
  expect(await ok('有哪些技能？','list',{tab:'skills'})).toHaveLength(0)
})
it('creates a local plugin with a real skill, edits the same package, keeps an old version and confirms rollback',async()=>{
  const data=await ok('创建一个账本插件','save_plugin',{packageId:'ledger',name:'账本',description:'汇总账单',body:'按月统计'})
  const row=await ok('查看账本插件','inspect',{id:data.id,includeContent:true})
  expect(JSON.parse(row.manifest)).toMatchObject({id:'ledger',version:'1.0.0'})
  expect((await ok('查看技能','list',{tab:'skills'}))[0].ownerPluginId).toBe(data.id)
  expect((await turn('创建第二个插件')('save_plugin',{packageId:'ledger',name:'错写',description:'同 ID',body:'不覆盖'})).status).toBe('failed')
  const update=await ok('更新账本插件，改成按年统计','save_plugin',{id:data.id,revision:data.revision,body:'按年统计'})
  const second=await ok('查看账本','inspect',{id:data.id,includeContent:true})
  expect(second.manifest).toContain('按年统计')
  expect(JSON.parse(second.manifest).version).toBe('1.0.1')
  expect(update.id).toBe(data.id)
  await ok('将账本插件回退到上一版本','manage',{action:'rollback-plugin',id:data.id,revision:update.revision})
  expect((await ok('查看账本','inspect',{id:data.id,includeContent:true})).manifest).toContain('按月统计')
})
it('configures an app and its tools, and a separate MCP, without leaking secrets or accepting secret fields',async()=>{
  const app=await ok('创建资料应用','save_connection',{fields:{name:'资料',type:'api',url:'https://example.org/private-path',toolsJson,workspaceIds:['w']}})
  const info=await ok('查看资料应用','inspect',{id:app.id})
  expect(info).toMatchObject({tab:'apps',connection:{origin:'https://example.org',workspaceIds:['w']},tools:[{allowed:true}]})
  expect(JSON.stringify(info)).not.toContain('private-path')
  const revoked=await ok('收回资料应用的工具权限','manage',{action:'grant-tools',id:app.id,revision:app.revision,toolIds:[]})
  expect((await ok('查看资料','inspect',{id:app.id})).tools[0].allowed).toBe(false)
  const edited=await ok('修改资料应用的名称','save_connection',{id:app.id,revision:revoked.revision,fields:{name:'资料库'}})
  expect(edited.name).toBe('资料库')
  expect((await ok('查看资料库','inspect',{id:app.id})).connection.workspaceIds).toEqual(['w'])
  const mcp=await ok('添加 MCP 服务器','save_connection',{fields:{name:'本机助手',type:'mcp-stdio',command:'placeholder',args:['private-launch-argument']}})
  const inspect=await ok('查看本机助手','inspect',{id:mcp.id})
  expect(inspect.tab).toBe('mcp')
  expect(JSON.stringify(inspect)).not.toContain('private-launch-argument')
  expect(await ok('查看 MCP 列表','list',{tab:'mcp'})).toHaveLength(1)
  const rejected=await turn('添加应用')('save_connection',{fields:{type:'api',name:'不允许',secret:'private-test-token'}})
  expect(rejected.status).toBe('failed')
  expect(JSON.stringify(rejected)).not.toContain('private-test-token')
})
it('opens and fills a native credential form, rechecks its revision on submit and keeps credential values off the model channel',async()=>{
  const draft=await ok('帮我添加远程 MCP，先填表','workspace',{action:'connection',fields:{name:'日程',type:'mcp-http',url:'https://example.org/mcp',authType:'bearer'}})
  const input=(w.document as unknown as Document).querySelector<HTMLInputElement>('[name=secret]')!
  input.value='native-only'
  input.dispatchEvent(new w.Event('input',{bubbles:true}) as any)
  const latest=await ok('看看当前的表单','workspace',{action:'inspect'})
  expect(latest.draft.secretEntered).toBe(true)
  expect(JSON.stringify(latest)).not.toContain('native-only')
  expect((await turn('保存当前表单')('manage',{action:'save-form',draftRevision:draft.revision})).status).toBe('failed')
  const result=await ok('保存当前表单','manage',{action:'save-form',draftRevision:latest.revision})
  expect(JSON.stringify([result,review.mock.calls])).not.toContain('native-only')
  expect(service.store.snapshot().connections[result.id]!.authState).toBe('connected')
  const inspect=await ok('查看日程','inspect',{id:result.id})
  expect(JSON.stringify(inspect)).not.toContain('native-only')
  expect((await turn('把日程连接改到另一个地址')('save_connection',{id:result.id,revision:inspect.revision,fields:{url:'https://different.example.org/mcp'}})).status).toBe('failed')
})
it('provides marketplace, native import, legacy and operation flows without following an arbitrary local path',async()=>{
  const market=await ok('查找市场技能','market',{kind:'skill',query:'测试'})
  expect(market.entries).toMatchObject([{name:'测试技能'}])
  expect(JSON.stringify(market)).not.toContain('SKILL.md')
  const installed=await ok('安装测试技能','manage',{action:'install',entryId:market.entries[0].id,marketKind:'skill'})
  expect((await ok('检查操作','manage',{action:'operation',operationId:installed.operationId})).status).toBe('succeeded')
  expect((await ok('检查旧技能','manage',{action:'legacy-preview'})).eligibleCount).toBe(0)
  expect((await turn('导入技能')('workspace',{action:'skill-import',path:'/tmp'})).status).toBe('failed')
  const preview=await ok('导入本地技能','workspace',{action:'skill-import'})
  expect(preview.preview.name).toBe('报告')
  expect(JSON.stringify(preview)).not.toContain(root)
  await ok('确认导入当前技能，另存为副本','manage',{action:'save-form',mode:'copy',draftRevision:preview.revision})
  expect(await ok('查找技能','list',{tab:'skills'})).toHaveLength(2)
})
it('does not commit on inspection, cancellation or a context switch during the prompt',async()=>{
  const args={fields:{...emptyConnectionDraft('mcp-http'),name:'资料',url:'https://example.org'}}
  const safe={fields:{type:args.fields.type,name:args.fields.name,url:args.fields.url}}
  expect((await turn('只是看看，不要新建连接')('save_connection',safe)).status).toBe('failed')
  expect(review).not.toHaveBeenCalled()
  review.mockResolvedValueOnce(false)
  expect((await turn('新建资料连接')('save_connection',safe)).status).toBe('cancelled')
  review.mockImplementationOnce(async()=>{live=false;return true})
  expect((await turn('新建资料连接')('save_connection',safe)).status).toBe('failed')
  expect(service.store.snapshot().connections).toEqual({})
  expect(changed).not.toHaveBeenCalled()
})

it('fills a draft without saving, compiles OpenAPI and waits for local credentials',async()=>{
  const openApiDocument=JSON.stringify({openapi:'3.0.3',info:{title:'Example',version:'1'},paths:{'/items':{get:{operationId:'listItems',summary:'列表',responses:{'200':{description:'OK'}}}}}})
  const state=await ok('填好这个应用表单，先不要保存','workspace',{action:'connection',fields:{type:'api',name:'列表应用',url:'https://example.org',openApiDocument}})
  expect(state.draft.toolsEntered).toBe(true)
  expect(Object.keys(service.store.snapshot().connections)).toHaveLength(0)
  expect(review).not.toHaveBeenCalled()
  const block=await turn('填好这个应用表单，先不要保存')('manage',{action:'save-form',draftRevision:state.revision})
  expect(block.status).toBe('failed')
  expect((await ok('保存当前表单','manage',{action:'save-form',draftRevision:state.revision})).id).toBeTruthy()
  const task=await turn('添加远程知识库 MCP')('save_connection',{fields:{type:'mcp-http',name:'知识库',url:'https://example.org',authType:'bearer'}})
  expect(task.status,task.message).toBe('pending')
  expect(task.data.draft.name).toBe('知识库')
  expect(Object.keys(service.store.snapshot().connections)).toHaveLength(1)
})
it('does not replace manual work when a direct write targets a dirty form',async()=>{
  await ok('先填连接草稿','workspace',{action:'connection',fields:{name:'保留',type:'mcp-http',url:'https://example.org'}})
  const save=await turn('创建保留 MCP')('save_connection',{fields:{name:'保留',type:'mcp-http',url:'https://example.org'}})
  expect(save.status).toBe('failed')
  expect((await view.workspace({action:'inspect'})).draft?.name).toBe('保留')
  expect(Object.keys(service.store.snapshot().connections)).toHaveLength(0)
  expect(review).not.toHaveBeenCalled()
})
it('keeps a partially filled draft protected when the user starts editing during a save review',async()=>{
  review.mockImplementationOnce(async()=>{
    await view.workspace({action:'connection',draft:{name:'手工',type:'mcp-http'}})
    return true
  })
  const result=await turn('创建资料连接')('save_connection',{fields:{name:'资料',type:'mcp-http',url:'https://example.org'}})
  expect(result.status).toBe('failed')
  expect(Object.keys(service.store.snapshot().connections)).toHaveLength(0)
})
