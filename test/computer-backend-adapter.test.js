import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const native = vi.hoisted(() => {
  const fixture = { call: vi.fn(), transport: vi.fn(), control: vi.fn(), tools: [] }
  const clientModule = () => ({ Client: class {
    async connect() {} async close() {} async listTools() { return { tools: fixture.tools } }
    callTool(...args) { return fixture.call(...args) }
  } })
  const transportModule = () => ({ StdioClientTransport: class {
    constructor(options) { fixture.transport(options) }
  } })
  return { fixture, clientModule, transportModule }
})
vi.mock('@modelcontextprotocol/sdk/client/index.js', native.clientModule)
vi.mock('node:module',async importOriginal=>{
  const original=await importOriginal()
  return {...original,createRequire:source=>{
    const load=original.createRequire(source)
    return path=>path==='/native/computer-launch.node' ? {performBrowserControl:native.fixture.control} : load(path)
  }}
})
vi.mock('@modelcontextprotocol/sdk/client/stdio.js', native.transportModule)
vi.mock('../packages/dsh-computer-backends/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js', native.clientModule)
vi.mock('../packages/dsh-computer-backends/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js', native.transportModule)
import { createBackend } from '../packages/dsh-computer-backends/index.js'
const fixture = native.fixture
beforeEach(() => {
  fixture.tools = ['image', 'see', 'click', 'press', 'paste', 'dock', 'window', 'app'].map(name => ({ name, description: name,
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'launch', 'focus', 'restore', 'quit', 'hide'] } } } }))
  fixture.call.mockReset().mockResolvedValue({ content: [] })
  fixture.transport.mockClear()
  fixture.control.mockReset()
})
afterEach(() => vi.unstubAllEnvs())
it('rejects ambiguous desktop coordinates before dispatching input',async()=>{
 const backend=await createBackend('peekaboo',{nativeDirectory:'/native'})
 await expect(backend.call('click',{coords:'200,300',coordinate_space:'global_display_points',foreground:true})).rejects.toThrow(/坐标/)
 expect(fixture.call).not.toHaveBeenCalled()
 fixture.call.mockResolvedValueOnce({_meta:{coordinate_context:{reference_id:'fresh'},target_receipt:{pid:42,window_id:1}},content:[]})
 await backend.call('see',{app_target:'owned',window_id:1})
 await backend.call('click',{coords:'200,300',coordinate_space:'image_pixels',coordinate_reference:'fresh',foreground:true})
 expect(fixture.call.mock.lastCall[0]).toMatchObject({ name: 'click' })
})
it('exposes native Dock activation, restore and image paste without advertising denied actions', async () => {
  const backend = await createBackend('peekaboo', { nativeDirectory: '/native' })
  expect(backend.tools.map(t => t.name)).toEqual(expect.arrayContaining(['dock', 'paste']))
  expect(backend.tools.find(t => t.name === 'window').inputSchema.properties.action.enum).toEqual(['list', 'focus', 'restore'])
  await backend.call('dock', { action: 'launch', app: 'owned', foreground: true })
  await backend.call('window', { action: 'restore', app: 'owned', window_id: 42 })
  await expect(backend.call('dock', { action: 'hide' })).rejects.toThrow()
  await expect(backend.call('app', { action: 'quit' })).rejects.toThrow()
})
it('returns captured pixels in the same result even when a screenshot file is requested', async () => {
  const backend = await createBackend('peekaboo', { nativeDirectory: '/native' })
  fixture.call.mockResolvedValue({ content: [{ type: 'image', mimeType: 'image/png', data: 'AA==' }] })
  const result = await backend.call('image', { app_target: 'owned', window_id: 42, path: '/tmp/owned-shot', format: 'png' })
  expect(fixture.call.mock.lastCall[0]).toMatchObject({ arguments: { format: 'data', path: '/tmp/owned-shot.png' } })
  expect(result.content.some(item => item.type === 'image')).toBe(true)
})
it('observes a dispatched but unverified action without replaying or claiming success', async () => {
  const backend = await createBackend('peekaboo', { nativeDirectory: '/native' })
  const metadata = { mutation_dispatched: true, state: 'dispatched_unverified', target_receipt: { pid: 123, window_id: 42 } }
  fixture.call.mockResolvedValueOnce({ isError: true, _meta: metadata, content: [{ type: 'text', text: 'Unverified' }] })
    .mockResolvedValueOnce({ content: [{ type: 'image', mimeType: 'image/png', data: 'AA==' }] })
  const result = await backend.call('press', { app: 'owned', window_id: 42, keys: ['Return'] })
  expect(fixture.call.mock.calls.map(([arg]) => arg.name)).toEqual(['press', 'see'])
  expect(result.isError).toBe(true)
  expect(result._meta).toMatchObject(metadata)
  expect(result.content.some(item => item.type === 'image')).toBe(true)
})

it('rejects removed drivers before opening a native connection', async () => {
  for (const id of ['cua', 'uitars']) await expect(createBackend(id)).rejects.toThrow('未知电脑控制方案')
})

function linuxFixture() {
  const tool = (name, keys) => ({ name, inputSchema: {
    type: 'object', properties: Object.fromEntries(keys.map(key => [key, {}]))
  } })
  fixture.tools = [
    tool('list_apps', ['session']),
    tool('list_windows', ['session']),
    tool('launch_app', ['launch_path', 'name', 'urls', 'additional_arguments', 'session']),
    tool('get_window_state', ['pid', 'window_id', 'screenshot_out_file', 'session']),
    tool('get_desktop_state', ['screenshot_out_file', 'session']),
    tool('click', ['target', 'x', 'y', 'capture_id', 'delivery_mode', 'debug_image_out', 'session']),
    tool('run_script', ['script', 'session'])
  ]
  vi.stubEnv('DISPLAY', ':42')
  vi.stubEnv('WAYLAND_DISPLAY', '')
  vi.stubEnv('XDG_SESSION_TYPE', 'x11')
}

it('binds Linux UI input to a fresh image of the exact window and rejects broader tools', async () => {
  linuxFixture()
  const backend = await createBackend('cua-linux', { nativeDirectory: '/native' })
  expect(backend.tools.map(tool => tool.name)).not.toContain('run_script')
  expect(backend.tools.find(tool => tool.name === 'get_window_state').inputSchema.properties).not.toHaveProperty('screenshot_out_file')
  const args = { target: { kind: 'window', pid: 42, window_id: 901 }, x: 100, y: 160, capture_id: 'observed-capture' }
  await expect(backend.call('click', args)).rejects.toThrow(/观察/)
  await expect(backend.call('click', { ...args, target: { kind: 'desktop', display_id: 'primary' } })).rejects.toThrow(/窗口/)
  await expect(backend.call('get_window_state', { pid: 42, window_id: 901, screenshot_out_file: '/tmp/not-allowed' })).rejects.toThrow()
  fixture.call.mockResolvedValueOnce({
    content: [{ type: 'image', data: 'AA==', mimeType: 'image/png' }],
    structuredContent: { pid: 42, window_id: 901, capture_id: 'observed-capture',
      screenshot_frame_valid: true, screenshot_width: 300, screenshot_height: 300 }
  })
  await backend.call('get_window_state', { pid: 42, window_id: 901 })
  await expect(backend.call('click', { ...args, target: { ...args.target, window_id: 902 } })).rejects.toThrow(/观察/)
  await expect(backend.call('click', { ...args, capture_id: 'another-capture' })).rejects.toThrow(/截图/)
  await backend.call('click', args)
  expect(fixture.call).toHaveBeenLastCalledWith(expect.objectContaining({
    name: 'click', arguments: expect.objectContaining({ ...args, delivery_mode: 'background', session: expect.any(String) })
  }), undefined, expect.any(Object))
  await expect(backend.call('click', args)).rejects.toThrow(/观察/)
})

it('selects native Wayland only for its graphical session and passes no arbitrary provider flags', async () => {
  linuxFixture()
  vi.stubEnv('XDG_SESSION_TYPE', 'wayland')
  vi.stubEnv('XDG_RUNTIME_DIR', '/run/user/1000')
  vi.stubEnv('WAYLAND_DISPLAY', 'wayland-0')
  vi.stubEnv('CUA_DRIVER_DANGEROUSLY_BYPASS_APPROVALS', '1')
  vi.stubEnv('DBUS_SESSION_BUS_ADDRESS', 'unix:path=/run/user/1000/bus')
  await createBackend('cua-linux', { nativeDirectory: '/native' })
  expect(fixture.transport).toHaveBeenCalledWith(expect.objectContaining({
    command: '/native/cua-driver-linux',
    args: ['mcp', '--direct'],
    env: expect.objectContaining({
      CUA_DRIVER_RS_ENABLE_WAYLAND: '1',
      CUA_DRIVER_PERMISSION_MODE: 'standard',
      CUA_DRIVER_RS_TELEMETRY_ENABLED: 'false',
      DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus'
    })
  }))
  expect(fixture.transport.mock.calls[0][0].env).not.toHaveProperty('CUA_DRIVER_DANGEROUSLY_BYPASS_APPROVALS')
  vi.stubEnv('WAYLAND_DISPLAY', '')
  await expect(createBackend('cua-linux', { nativeDirectory: '/native' })).rejects.toThrow(/图形会话/)
})

it('launches only installed desktop entries discovered by the Linux driver', async () => {
  linuxFixture()
  const backend = await createBackend('cua-linux', { nativeDirectory: '/native' })
  await expect(backend.call('launch_app', { app_id: 'org.example.Calculator' })).rejects.toThrow(/list_apps/)
  fixture.call.mockResolvedValueOnce({ content: [], structuredContent: { apps: [
    { kind: 'desktop', bundle_id: 'org.example.Calculator', launch_path: 'fixture-app --standard-flag' },
    { kind: 'process', bundle_id: 'running-utility', launch_path: 'other-fixture' }
  ] } })
  await backend.call('list_apps', {})
  await expect(backend.call('launch_app', { app_id: 'running-utility' })).rejects.toThrow(/list_apps/)
  await expect(backend.call('launch_app', { app_id: 'org.example.Calculator', additional_arguments: ['extra'] })).rejects.toThrow()
  await backend.call('launch_app', { app_id: 'org.example.Calculator' })
  expect(fixture.call.mock.lastCall[0]).toMatchObject({
    name: 'launch_app', arguments: { launch_path: 'fixture-app --standard-flag', session: expect.any(String) }
  })
})

it.each(['accepted','uncertain','changed','unsupported'])('handles a native browser result of %s without duplicate input',async status=>{
  fixture.tools.push({name:'action',inputSchema:{type:'object'}})
  const backend=await createBackend('peekaboo',{nativeDirectory:'/native'})
  const webControl={pid:42,windowId:7,document:'https://example.org/',frame:'25,145,80,20',role:'AXLink',label:'详情',on:'elem_7'}
  const args={snapshot:'ps1_new',on:'elem_7',action:'AXPress'}
  const command={command:true,webControl}
  const capture={app_target:'PID:42',window_id:7,fresh:true}
  const target_receipt={pid:42,window_id:7}
  const image={content:[{type:'image',data:'AA=='}],_meta:{target_receipt,coordinate_context:{reference_id:'ps1_new'}}}
  fixture.call.mockResolvedValueOnce(image)
  await backend.call('see',capture,undefined,{command:true})
  fixture.call.mockClear()
  await expect(backend.call('action',{...args,on:'elem_8'},undefined,command)).rejects.toThrow('变化')
  await expect(backend.call('action',args,undefined,{...command,webControl:{...webControl,pid:43}})).rejects.toThrow('变化')
  expect(fixture.control).not.toHaveBeenCalled()
  fixture.control.mockResolvedValueOnce(status)
  fixture.call.mockResolvedValueOnce({...image,_meta:{target_receipt,coordinate_context:{reference_id:'ps1_after'}}})
  const result=backend.call('action',args,undefined,command)
  if(status==='changed') await expect(result).rejects.toThrow('变化')
  else if(status!=='unsupported') {
    expect(await result).toMatchObject({isError:status==='uncertain',_meta:{mutation_dispatched:true,post_observation:{target_receipt}}})
  } else await result
  expect(fixture.call.mock.calls.map(([input])=>input.name)).toEqual(status==='changed'?[]:[status==='unsupported'?'action':'see'])
  await expect(backend.call('action',args,undefined,command)).rejects.toThrow('变化')
  expect(fixture.control).toHaveBeenCalledTimes(1)
})

it('requests fast fresh pixels only for the exact voice target and never retries an input',async()=>{
  const backend=await createBackend('peekaboo',{nativeDirectory:'/native'})
  const args={app_target:'PID:42',window_id:7,fresh:true}
  const target_receipt={pid:42,window_id:7}
  const image={content:[{type:'image',data:'AA=='}],_meta:{target_receipt}}
  fixture.call.mockResolvedValue(image)
  await backend.call('see',args)
  await backend.call('see',{...args,app_target:'app'},undefined,{command:true})
  await backend.call('see',args,undefined,{command:true})
  expect(fixture.call.mock.calls.map(([input])=>input.arguments.capture_engine)).toEqual([undefined,undefined,'classic'])
  fixture.call.mockClear().mockResolvedValueOnce({content:[],_meta:{target_receipt,mutation_dispatched:true}})
    .mockResolvedValueOnce({isError:true,content:[{type:'text',text:'unsupported capture'}]})
  await backend.call('press',{key:'tab'},undefined,{command:true})
  expect(fixture.call.mock.calls.map(([input])=>input.name)).toEqual(['press','see','see'])
  fixture.call.mockClear().mockResolvedValueOnce({isError:true,content:[{type:'text',text:'permission denied'}]})
  await backend.call('see',args,undefined,{command:true})
  expect(fixture.call).toHaveBeenCalledOnce()
  fixture.call.mockResolvedValueOnce({...image,_meta:{target_receipt:{pid:42,window_id:8}}})
  await expect(backend.call('see',args,undefined,{command:true})).rejects.toThrow('窗口')
})
