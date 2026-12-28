import { pointingWords } from './spoken-pointing'
import { controlIntent } from './interface-activation'
import { retractedAction } from '../../shared/spoken-navigation'

// Explicit teaching or locating is a read-only channel. It cannot be
// upgraded to a click, even when the request quotes an imperative.
const refusal =
  /别(?:标|指|圈|教)|不用(?:标|指|圈|教)|不要(?:标|指|圈|教)|无需(?:标|指|圈|教)|算了|等一下|等会|稍后|待会|下次|打住|取消刚才|说错|撤回|随后|停止|[他她]们?说|转述|听说|如果|假如|假设|比如|有人|同事|[“”「」"《》]|口述|输入(?!框|筛选条件|过滤条件)|说过(?!滤)|她问|他问|没有让|先不|算啦|正文|标题|单元格|稿子里|写入|改为|改成|关键字|关键词|搜索词|示例|举例|别人|对他说|人家说|你刚说|怎么说|不需要|不想|不必|先不|别再|别帮我(?:指|圈|标|教)|禁止|等会儿|别告诉|别给我(?:指|圈|标|教)|不要给我(?:指|圈|标|教)|不要告诉|不许|暂停操作|先停|我没让你|撤销|取消|放弃|打款|确认|发送|付款|账号|删掉|秘密/u
const outside =
  /密码|验证码|支付|提交|群发|转账|授权|删除|卸载|发给|发送|密钥|口令|银行卡|身份证|助记词|脚本|命令行|网址|https?:|网页|桌面|飞书|微信|钉钉|Safari|Chrome|系统设置|password|secret|token|api.?key/iu
// "去哪儿看电影" and "帮我指个路" need a UI referent too.
const contextual =
  /(?:奥德赛|客户端|界面|应用|屏幕|按钮|图标|开关|入口|页签|面板|侧栏|边栏|列表|分组|排序|工作区|输入框|搜索框|下拉框|控件|顶部|顶栏|底栏|左上|右下|标签|点哪|点击|选项|弹窗|窗口|右侧屏|搜索栏|文件|任务|会话|定时|工作台|看板|聊天|对话|知识库|插件|演示|表格|幻灯片|图像|笔记|浏览器|用量|额度|语音控制|随声指令|EWork|Siren|PPT|Excel)/iu
const locate =
  /(?:找|指|标|圈)(?:一?下|到|出|看)?(?:这个|那个|具体|大概|控件的?)?位置|指给我|指一下|指下|指一指|指个路|给我指|帮我指|圈一下|圈出|圈起来|圈给我|标出来|标一下|标一标|标给我|标出|提示一下位置|(?:教我|叫我(?:怎么|咋)|告诉我(?:怎么|咋)|我想自己).{0,22}(?:点|切|开|关|搜|找|收|展开|选|筛|新建)|(?:点|按|选)哪(?:个|里|儿|一|边)|哪个(?:按钮|图标|开关|入口)|(?:按钮|图标|开关|入口|页签|输入框|搜索框|下拉框|选项|标签|功能|控件).{0,7}(?:在[哪那]|哪里|哪儿|怎么找|什么位置)|(?:哪里|在哪儿?|哪能|哪可以|去哪儿?)(?:能|可以|能找到|去|找到|有|点|切|开|看|搜|查|新建|关|调|改|筛)/u
const inventory =
  /(?:有哪些|有哪几个|有什么|都有啥|几个|能看到哪些)(?:可以点的|可用的|可用)?(?:按钮|入口|图标|开关|控件)|(?:按钮|入口|图标|开关|控件)(?:都)?(?:有几个|有哪些|叫什么|有啥)/u
const explain = /(?:按钮|开关|图标|控件).{0,9}(?:干[什么啥]|做[什么啥]|用来|作用|怎么用|什么意思|是啥|什么用|啥用|干嘛)/u
// A leading brake may only be followed by a new read-only question.
// Strip it for intent detection only. The controller keeps both originals.
const brake =
  /^(?:(?:哎|诶|欸|唉|哎呀|嗯|喂)[\s，,、。.]*){0,2}(?:麻烦你?|请你?|你)?(?:先)?(?:停一下|停下来|别动了?|别再点了?|打住|等一下|等等|停止操作|不要继续|别继续|别往下做|stop(?: now| it)?|hold on)(?:$|[\s,!。！？、，.吧啊呀]+|(?=教我|我想自己|我自己|先别|帮我指|给我指|你指))/iu
export function interruptPrefix(text: string, final = false) {
  // A withdrawal cannot be stripped to authorize a subsequent action.
  // Keep it separate from the leading brake used in a teaching request.
  return brake.test(text.replace(/^(?:啊|呃)[\s，,、。.]*/u,'')) || retractedAction(text,final) ||
    // The next verb may arrive in the same update as the withdrawal.
    // Revoke the previous click only. The new words grant no action.
    /^(?:嗯|啊|哎呀?|呃)?我?(?:刚才|刚刚|刚)?(?:那个|这个)?说[错反]了(?:请|帮我)?(?:改[点选]|点|选|切到|切换到|换成)/u.test(text.replace(/\s+/gu,'')) ||
    /^(?:啊|呃|嗯|哎呀?)?(?:等等|等一下)(?:我)?刚(?:才|刚)?说的(?:取消|别做了|别执行了|先别动)[吧啊]?$/u
      .test(text.replace(/[\s，,。.!！、]/gu,'')) ||
    /^(?:(?:哎呀?|诶|唉|嗯|欸|喂)[\s，,、。.]*){0,2}(?:先)?(?:算了|算啦|不用了|别(?:点|改|做)了|(?:别|不要|不用)(?:操作|执行)了?|取消刚才的?(?:操作|指令|命令)|取消[\s，,。]*保持原样|我?(?:刚才|刚刚|刚)?(?:那个|这个)?说[错反]了)(?:吧|啊|呀)?(?:$|[，,。.!！\s]|(?=取消|先?别|不用|停止|(?:先)?不要再?(?:切|选|换|点|开|做|动|弄|改|操作|执行)))/u.test(text)
}
export function guidanceBody(text: string) {
  return (
    text
      .normalize('NFKC')
      .replace(/\s+/gu, '')
      .replace(brake, '')
      // In a location question the word boundary is 能说 | 过滤…,
      // not 能 | 说过. An attributed verb elsewhere still vetoes.
      .replace(/能说(?=过滤(?:条件|词))/gu, '能输入')
      // A restriction on clicking remains in both original transcripts.
      // Only disregard it while testing for a non-interactive hint.
      .replace(
        /(?:你)?(?:先)?(?:别|不要|不用)(?:帮我|替我|给我)?(?:动手|操作|点(?:击|进去)?|执行|激活|聚焦|获得焦点)(?:了)?(?=[哦啊呀哈吧呢哟，、,.。?!？！]|找|指|圈|标|$)/gu,
        '',
      )
      .replace(/(?<=[\p{Script=Han}])[.,，。 、?？!！]+(?=[\p{Script=Han}])/gu, '')
  )
}
// Pointing and an earlier highlight refer to different objects. An
// ambiguous reference may only cause a clarification, never a model guess.
export function guideReference(raw:string){
 const text=guidanceBody(raw)
 // Keep stale and garbled physical references out of ordinary field
 // matching. An old location must not become a current selection.
 if (/(?:鼠标|指针|光标).{0,7}(?:刚才|刚刚|方才|之前|原来|上次|先前).{0,7}(?:指|悬|停|放在|下面|底下|所在)/u.test(text))return 'ambiguous'
 const hover=/(?:鼠标|光标|指针)(?:现在|正好|正|正在|目前|刚才)?(?:所?指[到向着的]?|悬[在停]|停[在着留]|所在|下面|底下|这[里儿个]|那[里儿个])/u.test(pointingWords(text))
 const highlight=/(?:刚[才刚]?|方才|之前|上次|前面|刚才你).{0,8}(?:圈[的着出过起了]|标[的记注出过了]|指[的着过了给]|高亮)|(?:蓝色?圈|蓝色?框).{0,5}(?:里面?|那个|这个|圈|标|住)/u.test(text)
 return hover&&highlight?'ambiguous':hover?'hover':highlight?'highlight':undefined
}
// A closed client referent is enough to start streaming. It grants no
// command authority. Never send a free-form extension on this basis.
export function guidePrefix(raw:string){
 if(!raw||raw.length>46)return false
 const text=pointingWords(raw.replace(/[\s，,。]/gu,''))
 return /^(?:嗯|哎|那|这个|麻烦你?|请你?|帮我|你看){0,3}(?:(?:我|我的)?(?:鼠标|指针|光标)(?:现在|正好|正|正在|目前)?(?:所?指[到向着]?|悬停在|停[在着]|所在)的(?:这个|那个)?(?:按钮|图标|控件|开关|入口|选项|页签|下拉框|搜索框)|(?:刚才你|刚刚你|你刚才|你刚刚)(?:给我|帮我)?(?:圈|标|指)(?:出|出来|起来|过)?的(?:这个|那个)(?:按钮|图标|控件|开关|入口|选项|页签|下拉框|搜索框)?)(?:是(?:用来?|做|干)?|有|能|能不能)?$/u.test(text)
}
// “Can you …?” and “Can you not …?” share an acoustic prefix.
// This is a hold only: the full question must still refer to the
// same kind of visible target, never a different control or an action.
export function pendingGuideQualifier(raw:string){
  if(!raw||raw.length>62)return
  const s=raw.replace(/[\s，,。]/gu,'')
  // A field noun can sound like a dictation verb for one syllable.
  // Do not expose that audio or give it action authority while incomplete.
  if(s.endsWith('输入')&&guideIntent(s+'框')==='locate')return 'input-control'
  const base=s.replace(/(?:能不(?:能)?|可不(?:可(?:以)?)?)(?:再|给我|帮我|再给我|再帮我)?(?:解|介|说)?$/u,'')
  if(s===base||!guidePrefix(base))return
  const referent=guideReference(base)
  if(referent&&referent!=='ambiguous')return referent
}
const purpose=/(?:有[什啥]|什么用|啥用|用[来处途]|怎么用|咋用|是[什啥]|叫什么|干[什啥嘛]|做[什啥]|啥意思|什么意思|作用|介绍|解释|再(?:圈|标|指))/u
export type GuideRequest = 'locate' | 'inventory' | 'explain'
export function guideIntent(raw: string): GuideRequest | undefined {
  if(raw.length>240 || controlIntent(raw))return
  const text = guidanceBody(raw)
  if (text.length > 112 || refusal.test(text) || outside.test(text)) return
  if (
    guideReference(text) &&
    (purpose.test(text) ||
      (/(?:选[了的中项]|可选|能选|有哪些|有几个|备选|候选|可以选|当前值|现在是|目前是)/u.test(text) &&
        /哪|什么|有哪些|啥|几个|多少|[?？]|吗|呢/u.test(text)))
  )
    return 'explain'
  // “Previously highlighted” is an address. Its past-tense verb does
  // not by itself ask for another highlight.
  if (guideReference(text) && /(?:改|换|设|调)[到成为置]|切换?到|选择|选中|点[击下]|点一下|帮我选|把.+选/u.test(text))
    return
  if (inventory.test(text)) return 'inventory'
  if (explain.test(text)) return 'explain'
  if (locate.test(text) && (contextual.test(text)||/(?:可以|能)(?:选|筛|调|切换|搜).{2,15}(?:地方|位置|那里|在哪)/u.test(text))) return 'locate'
}
