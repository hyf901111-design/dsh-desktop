// Produce a candidate, never an action. The regular command parser still has
// to account for every clause, resolve each UI label and check list ownership.
// Do not strip an arbitrary preamble, explanation or unknown trailing action.
const qualifier = /^(?:(?:嗯+|呃+|那个|好[的了]?|现在|然后|接着|先|再|就|请你?|麻烦你?|劳驾|帮忙|帮我|给我|替我|带我|让我|我想要?|我要)[，,、\s]*)+/u
const suffix = /(?:那边|这里|这边|一下子?|一下下|下)?(?:吧|啊|呀|啦|呗)?(?:[，,]?谢谢)?[。！!]*$/u
const literal = /[「」“”《》"'\r\n]|名为|叫做?|标题|输入|键入|填入|粘贴|写入|网址|https?:|发给|转发/u
const unsafe = /不要|别|不想|不对|没让|没有|不许|禁止|算了|等等|等一下|还是|如果|比如|刚才说|怎么|为什么|是否|告诉|他说|她说|我说|你说|的时候|然后再说|删除|清除|清空|提交|发送|付款|转账|授权|密码|验证码/u

// Recognize changes of mind before either a shortcut or the desktop fallback.
// A dictated message or quoted passage can itself contain such language.
export function withdrawnRequest(text: string) {
  if (literal.test(text)) return false
  return /(?:算了|说错了|口误|等一等|等一下|先别|先不|别点|不要再|别打开|不对|还是不要|取消刚才|说反了|先等等|等会儿?再|先停一下)/u.test(text)
}

function controlNoun(noun: string) {
  const side = /^(左|右)(?:侧|边|面|手边|方)?的?(?:这|那)?个?(?:侧边栏|侧栏|边栏|栏|面板|边的栏|窗口)$/u.exec(noun)
  if (side) return side[1]+'侧栏'
  if (/^(?:底部|底下|下面|下方|下边)的?(?:那|这)?个?(?:面板|栏|工具栏|窗口)$/u.test(noun)) return '底部面板'
  const tab = /^右(?:侧|边|面|手边)(?:栏|屏|面板)?(?:里面|里)?的?(工作|文件|知识库|对话)(?:页签|标签页|面板)?$/u.exec(noun)
  if (tab) return '右侧'+tab[1]
  if (/^(?:我的?)?最近(?:打开|使用|做|编辑|用)?过?的?(?:项目|项目列表)$/u.test(noun)) return '最近项目'
  if (/^(?:我|我的|本周|今天)?(?:还剩多少|剩下的|剩余|剩下|还有多少|当前)?(?:额度|用量)(?:还剩多少|剩多少|情况|余额)?$/u.test(noun)) return '管理用量'
  if (/^(?:探索|设置)业$/u.test(noun)) return noun.slice(0,-1)+'页'
  return noun
}

function clause(input: string) {
  let words = input.replace(qualifier,'').replace(suffix,'')
  if (!words) return
  // Preserve all user-supplied words in a conversation lookup. Only the
  // outer framing of a single search request is interpreted.
  const find = /^(?:找找|找一下|搜一下|查一下|查找|搜索)(?:一下)?(?:以前|之前|上次|历史)?(?:聊过?|有关|关于|提到)?(.{1,48}?)的(?:那条|那个|那次)?(?:会话|对话|聊天记录)$/u.exec(words)
  if (find && !/^(?:会话|对话)/u.test(find[1]!)) return '搜索会话'+find[1]
  if (/搜索|查找/u.test(words) && !/^(?:打开|关闭)?(?:会话|对话)搜索$/u.test(words)) return
  const order = /^(?:把|将)?(?:(?:左边|左侧栏?|侧边栏)的?)?(?:会话|对话|列表|会话列表)(?:给我)?按(?:照)?(时间|最近(?:用|使用|打开)?过?的?|工作区|目录)(?:来)?(?:排|排列|排序|显示|分组)(?:一排)?$/u.exec(words)
  if (order) return /工作区|目录/u.test(order[1]!) ? '按工作区显示' : '按时间显示'
  const badge = /^(?:点|点击|点一下|选|选择)(?:一下)?(?:第|编号)?([一二两三四五六七八九十\d]{1,3})号(?:按钮|控件)?$/u.exec(words)
  if (badge) return '点击编号'+badge[1]
  if (/^(?:给(?:屏幕|按钮|控件))?(?:标|标注|标出|显示)(?:一下|个|上)?(?:号|编号|序号|数字)$/u.test(words)) return '显示编号'
  // "给我来张空白的表格" and "新开一份空白表格" both specify creation.
  // Never infer it from a bare app name or discussion of a future task.
  const blank = /^(?:新建|创建|新开|建|开|来)(?:一?[个张篇份本]|一)?空白的?(.+)$/u.exec(words)
  if (blank) return '新建空白'+blank[1]
  if (/^(?:新建|创建)(?:一个|个)?新?应用$/u.test(words)) return words
  // An imperative can precede or follow its object. Modifiers are only
  // removed at the boundary with a known verb.
  const reverse = /^(?:把|将)?(.+?)(?:先|再|帮我|给我|替我)?(打开|点开|展开|拉开|收起来?|关闭|关掉|关了|折叠|隐藏|调出来?)$/u.exec(words)
  if (reverse) words = reverse[2]+reverse[1]!
  const direct = /^(打开|点开|点击|去|进|进入|切到|切换到|换到|回到|返回|回|看一下|看看|看下|看|查看|选|选择|展开|拉开|调出来?|收起来?|折叠|隐藏|关掉|关了|关闭)(?:一下|一看)?(.+)$/u.exec(words)
  if (!direct) return
  const noun = controlNoun(direct[2]!)
  if (/^(?:收起|折叠|隐藏|关)/u.test(direct[1]!)) return '关闭'+noun
  if (/^(?:选|选择)$/u.test(direct[1]!) && !/^(?:第|最后一)/u.test(noun)) return
  return '打开'+noun
}

export function spokenNavigation(text: string) {
  if (text.length > 240 || literal.test(text) || unsafe.test(text)) return
  // Don't collapse whitespace in search data, or reinterpret a quoted title.
  if (/(?:找|搜|查).+\s+\S.*(?:会话|对话|聊天记录)/u.test(text)) return
  const words = text.trim().replace(qualifier,'').replace(/\s+/gu,'')
    .replace(/^(?:可以|能不能|能)(?:请你)?(?:帮我|替我|给我)(.+?)(?:吗|么)[?？。]?$/u,'$1')
  if (/[?？]/u.test(words)) return
  const parts = words.split(/(?:[，,、。；;])?(?:然后|接着|并且)|[，,、。；;](?!$)/u)
  if (parts.length>5) return
  const steps = parts.map(clause)
  if (steps.every(Boolean)) return steps.join('，')
}
