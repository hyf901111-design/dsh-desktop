// Produce candidates, never actions. The regular command parser still has
// to resolve every UI label and check ownership of each list selection.
const qualifier = /^(?:(?:嗯|呃|啊|那个|好[的了]?|行了|现在|然后|接着|接下来|先|再|就|也|还要|顺便|请你?|麻烦你?|劳驾|你帮我|帮忙|帮我|给我|替我|带我|让我|我想要?|我要|从这[儿里])[，,、\s]*)+/u
const request = /^(?:请问)?(?:你|您)?(?:可不可以|能不能|能否|可以|能|方便)(?:请你)?/u
const tag = /[，,]?(?:好不好|行不行|好[吗么]|行[吗么]|可以[吗么]|成吗)[呀啊]?[?？]?$/u
const suffix = /(?:一下下?|一下子|(?<!底)下)?(?:吧|啊|呀|啦|呗|哈)?(?:[，,]?谢谢你?)?$/u
const literal = /[「」“”《》"'\r\n]|名为|叫做?|标题|输入|键入|填入|粘贴|写入|网址|https?:|发给|转发/u
const unsafe = /不要|别|不想|不对|没让|没有|不许|禁止|算了|等等|等一下|如果|要是|假如|比如|刚才说|怎么|为什么|是否|告诉|他说|她说|我说|你说|的时候|然后再说|删除|清除|清空|提交|发送|付款|支付|转账|授权|密码|验证码/u

// Recognize changes of mind before either a shortcut or the desktop fallback.
// A dictated message or quoted passage can itself contain such language.
export function withdrawnRequest(text: string) {
  if (literal.test(text)) return false
  return /(?:算了|说错了|口误|等一等|等一下|先别|先不|别点|不要再|别打开|不对|还是不要|取消刚才|说反了|先等等|等会儿?再|先停一下)/u.test(text)
}

// Aliases are matched only against a complete UI noun, never inside a title,
// a search term, or an application name when another window has the focus.
const aliases: [RegExp,string][] = [
  [/^(?:主界面|起始页|工作台首页|工作区首页|工作页|工作模式|工作)$/u,'工作首页'],
  [/^(?:(?:当前|这个|本)应用的?(?:主页|首页|欢迎页)|应用主页)$/u,'应用首页'],
  [/^(?:投研|研报看板|研究板|研究面板|投研看板|研究画布)$/u,'研究看板'],
  [/^(?:笔记本|记笔记|写笔记)$/u,'笔记'],
  [/^(?:表|工作表|电子表)$/u,'表格'],
  [/^(?:演示稿|幻灯|幻灯片演示|PPT演示|PPT演示文稿)$/iu,'演示'],
  [/^(?:(?:图片|图像)(?:生成|制作|编辑|画布)|生图|绘图|画图|图片工作台)$/u,'图像工厂'],
  [/^(?:消息中心|聊天消息|即时消息|消息列表|聊天窗口)$/u,'消息'],
  [/^(?:网页浏览器|网页浏览|内置浏览器)$/u,'浏览器'],
  [/^(?:任务计划|定时任务列表|定时任务管理|计划任务列表)$/u,'定时任务'],
  [/^(?:插件管理|插件管理中心)$/u,'插件中心'],
  [/^(?:已安装的插件|我的插件)$/u,'已安装插件'],
  [/^(?:技能库|我的技能|插件技能)$/u,'技能列表'],
  [/^(?:知识库记忆|经验和记忆|经验记忆)$/u,'经验记忆'],
  [/^(?:知识库文件|知识库资料|知识库的文件|知识库里的文件)$/u,'文件资料'],
  [/^(?:偏好设置|客户端设置|设置菜单|设置窗口)$/u,'设置'],
  [/^(?:探索菜单|探索窗口|探索中心|探索入口)$/u,'探索'],
  [/^(?:壁纸|主题和壁纸|主题与壁纸|背景壁纸)$/u,'主题壁纸'],
  [/^(?:应用管理|我的应用|管理应用|管理我的应用|我的应用管理)$/u,'管理我的应用'],
  [/^(?:创建应用|新建应用|应用工厂)$/u,'创建应用'],
  [/^(?:搜索|搜索框|搜索窗口|搜索栏|搜索面板|(?:历史)?(?:会话|对话|聊天记录)(?:的)?搜索(?:框|窗口|栏|面板)?|搜索(?:会话|对话))$/u,'会话搜索'],
  [/^(?:(?:(?:屏幕|控件|按钮|界面)(?:上的?)?)?(?:编号|序号|数字标记|数字编号|数字标签)|(?:屏幕|控件|按钮|界面)上的?数字)$/u,'编号'],
]

function controlNoun(raw: string) {
  const noun = raw.replace(/^(?:这个|那个|这一个|那一个|一[个份篇张])/u,'')
    .replace(/(?:那边|这边|那里|这里|里边|里面|那儿|这儿|里|那一页|这一页|[这那]个(?:页面|模式|应用|界面|功能))$/u,'')
  const side = /^(左|右)(?:侧|边|面|手边|方)?的?(?:这|那)?(?:一?[个块条列排溜])?(?:侧边栏|侧栏|边栏|栏|面板|工具栏|导航栏|菜单栏|菜单|列表|边的栏|窗口|栏位|对话框)?$/u.exec(noun)
  if (side && noun.length>1) return side[1]+'侧栏'
  if (/^(?:底部|底下|下面|下方|下边|最下方|最下面)的?(?:那|这)?(?:一?[个块条排])?(?:面板|栏|工具栏|窗口|底栏)?$/u.test(noun)) return '底部面板'
  const tab = /^右(?:侧|边|面|手边)(?:侧边栏|边栏|栏|屏|面板)?(?:里面|里)?的?(?:那个|这个)?(工作|文件|知识库|对话|聊天|会话|(?:跟|和)(?:助手|智能体)聊天)(?:的?地方|页签|标签页|面板|窗口|页|栏|列表|区|那一栏|这一栏|那边)?$/u.exec(noun)
  if (tab) return '右侧'+(/聊|会话/u.test(tab[1]!)?'对话':tab[1])
  if (/^(?:我的?)?(?:最近|近期|之前|刚才)(?:打开|使用|做|编辑|用|访问)?过?的?(?:那些|所有)?(?:项目列表|项目清单|工作项目|项目有哪些|(?:都?有?哪些)?项目)$/u.test(noun)) return '最近项目'
  if (/^(?:我的?)?(?:这周|本周|今天|本月|这个月)?的?(?:还剩多少|剩下的|剩余的?|剩下|还有多少|当前)?(?:额度|用量|配额|可用额度|量)(?:还剩多少|剩多少|还有多少|使用情况|情况|余额|还够不够|用了多少)?$/u.test(noun)) return '管理用量'
  if (/^知识库(?:里(?:面)?的?|的)(?:文件|资料|文件资料|记忆|经验记忆)$/u.test(noun))
    return noun.endsWith('记忆') ? '经验记忆' : '文件资料'
  const section = noun.replace(/^探索(?:页|面板)?(?:里(?:面)?的?|的)(?=壁纸|主题|管理用量|应用程序|快速开始)/u,'')
    .replace(/(?:界面|页面|模式|模块|功能|选项卡|标签页|页签|这一栏|那一栏|那一项|这一项)$/u,'')
    .replace(/^(设置|探索)业$/u,'$1页')
  return aliases.find(([pattern])=>pattern.test(noun) || pattern.test(section))?.[1] ?? section
}

// A query is bounded either by a conversation label after it, or by an
// explicit search location before it. Do not tokenize the captured text.
function lookup(words: string) {
  const topic = /^(?:找一找|找找|找|搜一搜|搜搜|搜索|搜|查查|查找|查|检索|翻一翻|翻翻|翻出)(?:一下|下)?(?:(?:我们?|咱们)?(?:以前|之前|上次|历史)?(?:聊过?|讨论过?|有关|关于|提到过?|说过|谈到过?)的?)?\s*(.+?)的(?:那[条个次段份]|之前的)?(?:会话|对话|聊天|聊天记录|对话记录|会话记录)$/u.exec(words)
  const located = /^(?:在|到|去)?(?:历史)?(?:会话|对话|聊天记录)(?:里面|中|里)(?:帮我|给我)?(?:找一找|找找|查找|找|搜一搜|搜搜|搜索|搜|查查|查|检索)(?:一下|下)?\s*(.+)$/u.exec(words)
  const query = topic?.[1]?.trim().replace(/^(?:跟|和)(.+)(?:相关|有关)$/u,'$1') ?? located?.[1]?.trim()
  if (query && !/^(?:会话|对话)/u.test(query) && !/[，,、。；;！!？?]/u.test(query)) return '搜索会话“'+query+'”'
}

function ordering(words: string) {
  const order = /^(?:把|将)?(?:左边|左侧栏?|侧边栏?|侧栏|左边栏)?(?:里|上)?的?(?:这些|那些)?(?:会话列表|对话列表|会话|对话|列表)?(?:还是)?(?:给我|帮我)?(?:切换|换|改|切)?(?:成|到|回)?按(?:照)?(时间(?:顺序|先后)?|最近(?:用|使用|打开|访问)?过?的?(?:时间)?|工作区|目录|项目)(?:来)?(?:排一排|排列|排序|排|显示|展示|分组|分类|归类|分一下组|视图)(?:会话|对话)?$/u.exec(words)
  if (order) return /工作区|目录|项目/u.test(order[1]!) ? '按工作区显示' : '按时间显示'
  if (/^(?:把|将)?(?:左侧栏|左边栏|左栏|侧边栏|会话列表|会话)?(?:切换|换|改|切)(?:成|到|回)(?:按)?(?:时间|最近会话|最近使用|工作区|目录|项目)(?:视图|模式|分组)?$/u.test(words))
    return /工作区|目录|项目/u.test(words) ? '按工作区显示' : '按时间显示'
}

function numbering(words: string) {
  if (words==='编号') return
  const badge = /^(?:点开|点击|点|选择|选中|选)(?:一下|下)?(?:第|编号)?([一二两三四五六七八九十\d]{1,3})号(?:的)?(?:那个|这个)?(?:按钮|控件)?$/u.exec(words)
  if (badge) return '点击编号'+badge[1]
  if (/^(?:把|将)?(?:屏幕上|界面上)?的?(?:这些|那些)?(?:编号|数字|序号)(?:都)?(?:取消|去掉|撤掉|隐藏)$/u.test(words)) return '隐藏编号'
  if (/^(?:给|把|将)?(?:屏幕上?|界面上?)?的?(?:所有|这些|那些)?(?:能点的|可以点击的|可点击的)?(?:按钮|控件|地方|位置|选项)?(?:全都|都|全部)?(?:标|标注|标出|显示|编|加)(?:一下|个|上)?(?:号|编号|序号|数字)(?:显示出来|标出来)?$/u.test(words)) return '显示编号'
}

function creation(words: string) {
  const match = /^(新建|创建|新开|建|开|来|起草)(?:一?[个张篇份本项段场]|一)?(?:新的?|全新的?)?(空白的?|空的?)?(.+)$/u.exec(words)
  if (!match) return
  const label = match[3]!
  if (/^(?:会话|对话|工作|当前应用会话|本应用会话)$/u.test(label) && !match[2]) return '新建'+label
  const noun = controlNoun(label)
  if (match[2]) return '新建空白'+noun
  if (noun === '应用') return '新建应用'
  if (/^(?:新建|创建|新开|建)$/u.test(match[1]!)) return '新建'+noun
}

// Use the same verbs on both sides of an object. The short modifier 下
// must not consume the beginning of 下方, 下面 or 下边.
const show = '打开|点开|点进|选中|展开|拉开|调出来?|弹出来?|显示出来|显示|列出来?|列给我|拉出来?|找出来?|拿出来?|放出来?|呼出来?|开'
const hide = '收起来?|收回去|收回|收掉|收拢|收|折叠起来|折叠|合上|隐藏起来|隐藏|藏起来|关掉|关上|关了|关闭|关回去|关|退出'
const go = '点击|点|进到|进入|进|前往|去|到|切换回(?:到|去)?|切换到|切换成|切换|切到|切回(?:到|去)?|切成|切|换到|换回到?|换成|跳转到|跳到|转到|回到|返回到?|回|看看|看|查看|选择|选|列一列|列'
const direct = new RegExp('^(?:('+hide+')|(?:'+show+'|'+go+'))(?:一下|下(?!方|面|边)|一看)?(.+)$','u')
const reverse = new RegExp('^(.+?)(?:也|都|先|再|重新|帮我|给我|替我|请你|麻烦你?)*(?:('+hide+')|(?:'+show+'))$','u')

function clause(input: string) {
  const phrase = input.trim().replace(qualifier,'')
  if (!phrase || /[?？]/u.test(phrase)) return
  const search = lookup(phrase) ?? lookup(phrase.replace(suffix,''))
  if (search) return search
  const words = phrase.replace(/\s+/gu,'').replace(suffix,'')
    .replace(/(?:来?看一看|看看|瞧瞧|看下|看一下|给我看)$/u,'')
  // Ordinals are candidates only. The command parser requires a matching list.
  if (/^(?:第[一二两三四五六七八九十\d]{1,3}|最后一)[个条项份张篇]$/u.test(words)) return words
  const switchTab = /^(?:把|将)?右(?:边|侧|手边)(?:的)?(?:侧边栏|边栏|栏|屏|面板|工作栏)?(?:给我|帮我)?(?:切换|换|切|改)(?:回|到|成)(文件|知识库|对话|聊天|工作)(?:页签|标签页)?$/u.exec(words)
  if (switchTab) return '打开右侧'+(switchTab[1]==='聊天'?'对话':switchTab[1])
  const action = ordering(words) ?? numbering(words) ?? creation(words)
  if (action) return action
  const inverted = reverse.exec(words.replace(/^(?:把|将)/u,''))
  const forward = inverted ? undefined : direct.exec(words)
  const object = inverted?.[1] ?? forward?.[2]
  if (!object) return
  const noun = controlNoun(object)
  if (!noun || /^选/u.test(words) && !/^(?:第|最后一)/u.test(noun)) return
  return (inverted?.[2] || forward?.[1] ? '关闭' : '打开')+noun
}

export function spokenNavigation(text: string) {
  if (text.length > 240 || literal.test(text) || unsafe.test(text) || withdrawnRequest(text)) return
  let words = text.trim().replace(/[。！!]+$/u,'').replace(qualifier,'').replace(tag,'')
  // Only treat a stated difficulty as context when followed by an
  // independently addressed request. A later command must still compile.
  words = words.replace(/^(?:[这那]几?个)?(?:控件|按钮|图标|选项|字|文字)(?:我)?(?:都|太小)?(?:看不清|分不清|认不出|看不见)了?[，,]\s*(?=能不能|请|帮我|麻烦)/u,'')
  if (request.test(words)) words = words.replace(request,'').replace(/(?:吗|么|嘛)?[呀啊]?[?？]?$/u,'').replace(qualifier,'')
  if (/[?？]/u.test(words)) return
  words = words.replace(/(?:暂时)?不用了[，,]\s*(?=(?:帮我|给我)?(?:收|关|隐藏|折叠))/u,'')
  // A recognition pause can occur between a fronted object and its verb.
  // Do not discard an arbitrary preamble, explanation or unknown last step.
  words = words.replace(/[，,、]\s*(?=(?:还是)?(?:帮我|给我)?(?:打开|收起|关掉|关闭|展开|点开|按))/gu,(pause,offset:number) => {
    const before = words.slice(0,offset)
    return /^(?:把|将)?(?:第.{1,4}[个条项份]|最后一[个条项份]|(?:左|右|底|下|侧).{0,12}(?:面板|栏|会话|列表|窗口)|会话|对话|设置|探索)$/u.test(before) ? '' : pause
  })
  // With an unbounded spoken query, a conjunction alone is not proof
  // of a second action. Require a pause before a subsequent instruction.
  if (lookup(words) && /然后|接着|接下来|并且|之后/u.test(words)) return
  const parts = words.split(/(?:[，,、。；;]?\s*(?:然后|接下来|接着|并且|之后)\s*[，,、]?|[，,、。；;])/u)
    .flatMap(part => {
      // 再 can modify the verb in an object-first clause. Only separate
      // two actions when the left side already contains an imperative.
      const next = part.split(/再(?=打开|切|换|回|进|看|收|关|按|点|选|把|帮我|去|新建|创建)/u)
      if (next.length===1 || !clause(next[0]!) || lookup(part.trim().replace(qualifier,''))) return [part]
      return next
    })
  if (parts.length>5) return
  const candidates: string[] = []
  for (const part of parts) {
    const candidate = clause(part)
    if (!candidate) return
    candidates.push(candidate)
  }
  return candidates
}
