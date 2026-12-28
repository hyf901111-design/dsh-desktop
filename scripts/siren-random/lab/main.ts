import { app, BrowserWindow, ipcMain, powerSaveBlocker, screen } from 'electron'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { VoiceConnectionBackoff } from '../../../src/main/hosted-composer-voice'
import { AccountService } from '../../../src/main/account-service'
import { configureDesktopName, resolveDesktopIdentity } from '../../../src/main/app-identity'
import { ResearchVoiceController } from '../../../src/main/state/research-voice'
import { SirenReader } from '../../../src/main/state/siren-reader'
import { CommandController } from '../../../src/main/quick-command/controller'
import { CommandExecution } from '../../../src/main/quick-command/execution'
import { ClientInterface } from '../../../src/main/quick-command/client-interface'
import { ClientLive } from '../../../src/main/quick-command/client-live'
import { ClientCapabilityService } from '../../../src/main/state/client-capability-service'
import { knowledgeCapabilityHandlers } from '../../../src/main/knowledge/capabilities'
import { KnowledgeViewBridge } from '../../../src/main/knowledge/view-bridge'
import { createWorkHost } from '../../../src/main/quick-command/workspace-host'
import { WorkspaceRunner } from '../../../src/main/quick-command/workspace'
import { ledger } from './ledger'
import { CommandVoice } from '../../../src/main/state/command-voice'
import { ChoiceAudio } from '../../../src/main/state/choice-audio'
import { FileClock, unchangedFileViewport } from './pcm-clock'
import { StreamTrace } from './stream-trace'
declare const __PCM_LAB__: boolean
const fileMode = typeof __PCM_LAB__ !== 'undefined' && __PCM_LAB__
const commandModel = fileMode && app.commandLine.hasSwitch('siren-command-model')
let fileClock: FileClock | undefined
const qa = __QA_DIR__,
  rev = __REV__
const identity = resolveDesktopIdentity(app.getPath('appData'), 'notarized', '')
configureDesktopName(app, identity.name)
if (fileMode) app.setActivationPolicy('prohibited')
app.setPath('userData', join(qa, 'userData'))
app.commandLine.appendSwitch('disable-background-timer-throttling')
// Use the normal signed-in voice provider only during an explicit Siren run.
// The simulated workspace itself is disposable and receives no real workspace data.
const accounts = new AccountService(join(identity.userData, 'accounts'))
let w: BrowserWindow,
  guards: BrowserWindow[] = [],
  command,
  voice,
  transport,
  alive = true,
  active = false
let voiceAvailable = false,
  voiceReady = false,
  view: any = {},
  streaming = false,
  scene = '',
  current: any,
  recording = false,
  events: any[] = [],
  tzero = 0
let device = 0
let book: ReturnType<typeof ledger> | undefined
let disposeCapabilities: (() => void) | undefined
const output = (...s: any[]) => console.log('QA', ...s)
const timestamp = () => performance.timeOrigin + performance.now()
function event(type: string, value?: any, t = timestamp()) {
  if (recording) events.push({ at: t, type, value })
}
// Hints disappear within the observation window. Keep only the reason,
// never the text appended to a hint by a controller or remote provider.
const reasons: [RegExp, string][] = [
  [/^听到转述/u, 'reported'], [/^已停止/u, 'cancelled'], [/识别超时/u, 'timeout'],
  [/改口/u, 'correction'], [/没听清关键词/u, 'keyword'], [/末尾数字/u, 'number'],
  [/文档对象|页面或任务已变化/u, 'context'], [/需要登录|请登录/u, 'auth'],
  [/后半句|没听清/u, 'incomplete'], [/未确认文档|未修改演示/u, 'document'],
  [/未确认客户端|未确认要打开/u, 'control'], [/上一步未完成/u, 'previous'],
  [/未确认指令|^未执行/u, 'unconfirmed'], [/繁忙/u, 'busy'],
]
// This observer sees only the synthetic trials. It never changes a return value.
// Display partials can already include text from the hosted recognizer.
// Record which recognizer actually retracted a prefix, before any UI merge.
const observe = ChoiceAudio.prototype.observe
ChoiceAudio.prototype.observe = function (source, text) {
  const state = this as any
  const previous = state[source]
  const blocked = state.blocked
  const result = observe.call(this, source, text)
  if (!blocked && state.blocked) event('choice.block', { source, previous, text })
  return result
}
const proto = CommandVoice.prototype
const partial = proto.partial,
  frame = proto.frame
// The UI can show a hosted preview while a different native partial
// arrives. Retain the latter separately, including during a local hold.
proto.partial = function (...args) {
  event('device.prefix', args[0])
  return partial.apply(this, args)
}
// Observe the existing admission decision in the isolated benchmark.
// A rejected spare can settle between trials. Keep only its status,
// never response text, URLs, request headers or account identifiers.
let handshake: { at: number; outcome: number | 'connected' | 'transport'; retry: boolean } | undefined
const settle = VoiceConnectionBackoff.prototype.settled
VoiceConnectionBackoff.prototype.settled = function (connected, refusal) {
  const result = settle.call(this, connected, refusal)
  handshake = {
    at: timestamp(),
    outcome: connected ? 'connected' : refusal?.status ?? 'transport',
    retry: !!refusal?.retryAfter,
  }
  event('connection.settled', { outcome: handshake.outcome, retry: handshake.retry })
  return result
}
const pauses = new WeakMap<CommandVoice, number>()
proto.frame = function (...args) {
  const state = this as any
  // A connection can already be warm before the observation window.
  // Sample it at first PCM, without starting or extending any timers.
  const onset = !state.bytes && args[0]?.length && !args[1]
  const spare = onset ? state.spare : undefined
  const age = typeof spare?.readyAt === 'number' ? Date.now() - spare.readyAt : undefined
  const admission = onset && {
    eligible: accounts.composerVoiceAvailable,
    loggedIn: !!accounts.commandVoiceSession,
    sockets: state.sockets?.size,
    prior: handshake?.outcome,
    retry: handshake?.retry,
    priorAgeMs: handshake && Math.round(timestamp() - handshake.at),
  }
  const prior = pauses.get(this)
  const sample = args[2]
  if (sample !== prior) {
    if (sample === undefined) pauses.delete(this)
    else pauses.set(this, sample)
    event('audio.quiet', sample ?? null)
  }
  const early = !!state.choice?.early
  const result = frame.apply(this, args)
  if (onset) event('connection.onset', {
    ...admission,
    present: !!spare,
    readyAgeMs: age,
    discarded: !!spare && spare !== state.current && spare !== state.spare,
  })
  if (!!state.choice?.early !== early) event('choice.precompute', !!state.choice?.early)
  if (args[1]) pauses.delete(this)
  return result
}
const review = proto.review,
  detach = proto.detach
proto.review = function (...args) {
  event('review', [args[0], args[1]])
  return review.apply(this, args)
}
proto.detach = function (...args) {
  const c = this as any
  event('hearing', {
    correction: !!c.revision,
    veto: c.vetoed,
    blocked: c.choice?.blocked,
    local: c.choice?.local,
    retry: c.choice?.retry,
    pending: !!c.choice?.pendingLabel,
    precomputed: !!c.choice?.early,
    remote: c.choice?.remote,
    held: c.held,
    proof: !!c.proof,
    prefix: c.prefix,
    ready: !!c.reader?.ready,
  })
  const read = detach.apply(this, args)
  event('path', { pair: !!read?.confirmChoice, revision: !!read?.localRevision })
  return read
}
function region() {
  if (fileMode) return !w.isDestroyed() && !w.isVisible() && !w.isFocused() && !w.webContents.isDestroyed()
  return !w.isDestroyed() && w.isVisible() && !w.isMinimized() && w.isFocused()
}
ipcMain.handle('trial-edit', (e, revision, ref, value) => {
  if (e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame ||
      !active || !book || !current?.grid || !region() || typeof ref !== 'string') throw Error('No workbook')
  return book.edit(revision, ref, value)
})
let serial = 0,
  waiters = new Map()
const request = (op: string, value?: any) =>
  new Promise<any>((resolve, reject) => {
    const id = ++serial
    const timer = setTimeout(() => {
      waiters.delete(id)
      reject(Error('inactive view ' + op))
    }, 4200)
    waiters.set(id, (p: any) => {
      clearTimeout(timer)
      p.error ? reject(Error(p.error)) : resolve(p.result)
    })
    w.webContents.send('local-request', { id, op, value })
  })
let resolveLoaded
ipcMain.on('loaded', (e) => {
  if (e.sender === w.webContents) resolveLoaded?.()
})
ipcMain.on('response', (e, p) => {
  if (e.sender !== w.webContents) return
  const f = waiters.get(p.id)
  waiters.delete(p.id)
  f?.(p)
})
const live = new ClientLive()
let generation = 0
ipcMain.on('trial-scene', (e, turn, pulse) => {
  if (e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame ||
      !active || turn !== generation) return
  const reason = live.receive(pulse)
  if (reason && region()) command?.sceneChanged(reason)
  if (pulse.targets || reason) event('scene', { version: live.sequence, reason, targets: live.targets })
})
ipcMain.on('observed', (e, p) => {
  if (e.sender !== w.webContents) return
  current = p.s
  scene = current.page === 'plugin' ? 'integrations' : current.page
  event('render', { ...p.s, clicks: p.clicks, clicked: p.clicked }, p.t)
  if (recording && streaming) output('paint', Math.round(p.t - tzero), JSON.stringify(p.s))
})
async function show() {
  const primary = screen.getPrimaryDisplay()
  const options = {
    frame: false,
    show: false,
    backgroundColor: '#eff1f1',
    minimizable: true,
    kiosk: false,
    fullscreenable: false,
  }
  const hide = process.argv.includes('--isolate')
  if (!hide) throw Error('Start the isolated workspace with play.py')
  for (const d of fileMode ? [] : screen.getAllDisplays()) {
    if (d.id === primary.id) continue
    const b = new BrowserWindow({
      ...options,
      ...d.workArea,
      focusable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    })
    await b.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<meta charset="UTF-8"><title>EWork Odyssey</title><body style="background:#e8edeb;color:#65756c;display:grid;place-items:center;height:88vh;font:17px system-ui">EWork Odyssey　·　语音测试中</body>',
        ),
    )
    b.showInactive()
    guards.push(b)
  }
  const bounds = primary.workArea
  w = new BrowserWindow({
    ...options,
    ...bounds,
    focusable: !fileMode,
    title: 'EWork Odyssey · 测试工作区',
    webPreferences: {
      preload: join(__dirname, 'pre.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  w.webContents.on('console-message', (_, detail) => {
    if (detail.level === 'error') output('UI error', String(detail.message).slice(0, 120))
  })
  w.on('blur', () => {
    if (recording) event('focus', 'lost')
    if (transport) transport.kill()
  })
  w.on('focus', () => {
    if (recording) event('focus', 'received')
  })
  w.on('closed', () => app.quit())
  w.webContents.on('before-input-event', (ev, key) => {
    if (key.key === 'Escape' && key.type === 'keyDown') stop()
  })
  const initialBounds = w.getContentBounds()
  for (const name of ['display-added', 'display-removed'])
    screen.on(name, () => { if (active) stop() })
  screen.on('display-metrics-changed', (_, _display, metrics) => {
    if (!active) return
    if (!w.isDestroyed() && unchangedFileViewport(fileMode && region(), metrics, initialBounds, w.getContentBounds())) {
      output('display', 'unchanged hidden viewport')
      return
    }
    stop()
  })
  if (fileMode) {
    const invalidate = () => { if (active) stop() }
    w.on('resize', invalidate)
    w.on('move', invalidate)
  }
  await reset({ page: 'scheduled' })
  if (!fileMode) w.show()
  else output('hidden', 'file-only')
  output('ready', rev, primary.workArea.width, primary.workArea.height, 'protecting', guards.length)
}
async function reset(start) {
  book?.close()
  book = undefined
  const loaded = new Promise<void>((r) => {
    resolveLoaded = r
  })
  await w.loadFile(join(__dirname, 'page.html'))
  await Promise.race([
    loaded,
    delay(4000).then(() => {
      throw Error('page load')
    }),
  ])
  if (start.page === 'spreadsheet' && start.grid) {
    const next = ledger(start, () => active && book === next && current?.grid && region(), (row) => {
      if (book !== next) return
      event('spreadsheet', row.revision)
      void request('book', row).catch(() => { if (book === next && active) stop() })
    })
    book = next
    const workbook = next.snapshot()
    if (workbook.invalid) throw Error('Invalid initial table')
    await request('init', { ...start, workbook })
  } else await request('init', start)
  await delay(180)
  const state = await request('status')
  if (Object.entries(start).some(([k, v]) => state[k === 'search' ? 'query' : k] !== v))
    throw Error('fixture ' + JSON.stringify(state))
  if (active) {
    // Observe the same page in both arms. A navigation must replace
    // the inventory before the next utterance, as in the real client.
    live.setActive(true)
    await request('observe', ++generation)
    if (live.targets.filter(x => x.area === 'rail').length < 8)
      throw Error('missing rail targets ' + JSON.stringify(live.targets))
  }
  return state
}
function auxInput() {
  const info = execFileSync(join(qa, 'tools/audioinfo'), [], { encoding: 'utf8' })
  const line = info.split('\n').find((x) => x.includes('default-in'))
  if (!line || !line.includes('Splashtop Remote Sound')) throw Error('virtual input not selected')
  device = Number(line.split(' ')[0])
  return /active 1/.test(line)
}
async function begin() {
  if (!app.isPackaged || !region() || !active) throw Error('requires isolated EWork Odyssey test build')
  if (!fileMode) auxInput()
  if (!voiceAvailable) {
    await accounts.start()
    if (!accounts.composerVoiceAvailable) throw Error('voice service unavailable')
    voiceAvailable = true
  }
  if (!active || !region()) throw Error('stopped')
  if (!fileMode) auxInput()
  if (!voice) {
    const appDir = app.getAppPath()
    voice = new ResearchVoiceController({
      getMainWindow: () => w,
      isPackaged: true,
      resourcesPath: process.resourcesPath,
      appPath: appDir,
      locale: 'zh-CN',
      loadNative: (path) => require(path),
      cloudAvailable: () => accounts.composerVoiceAvailable,
      commandSession: () => accounts.commandVoiceSession,
      openComposerCloud: async (signal, receive) => {
        const started = timestamp()
        const trace = new StreamTrace(() => events, (data) => event('cloud.transport', data))
        const s = await accounts.openComposerVoice(signal, (e) => {
          if (trace.receive(e.type) && (e.type === 'partial' || e.type === 'final'))
            event('cloud.' + e.type, e.text)
          receive(e)
        })
        if (!s) {
          event('connection.unavailable', { cancelled: signal.aborted, eligible: accounts.composerVoiceAvailable })
          return
        }
        const ready = timestamp()
        let sent = false
        return {
          ...s,
          writeFrame: async (b) => {
            if (!sent) {
              const first = timestamp()
              event('stream', {
                openMs: Math.round(ready - started),
                readyToWriteMs: Math.round(first - ready),
              }, first)
            }
            sent = true
            trace.begin(b.byteLength)
            try {
              await s.writeFrame(b)
              trace.sent(b.byteLength)
            } catch (error) {
              trace.end('write-error')
              throw error
            }
          },
          finish: () => {
            event('finish')
            trace.finishing()
            try {
              s.finish()
              trace.finished()
            } catch (error) {
              trace.end('finish-error')
              throw error
            }
          },
        }
      },
      createCommandReader: () => {
        const reader = new SirenReader(
          join(appDir, 'siren-reader-process.cjs'),
          join(process.resourcesPath, 'runtime/node'),
        )
        const decode = reader.decode.bind(reader)
        reader.decode = async (pcm, signal) => {
          // The reference build predates the model indicator. Keep
          // "unknown" separate from a verified reader or a failed start.
          event('asr.start', {
            samples: pcm.byteLength / 2,
            model: 'model' in reader ? reader.model ?? 'unavailable' : 'unknown',
          })
          const r = await decode(pcm, signal)
          event('asr.end', r)
          return r
        }
        return reader
      },
    })
  }
  const voiceBridge = {
    startCommand(req, send, canStream) {
      return voice.startCommand(
        req,
        (ev, read) => {
          if (ev.type === 'state') {
            voiceReady = ev.state === 'recording' || ev.state === 'listening'
            event('speech', ev.state)
          }
          if (ev.type === 'partial' && ev.source === 'cloud') event('display.hosted', ev.text)
          else if (fileMode && ev.type === 'command-lead') event('device.lead')
          else if (ev.type === 'command-onset') event('device.onset')
          else if (fileMode && ev.type === 'command-sustained') event('device.sustained')
          else if (['utterance', 'partial', 'error', 'input-stalled', 'input-incomplete'].includes(ev.type))
            event('device.' + ev.type, ev.text || ev.message)
          if (fileMode && ev.type === 'utterance' && ev.continuationMs) event('device.continuation', ev.continuationMs)
          send(ev, read)
        },
        canStream,
      )
    },
    cancel: (r) => voice.cancel(r),
    stop: (r) => voice.stop(r),
  }
  const probe = async (req) => {
    const view = await request('probe', req)
    if (!view) throw Error('unconfirmed')
    if (req.change || req.matchSearch) event('probe', req.change || 'verify')
    return view
  }
  const navigate = async (action, signal) => {
    signal?.throwIfAborted()
    if (!region()) throw Error('not in foreground')
    event('nav', action)
    const result = await request('nav', action)
    if (!result) throw Error('navigation not verified')
    const after = await request('status')
    scene = after.page === 'plugin' ? 'integrations' : after.page
  }
  const deny = async () => {
    event('rejected', 'outside workspace')
    throw Error('outside workspace')
  }
  const bridge = new KnowledgeViewBridge((message) => {
    void request('knowledge', message)
      .then((result) => result && bridge.reply(result))
      .catch(() => {})
  })
  const inBoard = !!current.board && scene === 'research'
  const sheet = current.grid && scene === 'spreadsheet' ? book : undefined
  const entry = inBoard ? 'research' : sheet ? 'spreadsheet' : 'knowledge'
  const canvas = async (_id: string, method: string, args: any) => {
    if (!inBoard || !current.board || !region() || scene !== 'research' || !active) throw Error('no active canvas')
    if (!['inspect', 'undo', 'apply'].includes(method)) throw Error('invalid request')
    event('canvas', method)
    return request('board', { method, args })
  }
  const capabilities = new ClientCapabilityService({
    owner: () => 'fixture',
    canRead: () => true,
    canWrite: () => true,
    scheduled: () => false,
    spreadsheet: sheet?.service,
    canvasAvailable: () => inBoard && !!current.board,
    canvas,
    window: deny,
    send: deny,
    knowledge: (current) => knowledgeCapabilityHandlers({} as any, {} as any, {} as any, bridge, current),
  })
  capabilities.bind({ sessionId: 'test-' + entry, mode: entry, active: true })
  disposeCapabilities = () => capabilities.dispose()
  // File diagnostics can opt into exactly the same hosted text endpoints
  // as the panel. A model may only propose a command in this trial. All
  // edits still go through the bound workspace and normal double checks.
  const trialGeneration = generation
  const suggest = (kind: 'interface' | 'workspace') => async (prompt: string, signal: AbortSignal) => {
    const currentTrial = () => commandModel && voiceAvailable && accounts.accountId && recording &&
      active && generation === trialGeneration && region()
    if (!currentTrial()) throw Error('inactive command trial')
    signal.throwIfAborted()
    event('planning.start', kind)
    try {
      const text = kind === 'workspace'
        ? await accounts.completeSirenWork(prompt, signal)
        : (await accounts.completeFactoryAi(prompt, await accounts.factoryAiModel(signal), signal)).text
      signal.throwIfAborted()
      if (!currentTrial()) throw Error('command trial changed')
      event('planning.end', kind)
      return text
    } catch (error) {
      if (currentTrial()) event(signal.aborted ? 'planning.cancel' : 'planning.error', kind)
      throw error
    }
  }
  const interpret = commandModel ? suggest('interface') : undefined
  const host = createWorkHost({ capabilities, model: commandModel ? suggest('workspace') : deny, undoPresentation: deny })
  const workspace = {
    current: () =>
      scene === entry
        ? host.current()
        : { mode: scene, sessionId: 'test-' + scene, ownerAccountId: 'fixture', generation: '1' },
    run: deny,
    acquire: (...args) => {
      if (scene !== entry || args[0]?.mode !== entry || !region()) return deny()
      return host.acquire(...args)
    },
  }

  const client = new ClientInterface(probe, navigate, region, interpret, workspace, live)
  const execution = new CommandExecution(
    deny,
    join(qa, 'workspace'),
    undefined,
    undefined,
    undefined,
    navigate,
    undefined,
    region,
  )
  voiceReady = false
  view = {}
  const runner = sheet ? new WorkspaceRunner({
    ...host,
    current: workspace.current,
    acquire: workspace.acquire,
    create: deny,
    editor: async () => sheet.position(),
  }) : workspace
  command = new CommandController(
    voiceBridge,
    execution,
    (state) => {
      if (view.speech !== state.speech) output('mic', state.speech ?? '-', state.error ? state.message : '')
      if (state.speechHint && view.speechHint !== state.speechHint) {
        const code = reasons.find(([re]) => re.test(state.speechHint))?.[1]
        if (code) event('hint', code)
      }
      view = state
    },
    undefined,
    undefined,
    interpret,
    runner,
    client,
    (notice) => {
      if (notice && !notice.progress) {
        event('reply', notice.line)
        request('notice', notice.line).catch(() => {})
      }
    },
  )
  // Reject a mismatched native binary before starting a capture.
  const native = require(join(process.resourcesPath, 'native/research-voice.node'))
  if (fileMode !== (typeof native.__fileFrame === 'function')) throw Error('Wrong voice input for this build')
  command.microphone()
  const deadline = Date.now() + 6800
  while (active && Date.now() < deadline && !voiceReady && !view.error) await delay(30)
  if (!active || !voiceReady || (!fileMode && !auxInput()))
    throw Error('not listening ' + String(view.speech) + ' ' + String(view.message).slice(0, 65))
  if (fileMode) fileClock = new FileClock(native.__fileFrame, native.__fileTiming)
  await delay(620)
}
function quiet() {
  fileClock?.stop()
  fileClock = undefined
  live.setActive(false)
  generation++
  command?.dispose()
  command = undefined
  disposeCapabilities?.()
  disposeCapabilities = undefined
  voiceReady = false
}
function stop() {
  active = false
  transport?.kill()
  quiet()
  output('stopped')
}
function listenerBuild(product: string) {
  // A helper can remain running after the voice session is closed.
  // Confirm the active input process for every phrase, including follow-ups.
  // Keep the check outside the measured speech-to-render interval.
  if (!auxInput()) throw Error('no active listener')
  const proof = execFileSync(join(qa, 'tools/listener'), [product, String(device)], {
    encoding: 'utf8',
    timeout: 4000,
  }).trim().split(' ')
  if (proof.length !== 4 || proof[0] !== 'ready' || proof[1] !== product ||
      proof[2] !== String(device) || !/^[a-zA-Z0-9._-]{3,101}$/.test(proof[3]))
    throw Error('unexpected input owner')
  return proof[3]
}
function feed(file: string, expected: number) {
  if (!region()) throw Error('not foreground')
  if (!auxInput() || expected !== device) throw Error('listener or device changed')
  return new Promise<any>((resolve, reject) => {
    const child = (transport = spawn(join(qa, 'tools/feed'), [String(device), file, '480', 'test'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    }))
    let raw = '',
      msg = ''
    child.stdout.on('data', (b) => (raw += b))
    child.stderr.on('data', (b) => (msg += b))
    child.once('error', reject)
    child.once('exit', (code) => {
      transport = undefined
      if (code !== 0) {
        reject(Error('audio failed ' + code + ' ' + msg.slice(0, 85)))
        return
      }
      try {
        const [a, b] = raw
          .trim()
          .split('\n')
          .map((s) => JSON.parse(s))
        if (!b.ok || Math.abs(b.expected - b.elapsed) > 42) throw Error('audio clock')
        resolve({ ...a, ...b })
      } catch (e) {
        reject(e)
      }
    })
  })
}
async function geometry() {
  const screen = await request('geometry')
  if (!screen?.boxes?.length || !screen.scale || screen.version !== 1) throw Error('missing layout')
  const targets = live.targets.map(({area,name}) => area + '/' + name).sort()
  if (active && targets.filter(s => s.startsWith('rail/')).length < 8) throw Error('lost controls at warmup')
  return createHash('sha256').update(JSON.stringify({ screen, scene: 2, targets })).digest('hex')
}
async function batch(product: string, tag: string, round: string, from: number, until: number) {
  if (!(fileMode ? product === 'pcm' : ['siren', 'sky'].includes(product)) ||
      ![tag, round].every((t) => /^[a-z0-9-]+$/.test(t)))
    throw Error('invalid args')
  const dir = join(qa, 'fixtures', round),
    raw = readFileSync(join(dir, 'play.json'))
  const deck = createHash('sha256').update(raw).digest('hex'),
    list = JSON.parse(raw.toString())
  const seal = JSON.parse(readFileSync(join(dir, 'seal.json'), 'utf8'))
  if (seal.play !== deck || seal.round !== round || seal.cases !== list.length) throw Error('batch inputs changed')
  const target = join(qa, fileMode ? 'diagnostics' : 'runs', tag + '-' + product + '.ndjson')
  if (existsSync(target)) throw Error('result already exists')
  if (!region()) throw Error('restore test window')
  if (product === 'sky' && voice) throw Error('Use a separate fresh process for each product')
  let build: string | undefined
  if (product === 'sky') {
    try {
      build = listenerBuild(product)
    } catch {
      throw Error('Skydive is not running on the isolated input')
    }
  }
  if (product === 'siren' && auxInput() && !voice) throw Error('unexpected listener')
  output('begin', tag, product, round, from, until)
  const preventSuspension = fileMode ? powerSaveBlocker.start('prevent-app-suspension') : undefined
  const guard = fileMode ? undefined : setInterval(() => {
    try {
      auxInput()
    } catch {
      stop()
    }
  }, 650)
  try {
    for (let i = from; i < Math.min(list.length, until) && active; i++) {
      const row = list[i]
      if (!region()) throw Error('focus lost before reset')
      recording = false
      const initial = await reset(row.initial)
      if (!active) break
      if (product === 'siren' || fileMode) await begin()
      else if (!auxInput()) throw Error('Skydive has stopped')
      if (!active) break
      await delay(360)
      if (!active) break
      const layout = await geometry()
      if (JSON.stringify(await request('status')) !== JSON.stringify(initial) || !region())
        throw Error('workspace changed during warmup')
      output('playing', i + 1, row.id)
      const audio = []
      events = []
      tzero = timestamp()
      recording = true
      let problem = ''
      try {
        for (let j = 0; j < row.audio.length && active; j++) {
          const clip = row.audio[j]
          if (!/^[a-z0-9-]+\.s16$/.test(clip.file)) throw Error('invalid file')
          const file = join(dir, clip.file)
          const raw = readFileSync(file)
          if (createHash('sha256').update(raw).digest('hex') !== clip.sha256)
            throw Error('bad clip')
          if (!fileMode) {
            const listener = listenerBuild(product)
            build ??= listener
            if (build !== listener) throw Error('active listener version changed')
          }
          const r = fileMode ? await fileClock!.play(raw) : await feed(file, device)
          audio.push({ ...r, sha256: clip.sha256, tail: r.start + clip.tail,
            ...(fileMode ? {source:'pcm'} : {listener:{product,build}}) })
          const due = r.start + clip.tail + (j + 1 < row.audio.length ? row.gap : row.window)
          while (active && timestamp() < due) {
            if (fileMode) fileClock!.verify()
            if (!region()) throw Error('test surface no longer frontmost')
            if (!current.draft || current.violations > 0) throw Error('unexpected mutation')
            await delay(60)
          }
        }
      } catch (e) {
        problem = e.message
        active = false
      }
      const final = await request('status')
      if (book && final.grid) {
        const saved = book.snapshot()
        if (saved.invalid || Object.entries(saved.cells).some(([k, v]) => final[k] !== v))
          final.unsupported = true
      }
      const result = {
        round,
        id: row.id,
        product,
        rev,
        deck,
        geometry: layout,
        sceneVersion: 2,
        traceVersion: 2,
        ...(fileMode ? { commandModel } : {}),
        initial,
        final,
        events,
        audio,
        problem,
        observedUntil: timestamp(),
        ...(product === 'siren' || fileMode
          ? { message: view.message, recognition: view.recognition, error: view.error, turn: view.turn }
          : {}),
      }
      recording = false
      quiet()
      appendFileSync(target, JSON.stringify(result) + '\n', { mode: 0o600 })
      output('trial', i + 1, row.id, JSON.stringify(final), events.length, problem)
    }
  } finally {
    recording = false
    quiet()
    clearInterval(guard)
    if (preventSuspension !== undefined) powerSaveBlocker.stop(preventSuspension)
  }
}
let running = false
app
  .whenReady()
  .then(async () => {
    await show()
    const line = createInterface({ input: process.stdin })
    line.on('line', async (s) => {
      const [op, a, b, c, d, e] = s.trim().split(/\s+/)
      if (op === 'stop') {
        stop()
        return
      }
      if (op === 'exit') {
        stop()
        app.quit()
        return
      }
      if (op === 'info') {
        output('status', region(), active, voiceReady, JSON.stringify(current))
        return
      }
      if (running) {
        output('busy')
        return
      }
      running = true
      try {
        if (op === 'load') output('preview', JSON.stringify(await reset(JSON.parse(s.slice(5)))))
        if (op === 'geometry') output('geometry', await geometry())
        if (op === 'canvas')
          output(
            'canvas info',
            JSON.stringify(await request('board', { method: 'inspect', args: {} })).slice(0, 91),
          )
        if (op === 'slots')
          output(
            'targets',
            JSON.stringify((await request('probe', { readTargets: true })).targets?.map((x) => x.name)),
          )
        if (op === 'trace') streaming = a === 'on'
        if (op === 'run') {
          active = true
          await batch(a, b, c, Number(d || 0), Number(e || 999))
          output('done', b)
        }
      } catch (error) {
        output('error', error.message.slice(0, 192))
      } finally {
        running = false
        active = false
      }
    })
    line.on('close', () => {
      if (alive) app.quit()
    })
  })
  .catch((e) => {
    output('failed', e.message)
    app.quit()
  })
app.on('before-quit', () => {
  alive = false
  stop()
  book?.close()
  voice?.dispose()
  if (voiceAvailable) accounts.stop()
})
