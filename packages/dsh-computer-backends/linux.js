import { randomUUID } from 'node:crypto'
import { isAbsolute, join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const graphicalVariables = [
  'DISPLAY', 'XAUTHORITY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XDG_SESSION_TYPE',
  'XDG_CURRENT_DESKTOP', 'XDG_SESSION_DESKTOP', 'XDG_DATA_HOME', 'XDG_DATA_DIRS',
  'DBUS_SESSION_BUS_ADDRESS', 'AT_SPI_BUS_ADDRESS', 'SWAYSOCK', 'HYPRLAND_INSTANCE_SIGNATURE', 'NIRI_SOCKET'
]
const targetTools = {
  click: ['x', 'y', 'button', 'count', 'modifier', 'element_token', 'capture_id'],
  type_text: ['text', 'element_token', 'x', 'y', 'delay_ms'],
  press_key: ['key', 'modifiers', 'element_token', 'x', 'y'],
  hotkey: ['keys', 'element_token', 'x', 'y'],
  scroll: ['direction', 'by', 'amount', 'element_token', 'x', 'y'],
  drag: ['from_x', 'from_y', 'to_x', 'to_y', 'duration_ms', 'steps', 'modifier', 'button']
}
const exposed = {
  list_apps: [],
  list_windows: ['pid', 'app', 'on_screen_only'],
  get_window_state: ['pid', 'window_id', 'max_elements', 'max_depth', 'query'],
  get_desktop_state: [],
  bring_to_front: ['pid', 'window_id'],
  set_value: ['pid', 'window_id', 'element_token', 'value', 'delivery_mode'],
  invoke_menu: ['pid', 'window_id', 'path', 'delivery_mode'],
  ...Object.fromEntries(Object.entries(targetTools).map(([name, fields]) => [name, ['target', 'delivery_mode', ...fields]]))
}
const reads = new Set(['list_apps', 'list_windows', 'get_window_state', 'get_desktop_state'])
const descriptions = {
  get_desktop_state: '获取当前桌面截图，仅用于检查界面。输入操作必须使用单个窗口的新观察。',
  bring_to_front: '激活已观察到的准确窗口。只有用户授权切换前台时使用。',
  launch_app: '启动 list_apps 中已安装的应用。只有用户授权启动应用时使用。'
}
const windowTarget = {
  type: 'object', properties: {
    kind: { type: 'string', enum: ['window'] },
    pid: { type: 'integer', minimum: 1 },
    window_id: { type: 'integer', minimum: 1 }
  }, required: ['kind', 'pid', 'window_id'], additionalProperties: false
}
const deliveryMode = { type: 'string', enum: ['background', 'foreground'], default: 'background',
  description: '后台优先。只有用户授权使用前台且最新截图确认目标后，才能选择 foreground。' }
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value)
const positiveInteger = value => Number.isSafeInteger(value) && value > 0
const hasWindow = value => positiveInteger(value?.pid) && value.pid <= 0xffffffff && positiveInteger(value.window_id)

function transportEnvironment() {
  const { WAYLAND_DISPLAY: wayland, XDG_RUNTIME_DIR: runtime, XDG_SESSION_TYPE: session, DISPLAY: x11 } = process.env
  const nativeWayland = session !== 'x11' && !!wayland && (isAbsolute(wayland) || !!runtime && isAbsolute(runtime))
  if (!nativeWayland && (session === 'wayland' || !x11)) throw Error('电脑控制需要登录有效的 Linux 图形会话')
  return {
    ...Object.fromEntries(graphicalVariables.filter(key => process.env[key]).map(key => [key, process.env[key]])),
    CUA_DRIVER_RS_ENABLE_WAYLAND: nativeWayland ? '1' : '0',
    CUA_DRIVER_PERMISSION_MODE: 'standard',
    CUA_DRIVER_RS_TELEMETRY_ENABLED: 'false',
    CUA_TELEMETRY_ENABLED: 'false',
    CUA_DRIVER_RS_UPDATE_CHECK: 'false'
  }
}

function projectTool(tool) {
  const name = tool.name
  if (name === 'launch_app' && tool.inputSchema.properties?.launch_path) {
    return { name, description: descriptions[name], inputSchema: {
      type: 'object', properties: { app_id: { type: 'string', description: 'list_apps 返回的已安装应用 bundle_id。' } },
      required: ['app_id'], additionalProperties: false
    } }
  }
  if (!Object.hasOwn(exposed, name)) return undefined
  const native = tool.inputSchema.properties ?? {}
  if (Object.hasOwn(targetTools, name) && (!native.target || !native.delivery_mode)) return undefined
  const properties = Object.fromEntries(exposed[name].filter(key => Object.hasOwn(native, key)).map(key => [key, native[key]]))
  if (properties.target) properties.target = windowTarget
  if (properties.delivery_mode) properties.delivery_mode = deliveryMode
  if (properties.x || name === 'drag') {
    properties.capture_id = {
      type: 'string', description: '使用窗口截图坐标时，必须传入 get_window_state 返回的最新 capture_id。'
    }
  }
  const required = (tool.inputSchema.required ?? []).filter(key => Object.hasOwn(properties, key))
  if (properties.target) required.push('target')
  if (['get_window_state', 'bring_to_front', 'set_value', 'invoke_menu'].includes(name)) {
    if (!properties.pid || !properties.window_id) return undefined
    for (const key of ['pid', 'window_id']) if (!required.includes(key)) required.push(key)
  }
  if (name === 'set_value' && !required.includes('element_token')) required.push('element_token')
  return { name, description: descriptions[name] ?? tool.description, inputSchema: {
    type: 'object', properties, required, additionalProperties: false
  } }
}

function rememberWindow(result, target) {
  const state = result.structuredContent
  if (result.isError || !state || state.pid !== target.pid || state.window_id !== target.window_id) return undefined
  const hasImage = state.screenshot_frame_valid === true && typeof state.capture_id === 'string'
    && result.content.some(item => item.type === 'image')
  return {
    pid: target.pid, window_id: target.window_id,
    snapshot: typeof state.snapshot_id === 'string' ? state.snapshot_id : undefined,
    capture: hasImage ? state.capture_id : undefined,
    width: hasImage ? state.screenshot_width : undefined,
    height: hasImage ? state.screenshot_height : undefined
  }
}

function validateAction(name, args, window) {
  const target = args.target ?? args
  if (!hasWindow(target) || args.target && (target.kind !== 'window' || Object.keys(target).length !== 3)) {
    throw Error('桌面输入需要准确的已观察窗口；请指定 pid 和 window_id')
  }
  if (!window || target.pid !== window.pid || target.window_id !== window.window_id) {
    throw Error('请先用 get_window_state 观察此窗口，再执行操作')
  }
  if (args.delivery_mode !== undefined && !deliveryMode.enum.includes(args.delivery_mode)) throw Error('不支持此输入方式')
  if (args.element_token !== undefined && (!window.snapshot || typeof args.element_token !== 'string'
    || !args.element_token.startsWith(window.snapshot + ':') || !/^\d+$/.test(args.element_token.slice(window.snapshot.length + 1)))) {
    throw Error('请使用最新观察返回的窗口元素标识')
  }
  const points = name === 'drag' ? [[args.from_x, args.from_y], [args.to_x, args.to_y]]
    : args.x !== undefined || args.y !== undefined ? [[args.x, args.y]] : []
  if (points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || !window.capture
    || !(x >= 0 && x < window.width && y >= 0 && y < window.height))) throw Error('请使用最新窗口截图内的像素坐标')
  if ((points.length > 0 || args.capture_id !== undefined) && args.capture_id !== window.capture) {
    throw Error('请使用此窗口最新截图的 capture_id')
  }
  if (args.element_token !== undefined && points.length) throw Error('元素操作和截图坐标只能选择一种')
  if ((args.delivery_mode === 'foreground' || name === 'bring_to_front') && !window.capture) throw Error('没有窗口截图，无法确认前台目标')
  if (!window.capture && !args.element_token && !(name === 'invoke_menu' && window.snapshot)) {
    throw Error('此环境未返回窗口截图；请用已观察到的应用辅助功能元素')
  }
}

export async function createLinuxBackend({ nativeDirectory, signal }) {
  const env = transportEnvironment()
  const transport = new StdioClientTransport({
    command: join(nativeDirectory, 'cua-driver-linux'), args: ['mcp', '--direct'], env, stderr: 'pipe'
  })
  transport.stderr?.on('data', () => {})
  const client = new Client({ name: 'ework-computer-use', version: '0.1.0' })
  const session = `ework-${randomUUID()}`
  const applications = new Map()
  let observed
  let connected = false
  client.onclose = () => { connected = false }
  try {
    await client.connect(transport, { signal, timeout: 30000 })
    connected = true
    const catalog = await client.listTools({}, { signal, timeout: 30000 })
    const tools = catalog.tools.map(projectTool).filter(Boolean)
    const nativeCaptureID = new Set(catalog.tools.filter(tool => tool.inputSchema.properties?.capture_id).map(tool => tool.name))
    if (!['list_windows', 'get_window_state'].every(name => tools.some(tool => tool.name === name))) {
      throw Error('Linux 桌面驱动未提供窗口发现与观察')
    }
    const dispatch = (name, args, signal) => client.callTool({ name, arguments: { ...args, session } },
      undefined, { signal, timeout: 60000 })
    return {
      tools,
      guidance: `Linux Cua Driver。当前为 ${env.CUA_DRIVER_RS_ENABLE_WAYLAND === '1' ? 'Wayland（窗口观察和输入受合成器及系统授权限制）' : 'X11（窗口和应用支持的后台输入，或经用户授权的前台输入）'}。先 list_windows，再用 pid 和 window_id 调用 get_window_state；使用最新的窗口截图或元素标识。每次执行后重新观察确认。后台受限时，不得自动切换前台或重复未知结果的输入。系统授权由用户在系统界面完成。`,
      get connected() { return connected },
      async call(name, args, signal) {
        if (!connected) throw Error('桌面驱动已断开。请先 tools 重新连接并观察')
        const tool = tools.find(tool => tool.name === name)
        if (!tool) throw Error('当前电脑控制插件没有提供此工具')
        const schema = tool.inputSchema
        if (!isRecord(args) || Object.keys(args).some(key => !Object.hasOwn(schema.properties, key))
          || schema.required.some(key => !Object.hasOwn(args, key))) throw Error('请使用 tools 返回的工具参数')

        if (name === 'launch_app') {
          const launchPath = applications.get(args.app_id)
          if (!launchPath) throw Error('请先用 list_apps 选择一个已安装的应用')
          observed = undefined
          return dispatch(name, { launch_path: launchPath }, signal)
        }
        if (name === 'get_window_state') {
          if (!hasWindow(args)) throw Error('请先用 list_windows 选择准确的 pid 和 window_id')
          observed = undefined
          const result = await dispatch(name, { ...args, max_image_dimension: 0 }, signal)
          observed = rememberWindow(result, args)
          return result
        }
        if (reads.has(name)) {
          if (name === 'get_desktop_state') observed = undefined
          const result = await dispatch(name, args, signal)
          if (name === 'list_apps') {
            applications.clear()
            for (const app of result.structuredContent?.apps ?? []) {
              if (app.kind === 'desktop' && typeof app.bundle_id === 'string' && typeof app.launch_path === 'string') {
                applications.set(app.bundle_id, app.launch_path)
              }
            }
          }
          return result
        }
        validateAction(name, args, observed)
        observed = undefined
        const nativeArgs = { ...args }
        if (schema.properties.delivery_mode) nativeArgs.delivery_mode ??= 'background'
        if (!nativeCaptureID.has(name)) delete nativeArgs.capture_id
        return dispatch(name, nativeArgs, signal)
      },
      async close() {
        connected = false
        await client.close()
      }
    }
  } catch (error) {
    await client.close().catch(() => {})
    throw error
  }
}
