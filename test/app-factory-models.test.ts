import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {EventEmitter} from 'node:events'
import * as modelDownloads from '../src/main/app-factory-models'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {expect,it,vi} from 'vitest'
import {downloadFactoryAsset,downloadFactoryModel,inspectFactoryGlb} from '../src/main/app-factory-models'
import {FactoryProjectStore,registerFactoryProjects} from '../src/main/app-factory-projects'

function glb(change:(data:any)=>void=()=>{}) {
  const document={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Rig',children:[1]},{name:'Pilot',mesh:0}],
    meshes:[{name:'Body',primitives:[{attributes:{POSITION:0}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],
    buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}]}
  change(document)
  const json=Buffer.from(JSON.stringify(document)),padded=Math.ceil(json.length/4)*4
  const bytes=Buffer.alloc(28+padded+36);bytes.write('glTF');bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8)
  bytes.writeUInt32LE(padded,12);bytes.write('JSON',16);bytes.fill(32,20,20+padded);json.copy(bytes,20)
  bytes.writeUInt32LE(36,20+padded);bytes.write('BIN\0',24+padded)
  bytes.writeFloatLE(1,28+padded+12);bytes.writeFloatLE(1,28+padded+28)
  return bytes
}
const args={url:'https://assets.example.org/hero.glb',name:'角色',sourceUrl:'https://assets.example.org/attribution',license:'CC BY 4.0'}
it('reports the actual model structure, keeping unnamed or absent rig parts distinct',async()=>{
  const bytes=glb()
  const {model}=await downloadFactoryModel(args,new AbortController().signal,async()=>new Response(new Uint8Array(bytes)))
  expect(model).toMatchObject({id:'glb-'+model.sha256,bytes:bytes.length,name:'角色',nodes:{count:2,names:['Rig','Pilot']},meshes:{count:1,names:['Body']},skins:{count:0,names:[]},joints:{count:0,names:[]},animations:{count:0,names:[]}})
  expect(()=>inspectFactoryGlb(glb(d=>d.buffers[0].uri='external.bin'))).toThrow()
  expect(()=>inspectFactoryGlb(glb(d=>d.images=[{uri:'https://outside/texture.png'}]))).toThrow()
  expect(()=>inspectFactoryGlb(glb(d=>d.buffers[0].byteLength=9999))).toThrow()
  expect(()=>inspectFactoryGlb(glb(d=>d.nodes[1].mesh=9))).toThrow()
  expect(()=>inspectFactoryGlb(glb(d=>d.asset.version='1.0'))).toThrow()
  expect(()=>inspectFactoryGlb(glb(d=>d.accessors[0].count=1000))).toThrow('边界')
  expect(()=>inspectFactoryGlb(glb(d=>{d.extensionsRequired=['EXT_meshopt_compression'];d.buffers.push({byteLength:36});d.bufferViews[0].buffer=1}))).toThrow('二进制来源')
  const meshopt=inspectFactoryGlb(glb(d=>{
    d.extensionsRequired=['EXT_meshopt_compression'];d.buffers.push({byteLength:36});d.bufferViews[0].buffer=1
    d.bufferViews[0].extensions={EXT_meshopt_compression:{buffer:0,byteLength:36,byteStride:12,count:3,mode:'ATTRIBUTES'}}
  }))
  expect(meshopt.requiredExtensions).toEqual(['EXT_meshopt_compression'])
  const animated=inspectFactoryGlb(glb(d=>{d.skins=[{name:'Armature',joints:[1]}];d.accessors.push({componentType:5126,type:'SCALAR',count:1,min:[0],max:[0]},{componentType:5126,type:'VEC3',count:1});d.animations=[{name:'Walk',samplers:[{input:1,output:2}],channels:[{sampler:0,target:{node:1,path:'translation'}}]}]}))
  expect(animated.skins.names).toEqual(['Armature']);expect(animated.joints.names).toEqual(['Pilot']);expect(animated.animations.names).toEqual(['Walk'])
  const request=vi.fn();await expect(downloadFactoryModel({...args,url:'http://127.0.0.1/model.glb'},new AbortController().signal,request)).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
  await expect(downloadFactoryModel(args,new AbortController().signal,async()=>new Response(null,{headers:{'Content-Length':String(64*1024*1024+1)}}))).rejects.toThrow('大小限制')
  await expect(downloadFactoryModel(args,AbortSignal.abort(),request)).rejects.toThrow()
})
it('imports a standalone bundle of 44 animation clips and reports zero meshes and skins',async()=>{
  const clips=Array.from({length:44},(_,i)=>'motion-'+String(i+1).padStart(2,'0'))
  const bytes=glb(d=>{
    delete d.meshes
    d.nodes=[{name:'Armature',children:[1]},{name:'RightHand'}]
    d.accessors=[
      {bufferView:0,componentType:5126,type:'SCALAR',count:2,min:[0],max:[1]},
      {bufferView:0,byteOffset:8,componentType:5126,type:'VEC3',count:2}
    ]
    d.animations=clips.map(name=>({name,samplers:[{input:0,output:1}],channels:[{sampler:0,target:{node:1,path:'translation'}}]}))
  })
  const binary=bytes.length-36
  bytes.fill(0,binary);bytes.writeFloatLE(1,binary+4);bytes.writeFloatLE(2,binary+20)
  const {model}=await downloadFactoryModel(args,new AbortController().signal,async()=>new Response(new Uint8Array(bytes)))
  const generic=await downloadFactoryAsset(args,new AbortController().signal,async()=>new Response(new Uint8Array(bytes)))
  expect(generic.asset).toEqual(model);expect(model.mimeType).toBe('model/gltf-binary')
  expect(model).toMatchObject({nodes:{count:2,names:['Armature','RightHand']},meshes:{count:0,names:[]},skins:{count:0,names:[]},animations:{count:44,names:clips}})
})
it('keeps identical bytes once per project, binds immutable releases, reopens offline and removes only the matching project',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'factory-glb-')), owner='qa', a='factory-app-'+randomUUID(),b='factory-app-'+randomUUID()
  let store=new FactoryProjectStore(dir)
  const save=(id:string,expected:number,snapshot?:string)=>store.request('save',owner,id,{expected,project:{id,owner,name:'测试',description:'',icon:'',html:'<html></html>',updatedAt:1,board:{items:[],viewport:{x:0,y:0,zoom:1}}},snapshot:snapshot&&{versionId:snapshot,label:'release',createdAt:1,publish:true}})
  const bytes=glb(),asset=await downloadFactoryModel(args,new AbortController().signal,async()=>new Response(new Uint8Array(bytes)))
  try {
    const old=randomUUID(),current=randomUUID();save(a,0,old);save(b,0)
    expect(store.putModel(owner,a,asset).reused).toBe(false)
    expect(store.putModel(owner,a,asset).reused).toBe(true)
    expect(store.request('listModels',owner,a)).toHaveLength(1)
    const previous=store.request('load',owner,b)
    const blocked=new DatabaseSync(join(dir,'projects.sqlite'))
    blocked.exec("CREATE TRIGGER fail_import BEFORE INSERT ON project_models BEGIN SELECT RAISE(ABORT,'fixture write failure'); END")
    try{
      expect(()=>store.putModel(owner,b,asset)).toThrow('fixture write failure')
      expect(store.request('load',owner,b)).toEqual(previous)
      expect(store.request('listModels',owner,b)).toEqual([])
    }finally{blocked.exec('DROP TRIGGER fail_import');blocked.close()}
    expect(()=>store.request('readModel',owner,b,{id:asset.model.id})).toThrow()
    expect(()=>store.request('readModel','wrong',a,{id:asset.model.id})).toThrow()
    expect(()=>store.request('readModel',owner,a,{id:asset.model.id,releaseId:old})).toThrow()
    save(a,1,current);store.close()
    const legacy=new DatabaseSync(join(dir,'projects.sqlite'))
    legacy.exec("UPDATE project_models SET metadata=json_remove(metadata,'$.mimeType'); UPDATE versions SET payload=json_remove(payload,'$.assetIds')")
    legacy.close();store=new FactoryProjectStore(dir)
    const legacyAsset=store.request('readAsset',owner,a,{id:asset.model.id,releaseId:current}) as {bytes:Uint8Array;mimeType:string}
    expect(legacyAsset.mimeType).toBe('model/gltf-binary');expect(Buffer.from(legacyAsset.bytes)).toEqual(bytes)
    expect(store.putAsset(owner,a,{asset:asset.model,bytes}).reused).toBe(true)
    for(const request of [{id:asset.model.id},{id:asset.model.id,releaseId:current}])expect(Buffer.from(store.request('readModel',owner,a,request) as Uint8Array)).toEqual(bytes)
    store.putModel(owner,b,asset);store.request('remove',owner,a,2)
    expect(()=>store.request('readModel',owner,a,{id:asset.model.id})).toThrow()
    expect(Buffer.from(store.request('readModel',owner,b,{id:asset.model.id}) as Uint8Array)).toEqual(bytes)
  }finally{store.close();rmSync(dir,{recursive:true,force:true})}
})

it('cancels pending imports and rechecks the signed-in owner before saving',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'factory-glb-ipc-')),projectId='factory-app-'+randomUUID(),handlers=new Map()
  const frame={processId:1,routingId:1},contents=Object.assign(new EventEmitter(),{mainFrame:frame})
  const event={sender:contents,senderFrame:frame},call=(name:string,...args:unknown[])=>handlers.get('app-factory:'+name)(event,...args)
  const owner='qa'
  let account=owner
  const ipc={handle:(name:string,handler:unknown)=>handlers.set(name,handler)}
  registerFactoryProjects(ipc as any,()=>({isDestroyed:()=>false,webContents:contents}),dir,()=>account)
  const bytes=glb(),asset=await downloadFactoryModel(args,new AbortController().signal,async()=>new Response(new Uint8Array(bytes)))
  const download=vi.spyOn(modelDownloads,'downloadFactoryModel')
  try{
    call('project','save',owner,projectId,{expected:0,project:{id:projectId,owner,name:'测试',description:'',icon:'',html:'<main>保留</main>',updatedAt:1,board:{items:[],viewport:{x:0,y:0,zoom:1}}}})
    const jobId=randomUUID(),request={owner,projectId,jobId,input:args}
    download.mockImplementationOnce((_input,signal)=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true})))
    const cancelled=call('model-import',request)
    call('model-cancel',jobId)
    await expect(cancelled).rejects.toThrow('cancelled')
    let finish!:()=>void
    download.mockImplementationOnce(()=>new Promise(resolve=>{finish=()=>resolve(asset)}))
    const switching=call('model-import',request)
    account='other';finish()
    await expect(switching).rejects.toThrow('账户')
    account=owner
    expect(call('project','listModels',owner,projectId)).toEqual([])
    expect(call('project','load',owner,projectId).html).toBe('<main>保留</main>')
  }finally{download.mockRestore();rmSync(dir,{recursive:true,force:true})}
})

it('opens saved GLB bytes inside the isolated preview, verification copy and published iframe',async()=>{
  const {build}=await import('esbuild')
  const {pathToFileURL}=await import('node:url')
  const playwright=await import(/* @vite-ignore */pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH||'/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href)
  const browser=await (playwright.default??playwright).chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
  const dir=mkdtempSync(join(tmpdir(),'factory-glb-preview-')),store=new FactoryProjectStore(dir),owner='qa',projectId='factory-app-'+randomUUID()
  try{
    const bytes=glb(),asset=await downloadFactoryModel(args,new AbortController().signal,async()=>new Response(new Uint8Array(bytes)))
    const html='<output>正在读取</output><script>(async()=>{try{const bytes=await window.odysseyApp.assets.readModel('+JSON.stringify(asset.model.id)+');const view=new DataView(bytes);const header=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,view.getUint32(12,true))));document.querySelector("output").textContent=[bytes.byteLength,header.meshes[0].name,header.nodes[1].name].join(" ")}catch(e){document.querySelector("output").textContent=e.message}})()</script>'
    const draft={owner,id:projectId,name:'角色试玩',description:'',icon:'',html,updatedAt:1,board:{items:[],viewport:{x:0,y:0,zoom:1}}}
    const old=randomUUID(),published=randomUUID()
    const save=(expected:number,id:string)=>store.request('save',owner,projectId,{expected,project:draft,snapshot:{versionId:id,createdAt:1,label:'版本',publish:true}})
    save(0,old);store.putModel(owner,projectId,asset);save(1,published)
    const page=await browser.newPage()
    await page.route('https://factory.test/',(route:any)=>route.fulfill({contentType:'text/html',body:'<main id="slot"></main>'}))
    await page.goto('https://factory.test/')
    const bundle=await build({entryPoints:['src/preload/app-factory/runtime.ts'],bundle:true,format:'iife',globalName:'factoryApi',loader:{'.css':'text'},write:false})
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    await page.exposeFunction('readProjectModel',(id:string,releaseId?:string)=>Array.from(store.request('readModel',owner,projectId,{id,releaseId}) as Uint8Array))
    const open=async(release?:string,verify=false)=>{
      await page.evaluate(({html,release,verify}:{html:string;release?:string;verify:boolean})=>{
        const host=window as any,view=document.getElementById('slot')!
        host.preview?.dispose()
        const readModel=async(id:string)=>new Uint8Array(await host.readProjectModel(id,release)).buffer
        host.preview=verify?host.factoryApi.openAppFactoryVerificationPreview(view,html,{},readModel):host.factoryApi.mountAppFactoryPreview(view,html,undefined,undefined,readModel)
      },{html,release,verify})
      const output=page.frameLocator('iframe').locator('output')
      await expect.poll(()=>output.textContent()).not.toBe('正在读取')
      return output.textContent()
    }
    const expected=bytes.length+' Body Pilot'
    expect(await open()).toBe(expected)
    expect(await open(undefined,true)).toBe(expected)
    expect(await open(published)).toBe(expected)
    expect(await page.locator('iframe').getAttribute('srcdoc')).toContain("connect-src 'none'")
    expect(await open(old)).toContain('发布版本未包含')
    expect(await open()).toBe(expected)
  }finally{await browser.close();store.close();rmSync(dir,{recursive:true,force:true})}
},30000)
