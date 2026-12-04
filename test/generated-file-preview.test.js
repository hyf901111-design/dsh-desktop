import {expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {lookupConversationFile,patchGeneratedFileMentions,patchGeneratedFilePreview} from '../scripts/lib/generated-file-preview.mjs'
import {patchInspectConversation} from '../scripts/lib/inspect-sidebar.mjs'
it('makes generated document names actionable without inventing an absolute path',()=>{
 const source=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-deliverables/lib/client.js','utf8')
 const out=patchGeneratedFileMentions(source)
 const start=out.indexOf('const known=producedFileMentions'),end=out.indexOf('\n\t\t\t} });',start)
 const opened=[]
 const resolver=runInNewContext('(function(){'+out.slice(start,end)+'})()', {producedFileMentions:()=>({resolve:()=>undefined}),paths:[],owner:{cwd:'/workspace',openFile:p=>opened.push(p)},t:(_k,v)=>'Open '+v.name})
 resolver.resolve('人类命运共同体介绍.pptx').open()
 expect(opened).toEqual(['人类命运共同体介绍.pptx'])
 expect(resolver.resolve('count.value')).toBeUndefined()
 expect(patchGeneratedFileMentions(out)).toBe(out)
})
it('opens a scope-bound lookup tab and retains separate file choices',()=>{
 const source=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const out=patchGeneratedFilePreview(patchInspectConversation(source))
 expect(patchGeneratedFilePreview(out)).toBe(out)
 expect(out).toContain("files.length === 1 && !result.truncated")
 expect(out).toContain("coordinator.service.closeTab?.(tab.id,scope)")
 new Function(out)
})

it('keeps filenames clickable when restored history has no deliverables projection',async()=>{
 const {patchRestoredFileMentions}=await import('../scripts/lib/generated-file-preview.mjs')
 const source=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const out=patchRestoredFileMentions(source)
 const start=out.indexOf('const resolvedMentions='),end=out.indexOf('\n\t\t\tconst imageLoader',start)
 const calls=[]
 const resolver=runInNewContext('(function(){'+out.slice(start,end)+';return resolvedMentions;})()', {document:{},react:{useMemo:f=>f()},mentions:undefined,openFile:p=>calls.push(p)})
 resolver.resolve('人类命运共同体介绍.pptx').open()
 expect(calls).toEqual(['人类命运共同体介绍.pptx'])
 expect(resolver.resolve('function()')).toBeUndefined()
 new Function(out)
})

it('resolves relative message links to the absolute path required by the media route',()=>{
 const source=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const out=patchGeneratedFilePreview(source)
 const start=out.indexOf('const fileCwd='),end=out.indexOf('researchSidebar.service.setPanelState',start)
 const runtime=readFileSync('node_modules/@deepseek-ai/dsh-client-runtime/lib/client.js','utf8')
 const resolver=runtime.slice(runtime.indexOf('function resolveWorkspacePath('),runtime.indexOf('\n\t\t//#endregion',runtime.indexOf('function resolveWorkspacePath(')))
 const calls=[]
 runInNewContext(resolver+'\n'+out.slice(start,end),{sessions:{list:{getSnapshot:()=>({byId:{test:{cwd:'/workspace'}}})}},sessionId:'test',path:'outputs/介绍.pptx',researchSidebar:{service:{openFile:(scope,path)=>calls.push({scope,path})}},_deepseek_ai_dsh_client_runtime_client:{resolveWorkspacePath:runInNewContext(resolver+';resolveWorkspacePath')}})
 expect(calls[0]).toEqual({scope:{sessionId:'test',cwd:'/workspace'},path:'/workspace/outputs/介绍.pptx'})
})

it('resolves a restored bare filename outside the current workspace through its knowledge record',async()=>{
 const signal=new AbortController().signal
 const lookup=vi.fn(async()=>[{id:'11111111-1111-4111-8111-111111111111',name:'来源.pptx',detail:'原会话'}])
 const workspace=async()=>({matches:['outputs/其他文件.pptx'],truncated:false})
 expect(await lookupConversationFile('来源.pptx',workspace,lookup,signal)).toMatchObject({direct:true,files:[],knowledge:[{name:'来源.pptx'}]})
 expect(lookup).toHaveBeenCalledWith('来源.pptx')
 expect(await lookupConversationFile('来源.pptx',async()=>{throw Error('当前工作区不可用')},lookup,signal)).toMatchObject({direct:true})
 const duplicate=async()=>[...(await lookup()),{id:'shared',name:'来源.pptx',detail:'他人共享'}]
 expect(await lookupConversationFile('来源.pptx',workspace,duplicate,signal)).toMatchObject({direct:false,knowledge:[{detail:'原会话'},{detail:'他人共享'}]})
 lookup.mockClear()
 expect(await lookupConversationFile('来源.pptx',async()=>({matches:['输出/来源.pptx'],truncated:false}),lookup,signal)).toEqual({direct:true,files:['输出/来源.pptx'],knowledge:[]})
 expect(lookup).not.toHaveBeenCalled()
})

it('upgrades an installed preview without removing other tab components',()=>{
 const legacy='/* sherlock:resolved-preview-path:v1 */\n/* sherlock:generated-file-preview:v1 */\n'+
  'function OdysseyGeneratedFileTab() { return wrap([\n ]});\n}\n'+
  'function OdysseyBrowserTab() {}\nclass ResearchSidebarCoordinator {}'
 const result=patchGeneratedFilePreview(legacy)
 expect(result).toContain('function lookupConversationFile(')
 expect(result).toContain('function OdysseyBrowserTab() {}')
 expect(result).toContain('class ResearchSidebarCoordinator {}')
 expect(patchGeneratedFilePreview(result)).toBe(result)
})
