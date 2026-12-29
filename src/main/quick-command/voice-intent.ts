import { inspectionProof } from './editor-inspection'
import { officeReference } from './office-reference'
import { canvasIntent } from './canvas-intent'
import { guideIntent,guidanceBody,guidePrefix } from './guide-intent'
import { controlWords } from './workspace-speech'
import { preservesOtherFields } from './workspace-fields'
import { calculationQuestion } from './workspace-questions'
import { cleanSpeech, stopCommand } from './utterance'
import { spokenTaskRequest } from './interface-batch'
import { qualifiedInterface } from './interface-speech'
import { fixedSidebars } from './interface-series'
import { catalogAppRequest, clientCommands, clientTranscript } from '../../shared/command-navigation'
import { repairVoiceLabel } from './voice-labels'
import { commandWebsite } from './web'
import { canPlanClient, clientSpeechAttempt } from './client-plan'
import { cancelledControl, fixedNavigationPhrase, navigationPrefix, withdrawnRequest } from '../../shared/spoken-navigation'

// Classify locally, before creating a session or forwarding a new step. Never
// extract an imperative from the middle of a conversation or quoted speech.
const address = /^(?:(?:你好|嗨|hey)[，, ]*)?(?:随声助手|电脑助手|freefall|free fall|siren(?![a-z])|塞壬(?!之歌))[，,：: ]*/iu
// The product name is also ordinary content (a card/file/deck title).
// Only remove a leading vocative before a request in the active client.
// Never rewrite the rest of the utterance, or turn it into a desktop call.
const clientInvocation=/^(?:(?:你好|嗨|hey)[，,、\s]*)?(?:奥[。，,\s]*德[。，,\s]*赛|EWork(?:\s*Odyssey)?|Odyssey)(?![a-z])[。，,、：:\s]*(?=(?:请你?|先|再|就|麻烦你?|我想|我刚才|你|现在|刚才|直接|帮我|替我|给我|[，, ]){0,6}(?:(?:我)?(?:刚刚|刚才|上次|上一步)(?:改|调|修改|调整|设(?:置)?)(?:过|好|完)?的|把|将|看[看下]|看一下|查[查下]|查一下|确认|核对|检查|念|读[出一给下]|报[一出]|告诉我|数一下|统计|比较|对比|撤[销消回]|恢复|还原|调整?|改[成为下]|选[中择]|筛选?|切[换去到回]|展开|收起|显示|隐藏|瞧[瞧下]|取消|停[止下]))/iu
export function withoutAddress(text:string,preferClient=false){
  const phrase=text.replace(address,'').trim()
  // 小 + a name normally addresses somebody else. Only consume the
  // literal assistant address inside a fully resolved two-pane command.
  if(preferClient&&phrase.startsWith('小助手')&&fixedSidebars(phrase))
    return phrase.replace(/^小助手[，,、]?/u,'').trim()
  return preferClient?spokenTaskRequest(phrase.replace(clientInvocation,'').trim()):phrase
}
const polite = /^(?:(?:请你?|麻烦你?|你帮我|帮我|帮忙|给我|替我|现在|先|再|然后|接着|继续|在后台|后台|please\b)[，, ]*)+/iu
const question = /[?？]|(?:吗|嘛|呢|了没|没有|好不好|行不行|对不对|是不是|怎么样|怎么办|怎么弄|对吧|是吧|对吗|知道吧|了吗)[呀啊吧]?$|^(?:怎么|如何|为什么|有没有|要不要|能不能|是不是|你|他|她|我们|刚才|听说|比如|假如|如果)/iu
const narration = /^(?:打开|关闭|点击|输入|搜索|保存|下载|安装|发送|删除|选择|复制|粘贴)(?:了|过|的是|的|完了|不了|不到|不动|以后|之后)|(?:以后就|之后就|的时候|这句话|这条指令|这个命令|就可以了|就行了|会不会|能不能|是不是|已经|我说|他说|她说|你说|刚才|昨天|刚刚|说过|说了|你看|你觉得|咱们|你们|我们|要不然)/u
const physical = /^(?:打开|关上?|关闭|关掉|开启|启动|开一下|换个|把)(?:一下|那个|这个|这扇|那扇|一扇)?(?:门(?!户)|窗户|灯|空调|风扇|电视机?|冰箱|水龙头|瓶盖|盒子|快递|雨伞|包裹|车门|抽屉|窗帘|热水器|电扇|炉子)(?!网页|网站|页面|链接|文档|文件|设置|软件|应用)/u
const action = /^(?:打开|访问|进入|前往|转到|启动|切换到|关闭|关掉|退出|最小化|最大化|双击|右击|右键|单击|点击|点开|点一下|点选|勾选|取消勾选|选中|选取|拖动|拖拽|移动鼠标|定位到|搜索|搜一下|搜一搜|检索|查询|查找|输入|填入|填写|键入|粘贴|复制|剪切|替换|修改|重命名|新建|创建|另存为|上传|下载|保存到|按下|按住|执行|查看|观察|操作|检查|整理|总结|翻译|截图|截取|放大|缩小|播放|暂停播放|调整|调高|调低|切到|跳转到|清空|删除|发送|导出|导入|安装|卸载|全选|选第|点第|打开第)\s*(?:一下)?[\p{L}\p{N}“「《"'(（]/u
const desktop = /(?:窗口|网页|页面|屏幕|桌面|浏览器|文件|文档|标签页|选项卡|应用|软件|按钮|链接|输入框|搜索框|表格|表单|光标|鼠标|剪贴板|回车|音量|备忘录|邮件|日历|终端|菜单|第.{1,4}[条个项行])/u
const scopedAction = /^(?:在|用|使用|把|将|到|给|对|去).{1,90}(?:打开|访问|切换|搜索|搜一下|查找|查询|点击|选择|输入|填写|填入|复制|粘贴|新建|创建|编辑|修改|改成|写入|替换|下载|上传|保存|滚动|查看|检查|操作|关闭|关掉|翻译|截屏|截图|发送|删除|按下|选中|移动|放大|缩小|拖动|导出|整理|播放|总结)/u
const standalone = /^(?:回车|按回车|截屏|截图|刷新|刷新页面|返回上一页|上一页|下一页|向上翻页|向下翻页|切换窗口|切换标签页|撤销|重做|全选|复制|粘贴|保存|清空输入框|滚动到底部|滚动到顶部|(?:向|往)[上下左右](?:翻|滑|拉|滚动?|移动)(?:一点|一下|一页|到底|到头|到顶)?|(?:上拉|下拉|下滑|上滑)(?:一点|一下)?|scroll (?:up|down)|press enter|refresh|go back|undo|redo|paste|copy)$/iu
const follow = /^(?:第[一二两三四五六七八九十百\d]+[个条项行页张]|下一个|上一个|继续|再来一次|返回|往上|往下|换一个|点这里|点这个|选这个|改成.+|换成.+|选择.+|the (?:first|second|third) one|next|previous)$/iu
const english = /^(?:open|launch|visit|go to|click|double click|select|type|enter|search(?: for)?|find|fill|press|switch to|close|copy|paste|save|scroll|create|rename|move|drag)\s+\S/iu

// These vetoes apply before either the normal route or a fallback
// transcription. A late clip must not bypass an earlier privacy check.
const privateSpeech = /密码(?!管理器)|验证码|助记词|口令|私钥|密钥|银行卡号|身份证号|(?:password|secret|api[ _-]?key)\b/iu
const addressedToOthers = /^(?:大家好|同事们|你们|同学们|各位|(?:老|小)[\p{Script=Han}]{1,2})[，,、]?(?:请你?|麻烦你?|帮我|给我)/u
const reported = /(?:有人|别人|同事|[他她]们?)(?:刚刚?|曾经)?(?:说|问|让|叫|请|要求|建议)|(?:说|问|要求|建议|叫)(?:我|你|他|她|大家)(?:能|可|要|帮|给|把|去|先|再|打开|关闭)|(?:(?<![念读]给)我听|听见|听到|转述|你觉得|他说|她说|我说|你说|说过|说了|的时候)/u
const retract = /(?:^|[，,。；;、]|然后|接着)(?:先|暂时)?(?:别(?!太|的(?:都)?(?:照旧|保持原样|不变|原封不动))|不要|不对|不必|不是|不想|不许|取消刚才|等一下|算了)|(?:先别|别动|改口|说[错反]了|口误)/u
// “打开研究看板是什么意思” mentions the command. Keep quoted
// fields, search terms and actual control explanations independent.
export function navigationQuestion(text: string) {
  if (text.length > 80 || !/[什啥怎]/u.test(text)) return false
  // A preceding 现在 can already have been removed as a polite lead.
  const words = withoutAddress(text,true).replace(/ /gu,'').replace(/^就[，,]?/u,'')
  const request = /^(.+?)[，,]?(?:是(?:什么|啥)|是?(?:什么|啥)意思|(?:有|是)?什么用|会(?:怎样|怎么样))(?:呢|啊|呀)?[?？。.!！]?$/u.exec(words)?.[1]
  return !!request && (!!navigationPrefix(request) || !!fixedNavigationPhrase(request))
}
// A single final has no second reading. Do not treat it as keyboard
// input until whole-turn objections have been checked. A quoted search
// term can itself be an objection. Mask just that term for this check.
function spokenInstruction(text: string) {
  return text.replace(/((?:搜(?:索|一下)?|查找|检索)[\s，,:：]*)(?:“[^”]*”|「[^」]*」|"[^"]*")/gu,'$1关键词')
}

// Only the full client grammar may bind a terminal veto to the *other*
// field, or to the click forbidden by a locate-only request.
function scopedRestriction(text: string) {
  if (/(?:别|不用|不要)动[哈啊呀哦吧]?[。.!！\s]*$/u.test(text))
    return !!(qualifiedInterface(text) || canvasIntent(text))
  return /(?:别|不用|不要)点[哈啊呀哦吧]?[。.!！\s]*$/u.test(text) &&
    guideIntent(text) === 'locate' && !vetoSpeech(guidanceBody(text))
}

function refusesControl(text: string, restricted: boolean) {
  if (!/[别不问]/u.test(text)) return false
  const words = spokenInstruction(text).split(/输入(?!框)|填写|键入|填入|粘贴/u,1)[0]!.replace(/[\s，,。.!！?？、；;]/gu,'')
  if (/(?:改|动)了?[哈啊呀哦吧]?$/u.test(words) && preservesOtherFields(text)) return false
  if (/^(?:我)?(?:只|就)(?:是)?(?:想)?问(?:问|一下)/u.test(words)) return true
  return !restricted && /(?:(?<![分差类级特区识个])别|不(?:要|用|许))(?:再|替我|提我|帮我|给我)?(?:点(?:开|击)?|切换?(?:页面|界面|窗口|页签|标签页|过去|回去)?|操作|执行|动|打开|改|跳转)了?[哈啊呀哦吧]?$/u.test(words)
}

export function finalSpeechHint(text: string) {
  const words=withoutAddress(text,true)
  if (stopCommand(words) || endListening(words)) return
  if (unfinishedStep(words)) return '后半句没听完整，请重新说一遍'
  // Check every earlier objection, even in a qualified final. Keep the
  // original restriction on the instruction passed to the planner.
  const restricted = scopedRestriction(words)
  const instruction = restricted
    ? words.replace(/别([动点][哈啊呀哦吧]?[。.!！\s]*)$/u, '不用$1') : words
  if (privateSpeech.test(words) || refusesControl(words, restricted) || vetoSpeech(spokenInstruction(instruction),true))
    return '未执行，请只说要操作的内容'
}

function vetoSpeech(body: string,query=false) {
  if (privateSpeech.test(body) || navigationQuestion(body)) return true
  // Words after a field verb are literal dictation, not a retraction.
  const instruction = body.split(/输入(?!框)|填写|键入|填入|粘贴/u,1)[0]!
  return withdrawnRequest(body) || addressedToOthers.test(instruction) || reported.test(instruction) || !query&&retract.test(instruction)
}

function guideSpeech(text: string) {
  return !!guideIntent(text) && !vetoSpeech(guidanceBody(text))
}

// The client parser consumes the entire phrase. Its known UI labels,
// list ownership and polite request grammar are stricter than asking
// whether a broad desktop verb appears anywhere in the sentence.
function completeClientRequest(text: string, recent: boolean) {
  return !!clientCommands(text,true,recent ? {list:'projects'} : undefined) || recent && !!clientCommands(text,true)
}

// Streaming admission and dispatch are deliberately different. Once a UI
// request has started, additional syllables need not form a complete label.
// A question, change of mind or sensitive action still vetoes the stream.
const courtesy = /^(?:请问)?(?:你|您)?(?:可不可以|能不能|能否|可以|能|方便)(?:请你)?/u
const requestTag = /[，,]?(?:好不好|行不行|好[吗么]|行[吗么]|可以[吗么]|成吗)[呀啊]?[?？]?$/u
function clientPrefix(input: string, recent: boolean) {
  let body = input.replace(/^(?:(?:嗯+|呃+|好的?|那个|行了|先|再|然后|接着)[，,、 ]*)+/u,'').replace(requestTag,'')
  if (courtesy.test(body)) body = body.replace(courtesy,'').replace(/(?:吗|么|嘛)?[呀啊]?[?？]?$/u,'')
  body = body.replace(polite,'').replace(/^(?:我想要?|我要|带我|让我|劳驾)[，, ]*/u,'').replace(polite,'')
  if (!body || physical.test(body) || question.test(body) || narration.test(body) ||
      /怎么|为什么|是否|如果|假如|告诉|没让|不想|(?:问|说|让)我|不对|先不|不用/u.test(body)) return false
  // A bare UI noun could just be a mention. Wait for a verb.
  return /^(?:切到|切回|切换|换到|回到|回去|返回|转到|前往|展开|隐藏|收起|折叠|关掉|拉开|点开|新建|创建|新开|查找|搜索|搜一下|找一下|打开|进入|按时间|按工作区|显示编号|查看)/u.test(body) ||
    /^(?:把|将|去|看看?|找|查|搜|调|建|开|来|给|到|在)(?:一下|下|一?[份张篇个本]|空白的?|新的?)?(?:[左右](?:侧|手边|边)|底部|下方|侧边栏|会话|对话|工作区|首页|主页|工作首|工作主|知识库|插件|研究看板|定时任务|最近项目|探索|用量|额度|设置页|应用程序|管理我的应用)/u.test(body) ||
    /^(?:去|看|找|查|搜|调|建|开|来|给|到|在|把|将).{0,8}(?:笔记|看板|表格|表单|演示|幻灯片|图像|聊天|浏览器|设置|编号|面板)/u.test(body) ||
    recent && /^(?:就)?(?:点|选|看|把)?第[一二三四五六七八九十0-9]/u.test(body)
}

// A navigation verb plus a built-in destination can resemble a generic
// desktop task when an ASR omits the pause before a short explanation.
// Do not require a screen-reading model or permit arbitrary UI clicks for
// these. Keep external apps and explicit user-content operations separate.
export function focusedNavigation(text:string) {
  if (!text || text.length>90 || vetoSpeech(text) || /(?:输入|复制|修改|填写|搜索|查找|发送|提交|打开名为|标题|叫做|浏览器|网页|网址|网站|桌面|系统|微信|钉钉|飞书|外部|[「」“”《》"']|[a-z])/iu.test(text)) return false
  const body = text.replace(polite,'')
  // Keep unresolved panel combinations inside Odyssey, including speech
  // in which recognition inserted a pause between a verb and its object.
  const panel = body.replace(/[\s，,。]/gu,'')
  if (/^(?:把|将)?(?:[左右](?:手边|面|边|侧)|底部|下方|底下)(?:的?[那这]一?[个块条列]|的?(?:屏|面板|栏|侧栏|边栏))/u.test(panel) &&
      /(?:标签|页签|侧栏|底栏|面板|右侧|左侧|底部)/u.test(panel) &&
      /(?:调出|拉出|展开|收回|收起|收掉|打开|关闭|换成|换到|切换|切到)/u.test(panel)) return true
  if (/^(?:先|再)?(?:把|将)?(?:左|右)(?:边|侧|手边)(?:的|那|这|那个|这个)?(?:栏|侧栏|面板|屏)(?:给我|帮我|先|再|[，,])?(?:打开|展开|关掉|关闭|收起|隐藏|切到|切回)/u.test(body)) return true
  return /^(?:把|将)?(?:切换?到|切回|换到|转到|去|进入|打开|回到|展开|收起|关闭)?(?:一下|一?下子)?(?:工作首页|工作主页|插件中心|研究看板|定时任务|图像工厂|知识库|应用程序|管理我的应用|主题壁纸|管理用量|最近项目|左侧栏|右侧栏|底部面板|右侧屏|聊天|笔记|表格|演示文稿)(?:[，,。]|那边|这里|这边|那儿|去|吧|页|我|帮我|给我|先|再|$)/u.test(body)
}

// Stop either final from promoting a shorter prefix to a complete plan.
// A held native pause and a later cloud rewrite can disagree about the
// last clause. Do not treat words inside dictated values as instructions.
export function unfinishedStep(text: string) {
  if (text.length > 160 || /输入|写入|填写|键入|名为|标题|改成|替换|粘贴|叫做|听写|[“「《"']/u.test(text)) return false
  const s = text.replace(polite, '').replace(/[\s，,。！!；;：:、]/gu, '')
  // A bare classifier after a term can be the cut-off beginning of
  // “这两个字”. Neither commit the fragment nor guess the intended spelling.
  if (/(?:搜(?:索|一下)?|查找|检索|查一下).+这[一二两三四五六七八九十\d]{1,2}个$/u.test(s)) return true
  if (!/^(?:打开|进入|回到|去|切换?到|点击|点按|点一下|点|选中|按下|展开|收起|折叠|把)/u.test(s)) return false
  return /(?:然后|接着|并且|再)(?:帮我|给我)?(?:点(?:击|一下|按)?|选中|按下|切换?到|搜(?:索|一下)?|查找|打开|进入|告诉我|念一下|报一下|读出|列出)?$/u.test(s) ||
    /(?:定时任务|计划任务|插件中心|知识库)后?(?:点(?:击|一下|按)?|按下|选中|切换?到)$/u.test(s) ||
    /(?:按钮|页签|选项卡|标签页?|分类|已暂停|已开启|已完成|应用|技能|插件)(?:搜(?:索|一下)?|查找|告诉我|念一下|读出|报一下)$/u.test(s)
}

// Only repair the command boundary, never the contents of a field or query.
// Don't infer a click, send or deletion from a similar-sounding verb.
function commandTranscript(text:string, recent:boolean) {
  // Mandarin speech sometimes yields 三人 for 塞壬. It is not a wake word.
  // During an active exchange only, allow inert labels and immediate stop.
  if (recent) text = text.replace(/^三人[，, ]*(?=(?:停一下|显示编号|隐藏编号)[。！!]?$)/u,'')
  const prefix = text.match(polite)?.[0] ?? ''
  const words = text.slice(prefix.length)
  if (question.test(words) || narration.test(words) || /不要|别|不许|取消|禁止|如果|先不|暂时|等我/u.test(words)) return text
  let body = words.replace(/^(打开|进入|访问|点击|点开|点一下|搜索|搜一下|查找|输入|填写)[，,：:]\s*(?=[\p{L}\p{N}])/u,'$1')
  // Correct a control noun only inside an unambiguous field instruction.
  // Everything after the outer verb (including quoted text) stays literal.
  body = body.replace(/^(在(?:[\p{L}\p{N} ]{1,24}的)?(?:搜索|输入|文本))[矿况](?=[里中内]?[，, ]*(?:输入|填写|填入|键入|搜索|查找|搜一下))/u,'$1框')
    .replace(/^((?:点击|点一下|选中|单击)(?:搜索|输入|文本))[矿况谎](?=[。！]?$)/u,'$1框')
    .replace(/^((?:点击|点开|打开)第[一二两三四五六七八九十\d]+)的(?=链接[。！]?$)/u,'$1个')
  if (recent) {
    body = body.replace(/^((?:点击|点开|点一下|单击|打开|选择|点)第[一二两三四五六七八九十\d]{1,2})[想像响](?=[。！]?$)/u,'$1项')
      .replace(/^(点击|点开|点一下|单击|选中)(?:收索|搜素|收拾)框(?=[。！]?$)/u,'$1搜索框')
      .replace(/^((?:点击|点开|点一下|打开)第[一二两三四五六七八九十\d]{1,2}[条个])连接(?=[。！]?$)/u,'$1链接')
  }
  return prefix + body
}

export function directedSpeech(text: string, recent: boolean, preferClient = false) {
  const phrase = text.replace(/[。！!.]+$/u,'').trim()
  if (phrase === '继续') return recent
  // Keep the user's literal text intact, including questions or reported
  // speech that belong inside a field rather than to the outer command.
  const body = phrase.replace(polite,'')
  if (!body || physical.test(body) || vetoSpeech(body)) return false
  if (/^(?:输入|键入|填入|填写|搜索|搜一下)[，,:： ]*[“「《"].+[”」》"]$/u.test(body)) return true
  if (preferClient && completeClientRequest(text,recent)) return true
  if (/^(?:不要|不用|并非|不想|不要再|别|不许|没让|暂时不|先别|有人|听到|听见|要是|假设|比如说)|(?:告诉我|说过|说要|说让|说应该|的时候|就好了|就可以|就行[啦啊吧]?$|来着|对不对|了吧|了吗|要不要|能不能|行吗|好不好|是吗)/u.test(body)) return false
  if (question.test(body) || narration.test(body) ||
      /^(?:打不开|没打开|搜不到|搜索结果|输入框|点击率|下载速度|安装不了|发送失败)/u.test(body) && !scopedAction.test(body)) return false
  if ((!preferClient && clientCommands(text,false)) || commandWebsite(text)) return true
  if (/^在.{0,32}(?:输入|填写|填入|键入|搜一下|搜索)[，,：: 。]*$/u.test(body)) return false
  if (/^(?:点击|点一下|点开|单击|选择|打开|点)第[一二两三四五六七八九十\d]*$/u.test(body)) return false
  if (/^(?:点击|点一下|点|单击)发送(?:后|之后|然后|再|并|并且|后关闭|后关掉)$/u.test(body.replace(/[，, 。]/gu,''))) return false
  if (/^(?:打开|点击|搜索|查看|输入|选择|关闭|关掉|填写)(?:一下|这个|那个)?$/u.test(body)) return false
  // Spoken button names often omit 击. Require a UI verb and a whole
  // label, never a mention inside reported speech (or a question).
  if (/^点(?:一下)?[，, ]*[“「"]?(?:发送|提交|确认|确定|取消|保存|搜索|下一步|完成|关闭|返回)[”」"]?(?:按钮)?(?:$|[，,。 ]|然后|之?后|再|并|关闭|关掉)/u.test(body)) return true
  if (follow.test(body)) return recent || body.startsWith('选择') && desktop.test(body)
  if (/^回到(?:上一页|下一页)$/u.test(body)) return recent
  if (standalone.test(body)) return true
  if (english.test(body)) return !/\b(?:yesterday|did you|said|told|the door|the fridge|the lights?)\b/iu.test(body)
  if (scopedAction.test(body)) return !/(?:打开了|点击了|输入了|网页上说|听到|有人说)/u.test(body)
  if (/^(?:点|选)(?:这个|那个|第|上面|下面|左边|右边|中间|最后)/u.test(body)) return recent || desktop.test(body)
  if (/^(?:整理|调整|检查|操作|查看|进入|放大|缩小|创建|新建|总结|播放|修改|翻译|移动|执行|发送|删除)/u.test(body) &&
      !recent && !desktop.test(body) && !/[a-zA-Z]/u.test(body) && !/帮我|请|麻烦|替我|给我/u.test(phrase)) return false
  if (/^(?:看看|看一下|看下|选择|整理|检查|调整|移动|把|将|操作|切换|查看|观察|放大|缩小)/u.test(body) && desktop.test(body)) return true
  return action.test(body)
}

// Normalize equivalent spoken button requests only for in-flight deduplication.
// Preserve qualifiers and the target. Dispatch always uses the original words.
export function sendRequestKey(text: string) {
  const body = text.replace(polite,'').replace(/[\s\p{P}]/gu,'')
  const match = /^(?:点击|单击|点)(?:一下)?发送(?:按钮)?(.*)$/u.exec(body)
  return match ? '发送' + match[1]!.replace(/^(?:然后|之后|后|再|并)?(?:关闭|关掉)/u,'关闭') : ''
}

function finalReading(raw:string, recent:boolean, preferClient:boolean) {
  const text = clientTranscript(commandTranscript(withoutAddress(cleanSpeech(raw),preferClient),recent),preferClient)
  return preferClient && !vetoSpeech(text) ? repairVoiceLabel(text) : text
}

// Both reads must be directed speech. Never escalate a local navigation
// request into desktop automation, or introduce a new consequential action.
export function confirmedTranscript(local: string, final: string, preferClient: boolean) {
  const words = finalReading(final,true,preferClient)
  if (stopCommand(words) || endListening(words)) return words
  if (!words || vetoSpeech(local) || !directedSpeech(words, true, preferClient)) return
  // Use a list here only for comparison of standalone ordinal follow-ups.
  // Execution still requires a real, unexpired and visible list.
  const compare = (text:string) => clientCommands(text,preferClient)
    ?? clientCommands(text,preferClient,{list:'projects'})
  const before = compare(local)
  const after = compare(words)
  // Locally detected in-app controls cannot be repurposed into an
  // unrelated desktop task just because the cloud result was fluent.
  if (preferClient && !after && (focusedNavigation(local) || focusedNavigation(words))) return
  if (before && !after) return
  // An unpublished or renamed title cannot be repaired by a different
  // reading. The renderer must still find exactly one current listing.
  if (preferClient && !after) {
    const names = catalogAppRequest(words)
    const witnessed = names && catalogAppRequest(local)
    if (names?.some(name => !witnessed?.includes(name))) return
  }
  // A single harmless destination may be corrected. In a sequence the
  // preceding steps own later references such as 'current' or 'second'.
  // Reject missing, added, reordered or retargeted steps before dispatch.
  if (((before?.length ?? 0) > 1 || (after?.length ?? 0) > 1) &&
      JSON.stringify(before?.map(step=>step.target)) !== JSON.stringify(after?.map(step=>step.target))) return
  // Cloud punctuation can differ. Do not accept a different number, or
  // turn navigation into the creation of a document on a second reading.
  const protectedSteps = (steps: typeof before) => steps?.map(s=>s.target).filter(t =>
    typeof t === 'object' && (t.kind === 'blank' || t.kind === 'numbers' || t.kind === 'pick' || t.kind === 'factory' || t.kind === 'new-session')) ?? []
  if (JSON.stringify(protectedSteps(before)) !== JSON.stringify(protectedSteps(after))) return
  for (const action of ['发送','提交','删除','支付','转账','购买','卸载','安装','授权','确认','清空','密码','验证码']) {
    if ((words.includes(action) || local.includes(action)) &&
        words.replace(/[\p{P}\s]/gu,'') !== local.replace(/[\p{P}\s]/gu,'')) return
  }
  return words
}

// Only pure text classification can survive the next packet. No view,
// selection, follow-up, authorization or executable action belongs here.
export type PrefixSyntax = { mode?: string; ui?: boolean; work?: boolean }
type PrefixReading = {
  request: string
  client: boolean
  recent: boolean
  syntax: PrefixSyntax
  inScope?: boolean
  stream: boolean
}

// The native meter reports sqrt(RMS)*2 at 30 Hz. Use the fourth strongest
// frame so a single bump cannot establish a speech level. Keep no audio.
export class VoiceIntent {
  private prefix?: PrefixReading
  private peaks = [0,0,0,0]
  private frames = 0
  private reference = 0
  private last = 0

  level(value: number) {
    this.frames++
    if (value <= this.peaks[0]!) return
    this.peaks[0] = value
    this.peaks.sort((a,b)=>a-b)
  }

  reset() {
    this.prefix = undefined
    this.reference = this.last = this.frames = 0
    this.peaks.fill(0)
  }

  // Admit a navigation prefix early, but never interpret it as an action.
  // The full text and relative level are checked again at the actual pause.
  canStream(raw: string, preferClient = false, work?: (text: string, syntax: PrefixSyntax) => boolean) {
    const recent = this.last > 0 && Date.now() - this.last < 30_000
    if (this.peaks[0]! < Math.max(0.08, recent ? this.reference * 0.38 : 0)) return false
    const request = withoutAddress(cleanSpeech(raw), preferClient)
    const last = this.prefix
    const same = last && last.client === preferClient && last.recent === recent && last.request === request
    const syntax = same ? last.syntax : {}
    // Streaming checks run on audio frames as well as text updates. Repeat
    // the live check even on identical text. It may have lost a choice,
    // changed document, or crossed the follow-up deadline mid-sentence.
    let inScope: boolean | undefined
    const check = () => (inScope ??= !!work?.(request, syntax))
    if (same && (last.inScope === undefined || last.inScope === check())) return last.stream
    const stream = this.streamReading(request, preferClient, recent, check)
    this.prefix = request.length <= 240 ? { request, client: preferClient, recent, syntax, inScope, stream } : undefined
    return stream
  }

  private streamReading(request: string, preferClient: boolean, recent: boolean, work: () => boolean) {
    // An unconsumed address can itself match the broad client scope.
    // Hold it until the request can be separated, or navigation has a
    // concrete target. The local final is still checked independently.
    if (/^(?:在)?(?:奥德赛|EWork|Odyssey)(?![a-z])/iu.test(request) &&
        !(preferClient && clientCommands(request,true)?.length)) return false
    const body = request.replace(polite,'')
    if (navigationQuestion(body) || cancelledControl(request) || refusesControl(body, preferClient && scopedRestriction(request))) return false
    const control=preferClient&&controlWords(request)
    if(preferClient&&(inspectionProof(request)||officeReference(request)||qualifiedInterface(request)||guideSpeech(request)||canvasIntent(request))&&work()&&!physical.test(body)&&!privateSpeech.test(body))return true
    if(control&&work()&&!physical.test(body)&&!vetoSpeech(control)&&!privateSpeech.test(body))return true
    if(preferClient&&calculationQuestion(request)&&work()&&!physical.test(body)&&!vetoSpeech(body,true))return true
    if(preferClient&&preservesOtherFields(request)&&work()&&!physical.test(body)&&!vetoSpeech(body))return true
    if (vetoSpeech(body) || physical.test(body) ||
        /不要|不用|(?<![分差类级特区识个])别(?!太|的(?:都)?(?:照旧|保持原样|不变|原封不动))|(?<!能)不能|禁止|如果|不许|密码|验证码|支付|删除|发送|授权|转账|提交/u.test(body)) return false
    if(preferClient && (work()||guidePrefix(request)))return true
    // Start sending speech while the named destination is still forming.
    // Do not relax the local veto or accept a partial as an instruction.
    if (preferClient && !question.test(body) && !narration.test(body) &&
        /^(?:请你?|劳驾|麻烦你?|帮我|替我|给我|带我|让我|我想|我要)(?:先|再|直接|顺便|帮我|给我|过去|回去)*(?:换到|切回|转到|去|看一下|瞧瞧|看看|拉开|调出|合上|藏起|收起|展开|切到|回到|进入|打开)(?:工作[首主]|定时|[左右]侧|右边栏|左边栏|底部|知[识事]|最近项|笔记|研究|看板|演示|图像|表格|聊天|设置|应用程|管理我|管理用|探索|插件|主题壁|[主首]页)/u.test(request) &&
        !/问|觉得|听|会不会|(?:过去|以后|过会|等会|稍后|待会)再|要是|如果|是否|手机|号码|密钥|证件/u.test(body)) return true
    if (preferClient && (completeClientRequest(request,recent) || clientPrefix(body,recent) || clientSpeechAttempt(request) || canPlanClient(request))) return true
    // A neutral spelling rollback can hold the last audio frame. Apply
    // the same bounded panel normalization as the local final before
    // discarding the held tail. Never repair a veto, title or query.
    if (preferClient && /[蓝拦兰绘]/u.test(body)) {
      const repaired = clientTranscript(request,true)
      if (repaired!==request && clientCommands(repaired,true)?.every(({target}) =>
        typeof target==='object' && ['panel','tab','order'].includes(target.kind))) return true
    }
    if (question.test(body) || narration.test(body)) return false
    // A client name on its own (or in the title of a card) isn't a
    // command. Let an actual verb or a bound client request start the
    // stream, keeping the preceding frames buffered until then.
    return /^(?:打开|切换|展开|折叠|收起|收集(?=(?:左|右)侧栏|侧边栏|底部面板)|关闭|回到|返回|新建|创建|进入|按时间|按工作区|搜索|查找|查看|启动|点开|管理我的应用|(?:显示|隐藏|点击|点一下|点|选|选择)(?:按钮|控件)?编号|(?:点|点击|选|选择)?第[一二三四五六七八九十\d]|open\b|switch to\b|go to\b)/iu.test(body)
  }

  // Partial text belongs to the display only. Execution requires a
  // separate final recognition and all intent and volume checks below.
  preview(raw: string) {
    return cleanSpeech(raw)
  }

  accept(raw: string, now = Date.now(), ignored?: (message:string)=>void, clearSpeech = false,
    game?: (text:string)=>boolean|undefined, preferClient = false, review?: (text:string)=>boolean) {
    this.prefix = undefined
    const recent = this.last > 0 && now-this.last < 30_000
    const text = finalReading(raw,recent,preferClient)
    const peak = this.peaks[0]!
    const measured = this.frames >= 4
    this.frames = 0
    this.peaks.fill(0)
    if (stopCommand(text) || endListening(text)) {
      this.reset()
      return text
    }
    const gameInput = game?.(text)
    if (!gameInput && preferClient && unfinishedStep(text)) {
      ignored?.('后半句没听完整，请重新说一遍')
      return
    }
    // A read-only qualifier such as 别改 can be stripped before an
    // inspection. A complete cancellation must survive that step.
    if (gameInput===false || (!gameInput && (cancelledControl(text) || refusesControl(text, preferClient && scopedRestriction(text)))) ||
        (!gameInput && !directedSpeech(text,recent,preferClient) &&
        (!review || privateSpeech.test(text) || !(preferClient&&(inspectionProof(text)||guideSpeech(text)||canvasIntent(text)))&&vetoSpeech((preferClient&&(qualifiedInterface(text)||controlWords(text))||text).replace(polite,''),preferClient&&calculationQuestion(text)) || !review(text)))) {
      if (text) ignored?.('未识别为指令')
      return
    }
    // Recognition confidence is not speaker identity. Keep the relative
    // distance guard and never relax the level for consequential actions.
    const soft = clearSpeech && (gameInput || /^(?:打开|访问|进入|搜索|搜一下|查询|查找|返回上一页|向[上下]|往[上下]|在.{0,32}搜索框)/u.test(text.replace(polite,'')))
      && !/发送|提交|支付|付款|删除|安装|密码|授权|确认|然后|接着|点击|并且/u.test(text)
    if (measured && peak < Math.max(soft ? .05 : .08,recent ? this.reference * .38 : 0)) {
      ignored?.('声音较轻，未执行')
      return
    }
    if (measured) this.reference = recent ? (this.reference+peak)/2 : peak
    this.last = now
    return text
  }
}

export const endListening = (text:string) => /^(?:请)?(?:停止监听|退出监听|关闭麦克风|停止聆听|关闭语音控制|停止录音|别听了)[。！!]*$/u.test(text)
