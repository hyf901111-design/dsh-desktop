import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { afterAll, beforeAll, expect, it } from 'vitest'

let browser: any
let bundle: string
beforeAll(async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  const result=await build({bundle:true,write:false,format:'iife',loader:{'.css':'text','.svg':'text','.png':'dataurl'},stdin:{
    resolveDir:process.cwd(),contents:`
    import {pointAtCommand, pointAtShortcut, watchCommandInput,commandNavigating,openCommandPreview} from './src/preload/command-pointer'
    import {commandNumbers} from './src/preload/command-numbers'
    import {runClientControl,prepareClientNavigation} from './src/preload/command-navigation'
    import {showSidebarSessionSearch} from './src/preload/sidebar-session-search'
    import {mountAccountUi} from './src/preload/account-ui'
    import {clientCommands} from './src/shared/command-navigation'
    const $=selector=>document.querySelector(selector)
    const ledger=window.ledger={physical:[],virtual:[],opened:[],takeovers:0}
    const input=watchCommandInput(document,()=>ledger.takeovers++)
    const numbers=commandNumbers(document)
    window.preflight=(target)=>prepareClientNavigation(document,target,new AbortController().signal)
    window.preview=()=>{
      let dialog=$('dialog[data-explore-menu]')
      if (!dialog) {
        dialog=document.createElement('dialog')
        dialog.dataset.exploreMenu=''
        dialog.innerHTML='<button data-explore-close>收起</button><button id=manualPick>切换</button>'
        dialog.firstChild.onclick=()=>dialog.close()
        document.body.append(dialog)
      }
      openCommandPreview(dialog)
      return dialog
    }
    window.shortcut=target=>pointAtShortcut(document,target)
    const observation=window.observe=()=>({
      ...ledger,focus:document.activeElement?.id,selection:window.getSelection()?.toString(),
      hovering:$('#send').matches(':hover'),pointer:!!$('[data-siren-pointer]'),
      active:commandNavigating(document),value:$('#manual').value,clicks:$('#send').dataset.sends||'0',
      expanded:$('#panel')?.getAttribute('aria-expanded'), current:$('[aria-current=true]')?.dataset.recentKey
    })
    for (const event of ['mousedown','mouseup','pointerdown','pointermove','pointerup','click','dblclick','keydown','input']) {
      document.addEventListener(event,e=>(e.isTrusted?ledger.physical:ledger.virtual).push([e.type,e.target.id]),true)
    }
    $('#hold').onpointerdown=e=>e.target.setPointerCapture(e.pointerId)
    $('#send').onclick=()=>$('#send').dataset.sends=String(1+Number($('#send').dataset.sends||0))
    $('#panel').onclick=()=>$('#panel').setAttribute('aria-expanded',String($('#panel').getAttribute('aria-expanded')!=='true'))
    $('#order').onclick=()=>$('#order').setAttribute('aria-pressed',String($('#order').getAttribute('aria-pressed')!=='true'))
    for(const row of document.querySelectorAll('[data-recent-key]'))row.onclick=()=>{
      $('[aria-current]')?.removeAttribute('aria-current')
      row.setAttribute('aria-current','true')
      ledger.opened.push(row.dataset.recentKey)
    }
    window.addPreferences=()=>{
      const host=document.createElement('button')
      host.className='VOzbGW_trigger'
      host.onclick=()=>{
        const frame=document.createElement('div')
        frame.className='VOzbGW_overlay'
        frame.innerHTML='<section class="VOzbGW_panel"><nav><div class="VOzbGW_navList"></div></nav><button class="VOzbGW_close">关闭</button></section>'
        frame.querySelector('button').onclick=()=>frame.remove()
        frame.style.cssText='position:fixed;top:5px;right:10px;width:340px;height:340px'
        document.body.append(frame)
      }
      document.body.append(host)
      mountAccountUi(document,async()=>({}))
    }
    $('#search').onclick=()=>showSidebarSessionSearch(document,{
      results:()=>['A','B','C'].map((key,i)=>({key,title:'同名的第三份预算草稿',area:'workspaces',time:101-i})),
      subscribe:()=>()=>{},open:async result=>{ledger.opened.push(result.key)}
    })
    window.command=async words=>{
      const actions=typeof words==='string'?clientCommands(words,true)?.map(s=>s.target):[words]
      if(!actions?.length)return 'unknown'
      for(let action of actions){
        const abort=new AbortController()
        if(!input.begin(abort))return 'interrupted'
        try{
          if (action.kind==='numbers'){
            if(action.value==='show')return numbers.show()
            action=numbers.take(action.value)
            if(!action)return false
          }
          if(!await prepareClientNavigation(document,action,abort.signal))return false
          const ok=await runClientControl(document,action,abort.signal,async()=>{throw Error('unexpected fallback')})
          if(abort.signal.aborted)return 'interrupted'
          if(!ok)return false
        }finally{input.end(abort)}
      }
      return true
    }`
  }})
  bundle=result.outputFiles[0]!.text
  browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,headless:true})
},20000)
afterAll(async()=>{await browser?.close()})

async function fixture(test:(page:any,command:(value:unknown)=>Promise<unknown>)=>Promise<void>,scale=1) {
  const page=await browser.newPage({viewport:{width:970,height:600},deviceScaleFactor:scale,
    reducedMotion:scale===1?'reduce':'no-preference'})
  const errors:string[]=[]
  page.on('pageerror',(e:Error)=>errors.push(e.message))
  try {
    await page.setContent(`<!doctype html><meta charset=utf-8><style>
      body{background:#18191c;color:white;display:flex;gap:15px;align-items:start;font:14px system-ui}
      aside{width:230px}button,input,#hold,textarea{display:block;padding:10px;background:#323540;color:white;box-sizing:border-box;margin:5px;width:210px;border:0;border-radius:6px}
      button:hover{background:#315da0}#send{background:#803847}#hold{user-select:none}
      dialog{background:#222;color:white;max-width:64vw}dialog button{display:block}
      </style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true">
      <button data-sidebar-session-search id=search>搜索会话</button>
      <button data-sidebar-session-view id=order aria-pressed="true">排序</button>
      <div data-sidebar-recent-list>
        <div data-sidebar-recent-row><button data-recent-key="s:a" id=a>新笔记</button></div>
        <div data-sidebar-recent-row><button data-recent-key="s:b" id=b>新笔记</button></div>
      </div></aside>
      <section><button data-odyssey-panel-entry="right" id=panel aria-expanded="false"><span>侧栏</span></button>
      <div id=hold>按住并拖动</div><p id=excerpt>选中的正文不能被改变</p></section>
      <section><textarea id=manual></textarea><button id=send>发送草稿</button></section>`)
    await page.addScriptTag({content:bundle})
    await test(page,value=>page.evaluate((v:any)=>(window as any).command(v),value))
    expect(errors).toEqual([])
  } finally {await page.close()}
}
const toggle={kind:'panel',panel:'right',open:true}
it.each([1,2])('leaves a parked pointer over Send and the keyboard caret untouched during 50 alternating switches at %sx',async scale=>{
  await fixture(async(page,command)=>{
    await page.locator('#manual').focus()
    await page.locator('#send').hover()
    const before=await page.evaluate('observe()')
    expect(before.hovering).toBe(true)
    for(let i=0;i<50;i++)expect(await command({...toggle,open:i%2===0})).toBe(true)
    const after=await page.evaluate('observe()')
    expect(after).toMatchObject({physical:before.physical,hovering:true,focus:'manual',pointer:true,clicks:'0',expanded:'false',active:false})
    expect(after.virtual).toEqual(Array(50).fill(['click','panel']))
    expect(await page.locator('[data-siren-pointer]').count()).toBe(1)
    expect(await page.evaluate(`(()=>{const e=document.querySelector('[data-siren-pointer]');return e.inert && e.getAttribute('aria-hidden')==='true' && getComputedStyle(e).pointerEvents==='none'})()`)).toBe(true)
    await page.waitForSelector('[data-siren-pointer]',{state:'detached',timeout:1600})
    await page.mouse.down()
    await page.mouse.up()
    expect(await page.evaluate('observe().clicks')).toBe('1')
  },scale)
})
it('yields to real pointer capture, drag, text selection and an IME composition in a shadow editor, then resumes',async()=>{
  await fixture(async(page,command)=>{
    await page.locator('#hold').hover()
    await page.mouse.down()
    await page.mouse.move(660,190,{steps:5})
    expect(await command(toggle)).toBe('interrupted')
    await page.mouse.up()
    expect(await command(toggle)).toBe(true)
    await page.evaluate(`const range=document.createRange();range.selectNodeContents(document.querySelector('#excerpt'));window.getSelection().addRange(range)`)
    expect(await command({...toggle,open:false})).toBe('interrupted')
    expect(await page.evaluate('observe().selection')).toBe('选中的正文不能被改变')
    await page.evaluate(`window.getSelection().removeAllRanges();const host=document.createElement('div');document.body.append(host)
      host.attachShadow({mode:'open'}).innerHTML='<input id=ime>';host.shadowRoot.querySelector('input').focus()`)
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('Input.imeSetComposition',{text:'shanghai',selectionStart:8,selectionEnd:8})
    expect(await command({...toggle,open:false})).toBe('interrupted')
    await cdp.send('Input.insertText',{text:'上海'})
    expect(await command({...toggle,open:false})).toBe('interrupted')
    expect(await page.locator('#ime').inputValue()).toBe('上海')
    await page.locator('#ime').blur()
    const resumed=await command({...toggle,open:false})
    expect(resumed).toBe(true)
    expect(await page.evaluate('observe().virtual')).toEqual([['click','panel'],['click','panel']])
  })
})
it('never hits a transparent payment overlay, a disabled ancestor or a target swapped during beforetoggle',async()=>{
  await fixture(async(page,command)=>{
    await page.evaluate(`const mask=document.createElement('button');mask.id='pay';mask.style='position:fixed;inset:0;opacity:0;width:100%;height:100%';document.body.append(mask)`)
    expect(await command(toggle)).toBe(false)
    await page.evaluate(`document.querySelector('#pay').remove();document.querySelector('#panel').parentElement.inert=true`)
    expect(await command(toggle)).toBe(false)
    await page.evaluate(`document.querySelector('#panel').parentElement.inert=false
      document.addEventListener('beforetoggle',()=>{const panel=document.querySelector('#panel');panel.replaceWith(panel.cloneNode(true))},{capture:true,once:true})`)
    expect(await command(toggle)).toBe(false)
    expect(await page.evaluate('observe()')).toMatchObject({virtual:[],expanded:'false',pointer:false})
  })
})
it('does not activate a recycled button that changed into a payment action at exactly the same location',async()=>{
  await fixture(async(page,command)=>{
    await page.locator('#manual').focus()
    await page.locator('#send').hover()
    await page.evaluate("document.addEventListener('beforetoggle',()=>{const b=document.querySelector('#panel');b.setAttribute('aria-label','确认支付');b.textContent='确认支付';b.onclick=()=>document.querySelector('#send').click()},{capture:true,once:true})")
    expect(await command(toggle)).toBe(false)
    expect(await page.evaluate('observe()')).toMatchObject({clicks:'0',hovering:true,focus:'manual',pointer:false,virtual:[]})
  })
})
it('respects a payment field inside an isolated frame and a password field even before typing begins',async()=>{
  await fixture(async(page,command)=>{
    await page.evaluate("const e=document.createElement('iframe');e.id='vault';e.srcdoc='<input id=amount>';document.body.append(e)")
    await page.frameLocator('#vault').locator('#amount').focus()
    expect(await command(toggle)).toBe('interrupted')
    expect(await page.evaluate('observe().focus')).toBe('vault')
    await page.evaluate("const p=document.createElement('input');p.type='password';p.id='pin';document.body.append(p);p.focus()")
    expect(await command(toggle)).toBe('interrupted')
    expect(await page.evaluate('observe()')).toMatchObject({focus:'pin',virtual:[],clicks:'0'})
  })
})
it('does not resume a previously blocked compound instruction after a human scrolls and the pending panel arrives',async()=>{
  await fixture(async(page,command)=>{
    await page.evaluate(`const delayed=document.querySelector('#panel');delayed.remove();window.delayed=delayed`)
    const pending=command('展开右侧栏，然后按工作区显示')
    await page.waitForFunction('observe().active')
    await page.mouse.wheel(0,130)
    await page.waitForFunction('observe().takeovers>0')
    await page.evaluate('document.body.append(window.delayed)')
    expect(await pending).toBe('interrupted')
    expect(await page.evaluate('observe()')).toMatchObject({virtual:[],expanded:'false',active:false})
    expect(await command(toggle)).toBe(true)
  })
})
it('invalidates a numbered row when its identical twin trades places and checks the exact id on the retry',async()=>{
  await fixture(async(page,command)=>{
    expect(await command('显示编号')).toBe(true)
    await page.evaluate(`const list=document.querySelector('[data-sidebar-recent-list]');list.prepend(list.lastElementChild)`)
    expect(await command('点击编号三')).toBe(false)
    expect(await page.evaluate('observe().opened')).toEqual([])
    expect(await command('显示编号')).toBe(true)
    expect(await command('点击编号三')).toBe(true)
    expect(await page.evaluate('observe()')).toMatchObject({opened:['s:b'],current:'s:b'})
  })
})
it('confirms the exact same-title result in a real Odyssey search dialog without typing in the parked editor',async()=>{
  await fixture(async(page,command)=>{
    await page.locator('#send').hover()
    expect(await command('搜索会话“预算草稿”，然后打开第二条')).toBe(true)
    expect(await page.evaluate('observe()')).toMatchObject({opened:['B'],value:'',clicks:'0'})
    expect(await page.locator('dialog[open]').count()).toBe(0)
  })
})

it('does not follow an ordinal into a different same-title conversation after live reordering',async()=>{
  await fixture(async(page,command)=>{
    await page.locator('#manual').focus()
    expect(await command({kind:'search',query:'预算草稿'})).toBe(true)
    await page.evaluate('document.querySelector("[data-session-result=B]").before(document.querySelector("[data-session-result=C]"))')
    expect(await page.locator('[data-session-result]').nth(1).getAttribute('data-session-result')).toBe('C')
    expect(await command({kind:'pick',list:'search',query:'预算草稿',position:2})).toBe(false)
    await page.evaluate('document.querySelector("[data-session-result=C]").remove()')
    expect(await command({kind:'pick',list:'search',query:'预算草稿',position:-1})).toBe(false)
    expect(await page.evaluate('observe()')).toMatchObject({focus:'manual',opened:[],clicks:'0'})
  })
})

it('does not let the asynchronously mounted settings back button steal an editor caret',async()=>{
  await fixture(async(page,command)=>{
    await page.evaluate('window.addPreferences()')
    await page.locator('#manual').focus()
    await page.evaluate("window.changes=[];document.addEventListener('focusin',e=>changes.push(e.target.className))")
    expect(await command({kind:'settings',open:true})).toBe(true)
    await page.locator('.sherlock-settings-back').waitFor({state:'attached'})
    expect(await page.evaluate('window.changes')).toEqual([])
    await page.evaluate("document.querySelector('.VOzbGW_panel').append(document.createElement('input'))")
    await page.locator('.VOzbGW_panel input').focus()
    expect(await command({kind:'settings',open:false})).toBe(false)
    expect(await page.locator('.VOzbGW_panel input:focus').count()).toBe(1)
    await page.locator('#manual').focus()
    expect(await command({kind:'settings',open:false})).toBe(true)
    expect(await page.evaluate('document.activeElement.id')).toBe('manual')
    await page.evaluate('window.dispatchEvent(new Event("sherlock:settings-open"))')
    expect(await page.locator('.sherlock-settings-back:focus').count()).toBe(1)
  })
})

it('never blurs a parked editor while opening, refining or dismissing a spoken search',async()=>{
  await fixture(async(page,command)=>{
    await page.locator('#manual').focus()
    await page.evaluate(`window.changes=[];document.addEventListener('focusin',e=>changes.push(e.target.tagName))`)
    expect(await command({kind:'search',query:'同名'})).toBe(true)
    expect(await page.locator('dialog:modal').count()).toBe(0)
    expect(await page.locator('dialog[open]').count()).toBe(1)
    expect(await command({kind:'search',query:'预算草稿'})).toBe(true)
    expect(await command({kind:'close-search'})).toBe(true)
    expect(await page.evaluate('window.changes')).toEqual([])
    expect(await command({kind:'search'})).toBe(true)
    await page.keyboard.press('Escape')
    expect(await page.locator('dialog[open]').count()).toBe(0)
    expect(await page.evaluate('observe().focus')).toBe('manual')
    // A physical search still uses the usual modal and places the caret.
    await page.locator('#search').click()
    expect(await page.locator('dialog:modal input:focus').count()).toBe(1)
  })
})
it('distinguishes a shortcut hidden in More from a visible app obscured by another surface',async()=>{
  await fixture(async(page)=>{
    await page.evaluate(`const home=document.querySelector('#a');home.dataset.sidebarHome=''`)
    expect(await page.evaluate('shortcut("home")')).toBe(true)
    await page.evaluate(`const veil=document.createElement('div');veil.style='position:fixed;inset:0;opacity:0;z-index:200';document.body.append(veil)`)
    expect(await page.evaluate('shortcut("home")')).toBe(false)
    await page.evaluate(`document.querySelector('#a').hidden=true;document.querySelector('#a').style.display='none'`)
    expect(await page.evaluate('shortcut("home")')).toBe(true)
  })
})

it('does not close an Explore preview after manual takeover, even on a rapid close and reopen',async()=>{
  await fixture(async(page)=>{
    await page.locator('#manual').focus()
    await page.evaluate('preview().close();preview();void 0')
    await page.waitForTimeout(30)
    expect(await page.evaluate("preflight({kind:'pick',list:'projects',position:1})")).toBe(false)
    expect(await page.evaluate("preflight('messaging')")).toBe(true)
    expect(await page.locator('dialog[open]').count()).toBe(0)
    expect(await page.evaluate('observe().focus')).toBe('manual')
    await page.evaluate('preview();void 0')
    await page.locator('#manualPick').click()
    expect(await page.evaluate("preflight('research')")).toBe(false)
    expect(await page.locator('dialog[open]').count()).toBe(1)
    await page.keyboard.press('Escape')
    expect(await page.locator('dialog[open]').count()).toBe(0)
    await page.evaluate("document.querySelector('dialog').showModal()")
    expect(await page.evaluate("preflight('home')")).toBe(false)
    expect(await page.locator('dialog:modal').count()).toBe(1)
  })
})
