import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

const require=createRequire(import.meta.url)
const execute=promisify(execFile)

it('reopens a multi-file app in separate Electron processes with its offline assets, native controls and per-project saves',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'odyssey-bundle-electron-'))
  try{
    const base=join(directory,'bundles','example','game')
    const site=join(base,'a'.repeat(40),'site')
    await mkdir(join(site,'assets'),{recursive:true})
    await writeFile(join(site,'index.html'),`<!DOCTYPE html><html data-author="local-game"><head>
      <link rel="stylesheet" href="./assets/style.css"></head><body>
      <button>启动</button><canvas id="game" aria-label="比赛画面" width="200" height="100"></canvas><script type="module" src="/assets/app.mjs"></script></body></html>`)
    await writeFile(join(site,'details.html'),'<title>次页</title><button id="details">进入排名</button>')
    await writeFile(join(site,'assets','style.css'),'body{margin:0}')
    await writeFile(join(site,'assets','engine.wasm'),Buffer.from([0,97,115,109,1,0,0,0]))
    await writeFile(join(site,'assets','model.glb'),'0123456789')
    await writeFile(join(site,'assets','texture.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>')
    await writeFile(join(site,'assets','app.mjs'),`
      document.querySelector('button').onclick=()=>localStorage.setItem('rounds',String(Number(localStorage.getItem('rounds'))+1));
      let parentReadable=false;
      try{parentReadable=!!parent.document.body}catch{}
      const blob=URL.createObjectURL(new Blob(['postMessage(Function("return 6*7")())'],{type:'text/javascript'}));
      const worker=new Worker(blob);
      const workerResult=new Promise((resolve,reject)=>{worker.onmessage=e=>resolve(e.data);worker.onerror=reject});
      const texture=new Image();texture.src=new URL('./texture.svg',import.meta.url);
      window.fixture=Promise.all([
        workerResult,
        WebAssembly.instantiateStreaming(fetch(new URL('./engine.wasm',import.meta.url))),
        fetch('/assets/model.glb',{headers:{Range:'bytes=2-4'}}).then(res=>res.status===206 ? res.text() : 'bad-range'),
        texture.decode().then(()=>texture.naturalWidth)
      ]).then(([value,wasm,range,width])=>{
        worker.terminate();URL.revokeObjectURL(blob);
        return {origin:location.origin,secure:isSecureContext,parentReadable,
          nativeGlobals:[typeof window.bundleOpen,typeof window.require,typeof window.process],
          authored:document.documentElement.dataset.author,bodyMargin:getComputedStyle(document.body).margin,
          assets:{worker:value,wasm:wasm.instance instanceof WebAssembly.Instance,range,texture:width}}
      });`)
    await cp(site,join(base,'b'.repeat(40),'site'),{recursive:true})
    await writeFile(join(directory,'preload.cjs'),`
      const {contextBridge,ipcRenderer}=require('electron')
      if(process.isMainFrame)contextBridge.exposeInMainWorld('bundleOpen',q=>ipcRenderer.invoke('app-factory:bundle-open',q))
    `)
    await Promise.all([
      build({entryPoints:['test/fixtures/app-factory-bundle-electron.ts'],bundle:true,platform:'node',format:'cjs',external:['electron'],outfile:join(directory,'main.cjs')}),
      build({stdin:{resolveDir:process.cwd(),contents:`
        import {mountAppFactoryPreview} from './src/preload/app-factory/runtime'
        import {serializeFactoryBundle} from './src/shared/app-factory-bundle'
        window.launch=({projectId,scope,commit})=>{
          window.preview?.dispose()
          window.preview=mountAppFactoryPreview(document.querySelector('main'),serializeFactoryBundle({repo:'example/game',commit}),
            undefined,{owner:'test-account',projectId,scope,open:window.bundleOpen})
        }`},platform:'browser',format:'iife',bundle:true,loader:{'.css':'text'},outfile:join(directory,'host.js')})
    ])
    const env={...process.env,SHERLOCK_BUNDLE_TEST_DIR:directory}
    delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE
    for(const phase of ['write','reopen']){
      const {stdout}=await execute(require('electron'),[join(directory,'main.cjs'),phase],{env,timeout:25000})
      expect(stdout).toContain('verified '+phase)
    }
  }finally{
    await rm(directory,{recursive:true,force:true})
  }
},60000)
