const { ipcRenderer } = require('electron')
const { mountGenerationStrands } = require('./app-factory/generation-strands.ts')

window.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id)
  const close = $('close')
  if (close) {
    close.onclick = () => window.close()
    return
  }
  const input = document.querySelector('input')
  const main = document.querySelector('main')
  const sphere = document.querySelector('canvas')
  const motion = window.matchMedia('(prefers-reduced-motion:reduce)')
  main.classList.toggle('solid', process.platform !== 'darwin')
  const dispatch = (action, value) => ipcRenderer.send('quick-command:action', action, value)
  let state = {}, shortcut = '', draft = '', disposeSphere

  function expand(yes) {
    if (main.classList.contains('expanded') === yes) return
    main.classList.toggle('expanded', yes)
    $('more').setAttribute('aria-expanded', String(yes))
    $('more').title = yes ? '收起结果' : '展开结果'
    $('full').hidden = !yes
    $('full').textContent = yes ? state.message : ''
    dispatch('expand', yes)
  }

  function render() {
    const text = !state.speech && !!input.value.trim()
    const message = state.speech || input.value ? '' : state.message || ''
    const idle = !text && !state.speech && !message
    input.placeholder = state.speech ? ({authorizing:'正在开启麦克风…', listening:'正在聆听…', transcribing:'正在识别…'})[state.speech]
      : message ? '' : shortcut.startsWith('⌃') ? '输入指令或按住说话' : '输入指令或点击说话'
    $('hint').textContent = idle ? shortcut : ''
    $('hint').hidden = !idle || !shortcut
    $('send').hidden = !text
    $('mic').hidden = text
    $('stop').hidden = !(state.speech || state.running)
    $('send').title = state.running ? '停止当前任务并发送新指令' : '发送指令'
    $('mic').classList.toggle('active', !!state.speech)
    $('mic').title = state.speech ? '结束说话' : shortcut ? '点击说话，再点结束' : '快捷键被占用，点击说话'
    $('status').textContent = message
    $('status').classList.toggle('busy', !!state.running)
    $('more').hidden = true
    $('more').hidden = !message || $('status').scrollWidth <= $('status').clientWidth
    if ($('more').hidden) expand(false)
  }

  function submit() {
    if (state.speech || !input.value.trim()) return
    dispatch('submit', input.value)
    input.value = ''
    render()
    input.focus()
  }
  input.oninput = render
  $('send').onclick = submit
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
      if (state.speech) dispatch('mic')
      else submit()
    }
  })
  ipcRenderer.on('quick-command:shortcut', (_, value) => {
    shortcut = value
    render()
    input.focus()
  })
  ipcRenderer.on('quick-command:state', (_, next) => {
    const previous = state
    state = next
    if (state.speech && !previous.speech) {
      draft = input.value
      input.readOnly = true
      $('mark').classList.add('voice')
      disposeSphere = mountGenerationStrands(sphere, motion, () => state.level || 0)
    }
    if (!state.speech && previous.speech) {
      disposeSphere?.()
      disposeSphere = undefined
      $('mark').classList.remove('voice')
      input.readOnly = false
      input.value = draft
    }
    if (state.speech) {
      const amount = Math.sqrt(Math.max(0, Math.min(1, state.level * 2.6)))
      sphere.style.setProperty('--size', String(motion.matches ? 1 : .84 + .29 * amount))
      if (input.value !== state.partial) {
        input.value = state.partial
        input.scrollLeft = input.scrollWidth
      }
    }
    if (state.message === previous.message && state.speech === previous.speech && state.running === previous.running) return
    expand(false)
    render()
  })
  window.addEventListener('pagehide', () => disposeSphere?.(), { once:true })
})
