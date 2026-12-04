import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const integer = (minimum, maximum = 0xffffffff) => ({ type: 'integer', minimum, maximum })
const choices = (...values) => ({ type: 'string', enum: values })
const target = { pid: integer(1), window_id: integer(1) }
const observation = { ...target, capture_id: { type: 'string', maxLength: 36 } }
const point = { x: integer(0, 8191), y: integer(0, 8191) }
const tools = [
  tool('list_windows', '列出当前用户可以操作的窗口，包含 pid、window_id、标题和前台状态。', {}),
  tool('bring_to_front', '仅在用户授权切换前台时激活 list_windows 返回的窗口。Windows 拒绝激活时，请由用户切换。', target),
  tool('get_window_state', '获取指定前台窗口的截图与 capture_id。坐标从截图左上角开始，以图片像素计。', target),
  tool('click', '在最新窗口截图中的位置点击。', { ...observation, ...point, button: choices('left', 'right'), count: integer(1, 2) }, ['button', 'count']),
  tool('type_text', '向截图时已聚焦的窗口元素输入 Unicode 文本。换行或 Tab 请单独调用 press_key。', { ...observation, text: { type: 'string', maxLength: 1024 } }),
  tool('press_key', '向截图时已聚焦的窗口元素按键。支持 A–Z、0–9、Enter、Escape、Tab、Backspace、Delete、Insert、Home、End、PageUp、PageDown、箭头、Space、F1–F11。', {
    ...observation, key: { type: 'string', maxLength: 16 }, modifier: choices('control', 'shift', 'control+shift')
  }, ['modifier']),
  tool('scroll', '在最新窗口截图中的位置滚动。', { ...observation, ...point, direction: choices('up', 'down', 'left', 'right'), steps: integer(1, 8) })
]

function tool(name, description, properties, optional = []) {
  return { name, description, inputSchema: {
    type: 'object', properties, required: Object.keys(properties).filter(key => !optional.includes(key)), additionalProperties: false
  } }
}

function matches(value, schema) {
  if (!schema) return false
  if (schema.type === 'integer') return Number.isSafeInteger(value) && value >= schema.minimum && value <= schema.maximum
  return typeof value === 'string' && value.length > 0
    && (schema.enum ? schema.enum.includes(value) : value.length <= schema.maxLength)
}

const messages = {
  desktop: 'Windows 桌面已锁定或当前会话不可用。请在已解锁的桌面重试。',
  target: '目标窗口不可用。请使用 list_windows 重新选择当前用户的普通应用窗口。',
  foreground: '目标不在前台。请在用户授权下切换到指定窗口，再重新观察。',
  screenshot: '当前应用的窗口截图不可用。请检查窗口是否可见且支持截图。',
  stale: '请用 get_window_state 获取此窗口的最新截图后重试。',
  focus: '窗口的输入焦点已变化或无法确认。请点击准确输入区，再重新观察。',
  protected: '此应用或输入区域受到 Windows 保护。请由用户在界面中完成操作。',
  position: '截图坐标超出窗口、窗口已移动或目标位置被挡住。请重新观察。',
  user_input: '检测到鼠标或修饰键仍被按住。请松开后重新观察。',
  arguments: 'Windows 电脑控制的参数无效。',
  unavailable: 'Windows 电脑控制暂不可用。请在当前图形会话重试。',
  rejected: 'Windows 拒绝了输入。请重新观察当前窗口。',
  unverified: 'Windows 可能已收到部分输入或窗口已经变化。先重新观察，避免重复输入。'
}
const mutations = new Set(['click', 'type_text', 'press_key', 'scroll'])
const unverified = { mutation_dispatched: true, state: 'dispatched_unverified' }
const guidance = 'Windows 电脑控制使用当前用户的前台窗口。仅操作用户授权的应用和界面。先 list_windows，'
  + '选择准确的 pid 和 window_id；经用户授权才可切换前台，然后用 get_window_state 获取截图。'
  + '每个 capture_id 只能执行一次输入，键盘操作也需要当前截图。坐标只使用截图像素。'
  + '输入投递后用新截图核对结果，结果未知时避免重复。系统授权及密码输入由用户处理。'
  + '完成或用户要求停止时释放桌面。停止快捷键为 Ctrl+Shift+F12。'

export async function createWindowsBackend({ nativeDirectory, signal, hostPid }) {
  if (!Number.isSafeInteger(hostPid) || hostPid <= 0) throw Error(messages.unavailable)
  signal?.throwIfAborted()
  const env = Object.fromEntries(['SystemRoot', 'WINDIR', 'TEMP', 'TMP']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]))
  const child = spawn(join(nativeDirectory, 'ework-computer-use-win.exe'), [String(hostPid)],
    { windowsHide: true, env, stdio: ['pipe', 'pipe', 'pipe'] })
  const lines = createInterface({ input: child.stdout })
  let connected = true, request, nextId = 0
  function disconnect() {
    if (!connected) return
    connected = false
    request?.reject(Error(messages.unavailable))
    request = undefined
    lines.close()
    child.kill()
  }
  child.on('error', disconnect)
  child.on('exit', disconnect)
  child.stdin.on('error', disconnect)
  child.stderr.resume()
  lines.on('line', line => {
    try {
      const response = JSON.parse(line)
      if (!request || response.id !== request.id) throw Error()
      const previous = request
      request = undefined
      previous.resolve(response)
    } catch { disconnect() }
  })
  async function dispatch(name, args, signal) {
    signal?.throwIfAborted()
    if (!connected || request) throw Error(messages.unavailable)
    const abort = () => disconnect()
    const timeout = setTimeout(disconnect, 12000)
    timeout.unref()
    signal?.addEventListener('abort', abort, { once: true })
    try {
      return await new Promise((resolve, reject) => {
        const id = ++nextId
        request = { id, resolve, reject }
        child.stdin.write(JSON.stringify({ id, name, args }) + '\n')
      })
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      signal?.throwIfAborted()
    }
  }
  try {
    const probe = await dispatch('probe', {}, signal)
    if (probe.error) throw Error(messages[probe.error] ?? messages.unavailable)
    if (probe.data?.protocol !== 1) throw Error(messages.unavailable)
    return {
      tools, guidance,
      get connected() { return connected },
      async call(name, args, signal) {
        const schema = tools.find(item => item.name === name)?.inputSchema
        if (!schema || !args || typeof args !== 'object' || Array.isArray(args)
          || !Object.entries(args).every(([key, value]) => Object.hasOwn(schema.properties, key) && matches(value, schema.properties[key]))
          || !schema.required.every(key => Object.hasOwn(args, key))) throw Error('请使用 tools 返回的 Windows 电脑控制参数')
        let response
        try { response = await dispatch(name, args, signal) }
        catch (error) {
          signal?.throwIfAborted()
          if (!mutations.has(name)) throw error
          return { isError: true, content: [{ type: 'text', text: messages.unverified }], _meta: unverified }
        }
        const data = response.data
        if (response.error) {
          const mayHaveDispatched = response.error === 'unverified'
          return { isError: true, content: [{ type: 'text', text: messages[response.error] ?? messages.unavailable }],
            ...(mayHaveDispatched ? { _meta: unverified } : {}) }
        }
        const content = response.image
          ? [{ type: 'image', mimeType: 'image/jpeg', data: response.image }]
          : data?.mutation_dispatched
            ? [{ type: 'text', text: '输入已投递，请重新观察目标窗口核对结果。' }]
            : []
        return { content, structuredContent: data,
          ...(data?.mutation_dispatched ? { _meta: unverified } : {}) }
      },
      async close() { disconnect() }
    }
  } catch (error) {
    disconnect()
    throw error
  }
}
