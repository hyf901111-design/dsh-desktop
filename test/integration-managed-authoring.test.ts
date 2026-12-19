import {afterEach, beforeEach, expect, it} from 'vitest'
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {IntegrationService} from '../src/main/integrations/service'
import type {IntegrationCommand} from '../src/shared/integration-ui'

let root:string, service:IntegrationService, owner:string
const encryption={isEncryptionAvailable:()=>true,encryptString:(s:string)=>Buffer.from(s),decryptString:(b:Buffer)=>b.toString()}
beforeEach(async()=>{
  owner='one'
  root=await mkdtemp(join(tmpdir(),'odyssey-author-'))
  service=await IntegrationService.open({root,encryption,getOwnerId:()=>owner})
})
afterEach(async()=>{await service.dispose();await rm(root,{recursive:true,force:true})})
const meta=(expectedRevision=service.store.snapshot().revision)=>({requestId:randomUUID(),expectedRevision})
const skill=(body:string)=>'---\nname: weekly\ndescription: 汇总周报\ndependencies: [reports]\n---\n'+body+'\n'
async function complete(command:IntegrationCommand) {
  const reply=await service.request(command)
  if(reply.type!=='operation')throw Error('missing operation')
  await service.operations.wait(reply.operation.id)
  const done=await service.request({type:'operation',id:reply.operation.id})
  if(done.type!=='operation')throw Error('missing status')
  expect(done.operation.status,done.operation.message).toBe('succeeded')
  return done.operation.entityId!
}

it('creates real personal SKILL.md files, keeps their stable identity, state and owner across updates',async()=>{
  const id=await complete({type:'save-skill',content:skill('整理本周进度'),meta:meta()})
  const first=service.store.snapshot().skills[id]!
  expect(first).toMatchObject({ownerAccountId:'one',provider:'managed',version:'1',connectionRequirements:['reports']})
  await complete({type:'set-enabled',kind:'skill',id,enabled:false,meta:meta(first.revision)})
  const before=service.store.snapshot().skills[id]!
  await expect(service.request({type:'save-skill',id,content:skill('旧草稿'),meta:meta(first.revision)})).rejects.toMatchObject({code:'VERSION_CONFLICT'})
  expect(await complete({type:'save-skill',id,content:skill('列出下周计划'),meta:meta(before.revision)})).toBe(id)
  const saved=service.store.snapshot().skills[id]!
  expect(saved).toMatchObject({sourceId:first.sourceId,version:'2',enabled:false,createdAt:first.createdAt})
  expect(await service.request({type:'skill-detail',id,revision:saved.revision})).toMatchObject({content:skill('列出下周计划')})
  owner='two'
  await expect(service.request({type:'save-skill',id,content:skill('不可写'),meta:meta(saved.revision)})).rejects.toMatchObject({code:'ACCESS_DENIED'})
})

it('retains resource files of an imported skill and refuses to copy a modified source',async()=>{
  const source=join(root,'source')
  await mkdir(join(source,'refs'),{recursive:true})
  await writeFile(join(source,'SKILL.md'),skill('读附件'))
  await writeFile(join(source,'refs','格式.txt'),'表格')
  const preview=await service.request({type:'preview-skill',path:source})
  if(preview.type!=='preview'||!preview.preview)throw Error('missing preview')
  const id=await complete({type:'import-skill',previewId:preview.preview.previewId,mode:'copy',meta:meta()})
  const imported=service.store.snapshot().skills[id]!
  await complete({type:'save-skill',id,content:skill('使用表格'),meta:meta(imported.revision)})
  const saved=service.store.snapshot().skills[id]!
  expect(await readFile(join(saved.resourceRoot,'refs','格式.txt'),'utf8')).toBe('表格')
  expect(await readFile(join(source,'SKILL.md'),'utf8')).toBe(skill('读附件'))
  await writeFile(join(saved.resourceRoot,'refs','格式.txt'),'外部更改')
  const reply=await service.request({type:'save-skill',id,content:skill('不可写'),meta:meta(saved.revision)})
  if(reply.type!=='operation')throw Error('missing operation')
  await service.operations.wait(reply.operation.id).catch(()=>{})
  expect(await service.request({type:'operation',id:reply.operation.id})).toMatchObject({operation:{status:'failed'}})
  expect(service.store.snapshot().skills[id]).toEqual(saved)
})

it('reads only the exact locally authored version of an owned plugin',async()=>{
  const manifest=JSON.stringify({schemaVersion:1,id:'weekly',name:'周报',description:'汇总周报',version:'1.0.0',skills:[],toolBindings:['reports.read']})
  const id=await complete({type:'create-plugin',manifest,meta:meta()})
  const plugin=service.store.snapshot().plugins[id]!
  const query={type:'plugin-manifest' as const,id,revision:plugin.revision}
  const reply=await service.request(query)
  if(reply.type!=='plugin-manifest')throw Error('missing manifest')
  expect(JSON.parse(reply.manifest)).toEqual(JSON.parse(manifest))
  await expect(service.request({...query,revision:0})).rejects.toMatchObject({code:'VERSION_CONFLICT'})
  owner='two'
  await expect(service.request(query)).rejects.toMatchObject({code:'ACCESS_DENIED'})
  owner='one'
  await writeFile(join(plugin.packageRoot,'manifest.json'),'{}')
  await expect(service.request(query)).rejects.toMatchObject({code:'VERSION_CONFLICT'})
})
