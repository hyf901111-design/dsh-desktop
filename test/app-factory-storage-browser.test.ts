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
