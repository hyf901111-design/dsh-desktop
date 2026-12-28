const { ipcRenderer } = require('electron')
const { createCommandBorder } = require('./command-border.ts')
const { createCommandMarkMotion } = require('./command-mark.ts')

window.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id)
  const reply = $('reply')
  if (reply) {
    ipcRenderer.on('quick-command:reply', (_, line) => {
      reply.textContent = typeof line === 'string' ? line : ''
    })
    return
  }
  const close = $('close')
  if (close) {
    close.onclick = () => window.close()
    return
  }
  const input = document.querySelector('input')
  const main = document.querySelector('main')
  const mark = createCommandMarkMotion($('mark'))
  const border = createCommandBorder($('border'))
  main.classList.toggle('solid', process.platform !== 'darwin')
  const dispatch = (action, value) => ipcRenderer.send('quick-command:action', action, value)
  let state = {}, shortcut = '', draft = '', cloud = false

  ipcRenderer.once('quick-command:activate', () => {
    if (!state.speech) border.appear()
  })

  function expand(yes) {
    if (main.classList.contains('expanded') === yes) return
    main.classList.toggle('expanded', yes)
    $('more').setAttribute('aria-expanded', String(yes))
    $('more').title = yes ? '收起结果' : '展开结果'
    $('full').hidden = !yes
    $('full').textContent = yes ? (state.workResults?.join('\n') || state.message) : ''
    dispatch('expand', yes)
  }

  function render() {
    const text = !state.speech && !!input.value.trim()
    const message = input.value || state.speech && state.speech !== 'listening' ? '' : state.speechHint || state.message || ''
    input.placeholder = message ? '' : state.speech ? ({authorizing:'正在开启麦克风…', listening:state.onlineOnly ? '请说，停顿后执行' : state.streaming || state.recognition === 'cloud' && state.cloudTurn === state.turn ? '正在聆听 · 豆包 Seed ASR' : state.recognition === 'fallback' ? '正在聆听 · 本机识别' : '正在聆听…', transcribing:'正在识别…'})[state.speech]
      : '控制电脑'
    $('send').hidden = !text
    const online = $('online')
    online.hidden = text || !!state.running || process.platform !== 'darwin' || !cloud || (!!state.speech && !state.onlineOnly)
    online.disabled = !!state.onlineOnly && state.speech !== 'listening'
    online.setAttribute('aria-pressed', String(!!state.onlineOnly))
    online.querySelector('span').textContent = !state.onlineOnly ? '在线单句' : state.speech === 'listening' ? '说完了' : '在线'
    online.querySelector('span').hidden = !!message && !state.onlineOnly
    online.setAttribute('aria-label',state.onlineOnly ? '结束录音并在线识别' : '在线单句')
    online.title = state.onlineOnly ? '结束录音并识别本句，按 Esc 取消' :
      '仅用豆包在线识别本句 · 可打开 EWork 页面、切换侧栏或筛选列表，停顿后执行'
    $('mic').hidden = text || !!state.onlineOnly
    $('stop').hidden = !(state.speech || state.running)
    $('send').title = state.running ? '停止当前任务并发送新指令' : '发送指令'
    $('mic').classList.toggle('active', !!state.speech)
    // A previous cloud result does not establish the next phrase's source.
    $('mic').dataset.source = !state.speech ? '' : state.streaming ? 'streaming' : state.recognition || ''
    // Non-persistent turn counters distinguish a delayed cloud result
    // from the phrase currently being spoken, without keeping transcripts.
    $('mic').dataset.turn = String(state.turn ?? 0)
    $('mic').dataset.cloudTurn = String(state.cloudTurn ?? 0)
    const recognition = state.recognition === 'cloud' ? ' · 豆包 Seed ASR 已返回 ' + state.cloudResults + ' 次结果'
      : state.recognition === 'paired' ? ' · 本机双路核对完成'
      : state.recognition === 'waiting' ? ' · 等待豆包识别结果' : state.recognition === 'fallback' ? ' · 本次使用本机识别' : ''
    $('mic').title = state.speech ? '停止监听' + recognition + (state.streaming ? ' · 豆包 Seed ASR 流式识别中' : '') :
      (shortcut ? '连续语音控制 · '+shortcut : '快捷键被占用，点击说话') + (cloud ? ' · 含本机识别，仅在线请点云朵' : '')
    $('status').textContent = message
    $('status').dataset.result = message && !state.speechHint && state.error ? 'error' : ''
    $('status').classList.toggle('busy', !!state.running)
    $('more').hidden = true
    const history = state.workResults?.length > 1 || (state.running && state.workResults?.length)
    $('more').hidden = !!state.speechHint || !message || (!history && $('status').scrollWidth <= $('status').clientWidth)
    if (history) $('more').title = '查看最近的操作结果'
    if ($('more').hidden) expand(false)
  }

  function submit() {
    if (state.speech || !input.value.trim()) return
    dispatch('submit', input.value)
    input.value = ''
    render()
  }
  input.addEventListener('pointerdown', event => {
    if (event.isTrusted && !input.readOnly && event.button === 0) dispatch('edit')
  })
  input.oninput = render
  $('send').onclick = submit
  $('online').onclick = () => { if (cloud && !$('online').hidden) dispatch('online') }
  $('mic').onclick = () => dispatch('mic')
  $('stop').onclick = () => dispatch('stop')
  $('more').onclick = () => expand($('full').hidden)
  window.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || event.repeat) return
    if (event.key === 'Escape') {
      if (state.speech || state.running) dispatch('stop')
      else if (!$('full').hidden) expand(false)
      else dispatch('close')
    }
    if (event.key === 'Enter' && event.target === input) {
      if (state.speech) dispatch(state.onlineOnly ? 'online' : 'mic')
      else submit()
    }
  })
  ipcRenderer.on('quick-command:shortcut', (_, value, useCloud) => {
    shortcut = value
    cloud = useCloud === true
    render()
  })
  ipcRenderer.on('quick-command:state', (_, next) => {
    const previous = state
    state = next
    if (state.speech && !previous.speech) {
      border.stop()
      draft = input.value
      input.readOnly = true
    }
    if (!state.speech && previous.speech) {
      input.readOnly = false
      input.value = draft
    }
    if (state.speech || previous.speech) mark.update(state.speech, state.level)
    if (state.speech && input.value !== state.partial) {
      input.value = state.partial
      input.scrollLeft = input.scrollWidth
    }
    if (state.error === previous.error && state.streaming === previous.streaming && state.recognition === previous.recognition && state.cloudResults === previous.cloudResults && state.turn === previous.turn && !!state.partial === !!previous.partial && state.speechHint === previous.speechHint && state.message === previous.message && state.workResults?.length === previous.workResults?.length && state.workResults?.[0] === previous.workResults?.[0] && state.speech === previous.speech && state.running === previous.running) return
    expand(false)
    render()
  })
  window.addEventListener('pagehide', () => {mark.dispose(); border.stop()}, { once:true })
})
