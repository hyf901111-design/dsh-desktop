import { browserAddress } from '../browser/model'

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

export function commandWebsite(input: string, platform = process.platform): WebTarget | undefined {
  const text = input.trim().replace(/[。！]+$/u,'').trim()
  if (/[\\\p{Cc}\p{Cf}]/u.test(text)) return
  const command = text.replace(/^(?:请|麻烦你?)\s*/u,'').replace(/^(?:帮我|给我|帮忙)\s*/u,'')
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
