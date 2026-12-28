// Only an executor's settled result may produce a completion notice.
// Speech previews, model output in flight and level ticks never enter here.
export interface ReplyNotice {
  line: string
  client: boolean
  error?: boolean
  progress?: boolean
}
export type ReplySink = (notice?: ReplyNotice) => void

function width(text: string) {
  return Array.from(text).reduce((n, c) => n + (/^[\x20-\x7e]$/.test(c) ? 1 : 2), 0)
}

function shorten(text: string, units: number) {
  if (width(text) <= units) return text
  let line = ''
  for (const c of text) {
    if (width(line) + width(c) > units - 2) break
    line += c
  }
  // A clipped number (e.g. "宽 41…" for a width of 418) looks like a
  // different measurement. Drop a partial numeric token including its sign.
  if (/^[\d.,%万亿]/u.test(text.slice(line.length))) line = line.replace(/[+-]?\d[\d.,]*$/u, '')
  return line.trimEnd() + '…'
}

// Fold the *complete* bounded projection, not a free-form message. A
// missing row, a warning or an ambiguous name must never be elided.
function compactStates(text:string,units:number) {
  const head=/^(?:当前选择(?:技能|插件|应用|MCP)。)?共 ([1-6]) 项。/u.exec(text)
  if(!head)return
  const rows=text.slice(head[0].length).split('。')
  if(rows.length!==Number(head[1]))return
  const on:string[]=[],off:string[]=[]
  for(const row of rows){
    const part=/^([\p{L}\p{N} ._+-]{1,52})，(已启用|未启用)$/u.exec(row)
    if(!part||!part[1]!.trim())return
    const group=part[2]==='已启用'?on:off
    group.push(part[1]!)
  }
  if(new Set([...on,...off]).size!==rows.length)return
  const count='共 '+head[1]+' 项'
  const grouped=[count,on.length&&on.join('、')+' 已启用',off.length&&off.join('、')+' 未启用'].filter(Boolean).join(' · ')
  if(width(grouped)<=units)return grouped
  return shorten(count+'，已启用 '+on.length+' 项，未启用 '+off.length+' 项',units)
}

// The long receipt contains both axes. Only project the two requested
// measurements when the complete reply and its comparison agree.
function compactDimensions(text:string, units:number){
  const parts=text.split('。')
  if(parts.length!==3)return
  const conclusion=/^([^。，]{1,48})最([宽高])，相差 (\d{1,6}) 像素$/u.exec(parts[2]!)
  if(!conclusion)return
  const item=/^([^。，]{1,48})，宽 (\d{1,6})、高 (\d{1,6}) 像素$/u
  const a=item.exec(parts[0]!),b=item.exec(parts[1]!)
  if(!a||!b||a[1]===b[1])return
  const axis=conclusion[2]!,i=axis==='宽'?2:3
  const delta=Number(a[i])-Number(b[i])
  if(!delta||Math.abs(delta)!==Number(conclusion[3])||conclusion[1]!== (delta>0?a:b)[1])return
  const result=conclusion[1]+'更'+axis+'，相差 '+conclusion[3]+' 像素'
  const both=result+' · '+a[1]+' '+a[i]+'，'+b[1]+' '+b[i]
  return width(both)<=units?both:width(result)<=units?result:shorten(axis+'度相差 '+conclusion[3]+' 像素',units)
}

// An exact receipt can be condensed without guessing which sentence
// is the answer. Never suppress a warning or turn a partial list into a
// complete one. The command panel keeps the unabridged response.
function compactSelection(text: string, units: number) {
  const result = /^(?:定时任务。|插件中心。)?当前选择(技能|应用|插件|MCP|(?:已开启|已暂停|已完成|全部)、(?:全部类型|全局任务|组件任务))。当前列表共 (\d+) (条任务|项)(。已输入搜索词)?(?:。(名称为|前 6 项为)([^。；!?！？]+))?$/u.exec(text)
  if (!result) return
  const scope = result[1]!.replace(/、全部类型$/u, '').replace(/^全部$/u, '全部任务')
  const count = Number(result[2])
  const amount = (result[4] ? '搜索结果 ' : '') + result[2] + (result[3] === '项' ? ' 项' : ' 条')
  const heading = scope + ' · ' + amount
  if (width(heading) > units) return
  if (!result[6]) return heading
  const rows = result[6].split('、')
  const preview = result[5] === '前 6 项为'
  if (rows.some(row => !row.trim()) || preview !== (count > 6) || rows.length !== Math.min(count,6)) return
  const answer = heading + ' · ' + (preview ? '前 6 项为' : '') + result[6]
  if (width(answer) <= units) return answer
  // Prefer a complete name to a clipped number or partial identifier.
  const first = heading + ' · ' + rows[0] + '等'
  return count > 1 && width(first) <= units ? first : heading
}

function compactAlternatives(text: string, units: number) {
  const pair = /^(?:关键词有两种听法|列表里有相近的关键词)。(1「[^「」。]+」 2「[^「」。]+」)。请说“用第一个”或“用第二个”，暂未修改$/u.exec(text)
  if (!pair) return
  const options = '待选 ' + pair[1]
  const instruction = options + ' · 请说“用第一个”或“用第二个”'
  if (width(instruction) <= units) return instruction
  return width(options) <= units ? options : shorten('请在 Siren 面板核对两个关键词',units)
}

export function briefReply({ line, error, progress }: ReplyNotice, boundsWidth = 560) {
  // A complete line in regular windows, up to two short lines on a small display.
  const units = Math.max(18, Math.min(76, 2 * Math.floor((boundsWidth - 68) / 10)))
  let text = line
    .slice(0, 1200)
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[。.]$/u, '')
  if (!text) return ''
  if (progress) return '正在核对…'
  // Never put runtime errors, private URLs, paths, credentials or structured
  // responses on the desktop. The full receipt stays in the command panel.
  if (
    /(?:https?|file):\/\/|(?:^|\s)\/(?:Users|home|private|tmp)\/|[a-z]:\\|(?:api[-_ ]?key|authorization|access[-_ ]?token|bearer|password|secret|sk-[a-z\d]{9})|error(?:\b|:)|^[{[]|<[^>]+>/iu.test(
      text,
    )
  )
    return error ? '没能完成，请查看 Siren 面板' : '请查看 Siren 面板中的结果'
  const summary = error ? compactAlternatives(text,units) :
    compactSelection(text,units) ?? compactStates(text,units) ?? compactDimensions(text,units)
  if(summary)return summary
  // Keep both populations when filters hide some of the requested rows.
  // Reserve the remaining space for the actual answer, including names.
  if (!error) {
    text = text.replace(
      /^按全部任务统计，((?:已开启|已暂停|已完成)?(?:全局任务|组件任务|全部任务)? ?\d+ 条)（当前筛选结果内 (\d+) 条），/u,
      '全部范围 · $1（筛选内 $2 条）· ',
    )
  }
  const manual = /^第 \d+ 项「(.+?)」，[^。]+。已标出「([^」]+)」按钮，需要你点击确认(?:，尚未执行)?$/u.exec(text)
  if (manual) {
    const note = '已标出「' + manual[2] + '」，等你确认'
    const left = units - width(note) - 2
    return (left >= 6 ? shorten(manual[1]!, left) + ' · ' : '') + note
  }
  if (/^已标出/u.test(text) && /没有点击$/u.test(text))
    return shorten(text.split(/[。，]/u)[0]!, units - 8) + '，未点击'
  if (error && !/未|不|没有|稍后|已停止|请|需要|想选|失败|中止|无法|不能/u.test(text)) text = '未完成 · ' + text
  // Remove boilerplate only. Keep units, quantities and negatives. Do not
  // cut off the failure caveat after a partially successful action.
  text = text
    .replace(/^当前选择[^。]{1,24}。(?=第 \d+ 项|已开启|已启用)/u, '')
    .replace(/(共 \d+ 个文件)，前 \d+ 个为.+$/u, '$1')
    .replace(/^(?:所有文件|会话生成|文件资料)[^。]{0,32}。(?=当前列表共 \d+ 个文件。)/u, '')
    .replace(/^当前列表共 \d+ 个文件。(?=.+(?:相差|占比|平均|最多|最少|合计|比例|更多))/u, '')
    .replace(/^当前列表共 \d+ [条项]。(?=已|未|含|有)/u, '')
    .replace(/^第 \d+ 项(?=[\p{L}「])/u, '')
  if (width(text) > units) {
    const parts = text.split(/[。；]/u).filter(Boolean)
    const caveat = parts.find((p) => /^(?:但|仅|尚未|未能|无法|请|需要|没有|不确定|未完成)/u.test(p))
    if (caveat) return shorten(caveat, units)
    // A computed answer normally follows its operands. Keep it intact
    // rather than spending the available space on the headers.
    if (!error && parts.length>1) {
      const result=parts[parts.length-1]!
      if(/相差|占比|平均|最多|最少|合计|比例|更多|[\d.]+%|已保存|已核对/u.test(result)) {
        if(width(result)>units-12)return shorten(result,units)
        return shorten(parts.slice(0,-1).join('、'),units-width(result)-3)+' · '+result
      }
    }
    if (parts.length > 1 && width(parts[0]!) < units - 4) {
      const prefix = parts[0]!
      return parts.length === 2 ? shorten(prefix + ' · ' + parts[1], units) : shorten(prefix + ' · 其余见面板', units)
    }
  }
  return shorten(text, units)
}
