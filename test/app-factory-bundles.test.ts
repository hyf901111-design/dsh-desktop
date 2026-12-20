import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FactoryBundleRegistry } from '../src/main/app-factory-bundles'
import { normalizeFactoryBundle, parseFactoryBundle, serializeFactoryBundle, type FactoryBundleRequest } from '../src/shared/app-factory-bundle'

const commit = 'a'.repeat(40)
const appId = 'factory-app-' + randomUUID()
const ref = {repo:'example/game', commit, entry:'index.html'}
const request:FactoryBundleRequest = {owner:'profile-a', projectId:appId, scope:'draft', ref, nonce:randomUUID(), theme:'dark'}

it('round-trips an immutable canonical reference while leaving existing authored HTML alone', () => {
  const marker = serializeFactoryBundle({repo:'Example/Game',commit})
  expect(parseFactoryBundle(marker)).toEqual(ref)
  const nested = {...ref, entry:'demos/my--game/测试 1.html'}
  expect(parseFactoryBundle(serializeFactoryBundle(nested))).toEqual(nested)
  for (const html of [marker+'\n', '<html>'+marker+'</html>', marker.replace('%7B','%7b'), '<button>开始</button>']) {
    expect(parseFactoryBundle(html)).toBeUndefined()
  }
  for (const value of [{repo:'example/..'}, {repo:'//example/game'}, {commit:'HEAD'}, {entry:'../site.html'},
    {entry:'dir%2findex.html'}, {entry:'x\\y.html'}, {entry:'https://localhost/index.html'}, {entry:'game.js'}]) {
    expect(normalizeFactoryBundle({...ref,...value})).toBeUndefined()
  }
})

describe('read-only app bundle registry', () => {
  let directory:string, site:string, profile:string, registry:FactoryBundleRegistry
  beforeEach(async () => {
    directory=await mkdtemp(join(tmpdir(),'odyssey-bundle-test-'))
    site=join(directory,'example','game',commit,'site')
    await mkdir(site,{recursive:true})
    await writeFile(join(site,'index.html'), '<!doctype html><html class="game"><head><title>赛车</title></head><body style="margin:0">赛车</body></html>')
    await writeFile(join(site,'model.glb'), Buffer.from('0123456789'))
    profile='profile-a'
    registry=new FactoryBundleRegistry(directory,()=>profile, value=>value.ref.repo===ref.repo)
  })
  afterEach(async () => {await rm(directory,{recursive:true,force:true})})

  it('revokes queued opens on removal and clears exactly the two app origins even after restart', async () => {
    const draft=await registry.open(request)
    const live=await registry.open({...request,scope:'published'})
    let resume!:(value:boolean)=>void
    const delayed=new FactoryBundleRegistry(directory,()=>profile,()=>new Promise(resolve=>{resume=resolve}))
    const opening=delayed.open(request)
    const cleared:string[]=[]
    await delayed.releaseProject(profile,appId,{clearStorageData:async opts=>{cleared.push(opts!.origin!)}})
    resume(true)
    await expect(opening).rejects.toThrow()
    expect(delayed.allowsNavigation(draft.url)).toBe(false)
    expect(cleared.sort()).toEqual([draft.origin,live.origin].sort())
  })

  it('isolates accounts, projects and releases and preserves a project origin across registrations', async () => {
    const original=await registry.open(request)
    const published=await registry.open({...request,scope:'published'})
    const sibling=await registry.open({...request,projectId:'factory-app-'+randomUUID()})
    expect(new Set([original.origin,published.origin,sibling.origin]).size).toBe(3)
    expect(await registry.open({...request,nonce:randomUUID()})).toEqual(original)
    await expect(registry.open({...request,ref:{...ref,repo:'example/other'}})).rejects.toThrow('无权')
    await expect(registry.open({...request,projectId:'arbitrary'})).rejects.toThrow()
    expect(registry.allowsNavigation(original.origin+'/levels/1.html')).toBe(true)
    expect(registry.allowsNavigation('https://'+new URL(original.url).hostname+'/')).toBe(false)
    profile='profile-b'
    expect(registry.allowsNavigation(original.url)).toBe(false)
    expect((await registry.handle(new Request(original.url))).status).toBe(403)
    await expect(registry.open(request)).rejects.toThrow()
    expect((await registry.open({...request,owner:profile})).origin).not.toBe(original.origin)
  })

  it('keeps authored html intact, injects the controls without a readable secret and serves range, head and MIME', async () => {
    const {origin,url}=await registry.open(request)
    const html=await (await registry.handle(new Request(url))).text()
    expect(html).toContain('<html class="game"><head><script>')
    expect(html).toContain('<body style="margin:0">赛车</body>')
    expect(html).toContain('odyssey:app-preview-ready')
    expect(html).not.toContain(request.nonce)
    expect(html).not.toContain('<style data-odyssey-native-ui')
    const fetchModel=(headers?:HeadersInit,method='GET')=>registry.handle(new Request(origin+'/model.glb',{method,headers}))
    const middle=await fetchModel({range:'bytes=2-5'})
    expect(middle.status).toBe(206)
    expect(middle.headers.get('content-type')).toBe('model/gltf-binary')
    expect(middle.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(await middle.text()).toBe('2345')
    expect(await (await fetchModel({range:'bytes=-2'})).text()).toBe('89')
    expect(await (await fetchModel({range:'bytes=8-'})).text()).toBe('89')
    const bad=await fetchModel({range:'bytes=11-'})
    expect(bad.status).toBe(416)
    expect(bad.headers.get('content-range')).toBe('bytes */10')
    const head=await fetchModel(undefined,'HEAD')
    expect(head.headers.get('content-length')).toBe('10')
    expect(await head.text()).toBe('')
    expect((await fetchModel(undefined,'POST')).status).toBe(405)
    expect((await fetchModel({origin:'https://external.test'})).status).toBe(403)
    for (const [file,mime] of [['worker.mjs','text/javascript; charset=utf-8'],['decoder.wasm','application/wasm'],['atlas.ktx2','image/ktx2']] as const) {
      await writeFile(join(site,file),'fixture')
      const response=await registry.handle(new Request(origin+'/'+file))
      expect(response.headers.get('content-type')).toBe(mime)
      await response.arrayBuffer()
    }
  })

  it('confines asset paths and immutable site roots to the installed bundle', async () => {
    const {origin}=await registry.open(request)
    const privateFile=join(directory,'private.txt')
    await writeFile(privateFile,'private fixture')
    await symlink(privateFile,join(site,'external.txt'))
    for(const pathname of ['external.txt','..%2fprivate.txt','dir%5cfile','%252fprivate.txt']) {
      const response=await registry.handle(new Request(origin+'/'+pathname))
      expect(response.status).toBe(403)
      expect(await response.text()).toBe('')
    }
    expect((await registry.handle(new Request(origin+'/%zz'))).status).toBe(400)
    expect((await registry.handle(new Request(origin+'/missing.wasm'))).status).toBe(404)
    const second=join(directory,'example','game','b'.repeat(40))
    await mkdir(second,{recursive:true})
    await symlink(site,join(second,'site'),'dir')
    await expect(registry.open({...request,ref:{...ref,commit:'b'.repeat(40)}})).rejects.toThrow('目录')
  })
})

it.skipIf(process.platform!=='darwin')('runs server-rendered documents and same-origin API requests in a private service, then revokes access',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'odyssey-next-test-'))
  let profile:string|null=request.owner
  const registry=new FactoryBundleRegistry(directory,()=>profile,()=>true,createRequire(import.meta.url).resolve('node/bin/node'))
  try {
    const deployment=join(directory,ref.repo,commit), app=join(deployment,'server')
    await mkdir(join(app,'.next'),{recursive:true})
    await mkdir(join(app,'node_modules/next'),{recursive:true})
    await writeFile(join(deployment,'bundle.json'),JSON.stringify({repository:ref.repo,commit,runtime:'next'}))
    await writeFile(join(app,'server.js'),'')
    await writeFile(join(app,'.next/required-server-files.json'),'{"config":{}}')
    await writeFile(join(app,'node_modules/next/index.js'), `
      module.exports=()=>({prepare:async()=>{},getRequestHandler:()=>(req,res)=>{
        if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<html><body>From server</body></html>');return}
        if(req.url==='/login'){
          res.setHeader('set-cookie',['sid=local; Path=/; HttpOnly; Secure','pref=cn; Path=/private']);res.end();return
        }
        if(req.url.startsWith('/private')){res.end(req.headers.cookie??'');return}
        let data='';req.on('data',b=>{data+=b});req.on('end',()=>{
          res.setHeader('content-type','application/json');res.end(JSON.stringify({route:req.url,data}))
        })
      }})`)
    const {origin,url}=await registry.open(request)
    expect(url).toBe(origin+'/')
    expect(await (await registry.handle(new Request(url))).text()).toContain('From server')
    const api=origin+'/api/items?id=3'
    const post=await registry.handle(new Request(api,{method:'POST',headers:{origin},body:'actual request'}))
    expect(await post.json()).toEqual({route:'/api/items?id=3',data:'actual request'})
    expect((await registry.handle(new Request(api,{method:'POST',body:'unbound'}))).status).toBe(403)
    const login=await registry.handle(new Request(origin+'/login',{method:'POST',headers:{origin}}))
    expect(login.status).toBe(200)
    expect(login.headers.has('set-cookie')).toBe(false)
    await login.text()
    const privateUrl=origin+'/private'
    expect(await (await registry.handle(new Request(privateUrl,{headers:{origin}}))).text()).toContain('sid=local')
    expect(await (await registry.handle(new Request(privateUrl))).text()).toBe('')
    profile=null
    expect((await registry.handle(new Request(url))).status).toBe(403)
  } finally {registry.dispose();await rm(directory,{recursive:true,force:true})}
})
