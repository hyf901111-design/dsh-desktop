import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { prepareChatApp, resolveChatFile, type ChatAppEnvironment } from '../src/main/chat-app-source'
import { parseFactoryBundle, serializeFactoryBundle } from '../src/shared/app-factory-bundle'

const roots: string[] = []
afterEach(async () => { for(const dir of roots.splice(0)) await rm(dir,{recursive:true,force:true}) })

async function fixture() {
  const folder = await mkdtemp(join(tmpdir(),'chat-app-source-'))
  roots.push(folder)
  const root = join(folder,'workspace')
  await mkdir(root)
  const controller = new AbortController()
  const env: ChatAppEnvironment = { owner:'user1',sessionId:'session-id',bundleRoot:join(folder,'bundles'),
    resolveRoot: async()=>root, component:async()=>({html:'<button>运行</button>',title:'倒计时'}),signal:controller.signal }
  const put = async (file:string, body:string) => {
    await mkdir(dirname(join(root,file)),{recursive:true})
    await writeFile(join(root,file),body)
  }
  const file = (value:string) => prepareChatApp(env,{kind:'file',value})
  return {root,env,put,file,controller}
}

it('reads only selected files and owned components, including absolute links from deliverable cards',async()=>{
  const {root,env,put,file} = await fixture()
  const html='<!doctype html><title> 年度计划 </title><meta name="description" content="记录每个月的目标"><button>开始</button>'
  await put('工具/清单.html',html)
  expect(resolveChatFile(root,join(root,'工具/清单.html'))).toBe('工具/清单.html')
  const app=await file(join(root,'工具/清单.html'))
  expect(app).toMatchObject({source:{kind:'file',value:'工具/清单.html'},name:'年度计划',description:'记录每个月的目标',html})
  expect(await readdir(dirname(root))).toEqual(['workspace'])
  expect(await prepareChatApp(env,{kind:'component',value:'abc'})).toMatchObject({name:'倒计时',html:'<button>运行</button>'})
  await put('forge.html',serializeFactoryBundle({repo:'example/repo',commit:'a'.repeat(40)}))
  await expect(file('forge.html')).rejects.toThrow()
  await put('../outside.html',html)
  await symlink(join(root,'../outside.html'),join(root,'evil.html'))
  for(const key of ['evil.html','../outside.html','file:///outside.html','.env','hidden/.private.html','node_modules/a.html'])
    await expect(file(key)).rejects.toThrow()
})

it('snapshots the reachable resource graph and retains older static releases without bundling unrelated files',async()=>{
  const {env,put,file}=await fixture()
  await put('工具/index.html','<title>清单</title><link rel="stylesheet" href="a.css"><script type="module" src="js/main.js"></script><img src="icon.png?x=1">')
  await put('工具/a.css','main{background:url("bg.png")}')
  await put('工具/bg.png','png')
  await put('工具/icon.png','icon')
  await put('工具/js/main.js',`import {start} from "./init.js";start();fetch('./data.json')`)
  await put('工具/js/init.js','export const start = () => 1')
  await put('工具/data.json','{}')
  await put('工具/private.json','private')
  await put('工具/.env','TOKEN=secret')
  const result=await file('工具/index.html')
  const ref=parseFactoryBundle(result.html)!
  const path=join(env.bundleRoot,ref.repo,ref.commit,'site')
  expect((await readdir(path,{recursive:true})).sort()).toEqual(['a.css','bg.png','data.json','icon.png','index.html','js','js/init.js','js/main.js'])
  expect((await file('工具/index.html')).html).toBe(result.html)
  await put('工具/js/init.js','export const start = () => 2')
  expect((await file('工具/index.html')).html).not.toBe(result.html)
  expect(await readFile(join(path,'js/init.js'),'utf8')).toContain('=> 1')
  await put('工具/index.html','<script src="../outside.js"></script>')
  await put('outside.js','never copy')
  await expect(file('工具/index.html')).rejects.toThrow(/范围|目录/)
})

it('uses the existing sandboxed compiler for a locked Vite project and omits environment files and stale outputs',async()=>{
  const {env,put,file}=await fixture()
  await put('app/index.html','<script type="module" src="/src/main.ts"></script>')
  await put('app/package.json',JSON.stringify({name:'My project',devDependencies:{vite:'7'},dependencies:{vue:'3'}}))
  await put('app/src/main.ts','import App from "./App.vue"')
  await put('app/src/App.vue','<template>计时</template>')
  await put('app/.env','SECRET=1')
  await put('app/node_modules/a/index.js','bad')
  await expect(file('app/index.html')).rejects.toThrow(/lock/)
  await put('app/package-lock.json','{}')
  await put('app/dist/index.html','old')
  const compile=vi.fn(async () => ({title:'专注计时'}))
  env.compile=compile
  const prepared=await file('app/index.html')
  expect(prepared.name).toBe('专注计时')
  expect(prepared.source.value).toBe('app/package.json')
  expect(parseFactoryBundle(prepared.html)).toBeDefined()
  const inputs=vi.mocked(env.compile).mock.calls[0]![0]
  expect([...inputs.files.keys()].sort()).toEqual(['index.html','package-lock.json','package.json','src/App.vue','src/main.ts'])
  expect((await file('app/package.json')).html).toBe(prepared.html)
})

it('diagnoses backend dependencies, blocked external resources, missing files and cancellation',async()=>{
  const {controller,put,file}=await fixture()
  await put('package.json','{"dependencies":{"express":"5"}}')
  await expect(file('package.json')).rejects.toThrow(/后端/)
  await put('a.html','<script>fetch("/api/records")</script>')
  await expect(file('a.html')).rejects.toThrow(/后端/)
  await put('a.html','<script src="https://untrusted.invalid/remote.js"></script>')
  await expect(file('a.html')).rejects.toThrow(/外部/)
  await put('a.html','<script src="missing.js"></script>')
  await expect(file('a.html')).rejects.toThrow(/missing.js/)
  controller.abort()
  await expect(file('a.html')).rejects.toMatchObject({name:'AbortError'})
})
