// A deterministic first step for an explicitly named control. This produces
// a regular computer_use call so the agent still applies tool permissions,
// interruption, session ownership and the driver's snapshot checks.
export const commandStep = Symbol('local command step')

function observation(blocks,posted) {
  try {
    const {data} = JSON.parse(blocks.find(block=>block.type==='text').text)
    const meta = data.metadata?.post_observation ?? data.metadata
    const target = meta?.target_receipt
    const dispatched = data.metadata?.mutation_dispatched===true
    const changed = data.metadata?.commandPageChanged===true
    const readback = posted==='fill' && data.metadata?.commandReadback===true
    if (data.isError!==false && !(posted && dispatched && (changed || readback))) return
    if (!Number.isSafeInteger(target?.pid) || !Number.isSafeInteger(target.window_id) ||
        target.pid<=0 || target.window_id<=0 || meta.used_cache || !blocks.some(block=>block.type==='image' && block.attachment?.attachmentId)) return
    const text = data.content.map(item=>item.text).join('\n')
    const ids = [...text.matchAll(/^Snapshot ID: (ps1_\w+)$/gm)]
    if (ids.length!==1) return
    if (meta.coordinate_context?.reference_id && meta.coordinate_context.reference_id!==ids[0][1]) return
    const rows = []
    let group
    for (const line of text.split('\n')) {
      const header = /^AX(\w+) \(/.exec(line)
      if (header) group = header[1]
      // Web observations are already restricted to visible page elements by
      // PageControl. Native observations must have a real, non-empty frame.
      const row = /^(?:(\w+)| ) (elem_\d+) - "([^"]*)"((?: - .*)?)$/.exec(line)
      if (!row || row[4].includes('[not actionable]')) continue
      if (!row[1] && !/^ - at \(-?\d+, -?\d+\) size [1-9]\d*×[1-9]\d*/.test(row[4])) continue
      const role = row[1] || group
      const value = /(?:^| - )value: "([^"]*)"(?: - |$)/.exec(row[4])?.[1]
      rows.push({role,id:row[2],label:row[3],value,writable:row[4].endsWith('[value settable]')})
    }
    return {snapshot:ids[0][1],target,rows,app:/^Application: (.+)$/m.exec(text)?.[1],
      dispatched, changed, submitted:data.metadata.commandSearchDispatched===true,
      resultIds:data.metadata.commandResultIds}
  } catch { return }
}

const sensitive = /密码|密钥|登录|验证码|口令|授权|账户|银行卡|身份证|私钥|助记词|转账|付款|支付|购买|删除|清空|提交|发布|发送|退出|关掉|关闭|同意|接受|允许|确认|确定|安装|下载|执行|终端|脚本|添加|移除|清除|注销|拨打|分享|转发|下单|交易|注册|拒绝|运行|继续|前往付款|pay|install|run|buy|publish|accept|remove|share|logout|download|ok$|terminal|password|token|secret|passcode|payment|send|submit|allow|delete|confirm/iu

function actionText(text,shot) {
  if (/[?\n？]|如果|假如|能否|怎么|不要(?:先|去)?(?:操作|点击|输入|填写)|禁止|先别|等我|不是|改为|暂时别/.test(text)) return
  let body = text.trim().replace(/^(?:请|麻烦你?)?(?:帮我|给我)?(?:只|仅)?(?:在后台|后台)?/u,'').trim()
  const named = /^(?:操作|使用|在)\s*/u.exec(body)
  if (named && shot.app) {
    const tail = body.slice(named[0].length)
    if (tail.startsWith(shot.app)) {
      body = tail.slice(shot.app.length).trimStart().replace(/^(?:应用程序|客户端|应用|软件)?\s*/u,'')
      const pid = /^[（(]PID\s*[:：]?\s*(\d+)[）)]/iu.exec(body)
      if (pid && Number(pid[1])!==shot.target.pid) return
      body = body.slice(pid?.[0].length??0).replace(/^(?:里|中|内)?[，, ]*/u,'')
    }
  }
  return body.replace(/[。！!]$/u,'').trim()
}

function resultIndex(text) {
  const match = /^(?:点击|点开|单击|点|打开)(?:一下)?\s*第\s*([一二两三四五六七八九十]|[1-9]|10)\s*(?:个|条|项)(?:搜索|检索|查询)?(?:结果)?$/u.exec(text)
  if (!match) return
  const n = match[1].replace('两','二')
  return /^\d+$/u.test(n) ? Number(n)-1 : '一二三四五六七八九十'.indexOf(n)
}

export function planCommand(text,blocks,target) {
  const shot = observation(blocks)
  if (!shot || target && (shot.target.pid!==target.pid || shot.target.window_id!==target.windowId)) return
  if (!shot.app || /terminal|iterm|终端|shell|密码|keychain|password|钥匙串|console|控制台|warp|ghostty/iu.test(shot.app)) return
  const body = actionText(text,shot)
  if (!body) return
  if (!target && !text.includes(shot.app)) return
  const fields = shot.rows.filter(r=>r.writable && /^(TextField|SearchField|TextArea)$/.test(r.role))
  const unique = items=>items.length===1 ? items[0] : undefined
  const plan = (kind,row,params,more=false)=>({
    id:'call_'+crypto.randomUUID().replaceAll('-',''), kind, more, label:row.label, target:shot.target,
    name:kind==='click'?'action':'set_value', args:{on:row.id,snapshot:shot.snapshot,...params}
  })
  if (target?.web && target.search) {
    const field = unique(fields.filter(r=>/搜|查|检索|search/i.test(r.label)))
    const button = unique(shot.rows.filter(r=>r.role==='Button' && /^(搜索|检索|搜一下|百度一下|Search)$/iu.test(r.label)))
    const query = target.query
    if (typeof query!=='string' || !body.endsWith(query)) return
    if (query && field?.value==='' && button && !sensitive.test(field.label+query))
      return plan('search',field,{value:query,submit_search:true})
    return
  }
  // "查看详情" is already an imperative. Only match the entire phrase to
  // one link in this web observation. Never infer a click from a bare noun.
  if (target?.web && /^查看[\p{L}\p{N}]{1,20}$/u.test(body) && !sensitive.test(body) &&
      !/然后|之后|并且|接着|不要|取消|保存|开始|运行/.test(body)) {
    const exact = unique(shot.rows.filter(r=>['Button','Link','Tab'].includes(r.role) && r.label===body))
    if (exact?.role==='Link') return plan('click',exact,{action:'AXPress'})
    return
  }
  const ordinal = target?.web ? resultIndex(body) : undefined
  if (ordinal!==undefined) {
    if (!Array.isArray(shot.resultIds)) return
    const row = unique(shot.rows.filter(r=>r.id===shot.resultIds[ordinal] && ['Button','Link'].includes(r.role)))
    if (row?.label && !sensitive.test(row.label) && !/保存|取消|开始|预订|订阅|购买|save|subscribe|order/iu.test(row.label))
      return plan('click',row,{action:'AXPress'})
    return
  }
  const label = /^(?:点击|点开|单击|点一下)(?:一下)?(?:下方|上方|下面的|上面的)?[「“"]?([\p{L}\p{N} _-]{2,40})[」”"]?$/u.exec(body)?.[1]
  if (label && !sensitive.test(label) && !/然后|之后|并且|接着|不要|取消|保存|开始|运行/.test(label)) {
    const button = unique(shot.rows.filter(r=>['Button','Link','Tab'].includes(r.role) && r.label===label))
    if (button) return plan('click',button,{action:'AXPress'})
  }
  const edit = /^(?:在(?:这个页面|当前页|此页面)?(?:的)?([^，,。]{1,32}?)(?:输入框|文本框|栏)?(?:中|里|内)?[，, ]*)?(?:填写|填入|输入|键入)[，,：: ]*([^，,。；;！？\n]{1,120})(.*)$/u.exec(body)
  if (!edit || sensitive.test(edit[1]??'') || /不要|禁止|能否|不许|如果|别|不准/.test(edit[1]??'')) return
  // A site's search field is often named "搜索…" or "Search …". Only use
  // that alias on the pinned web page and only if it resolves to one field.
  const searchBox = target?.web && /^(?:搜索|检索)(?:框|栏|输入框)$/u.test(edit[1]??'')
  const field = unique(fields.filter(r=>searchBox ? /^(?:搜索|检索|search\b)/iu.test(r.label) : !edit[1] || r.label===edit[1]))
  if (field?.value!=='' || sensitive.test(field.label) || !field.label || !edit[1] && !field.label.match(/输入框|文本框|备注|搜索|内容|城市|姓名|标题|名称|地址|查找|search|name|title/iu)) return
  const value = edit[2].replace(/(?:但|先)?不要(?:保存|提交|发送)$/u,'').trim()
  if (!value || sensitive.test(value) || !/^[\p{L}\p{N} _-]+$/u.test(value) ||
      /然后|之后|接着|并|再|回车|不要|不许|取消|别|点击|单击|保存|打开|按下|搜索|输入|填写|不准|不做|不点|等我|停止/u.test(value)) return
  const tail = edit[3].replace(/^[，,。；;]\s*/u,'')
  if (tail && (!/^(?:再|然后)?(?:点击|单击|点开|搜索|查找|查看|核对)/u.test(tail) || /不填|不输入|别填|先别|改成|如果|改为/.test(tail))) return
  return plan('fill',field,{value},!!tail)
}

// A model may need to choose a result by meaning. Once the host confirms
// dispatch against this exact observation, don't ask it to click again.
// Compound instructions still need the model to continue with the receipt.
export function singleClickResult(text,blocks,target,messages) {
  if (!target?.web || target.search) return
  const shot = observation(blocks)
  if (!shot || shot.target.pid!==target.pid || shot.target.window_id!==target.windowId) return
  const body = actionText(text,shot)
  if (!body || !/^(?:点击|点开|单击|点一下)[\p{L}\p{N} _-]{1,48}$/u.test(body) ||
      /然后|之后|后|再|并|接着|不要|取消|保存|开始|执行|继续|接下来|输入|填写|复制|查看|告诉|总结|返回|滚动|打开|选择|点击|点开|单击|刷新|阅读|提取|两次|多次/u.test(body.slice(2)) ||
      sensitive.test(body)) return
  const results = messages.filter(m=>m.role==='tool' || m.source?.kind==='tool')
    .flatMap(m=>m.content?.filter(b=>b.type==='tool-result')??[])
  const result = results[0]
  if (results.length!==1 || !result?.toolCallId) return
  let meta
  try { meta = JSON.parse(result.content.find(b=>b.type==='text').text).data.metadata } catch { return }
  if (!meta?.mutation_dispatched || meta.commandClick?.snapshot!==shot.snapshot) return
  const control = shot.rows.find(r=>r.id===meta.commandClick.on && ['Button','Link','Tab'].includes(r.role))
  if (!control?.label) return
  return commandResult({kind:'click',id:result.toolCallId,label:control.label,target:shot.target,args:meta.commandClick},messages)
}

// Only a correlated tool result can finish a local step. A compound
// request continues through the selected model with the actual receipt.
export function commandResult(plan,messages) {
  const result = messages.find(message=>(message.role==='tool' || message.source?.kind==='tool') && message.content?.some(
    block=>block.type==='tool-result' && block.toolCallId===plan.id))
  if (!result || plan.more) return
  const block = result.content.find(item=>item.toolCallId===plan.id)
  if (plan.kind==='launch') {
    // A lost receipt is not permission for another launch or a fallback click.
    let data
    try { data = JSON.parse(block.content.find(item=>item.type==='text').text).data } catch {}
    const meta = data?.metadata
    if (block.isError || data?.isError!==false || meta?.mutation_dispatched!==true ||
        meta.effect!=='confirmed' || meta.target_receipt?.pid!==plan.pid)
      return '未确认是否已唤起「'+plan.label+'」，请检查应用'
    return Number.isSafeInteger(data.commandWindow) && data.commandWindow>0
      ? '已打开「'+plan.label+'」' : '已唤起「'+plan.label+'」，未确认唯一可见窗口'
  }
  const after = !block.isError && observation(block.content,plan.kind)
  if (!after?.dispatched || after.snapshot===plan.args.snapshot || after.target.pid!==plan.target.pid ||
      after.target.window_id!==plan.target.window_id ||
      after.target.process_start_identity_decimal!==plan.target.process_start_identity_decimal) return '未能核对操作结果，请检查目标窗口'
  if (plan.kind==='click') return after.changed ? '已请求点击「'+plan.label+'」，页面已更新' : '已请求点击「'+plan.label+'」'
  if (plan.kind==='search') {
    if (!after.submitted) return '未确认搜索已提交，请检查页面'
    return after.changed ? '已提交搜索「'+plan.args.value+'」，页面已更新' : '已请求搜索「'+plan.args.value+'」'
  }
  const matches = after.rows.filter(row=>row.id===plan.args.on && row.label===plan.label && row.writable)
  return matches.length===1 && matches[0].value===plan.args.value ? '已填写「'+plan.label+'」' : '未能核对填写结果，请检查输入框'
}

export async function* localCommandStream(step,signal) {
  signal?.throwIfAborted()
  const block = typeof step==='string' ? {type:'text',text:step} :
    {type:'tool-call',id:step.id,name:'computer_use',arguments:JSON.stringify({
      op:'call',name:step.name,arguments_json:JSON.stringify(step.args)
    })}
  yield {type:'block-start',index:0,blockType:block.type}
  yield block.type==='text' ? {type:'text-delta',index:0,text:block.text} :
    {type:'tool-call-delta',index:0,id:block.id,name:block.name,argumentsDelta:block.arguments}
  signal?.throwIfAborted()
  yield {type:'block-end',index:0,block}
  yield {type:'finish',reason:{kind:block.type==='text'?'stop':'tool-calls'}}
}
