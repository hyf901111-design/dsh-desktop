import {randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect,it} from 'vitest'
import {downloadFactoryAsset,downloadFactoryModel} from '../src/main/app-factory-models'
import {FactoryProjectStore} from '../src/main/app-factory-projects'

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQUDD4DwACBAFgjby7cQAAAABJRU5ErkJggg==','base64')
function wave(){
  const b=Buffer.alloc(48);b.write('RIFF');b.writeUInt32LE(40,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16)
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34)
  b.write('data',36);b.writeUInt32LE(4,40);return b
}
const options={url:'https://media.example.org/download',name:'展馆导览',sourceUrl:'https://media.example.org/credits',license:'CC0'}
const asset=(bytes:Buffer,mime='application/octet-stream')=>downloadFactoryAsset(options,new AbortController().signal,async()=>new Response(new Uint8Array(bytes),{headers:{'Content-Type':mime}}))
it('validates gallery images, audio and fonts by their bytes and preserves their reported MIME and attribution',async()=>{
  for(const [bytes,mime] of [[png,'image/png'],[wave(),'audio/wav']] as const){
    const result=await asset(bytes)
    expect(result.asset).toMatchObject({id:'asset-'+result.asset.sha256,mimeType:mime,bytes:bytes.length,name:options.name,license:options.license})
    expect(result.bytes).toEqual(bytes)
  }
  const font=await asset(readFileSync(join(process.cwd(),'build/fonts/image-factory/ArchivoBlack.ttf')))
  expect(font.asset.mimeType).toBe('font/ttf')
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" d="M2 2l10 10"/></svg>')
  expect((await asset(svg)).asset.mimeType).toBe('image/svg+xml')
  await expect(asset(Buffer.from('<html>error</html>'),'image/png')).rejects.toThrow()
  await expect(asset(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),'image/svg+xml')).rejects.toThrow()
  await expect(asset(Buffer.from('wOF2'),'font/woff2')).rejects.toThrow()
  await expect(downloadFactoryModel(options,new AbortController().signal,async()=>new Response(new Uint8Array(png)))).rejects.toThrow('GLB')
})
it('deduplicates generic assets in the current project and preserves immutable release membership after restart',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odyssey-guide-assets-')),owner='qa',id='factory-app-'+randomUUID(),other='factory-app-'+randomUUID()
  let store=new FactoryProjectStore(dir)
  const save=(projectId:string,expected:number,release?:string)=>store.request('save',owner,projectId,{expected,project:{id:projectId,owner,html:'<main>展馆导览</main>',name:'展馆导览',description:'',icon:'',updatedAt:1,board:{items:[],viewport:{}}},snapshot:release&&{versionId:release,label:'本地版本',createdAt:1,publish:true}})
  try{
    const old=randomUUID(),current=randomUUID(),img=await asset(png),sound=await asset(wave())
    save(id,0,old);save(other,0)
    expect(store.putAsset(owner,id,img).reused).toBe(false);expect(store.putAsset(owner,id,img).reused).toBe(true)
    store.putAsset(owner,id,sound);save(id,1,current)
    expect(store.request('listAssets',owner,id)).toHaveLength(2);expect(store.request('listModels',owner,id)).toEqual([])
    expect(()=>store.request('readAsset',owner,id,{id:img.asset.id,releaseId:old})).toThrow()
    expect(()=>store.request('readAsset',owner,other,{id:img.asset.id})).toThrow()
    expect(()=>store.request('readAsset','other-account',id,{id:img.asset.id})).toThrow()
    store.close();store=new FactoryProjectStore(dir)
    for(const item of [img,sound]){
      const value=store.request('readAsset',owner,id,{id:item.asset.id,releaseId:current}) as {bytes:Uint8Array;mimeType:string;name:string}
      expect(value.name).toBe(options.name);expect(value.mimeType).toBe(item.asset.mimeType);expect(Buffer.from(value.bytes)).toEqual(item.bytes)
    }
  }finally{store.close();rmSync(dir,{recursive:true,force:true})}
})

it('decodes an image, audio and font from named project Blobs inside an offline exhibition preview',async()=>{
  const {build}=await import('esbuild')
  const {pathToFileURL}=await import('node:url')
  const module=await import(/* @vite-ignore */pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH||'/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href)
  const browser=await (module.default??module).chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
  try{
    const assets=await Promise.all([png,wave(),readFileSync(join(process.cwd(),'build/fonts/image-factory/ArchivoBlack.ttf'))].map(file=>asset(file)))
    const page=await browser.newPage()
    await page.route('https://gallery.test/',(route:any)=>route.fulfill({contentType:'text/html',body:'<main></main>'}))
    await page.goto('https://gallery.test/')
    const bundle=await build({entryPoints:['src/preload/app-factory/runtime.ts'],bundle:true,format:'iife',globalName:'factory',loader:{'.css':'text'},write:false})
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    await page.exposeFunction('projectAsset',(id:string)=>{
      const record=assets.find(item=>item.asset.id===id)!
      return {name:record.asset.name,mimeType:record.asset.mimeType,bytes:Array.from(record.bytes)}
    })
    await page.context().setOffline(true)
    await page.evaluate(()=>{
      const host=window as any
      host.factory.mountAppFactoryPreview(document.querySelector('main'),'<output>打开馆藏</output>',undefined,undefined,async(id:string)=>{
        const item=await host.projectAsset(id)
        return {...item,bytes:new Uint8Array(item.bytes).buffer}
      })
    })
    const result=await page.frameLocator('iframe').locator('output').evaluate(async(_output:any,ids:string[])=>{
      const files=await Promise.all(ids.map(id=>(window as any).odysseyApp.assets.readAsset(id))) as File[]
      const [photo,sound,font]=files as [File,File,File]
      const img=new Image();img.src=URL.createObjectURL(photo);await img.decode()
      const ac=new AudioContext();const audio=await ac.decodeAudioData(await sound.arrayBuffer());await ac.close()
      const face=new FontFace('Exhibit','url('+URL.createObjectURL(font)+')');await face.load()
      return {types:files.map(file=>file.type),names:files.map(file=>file.name),width:img.naturalWidth,frames:audio.length,font:face.status}
    },assets.map(item=>item.asset.id))
    expect(result).toEqual({types:['image/png','audio/wav','font/ttf'],names:Array(3).fill(options.name),width:1,frames:expect.any(Number),font:'loaded'})
    expect(result.frames).toBeGreaterThan(0)
    expect(await page.locator('iframe').getAttribute('srcdoc')).toContain("connect-src 'none'")
  }finally{await browser.close()}
},30000)
