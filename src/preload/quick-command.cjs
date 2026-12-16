const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id)
  const input = document.querySelector('input')
  const footer = document.querySelector('footer')
  const dispatch = (action, value) => ipcRenderer.send('quick-command:action', action, value)
  let state = {}, shortcut = '', draft = ''
  function buttons() {
    const text = !state.speech && input.value.trim()
    $('send').hidden = !text
    $('mic').hidden = !!text
    $('stop').hidden = !(state.speech || state.running)
    $('send').title = state.running ? '停止当前任务并发送新指令' : '发送指令'
  }
  function submit() {
    if (state.speech || !input.value.trim()) return
    dispatch('submit', input.value)
    input.value = ''
    buttons()
    input.focus()
  }
  input.oninput = buttons
  $('send').onclick = submit
  $('mic').onclick = () => dispatch('mic')
  $('stop').onclick = () => dispatch('stop')
  $('close').onclick = () => dispatch('close')
  window.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || event.repeat) return
    if (event.key === 'Escape') dispatch(state.speech || state.running ? 'stop' : 'close')
    if (event.key === 'Enter' && event.target === input) {
      if (state.speech) dispatch('mic')
      else submit()
    }
  })
  $('status').onclick = () => {
    if (!$('status').classList.contains('long')) return
    dispatch('expand', footer.classList.toggle('expanded'))
  }
  ipcRenderer.on('quick-command:shortcut', (_, value) => {
    shortcut = value
    $('hint').textContent = value
    input.focus()
  })
  ipcRenderer.on('quick-command:state', (_, next) => {
    if (next.speech && !state.speech) draft = input.value
    if (!next.speech && state.speech) input.value = draft
    const changed = next.message !== state.message || next.speech !== state.speech
    state = next
    if (state.speech && input.value !== state.partial) {
      input.value = state.partial
      input.scrollLeft = input.scrollWidth
    }
    input.readOnly = !!state.speech
    input.placeholder = state.speech ? '请说出指令…' : state.running ? '输入新指令可中断当前操作' : '想让电脑做什么？'
    $('meter').style.setProperty('--volume', Math.min(1, state.level * 3))
    if (!changed) return
    if (footer.classList.contains('expanded')) { footer.classList.remove('expanded'); dispatch('expand', false) }
    const label = {authorizing:'正在开启麦克风', listening:'正在聆听', transcribing:'正在确认指令'}[state.speech]
    $('status').textContent = label || state.message || '随声指令'
    $('status').classList.toggle('error', !label && state.error)
    $('hint').textContent = label ? 'Esc 取消' : state.running ? 'Esc 停止' : state.message ? '' : shortcut
    $('status').classList.toggle('long', $('status').scrollWidth > $('status').clientWidth)
    $('status').title = $('status').classList.contains('long') ? '点击展开或收起' : ''
    $('mic').classList.toggle('active', !!label)
    $('mic').title = label ? '结束说话' : '点击说话，再点结束'
    $('meter').className = label ? 'active' : state.running ? 'busy' : ''
    buttons()
  })
})
