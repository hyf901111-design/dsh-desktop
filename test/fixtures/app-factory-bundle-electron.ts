import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { app, BrowserWindow, ipcMain, protocol, session } from 'electron'
import { registerFactoryBundles } from '../../src/main/app-factory-bundles'
import { FACTORY_BUNDLE_SCHEME } from '../../src/shared/app-factory-bundle'

const directory=process.env.SHERLOCK_BUNDLE_TEST_DIR!
const phase=process.argv.at(-1)
const firstId='factory-app-34b6cd21-94aa-4aa6-8036-98e455870ed3'
const secondId='factory-app-db9fef68-c44d-41dd-b5e9-11523559e89d'
app.setPath('userData',join(directory,'profile'))
protocol.registerSchemesAsPrivileged([{scheme:FACTORY_BUNDLE_SCHEME,privileges:{
  standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true
}}])

async function run() {
  await app.whenReady()
  const win=new BrowserWindow({show:false,webPreferences:{
    backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false,preload:join(directory,'preload.cjs')
  }})
  const registry=registerFactoryBundles(ipcMain,protocol,()=>win,join(directory,'bundles'),()=> 'test-account',()=>true)
  let leakedRequests=0
  const server=createServer(async (req,res)=>{
    if(req.url==='/outside')leakedRequests++
    if(req.url==='/host.js'){
      res.writeHead(200,{'content-type':'text/javascript'})
      res.end(await readFile(join(directory,'host.js')))
    } else {
      res.writeHead(200,{'content-type':'text/html'})
      res.end('<html><head><style>html,body,main{height:100%;margin:0}</style></head><body><main></main><script src="/host.js"></script></body></html>')
    }
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const address=server.address()
  assert(address && typeof address==='object')
  const hostURL='http://127.0.0.1:'+address.port
  await win.loadURL(hostURL)
  const host=(script:string)=>win.webContents.executeJavaScript(script)
  async function open(projectId:string,scope:string,commitLetter='a') {
    const observation=await host('launch('+JSON.stringify({projectId,scope,commit:commitLetter.repeat(40)})+');preview.observe()')
    const child=win.webContents.mainFrame.frames[0]
    assert(child)
    assert.deepEqual(observation.controls.map((control:{label:string})=>control.label),['启动'],scope+' '+commitLetter+' '+child.url+' '+JSON.stringify(observation))
    const fixture=await child.executeJavaScript('window.fixture') as {
      origin:string;secure:boolean;parentReadable:boolean;nativeGlobals:string[];authored:string;bodyMargin:string;assets:unknown
    }
    assert.deepEqual(fixture.assets,{worker:42,wasm:true,range:'234',texture:2})
    assert.equal(fixture.secure,true)
    assert.equal(fixture.parentReadable,false)
    assert.deepEqual(fixture.nativeGlobals,['undefined','undefined','undefined'])
    assert.equal(fixture.authored,'local-game')
    assert.equal(fixture.bodyMargin,'0px')
    assert.equal(await child.executeJavaScript('document.querySelectorAll("style[data-odyssey-native-ui]").length'),0)
    assert.equal(await child.executeJavaScript('fetch('+JSON.stringify(hostURL+'/outside')+').then(()=>true,()=>false)'),false)
    return {child,origin:fixture.origin,control:observation.controls[0].ref}
  }
  async function click(control:string) {
    await host('preview.control('+JSON.stringify({kind:'click',ref:control})+')')
  }
  const draft=await open(firstId,'draft')
  const canvas=await draft.child.executeJavaScript(`(() => {
    const r=document.querySelector('#game').getBoundingClientRect()
    return {x:(r.x+r.width*.2)/innerWidth,y:(r.y+r.height*.2)/innerHeight,width:r.width*.4/innerWidth,height:r.height*.4/innerHeight}
  })()`)
  const mark=await host('preview.marks.locate("rect",'+JSON.stringify(canvas)+')')
  assert.equal(mark.path,'index.html')
  assert.deepEqual(mark.elements,[{tag:'canvas',selector:'#game',text:'比赛画面'}])
  assert.deepEqual(mark.anchor,{selector:'#game',region:{x:.2,y:.2,width:.4,height:.4}})
  await host('window.markChanges=[];window.stopMarkWatch=preview.marks.watch(value=>window.markChanges.push(value));true')
  async function navigate(path:string) {
    await draft.child.executeJavaScript('location.assign('+JSON.stringify(path)+');true')
    for(let i=0;i<80;i++){
      if(draft.child.url.endsWith('/'+path) && await draft.child.executeJavaScript('document.readyState==="complete"'))return
      await delay(20)
    }
    throw Error('标注测试页面未打开。')
  }
  await navigate('details.html')
  const button=await draft.child.executeJavaScript(`(() => {const r=document.querySelector('#details').getBoundingClientRect();return {x:(r.x+r.width/2)/innerWidth,y:(r.y+r.height/2)/innerHeight}})()`)
  const nextMark=await host('preview.marks.locate("point",'+JSON.stringify(button)+')')
  assert.equal(nextMark.path,'details.html');assert.equal(nextMark.elements[0].text,'进入排名')
  assert.equal(await host('preview.marks.positions('+JSON.stringify([{id:'canvas',target:mark}])+').then(result=>result.size)'),0)
  assert.equal(await host('markChanges.includes("document")'),true)
  await navigate('index.html')
  assert.equal(await host('preview.marks.positions('+JSON.stringify([{id:'canvas',target:mark}])+').then(result=>result.size)'),1)
  await host('stopMarkWatch();true')
  const read=(child:typeof draft.child)=>child.executeJavaScript('localStorage.getItem("rounds")')
  const expected=phase==='write' ? null : '2'
  assert.equal(await read(draft.child),expected)
  if(phase==='write'){
    await click(draft.control)
    assert.equal(await read(draft.child),'1')
    await host('document.body.setAttribute("data-ds-dark-theme",""); true')
    for(let i=0;i<40;i++){
      if(await draft.child.executeJavaScript('document.documentElement.dataset.odysseyTheme==="dark"'))break
      await delay(20)
    }
    assert.equal(await draft.child.executeJavaScript('document.documentElement.dataset.odysseyTheme'),'dark')
    const nativeColor = () => draft.child.executeJavaScript(`(() => {
      const probe=document.createElement('div')
      probe.style.color='light-dark(white, black)'
      document.body.append(probe)
      const color=getComputedStyle(probe).color
      probe.remove()
      return color
    })()`)
    assert.equal(await nativeColor(),'rgb(0, 0, 0)')
    await host('document.documentElement.dataset.odysseyTheme="light";true')
    for(let i=0;i<40 && await nativeColor()!=='rgb(255, 255, 255)';i++)await delay(20)
    assert.equal(await nativeColor(),'rgb(255, 255, 255)')
    const nextVersion=await open(firstId,'draft','b')
    assert.equal(nextVersion.origin,draft.origin)
    assert.equal(await read(nextVersion.child),'1')
    await click(nextVersion.control)
  }
  const published=await open(firstId,'published')
  assert.notEqual(draft.origin,published.origin)
  assert.equal(await read(published.child),phase==='write' ? null : '1')
  if(phase==='write')await click(published.control)
  const sibling=await open(secondId,'draft')
  assert.notEqual(sibling.origin,draft.origin)
  assert.equal(await read(sibling.child),null)
  const reopened=await open(firstId,'draft')
  assert.equal(reopened.origin,draft.origin)
  assert.equal(await read(reopened.child),'2')
  if(phase==='reopen') {
    // Chromium storage is separate from the project's SQLite data. Revoking
    // the app must also clear its two origins without touching a sibling.
    const other=await open(secondId,'draft')
    await click(other.control)
    await host('localStorage.setItem("keep","host")')
    await registry.releaseProject('test-account',firstId,session.defaultSession,win.webContents)
    assert.equal(registry.allowsNavigation(draft.origin+'/index.html'),false)
    assert.equal(registry.allowsNavigation(published.origin+'/index.html'),false)
    assert.equal(registry.allowsNavigation(sibling.origin+'/index.html'),true)
    assert.equal(await read((await open(firstId,'draft')).child),null)
    assert.equal(await read((await open(firstId,'published')).child),null)
    assert.equal(await read((await open(secondId,'draft')).child),'1')
    assert.equal(await host('localStorage.getItem("keep")'),'host')
  }
  assert.equal(leakedRequests,0)
  session.defaultSession.flushStorageData()
  await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))
  process.stdout.write('verified '+phase+'\n')
  app.quit()
}
void run().catch(error=>{console.error(error);app.exit(1)})
