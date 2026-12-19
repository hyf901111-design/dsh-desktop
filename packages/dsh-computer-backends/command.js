// Siren runs alongside a person using the desktop. A voice session never
// inherits the capabilities of a regular, foreground-capable computer task.
const mac = {
  permissions: [],
  app: ['action'],
  window: ['action', 'app', 'include_window_details'],
  see: ['app_target', 'window_id', 'max_children', 'max_depth', 'max_elements', 'fresh', 'include_elements', 'ocr'],
  action: ['action', 'on', 'snapshot'],
  set_value: ['on', 'snapshot', 'value'],
  click: ['on', 'snapshot', 'coords', 'coordinate_reference', 'coordinate_space', 'double', 'triple', 'right', 'middle'],
  scroll: ['on', 'snapshot', 'coords', 'coordinate_reference', 'coordinate_space', 'direction', 'amount', 'smooth'],
  drag: ['from', 'to', 'snapshot', 'duration', 'steps', 'button'],
  type: ['on', 'snapshot', 'text', 'delay', 'wpm'],
  press: ['key', 'snapshot']
}
const reads = new Set(['list_windows', 'get_window_state', 'list_apps'])
const linuxActions = new Set(['click', 'scroll', 'drag', 'type_text', 'set_value', 'press_key'])
const guidance = 'Siren 只在后台操作已确认的窗口。不得激活应用、移动系统指针或使用全局输入。先列出窗口，使用准确的进程和窗口编号获取新观察。每次输入后重新观察，无法后台完成时说明原因并停止。'
const refused = () => { throw Error('Siren 无法在后台完成此操作，已停止，未切换前台。') }
const pid = value => typeof value === 'string' && /^PID:[1-9]\d*$/.test(value)
const positive = value => Number.isSafeInteger(value) && value > 0
const keys = /^(?:return|enter|tab|escape|down|up|pageup|pagedown|left|right|space|backspace)$/i

function project(tool, backend) {
  const {name, inputSchema} = tool
  const original = inputSchema?.properties ?? {}
  let fields
  if (backend === 'peekaboo') {
    if (!Object.hasOwn(mac, name)) return
    fields = mac[name]
  } else {
    // Windows' current helper injects system input. It can inspect a window,
    // but must never synthesize a gesture on behalf of a voice command.
    if (!reads.has(name) && !(backend === 'cua-linux' && linuxActions.has(name) && original.delivery_mode)) return
    fields = Object.keys(original).filter(key => key !== 'delivery_mode' && key !== 'modifier' && key !== 'modifiers')
  }
  const properties = {}
  for (const field of fields) if (Object.hasOwn(original, field)) {
    const { description: _unused, ...schema } = original[field]
    if (field === 'action') schema.enum = [name === 'action' ? 'AXPress' : 'list']
    properties[field] = schema
  }
  const required = new Set((inputSchema.required ?? []).filter(key => Object.hasOwn(properties,key)))
  if (name === 'see') { required.add('app_target'); required.add('window_id') }
  if (name === 'window') required.add('app')
  if (backend === 'peekaboo' && ['action','type','set_value','press','drag'].includes(name)) required.add('snapshot')
  return {name, description: name + ' (background only)', inputSchema: {
    type:'object', properties, required:[...required], additionalProperties:false
  }}
}

function observation(result, request) {
  const meta = result?._meta
  const target = meta?.target_receipt
  if (result?.isError || meta?.used_cache || !positive(target?.pid) || !positive(target?.window_id) ||
      request.app_target !== 'PID:'+target.pid || request.window_id !== target.window_id ||
      !result.content?.some(part => part.type === 'image')) return
  const ids = result.content.flatMap(part => part.type === 'text'
    ? [...part.text.matchAll(/^Snapshot ID: (ps1_[A-Za-z0-9_-]+)$/gm)].map(match => match[1]) : [])
  const reference = meta.coordinate_context?.reference_id
  if (ids.length > 1 || (ids.length && reference && ids[0] !== reference)) return
  const snapshot = reference ?? ids[0]
  if (typeof snapshot === 'string' && /^ps1_[A-Za-z0-9_-]+$/.test(snapshot)) return {snapshot, target}
}

// Both tool discovery and dispatch enforce the same narrowed contract.
// Snapshot ownership ends on the first input, even on a thrown/uncertain
// result. Only a new, verified observation can authorize the next input.
export function commandBackend(backend, driver) {
  const tools = driver.tools.map(tool => project(tool,backend)).filter(Boolean)
  let latest, turn, revision = 0
  return {
    tools, guidance,
    get connected() { return driver.connected },
    close: () => driver.close(),
    async call(name, raw, signal, context) {
      const ticket = ++revision
      // A late observation, even in the same turn, cannot refresh permission
      // after a subsequent request, cancellation or ownership change.
      const stillCurrent = () => ticket === revision && !signal?.aborted
      if (signal?.aborted || turn !== context?.commandRpcId) {
        latest = undefined
        turn = context?.commandRpcId
      }
      signal?.throwIfAborted()
      if (!context?.command || typeof turn !== 'string' || !turn.trim()) refused()
      const schema = tools.find(tool => tool.name === name)?.inputSchema
      if (!schema || !raw || typeof raw !== 'object' || Array.isArray(raw)) refused()
      const args = {...raw}
      if (backend === 'cua-linux' && args.delivery_mode === 'background') delete args.delivery_mode
      if (Object.keys(args).some(key => !Object.hasOwn(schema.properties,key)) ||
          schema.required.some(key => !Object.hasOwn(args,key))) refused()
      if (backend !== 'peekaboo') {
        const view = latest
        latest = undefined
        if (reads.has(name)) {
          const result = await driver.call(name,args,signal,context)
          signal?.throwIfAborted()
          const state = result?.structuredContent
          if (backend === 'cua-linux' && name === 'get_window_state' && stillCurrent() &&
              !result?.isError && positive(state?.pid) && positive(state?.window_id) &&
              state.pid === args.pid && state.window_id === args.window_id)
            latest = {pid:state.pid,window_id:state.window_id}
          return result
        }
        // The Linux adapter also checks the image bounds / element token.
        // Its cached window alone cannot establish ownership across turns.
        const target = name === 'set_value' ? args : args.target
        if (backend !== 'cua-linux' || !linuxActions.has(name) || !view ||
            target?.pid !== view.pid || target?.window_id !== view.window_id) refused()
        if (name === 'press_key' && (typeof args.key !== 'string' || !keys.test(args.key))) refused()
        args.delivery_mode = 'background'
        return driver.call(name,args,signal,context)
      }
      if (name === 'see') {
        latest = undefined
        if (!pid(args.app_target) || !positive(args.window_id)) refused()
        args.fresh = true
        const result = await driver.call(name,args,signal,context)
        signal?.throwIfAborted()
        if (stillCurrent()) latest = observation(result,args)
        return result
      }
      if (name === 'app' || name === 'window' || name === 'permissions') {
        latest = undefined
        if (name !== 'permissions' && args.action !== 'list' || name === 'window' && !pid(args.app)) refused()
        return driver.call(name,args,signal,context)
      }
      const view = latest
      if (!view || (args.snapshot ?? args.coordinate_reference) !== view.snapshot ||
          args.coordinate_reference !== undefined && args.coordinate_reference !== view.snapshot)
        throw Error('请先重新观察目标窗口，再使用本次观察的 snapshot')
      if (args.on !== undefined && !/^elem_\d+$/.test(args.on)) refused()
      if (name === 'action') {
        if (args.action !== 'AXPress' || !args.on) refused()
        // The background driver accepts a targeted click, not an arbitrary
        // AX action (raise, show menu, etc.). Never retry as a global click.
        name = 'click'
        delete args.action
      }
      if (name === 'click' && !args.on && !args.coords) refused()
      if (name === 'type' && !args.on) refused()
      if (name === 'drag' && ![args.from,args.to].every(element => /^elem_\d+$/.test(element))) refused()
      if (name === 'press' && (typeof args.key !== 'string' || !keys.test(args.key))) refused()
      latest = undefined
      const result = await driver.call(name,args,signal,context)
      signal?.throwIfAborted()
      // The adapter may append a fresh, explicitly identified readback.
      // A search can use that new observation to press its submit button.
      const readback = result?._meta?.post_observation
      if (stillCurrent() && readback && !result.isError) {
        const next = observation({...result,_meta:readback}, {
          app_target:'PID:'+view.target.pid, window_id:view.target.window_id
        })
        if (next && next.snapshot !== view.snapshot &&
            next.target.process_start_identity_decimal === view.target.process_start_identity_decimal) latest = next
      }
      return result
    }
  }
}
