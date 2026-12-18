import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const [executable, screenshotPath] = process.argv.slice(2)
assert.ok(executable, 'Usage: node scripts/verify-packaged-linux.mjs <installed executable, unpacked executable or AppImage> [screenshot.png]')
assert.equal(process.platform, 'linux')
assert.match(process.arch, /^(?:x64|arm64)$/)
const absoluteExecutable = resolve(executable)
const verifyX11Controls = process.env.EWORK_VERIFY_X11_WINDOW_CONTROLS === '1'
const work = await mkdtemp(join(tmpdir(), 'ework-linux-smoke-'))
const resources = join(dirname(await realpath(absoluteExecutable)), 'resources')
await Promise.all(['user', 'appdata'].map(name => mkdir(join(work, name))))
const appArgs = [
  '--remote-debugging-port=0',
  '--lang=zh-CN',
  '--password-store=basic',
  '--sherlock-user-data-dir=' + join(work, 'user'),
  '--sherlock-app-data-dir=' + join(work, 'appdata'),
  '--sherlock-local-acceptance-origin=http://127.0.0.1'
]
if (verifyX11Controls) appArgs.push('--ozone-platform=x11')
const child = spawn(absoluteExecutable, appArgs, { detached: true, stdio: ['ignore', 'ignore', 'pipe'] })
let stderr = ''
let spawnError
child.on('error', error => { spawnError = error })
child.stderr.on('data', data => { stderr = (stderr + data).slice(-12000) })
const exited = once(child, 'close').catch(() => [])
let socket
let requestId = 0
const pending = new Map()
function openCdp(url) {
  const connection = new WebSocket(url)
  connection.addEventListener('message', event => {
    const response = JSON.parse(event.data)
    const reply = pending.get(response.id)
    if (!reply) return
    pending.delete(response.id)
    if (response.error) reply.reject(Error(response.error.message))
    else reply.resolve(response.result)
  })
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { connection.close(); reject(Error('CDP connection timed out')) }, 3000)
    connection.addEventListener('open', () => { clearTimeout(timeout); resolve(connection) }, { once: true })
    connection.addEventListener('error', () => { clearTimeout(timeout); reject(Error('CDP connection failed')) }, { once: true })
  })
}
function cdp(method, params = {}) {
  const id = ++requestId
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')) }, 4000)
    pending.set(id, {
      resolve: value => { clearTimeout(timeout); resolve(value) },
      reject: error => { clearTimeout(timeout); reject(error) }
    })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

try {
  if (!absoluteExecutable.endsWith('.AppImage')) {
    const python = execFileSync(join(resources, 'task-python/bin/python3'), [
      '-I', '-B', '-c', 'import lxml, numpy, openpyxl, pandas, PIL, pptx, docx; print("task Python imports OK")'
    ], { encoding: 'utf8' })
    console.log(python.trim())
    const driverVersion = execFileSync(join(resources, 'native/cua-driver-linux'), ['--version'], { encoding: 'utf8' })
    assert.match(driverVersion, /\bcua-driver \d+\.\d+\.\d+\b/)
    execFileSync(join(resources, 'linux-research-voice/sherlock-research-voice'), ['--help'], { stdio: 'pipe' })
  }
  const deadline = Date.now() + 120_000
  let state
  while (Date.now() < deadline) {
    if (spawnError) throw spawnError
    if (child.exitCode !== null || child.signalCode !== null) throw Error('Packaged client exited before the main UI was ready')
    const port = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//)?.[1]
    if (port) {
      const targets = await fetch('http://127.0.0.1:' + port + '/json/list', {
        signal: AbortSignal.timeout(4500)
      }).then(response => response.json()).catch(() => [])
      const page = targets.find(target => target.type === 'page' && /^http:\/\/127\.0\.0\.1:\d+\//.test(target.url))
      if (page) {
        socket ??= await openCdp(page.webSocketDebuggerUrl)
        const { result } = await cdp('Runtime.evaluate', {
          returnByValue: true,
          expression: `({
            shell: !!document.getElementById('sherlock-desktop-shell-style'),
            windowControls: !!document.getElementById('dsh-desktop-window-controls'),
            sidebar: !!document.querySelector('[data-dsh-sidebar-root]'),
            workspace: !!document.querySelector('.pI_x6G_centerCol'),
            failure: document.body?.innerText.includes('Failed to load plugins') ?? false
          })`
        })
        state = result.value
        if (state?.shell && state.windowControls && state.sidebar && state.workspace && !state.failure) break
      }
    }
    await delay(800)
  }
  assert.ok(state?.shell && state.windowControls && state.sidebar && state.workspace && !state.failure, 'The shared Odyssey shell and Desktop window controls did not open')
  await cdp('Runtime.evaluate', {
    expression: `document.addEventListener('keydown', event => {
      if (event.ctrlKey && event.code === 'KeyW') document.body.dataset.linuxShortcutVerified = 'true'
    }, { capture: true, once: true })`
  })
  const closeTab = { modifiers: 2, code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 }
  await cdp('Input.dispatchKeyEvent', { ...closeTab, type: 'keyDown' })
  await cdp('Input.dispatchKeyEvent', { ...closeTab, type: 'keyUp' })
  const shortcut = await cdp('Runtime.evaluate', {
    expression: "document.body.dataset.linuxShortcutVerified === 'true'", returnByValue: true
  })
  assert.equal(shortcut.result.value, true, 'Ctrl+W must reach the workspace without closing the Linux window')
  await cdp('Page.bringToFront')
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  async function evaluate(expression) {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true })
    if (exceptionDetails) throw Error(result.description || exceptionDetails.text)
    return result.value
  }
  const dismissWelcome = () => evaluate(`(() => {
    const start = document.querySelector('.ework-post-update-intro[open] .ework-post-update-intro__dismiss')
    start?.click()
    return !!start
  })()`)
  if (await dismissWelcome()) await delay(200)
  // Use an input owned by the smoke test so onboarding and workspace transitions
  // cannot replace the editor during a Chromium composition.
  const probeId = 'ework-linux-smoke-input'
  const input = `document.getElementById('${probeId}')`
  await evaluate(`(() => {
    const probe = document.createElement('textarea')
    probe.id = '${probeId}'
    probe.style = 'position:fixed;right:20px;bottom:20px;width:240px;height:60px;z-index:2147483647'
    for (const event of ['compositionstart', 'compositionupdate', 'compositionend']) {
      probe.addEventListener(event, event => { probe.dataset[event.type] = event.data })
    }
    probe.addEventListener('copy', event => { probe.dataset.copied = String(event.isTrusted) })
    probe.addEventListener('paste', event => {
      if (event.isTrusted) probe.dataset.pasted = event.clipboardData.getData('text/plain')
    })
    document.body.append(probe)
  })()`)
  const text = '中文输入'
  let composed = false
  for (let attempt = 0; attempt < 6 && !composed; attempt++) {
    const focused = await evaluate(`(() => {
      const probe = ${input}
      probe.value = ''
      for (const event of ['compositionstart', 'compositionupdate', 'compositionend']) delete probe.dataset[event]
      probe.focus({ preventScroll: true })
      return document.hasFocus() && document.activeElement === probe
    })()`)
    if (focused) {
      await cdp('Input.imeSetComposition', { text: 'shuru', selectionStart: 5, selectionEnd: 5 })
      const preedit = await evaluate(`(() => {
        const probe = ${input}
        return document.activeElement === probe && probe.value === 'shuru' &&
          probe.dataset.compositionstart === '' && probe.dataset.compositionupdate === 'shuru'
      })()`)
      if (preedit) {
        await cdp('Input.insertText', { text })
        composed = await evaluate(`(() => {
          const probe = ${input}
          return probe.value === '${text}' && probe.dataset.compositionend === '${text}'
        })()`)
      }
    }
    if (!composed) await delay(150)
  }
  assert.ok(composed, 'The packaged Chromium editor must receive and commit a Chinese IME composition')
  async function editorCommand(command) {
    // Route through Chromium's editor and platform clipboard independently of
    // app shortcuts. The clipboard data must arrive on a trusted paste event.
    const key = { key: 'F24', code: 'F24', windowsVirtualKeyCode: 135 }
    await cdp('Input.dispatchKeyEvent', { ...key, type: 'rawKeyDown', commands: [command] })
    await cdp('Input.dispatchKeyEvent', { ...key, type: 'keyUp' })
  }
  let copied = false
  let pasted
  // Wayland publishes the selection asynchronously. Re-focus if onboarding or
  // the window manager took focus while opening the workspace.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (await dismissWelcome()) await delay(200)
    await evaluate(`(() => {
      const probe = ${input}
      probe.value = '${text}'
      delete probe.dataset.copied
      delete probe.dataset.pasted
      probe.focus()
      probe.select()
    })()`)
    await editorCommand('Copy')
    const copyEvent = await evaluate(`${input}.dataset.copied`)
    copied ||= copyEvent === 'true'
    if (copyEvent !== 'true') continue
    await delay(100)
    await evaluate(`(() => { const probe = ${input}; probe.focus(); probe.value = '' })()`)
    await editorCommand('Paste')
    for (let delivery = 0; delivery < 8; delivery++) {
      pasted = await evaluate(`[${input}.value, ${input}.dataset.pasted]`)
      if (pasted[0] === text && pasted[1] === text) break
      await delay(100)
    }
    if (pasted[0] === text && pasted[1] === text) break
  }
  assert.ok(copied, 'Chromium must dispatch a trusted copy event')
  assert.deepEqual(pasted, [text, text], 'Chromium must round-trip Unicode through the desktop clipboard')
  await evaluate(`${input}.remove()`)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: false })
  if (screenshotPath) {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    await writeFile(screenshotPath, Buffer.from(data, 'base64'))
  }
  console.log('Linux ' + process.arch + ' launched the packaged workspace and passed Chromium IME composition and Unicode clipboard checks.')

  if (verifyX11Controls) {
    const xdotool = (...args) => execFileSync('xdotool', args, { encoding: 'utf8', timeout: 4000 }).trim()
    const id = xdotool('getactivewindow')
    const property = (name, format) => execFileSync('xprop', ['-id', id, ...(format ? ['-f', name, format] : []), name], { encoding: 'utf8', timeout: 4000 })
    assert.match(property('WM_CLASS'), /com\.evanarts\.sherlock/)
    assert.match(property('_NET_FRAME_EXTENTS'), /0, 0, 0, 0|not found/, 'The system must not add a title bar')
    // Window-manager decorations and Chromium's client-side GTK insets are independent.
    assert.match(property('_GTK_FRAME_EXTENTS'), /0, 0, 0, 0\s*$|not found|no such atom/, 'No GTK resize border should surround the content')
    if (process.env.EWORK_VERIFY_X11_DDE_HINT === '1') {
      assert.match(property('_DEEPIN_NO_TITLEBAR', '8c'), /= 1\s*$/, 'The DDE window hint must be set on the app window')
    }

    async function waitFor(read, message) {
      for (let attempt = 0; attempt < 40; attempt++) {
        if (await read()) return
        await delay(125)
      }
      assert.fail(message)
    }
    const outerClick = async (x, y) => {
      const scale = await evaluate('devicePixelRatio')
      xdotool('mousemove', '--window', id, String(Math.round(x * scale)), String(Math.round(y * scale)), 'click', '1')
    }
    const nativeState = name => property('_NET_WM_STATE').includes('_NET_WM_STATE_' + name)
    const host = 'document.getElementById("dsh-desktop-window-controls")'
    await waitFor(() => evaluate(`${host}.dataset.fullscreen === 'false'`), 'The controls must know the initial window state')
    await evaluate(`if (!document.querySelector('[data-dsh-frame]').hasAttribute('data-sidebar-collapsed')) document.querySelector('.hHd-Xa_toggle').click()`)
    await waitFor(() => evaluate(`(() => {
      const rail = document.querySelector('.hHd-Xa_collapsed')
      const host = ${host}
      const search = rail?.querySelector('[data-sidebar-session-search]')
      return !!search && rail.getBoundingClientRect().width >= host.getBoundingClientRect().right &&
        search.getBoundingClientRect().top >= host.getBoundingClientRect().bottom
    })()`), 'All three controls must fit above the collapsed sidebar actions')
    assert.equal(await evaluate(`getComputedStyle(${host}).webkitAppRegion`), 'no-drag')

    assert.equal(nativeState('FULLSCREEN'), false)
    if (process.env.EWORK_VERIFY_X11_DOCK === '1') {
      assert.equal(await evaluate('screen.availHeight < screen.height'), true, 'The test dock must reserve screen space')
    }
    // Maximize using the window manager before clicking green. The user can
    // reach this state through their desktop shortcuts or taskbar controls.
    execFileSync('wmctrl', ['-ir', '0x' + Number(id).toString(16), '-b', 'add,maximized_vert,maximized_horz'], { timeout: 4000 })
    await waitFor(() => nativeState('MAXIMIZED_HORZ'), 'The window manager must maximize the client')
    await outerClick(52, 8)
    await waitFor(async () => nativeState('FULLSCREEN') && await evaluate(`${host}.dataset.fullscreen === 'true'`), 'A native click on green must enter monitor fullscreen')
    assert.equal(await evaluate('innerWidth === screen.width && innerHeight === screen.height'), true)
    await outerClick(58, 15)
    await waitFor(async () => !nativeState('FULLSCREEN') && await evaluate(`${host}.dataset.fullscreen === 'false'`), 'A second native click on green must restore the window')
    await outerClick(38, 15)
    await waitFor(() => nativeState('HIDDEN'), 'A native click on yellow must minimize the window')
    xdotool('windowactivate', '--sync', id)
    await waitFor(() => !nativeState('HIDDEN'), 'The window must restore from the desktop taskbar')
    await outerClick(18, 15)
    const closed = await Promise.race([exited.then(() => true), delay(5000, undefined, { ref: false }).then(() => false)])
    assert.ok(closed, 'A native click on red must close the Linux client')
    console.log('The collapsed sidebar and native X11 fullscreen, minimize and close controls passed.')
  }
} catch (error) {
  console.error(stderr.replace(/ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+/g, '[local DevTools endpoint]'))
  throw error
} finally {
  socket?.close()
  function stop(signal) {
    if (child.pid) try { process.kill(-child.pid, signal) } catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
  }
  stop('SIGTERM')
  await Promise.race([exited, delay(5000, undefined, { ref: false }).then(() => stop('SIGKILL'))])
  await exited
  await rm(work, { recursive: true, force: true })
}
