import { it, expect } from 'vitest'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

it('manages sessions through the native workspace row menu and archive dialog', async () => {
  const native = (await readFile('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js', 'utf8'))
    .replace('exports.apply = apply;', 'exports.Browser = WorkspaceBrowser; exports.zh = zh; exports.apply = apply;')
  const runtime = await readFile('node_modules/@deepseek-ai/dsh-client-runtime/lib/client.js', 'utf8')
  const probe = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import * as React from 'react'
    import * as jsx from 'react/jsx-runtime'
    import {createRoot} from 'react-dom/client'
    import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
    const modules = {react: React, 'react/jsx-runtime': jsx, '@deepseek-ai/cordis':{Service:class {}}, '@deepseek-ai/dsh-client-ui-primitives': primitives}
    window.__ModuleLoader__ = { load({id,factory}) { modules[id] = factory(name => modules[name] ?? modules[name.replace('/client','')] ?? {}) } }
    for (const source of window.native) new Function(source)()
    const {Browser, zh} = modules['@deepseek-ai/dsh-client-ui-workspace']
    const rows = ['先前归档','新对话示例','以前已删除'].map((title,i)=>({id:'s'+i, title, displayTitle:title, updatedAt:Date.now(), createdAt:Date.now()}))
    const sessions={phase:'ready',ids:rows.map(row=>row.id),byId:Object.fromEntries(rows.map(row=>[row.id,row]))}
    const folder={workspaceId:'one',title:'测试工作区',path:'/test',createdAt:new Date().toISOString(),sessionIds:sessions.ids}
    const view={groupExpansion:{one:true},sessionOrderByAccount:{},sessionUpdatedAtByAccount:{}}
    const actions = new Proxy({}, {get:()=>noop})
    function noop(){}
    function App() {
      const [ws,setWs]=React.useState({phase:'ready',items:[folder],archivedSessionIds:['s0','s2'],deletedSessionIds:['s2']})
      const manage = async (id,action) => {
        if(window.fail)throw Error('session-busy')
        const archivedSessionIds = action==='restore' ? ws.archivedSessionIds.filter(v=>v!==id) : [...new Set([...ws.archivedSessionIds,id])]
        setWs({...ws,archivedSessionIds,deletedSessionIds:action==='delete'?[...ws.deletedSessionIds,id]:ws.deletedSessionIds})
      }
      return React.createElement(Browser,{wide:true,actions,useStore:f=>f(view),useDirectoryFlow:f=>f(false),
        useWorkspaces:f=>f(ws),useSessions:f=>f(sessions),archiveSession:manage,renderSlot:()=>null,
        t:(key,values)=>Object.entries(values??{}).reduce((s,[k,v])=>s.replace('{'+k+'}',String(v)),zh[key]??({cancel:'取消',close:'关闭'})[key]??key)})
    }
    createRoot(document.querySelector('main')).render(React.createElement(App))
  ` }, bundle: true, platform:'browser', write:false, loader:{'.css':'empty'}, define:{'process.env.NODE_ENV':'"production"'} })
  const pw = await import(process.env.SHERLOCK_TEST_PLAYWRIGHT || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js')
  const browser = await pw.chromium.launch({ headless:true, executablePath:process.env.SHERLOCK_TEST_CHROMIUM || '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('http://workspace.test/**', route => route.fulfill({contentType:'text/html',body:'<meta charset=utf-8><main></main>'}))
    await page.goto('http://workspace.test')
    await page.evaluate(source => { window.native = source }, [runtime,native])
    await page.addScriptTag({content:probe.outputFiles[0].text})
    page.setDefaultTimeout(2500)
    const button = name => page.getByRole('button', { name, exact:true })
    const dialog = page.getByRole('dialog')
    const menu = name => page.getByRole('menuitem', {name,exact:true})
    await expect.poll(async () => errors[0] || await button('会话归档').count()).toBe(1)

    await page.getByText('新对话示例',{exact:true}).first().hover()
    await button('会话“新对话示例”的操作').click()
    await menu('归档会话').click()
    await button('查看归档').click()
    expect(await dialog.locator('li strong').allTextContents()).toEqual(['新对话示例','先前归档'])
    const input = dialog.getByRole('searchbox')
    await input.fill('先前')
    expect(await dialog.locator('li').count()).toBe(1)
    await button('恢复').click()
    await page.keyboard.press('Escape')
    await page.getByText('先前归档',{exact:true}).first().hover()
    await button('会话“先前归档”的操作').click()
    await menu('删除会话').click()
    expect(await dialog.innerText()).toContain('删除「先前归档」')
    await button('取消').click()
    await page.getByText('先前归档',{exact:true}).first().hover()
    await button('会话“先前归档”的操作').click()
    await menu('删除会话').click()
    await page.evaluate(()=>{window.fail=true})
    await button('删除会话').click()
    expect(await dialog.getByRole('alert').innerText()).toContain('等待会话')
    await page.evaluate(()=>{window.fail=false})
    await button('删除会话').click()
    await button('会话归档').click()
    await dialog.getByText('新对话示例').waitFor()
    expect(await dialog.locator('li').count()).toBe(1)
    await button('删除').click()
    await button('删除会话').click()
    await dialog.getByText('暂无已归档会话').waitFor()
    expect(errors).toEqual([])
  } finally { await browser.close() }
}, 20000)
