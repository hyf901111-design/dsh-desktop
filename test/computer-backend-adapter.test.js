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

const sirenContext = {command:true,commandRpcId:'spoken-a'}
const scene = {app_target:'PID:42',window_id:7}
function frame(id='ps1_A',pid=42,window_id=7) {
  return {
    content:[{type:'text',text:'Snapshot ID: '+id},{type:'image',data:'AA==',mimeType:'image/png'}],
    _meta:{target_receipt:{pid,window_id,process_start_identity_decimal:'120900'},
      coordinate_context:{reference_id:id},used_cache:false}
  }
}
function voiceDriver() {
  const tool = (name,fields,required=[])=>({name,inputSchema:{type:'object',required,properties:Object.fromEntries(
    fields.split(' ').map(field=>[field,{type:'string'}]))}})
  fixture.tools=[
    tool('app','action name foreground',['action']),tool('window','action app foreground',['action']),
    tool('see','app_target window_id fresh path capture_focus web_focus'),
    tool('click','snapshot on foreground background pid coords coordinate_reference coordinate_space'),
    tool('drag','snapshot from to to_app foreground'),tool('action','action on snapshot',['action','on']),
    tool('scroll','direction on snapshot foreground',['direction']),tool('press','key keys snapshot pid window_id modifiers'),
    tool('type','on text snapshot clear foreground'),tool('set_value','on value snapshot',['on','value']),
    tool('dock','action app'),tool('paste','text'),tool('dialog','action'),tool('menu','action')
  ]
  return createBackend('peekaboo',{nativeDirectory:'/native',commandOnly:true})
}
it('uses a separate background-only transport and drops all foreground and clipboard capabilities',async()=>{
  const voice = await voiceDriver()
  expect(fixture.transport.mock.calls[0][0].args).toEqual(['mcp','serve','--no-remote'])
  const names=voice.tools.map(tool=>tool.name)
  for(const blocked of ['dock','paste','dialog','menu'])expect(names).not.toContain(blocked)
  for(const {name,inputSchema} of voice.tools) {
    expect(Object.keys(inputSchema.properties)).not.toContain('foreground')
    expect(inputSchema.additionalProperties).toBe(false)
    if(['app','window'].includes(name)) expect(inputSchema.properties.action.enum).toEqual(['list'])
  }
  const element={on:'elem_1',snapshot:'ps1_A'}
  const bad=[
    ['app',{action:'launch',name:'PID:42',foreground:true}],['window',{action:'restore',app:'PID:42'}],
    ['window',{action:'list',app:'frontmost'}],['dock',{action:'launch'}],['paste',{text:'secret'}],
    ['see',{...scene,capture_focus:true}],['see',{...scene,web_focus:true}],['see',{...scene,app_target:'frontmost'}],
    ['see',{...scene,window_id:0}],['see',{...scene,path:'elsewhere'}],
    ['click',{...element,foreground:true}],['click',{...element,background:false}],
    ['click',{...element,pid:45}],['click',{...element,on:'frontmost'}],
    ['action',{...element,action:'AXRaise'}],['action',{...element,action:'AXShowMenu'}],
    ['drag',{from:'elem_4',to:'elem_9',to_app:'Other',snapshot:'ps1_A'}],
    ['type',{text:'over the active editor',snapshot:'ps1_A'}],
    ['press',{snapshot:'ps1_A',key:'cmd+tab'}],['press',{snapshot:'ps1_A',key:'return',modifiers:['cmd']}]
  ]
  fixture.call.mockResolvedValueOnce(frame())
  await voice.call('see',scene,undefined,sirenContext)
  for(const [name,args] of bad) await expect(voice.call(name,args,undefined,sirenContext),name).rejects.toThrow()
  expect(fixture.call).toHaveBeenCalledOnce()
  const normal=await createBackend('peekaboo',{nativeDirectory:'/native'})
  expect(fixture.transport.mock.calls.at(-1)[0].args).toContain('--allow-foreground')
  expect(normal.tools.map(t=>t.name)).toContain('dock')
})
it.each(['wrong pid','wrong window','cached','no image','conflicting receipt','new turn','aborted'])(
  'refuses to act on an unowned observation (%s)',async reason=>{
    const backend=await voiceDriver()
    const shot=frame()
    if(reason==='cached') shot._meta.used_cache=true
    if(reason==='wrong pid') shot._meta.target_receipt.pid=53
    if(reason==='wrong window') shot._meta.target_receipt.window_id=8
    if(reason==='no image') shot.content.pop()
    if(reason==='conflicting receipt') shot.content.push({type:'text',text:'Snapshot ID: ps1_other'})
    fixture.call.mockResolvedValue(shot)
    await backend.call('see',scene,undefined,sirenContext).catch(()=>{})
    const signal=reason==='aborted'?AbortSignal.abort():undefined
    const turn=reason==='new turn'?{...sirenContext,commandRpcId:'second'}:sirenContext
    await expect(backend.call('click',{on:'elem_1',snapshot:'ps1_A'},signal,turn)).rejects.toThrow()
    expect(fixture.call.mock.calls.every(([request])=>request.name==='see')).toBe(true)
  })
it('uses an element-local click for AXPress and consumes a fresh readback for exactly one follow-up',async()=>{
  const voice=await voiceDriver()
  const call=(name,args)=>voice.call(name,args,undefined,sirenContext)
  const first=frame(),next=frame('ps1_B')
  const sent={content:[],_meta:{target_receipt:first._meta.target_receipt,mutation_dispatched:true}}
  fixture.call.mockResolvedValueOnce(first).mockResolvedValueOnce(sent).mockResolvedValueOnce(next)
  await call('see',scene)
  const args={on:'elem_99',snapshot:'ps1_A',action:'AXPress'}
  await call('action',args)
  expect(fixture.call.mock.calls.map(([input])=>input.name)).toEqual(['see','click','see'])
  expect(fixture.call.mock.calls[1][0].arguments).toEqual({on:'elem_99',snapshot:'ps1_A'})
  await expect(call('action',args)).rejects.toThrow()
  await call('press',{snapshot:'ps1_B',key:'Return'})
  expect(fixture.call.mock.lastCall[0].arguments).toEqual({snapshot:'ps1_B',key:'Return'})
  await expect(call('press',{snapshot:'ps1_B',key:'Return'})).rejects.toThrow()
  expect(fixture.call).toHaveBeenCalledTimes(4)
})
it('does not replay a timed-out drag or upgrade it to shared input',async()=>{
  const backend=await voiceDriver()
  const call=(name,args)=>backend.call(name,args,undefined,sirenContext)
  fixture.call.mockResolvedValueOnce(frame()).mockRejectedValueOnce(Error('connection lost'))
  await call('see',scene)
  const args={from:'elem_4',to:'elem_9',snapshot:'ps1_A'}
  await expect(call('drag',args)).rejects.toThrow(/connection lost/)
  await expect(call('drag',args)).rejects.toThrow(/snapshot/)
  expect(fixture.call.mock.calls.map(([input])=>input.name)).toEqual(['see','drag'])
})
it('uses Linux window-local delivery exclusively and never promotes a rejected gesture',async()=>{
  linuxFixture()
  const backend=await createBackend('cua-linux',{nativeDirectory:'/native',commandOnly:true})
  expect(backend.tools.map(t=>t.name)).not.toContain('bring_to_front')
  const args={target:{kind:'window',pid:42,window_id:901},x:100,y:160,capture_id:'observed-capture'}
  fixture.call.mockResolvedValueOnce({content:[{type:'image',data:'AA==',mimeType:'image/png'}],
    structuredContent:{pid:42,window_id:901,capture_id:'observed-capture',screenshot_frame_valid:true,screenshot_width:400,screenshot_height:300}})
  await backend.call('get_window_state',{pid:42,window_id:901},undefined,sirenContext)
  await expect(backend.call('click',{...args,delivery_mode:'foreground'},undefined,sirenContext)).rejects.toThrow()
  await backend.call('click',args,undefined,sirenContext)
  expect(fixture.call.mock.lastCall[0].arguments.delivery_mode).toBe('background')
  await expect(backend.call('click',args,undefined,sirenContext)).rejects.toThrow()
  expect(fixture.call).toHaveBeenCalledTimes(2)
})
it.each(['changed turn','no turn','intervening list','aborted','same PID, other window'])(
  'does not reuse a Linux capture across a handoff (%s)',async reason=>{
    linuxFixture()
    const backend=await createBackend('cua-linux',{nativeDirectory:'/native',commandOnly:true})
    const scene={pid:42,window_id:901}
    const args={target:{kind:'window',...scene},x:100,y:160,capture_id:'A'}
    fixture.call.mockResolvedValue({content:[{type:'image',data:'AA==',mimeType:'image/png'}],
      structuredContent:{...scene,capture_id:'A',screenshot_frame_valid:true,screenshot_width:400,screenshot_height:300}})
    await backend.call('get_window_state',scene,undefined,sirenContext)
    if(reason==='intervening list')await backend.call('list_windows',{},undefined,sirenContext)
    if(reason==='aborted')await expect(backend.call('list_windows',{},AbortSignal.abort(),sirenContext)).rejects.toThrow()
    if(reason==='same PID, other window')args.target.window_id++
    const context=reason==='changed turn'?{...sirenContext,commandRpcId:'B'}:reason==='no turn'?{command:true}:sirenContext
    await expect(backend.call('click',args,undefined,context)).rejects.toThrow()
    await expect(backend.call('click',{...args,target:{kind:'window',...scene}},undefined,sirenContext)).rejects.toThrow()
    expect(fixture.call.mock.calls.some(([input])=>input.name==='click')).toBe(false)
  })
it('ignores a late Mac observation even if the conversation goes A → B → A',async()=>{
  const backend=await voiceDriver()
  let arrive
  fixture.call.mockReturnValueOnce(new Promise(resolve=>{arrive=resolve})).mockResolvedValueOnce(frame('ps1_B'))
  const pending=backend.call('see',scene,undefined,sirenContext)
  const next={...sirenContext,commandRpcId:'spoken-b'}
  await backend.call('see',scene,undefined,next)
  arrive(frame())
  await pending
  const click={on:'elem_1',snapshot:'ps1_A'}
  await expect(backend.call('click',click,undefined,next)).rejects.toThrow()
  await expect(backend.call('click',click,undefined,sirenContext)).rejects.toThrow()
  expect(fixture.call).toHaveBeenCalledTimes(2)
})
it('keeps Windows system injection out of Siren even if a driver advertises foreground tools',async()=>{
  const {commandBackend}=await import('../packages/dsh-computer-backends/command.js')
  const driver={call:vi.fn(),tools:['list_windows','click','drag','type_text','press_key','bring_to_front','get_window_state']
    .map(name=>({name,inputSchema:{properties:{pid:{},window_id:{},delivery_mode:{}}}}))}
  const backend=commandBackend('cua-windows',driver)
  expect(backend.tools.map(t=>t.name)).toEqual(['list_windows','get_window_state'])
  for(const {name} of driver.tools.slice(1,-1))await expect(backend.call(name,{},undefined,sirenContext)).rejects.toThrow()
  expect(driver.call).not.toHaveBeenCalled()
})
