import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {z} from 'zod'
import {describe, expect, it} from 'vitest'

const require = createRequire(import.meta.url)
const {currentTurnMode, patchTurnModeConversation, stripTurnModeConversation, patchTurnModeTransport} = require('../scripts/lib/turn-client-mode.mjs')
const {stripResidentConversationClient} = require('../scripts/lib/resident-conversation-client.mjs')
const key = Symbol.for('sherlock:turn-client-mode')
const bundle = file => readFileSync('node_modules/@deepseek-ai/' + file, 'utf8')
const original = bundle('dsh-client-ui-conversation/lib/client.js')
const ui = patchTurnModeConversation(original)
const runtime = patchTurnModeTransport(bundle('dsh-client-runtime/lib/client.js'), 'runtime')
const host = patchTurnModeTransport(bundle('dsh-host-apiproxy/lib/index.js'), 'host')

function between(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a)
  if (a < 0 || b < 0) throw Error('Could not locate native entry ' + start)
  return source.slice(a, b)
}

function method(source, start, end, name, scope = {}) {
  return runInNewContext('({' + between(source,start,end) + '})', scope)[name]
}

function workspace() {
  const state = { current: 'a', surface: undefined, views: {a: 'chat', b: 'spreadsheet'}, visible: undefined, welcome: undefined, resident: undefined, residentMode: undefined }
  const resolve = (id, pending) => currentTurnMode(id,{
    current: () => state.current,
    surface: () => state.surface,
    welcome: () => state.welcome,
    residentOwner: id => id === state.resident ? state.current : id,
    residentMode: id => id === state.resident ? state.residentMode : undefined,
    visibleView: () => state.visible,
    viewFor: id => state.views[id],
    isBoardOnly: id => id === 'board',
  },pending)
  return {state, resolve}
}

describe('workspace mode at admission', () => {
  it('admits messaging mode for the selected resident or its pending first prompt at Home', () => {
    const {state, resolve} = workspace()
    state.current = undefined
    state.surface = 'messaging'
    state.resident = 'right'
    state.residentMode = 'messaging'
    expect(resolve('right', 'chat')).toBe('messaging')
    expect(resolve(undefined, 'messaging')).toBe('messaging')
    expect(resolve('b', 'messaging')).toBe('spreadsheet')
    state.surface = 'browser'
    expect(resolve('right', 'messaging')).toBe('conversation')
    const schemaText = between(host, 'const sessionPromptRequestSchema = ', ';').replace('const sessionPromptRequestSchema = ', '')
    const schema = runInNewContext(schemaText, {'z$1':z,sessionIdSchema:z.string(),promptContentPartSchema:z.object({type:z.literal('text'),text:z.string()})})
    expect(schema.parse({sessionId:'right',mode:'queue',clientMode:'messaging',content:[{type:'text',text:'总结当前消息'}]}).clientMode).toBe('messaging')
  })

  it('follows the visible surface, board, reopened view, and first-send handoff', () => {
    const {state, resolve} = workspace()
    expect(resolve('a')).toBe('conversation')
    for (const mode of ['research','spreadsheet','presentation','notes']) {
      state.visible = mode
      expect(resolve('a')).toBe(mode)
    }
    for (const [entry, mode] of [['image-factory','image'],['knowledge','knowledge'],['browser','browser'],['app-welcome','conversation']]) {
      state.surface = entry
      expect(resolve('a')).toBe(mode)
      expect(resolve('b')).toBe('spreadsheet')
      expect(resolve('board')).toBe('research')
    }
    expect(resolve(undefined, 'presentation')).toBe('presentation')
    expect(resolve(undefined, 'image-factory')).toBe('image')
    state.surface = undefined
    state.current = 'b'
    state.visible = 'chat'
    expect(resolve('b')).toBe('conversation')
    state.visible = undefined
    expect(resolve('b')).toBe('spreadsheet')
  })

  it('stamps a bound welcome page for its own conversation and active resident only', () => {
    const {state, resolve} = workspace()
    state.surface = 'app-welcome'
    state.welcome = {sessionId:'a', app:'research'}
    state.resident = 'right'
    expect(resolve('a')).toBe('research-welcome')
    expect(resolve('right', 'chat')).toBe('research-welcome')
    expect(resolve('b')).toBe('spreadsheet')
    expect(resolve(undefined, 'chat')).toBe('conversation')
    state.welcome = {sessionId:'a', app:'note'}
    expect(resolve('right', 'chat')).toBe('notes-welcome')
    state.welcome = undefined
    expect(resolve('a')).toBe('conversation')
  })

  it('carries the top-bar project mode into the first message from a new chat', () => {
    const {state, resolve} = workspace()
    state.current = undefined
    state.surface = 'app-welcome'
    state.welcome = {app:'note'}
    expect(resolve(undefined, 'app-welcome')).toBe('conversation')
    state.welcome.pending = true
    expect(resolve(undefined, 'app-welcome')).toBe('notes-welcome')
    expect(resolve(undefined, 'browser')).toBe('browser')
    expect(resolve('b')).toBe('spreadsheet')
  })

  it('follows the visible central app even when a resident chat still carries its previous mode', () => {
    const {state, resolve} = workspace()
    state.resident = 'right'
    for (const view of ['research','notes','spreadsheet','presentation']) {
      state.visible = view
      expect(resolve('a','chat')).toBe(view)
      expect(resolve('right','chat')).toBe(view)
      expect(resolve('b')).toBe('spreadsheet')
    }
    for (const [view,mode] of [['browser','browser'],['knowledge','knowledge'],['image-factory','image'],['app-factory','conversation']]) {
      state.surface = view
      expect(resolve('right','presentation')).toBe(mode)
    }
    expect(resolve('background','notes')).toBe('notes')
  })

  it('sends through SDK and validated host admission with independent click-time modes across awaits', async () => {
    const {state, resolve} = workspace()
    const schemaText = between(host, 'const sessionPromptRequestSchema = ', ';').replace('const sessionPromptRequestSchema = ', '')
    const schema = runInNewContext(schemaText, {'z$1':z,sessionIdSchema:z.string(),promptContentPartSchema:z.object({type:z.literal('text'),text:z.string()})})
    const received = []
    const admit = method(host,'async prompt(request) {','\n\t\t\tasync attachment(request)', 'prompt', {
      canonicalClientTimeZone: zone => zone,
      turnAgentFor: async (_request,id) => ({agent: {
        steer: message => received.push({id,placement:'steer',...message}),
        followup: message => received.push({id,placement:'queue',...message}),
      }}),
      createUserMessage: value => value, durablePromptContent: async (_ctx,content) => content,
      ctx:{}, ok: (_request,value) => ({result:{ok:true,value}}),
    })
    let serial = 0
    const api = {sessions:{prompt: payload => admit({payload:schema.parse(payload),rpcId:'r'+ ++serial})}}
    const sdk = method(runtime,'async prompt(content, mode, clientMode','\n\t\t\t/**','prompt',{
      globalThis:{[key]:resolve},resolvedClientTimeZone:()=>'Asia/Shanghai',
    })
    const send = method(ui,'async sendSession(session, text, imageIds, mode, clientMode','\n\t\t\t/**','sendSession',{
      globalThis:{[key]:resolve},eworkImageFactory:undefined,
    })
    const session = id => ({sessionId:id,api,notifier:{markDirty(){}},prompt:sdk})
    const gates = []
    const controller = {draftImages:() => [],serializeImages:() => new Promise(done => gates.push(()=>done([]))),releaseDraftImages(){}}
    const a = session('a'), b = session('b')
    state.surface = 'image-factory'
    const first = send.call(controller,a,'先生成图片',[],'queue')
    state.current = 'b'
    state.surface = undefined
    state.visible = 'spreadsheet'
    const second = send.call(controller,b,'读取筛选范围',[],'steer')
    state.visible = 'research'
    const third = send.call(controller,b,'研究这个组合',[],'queue')
    gates[2](); await third
    gates[1](); await second
    gates[0](); await first
    expect(received.map(m=>[m.id,m.placement,m.content[0].text,m.source.clientMode])).toEqual([
      ['b','queue','研究这个组合','research'],['b','steer','读取筛选范围','spreadsheet'],['a','queue','先生成图片','image'],
    ])
    expect(received[0].source).toMatchObject({kind:'user',rpcId:'r1',clientTimeZone:'Asia/Shanghai'})
    state.surface = 'app-welcome'
    state.welcome = {sessionId:'b', app:'research'}
    await b.prompt([{type:'text',text:'这个功能是干嘛的'}],'queue')
    expect(received.at(-1).source.clientMode).toBe('research-welcome')
    expect(received.at(-1).content).toEqual([{type:'text',text:'这个功能是干嘛的'}])
    state.surface = undefined
    state.visible = 'chat'
    await b.prompt([{type:'text',text:'回到普通模式'}],'queue')
    const old = {sessionId:'old',mode:'queue',content:[{type:'text',text:'clientMode=research'}]}
    expect(schema.safeParse({...old,clientMode:'admin'}).success).toBe(false)
    await api.sessions.prompt(old)
    expect(received.at(-2).source.clientMode).toBe('conversation')
    expect(received.at(-1).source).not.toHaveProperty('clientMode')
  })

  it('freezes a composer click before command adjudication and reference serialization', async () => {
    const {state, resolve} = workspace()
    const scope = {globalThis:{[key]:resolve},document:{body:{dataset:{}}},window:{},AbortController}
    const submit = method(ui,'submit(mode = "queue", clientMode)','\n\t\t\t/**','submit',scope)
    const serialize = method(ui,'sinkSerialized(draft, mode) {','\n\t\t\t/**','sinkSerialized',scope)
    let release
    const admitted = new Promise(done=>{
      const shell = {
        snapshot:{draft:'A■B',draftRev:1,phase:'plain',occurrences:[]},imageIds:[],
        deps:{conversationComponentSessionId:'a',defaultSink:(text,images,placement,admission)=>done({text,placement,mode:admission.clientMode}),
          inputTriggers:()=>({track(){},serializeReference:()=>new Promise(resolve=>{release=resolve})})},
        run(){},core:{dispatch(){},state:{occurrences:[{source:'external',offset:1,ref:'one'}]}},
      }
      state.visible='presentation'
      submit.call(shell,'steer')
      shell.snapshot.phase='adjudicating'
      state.visible='chat'
      submit.call(shell,'queue')
      serialize.call(shell,'A■B','steer')
      state.current='b'
      release('附件')
    })
    expect(await admitted).toEqual({text:'A附件B',placement:'steer',mode:'presentation'})
  })

  it('rejects a submitted image turn if its workspace or resident composer changed before admission',async()=>{
    const flags={active:false,owner:'other-chat'}
    const body=between(ui,'async function prepare(sessionId, content, action, clientMode) {','\n  const promoteDraft')
    const prepare=runInNewContext('('+body+')',{isActive:()=>flags.active,imageChatId:()=>flags.owner})
    const content=[{type:'text',text:'换成金科黑客松大赛的主题'}]
    await expect(prepare('submitted-chat',content,undefined,'image')).rejects.toThrow('会话或画布已切换')
    flags.active=true
    await expect(prepare('submitted-chat',content,undefined,'image')).rejects.toThrow('会话或画布已切换')
  })

  it('reapplies and removes the exact production renderer and transport patches', () => {
    expect(patchTurnModeConversation(ui)===ui).toBe(true)
    // The resident composer is applied last and owns a few of the same send hooks.
    const inner = patchTurnModeConversation(stripResidentConversationClient(ui))
    expect(patchTurnModeConversation(stripTurnModeConversation(inner))===inner).toBe(true)
    expect(patchTurnModeTransport(host,'host')===host).toBe(true)
    expect(patchTurnModeTransport(runtime,'runtime')===runtime).toBe(true)
  })
})
