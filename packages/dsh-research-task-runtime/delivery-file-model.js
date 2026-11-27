/** Pure delivery-file identities shared by the bundle patch and focused tests. */
function deliveryLexicalPath(value) {
  const windows = /^[A-Za-z]:\//.test(value)
  const absolute = windows || value.startsWith('/')
  const prefix = windows ? value.slice(0, 2).toUpperCase() : absolute ? '' : undefined
  const body = windows ? value.slice(2) : value
  const segments = []
  for (const segment of body.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      if (segments.length && segments.at(-1) !== '..') segments.pop()
      else if (!absolute) segments.push(segment)
    } else segments.push(segment)
  }
  return absolute ? `${prefix}/${segments.join('/')}` : segments.join('/')
}

function deliveryLocalPath(value, cwd, decode = false, resolveBare = false) {
  if (typeof value !== 'string' || !value || value.length > 8192 || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value)) return undefined
  let candidate = value.trim()
  if (decode) {
    try { candidate = decodeURIComponent(candidate) } catch { return undefined }
  }
  if (!candidate || /[\p{Cc}\p{Cf}\u2028\u2029<>]/u.test(candidate)) return undefined
  const drive = /^[A-Za-z]:[\\/]/.test(candidate)
  if (!drive && /^[A-Za-z][A-Za-z0-9+.-]*:/.test(candidate)) return undefined
  if (/^(?:\/\/|\\\\)/.test(candidate) || candidate.startsWith('~')) return undefined
  const bare = !/[\\/]/.test(candidate)
  candidate = candidate.replace(/\\/g, '/')
  if (bare && (candidate === '.' || candidate === '..')) return undefined
  if (bare && !resolveBare) return candidate
  if (/^[A-Za-z]:\//.test(candidate) || candidate.startsWith('/')) return deliveryLexicalPath(candidate)
  if (typeof cwd === 'string' && /^(?:\/|[A-Za-z]:[\\/])/.test(cwd) && !/[\p{Cc}\p{Cf}]/u.test(cwd)) {
    return deliveryLexicalPath(`${cwd.replace(/\\/g, '/').replace(/\/+$/, '')}/${candidate}`)
  }
  const relative = deliveryLexicalPath(candidate)
  return !relative || relative === '..' || relative.startsWith('../') ? undefined : relative
}

export function normaliseDeliveryPath(value, cwd) {
  return deliveryLocalPath(value, cwd, true)
}

function deliveryFilePath(value, cwd, decode = true) {
  if (typeof value !== 'string' || /[\\/]\s*$/.test(value)) return undefined
  const path = deliveryLocalPath(value, cwd, decode)
  if (!path) return undefined
  const name = path.split('/').at(-1)
  // A custom extension is a file identity too; no product-format allowlist.
  return name && !name.startsWith('.') && /\.[^\s.\\/:?#]+$/.test(name) ? path : undefined
}

function deliveryWithoutFences(text) {
  let fence = null
  return text.split('\n').map(line => {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (match && match[1][0] === fence.character && match[1].length >= fence.length && !match[2].trim()) fence = null
      return ' '.repeat(line.length)
    }
    if (match) {
      fence = { character: match[1][0], length: match[1].length }
      return ' '.repeat(line.length)
    }
    return line
  }).join('\n')
}

function deliveryUnescapeMarkdown(value) {
  return value.replace(/\\([\\()[\]<> "'`])/g, '$1')
}

function deliveryReadDestination(text, start) {
  let index = start
  while (text[index] === ' ' || text[index] === '\t') index++
  let path
  if (text[index] === '<') {
    const begin = ++index
    for (; index < text.length && text[index] !== '\n' && text[index] !== '\r'; index++) {
      if (text[index] === '\\') { index++; continue }
      if (text[index] === '>') break
    }
    if (text[index] !== '>') return undefined
    path = text.slice(begin, index++)
    while (text[index] === ' ' || text[index] === '\t') index++
    if (text[index] !== ')') {
      const title = deliveryReadTitle(text, index)
      if (!title) return undefined
      index = title.end
      while (text[index] === ' ' || text[index] === '\t') index++
    }
    if (text[index] !== ')') return undefined
  } else {
    const begin = index
    let depth = 0
    for (; index < text.length && index - begin <= 8192; index++) {
      const character = text[index]
      if (character === '\n' || character === '\r') return undefined
      if (character === '\\') { index++; continue }
      if ((character === '"' || character === "'" || character === '(' && depth === 0) && /\s/.test(text[index - 1] ?? '')) {
        const title = deliveryReadTitle(text, index)
        if (!title && character !== '(') return undefined
        let close = title?.end
        while (text[close] === ' ' || text[close] === '\t') close++
        if (title && text[close] === ')') {
          path = text.slice(begin, index).trimEnd()
          index = close
          break
        }
        if (character !== '(') return undefined
      }
      if (character === '(') depth++
      if (character === ')') {
        if (depth === 0) break
        depth--
      }
    }
    if (text[index] !== ')') return undefined
    if (path === undefined) path = text.slice(begin, index).trim()
  }
  return { path: deliveryUnescapeMarkdown(path), end: index + 1 }
}

function deliveryReadTitle(text, start) {
  const opener = text[start]
  if (!['"', "'", '('].includes(opener)) return undefined
  const closer = opener === '(' ? ')' : opener
  for (let index = start + 1; index < text.length; index++) {
    if (text[index] === '\n' || text[index] === '\r') return undefined
    if (text[index] === '\\') { index++; continue }
    if (text[index] === closer) return { end: index + 1 }
  }
  return undefined
}

export function deliveryPathsFromMarkdown(text, cwd) {
  if (typeof text !== 'string' || text.length > 2 * 1024 * 1024) return []
  const source = deliveryWithoutFences(text)
  const paths = [], seen = new Set()
  for (let index = 0; index < source.length; index++) {
    if (source[index] === '\\') { index++; continue }
    if (source[index] === '`') {
      let endRun = index + 1
      while (source[endRun] === '`') endRun++
      const marker = source.slice(index, endRun)
      let close = source.indexOf(marker, endRun)
      while (close !== -1 && (source[close - 1] === '`' || source[close + marker.length] === '`')) close = source.indexOf(marker, close + marker.length)
      if (close !== -1) { index = close + marker.length - 1; continue }
      index = endRun - 1
      continue
    }
    if (source[index] !== '[') continue
    const image = source[index - 1] === '!'
    let endLabel = index + 1, depth = 0
    for (; endLabel < source.length; endLabel++) {
      if (source[endLabel] === '\\') { endLabel++; continue }
      if (source[endLabel] === '[') depth++
      if (source[endLabel] === ']') {
        if (!depth) break
        depth--
      }
      if (source[endLabel] === '\n' || source[endLabel] === '\r') break
    }
    if (source[endLabel] !== ']' || source[endLabel + 1] !== '(') continue
    const destination = deliveryReadDestination(source, endLabel + 2)
    if (!destination) continue
    const path = image ? undefined : deliveryFilePath(destination.path, cwd)
    if (path && !seen.has(path)) { seen.add(path); paths.push(path) }
    index = destination.end - 1
  }
  return paths
}

// Only consumed with the actual closing text of a closed turn. Backticks alone
// are references, not deliveries: require an affirmative delivery heading or a
// completed response with a named file field, and leave candidates unpromoted.
export function deliveryPathsFromFinalInlineCode(text, cwd) {
  if (typeof text !== 'string' || text.length > 2 * 1024 * 1024) return []
  const rows = deliveryWithoutFences(text).split('\n').map(line => {
    // Offsets are UTF-16, just like String.slice and the Markdown reader.
    const visible = line.split(''), tokens = []
    const mask = (start, end) => { for (let i = start; i < end; i++) visible[i] = ' ' }
    for (let index = 0; index < line.length; index++) {
      if (line[index] === '\\') { index++; continue }
      if (line[index] === '[') {
        let close = index + 1, depth = 0
        for (; close < line.length; close++) {
          if (line[close] === '\\') { close++; continue }
          if (line[close] === '[') depth++
          if (line[close] === ']') { if (!depth) break; depth-- }
        }
        const link = line[close] === ']' && line[close + 1] === '(' ? deliveryReadDestination(line, close + 2) : undefined
        if (link) { mask(index, link.end); index = link.end - 1; continue }
      }
      if (line[index] !== '`') continue
      let endRun = index + 1
      while (line[endRun] === '`') endRun++
      const marker = line.slice(index, endRun)
      let close = line.indexOf(marker, endRun)
      while (close !== -1 && (line[close - 1] === '`' || line[close + marker.length] === '`')) close = line.indexOf(marker, close + marker.length)
      if (close === -1) { index = endRun - 1; continue }
      tokens.push(line.slice(endRun, close).trim())
      mask(index, close + marker.length)
      index = close + marker.length - 1
    }
    return { context: visible.join('').replace(/\*\*|__/g, ''), tokens, blank: !line.trim() }
  })
  const declined = value =>
    /候选|草稿|非(?:正式)?交付|不(?:作为|列为|算作|用于)?(?:本次|此次)?(?:正式)?交付|不能(?:正式)?交付|(?:尚未|还未|暂未|仍未|未|还没)(?:正式交付|交付|完成|通过|验收|验证|复核)|将(?:在|会|要|生成|交付)|准备(?:生成|交付)|计划(?:生成|交付)|正在(?:生成|制作|处理)/u.test(value) ||
    /(?:待|等待|等候|尚需|仍需|还需|需要|需|尚未|还未|暂未|仍未|未|还没)\s*(?:(?:再|在|用|使用|做|进行|完成)\s*){0,3}(?:(?:Microsoft\s+)?PowerPoint\s*(?:中|内|里)?\s*)?(?:(?:打开|文件|并|后|进行|完成|原生|逐页|全页|完整|人工|最终)\s*){0,6}(?:验收|验证|复核|检查)|原生.{0,16}(?:待完成|未完成|未通过)/iu.test(value) ||
    /\b(?:candidate|draft|checkpoint|in progress|not (?:yet )?(?:ready|complete|delivered|validated))\b|\b(?:awaiting|pending)\b.{0,30}\b(?:native|QA|verification|validation|acceptance)\b/iu.test(value)
  const first = rows.findIndex(row => !row.blank)
  const paragraph = []
  for (let i = first; i >= 0 && i < rows.length && !rows[i].blank; i++) paragraph.push(rows[i].context)
  const opening = paragraph.join('\n')
  // A separate QA section may qualify acceptance without withdrawing files.
  // Actual incomplete files or an explicit withdrawal still revoke delivery.
  let qualityDepth
  const deliveryClaim=rows.filter(row=>{
    const heading=/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(row.context)
    if(heading){if(qualityDepth&&heading[1].length<=qualityDepth)qualityDepth=undefined;if(/^(?:质量|验收|原生兼容性|已知事项|QA\b|quality\b|native\s+(?:QA|acceptance|verification|compatibility)\b)/iu.test(heading[2]))qualityDepth=heading[1].length}
    return !qualityDepth
  }).map(row=>row.context).join('\n')
  const withdrawn=rows.some(row=>/非(?:正式)?交付|不(?:作为|列为|算作|用于)?(?:本次|此次)?(?:正式)?交付|不能(?:正式)?交付|(?:文件|成品|文稿|输出).{0,12}(?:尚未|还未|暂未|仍未|未|还没)(?:生成|写入|保存|完成|可用)|(?:请勿|不要|不能|不可)(?:使用|打开|下载).{0,16}(?:文件|路径|成品)|\bnot\s+(?:for\s+)?delivery\b|\b(?:files?|outputs?|presentations?|deliverables?)\b.{0,30}\b(?:not (?:yet )?(?:complete|ready|available)|incomplete|unavailable)\b|\bdo not (?:use|open|download)\b.{0,25}\b(?:files?|paths?|outputs?)\b/iu.test(row.context))
  const draft=rows.some(row=>/候选|草稿|\b(?:candidate|drafts?|checkpoint|not (?:yet )?delivered)\b/iu.test(row.context))
  if (declined(opening)||declined(deliveryClaim)||withdrawn||draft) return []
  const completed = /已(?:完成|生成|交付)|制作完成|生成完成|\b(?:completed|finished|done)\b/iu.test(opening)
  const paths = [], seen = new Set()
  let section = false
  for (const row of rows) {
    // Markdown commonly separates a heading and its list with blank lines.
    if (row.blank) continue
    if (/^\s*>/.test(row.context) || declined(row.context)) { section = false; continue }
    if (/(?:参考|原始|源|输入|示例|日志|临时)\s*(?:文件|路径|资料|报告|PPTX?|PDF)|\b(?:reference|source|input|example|temporary|log)\s+(?:file|path|report|PPTX?|PDF)/iu.test(row.context)) { section = false; continue }
    const heading = /交付(?:文件|成果|成品|材料|结果)(?:如下)?\s*[:：]|\b(?:final\s+)?deliverables?\s*:|\bdelivered files\s*:/iu.test(row.context) || /^\s*(?:#{1,6}\s+)?(?:交付(?:文件|成果|成品|材料|结果)|(?:final\s+)?deliverables?|delivered files)\s*#*\s*$/iu.test(row.context)
    const field = /(?:^|[\s。.！!；;：:])(?:正式|最终|交付)?(?:文件|成品|PPTX?|PDF(?:\s*预览)?|演示文稿|报告|预览|下载|file|presentation|report|preview|download)\s*[:：]\s*$/iu.test(row.context)
    if (heading) section = true
    else if (section && row.context.trim() && !/^\s*(?:[-*+]\s|\d+[.)]\s)/.test(row.context) && !field) section = false
    if (!section && !(completed && field)) continue
    if (/(?:请|先|须|需要|再|然后)\s*(?:运行|执行|输入)|(?:运行|执行|输入)(?:以下|如下)?(?:命令|脚本)|(?:命令|command|shell|terminal)\s*[:：]|\b(?:run|execute)\b/iu.test(row.context)) continue
    for (const token of row.tokens) {
      // Inline code is a literal filesystem spelling, not a URI. Bare names
      // and commands are ambiguous; only absolute or path-qualified files.
      if (!/^(?:\/|[A-Za-z]:[\\/]|\.{1,2}[\\/]|[^\s\\/:]+[\\/])/.test(token) || /\s(?:--?\w|&&|\|\||;)/.test(token)) continue
      const firstWord = token.split(/\s/, 1)[0].split(/[\\/]/).at(-1)
      if (/\s/.test(token) && /^(?:python(?:\d+(?:\.\d+)*)?|node|bash|sh|zsh|pwsh|powershell|ruby|perl|env|open|.*\.(?:py|sh|bash|zsh|js|mjs|cjs|cmd|bat|ps1))$/i.test(firstWord)) continue
      const path = deliveryFilePath(token, cwd, false)
      if (path && !seen.has(path)) { seen.add(path); paths.push(path) }
    }
  }
  return paths
}

export function deliveryPathsFromFinalText(text, cwd) {
  return [...new Set([...deliveryPathsFromMarkdown(text, cwd), ...deliveryPathsFromFinalInlineCode(text, cwd)])]
}

export function mergeDeliveryPaths(produced, text, cwd) {
  const result = [], seen = new Set()
  const candidates = Array.isArray(produced) ? produced : []
  const add = path => { if (path && !seen.has(path)) { seen.add(path); result.push(path) } }
  for (const value of candidates) {
    // Mutation views already establish that these are files, including README.
    if (typeof value === 'string' && !/[\\/]\s*$/.test(value)) add(deliveryLocalPath(value, cwd))
  }
  const producedNames = new Set(result.map(path => path.split('/').at(-1)))
  // Parsed identities are final: do not reinterpret literal '%' a second time.
  for (const path of deliveryPathsFromFinalText(text, cwd)) {
    // A bare label aliases an existing known file; duplicate basenames keep
    // their precise paths rather than adding an unresolved third choice.
    if (!path.includes('/') && producedNames.has(path)) continue
    add(path)
  }
  return result
}

export function verifiedResearchDeliveryPaths(message) {
  if (!message || message.source?.kind !== 'tool' || !Array.isArray(message.content)) return []
  const paths = [], seen = new Set()
  for (const block of message.content) {
    if (block?.type !== 'tool-result' || block.isError === true || !Array.isArray(block.content)) continue
    for (const part of block.content) {
      if (part?.type !== 'text' || typeof part.text !== 'string' || part.text.length > 2 * 1024 * 1024) continue
      let value
      try { value = JSON.parse(part.text) } catch { continue }
      if (!value || value.ok !== true || value.command !== 'run' || value.artifactVerification !== 'verified' ||
          ['cancelled', 'timeout', 'failed', 'integrity-failed', 'blocked'].includes(value.status) ||
          !Array.isArray(value.delivery?.completed) || !['html', 'pdf'].every(type => value.delivery.completed.includes(type))) continue
      const html = deliveryFilePath(value.artifacts?.html, undefined, false), pdf = deliveryFilePath(value.artifacts?.pdf, undefined, false)
      if (!html || !pdf || !/\.html$/i.test(html) || !/\.pdf$/i.test(pdf)) continue
      for (const path of [html, pdf]) if (!seen.has(path)) { seen.add(path); paths.push(path) }
    }
  }
  return paths
}

/** A successful private demo publisher names its two literal filesystem outputs. */
export function homeGuideDeliveryPaths(message, toolName) {
  const expected = toolName === 'home_presentation_publish' ? ['pptx', 'pdf'] : toolName === 'home_report_publish' ? ['html', 'pdf'] : null
  if (!expected || message?.source?.kind !== 'tool' || !Array.isArray(message.content) || message.content.length !== 1) return []
  const block = message.content[0]
  if (block?.type !== 'tool-result' || block.isError === true || block.toolCallId !== message.source.callId || !Array.isArray(block.content)) return []
  for (const part of block.content) {
    if (part?.type !== 'text' || typeof part.text !== 'string' || part.text.length > 32768) continue
    let value
    try { value = JSON.parse(part.text) } catch { continue }
    if (value?.kind !== 'ework-home-guide-delivery' || value.version !== 1 || value.tool !== toolName || value.ok !== true || value.status !== 'completed' || !Array.isArray(value.files) || value.files.length !== 2) continue
    const paths = value.files.map((file, index) => {
      if (file?.format !== expected[index] || typeof file.path !== 'string' || !/^(?:\/|[A-Za-z]:[\\/])/.test(file.path) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(file.path)) return undefined
      const path = deliveryFilePath(file.path, undefined, false)
      return path?.toLowerCase().endsWith('.' + expected[index]) ? path : undefined
    })
    if (paths.every(Boolean) && new Set(paths).size === 2) return paths
  }
  return []
}

/** Only the host's explicit, readable-file receipt establishes this publication. */
export function presentationDelivery(message,toolName,turn) {
  if(toolName!=='presentation_files'||message?.source?.kind!=='tool'||typeof message.source.callId!=='string'||!Array.isArray(message.content)||message.content.length!==1)return
  const block=message.content[0]
  if(block?.type!=='tool-result'||block.isError===true||block.toolCallId!==message.source.callId||!Array.isArray(block.content)||block.content.length!==1)return
  const part=block.content[0]
  if(part?.type!=='text'||typeof part.text!=='string'||part.text.length>16384)return
  let value;try{value=JSON.parse(part.text)}catch{return}
  if(value?.kind!=='ework-presentation-files'||value.version!==1||value.tool!==toolName||value.ok!==true||value.status!=='available'||value.qualityVerification!=='not-evaluated'||value.callId!==message.source.callId||typeof value.sessionId!=='string'||!value.sessionId||typeof value.turnId!=='string'||!value.turnId||turn!==undefined&&value.turnId!==String(turn)||!Array.isArray(value.files)||value.files.length<1||value.files.length>2)return
  const paths=[],formats=new Set()
  for(const file of value.files){
    if(!['pptx','pdf'].includes(file?.format)||formats.has(file.format)||!Number.isSafeInteger(file.bytes)||file.bytes<1||file.bytes>128*1024*1024||typeof file.sha256!=='string'||!/^[a-f0-9]{64}$/.test(file.sha256)||typeof file.path!=='string'||!/^\//.test(file.path)||/(?:^|\/)\.\.(?:\/|$)/.test(file.path))return
    const path=deliveryFilePath(file.path,undefined,false)
    if(!path||!path.toLowerCase().endsWith('.'+file.format)||paths.includes(path))return
    paths.push(path);formats.add(file.format)
  }
  return{turnId:value.turnId,paths,...(value.complete===true && {complete:true})}
}

export function workspaceAttachmentName(path) {
  if(typeof path!=='string')return
  return /[\\/]附件-[a-f0-9]{16}[\\/][a-f0-9]{16}-([^\\/]+)$/u.exec(path)?.[1]
}

/** Bind an attachment to the actual host call and its owning conversation turn. */
export function verifiedFileDelivery(message,toolName,turn) {
  if(toolName==='presentation_files')return presentationDelivery(message,toolName,turn)
  if(toolName!=='web_download'||message?.source?.kind!=='tool'||!message.source.callId||message?.content?.length!==1)return
  const block=message.content[0],part=block?.content?.[0]
  if(block?.type!=='tool-result'||block.isError!==false||block.toolCallId!==message.source.callId||block.content.length!==1||
    part?.type!=='text'||typeof part.text!=='string'||part.text.length>32768)return
  let file
  try{file=JSON.parse(part.text)}catch{return}
  if(file?.kind!=='workspace-attachment'||file.saved!==true||typeof file.name!=='string'||!file.name||file.callId!==message.source.callId||typeof file.sessionId!=='string'||
    !file.sessionId||typeof file.turnId!=='string'||!file.turnId||turn!==undefined&&file.turnId!==String(turn)||
    !Number.isSafeInteger(file.bytes)||file.bytes<=0||file.bytes>64*1024*1024||typeof file.sha256!=='string'||!/^[a-f0-9]{64}$/.test(file.sha256))return
  const path=deliveryLocalPath(file.path)
  if(!path||!/^(?:\/|[A-Z]:\/)/.test(path)||/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(file.path)||workspaceAttachmentName(path)!==file.name||
    !path.endsWith('/'+file.sha256.slice(0,16)+'-'+file.name))return
  return {turnId:file.turnId,paths:[path]}
}

/** Code Mode settlements are host events, not text printed by run_code. */
export function verifiedCodeFileDelivery(event) {
  const data=event?.data
  if(event?.type!=='tool/code-dispatch'||!['presentation_files','web_download'].includes(data?.name)||data.isError!==false||typeof data.rootCallId!=='string'||!data.rootCallId||typeof data.parentCallId!=='string'||!data.parentCallId||typeof data.subCallId!=='string'||!data.subCallId)return
  return verifiedFileDelivery({source:{kind:'tool',callId:data.subCallId},content:[{type:'tool-result',toolCallId:data.subCallId,isError:false,content:data.content}]},data.name)
}

export const presentationCodeDelivery=event=>event?.data?.name==='presentation_files'?verifiedCodeFileDelivery(event):undefined

/** Dependency-complete plain functions for injection into the upstream bundle. */
export const deliveryModelSource = [
  deliveryLexicalPath, deliveryLocalPath, normaliseDeliveryPath, deliveryFilePath, deliveryWithoutFences,
  deliveryUnescapeMarkdown, deliveryReadDestination, deliveryReadTitle,
  deliveryPathsFromMarkdown, deliveryPathsFromFinalInlineCode, deliveryPathsFromFinalText,
  mergeDeliveryPaths, verifiedResearchDeliveryPaths, homeGuideDeliveryPaths,presentationDelivery,workspaceAttachmentName,verifiedFileDelivery,verifiedCodeFileDelivery
].map(fn => fn.toString()).join('\n')
