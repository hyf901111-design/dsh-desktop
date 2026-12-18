// Only a direct instruction addressed to a named app is eligible. In
// particular, don't infer an app from quoted text, a previous turn or focus.
const direct = /^(?:请|麻烦)?(?:帮我|帮忙)?(?:只|仅)?(?:在后台|后台)?(?:操作|查看|观察|看看|看一下|看下|检查|使用|用|在)\s*/u
const restricted = /[?\n？]|不要(?:去|先)?(?:看|读|访问|操作|打开|截|使用工具)|不(?:许|要|能|得|准|用|允许|必)?(?:查看|观察|截图|截屏|读取|调用|使用工具)|禁止|别(?:看|截|读|操作)|如果|假如|能否|怎么|是否|如何|先别|等我|尚未|暂时不|不需要看|不看|不准看|无须|无需|不必|密码|验证码|口令|密钥|私钥|助记词|授权码/iu

function addressedApp(text) {
  if (restricted.test(text)) return
  const prefix = text.match(direct)
  if (!prefix) return
  if (/(?:使用|用|在)\s*$/u.test(prefix[0]) &&
      !/(?:查看|观察|搜索|查找|检查|输入|填入|填写|点击|操作|打开|改成|修改|选择|切换|滚动|核对|确认|看看|看一下)/u.test(text)) return
  const target = text.slice(prefix[0].length).trim()
  if (!target || /^[“「"'《]|^(?:当前|前台|刚才|这个|那个|桌面|屏幕|电脑)/u.test(target)) return
  return target
}

function selectApp(list, target) {
  const candidates = []
  for (const line of list.split('\n')) {
    const app = /^\[info\] (.+) \(PID: ([1-9]\d*)\)$/u.exec(line)
    if (!app) continue
    const [, name, pid] = app
    if (/^(?:EWork Odyssey|1Password|Passwords|密码|钥匙串访问|Keychain Access)$/iu.test(name)) continue
    if (target.slice(0,name.length).toLowerCase() !== name.toLowerCase()) continue
    const suffix = target.slice(name.length).trimStart()
    const rest = suffix.replace(/^(?:应用程序|应用|软件|客户端)\s*/u,'')
    const explicit = /^[（(]\s*PID\s*[:：]?\s*([1-9]\d*)\s*[)）]/iu.exec(rest)
    if (explicit && explicit[1] !== pid) continue
    const tail = (explicit ? rest.slice(explicit[0].length) : rest).trim()
    if (/pid\b/iu.test(tail) || !/^(?:$|[，,。！!：:]|里|中|内|窗口|的窗口|搜索|输入|查找|点击|填写|打开|检查|查看|显示|把|将)/u.test(tail)) continue
    candidates.push({name, pid:Number(pid)})
  }
  if (candidates.length === 1) return candidates[0]
}

// Parse only the pinned macOS driver's list format. Reject ambiguous or
// malformed listings. Never pick by index, focus, or fuzzy window title.
export function selectWindow(list, app) {
  const [header, ...lines] = list.split('\n').filter(Boolean)
  const match = /^\[ok\] Found (\d+) windows? for (.+?)(?: \([^()]*\))? - PID: (\d+)$/u.exec(header)
  if (!match || match[2].toLowerCase() !== app.name.toLowerCase() || Number(match[3]) !== app.pid ||
      lines.shift() !== 'Windows:' || lines.length !== Number(match[1])) return
  const ids = []
  for (const [index,line] of lines.entries()) {
    const row = /^(\d+)\. ".*" \[ID: (\d+), ([A-Z-]+), Bounds: -?\d+, -?\d+ (\d+)×(\d+), Observation: (.+)\]$/u.exec(line)
    if (!row || Number(row[1]) !== index+1) return
    if (row[3] === 'ON-SCREEN' && row[6] === 'combined_eligible' && Number(row[4]) > 0 && Number(row[5]) > 30)
      ids.push(Number(row[2]))
  }
  if (ids.length === 1 && Number.isSafeInteger(ids[0]) && ids[0] > 0) return ids[0]
}

function commandReader(ctx, agent, signal, isCurrent) {
  return async function read(name, args) {
    signal.throwIfAborted()
    if (!isCurrent()) return
    const result = await ctx.tools.execute({agent, signal, callId:globalThis.crypto.randomUUID(),
      name:'computer_use', arguments:{op:'call',name,arguments_json:JSON.stringify(args)}})
    signal.throwIfAborted()
    if (result.isError || !isCurrent()) return
    const data = JSON.parse(result.content.find(block=>block.type==='text').text).data
    if (data?.isError !== false) return
    const output = data.content.filter(block=>block.type==='text').map(block=>block.text).join('\n')
    return {output, data, content:result.content}
  }
}

// Resolve a standalone foreground request against the driver's *current*
// process list. Never pass dictated names, paths or arguments to launch.
export function applicationRequest(text) {
  if (restricted.test(text) || /后台|终端|脚本|控制台|钥匙串|terminal|iterm|console|shell|warp|ghostty|password|keychain|EWork|客户端|然后|之后|接着|搜索|点击|发送|输入|填写|不要|取消|关闭|删除|付款|登录|并且/iu.test(text)) return
  const match = /^(?:请你?|麻烦你?)?\s*(?:帮我|给我|帮忙)?\s*(?:打开|启动|切换到|切到)(?:一下)?\s*([\p{L}\p{N}][\p{L}\p{N} _-]{0,47}?)吧?[。！!]?$/u.exec(text.trim())
  return match?.[1]?.trim()
}

export async function planApplication(ctx, agent, signal, text, isCurrent) {
  const label = applicationRequest(text)
  if (!label) return
  try {
    const apps = await commandReader(ctx,agent,signal,isCurrent)('app',{action:'list'})
    const app = apps && selectApp(apps.output,label)
    if (!app || app.name.toLowerCase()!==label.toLowerCase() || !Number.isSafeInteger(app.pid)) return
    return {id:'call_'+crypto.randomUUID().replaceAll('-',''),kind:'launch',name:'app',label:app.name,pid:app.pid,
      args:{action:'launch',name:'PID:'+app.pid,foreground:true}}
  } catch {
    signal.throwIfAborted()
    // A missing or ambiguous match leaves normal tool discovery available.
  }
}

export async function observeCommandTarget(ctx, agent, signal, text, isCurrent, previous) {
  const target = addressedApp(text)
  if (!target && !previous) return
  const read = commandReader(ctx, agent, signal, isCurrent)
  try {
    let app, id
    if (previous) {
      if (!Number.isSafeInteger(previous.pid) || !Number.isSafeInteger(previous.windowId) ||
          previous.pid<=0 || previous.windowId<=0 || restricted.test(text)) return
      app = {pid:previous.pid}
      id = previous.windowId
    } else {
      const apps = await read('app',{action:'list'})
      app = apps && selectApp(apps.output,target)
      if (!app) return
      const windows = await read('window',{action:'list',app:'PID:'+app.pid})
      id = windows && selectWindow(windows.output,app)
      if (!id) return
    }
    const shot = await read('see',{app_target:'PID:'+app.pid,window_id:id,fresh:true})
    const receipt = shot?.data.metadata?.target_receipt
    if (receipt?.pid !== app.pid || receipt.window_id !== id || shot.data.metadata.used_cache ||
        !shot.output.includes('Snapshot ID:') || !shot.content.some(block=>block.type==='image' && block.attachment?.attachmentId)) return
    // Only the verified target's actual receipt and image reach the model.
    return shot.content
  } catch {
    signal.throwIfAborted()
    // The model can still locate the window using the normal tool path.
  }
}
