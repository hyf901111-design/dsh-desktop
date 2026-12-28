import {beforeAll,expect,it} from 'vitest'
import {resolveConfig} from 'electron-vite'
import {build} from 'vite'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {Window} from 'happy-dom'

const modules=[],externals=[]
let bundled
beforeAll(async()=>{
 // Use the desktop's own loaders for workers, glob imports and browser
 // assets. Only compile the preload, in memory, without touching out/.
 const {config}=await resolveConfig({logLevel:'error'},'build','production')
 const preload=config?.preload
 if(!preload)throw Error('Missing desktop preload configuration')
 const result=await build({...preload,logLevel:'error',
  build:{...preload.build,write:false,emptyOutDir:false,watch:null},
  plugins:[...preload.plugins,{name:'inspect-sandbox-imports',generateBundle(){
   for(const id of this.getModuleIds()){
    if(this.getModuleInfo(id)?.isExternal)externals.push(id)
    else modules.push(id)
   }
  }}]
 })
 bundled=[result].flat().flatMap(bundle=>bundle.output).find(item=>item.fileName==='index.cjs')?.code
 if(!bundled)throw Error('Missing sandbox preload artifact')
},90000)

it('keeps every Node-only module out of the actual sandbox preload import graph',()=>{
 expect([...new Set(externals)]).toEqual(['electron'])
 expect(modules.filter(file=>/free-data-skill\.js|component-source-tools\.js|conversation-component-contract\.js|node_modules\/ajv\//.test(file))).toEqual([])
})
it('evaluates the bundled production preload with sandbox-restricted require and exposes the real bridges before DOM ready',async()=>{
 const window=new Window({url:'https://sherlock.local/'}),exposed=new Map(),requests=[]
 Object.defineProperty(window.document,'readyState',{configurable:true,get:()=> 'loading'})
 const ipcRenderer={on:()=>{},removeListener:()=>{},invoke:async()=>undefined,send:()=>{},sendSync:()=>null}
 const electron={ipcRenderer,contextBridge:{exposeInMainWorld:(name,value)=>exposed.set(name,value)},webUtils:{getPathForFile:()=>''},webFrame:{getZoomFactor:()=>1,setZoomFactor:()=>{}}}
 // happy-dom lacks the Path2D constructor used to cache game outlines.
 // This smoke stops before painting or mounting any editor.
 window.Path2D ??= class Path2D {}
 Object.assign(window,{process:{isMainFrame:true,platform:'darwin',argv:[],versions:{electron:'sandbox-fixture'}},module:{exports:{}},exports:{},require:name=>{requests.push(name);if(name==='electron')return electron;throw Error('Sandbox blocked require: '+name)},Buffer,TextEncoder,TextDecoder})
 try{
  // Optionally repeat the same bridge checks on an already packaged file.
  const source=process.env.SHERLOCK_TEST_PRELOAD_ARTIFACT?await readFile(process.env.SHERLOCK_TEST_PRELOAD_ARTIFACT,'utf8'):bundled
  runInNewContext(source,window,{timeout:15000,filename:'sandbox-preload.cjs'})
  expect(requests).toEqual(['electron'])
  expect(exposed.get('dshDesktop')?.conversationComponents?.read).toBeTypeOf('function')
  expect(exposed.get('dshDesktop')?.clientCapabilities?.bind).toBeTypeOf('function')
  expect(exposed.get('dshDesktop')?.componentData?.setVisible).toBeTypeOf('function')
  expect(exposed.get('dshDesktop')?.componentData?.request).toBeTypeOf('function')
  expect(exposed.get('dshDesktop')?.financialWidget?.request).toBeTypeOf('function')
 }finally{await window.happyDOM.abort()}
},20000)
