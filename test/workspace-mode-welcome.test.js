import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { stripComposerWorkspaceBar } from '../scripts/lib/patch-figma-final-shell.mjs'

const require = createRequire(import.meta.url)
const { patchSpreadsheetClient, stripSpreadsheetClient } = require('../scripts/lib/spreadsheet-client.mjs')
const { stripTurnModeConversation } = require('../scripts/lib/turn-client-mode.mjs')
const { stripKnowledgeSharedResearch } = require('../scripts/lib/knowledge-shared-research.mjs')
const { stripResidentConversationClient } = require('../scripts/lib/resident-conversation-client.mjs')

it('renders the shared welcome and fills the matching draft, and restores sheet scope after references clear', async () => {
  const installed = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const residentFreeClient = stripResidentConversationClient(installed)
  const client = patchSpreadsheetClient(stripSpreadsheetClient(stripKnowledgeSharedResearch(stripComposerWorkspaceBar(stripTurnModeConversation(residentFreeClient)))))
  const start = client.indexOf('const eworkModeWelcome=')
  const end = client.indexOf('function HomeGuideNativeOriginalConversationRoot(', start)
  const effectEnd = client.indexOf("'Workspace mode composer shortcuts');")
  const effectStart = client.lastIndexOf('ctx.effect(()=>{', effectEnd)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  expect(effectStart).toBeGreaterThan(0)
  expect(effectEnd).toBeGreaterThan(effectStart)
  const output = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import * as react from 'react';
      import {createRoot} from 'react-dom/client';
      ${client.slice(start, end)}
      const draft={draft:'已有草稿',draftRev:1,phase:'plain'}, notes={...draft};
      const makeShell=(data,field='textarea')=>({snapshot:data,insertText(text,span){
        if(span.start<0||span.start>span.end||span.end>data.draft.length||span.draftRev!==data.draftRev)throw Error('Unexpected draft offset');
        data.draft=data.draft.slice(0,span.start)+text+data.draft.slice(span.end);data.draftRev++;document.querySelector(field).value=data.draft;return true;
      }});
      const shell=makeShell(draft),noteShell=makeShell(notes),sessionId='sample';
      let current=sessionId;
      const sessions={list:{getSnapshot:()=>({current})}},inputHub={shell:()=>shell};
      const pending={...draft,draft:'',draftRev:0},rightDraft={...pending};
      const eworkPendingConversation={shell:makeShell(pending)};
      const messagingDraft=makeShell({...pending,draft:'已有 AI 草稿'},'#odyssey-right-workspace-panel textarea');
      const eworkResidentChats={
        active:()=>undefined,
        input:mode=>mode==='messaging' ? messagingDraft : undefined,
        read:(mode,owner,tabId)=>mode==='messaging'&&owner===current&&tabId==='direct:lin' ? {} : undefined
      };
      const eworkRightProjects={getSnapshot:()=>window.rightProjectDraft};
      const eworkActiveInput=(_id,ordinary)=>document.body.dataset.workspaceSurface==='notes'?noteShell:ordinary;
      const ctx={effect:fn=>fn()};
      ${client.slice(effectStart, effectEnd)}'Workspace mode composer shortcuts');
      const root=createRoot(document.querySelector('#mount')),h=react.createElement;
      window.renderMessaging=(thread)=>{
        const panel=document.getElementById('odyssey-right-workspace-panel')??document.querySelector('[data-research-composer-host]');
        panel.id='odyssey-right-workspace-panel';
        const input=panel.querySelector('textarea');
        input.value=messagingDraft.snapshot.draft;
        input.setAttribute('data-pending-conversation-input','');
        delete input.dataset.odysseyFileReferenceSession;
        document.body.dataset.workspaceSurface='messaging';
        document.body.dataset.eworkMessagingAiVisible='true';
        if(thread) document.body.dataset.eworkMessagingConversation=thread;
        else delete document.body.dataset.eworkMessagingConversation;
        root.render(h(EWorkModeWelcome,{mode:'messaging',pending:true}));
      };
      window.openFactory=(kind)=>{
        document.body.dataset.workspaceSurface='app-factory';
        const provisional=kind!=='session';
        current=kind==='pending'?undefined:sessionId;
        window.rightProjectDraft=kind==='project'?{mode:'app-factory',sessionId,pending:{shell:makeShell(rightDraft)}}:undefined;
        const input=document.querySelector('textarea');
        input.toggleAttribute('data-pending-conversation-input',provisional);
        if(provisional)delete input.dataset.odysseyFileReferenceSession;else input.dataset.odysseyFileReferenceSession=sessionId;
        input.value=(kind==='pending'?pending:kind==='project'?rightDraft:draft).draft;
        root.render(h(EWorkFactoryWelcome,{sessionId:current,pending:provisional}));
      };
      let imageState={reference:{scope:'first',enabled:true}};
      const observers=new Set();
      const eworkImageFactory={getSnapshot:()=>imageState,subscribe:fn=>{observers.add(fn);return()=>observers.delete(fn)},
        toggleReference:ref=>{imageState={reference:{...ref,enabled:!ref.enabled}};observers.forEach(fn=>fn())}};
      window.imageScope=layer=>root.render(h('div',{'data-composer-card':'',style:{marginTop:260}},
        h(EWorkImageCanvasContextBadge,{input:{occurrences:layer?[{source:'image-factory-layer'}]:[]}})));
      window.renderMode=(mode,selection)=>{
        document.body.dataset.eworkPresentationSession=mode==='presentation'?sessionId:'';
        document.body.dataset.eworkPresentationReply=selection==='deck'?'editable':'empty';
        document.dispatchEvent(new CustomEvent('sherlock:presentation-reply-target'));
        if(['notes','integrations','scheduled'].includes(mode))document.body.dataset.workspaceSurface=mode;else delete document.body.dataset.workspaceSurface;
        if(mode==='spreadsheet')document.body.dataset.eworkSpreadsheetSession=sessionId;else delete document.body.dataset.eworkSpreadsheetSession;
        document.querySelector('textarea').value=(mode==='notes'?notes:draft).draft;
        root.render(h(react.Fragment,null,
          h(EWorkModeWelcome,{sessionId,mode}),
          ['spreadsheet','presentation'].includes(mode)&&h('div',{'data-composer-card':''},
            h(EWorkSpreadsheetContextBadge,{sessionId,presentation:mode==='presentation',keyboard:shell,input:{occurrences:selection==='inline'?[{source:'spreadsheet-range'}]:[]}}),
            selection==='pending'&&h('span',{className:'ew-sheet-pending-reference'},'Sheet1!A1:B2'))));
      };
    ` },
    bundle: true, write: false, format: 'iife', platform: 'browser'
  })
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH
    ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  const browser = await playwright.chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setContent('<main id="mount" class="sRp_messages"></main><div data-research-composer-host><textarea data-odyssey-file-reference-session="sample"></textarea></div>')
    await page.addStyleTag({ content: await readFile('src/preload/spreadsheet/view.css', 'utf8') })
    await page.addScriptTag({ content: output.outputFiles[0].text })

    await page.evaluate(()=>window.imageScope(false))
    const canvas = page.locator('[data-image-context-anchor] [data-sheet-context-badge]')
    await canvas.waitFor()
    expect(await canvas.textContent()).toBe('参考当前画板内容')
    await canvas.click()
    await page.getByRole('button',{name:'不参考当前画板内容',exact:true}).click()
    await expect.poll(()=>canvas.textContent()).toBe('不参考当前画板内容')
    await page.evaluate(()=>window.imageScope(true))
    await expect.poll(()=>canvas.count()).toBe(0)
    await page.evaluate(()=>window.imageScope(false))
    await expect.poll(()=>canvas.textContent()).toBe('不参考当前画板内容')
    await canvas.click()
    await page.keyboard.press('Escape')
    await expect.poll(()=>canvas.getAttribute('aria-expanded')).toBe('false')
    await canvas.click()
    await page.getByRole('button',{name:'参考当前画板内容',exact:true}).click()
    await expect.poll(()=>canvas.textContent()).toBe('参考当前画板内容')
    await page.evaluate(()=>window.renderMode('presentation'))
    await page.locator('[data-mode-welcome=presentation] button').first().waitFor()
    expect(await page.locator('[data-mode-welcome=presentation] button').count()).toBe(1)
    expect(await page.locator('[data-sheet-context-anchor]').count()).toBe(0)
    await page.evaluate(()=>window.renderMode('presentation','deck'))
    await page.locator('[data-sheet-context-anchor]').waitFor()
    expect(await page.locator('[data-mode-welcome=presentation] button').count()).toBe(3)
    const examples = {
      notes: ['整理会议纪要', '把资料整理成阅读笔记', '润色当前笔记'],
      research: ['搭建行业研究看板', '跟踪公司关键指标', '梳理投资逻辑与风险'],
      integrations: ['创建个人插件','编写一个技能','配置应用或 MCP'],
      scheduled: ['查看今天的任务','检查暂停的任务','安排每日任务'],
      spreadsheet: ['制作消费行业可比估值表', '整理上传的数据并去重', '创建现金流预测模型']
    }
    for (const [mode, labels] of Object.entries(examples)) {
      await page.evaluate(mode => window.renderMode(mode), mode)
      const welcome = page.locator(`[data-mode-welcome="${mode}"]`)
      await welcome.waitFor()
      expect(await welcome.getByRole('button').allTextContents()).toEqual(labels)
      await welcome.getByRole('button', { name: labels[0], exact: true }).click()
      const input = page.getByRole('textbox')
      await expect.poll(() => input.evaluate(node => node === document.activeElement)).toBe(true)
      expect(await input.inputValue()).toContain('已有草稿\n请')
      if(mode==='integrations')expect(await input.inputValue()).toContain('创建个人插件，先问我')
      if(mode==='scheduled')expect(await input.inputValue()).toContain('列出今天还要执行的定时任务')
    }
    const badge = page.locator('[data-sheet-context-badge]')
    expect(await badge.textContent()).toBe('参考当前表格内容')
    await badge.click()
    await page.getByRole('button', { name: '不参考当前表格内容', exact: true }).click()
    expect(await badge.textContent()).toBe('不参考当前表格内容')
    await page.evaluate(() => window.renderMode('spreadsheet', 'pending'))
    await badge.waitFor({ state: 'hidden' })
    await page.evaluate(() => window.renderMode('spreadsheet', 'inline'))
    await expect.poll(() => badge.count()).toBe(0)
    await page.evaluate(() => window.renderMode('spreadsheet'))
    await badge.waitFor()
    expect(await badge.textContent()).toBe('不参考当前表格内容')
    await badge.click()
    await page.getByRole('button', { name: '参考当前表格内容', exact: true }).click()
    expect(await badge.textContent()).toBe('参考当前表格内容')
    const editor = page.getByRole('textbox')
    for (const kind of ['pending', 'project', 'session']) {
      await page.evaluate(value=>window.openFactory(value), kind)
      const welcome = page.locator('[data-mode-welcome="app-factory"]')
      const labels = ['部署 GitHub 项目', '创建打砖块游戏', '根据当前原型生成应用']
      await welcome.waitFor()
      expect(await welcome.getByRole('button').allTextContents()).toEqual(labels)
      const existingText = await editor.inputValue()
      const roll=prompt=>page.evaluate(({kind,prompt})=>window.dispatchEvent(new CustomEvent('sherlock:mode-quick-prompt',{detail:{
        mode:'app-factory',action:'random-inspiration',prompt,sessionId:kind==='pending'?undefined:'sample',pending:kind!=='session'
      }})),{kind,prompt})
      const prefix=existingText+(existingText?'\n':'')
      await roll('请在左侧应用工作区做一个记账本。')
      await expect.poll(()=>editor.inputValue()).toBe(prefix+'请在左侧应用工作区做一个记账本。')
      await roll('请在左侧应用工作区做一个猜色游戏。')
      const withIdea=prefix+'请在左侧应用工作区做一个猜色游戏。'
      await expect.poll(()=>editor.inputValue()).toBe(withIdea)
      await expect.poll(()=>editor.evaluate(node=>node===document.activeElement&&node.selectionStart===node.value.length)).toBe(true)
      await welcome.getByRole('button',{name:labels[0]}).click()
      await expect.poll(()=>editor.inputValue()).toBe(withIdea+'\n请构建并部署下面的 GitHub 项目，在中间工作区预览原项目并验证主要交互。\n')
      await expect.poll(()=>editor.evaluate(node=>node===document.activeElement)).toBe(true)
      await welcome.getByRole('button',{name:labels[1]}).click()
      expect(await editor.inputValue()).toContain('左右方向键移动挡板')
    }
    await page.evaluate(()=>{document.body.dataset.appFactoryAppId='published-app'})
    const published = page.locator('[data-mode-welcome="app-factory-run"]')
    await published.waitFor()
    expect(await published.getByRole('button').allTextContents()).toEqual(['介绍这个应用','查看当前可用操作','带我完成第一步'])
    await published.getByRole('button',{name:'查看当前可用操作'}).click()
    expect(await editor.inputValue()).toContain('有哪些可以操作的控件')
    await page.evaluate(()=>{document.documentElement.dataset.odysseyLocale='en'})
    await published.getByRole('button',{name:'Introduce this app'}).waitFor()
    await page.evaluate(()=>{delete document.body.dataset.appFactoryAppId})
    const factory=page.locator('[data-mode-welcome="app-factory"]')
    await factory.getByRole('button',{name:'Build a brick-breaker game'}).waitFor()
    await page.evaluate(()=>{document.body.setAttribute('data-ds-dark-theme','');document.documentElement.dataset.odysseyTheme='light'})
    expect(await factory.evaluate(el=>getComputedStyle(el).color)).toBe('rgb(38, 40, 44)')
    await page.evaluate(()=>{delete document.body.dataset.dsDarkTheme;document.documentElement.dataset.odysseyTheme='dark'})
    expect(await factory.evaluate(el=>getComputedStyle(el).color)).toBe('rgb(230, 230, 230)')
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyLocale = 'zh'
      window.renderMessaging()
      const center = document.createElement('div')
      center.setAttribute('data-research-composer-host', '')
      center.innerHTML = '<textarea data-pending-conversation-input>中间输入内容</textarea>'
      document.getElementById('odyssey-right-workspace-panel').before(center)
    })
    const messaging = page.locator('[data-mode-welcome=messaging]')
    const aiInput = page.locator('#odyssey-right-workspace-panel textarea')
    const suggestion = messaging.getByRole('button', {name:'总结当前会话',exact:true})
    await suggestion.waitFor()
    expect(await suggestion.isEnabled()).toBe(false)
    await page.evaluate(() => window.renderMessaging('direct:lin'))
    await suggestion.click()
    const prompt = '已有 AI 草稿\n请总结当前聊天会话的主要进展、已确认的决定和未解决的问题。'
    await expect.poll(() => aiInput.inputValue()).toBe(prompt)
    await expect.poll(() => aiInput.evaluate(node => node === document.activeElement)).toBe(true)
    expect(await page.locator('[data-research-composer-host]:not(#odyssey-right-workspace-panel) textarea').inputValue()).toBe('中间输入内容')
    await page.evaluate(() => { document.body.dataset.eworkMessagingConversation = 'group:other' })
    await messaging.getByRole('button', {name:'起草一条回复',exact:true}).click()
    expect(await aiInput.inputValue()).toBe(prompt)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 20000)
