import {build} from 'esbuild'
import {pathToFileURL} from 'node:url'
import {expect,it} from 'vitest'

it('persists scoped app data through actual sandbox clicks and reopens, merges concurrent keys and drops foreign or retired frame writes',async()=>{
  const module=await import(/* @vite-ignore */pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH||'/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href)
  const browser=await (module.default??module).chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
  try {
    const page=await browser.newPage()
    await page.route('https://factory.test/',(route:any)=>route.fulfill({contentType:'text/html',body:'<div id="left"></div><div id="right"></div>'}))
    await page.goto('https://factory.test/')
    const js=await build({entryPoints:['src/preload/app-factory/runtime.ts'],bundle:true,format:'iife',globalName:'factoryApi',loader:{'.css':'text'},write:false})
    await page.addScriptTag({content:js.outputFiles[0]!.text})
    await page.evaluate(()=>{
      const host=window as any, records=new Map<string,Record<string,string>>(),frames=new Map()
      host.records=records
      host.openApp=(slot:string,scope:string)=>{
        frames.get(slot)?.dispose()
        const preview=host.factoryApi.mountAppFactoryPreview(document.getElementById(slot),`<button>保存</button><output></output><script>
          const list=JSON.parse(localStorage.getItem('tasks')||'[]')
          const output=document.querySelector('output')
          output.textContent=list.join(', ')
          document.querySelector('button').onclick=()=>{list.push('买菜');localStorage.setItem('tasks',JSON.stringify(list));output.textContent=list.join(', ')}
        <\/script>`, {initial:records.get(scope)??{},apply:(delta:unknown)=>records.set(scope,host.factoryApi.applyAppFactoryStorageChange(records.get(scope)??{},delta))})
        frames.set(slot,preview)
      }
      host.openApp('left','accountA/todo')
    })
    const left=page.frameLocator('#left iframe'),right=page.frameLocator('#right iframe')
    await left.getByRole('button').click()
    await page.waitForFunction(()=>(window as any).records.get('accountA/todo')?.tasks==='["买菜"]')
    await page.evaluate(()=>{(window as any).retired=document.querySelector('iframe')!.contentWindow;(window as any).openApp('left','accountB/todo')})
    expect(await left.locator('output').textContent()).toBe('')
    await page.evaluate(()=>(window as any).openApp('left','accountA/expenses'))
    expect(await left.locator('output').textContent()).toBe('')
    await page.evaluate(()=>{(window as any).openApp('left','accountA/todo');(window as any).openApp('right','accountA/todo')})
    expect(await left.locator('output').textContent()).toBe('买菜')
    expect(await right.locator('output').textContent()).toBe('买菜')
    const nonce=await page.locator('#left iframe').evaluate((f:any)=>f.srcdoc.match(/,"([a-f0-9-]{36})",function/u)?.[1])
    expect(nonce).toBeTruthy()
    await right.locator('body').evaluate((_el:any,token:string)=>{
      parent.postMessage({channel:'odyssey:app-storage',nonce:token,revision:1,delta:{op:'clear'}},'*')
      localStorage.setItem('right','R')
    },nonce)
    await left.locator('body').evaluate(()=>{localStorage.left='L';localStorage.setItem('__proto__','literal');localStorage.setItem('markup','</script><script>window.injection=true</script>')})
    await page.waitForFunction(()=>{const state=(window as any).records.get('accountA/todo');return state?.left==='L'&&state?.right==='R'&&state?.markup})
    await page.evaluate((token:string)=>{
      const win=window as any
      window.dispatchEvent(new MessageEvent('message',{source:win.retired,origin:'null',data:{channel:'odyssey:app-storage',nonce:token,revision:4,delta:{op:'clear'}}}))
      win.openApp('left','accountA/todo')
    },nonce)
    expect(await left.locator('body').evaluate(()=>{
      let quota='',session='',parentAccess=''
      try{localStorage.setItem('tooLarge','x'.repeat(262145))}catch(e){quota=(e as Error).name}
      try{sessionStorage.getItem('tasks')}catch(e){session=(e as Error).name}
      try{parent.document.getElementById('right')}catch(e){parentAccess=(e as Error).name}
      return {left:localStorage.left,right:localStorage.right,tasks:localStorage.getItem('tasks'),literal:localStorage.getItem('__proto__'),markup:localStorage.getItem('markup'),quota,session,parentAccess,executed:(window as any).injection===true}
    })).toEqual({left:'L',right:'R',tasks:'["买菜"]',literal:'literal',markup:'</script><script>window.injection=true</script>',quota:'QuotaExceededError',session:'SecurityError',parentAccess:'SecurityError',executed:false})
    await left.locator('body').evaluate(()=>{localStorage.clear()})
    await page.waitForFunction(()=>Object.keys((window as any).records.get('accountA/todo')).length===0)
  }finally{await browser.close()}
},30000)

it('shares committed Web Storage changes only between published views of the same app and account',async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page=await browser.newPage()
    page.setDefaultTimeout(4000)
    await page.route('https://storage.test/',(r:any)=>r.fulfill({contentType:'text/html',body:'<main></main>'}))
    await page.goto('https://storage.test/')
    const js=await build({entryPoints:['src/preload/app-factory/runtime.ts'],bundle:true,format:'iife',globalName:'factoryApi',loader:{'.css':'text'},write:false})
    await page.addScriptTag({content:js.outputFiles[0]!.text})
    await page.evaluate(()=>{
      const host=window as any
      host.writes=[]
      host.views={}
      host.open=(slot:string,owner='a',projectId='timer',scope='published')=>{
        const root=document.createElement('section')
        root.id=slot
        document.body.append(root)
        const html='<output>0</output><script>window.eventsSeen=[];addEventListener("storage",e=>{eventsSeen.push([e.key,e.oldValue,e.newValue,e.storageArea===localStorage]);document.querySelector("output").textContent=localStorage.getItem("count")||"0"})<\/script>'
        host.views[slot]=host.factoryApi.mountAppFactoryPreview(root,html,{initial:{},async apply(change:any){
          host.writes.push([slot,change.op])
          if(change.value==='fail'||change.key==='large')throw Error('not persisted')
          if(change.value==='wait')await new Promise<void>(resolve=>{host.commit=resolve})
        }},{owner,projectId,scope})
      }
      host.open('center')
      host.open('panel')
      host.open('draft','a','timer','draft')
      host.open('unrelated','a','different')
      host.open('other','other-user')
    })
    const frame=(id:string)=>page.frameLocator('#'+id+' iframe').locator('output')
    const seen=(id:string)=>frame(id).evaluate(()=>(window as any).eventsSeen)
    for(const name of ['center','panel','draft','unrelated','other'])await frame(name).waitFor()
    await frame('center').evaluate(()=>localStorage.setItem('count','1'))
    await expect.poll(()=>frame('panel').textContent(),{timeout:2400}).toBe('1')
    expect(await seen('panel')).toEqual([['count',null,'1',true]])
    expect(await seen('center')).toEqual([])
    await frame('panel').evaluate(()=>localStorage.setItem('count','2'))
    await expect.poll(()=>frame('center').textContent()).toBe('2')
    await frame('panel').evaluate(()=>localStorage.removeItem('count'))
    await expect.poll(()=>frame('center').textContent()).toBe('0')
    await frame('panel').evaluate(()=>{localStorage.setItem('literal','data');localStorage.clear()})
    await expect.poll(()=>seen('center')).toEqual([
      ['count','1','2',true],['count','2',null,true],['literal',null,'data',true],[null,null,null,true]
    ])
    await frame('panel').evaluate(()=>localStorage.setItem('count','wait'))
    await page.waitForFunction(()=>typeof (window as any).commit==='function')
    expect(await frame('center').textContent()).toBe('0')
    await frame('center').evaluate(()=>localStorage.setItem('count','concurrent'))
    await page.waitForFunction(()=>(window as any).writes.length===7)
    expect(await frame('panel').evaluate(()=>localStorage.count)).toBe('wait')
    await page.evaluate(()=>(window as any).commit())
    await expect.poll(()=>frame('center').textContent()).toBe('wait')
    await frame('panel').evaluate(()=>{localStorage.setItem('count','fail');localStorage.setItem('marker','ok')})
    await expect.poll(()=>frame('center').evaluate(()=>localStorage.getItem('marker'))).toBe('ok')
    expect(await frame('center').textContent()).toBe('wait')
    for(const name of ['other','unrelated','draft'])expect(await seen(name)).toEqual([])
    expect(await page.evaluate(()=>(window as any).writes.length)).toBe(9)
    // A rolled-back value must not eat the quota or block future revision numbers.
    await frame('panel').evaluate(()=>localStorage.setItem('large','x'.repeat(262100)))
    await expect.poll(()=>frame('panel').evaluate(()=>localStorage.getItem('large')===null)).toBe(true)
    await frame('panel').evaluate(()=>localStorage.setItem('small','v'.repeat(50)))
    await expect.poll(()=>frame('center').evaluate(()=>localStorage.getItem('small')?.length),{timeout:2000}).toBe(50)
    await page.evaluate(()=>(window as any).views.panel.dispose())
    await frame('center').evaluate(()=>localStorage.setItem('count','3'))
    await page.waitForFunction(()=>(window as any).writes.length===12)
    expect(await seen('other')).toEqual([])
  } finally {await browser.close()}
},30000)
