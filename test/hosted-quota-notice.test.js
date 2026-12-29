import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import * as react from 'react'
import * as jsx from 'react/jsx-runtime'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { patchHostedQuotaNotice } from '../scripts/lib/hosted-quota-notice.mjs'
import { patchConversationFailureCopy, patchBlockedGoalResume } from '../scripts/lib/conversation-failure-copy.mjs'
import { installHostedRecoveryModel } from '../scripts/lib/figma-model-menu.mjs'

it('upgrades the installed retry details and localizes only known hosted gateway failures', async () => {
  const installed = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const previousSeat = 'function TurnErrorNodeView({ node, t }) {\n\t\t\treturn (0, react_jsx_runtime.jsx)(TurnErrorItem, {\n\t\t\t\tnode: node.data,\n\t\t\t\tt\n\t\t\t});'
  const previous = installed.replace(/function TurnErrorNodeView\(\{ node, t, useSession \}\) \{[\s\S]*?node: node\.data, delivery,[\s\S]*?\}\);/u, previousSeat)
  const v12 = previous.replace(/odyssey-conversation-failure-copy:v(?:11|12|13|14)/u, 'odyssey-conversation-failure-copy:v12')
  const v11 = v12.replace('odyssey-conversation-failure-copy:v12','odyssey-conversation-failure-copy:v11')
    .replace('}), hostedRetryFailureMessage(node.failure)] })]', '}), node.failure.message] })]')
  const source = patchConversationFailureCopy(v12)
  expect(patchConversationFailureCopy(v11)).toBe(source)
  expect(patchConversationFailureCopy(source)).toBe(source)
  expect(source.split('function hostedRetryFailureMessage(')).toHaveLength(2)
  const retry = source.slice(source.indexOf('function retrySeconds('), source.indexOf('function TurnErrorItem('))
  const dom = new JSDOM('<html><body><div id="app"></div></body></html>')
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const Retry = new Function('react','react_jsx_runtime','MessageItem_module_css_default', retry + '\nreturn ModelRetryItem;')(react,jsx,{})
  const app = document.getElementById('app'), root = createRoot(app)
  const id = '6f726aa1-cf30-4689-98f7-4e218b95bde4'
  const body = (code, requestId) => JSON.stringify({error:{code,message:'diagnostic text',requestId}})
  const render = async (locale, failure) => {
    document.documentElement.dataset.odysseyLocale = locale
    const node = {seq:12, mode:'normal', retryState:'started', retry:2, maxRetries:5, delayMs:500, failure}
    await react.act(() => root.render(jsx.jsx(Retry,{node,active:false,t:(key,vars)=>key==='message.retry.status' ? vars.retry+'/'+vars.maximum : key})))
    const details = app.querySelector('details')
    expect(details.querySelector('summary').textContent).toBe('2/5')
    expect(details.textContent).toContain('500ms')
    return details.querySelector('div > div:last-child').textContent.replace('message.retry.failure','')
  }
  try {
    const sdkFailure = {code:'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT',
      message:'502: '+JSON.stringify({code:'HOSTED_AI_UPSTREAM',message:'方舟暂时未能完成请求。',requestId:id})}
    expect(await render('zh',sdkFailure)).toBe('模型服务未能及时开始响应。 请求编号 '+id)
    expect(await render('en',sdkFailure)).toBe('The model service did not start responding in time. Request ID '+id)
    const historical = {code:'SERVER',message:'502 '+body('HOSTED_AI_UPSTREAM',id)}
    expect(await render('zh',historical)).toBe('模型服务暂时未能完成请求。 请求编号 '+id)
    expect(await render('en',historical)).toBe('The model service could not complete this request. Request ID '+id)
    expect(await render('zh',{...historical,code:'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT'})).toContain('未能及时开始响应')
    expect(await render('zh',{code:'RATE_LIMIT',message:'429 '+body('HOSTED_AI_UPSTREAM')})).toBe('模型服务当前繁忙。')
    expect(await render('en',{code:'TIMEOUT',message:'HTTP 504 '+body('HOSTED_AI_UPSTREAM_TIMEOUT','https://example.test/?token=private')}))
      .toBe('The model service did not start responding in time.')
    expect(await render('en',{code:'TRANSPORT',message:body('HOSTED_AI_STREAM_INTERRUPTED')})).toBe('The connection stopped before the response was complete.')
    for (const message of ['Connection reset','502 '+body('OTHER_PROVIDER_FAILURE',id),
      '502: {"code":"THIRD_PARTY","message":"HOSTED_AI_UPSTREAM"}',
      '502: {"code":"HOSTED_AI_UPSTREAM","extra":"not a gateway diagnostic"}',
      '502: {"code":"HOSTED_AI_UPSTREAM","message":{"nested":"not a string"}}',
      '502 {"error":{"code":"OTHER","message":"HOSTED_AI_UPSTREAM"}}','502 {"error":"HOSTED_AI_UPSTREAM"}','502 {"error":{"code":"HOSTED_AI_UPSTREAM"}']) {
      expect(await render('zh',{code:'SERVER',message})).toBe(message)
    }
  } finally {
    await react.act(() => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  }
})

it('shows the latest quota failure and reset above the composer and clears it on dismissal or a new turn', async () => {
  const installed = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const patched = patchHostedQuotaNotice(installed)
  expect(patchHostedQuotaNotice(patched)).toBe(patched)
  const start = patched.indexOf('function HostedQuotaNotice(')
  const end = patched.indexOf('function ComposerSurface(', start)
  const Notice = new Function('react', 'react_jsx_runtime', patched.slice(start, end) + '\nreturn HostedQuotaNotice;')(react, jsx)
  const dom = new JSDOM('<html data-odyssey-hosted-account><body><div id="app"></div></body></html>')
  for (const name of ['window', 'document', 'Event', 'CustomEvent']) {
    vi.stubGlobal(name, name === 'window' ? dom.window : dom.window[name])
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.getElementById('app'), root = createRoot(host)
  const resetAt = Math.floor(Date.now() / 1000) + 3600
  const quota = { fiveHour: { remaining: 0, reserved: 120, resetAt }, monthResetAt: resetAt + 86400 }
  const refresh = () => window.dispatchEvent(new CustomEvent('sherlock:ai-quota-state', { detail: { accountId: 'tester', quota } }))
  window.addEventListener('sherlock:ai-quota-request', refresh)
  const session = (code, key, newer = false) => ({
    sessionId: 'test', running: false, chat: {
      order: newer ? [key, 'new-user'] : [key],
      nodes: new Map([[key, { kind: 'turn-error', key, data: { code } }], ['new-user', { kind: 'user' }]])
    }
  })
  const render = snapshot => react.act(() => root.render(jsx.jsx(Notice, { session: snapshot })))
  try {
    await render(session('AI_QUOTA_FIVE_HOUR', 'first'))
    expect(host.querySelector('[role=status]')?.textContent).toMatch(/5 小时额度已用完.*重置.*可用量可能提前回升/)
    const open = vi.fn()
    window.addEventListener('sherlock:explore-open', open)
    host.querySelector('button').click()
    expect(open.mock.calls[0][0].detail).toEqual({ tab: 'usage' })
    await react.act(() => host.querySelector('[aria-label="关闭额度提示"]').click())
    expect(host.textContent).toBe('')
    await render(session('AI_QUOTA_MONTH', 'second'))
    expect(host.querySelector('[role=status]')?.textContent).toMatch(/本月额度不足.*重置/)
    await render(session('AI_QUOTA_MONTH', 'second', true))
    expect(host.textContent).toBe('')
  } finally {
    await react.act(() => root.unmount())
    vi.unstubAllGlobals()
    dom.window.close()
  }
})

it('shows turn interruptions in normal reply prose without leaking runtime exception details', async () => {
  const installed = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const patch = source => patchConversationFailureCopy(patchHostedQuotaNotice(source))
  const patched = patch(installed)
  expect(patch(patched)).toBe(patched)
  const start = patched.indexOf('function TurnErrorItem(')
  const end = patched.indexOf('/** Persistent, turn-positioned notice', start)
  const Failure = new Function('react_jsx_runtime', patched.slice(start, end) + '\nreturn TurnErrorItem;')(jsx)
  const dom = new JSDOM('<html><body><div id="app"></div></body></html>', {url:'http://localhost/'})
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.getElementById('app')
  const root = createRoot(host)
  try {
    for (const [code, expected] of [
      ['UNKNOWN', /任务在执行中中断了/],
      ['EMPTY_RESPONSE', /模型在这一轮没有返回内容/],
      ['SERVER', /模型服务暂时出错/],
      ['HOSTED_AI_DUPLICATE', /已经受理/],
      ['TIMEOUT', /响应超时/],
      ['HOSTED_AI_UPSTREAM_TIMEOUT', /未及时开始输出.*可以继续任务/],
      ['APP_FACTORY_WORKSPACE_DISCONNECTED', /已保存的修改仍在原项目中/],
      ['TRANSPORT', /模型连接中断了/],
      ['HOSTED_AI_STREAM_INTERRUPTED', /模型连接中断了/],
      ['MODEL_RECONNECT_EXHAUSTED', /已尝试重新建立模型连接 5 次.*已保存的结果仍在本会话/],
      ['AI_QUOTA_FIVE_HOUR', /输入框上方查看/],
    ]) {
      await react.act(() => root.render(jsx.jsx(Failure, { node: {
        code, message: "Cannot read properties of undefined (reading 'includes')",
      } })))
      const disclosure=host.querySelector('details')
      if (['TRANSPORT', 'HOSTED_AI_STREAM_INTERRUPTED', 'MODEL_RECONNECT_EXHAUSTED'].includes(code)) {
        expect(disclosure).toBeNull()
        expect(host.querySelector(':scope > .odyssey-conversation-failure-body')).toBeTruthy()
      } else {
        expect(disclosure.open).toBe(false)
        expect(disclosure.querySelector('summary').textContent).toBe('任务中断')
      }
      expect(host.querySelector('p.odyssey-conversation-failure[role="status"]')?.textContent).toMatch(expected)
      expect(host.textContent).not.toMatch(/Cannot read|includes|UNKNOWN|AI_QUOTA/)
      expect(host.querySelector('code')).toBeNull()
    }
    // Captured SDK error from a workbench turn that ended before its
    // first inference. Never reveal the provider ID or a raw failure.
    const missing = {code:'PI_AI_ERROR', message:'No API key for provider: local-mlx'}
    for(const locale of ['zh','en']){
      document.documentElement.dataset.odysseyLocale = locale
      await react.act(() => root.render(jsx.jsx(Failure, {node:missing})))
      const reason = host.querySelector(':scope > p[role="status"]')
      expect(reason?.textContent).toMatch(locale==='zh'?/API 密钥.*设置.*模型/:/API key.*Settings.*Models/)
      expect(host.textContent).not.toMatch(/local-mlx|PI_AI_ERROR|No API key for provider/)
    }
    for(const node of [{...missing,code:'SERVER'}, {...missing,message:'reply: '+missing.message},
      {...missing,message:missing.message+'\\nother'}, {code:'PI_AI_ERROR'}, {code:'PI_AI_ERROR',message:{}}]){
      await react.act(() => root.render(jsx.jsx(Failure, {node})))
      expect(host.querySelector('details')).toBeTruthy()
      expect(host.textContent).not.toMatch(/API key|local-mlx/)
    }
  } finally {
    await react.act(() => root.unmount())
    vi.unstubAllGlobals()
    dom.window.close()
  }
})

it('presents confirmed image results in the native error seat and retains recovery for unfinished edits', async () => {
  const installed = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const patched = patchConversationFailureCopy(installed)
  expect(patchConversationFailureCopy(patched)).toBe(patched)
  const views = patched.slice(patched.indexOf('function hostedRetryFailureMessage('), patched.indexOf('/** Persistent, turn-positioned notice'))
  const seat = patched.slice(patched.indexOf('const TurnErrorNodeView ='), patched.indexOf('/** Max-tokens turn-end notice keyed Chat renderer.'))
  const status = vi.fn(chat => chat.evidence)
  // Bind the native session slot and the same recovery dock used by the composer.
  const { Seat, Dock } = new Function('react', 'react_jsx_runtime', 'imageTaskDeliveryStatus', 'eworkOpenComposerModel',
    views + '\n' + seat + '\nreturn {Seat:TurnErrorNodeView, Dock:InterruptedTurnAction};')(react, jsx, status, () => {})
  const dom = new JSDOM('<div id="app"></div>')
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.getElementById('app'), root = createRoot(host)
  const id = '6f726aa1-cf30-4689-98f7-4e218b95bde4'
  const node = {key:'failure',kind:'turn-error',data:{turn:1,code:'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT',
    message:'502: '+JSON.stringify({code:'HOSTED_AI_UPSTREAM',message:'provider detail',requestId:id})}}
  const actions = {setDraft:vi.fn(),submit:vi.fn()}
  const render = (locale, evidence) => {
    document.documentElement.dataset.odysseyLocale = locale
    const chat = {order:[node.key], nodes:new Map([[node.key,node]]), evidence}
    const useSession = select => select({sessionId:'test',chat})
    return react.act(() => root.render(jsx.jsxs(react.Fragment, {children:[
      jsx.jsx(Seat,{node,useSession}), jsx.jsx(Dock,{useSession,useInput:select=>select({phase:'plain',draft:'',draftRev:1}),
        useProjection:()=>undefined,inputActions:actions})]})))
  }
  try {
    await render('zh', {complete:true,layerCount:2,imageCount:1})
    expect(host.querySelector('.odyssey-image-task-delivery > [role=status]')?.textContent).toBe('已生成 1 张底图，已返回 2 项图层修改。')
    const details = host.querySelector('details')
    expect(details.open).toBe(false)
    expect(details.querySelector('summary').textContent).toBe('模型响应详情')
    expect(details.textContent).toContain('模型服务未能及时开始响应。 请求编号 '+id)
    expect(host.textContent).not.toMatch(/任务中断|provider detail|换模型继续|继续任务/)
    expect(host.querySelector('button')).toBeNull()
    expect(status.mock.calls.every(([,key])=> key===node.key)).toBe(true)
    await render('en', {complete:true,layerCount:1,imageCount:0})
    expect(host.querySelector('[role=status]').textContent).toBe('Edits returned for 1 layer.')
    expect(host.querySelector('details summary').textContent).toBe('Model response details')
    expect(host.querySelector('details').textContent).toContain('Request ID '+id)
    await render('zh', {complete:false,layerCount:1,imageCount:0})
    expect(host.querySelector('[role=status]').textContent).toMatch(/已返回 1 项图层修改.*仍有操作待确认/)
    const resume = [...host.querySelectorAll('button')].find(button=>button.textContent==='继续剩余操作')
    expect(resume).toBeTruthy()
    await react.act(() => resume.click())
    expect(actions.submit).toHaveBeenCalledTimes(1)
    await render('zh', null)
    expect(host.querySelector('.odyssey-image-task-delivery')).toBeNull()
    expect(host.querySelector('.odyssey-conversation-interruption > summary').textContent).toBe('任务中断')
    expect(host.querySelector('button')).toBeTruthy()
  } finally {
    await react.act(() => root.unmount())
    vi.unstubAllGlobals()
    dom.window.close()
  }
})

it('aligns the quota notice with both edges of the input card', async () => {
  const { pathToFileURL } = await import('node:url')
  const playwright = await import(pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT ||
    '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href)
  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath: process.env.SHERLOCK_TEST_CHROMIUM ||
      '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'
  })
  try {
    const page = await browser.newPage()
    const bundle = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
    const nativeRules = ['.wSkVaW_root{', '.wSkVaW_composerStack{', '.uV2eYG_root{', '.uV2eYG_card{']
      .map(selector => {
        const start = bundle.indexOf(selector)
        expect(start).toBeGreaterThanOrEqual(0)
        return bundle.slice(start, bundle.indexOf('}', start) + 1)
      })
    const styles = readFileSync('src/preload/figma-reading.css', 'utf8')
    for (const { width, clearance, maxWidth } of [
      { width: 1090, clearance: 16, maxWidth: '780px' },
      { width: 420, clearance: 16, maxWidth: '780px' },
      { width: 320, clearance: 0, maxWidth: '100%' },
      { width: 1090, clearance: 16, maxWidth: '652px' }
    ]) {
      await page.setContent(`<style>${nativeRules.join('\n')}\n${styles}</style>
        <div class="wSkVaW_root" data-odyssey-page="conversation"
          style="width:${width}px; --dsh-composer-side-clearance:${clearance}px; --dsh-composer-card-max-width:${maxWidth}">
          <div data-center-composer-host><div class="wSkVaW_composerStack">
            <div class="odyssey-hosted-quota-notice">额度不足</div>
            <div class="uV2eYG_root"><div class="uV2eYG_card">输入框</div></div>
          </div></div>
        </div>`)
      const notice = await page.locator('.odyssey-hosted-quota-notice').boundingBox()
      const input = await page.locator('.uV2eYG_card').boundingBox()
      expect(notice.x).toBeCloseTo(input.x, 1)
      expect(notice.width).toBeCloseTo(input.width, 1)
      expect(input.y - (notice.y + notice.height)).toBe(8)
    }
  } finally {
    await browser.close()
  }
}, 15000)

it('continues only the latest interrupted conversation through its composer and preserves other pending input', async () => {
  const installed = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const patched = patchConversationFailureCopy(patchHostedQuotaNotice(installed))
  expect(patched).toContain('}, ConversationTaskDock));')
  const start = patched.indexOf('function interruptedTurnRecovery(')
  const end = patched.indexOf('function ConversationTaskDock(', start)
  const modelPicker = vi.fn()
  const Action = new Function('react', 'react_jsx_runtime', 'sherlockShared', 'sherlockBoardsAdapter', 'eworkOpenComposerModel', 'imageTaskDeliveryStatus',
    patched.slice(start, end) + '\nreturn InterruptedTurnAction;')(react, jsx, id => id === 'shared', { getView: () => ({ permissions: { edit: false } }) }, modelPicker, () => null)
  const dom = new JSDOM('<div id="app"></div>')
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.getElementById('app'), root = createRoot(host)
  const failure = { key: 'error-1', kind: 'turn-error', data: { code: 'TRANSPORT' } }
  const session = { sessionId: 'test', chat: { order: ['error-1'], nodes: new Map([['error-1', failure]]) } }
  const input = { phase: 'plain', draft: '', draftRev: 2 }
  const actions = { setDraft: vi.fn(), submit: vi.fn() }
  const render = (change = {}, edit = {}) => react.act(() => root.render(jsx.jsx(Action, {
    useSession: select => select({ ...session, ...change }),
    useInput: select => select({ ...input, ...edit }), inputActions: actions, useProjection: () => change.projection
  })))
  try {
    await render()
    expect(host.textContent).toBe('继续任务')
    for (const edit of [{ draft: '保留草稿' }, { occurrences: ['file'] }, { imageIds: ['image'] }, { phase: 'submitting' }]) {
      await render({}, edit)
      expect(host.querySelector('button').disabled).toBe(true)
      host.querySelector('button').click()
    }
    expect(actions.setDraft).not.toHaveBeenCalled()
    await render()
    host.querySelector('button').click()
    host.querySelector('button').click()
    expect(actions.setDraft).toHaveBeenCalledExactlyOnceWith('请从上次中断的地方继续。先核对已有结果和已执行的操作，再完成剩余工作。')
    expect(actions.submit).toHaveBeenCalledTimes(1)
    failure.data.code = 'HOSTED_AI_UPSTREAM_TIMEOUT'
    await render()
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons.map(button=>button.textContent)).toEqual(['切换模型','继续任务'])
    buttons[0].click()
    expect(modelPicker).toHaveBeenCalledExactlyOnceWith('test')
    expect(actions.submit).toHaveBeenCalledTimes(1)
    failure.data = {code:'SERVER',message:'502 {"error":{"code":"HOSTED_AI_UPSTREAM"}}'}
    await render()
    expect([...host.querySelectorAll('button')].map(button=>button.textContent)).toEqual(['切换模型','继续任务'])
    let selected={provider:'ework-ark',model:'kimi-k3.1-pro'}
    const store={getSnapshot:()=>({current:selected})}
    const select=vi.fn(async selection=>{selected=selection})
    const load=vi.fn(async()=>({...store.getSnapshot(),groups:[{id:'ework-ark',
      models:[{id:'deepseek-v4.1-flash',supportsImageInput:true},{id:'doubao-seed-2.1-pro',supportsImageInput:true}]}]}))
    installHostedRecoveryModel({
      effect:fn=>fn(),
      sessions:{list:{getSnapshot:()=>({current:'test'})},subagentAddress:()=>undefined},
      modelDirectories:{directoryFor:()=>({store,load,select})}
    },dom.window)
    await render({}, {draftRev:3})
    expect(host.querySelector('button').textContent).toBe('换模型继续')
    await react.act(async()=>{host.querySelector('button').click()})
    expect(select).toHaveBeenCalledExactlyOnceWith({provider:'ework-ark',model:'deepseek-v4.1-flash'})
    expect(actions.submit).toHaveBeenCalledTimes(2)
    for (const change of [{ running: true }, { queue: ['waiting'] }, { sessionId: 'shared' }, { sessionId: 'knowledge-view:demo' },
      { chat: { ...session.chat, order: ['error-1', 'new'], nodes: new Map([...session.chat.nodes, ['new', { kind: 'user' }]]) } }]) {
      await render(change)
      expect(host.querySelector('button')).toBeNull()
    }
    failure.data.code = 'AI_QUOTA_MONTH'
    await render()
    expect(host.querySelector('button')).toBeNull()
    failure.data = {code:'PI_AI_ERROR', message:'No API key for provider: local-mlx'}
    await render()
    expect(host.textContent).toBe('切换模型')
    const submitted = actions.submit.mock.calls.length
    await react.act(async()=>{host.querySelector('button').click()})
    expect(modelPicker).toHaveBeenCalledTimes(2)
    expect(modelPicker).toHaveBeenLastCalledWith('test')
    expect(select).toHaveBeenCalledTimes(1)
    expect(actions.submit).toHaveBeenCalledTimes(submitted)
    await render({}, {draft:'保留草稿'})
    expect(host.querySelector('button').disabled).toBe(true)
    failure.data.code = 'CONTEXT_WINDOW_EXCEEDED'
    await render({}, {draftRev:4})
    expect(host.textContent).toBe('继续任务')
    host.querySelector('button').click()
    expect(actions.submit).toHaveBeenCalledTimes(3)
    failure.data = { code: 'EMPTY_RESPONSE', turn: 12 }
    const goalChat = { ...session.chat, locations: { getTurn: () => ['scope', 'error-1'] },
      nodes: new Map([...session.chat.nodes, ['scope', { kind: 'context', data: { source: { kind: 'goal', goalId: 'original', round: 5 } } }]]) }
    await render({chat: goalChat, projection: { goal: { id: 'original', phase: 'paused' } }})
    expect(host.querySelector('button')).toBeNull()
    await render({chat: goalChat, projection: { goal: { id: 'other', phase: 'paused' } }})
    expect(host.textContent).toBe('继续任务')
  } finally {
    await react.act(() => root.unmount())
    vi.unstubAllGlobals()
    dom.window.close()
  }
})

it('offers the native resume RPC for a blocked goal with remaining rounds', () => {
  const source = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-goal/lib/client.js','utf8')
  const patched = patchBlockedGoalResume(source)
  expect(patchBlockedGoalResume(patched)).toBe(patched)
  expect(patched).toContain('goal.phase === "blocked" && goal.blockedReason?.code !== "round-limit"')
  expect(patched).toContain('ctx.remote.goals.resume(sessionId, ref)')
})
