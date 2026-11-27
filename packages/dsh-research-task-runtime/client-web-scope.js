export const publicWebTools = Object.freeze(['web_search', 'web_fetch'])

export function authoredInstruction(text) {
  if (typeof text !== 'string') return ''
  return text.split(/(?:以下(?:是|为)?(?:待分析的)?(?:原文|资料|材料|会议记录|网页正文|附件正文|引用内容)|\b(?:source text|quoted material|article to summarize))\s*[:：]\s*\n/iu,1)[0]
    .replace(/`{3}[\s\S]*?`{3}|^>[^\n]*|[“「][^”」]*[”」]|"[^"\n]*"/gmu,' ')
}

const webLookup = /https?:\/\/|豆包搜索|官网|网页|网上|上网|联网|互联网|外网|外部资料|搜索引擎|在线(?:查|搜)|\b(?:online|web|internet|browse|website|look up|search)\b/iu
export function requestsWebLookup(text) {
  return webLookup.test(authoredInstruction(text))
}

// "Build an offline app" constrains the deliverable. "Work offline" constrains
// the agent. Leave any separate, explicit network ban in the sentence intact.
const offlineDeliverable = /离线(?:版|应用|页面|网页|游戏|工具|看板|工作台|报告|文件|副本|缓存|地图|笔记|阅读器|(?:HTML\s*)?(?:交互)?组件|HTML|卡片)|(?:支持|可以|能够|可|能)离线(?:使用|运行|打开|浏览|部署|访问|工作)|(?:离线(?:可用|运行|使用)|(?:不需要|无需)联网)的(?:应用|页面|网页|游戏|工具|看板|工作台)|\boffline(?:[- ]first|[- ]capable)?\s+(?:app(?:lication)?|game|page|tool|dashboard|report|copy|map|cache|reader)s?\b|\b(?:runs|works|usable|available) offline\b/giu
const networkBan = /(?:禁止|严禁|请勿|勿|不能|不得|不允许|别|不(?:要|用|必|许|需(?:要)?)?|无需|无须)\s*(?:再|去|额外|进行|通过)?\s*(?:联网|上网|(?:任何)?网络连接|(?:访问|使用)(?:外网|网络|互联网|外部网站|外部来源|外部数据源)|(?:网页|网络|网上|在线)(?:搜索|查询|检索|查|搜)|(?:搜索|查询|检索)(?:网页|网络|互联网)|(?:使用|调用)(?:网页搜索|豆包搜索|web_search|web_fetch))|离线/iu
const englishNetworkBan = /\b(?:offline|no additional (?:network|web) access|no (?:internet|network|web(?: access| search)?)|without (?:using )?(?:the )?(?:internet|network|web)|(?:do not|don't|never) (?:go online|(?:use|search|browse|access) (?:the )?(?:internet|network|web)))\b/iu
const onlyLocal = /(?:只|仅)(?:限|可|能|允许)?\s*(?:用|依[据照]|基于|根据|参考|使用|查看|读取|分析|检索|搜索|查找|读|看)?\s*(?:在|从)?\s*(?:本机|本地(?!运行|部署|安装)|所附(?:文件|材料|数据)|附件|(?:当前|本条|本轮|这条)(?:消息|对话)(?:中|里|已给|的数据|的资料|的内容)|(?:当前|已)?(?:选中|选区)(?:范围|内容)?|(?:用户|我)(?:已)?提供的(?:资料|数据|文件))/iu
const englishOnlyLocal = /\bonly (?:use|read|consult|search|consider) (?:the |my |this )?(?:local|attached|provided|selected) (?:data|files?|sources?|material|documents?|content|selection)\b/iu
// Limiting the entities to the attached tickers still permits a request to
// look up those tickers' current values from a public source.
const entityScope = /^(?:中|里|上)?(?:列出|提供|指定|包含)?的?(?:基金|股票|证券|产品|机构)?(?:代码|名单|名称|分组|标的|分类)/u

export function restrictsWebLookup(text) {
  const input=authoredInstruction(text).replace(offlineDeliverable,' ')
  if (networkBan.test(input) || englishNetworkBan.test(input) || englishOnlyLocal.test(input)) return true
  const match=onlyLocal.exec(input)
  return Boolean(match && !entityScope.test(input.slice(match.index+match[0].length)))
}

// "Read this link, with no additional browsing" admits exactly the supplied
// destinations. An unconditional network ban still closes the reader.
export function permittedWebReferences(text) {
  const instruction=authoredInstruction(text)
  const rest=instruction.replace(/(?:禁止|不要|请勿|无需|不许|不得)额外联网|\bno additional (?:network|web) access\b/giu,'')
  if (rest===instruction || restrictsWebLookup(rest)) return []
  const urls=new Set()
  for(const match of rest.matchAll(/https?:\/\/[^\s<>"'`，。；！？、（）【】]+/giu)){
    try {
      const url=new URL(match[0].replace(/[.,;!?)\]]+$/u,''))
      if(!url.username && !url.password) urls.add(url.href)
    } catch {}
  }
  return [...urls]
}

export function scopedWebTool(tool,scope) {
  if (!scope.offline) return tool
  if (tool.name!=='web_fetch' || !scope.webReferences?.length) return
  const parameters=tool.parameters??{}, url=parameters.properties?.url??{type:'string'}
  const allowed=scope.webReferences.filter(value=>!url.enum || url.enum.includes(value))
  if (allowed.length) return {...tool,parameters:{...parameters,properties:{...parameters.properties,url:{...url,enum:allowed}}}}
}

export function permitsWebCall(scope,name,args) {
  if (!scope.offline) return true
  if (name!=='web_fetch' || !scope.webReferences?.length) return false
  try { return scope.webReferences.includes(new URL(args.url).href) } catch { return false }
}

export function isExternalLookup(name) {
  return publicWebTools.includes(name) || ['public_data_query','financial_query'].includes(name) || name?.startsWith('ework__')
}
