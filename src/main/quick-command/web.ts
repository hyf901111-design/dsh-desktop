import { browserAddress } from '../browser/model'
import { clientDestination } from '../../shared/command-navigation'

// Only complete, standalone instructions from the command bar are eligible.
// Never infer a URL from a model reply, a page, or a partial transcript.
const sites = new Map([
  ['百度', 'www.baidu.com'], ['baidu', 'www.baidu.com'], ['百度搜索', 'www.baidu.com'],
  ['谷歌', 'www.google.com'], ['google', 'www.google.com'], ['谷歌搜索', 'www.google.com'],
  ['必应', 'www.bing.com'], ['bing', 'www.bing.com'], ['github', 'github.com'],
  ['知乎', 'www.zhihu.com'], ['微博', 'weibo.com'], ['小红书', 'www.xiaohongshu.com'],
  ['哔哩哔哩', 'www.bilibili.com'], ['b站', 'www.bilibili.com'], ['bilibili', 'www.bilibili.com'],
  ['淘宝', 'www.taobao.com'], ['京东', 'www.jd.com'], ['抖音', 'www.douyin.com'],
  ['youtube', 'www.youtube.com'], ['chatgpt', 'chatgpt.com'], ['豆包', 'www.doubao.com'],
  ['deepseek', 'www.deepseek.com'], ['维基百科', 'zh.wikipedia.org']
])
const macBrowsers = new Map([
  ['chrome','com.google.Chrome'], ['google chrome','com.google.Chrome'], ['谷歌浏览器','com.google.Chrome'],
  ['safari','com.apple.Safari'], ['edge','com.microsoft.edgemac'], ['firefox','org.mozilla.firefox']
])

export type WebTarget = { url: string; bundle?: string }

// Only explicit public site searches. Never treat an instruction to fill a
// field as consent to submit, or pass credentials or a second action as a query.
const searches = new Map([
  ['www.baidu.com','/s?wd='], ['www.google.com','/search?q='], ['www.bing.com','/search?q='],
  ['github.com','/search?q='], ['www.youtube.com','/results?search_query='],
  ['zh.wikipedia.org','/w/index.php?search='], ['www.zhihu.com','/search?q=']
])

function namedSearch(command:string) {
  const match = /^(?:在|用|使用)\s*([\p{L}\p{N}]{1,24}?)\s*(?:网站|网页|首页)?(?:上|里|中)?(?:的?(?:搜索框|搜索栏|搜索条)(?:中|里|内)?)?[，, ]*(?:帮我)?(?:搜索|搜一下|搜一搜|检索)(.+)$/iu.exec(command)
  if (!match) return
  const host = sites.get(match[1]!.toLowerCase())
  const path = host && searches.get(host)
  const raw = match[2]!.trim()
  if (!path || /[.]|密码|验证码|口令|密钥|私钥|授权|登录|助记词|银行卡|身份证|token|password|secret|并|再|接着|顺便|以后|完后|点第|点开|按下|下载|转账|付款|吗[。！]?$/iu.test(raw)) return
  const query = searchQuery('搜索'+raw)
  if (query) return {url:'https://'+host+path+encodeURIComponent(query)}
}

export function commandWebsite(input: string, platform = process.platform): WebTarget | undefined {
  const text = input.trim().replace(/[。！]+$/u,'').trim()
  if (/[\\\p{Cc}\p{Cf}]/u.test(text)) return
  const command = text.replace(/^(?:请|麻烦你?)\s*/u,'').replace(/^(?:帮我|给我|帮忙)\s*/u,'')
    .replace(/^(?:把|将)?\s*((?:默认|谷歌)?浏览器|google chrome|chrome|safari|edge|firefox)\s*(?:切换到|切到|转到|跳转到|换成|改到)\s*/iu,'用$1打开')
    .replace(/^打开\s*((?:默认)?浏览器)\s*[，,]?\s*(?:然后|再)?(?=打开|访问|进入|前往|转到)/u,'用$1')
  const search = namedSearch(command)
  if (search) return search
  const browser = /^(?:使用|用|在)\s*(默认浏览器|浏览器|谷歌浏览器|google chrome|chrome|safari|edge|firefox)\s*(?:中|里)?\s*/iu.exec(command)
  const bundle = macBrowsers.get(browser?.[1]?.toLowerCase() ?? '')
  if (bundle && platform !== 'darwin') return
  const match = /^(?:打开|访问|进入|前往|转到|open\s+|go to\s+)\s*(?:一下\s*)?(?:一个|个)?(?:网址[：:]?\s*)?(.+)$/iu.exec(command.slice(browser?.[0].length ?? 0))
  if (!match) return
  const target = match[1]!.trim()
  const site = target.replace(/!$/u,'').replace(/(?:的?\s*(?:网页|网站|官网|首页|主页))?吧?$/u,'').trim().toLowerCase()
  // A bare app name can mean an installed application rather than its site.
  if (!browser && !/(?:网页|网站|官网|首页|主页)吧?$/u.test(target) &&
    /^(?:微博|小红书|淘宝|京东|抖音|豆包|chatgpt|deepseek)$/u.test(site)) return
  const host = sites.get(site)
  if (host) return { url: 'https://' + host + '/', bundle }

  // Require a DNS name. Reject userinfo, file paths, IPs, local services,
  // other schemes, and any trailing natural-language instructions.
  const address = target.replace(/[。点](?=(?:com|cn|org|net|io|dev)(?:[./]|$))/giu,'.')
  if (address.endsWith('?')) return
  if (!/^(?:https?:\/\/)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?:[/?#][\x21-\x7e]*)?$/i.test(address)) return
  const explicit = /^https?:\/\//i.test(address)
  const url = URL.parse(explicit ? address : 'https://' + address)
  if (!url) return
  if (/\.(?:local|localhost|internal|lan|home|invalid)$/i.test(url.hostname)) return
  if (!explicit && !/\.(?:com|org|cn|net|io|edu|gov|co|ai|dev|me|tv|hk|uk|jp|de|fr|us|info|xyz)$/i.test(url.hostname)) return
  return { url: browserAddress(url.href), bundle }
}

// Split only at an explicit action boundary, not at an arbitrary substring
// of the URL or of quoted text. The model still sees the whole instruction.
export function websiteSequence(text: string) {
  if (/[\r\n]|不要打开|先别|如果|假如|不准|能否|是否|别打开|禁止|密码|验证码|口令|密钥|不要截|不许截|怎么|如何|[？]/u.test(text)) return
  // Dictation often omits a comma between a known site and its first verb.
  // Do not split inside the path of a literal URL.
  const spoken = /^(.+?)(?=搜索|搜一下|查找|查询|点击|输入|填写)/u.exec(text)?.[1]
  if (spoken && !spoken.includes('/')) {
    const site = commandWebsite(spoken)
    if (site) return site
  }
  const boundary = /(?:[，,。；;]\s*|\s+|然后|之后|并且|并|再|后)(?=(?:然后|之后|并且|并|再|帮我|在|用|点击|点开|找|搜|查询|查找|输入|填写|选择|滚动|下拉|查看|阅读|看看|click\b|search\b|type\b|and\b))/giu
  for (const m of text.matchAll(boundary)) {
    const website = commandWebsite(text.slice(0,m.index))
    if (website && !/[?#]/.test(website.url)) return website
  }
}

export function isContinuation(text: string) {
  // A dictated form label may precede the verb, with an ASR comma. Require
  // a field noun so that "在另一个应用里输入…" never targets the previous tab.
  if (/[\r\n]|不要(?:看|操作|打开|截|读取|点击|输入|搜索)|禁止|如果|假如|怎么|是否|能否|密码|验证码|密钥|口令|不许截|私钥|助记词|授权码|如何|[?？]/u.test(text)) return false
  const form = /^(?:请|麻烦你?)?(?:帮我)?(?:再|然后|接着|继续)?在(?:个人|用户|我的|当前)?(?:输入框|文本框|备注栏?|搜索栏|标题栏?|姓名|名称|内容)(?:中|里|内)?[，, ]*(?:输入|填入|填写|键入)/u
  const readLink = /^(?:请|麻烦你?)?(?:帮我)?查看(?:全部|更多|详情|历史|版本|记录|原文|全文|目录|评论|结果|文档|帮助|大图|介绍)(?:记录|详情)?[。！!]?$/u
  return form.test(text) || readLink.test(text) || /^(?:回到)?(?:上一页|下一页)[。！]?$/u.test(text) ||
    /^(?:请|麻烦你?)?(?:帮我)?(?:再|然后|接着|继续)?(?:在(?:这里|上面|里面|刚才|这个|该|当前页|搜索框|输入框)|第[一二两三四五六七八九十百0-9]+[条个项行页张]|点(?:发送|提交|确认|确定|取消|保存|搜索|下一步|完成|关闭|返回)|点第|点这|点那|选这|往[上下]|向[上下]翻|翻页|下一个|上一个|返回|搜索|检索|搜一下|搜一搜|查询|查找|点击|点开|点一下|打开第|选择|选中|输入|填写|填入|把搜索框|把输入框|滚动|下拉|向[上下]滚|查看第|回车|按下|click\b|search\b|type\b|scroll\b)/iu.test(text)
}

// Only an explicit, single search instruction may combine filling and submitting.
export function searchQuery(text: string) {
  if (!isContinuation(text) || /再点|再按|再搜|并且|并点|接着|不要|不许|别|然后|之后|提交|发送|点击|打开|不准|禁止|暂时|输入|填写|只填|先填|等我|搜索框|搜索栏|搜索按钮|取消|停止|do not|only|[，,；;？?]/u.test(text)) return
  return /^(?:请)?(?:帮我)?(?:搜索|搜一下|搜一搜|检索|search\s+)\s*([\p{L}\p{N}][\p{L}\p{N} ._-]{0,79})[。！]?$/iu.exec(text)?.[1]?.trim()
}

// Browser input may become a URL. Keep it on the same narrow allowlist as
// a standalone site request, or accept one plain, non-sensitive search.
export function clientBrowserInput(text: string) {
  const website = commandWebsite(text)
  if (website && !website.bundle && !/默认浏览器/.test(text)) return {address:website.url}
  const query = searchQuery(text)
  if (query && !/[.]|密码|验证码|口令|密钥|私钥|授权码|登录|助记词|银行卡|身份证|token|password|secret/iu.test(query))
    return {address:query,query}
}

export function clientBrowserRequest(text: string) {
  if (/[\r\n]/u.test(text)) return
  const parts = /^(.{1,56}?浏览器)(?:里面|里|中|内)?\s*[，,。]?\s*(?:然后|接着|并且|再|并|后)?\s*(.+)$/u.exec(text.trim())
  if (!parts) return
  const target = parts[1]!.replace(/^((?:请|麻烦你?)?(?:帮我|给我)?)(?:在|使用|用)\s*/u,'$1打开')
  if (clientDestination(target)?.app !== 'browser') return
  return clientBrowserInput(parts[2]!)
}

// Require exactly one approved site prefix and one complete search. The
// browser is resolved independently before the query can leave the host.
export function websiteSearch(text:string, expected:WebTarget) {
  const match = /^(.*?)(搜索|搜一下|搜一搜|检索|search\s+)(.+)$/iu.exec(text.trim())
  if (!match) return
  const prefix = match[1]!.trimEnd().replace(/(?:然后|之后|并且|并|再|后|and)\s*$/iu,'').replace(/[，,。；;]\s*$/u,'').trim()
  const site = commandWebsite(prefix)
  if (!site || site.url!==expected.url || site.bundle!==expected.bundle || /[?#]/.test(site.url)) return
  return searchQuery(match[2]!+match[3]!)
}
