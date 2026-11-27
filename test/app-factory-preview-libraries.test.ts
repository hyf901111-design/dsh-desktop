import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {expect,it} from 'vitest'
import {FactoryPreviewLibraryStore} from '../src/main/app-factory-preview-libraries'
import manifest from '../packages/dsh-research-task-runtime/app-factory-preview-library.json'

it('lists only installed library versions and reads verified, fixed bundled code on demand',async()=>{
  const empty=new FactoryPreviewLibraryStore(join(process.cwd(),'test/fixtures/nonexistent-preview-library'))
  expect(await empty.list()).toEqual([])
  const store=new FactoryPreviewLibraryStore(join(process.cwd(),'build/app-factory-libraries'))
  expect(await store.list()).toEqual([{id:'three',version:'0.180.0'}])
  await expect(store.read('../anything')).rejects.toThrow()
  const source=await store.read('three')
  expect(source).toContain('odysseyLibrary')
  expect(await store.read('three')).toBe(source)
})

it('rejects a modified module and retries when the installed file is restored',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'odyssey-preview-lib-'))
  try{
    const file=join(folder,manifest.file)
    const installed=await readFile(join(process.cwd(),'build/app-factory-libraries',manifest.file))
    const modified=Buffer.from(installed)
    modified.writeUInt8(modified.readUInt8(0)^1,0)
    await writeFile(file,modified)
    const store=new FactoryPreviewLibraryStore(folder)
    await expect(store.read('three')).rejects.toThrow('校验失败')
    await writeFile(file,installed)
    await expect(store.read('three')).resolves.toContain('odysseyLibrary')
  }finally{await rm(folder,{recursive:true,force:true})}
})

function animatedGlb() {
  const chunks:Buffer[]=[],views:{buffer:number;byteOffset:number;byteLength:number}[]=[]
  let length=0
  function append(input:Uint8Array|Float32Array) {
    const bytes=Buffer.from(input.buffer,input.byteOffset,input.byteLength)
    const result=views.push({buffer:0,byteOffset:length,byteLength:bytes.byteLength})-1
    const padding=Buffer.alloc((4-bytes.byteLength%4)%4)
    chunks.push(bytes,padding);length+=bytes.length+padding.length;return result
  }
  const positions=append(new Float32Array([-.65,-.6,0,.65,-.6,0,0,.65,0]))
  const joints=append(new Uint8Array(12))
  const weights=append(new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0]))
  const times=append(new Float32Array([0,1])),translation=append(new Float32Array([0,0,0,.4,0,0]))
  const uv=append(new Float32Array([0,0,1,0,0,1]))
  const texture=append(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQUDD4DwACBAFgjby7cQAAAABJRU5ErkJggg==','base64'))
  const data={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,1]}],nodes:[{mesh:0,skin:0},{name:'Hinge'}],
    buffers:[{byteLength:length}],bufferViews:views,accessors:[
      {bufferView:positions,componentType:5126,type:'VEC3',count:3,min:[-.65,-.6,0],max:[.65,.65,0]},
      {bufferView:joints,componentType:5121,type:'VEC4',count:3},
      {bufferView:weights,componentType:5126,type:'VEC4',count:3},
      {bufferView:times,componentType:5126,type:'SCALAR',count:2,min:[0],max:[1]},
      {bufferView:translation,componentType:5126,type:'VEC3',count:2},
      {bufferView:uv,componentType:5126,type:'VEC2',count:3}],
    extensionsUsed:['KHR_materials_unlit'],images:[{mimeType:'image/png',bufferView:texture}],textures:[{source:0}],
    materials:[{extensions:{KHR_materials_unlit:{}},pbrMetallicRoughness:{baseColorTexture:{index:0}}}],
    meshes:[{name:'Specimen',primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2,TEXCOORD_0:5},material:0}]}],skins:[{joints:[1]}],
    animations:[{name:'Open',samplers:[{input:3,output:4}],channels:[{sampler:0,target:{node:1,path:'translation'}}]}]}
  const json=Buffer.from(JSON.stringify(data)),size=Math.ceil(json.length/4)*4
  const glb=Buffer.alloc(28+size+length)
  glb.write('glTF');glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(size,12);glb.write('JSON',16)
  glb.fill(32,20,20+size);json.copy(glb,20);glb.writeUInt32LE(length,20+size);glb.write('BIN\0',24+size)
  Buffer.concat(chunks).copy(glb,28+size);return glb
}

it('renders an embedded texture and plays a real skinned GLB with the offline library in the main preview and verification copy',async()=>{
  const {build}=await import('esbuild'),{pathToFileURL}=await import('node:url')
  const module=await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const browser=await module.chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try{
    const page=await browser.newPage(),store=new FactoryPreviewLibraryStore(join(process.cwd(),'build/app-factory-libraries'))
    await page.route('https://factory.test/',(route:any)=>route.fulfill({contentType:'text/html',body:'<main></main>'}))
    await page.goto('https://factory.test/')
    const bundled=await build({entryPoints:['src/preload/app-factory/runtime.ts'],bundle:true,format:'iife',globalName:'factory',loader:{'.css':'text'},write:false})
    await page.addScriptTag({content:bundled.outputFiles[0]!.text})
    let reads=0
    await page.exposeFunction('readLibrary',(id:string)=>{reads++;return store.read(id)})
    await page.context().setOffline(true)
    await page.evaluate(()=>{
      const host=window as any
      host.preview=host.factory.mountAppFactoryPreview(document.querySelector('main'),'<p>普通应用</p>',undefined,undefined,undefined,host.readLibrary)
    })
    expect(await page.frameLocator('iframe').locator('p').textContent()).toBe('普通应用')
    expect(reads).toBe(0)
    const fixture=Array.from(animatedGlb())
    const html=`<canvas width="64" height="64"></canvas><output>加载中</output><script>(async()=>{
      const libs=window.odysseyApp.libraries, [api,again]=await Promise.all([libs.load('three'),libs.load('three')])
      const {THREE,GLTFLoader}=api
      const bytes=await window.odysseyApp.assets.readModel('glb-'+'a'.repeat(64))
      const gltf=await new GLTFLoader().parseAsync(bytes,'')
      let mesh;gltf.scene.traverse(object=>{if(object.isSkinnedMesh)mesh=object})
      const bone=mesh.skeleton.bones[0],before=bone.position.x, mixer=new THREE.AnimationMixer(gltf.scene)
      const action=mixer.clipAction(gltf.animations[0]).play()
      mixer.update(.25)
      const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas')})
      renderer.setSize(64,64,false)
      const camera=new THREE.PerspectiveCamera(60,1,.1,10);camera.position.z=2
      const target=new THREE.WebGLRenderTarget(64,64),pixels=new Uint8Array(64*64*4)
      renderer.setRenderTarget(target);renderer.render(gltf.scene,camera);renderer.readRenderTargetPixels(target,0,0,64,64,pixels)
      let colored=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]||pixels[i+1]||pixels[i+2])colored++
      renderer.setRenderTarget(null);renderer.render(gltf.scene,camera)
      document.querySelector('output').textContent=JSON.stringify({revision:THREE.REVISION,same:api===again,texture:mesh.material.map.image.width,
        joint:bone.name,moved:bone.position.x>before,clip:action.getClip().name,playing:action.isRunning(),colored})
      target.dispose();renderer.dispose()
    })().catch(e=>document.querySelector('output').textContent=String(e.stack||e))</script>`
    for(const verify of [false,true]){
      await page.evaluate(({verify,html,fixture}:{verify:boolean;html:string;fixture:number[]})=>{
        const win=window as any,host=document.querySelector('main')!
        win.preview?.dispose()
        const asset=async()=>new Uint8Array(fixture).buffer
        win.preview=verify?win.factory.openAppFactoryVerificationPreview(host,html,{},asset,win.readLibrary):win.factory.mountAppFactoryPreview(host,html,undefined,undefined,asset,win.readLibrary)
      },{verify,html,fixture})
      const output=page.frameLocator('iframe').locator('output')
      await expect.poll(()=>output.textContent(),{timeout:12000}).not.toBe('加载中')
      const raw=await output.textContent();expect(raw).toMatch(/^\{/)
      const facts=JSON.parse(raw)
      expect(facts).toMatchObject({revision:'180',same:true,texture:1,joint:'Hinge',moved:true,clip:'Open',playing:true})
      expect(facts.colored).toBeGreaterThan(10)
      expect(await page.locator('iframe').getAttribute('srcdoc')).toContain("connect-src 'none'")
    }
    expect(reads).toBe(2)
  }finally{await browser.close()}
},30000)
