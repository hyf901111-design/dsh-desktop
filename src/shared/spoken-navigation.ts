import { listNameQuestion } from './spoken-list-name'

// Produce candidates, never actions. The regular command parser still has
// to resolve every UI label and check ownership of each list selection.
const qualifier = /^(?:(?:嗯|呃|啊|哎|那个|那就|那咱们|咱们|这就|这[次回](?:可以|先|咱们)|接下去|那(?=去|先|再|给|帮|开|回|把|切|进|看|换)|还是(?=给我|帮我|请|麻烦)|直接|好[的了]?|行了|现在|然后|接着|接下来|先|再|就|也|还要|顺便|顺手|请你?|麻烦你?|劳驾|你帮我|你给我|帮忙|帮我|给我|替我|带我|让我|我想要?|我需要|我要|我先|我再|从这[儿里])[，,、\s]*)+/u
const request = /^(?:请问)?(?:你|您)?(?:可不可以|能不能|能否|可以|能|方便)(?:请你)?/u
const tag = /[，,]?(?:好不好|行不行|好[吗么]|行[吗么]|可以[吗么]|成吗|成不成|可以不|行不)[呀啊]?[?？]?$/u
const suffix = /(?:一下下?|一下子|(?<!底)下)?(?:吧|啊|呀|啦|呗|哈|哦|噢|嘛)?(?:[，,]?谢谢你?)?$/u
const literal = /[「」“”《》"'\r\n]|名为|叫(?!出)做?|标题|输入|键入|填入|粘贴|写入|网址|https?:|发给|转发/u
const unsafe = /不要|别|不想|不对|没让|没有|不许|不是|不必|不用再|用不着|禁止|算了|等等|等一下|如果|要是|假如|比如|刚才说|怎么|为什么|是否|告诉|他说|她说|我说|你说|的时候|然后再说|删除|清除|清空|提交|发送|付款|支付|转账|授权|密码|验证码/u

// A late change of mind may arrive as a separate speech segment. Only
// a complete withdrawal at the start of that segment can stop a prior
// action. Inside a sentence require the connector or the whole phrase.
const reversal = '(?:我)?(?:先|暂时|就|还是)?(?:不[要用]?|别)(?:去|过去|切换?|跳|进|打开|开|看|点|选|改|做|弄|用)了(?:吧|啊|呀)?'
const keepState = '(?:(?:(?:保持|维持)(?:原样|现状|不变|现在这样|现在的样子)|先?[停留]在这(?:儿|里)?)[吧啊呀]?)?'
const hesitation = '(?:再|先)?(?:等一?会儿?|等一?等|等一下|稍等)'
const reversalOnly = new RegExp('^(?:哎呀?|嗯|啊|呃|喂|诶|欸|唉|嗳){0,2}(?:但是?|不过|可是|还是)?(?:爱?' + hesitation + ')?' + reversal + keepState + '$','u')
const reversalTail = new RegExp('(?:但是?|不过|可是|还是|哎呀?|诶|欸|唉|' + hesitation + ')' + reversal + keepState + '$','u')
// A refusal can name the operation instead of its destination. Keep
// a trailing page constraint on a full request. For a separate final,
// require a whole objection so a search, title or report cannot stop it.
const pageNoun = '(?:当前的?|现在的?|这[个一]?|别的|其他)?(?:页面?|界面|窗口)'
const refuse = '(?:不[要用]?|别)(?:再|真的?)?'
const stayOnPage = '(?:' + refuse + '(?:(?:切换?|换|跳转(?:到)?|离开)' + pageNoun +
  '|切换|切走|跳转|翻页|打开新(?:页面?|窗口))|' + pageNoun + '(?:先|暂时|就)?' + refuse +
  '(?:切换?|换|跳转|动))了?[吧啊呀哦哈]?(?:(?:就|还)?[留待]?在这(?:儿|里)?就[好行]|' + keepState + ')$'
const pageConstraint = new RegExp(stayOnPage,'u')
const stayHere = new RegExp('^(?:哎呀?|嗯|啊|诶|那个|但是?|不过|还是|可是|我|先|现在|就|坚决|绝对|暂时|请你?){0,5}' + stayOnPage,'u')
const leaveUnchanged = /^(?:先|还是)?取消(?:保持|维持)原样[吧啊呀]?$/u
const stopDoing = /^(?:哎呀?|嗯|啊|呃|喂){0,2}(?:请你?|麻烦你?)?(?:暂时|先|还是)?不[要用]再?[动做改点弄](了)?[吧啊呀]?$/u
// Require a first-person reversal after the stop. A possible vocative on
// its own can never turn a partial into an action or suppress a quoted title.
const directReversal = /^(?:哎呀?|嗯|啊|呃|喂|诶|欸|唉|嗳|爱(?=[你您])){0,2}(?:请|麻烦)?[你您]?先?(?:别|不[要用])(?:动|点|做|改|操作|执行)了?(?:我(?:改主意了?|反悔了|不想(?:去|看|改|开|点)了|自己来|说[错反]了)|刚才(?:那句|的)?(?:算了|说[错反]了))(?=$|不[去用想]|先不|别|取消|算了|请|帮我)/u
export function retractedAction(text: string, final = false) {
  if (text.length > 32) return false
  const words = text.replace(/[\s，,。.!！、]/gu,'')
  if (final && stayHere.test(words)) return true
  // “不对，取消” may still turn into “不对，取消筛选”. Never
  // strip the prefix and execute the rest as a new command.
  if (final && /^(?:哎呀?|嗯|啊|呃|喂|诶|欸|唉){0,2}(?:(?:请|麻烦)?[你您])?(?:不对){1,3}(?:算了|先?取消(?:先?别(?:动|做|点|改|执行|操作)了?)?|先?别(?:动|做|点|改|执行|操作)了?)?[吧啊呀]?$/u.test(words)) return true
  // With no punctuation between the pause and the verb, require the
  // entire withdrawal. A wait before "取消筛选" is not a retraction.
  if (final && /^(?:哎呀?|嗯|啊|呃|喂|诶|欸|唉){0,2}(?:(?:请|麻烦)?[你您])?(?:先|再)?(?:等一?等|稍等)(?:先?取消(?:先?别(?:动|做|点|改|执行|操作)了?)?|先?别(?:动|做|点|改|执行|操作)了?)[吧啊呀]?$/u.test(words)) return true
  // 不要动 may introduce a specific protected field. Only the final
  // may omit 了 when the speaker did not go on to name an object.
  const stop = stopDoing.exec(words)
  return (!literal.test(text) && directReversal.test(words)) || reversalOnly.test(words) || leaveUnchanged.test(words) || (!!stop && (final || !!stop[1]))
}

// 取消 by itself can be a button name, a search term or the first part
// of 取消筛选. Only a complete page or panel request can precede that
// short final. For a rolling preview wait for a full withdrawal first.
export function cancelledControl(text: string, partial = false) {
  if (text.length > 160 || !/[取消别不]/u.test(text) || literal.test(text) ||
      /搜|检索|查找|填写|改名|查询词|关键[词字]/u.test(text)) return false
  // Preserve the boundary of a spoken invitation before folding ASR
  // punctuation. 现在 may already be gone when this is called on a body.
  const words = text.replace(/\s/gu,'').replace(/^(?:好|来)[，,]|^就[，,]?/u,'').replace(/[，,。.!！?？、；;]/gu,'')
  const tail = /(?:还是|先|暂时)?(?:取消(?:(?:保持|维持)原样)?|(?:别|不[要用])再?(?:动|做|弄|改|点|操作|执行)了|不用了)[吧啊呀]?$/u.exec(words)
  if (!tail || (partial && tail[0].endsWith('取消'))) return false
  const first = words.slice(0,tail.index)
  if (!first) return leaveUnchanged.test(words)
  if (fixedNavigationPhrase(first) || closingPane.test(navigationBody(first))) return true
  return leaveUnchanged.test(tail[0]) &&
    /打开|收起|折叠|展开|关闭|隐藏|切换?到|点(?:击|一下|按|开|.+(?:标签页?|页签|按钮|选项卡))|选中|调整|改[成为]|设为/u.test(first)
}

// Keep the speaker and the optional time / recipient as one attribution.
// Used on partials as well as final transcripts. Do not match a person's
// name or a quotation embedded in a dictated message.
// The time may precede the speaker. 在 can introduce the reporting
// verb itself (还在说), a recipient (正在跟我讲) or a location (在群里).
const reportTime = '(?:刚才|刚刚?|方才|之前|当时|那时候|那会儿?|今天|昨天|上午|下午|上次|曾经|原来)'
const speaker = '(?:(?:我们?的?)?(?:领导|上司|老板|同事|朋友)|有人|别人|对方|[他她]们?)'
export const reportedSpeaker = new RegExp(
  '^(?:' + reportTime + speaker + '|' + speaker + reportTime + '?)' +
  '(?:也|还|又|特意|一直)?正?(?:在(?:(?:群聊?|消息|会上|会议|电话|微信|邮件)(?:里|中|上)?)?|私下)?' +
  '想?(?:(?:跟|对)[我你他她]们?)?(?:希望[你他她]|说|讲|问|让|叫|建议|提到|提议|要求)(?:的是|过|要|我|你)?', 'u',
)
// A no-action lead can end as a separate utterance. The next clause
// must describe the speaker's own mention. Plain “说说” can itself be
// a request for information. Never scan a search term for this prefix.
const mention = '(?:说一?说|聊一?聊|讲一?讲|谈一?谈|提一?[句下])'
// A recollection can end at a pause before “你别动”. Require the speaker,
// past tense and the start of the attributed request. The shorter partial
// “我刚说” can still become a valid correction such as “我刚说错了”.
export const recalledSpeech = /^(?:[嗯哦啊哎诶唉欸]|那个|对了?){0,3}(?:我(?:刚[才刚]?|方才|上次|之前)|(?:刚[才刚]?|方才|上次|之前)我)(?:也|还|又)?(?:说|讲|提到)(?:过|了)?(?:[啊呀a])?(?:要|想要?|打算|让你|的是|(?=请你?|帮我|给我|把|打开|进入|点[开击选]|选择|切到|换到|切换|收起|展开|改成|修改|搜索|输入))/iu
// "At the time, help me switch …" is retrospective even when Speech
// loses the attribution verb. Never search inside a literal or treat
// 当时的… as a preamble. A pause after the marker can precede a quote.
export const pastPreamble = /^(?:[嗯哦啊哎诶唉欸]|那个|对了?){0,3}(?:我们?)?(?:当时|那时候|那时(?!候)|那会儿|那会(?!儿)|从前|那阵子|以前(?![排台几后面端一二两三四五六七八九十\d]))(?!的)/u
export const casualMention = new RegExp('^(?:[嗯哦啊哎诶]|那个|对了?){0,3}' +
  '(?:先?(?:别动|别操作|不要执行|不用操作))?(?:现在|刚才|刚刚)?' +
  '(?:我(?:现在|刚才|刚刚)?(?:只是|就是|就)|只是|就是)(?:想|在)?(?:随口|随便)?' + mention,'u')
const mentionTail = new RegExp('我(?:刚才|刚刚)?(?:只是|就是|就)(?:随口|随便)?' + mention + '(?:而已|罢了)[呀啊]?$','u')
// A speaker may name a command first and explain that it was a quote
// last. Keep the attribution in scope even without a punctuation pause.
// A field, title or search verb can itself own that literal phrase.
const readingTail = /我(?:刚才|刚刚|方才|现在)?(?:只|就)?(?:是|是?正在|在|是在)?(?:照着|给你)?(?:读|念|转述|引用|复述)(?:一下|一遍|下)?(?:这|那)?(?:一?[句条段])?(?:原话|原文|例句|台词|示例|例子|这句话|那句话)(?:而已|罢了)?[呀啊哦哈]?[。！!，,？?]*$/u
const literalMention = /(?:搜(?:索|一搜|一下)?|检索|查找|(?:搜[索寻]|检索|关键)[词字](?:改|换|设|填)(?:成|为)|名为|改名[成为]|标题(?:改|换|设)[成为])(?:一?下)?$/u
export function reportedAfterthought(text:string) {
  const speech = text.split(/输入(?!框)|填写|键入|填入|粘贴/u,1)[0]!
  const tail = mentionTail.exec(speech) ?? readingTail.exec(speech)
  if (tail && !literalMention.test(speech.slice(0,tail.index))) return true
  return pastPreamble.test(speech) || casualMention.test(speech) || recalledSpeech.test(speech) ||
    /我(?:只|就)?是(?:在)?(?:复述|转述|引用)/u.test(speech) ||
    /^(?:啊|哎|嗯|那个|对了){0,3}(?:先?(?:别动|别操作|不要执行|不用操作))?我(?:现在|(?:只|就)?是[在再]?|先|在)?(?:(?:读|念)(?:一下)?(?:这句(?:话)?|那句(?:话)?|一?个例子)|举一?个例子)/u.test(speech)
}

// Recognize changes of mind before either a shortcut or the desktop fallback.
// A dictated message or quoted passage can itself contain such language.
export function withdrawnRequest(text: string) {
  // Punctuation (including a missing comma) and segmentation are unstable
  // while someone interrupts an instruction. Only a dictation payload can
  // own the words after its field verb.
  // The words “输入的字” refer to the existing contents of a search
  // box when followed by a clearing verb. Keep any trailing retraction.
  const request = text.replace(/\s+/gu,'')
    .replace(/((?:搜索|检索|查找)(?:栏|框|条)(?:里面?|中|内)?)(?:输入|填入)(?=(?:过|了)?的?(?:字|文字|内容|词|关键[字词])(?:都|全部|给我|帮我|先|直接|彻底){0,3}(?:清[空除掉了]|清干净|抹掉|删[除掉]))/gu,'$1已有')
    .split(/输入(?!框)|填写|键入|填入|粘贴/u,1)[0]!
    // The status 已暂停 and the scope 在这个列表 can straddle a lost
    // comma. Preserve every other 停在这, including a subsequent stop.
    .replace(/已暂停(?=在这个列表[里中内](?:搜|检索|查找|找).)/gu,'已暂停，')
  // The tail of a correction governs the whole instruction, including
  // reported speech. ASR can insert punctuation inside even a short veto.
  const spoken = request.replace(/[，,。！？!?、；;]/gu,'')
  const compact = spoken.includes('有没有叫') && listNameQuestion(text)?.kind === 'sameName'
    ? spoken.replace('有没有叫', '有无名为') : spoken
  if (reversalOnly.test(compact) || reversalTail.test(compact) || cancelledControl(text)) return true
  if (pageConstraint.test(compact)) return true
  // “右侧栏就收了” describes a side effect. Reject it before the
  // navigation and layout planners strip aspect markers or split clauses.
  if (!/搜|找|查|检索/u.test(compact) &&
      /[左右](?:侧边?|边|手边)的?(?:侧栏|侧边栏|栏|边栏|面板|屏)(?:(?:就|又|自动|自己)(?:收|关)|(?:就|又|自动|自己)?(?:收起来?|关上|关闭|折叠|展开|打开|合上))了[啊呀啦]?$/u.test(compact)) return true
  // A read-aloud introduction governs the following words even if ASR
  // loses both the quote marks and the trailing “还没说完”.
  if (/^(?:嗯|啊|那个|对了){0,3}(?:我(?:刚才|刚刚|方才|现在)?(?:只|就|就是)?(?:是|是?正在|在|是在)?(?:照着|给你)?(?:朗读|读|念|转述|引用|复述)(?:一下|一遍|下)?(?:这|那)?(?:一?[句条段个])?(?:话|文字|原文|例句|例子|示例|台词|原话)|这是(?:一?[句个段])?(?:例句|示例|例子|台词))/u.test(compact)) return true
  // A delay can precede the address or a filler, without 再. A reference
  // to a date in a title, search or dictation does not defer the request.
  const deferred = /^(?:嗯|啊|哦|好|诶|嘿|哎|那个|对了|咱们?|请你?|麻烦你?|我|你|帮我|Siren|搭档|搭子){0,5}(?:(?:过|等)(?:几|半|些|[几一二两三四五六七八九十百]{1,5}|\d{1,4})(?:天|日子?|周|个?月|个?小时|分钟|秒)|(?:过|等|待)一?会儿?|过一阵子?|下个?星期|下个?月|改天|回头|过几日|明天|后天|下周)/iu.exec(compact)
  if (deferred && /^(?:嘿|啊|哦|好|嗨|诶|嗯|喂|哎呀?|那个|对了|搭档|搭子|助手|Siren|咱们?|[你您]|现在就?|赶快|赶紧|速速|快点?|马上|立刻|直接|先|请你?|给我|帮忙|帮我|劳驾|麻烦你?|替我|记得){0,7}(?:再|才|然后|把|将|打开|点|切|调到|选|换到|改|筛|查找|检索|搜|去|展开|收起|显示|隐藏)/iu.test(compact.slice(deferred[0].length))) return true
  // A second recipient, a delayed instruction or a question about the
  // instruction applies to the entire turn. Never commit its first selector.
  if (/^(?:嗯|啊|诶|那个|对了|请你?|先|麻烦你?|我们?|你){0,4}(?:(?:考虑|想想看|考虑考虑)(?:一?下|再说)|(?:可不可以|能不能|可以|能|帮我|给我)?(?:复述|重述|重复|转述|念出)(?:下|一[遍下])|(?:前面|先前|早先)(?:你|我|[他她]们?)?(?:提到|说过|讲过)|(?:明天|后天|下周|过一?会儿?|过一阵子?|待会儿?|晚点儿?|回头|稍后|等会儿?)(?:再|才))/u.test(compact)) return true
  if (/(?:还是|暂时|先|就|这次|现在)?不(?:搜(?:索)?|检索|查找?|筛选?|切换?|选|改|清空|点|打开)了[啊哦哈吧啦]?$/u.test(compact) ||
      /(?:合不合适|对不对|的话呢|会(?:直接|自动|马上)?执行吗|会生效吗|会怎样呢?)$/u.test(compact) ||
      /(?:同时|然后|接着|顺便|另外|再帮我|并且?)(?:再|也|请|你|帮我|给我|直接){0,3}(?:运行|启用|停用|执行|删除|卸载|导出|告诉(?!我(?!们))|通知|转发给|发给|分享给|发送给|发到|发送到).+/u.test(compact)) return true
  // Denial can precede a perfectly formed request. Test the opening
  // only. The same words can be the literal subject of a search.
  if (/^(?:嗯|诶|哎|唉|嘿|喂|对了|那个|等下|不是|不对|刚才|刚刚|方才|之前|上次|其实|我们?|[他她]们?|你们?|人家|也|可|还|根本|并|真的|又|压根){0,8}(?:没(?:有)?|从没(?:有)?)(?:说|讲|提到|让你|请你|要求|吩咐|指示)/u.test(compact)) return true
  // A courtesy phrase may start the quoted request. Do not strip it and
  // then clear the live list. Keep words in a search or a dictation literal.
  if (/^(?:嗯|那个|哎|对了){0,2}(?:刚才|刚刚|之前|方才|上次)(?:我们?|你|他|她)?(?:说|讲|提到)(?:过|的|了)?(?:顺手|顺便|劳驾|麻烦|给我|帮我|替我|来吧|赶紧)/u.test(compact)) return true
  if (/(?:但是?|不过|还是|算了|要不|那就)(?:先|就|暂时)?取消(?:了|掉|吧|啦|啊)?$/u.test(compact) &&
      /(?:清[空掉除]|删[除掉]|重置)(?:当前|现在的|这个|列表的)?(?:关键[词字]|搜索[词框栏]|筛选)|(?:关键[词字]|搜索[词框栏]|筛选)(?:里的?|的)?(?:内容|文字|条件)?(?:给我|帮我)?(?:清[空掉除]|删[除掉]|重置)/u.test(compact)) return true
  if (/(?:我(?:们)?|这回|这次|现在)?(?:就|先|还|暂时)?(?:没(?:有)?|不(?:打算|准备|是要)?)(?:发出?|发送|下达|下|给你下|提)(?:任何|什么|这个|这条)?(?:操作|控制|执行|语音)?(?:指令|命令)/u.test(compact)) return true
  // A spoken suspension and a retraction at the end of an instruction
  // must both reach the same gate, including on the document path.
  if (
    /^(?:请|麻烦|帮我|先|稍微|暂时|给我|你){0,4}hold(?:住|一下|一会儿?|on|$)/iu.test(compact) ||
    /(?:操作|指令|修改|命令|改动|要求|说的|那句|这句|刚才的|那个)(?:现在|刚才|先|就|都|暂时){0,3}(?:不算数|不作数|作废)(?:了|啦|吧|啊|哦|哈){0,3}$/u.test(
      compact,
    )
  )
    return true
  // An imperative attributed to another speaker may survive as a clean
  // command in one transcript. Check attribution before routing or review.
  if (reportedSpeaker.test(compact.replace(/^(?:啊|哎|嗯|那个|对了){0,3}/u,'')) || reportedAfterthought(compact)) return true
  if (/(?:说|讲|提到|表示)(?:过|了)?(?:他|她|自己|对方|他们|她们)(?:刚才|现在|还|也)?(?:想|打算|要|希望|准备|要求|让)/u.test(compact)) return true
  if (/(?:^(?:哎|啊|嗯|诶|那个|对了){0,3}|刚刚?|刚才|之前|方才|上次|昨天|上午|前面)(?:那个|这位|那位)?(?:(?:小|老)[\u3400-\u9fff]{1,2}|[\u3400-\u9fff]{0,3}(?:老师|经理|主管|同事|组长|总监|同学|主任|同伴|同桌|总)|有人|别人|对方)(?:刚才|刚刚?|还|又|特意|也|之前|曾经)?(?:跟[我你他她]|对[我你他她])?(?:说|问|要求|建议|提到|提议|让[我你]|叫[我你])/u.test(compact)) return true
  if (/不(?:再|要再|用再|要|用)?(?:给我|帮我)?(?:操作|执行|动手|弄了|做了|干了|改了|换了|开了|去做)|(?:不必|不用|无需)(?:真的?|再)?(?:去|做|执行|处理)|(?:刚[刚才]|之前|方才|上次)(?:我们?|他说|她说|你)?说(?:过|的|要|让|把|帮|请|清|切|打|关|改|换|搜|收|删|设)|本来(?:想|是要|打算)|反悔|(?:当|就当)(?:我)?没说|没(?:有)?(?:叫|要求|同意|批准)(?:你|真|要|去|执行|操作)?|(?:先|现在|还是|这次|就)?取消(?:了|吧|哈|呗|命令|这次|刚刚|我的请求)|作废|收回(?:我|刚[刚才]|上[一条])/u.test(compact)) return true
  if (/作罢|作废吧|先搁置|不弄了|先放一放|等等|等一等|稍等|打住|撤回(?:刚才|刚刚|上|这|前|$|[，,。!！])|改主意|不对|算了|停在这|先停|别动|不要了|没(?:有)?让你|先别|别再|别(?:执行|继续|操作|点击|发送|提交|动手)|(?:停下|取消)(?:操作|执行|刚才|这条)/u.test(request)) return true
  if (literal.test(text)) return false
  return /(?:算了|说错了|口误|等一等|等一下|先别|先不|别点|不要再|别打开|不对|还是不要|取消刚才|说反了|先等等|等会儿?再|先停一下)/u.test(text)
}

// Aliases are matched only against a complete UI noun, never inside a title,
// a search term, or an application name when another window has the focus.
const aliases: [RegExp,string][] = [
  [/^(?:主界面|起始页|主屏|开始页|工作台首页|工作区首页|工作页|工作模式|工作)$/u,'工作首页'],
  [/^(?:(?:当前|这个|本)应用的?(?:主页|首页|欢迎页)|应用主页)$/u,'应用首页'],
  [/^(?:投研|研报看板|研究板|研究面板|投研看板|研究画布|投研工作台|研究工作区)$/u,'研究看板'],
  [/^(?:笔记本|记笔记|写笔记|做笔记|随手记)$/u,'笔记'],
  [/^(?:表|工作表|工作簿|电子表|做表格?|制表)$/u,'表格'],
  [/^(?:演示稿|做演示(?:文稿)?|做幻灯片|做PPT|幻灯|幻灯片演示|PPT演示|PPT演示文稿)$/iu,'演示'],
  [/^(?:(?:图片|图像)(?:生成|制作|编辑|画布)|生图|绘图|画图|图片工作台|作图)$/u,'图像工厂'],
  [/^(?:消息中心|聊天消息|即时消息|消息列表|聊天窗口)$/u,'消息'],
  [/^(?:网页浏览器|网页浏览|内置浏览器)$/u,'浏览器'],
  [/^(?:任务计划|定时任务列表|定时任务管理|计划任务列表)$/u,'定时任务'],
  [/^(?:插件管理|插件管理中心)$/u,'插件中心'],
  [/^(?:已安装的插件|我的插件)$/u,'已安装插件'],
  [/^(?:技能库|我的技能|插件技能)$/u,'技能列表'],
  [/^(?:知识库记忆|经验和记忆|经验记忆)$/u,'经验记忆'],
  [/^(?:知识库文件|知识库资料|知识库的文件|知识库里的文件)$/u,'文件资料'],
  [/^(?:偏好设置|首选项|客户端设置|设置菜单|设置窗口)$/u,'设置'],
  [/^(?:探索菜单|探索窗口|探索栏|探索中心|探索入口)$/u,'探索'],
  [/^(?:应用中心|全部应用|所有应用|应用大全)$/u,'应用程序'],
  [/^(?:快捷开始|快速入门)$/u,'快速开始'],
  [/^(?:资料库|知识中心)$/u,'知识库'],
  [/^(?:插件商店|扩展商店)$/u,'插件市场'],
  [/^(?:壁纸|主题和壁纸|主题与壁纸|背景壁纸)$/u,'主题壁纸'],
  [/^(?:应用管理|我的应用|管理应用|管理我的应用|我的应用管理)$/u,'管理我的应用'],
  [/^(?:创建应用|新建应用|应用工厂)$/u,'创建应用'],
  [/^(?:搜索|搜索框|搜索窗口|搜索栏|搜索面板|搜索对话框|(?:历史)?(?:会话|对话|聊天记录)(?:的)?搜索(?:框|窗口|栏|面板)?|搜索(?:会话|对话))$/u,'会话搜索'],
  [/^(?:(?:(?:屏幕|控件|按钮|界面)(?:上的?)?)?(?:编号|序号|数字标记|数字编号|数字标签)|(?:屏幕|控件|按钮|界面)上的?数字)$/u,'编号'],
]

function controlNoun(raw: string): string {
  // A location may be a description of the tool ("写…的地方"), not a
  // document. Keep the entire noun bounded, including the trailing head.
  const tool = /^(?:用来|可以)?(?:做|写|记|制作|编辑|处理|画|搞|管|挑|选|搭建|开发)?(做表|制表|记事|研究看板|研究|投研|看板|演示文稿|演示|幻灯片|表格|电子表格|笔记|壁纸|图片|PPT|应用)的(?:那|这)?一?个?(?:看板|工作台)?(?:地方|应用|工具|界面|页面|功能|入口|模块|工作台|看板)$/iu.exec(raw)
  if (tool) {
    const name = tool[1]!
    if (name==='应用') return /^(?:用来)?(?:做|制作|搭建|开发)应用/u.test(raw) ? '创建应用' : raw
    if (name==='记事') return '笔记'
    return controlNoun(name)
  }
  if (/^(?:我(?:自己)?)?(?:装好|安装好|已安装|装过)的?(?:那些|这些|所有)?(?:插件|扩展)(?:列表)?$/u.test(raw)) return '已安装插件'
  if (/^我(?:自己)?(?:创建|开发|制作|做|搭建)(?:过|好)?的(?:那些|这些|所有)?应用(?:程序)?(?:列表|都?有哪些)?$/u.test(raw)) return '管理我的应用'
  if (/^探索(?:页面?|面板|界面|业)?(?:里面?|中|下)的?(?:有(?:些)?什么|有哪些|全部|所有)?应用程序$/u.test(raw)) return '应用程序'
  // A child of a named section is more specific than its container.
  // Do this before stripping suffixes such as "页签" or "那一栏".
  const sectionName = raw.replace(/(?:[这那]一?[个项栏页]|[这那]一?个(?:标签|页面|入口|选项|页签)|页签|页面|标签页)$/u,'')
  const integration = /^(?:插件|扩展)(?:中心)?(?:里面?|中|下(?:面)?)?的?(?:管理)?(市场|商店|技能(?:列表)?|MCP|应用(?:列表)?|已安装(?:的?插件)?)$/iu.exec(sectionName)
  if (integration) {
    const name = integration[1]!.toUpperCase()
    return /^技能/u.test(name) ? '技能列表' : name==='MCP' ? 'MCP' : /^应用/u.test(name) ? '插件的应用列表' :
      /^已安装/u.test(name) ? '已安装插件' : '插件市场'
  }
  const sectionTab = /^知识库(?:里面?|下面?|中|内)的?(文件(?:资料)?|资料|经验记忆|记忆)$/u.exec(sectionName)
  if (sectionTab) return sectionTab[1]!.endsWith('记忆') ? '经验记忆' : '文件资料'
  const explorer = sectionName.replace(/^探索(?:页面?|面板)?(?:那里|这里|里面?|下面|中|内)?的?(?:看一?看|瞧瞧|看看)?/u,'')
  if (/^(?:我的?)?(?:本周|这周|今天|订阅|[五5]个?小时)的?(?:额度|用量|配额|余量|可用额度)(?:还剩多少|还剩多少了|剩多少|还有多少|用了多少|使用情况)?$/u.test(explorer)) return '管理用量'
  if (/^(?:[这那]个|写|记|做)?(?:笔记|表格|研究看板|幻灯片|演示文稿|演示|知识库|定时任务|设置|插件中心|管理我的应用|主题壁纸)[这那]一?个(?:页面|标签|页签|应用|选项|地方|功能|界面)$/u.test(raw))
    return raw.replace(/^(?:[这那]个|写|记|做)/u,'').replace(/[这那]一?个.+$/u,'')
  const noun = raw.replace(/^(?:奥德赛|EWork|Odyssey)(?:里面?|中)?的?/iu,'')
    .replace(/^(?:最初|最开始|原来|起初)的?(?=[这那]一?个(?:工作)?[主首]页)/u,'')
    .replace(/^(?:[这那]一?[个项块栏]|一[个份篇张]|屏幕上面?的?|界面上的?)/u,'')
    .replace(/(?:的?那一?个|[这那]一?[块项栏]|[这那]个地方|这部分|那部分)$/u,'')
    .replace(/(?:那页|这页|那边|这边|那里|这里|里边|里面|那儿|这儿|里|[这那]一?(?:页|项|栏)|[这那]个(?:页面|模式|应用|界面|功能))$/u,'')
  if (/^(?:偏好|应用)?设置(?:页面?|面板|窗口|界面|选项)?$/u.test(noun)) return '设置'
  if (/^探索(?:界面|页面?|菜单|面板|窗口)$/u.test(noun)) return '探索'
  if (/^[左右](?:侧[屏平]|边屏)$/u.test(noun)) return noun[0]+'侧栏'
  const side = /^(左|右)(?:侧|边|面|手边|手侧|手|方)?的?(?:这|那)?(?:一?长?[个块条列排溜摊])?(?:侧边栏|侧栏|边栏|栏|侧面板|面板|工具条|工具栏|导航栏|菜单栏|菜单|导航|会话列表|列表|边的栏|窗口|栏位|对话框)?$/u.exec(noun)
  if (side && noun.length>1) return side[1]+'侧栏'
  if (/^(?:最)?(?:底部|底下|下面|下方|下边)的?(?:那|这)?(?:一?[个块条排])?(?:面板|栏|工具栏|工具条|窗口|底栏|抽屉)?$/u.test(noun)) return '底部面板'
  const tab = /^右(?:侧|边|面|手边)(?:侧边栏|边栏|栏|屏|面板)?(?:里面|里)?的?(?:那个|这个)?(工作|文件|知识库|对话|聊天|会话|(?:跟|和)(?:助手|智能体)聊天)(?:的?地方|页签|标签页|面板|窗口|页|栏|列表|区|那一栏|这一栏|那边)?$/u.exec(noun)
  if (tab) return '右侧'+(/聊|会话/u.test(tab[1]!)?'对话':tab[1])
  if (/^(?:左边的?|左侧的?)?(?:导航栏|导航菜单|侧边菜单|边栏)$/u.test(noun)) return '左侧栏'
  if (/^(?:对话|聊天)(?:面板|侧栏)$/u.test(noun)) return '右侧栏'
  if (/^(?:我的?)?(?:最近|近期|之前|刚才)(?:打开|使用|做|编辑|用|访问)?过?的?(?:那些|所有)?(?:项目列表|项目清单|工作项目|项目有哪些|(?:都?有?哪些)?项目|项目记录|项目历史)$/u.test(noun)) return '最近项目'
  if (/^(?:我的?)?(?:这周|本周|今天|本月|这个月|这星期|这礼拜)?的?(?:还剩多少|剩下的|剩余的?|剩下|还有多少|当前)?(?:额度|用量|配额|余量|可用额度|量)(?:还剩多少|剩多少|还有多少|使用情况|情况|余额|还够不够|用了多少|还剩多少了)?$/u.test(noun)) return '管理用量'
  const section = noun.replace(/^探索(?:页|面板)?(?:里(?:面)?的?|的)(?=壁纸|主题|管理用量|应用程序|快速开始)/u,'')
    .replace(/(?:的?(?:界面|页面|模式|模块|功能|选项卡|标签页|页签|入口)|[这那](?:个|一?)栏)$/u,'')
    .replace(/^(设置|探索)业$/u,'$1页')
  return aliases.find(([pattern])=>pattern.test(noun) || pattern.test(section))?.[1] ?? section
}

// A query is bounded either by a conversation label after it, or by an
// explicit search location before it. Do not tokenize the captured text.
function lookup(words: string) {
  const directed = /^(?:(?:翻翻|翻一翻|找找|查一下|去看|打开|调出)(?:历史)?(?:会话|对话|聊天记录)(?:列表)?[，,、。]?\s*)(?:帮我|给我|再)?(?:搜一?搜|搜索|搜|找找|查找|查查|检索)(?:一下|下)?\s*(.+)$/u.exec(words)
  const topic = /^(?:找一找|找找|找|搜一搜|搜搜|搜索|搜|查查|查找|查|检索|翻一翻|翻翻|翻出)(?:一下|下)?(?:(?:我们?|咱们)?(?:以前|之前|上次|历史)?(?:聊过?|讨论过?|有关|关于|提到过?|说过|谈到过?)的?)?\s*(.+?)的(?:那[条个次段份]|之前的)?(?:会话|对话|聊天|聊天记录|对话记录|会话记录)$/u.exec(words)
  const located = /^(?:在|到|去)?(?:历史)?(?:会话|对话|聊天记录)(?:里面|中|里)(?:帮我|给我)?(?:找一找|找找|查找|找|搜一搜|搜搜|搜索|搜|查查|查|检索)(?:一下|下)?\s*(.+)$/u.exec(words)
  const query = topic?.[1]?.trim().replace(/^(?:跟|和)(.+)(?:相关|有关)$/u,'$1') ?? located?.[1]?.trim() ?? directed?.[1]?.trim()
  if (query && !/^(?:会话|对话)/u.test(query) && !/[，,、。；;！!？?]/u.test(query)) return '搜索会话“'+query+'”'
}

function ordering(words: string) {
  const group = /^(?:把|将)?(?:左(?:边|上|侧|面|手边)(?:栏|角)?的?)?(?:[这那]一?[些堆批列排])?(?:会话|对话|记录|项目)(?:列表)?(?:给我|帮我)?按(?:照)?(?:所在|各自|所属)?的?(工作区|目录|时间|最近使用)(?:来)?(?:排一排|排下|排好|分一分|分下组|分个组|归个类|分组|分类|归类|排序|显示)$/u.exec(words)
  if (group) return /工作区|目录/u.test(group[1]!) ? '按工作区显示' : '按时间显示'
  if (/^(?:把|将)?(?:刚刚?|最近|最后)(?:用|打开|访问|看|使用)过?的?(?:那些|这些|会话|记录|项目)?(?:给我)?(?:排|放|挪)(?:到|在)?最?(?:上面|前面|前头|前边|前)$/u.test(words)) return '按时间显示'
  const order = /^(?:把|将)?(?:左边|左侧栏?|侧边栏?|侧栏|左边栏)?(?:里|上)?的?(?:这些|那些)?(?:会话列表|对话列表|会话|对话|列表)?(?:还是|我想|就)?(?:给我|帮我)?(?:切换|换|改|切)?(?:成|到|回)?按(?:照)?(时间(?:顺序|先后)?|最近(?:用|使用|打开|访问)?过?的?(?:时间)?|工作区|目录|项目)(?:来)?(?:排一排|排列|排序|排|分开看|分开显示|显示|展示|分组|分类|归类|分一下组|视图)(?:会话|对话)?$/u.exec(words)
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

// A bare document type opens its app. Only a creation verb and an
// explicit blank modifier may produce a document. Never derive its type
// from a classifier (一张 could mean a board or a sheet).
const makeVerb = /新建|创建|新开|新起草?|起草|起|建|开|来|弄|做|整/
const unit = /(?:一|1)?(?:[个张篇份本项段场套页块幅册]|片(?=空白的?笔记$))/
const blank = /(?:纯)?空白的?|空的?/
const makeDocument = new RegExp('^('+makeVerb.source+')('+unit.source+')?(?:全?新的?)?('+blank.source+')?(.*)$','u')
function creation(words: string) {
  const local = words.replace(/^(?:就)?在(?:这里|这儿|当前应用(?:里)?|这个应用里)/u,'')
  const match = makeDocument.exec(local)
  if (!match) return
  const [,verb,measure,empty,label] = match
  if (empty) {
    if (!label || /^(?:项目|文档)$/u.test(label)) {
      if (empty==='空' || !measure && !label && !empty.endsWith('的')) return
      return '新建空白的'
    }
    if (/(?:模式|界面|首页|页面|应用|入口)$/u.test(label)) return
    return '新建空白'+controlNoun(label)
  }
  if (!label) return
  if (/^(?:会话|对话|工作|当前应用会话|本应用会话)$/u.test(label)) return '新建'+label
  const noun = controlNoun(label)
  if (noun === '应用') return '新建应用'
  if (/^(?:新建|创建|新开|建|起草|起)$/u.test(verb!) || /^(?:开|来|弄|做)一?[个张篇份本]新/u.test(words)) return '新建'+noun
}

// A complete phrase must have an object and a predicate. Use the same
// predicate before or after the object, including a result or direction
// such as 收回去, 藏起来, 拉出来. A comma can separate either role.
const open = [
  /(?:打|点|展|拉|推|翻|切|调)开(?:来)?/,
  /(?:拉|调|弹|找|翻|拿|放|呼|唤|列|叫|弄|亮|拽)出(?:来)?/,
  /(?:唤|调|拉|打|开)起(?:来)?|(?:显示|展示|列|恢复)(?:出来)?/,
  /开启|开|进入|进去|点进|启动|列一列|列给我|调到|调(?=一下)|露出来|放回来/,
]
const close = [
  /(?:收|缩|折叠|折|叠|藏|隐藏|合)(?:起来|起|回去|回|好|掉|上|拢|一收|了)?/,
  /关(?:闭|掉|上|了|回去|起来)?|退出|退掉|退出来|撤掉|去掉/,
]
const move = /(?:切换|切|换|跳转|跳|转|返回|回|进|退回|前[往去]|去一?趟|去|到)(?:回到|回去|回来|过去|过来|回|到|成|去)?/
const view = /(?:看一看|瞧一瞧|瞅一瞅|看看|瞧瞧|瞅瞅|[看瞧瞅](?:一?眼|一遍|一会儿?)?|查看|逛逛|翻翻|用一下|用用)/
const pick = /点击|点选|点|选中|选择|选/
const pattern = (verbs: RegExp[]) => '(?:'+verbs.map(verb=>verb.source).join('|')+')'
const closing = pattern(close)
const opening = pattern([...open, move, pick, view])
const brief = '(?:一下下?|一下子|下(?!方|面|边)|一会儿?)?'
const action = '(?:('+closing+')|'+opening+')'+brief
const soft = '[，,、]?'
const modal = '(?:你|您)?(?:能不能|可不可以|能否|方便|可以|能)'
const helper = '(?:带我|直接|麻烦你?|请你?|你帮我|给我|替我|帮我|帮忙|让我|我想要?|顺便|先|再|也|都|重新|一起|同时|一块|全部|就|给|可以)'
const requestAction = '(?:'+modal+')?(?:'+helper+soft+')*'
const front = new RegExp('^(?:把|将)?([^，,、]+?)(?:呢|啊|呀|嘛)?'+soft+requestAction+'(?:把它|把这个|把那个)?'+action+'$','u')
const direct = new RegExp('^'+action+soft+'(?:给我|一下)?([^，,、]+)$','u')
const predicate = new RegExp('^'+requestAction+'(?:把它|把这个|把那个)?'+action+'$','u')
const look = new RegExp('(?:给我|让我|去|来)?(?:'+view.source+')'+brief+'$','u')
const onlyVerb = new RegExp('^'+action+'$','u')

// Keep the right pane as the owner when a location and tab surround
// the action. The same tab names with no owner have different meanings.
const rightPane = /^(?:把|将|在|到|去)?右(?:边|侧|面|手边)?的?(?:[这那]一?[个块条])?(?:侧边栏|边栏|栏|屏|面板|工作栏|窗口)?(?:里(?:面)?|那边|这边)?$/u
const tabName = /^(文件|知识库|对话|聊天|工作)(?:[这那]一?个)?(?:页签|标签页?|一栏|列表|[这那]一?[页项栏]|面板|页)?$/u
function tabRequest(words: string) {
  const explicit = /^(?:打开|选中?|切换?到|换[成回到]|切回|调到|挑|选择|落在)(工作|文件|对话)(?:[这那]一?个)?(?:页签|标签页?)上?$/u.exec(words)
  if (explicit) return '打开右侧'+explicit[1]
  const located = /^(.*?)(?:切换|换|切|改|看|打开|点开)(?:回|到|成|一下|一看|看)?(?:那个|这个)?(.+)$/u.exec(words)
  if (!located || !rightPane.test(located[1]!.replace(/(?:呢|啊|[,，]|给我|帮我|我想|先|再)+$/u,''))) return
  const tab = tabName.exec(located[2]!.replace(/^(?:跟|和)(?:助手|智能体)(?:聊(?:天)?|对话)的(?:地方|页签|窗口)$/u,'对话'))?.[1]
  if (tab) return '打开右侧'+(tab==='聊天'?'对话':tab)
}

// A classifier left after the verb can refer to the document named
// before it. Require an explicit blank modifier for immediate creation.
const make = '(?:'+makeVerb.source+')'+unit.source+'(?:'+blank.source+')?'
const makeAfter = new RegExp('^(.+?)(?:呢|啊|呀)?'+requestAction+'('+make+')$','u')
function topicCreation(words: string) {
  const parts = makeAfter.exec(words)
  if (!parts || !/空白|空的/u.test(words)) return
  return creation(parts[2]!+parts[1]!)
}

// A shared predicate expands into two ordinary controls. Require both
// directions and an explicit panel noun, never a bare "两边" or a window.
const bothPanels = /^(?:左右(?:两边|两侧|两[个条]?)?|两边|两侧|左(?:侧|边)?(?:和|跟)右(?:侧|边)?)(?:的)?(?:两[个条])?(?:侧边栏|边栏|侧栏|栏|面板)$/u
const namedPanels = /^(?:左(?:侧|边)?(?:栏|侧边栏|面板)(?:和|跟)右(?:侧|边)?(?:栏|侧边栏|面板)|右(?:侧|边)?(?:栏|侧边栏|面板)(?:和|跟)左(?:侧|边)?(?:栏|侧边栏|面板))$/u
const panelAction = new RegExp('^(?:'+pattern([...open,...close])+')'+brief+'$','u')
// Spoken enumeration can lose both 和 and the pause between directions.
// Bind one shared noun and a complete visibility verb before splitting
// clauses. Never apply this elision to a query or a document name.
const sharedSides = /^(?:把|将)?(左[侧边]?(?:和|跟|[，,、])?右[侧边]?|右[侧边]?(?:和|跟|[，,、])?左[侧边]?)的?(?:侧边栏|边栏|侧栏|面板|栏)(?:全都?|全部|都|一起|同时)?(打开|展开|显示|关闭|关掉|收起来?|隐藏|折叠(?:起来)?)(?:一下)?$/u
function navigation(words: string) {
  const behind = front.exec(words)
  const ahead = behind ? undefined : direct.exec(words)
  const object = behind?.[1] ?? ahead?.[2]
  if (!object) return
  const hide = !!(behind?.[2] || ahead?.[1])
  const pair = object.split(/和|跟|以及/u)
  if (pair.length===2 && pair.every(Boolean)) {
    const panels = pair.map(controlNoun)
    const verb = behind ? words.slice(words.indexOf(object)+object.length).replace(new RegExp('^'+requestAction,'u'),'') :
      words.slice(0,words.length-object.length)
    if (panelAction.test(verb) && panels[0]!==panels[1] && panels.every(name=>/^(?:[左右]侧栏|底部面板)$/u.test(name)))
      return panels.map(name=>(hide?'关闭':'打开')+name)
  }
  if (bothPanels.test(object) || namedPanels.test(object)) {
    const verb = behind ? words.slice(words.indexOf(object)+object.length).replace(new RegExp('^'+requestAction,'u'),'') :
      words.slice(0,words.length-object.length)
    if (!panelAction.test(verb)) return
    const command = hide ? '关闭' : '打开'
    return [command+'左侧栏',command+'右侧栏']
  }
  const noun = controlNoun(object)
  if (!noun) return
  if (hide) return '关闭'+noun
  if (behind && /(?:点|点击|点选|选|选中|选择)$/u.test(words)) {
    const badge = numbering('点'+noun)
    if (badge) return badge
  }
  if (/^选/u.test(words) && !/^(?:第|最后一)/u.test(noun)) return
  return '打开'+noun
}

const position = /^(?:第[一二两三四五六七八九十\d]{1,3}|最后一)[个条项份张篇]$/u
function clause(input: string) {
  const phrase = input.trim().replace(qualifier,'')
  if (!phrase || /[?？]/u.test(phrase)) return
  const search = lookup(phrase) ?? lookup(phrase.replace(suffix,''))
  if (search) return search
  // Process a chain of movement and viewing verbs as one request. Both
  // directions retain a noun, so "去看看板" cannot lose the 看 in 看板.
  const words = phrase.replace(/\s+/gu,'').replace(suffix,'')
    .replace(/^(?:去|进(?:去)?|过去|过来|回来|(?:[切转跳换]换?)(?:回去|回来|过去|过来))(?=(?:[瞄描瞅瞧看]一?眼|看一看|瞅瞅|瞧瞧|看看(?!板)|查看|逛逛|用用))/u,'')
    .replace(/^(?:从)(.+?)(?:里|中)?(?=退出来?$)/u,'$1')
    .replace(/(退出来?|关掉|关上|合上|收起来|藏起来)了$/u,'$1')
    .replace(/(?:[，,]?(?:我想|让我|给我))?[瞄描]一?眼$/u,'看一眼')
  // Routing to a management page does not run, create or edit any task.
  if (/^(?:找一?下|看一?下|看看|调出|切到|打开)(?:每天|每周|每月|定期)(?:自动)?(?:执行|运行|跑)的(?:定时任务|计划任务)(?:列表|页面)?(?:带我过去|给我看看|让我看看)?$/u.test(words)) return '打开定时任务'
  if (position.test(words)) return words
  // A section followed by a second generic "show it" still denotes only
  // that section. Never remove a second label or a change of direction.
  const repeat = /^(看一?下|看一?眼|瞧一?眼|瞅一?眼|看看|瞅瞅|瞧瞧|打开|去|进|进入|切到|换到)(.+?)(?:帮我|给我|替我|让我)?(?:调出来|拉出来|点开|打开|放出来|显示出来|瞄一眼|看一眼)$/u.exec(words)
  if (repeat) return '打开'+controlNoun(repeat[2]!)
  // A result complement can follow a command even when the speech
  // recognizer punctuates it as a second clause.
  const completed = /^(?:我想)?(?:看一?眼|看看|看一下|去)?(设置|探索|应用程序|主题壁纸|插件中心|管理用量|知识库|最近项目)[，,]?(?:帮我|给我)?(?:打开|开|点开|调出来|拉出来)(?:一下)?$/u.exec(words)
  if (completed) return '打开'+completed[1]
  const history = /^(?:查看|看看|看一下|找找|翻翻)(?:我|我都)?(?:最近|近期|之前)(?:都|有|都有哪些)?(?:做|写|用|编辑|建|开|打开)?过?的?(?:哪些|什么)?(笔记|表格|看板|演示文稿|幻灯片)$/u.exec(words)
  if (history) return ['打开'+history[1], '打开最近项目']
  // Relative positions only compile with a live list owner, just like ordinals.
  const edge = /^(?:把|点开|打开|进|点|选中|选)?(?:排在?|在)?最(前|上|后|下)(?:面|边|头)?的?[那这]?(?:一|1)?[个条项份张篇](?:打开|点开|点|选中|选)?(?:给我)?(?:看看|瞅瞅|瞧瞧)?$/u.exec(words)
  if (edge) return /前|上/u.test(edge[1]!) ? '第一项' : '最后一项'
  const bySide = /^(?:看看|看一?眼|看下|打开|切换?到)(文件|对话|聊天|知识库|工作)(?:页|页签)?(?:就)?在(右边|右侧|右手边)(?:看|切换?|打开|显示)?$/u.exec(words)
  if (bySide) return '打开右侧'+(bySide[1]==='聊天'?'对话':bySide[1])
  const special = tabRequest(words) ?? ordering(words) ?? numbering(words) ?? creation(words) ?? topicCreation(words)
  if (special) return special
  // An optional final look is part of a movement to a location. It
  // can also be the main predicate, in which case no action precedes it.
  const shorter = words.replace(look,'')
  if (shorter!==words && !onlyVerb.test(shorter) && !/[，,、]$/u.test(shorter)) {
    const visit = navigation(shorter.replace(/(?<=[\p{Script=Han}])[那这]$/u,''))
    if (visit) return visit
  }
  return navigation(words.replace(/^(回|返回|切到|切换到|转到|换到|进|去)(.+)去$/u,'$1$2'))
}

// A bare predicate or an addressed request can trail a topic. Only
// join a pause when one side lacks its object. Never drop either side.
function pauses(block: string) {
  const pieces = block.split(/\s*[，,、]\s*/u)
  const parts: string[] = []
  for (const piece of pieces) {
    const prior = parts.at(-1)
    if (!prior || /(?:找|搜|查|检索)/u.test(prior) && lookup(prior.replace(qualifier,''))) {
      parts.push(piece)
      continue
    }
    const left = prior.replace(qualifier,'')
    const right = piece.replace(suffix,'')
    const hasTopic = /^(?:带我过去|带我进去|让我看看|给我看看)$/u.test(right) && !!clause(left+right) ||
      /^(?:去|到|打开|进|进入)?探索(?:里|那里|这里|页面|里面|下面)?$/u.test(left) && !!clause(left+right) ||
      predicate.test(right) || predicate.test(right.replace(look,'')) ||
      !clause(left) && topicCreation(left+right) || rightPane.test(left) && tabRequest(left+right)
    const hasOrder = /^(?:还是)?(?:帮我|给我)?按/u.test(right) && /(?:会话|列表|对话)$/u.test(left)
    const needsObject = onlyVerb.test(left) || !left
    if (hasTopic || hasOrder || needsObject) parts[parts.length-1] = prior+piece
    else parts.push(piece)
  }
  return parts
}

// Explanations often precede the request or follow it as a reason. Strip
// only first-person context with no other action, target, negation or quote.
// Keep names, searches, questions and all other clauses intact.
const otherIntent = /否|或者|要么|能不能|如何|反悔|而是|保存|发布|重命名|改成|分享|重做|撤销|新开|转到|收起|展开|切到|点开|退出|取消|撤|录音|停止|暂停|不|别|没|说|问|让|如果|比如|假如|应该|建议|听|刚才|之前|刚刚|昨天|打算|准备好后|告诉|打开|关闭|点击|切换|新建|创建|删除|发送|输入|搜索|查找|选择|然后|接着|帮我|给我|界面|首页|笔记|表格|演示|浏览器|插件|看板|图像|会话|聊天|知识库|设置|右边|左边|侧栏/u
function context(words:string) {
  // A requested page number or relative page is another target. Do
  // not demote it to a reason for opening the enclosing workspace.
  if (/我(?:现在)?(?:想要?|要)(?:看一?下|看看?|看一眼)(?:[上下前后]一?|第[0-9一二两三四五六七八九十百]+)页/u.test(words)) return words
  // These are complete discourse markers. Do not discard arbitrary text
  // before an imperative: a quote, deferment or previous operation matters.
  words = words.replace(/^(?:(?:[哎诶嗨嗯哦噢啊]+|对了|好嘞|行|好了|好的|那行|行吧|好吧|另外|接下来|现在|直接|先|这一?[次回]|那咱们|咱们|顺手|顺便)[，,、。\s]*)+/u,'')
    .replace(/^(?:重新|从头|从零|另起)(?:来过?|开始|做起|再来|一?[张页]白纸|一?[个页]空白页)[吧啊了]?[，,。]?(?=(?:帮我|给我|先|再|请|直接|另外)*(?:新建|新开|创建|建|开).{0,6}空白)/u,'')
    .replace(/^(?:[这那]几个|它们|这些|[这那]几条)(?:名字|标题)?(?:都|全)?(?:叫)?(?:一样|同名|一个名|一模一样|重复)的?[，,。]?(?=(?:帮我|给我|麻烦|请|先|就)*(?:打开|选|进|点|看)第)/u,'')
    .replace(/^(?:已经)?(?:[看弄做用听写选算]够了|忙完了|收尾了|准备好了|搞定了)[，,。]?(?=现在|去|先|再|直接|带我|帮我|请|给我|把|将|切|换)/u,'')
    .replace(/^(?:还是)(?=把(?:刚|最近|最后).{0,10}(?:排|放|挪))/u,'')
    .replace(/[，,。]?(?:谢谢你?|多谢|辛苦了)[啊啦]?$/u,'')
    .replace(/^(?:[绕转逛跑]了一?圈|[绕转逛跑]一圈)?(?:又|终于)?(?:回来了|回来啦|回到这儿了)[，,。]?(?=带我|给我|帮我|麻烦|请|现在)/u,'')
    .replace(/[，,。]?(?:看[得的]我(?:头晕|眼晕|眼花|头疼)|我(?:还要|得|想要?)接着(?:干|做)(?:别的|其他[事活])|我自己(?:来)?(?:填|整理|写|改)(?:数据|内容)?)了?$/u,'')
  // A short spoken aside can describe layout or ordering. The words
  // above are closed phrases, never free text, names or further commands.
  // A preamble may describe the user's own task. Keep the full request
  // following a direct address. Do not extract actions from reported,
  // hypothetical, deferred or negative speech, title or query content.
  if (words.includes('空白')) {
    words = words.replace(/[，,。]?(?:(?:数据|内容|正文|数字|文字|标题)?我(?:自己)?(?:会|来|再)?(?:填|录入|输入|整理|补|写|改)(?:数据|内容|正文)?|(?:我们|咱们|我)?(?:重新|从零|从头)(?:来过?|开始|做起))了?[吧啊]?$/u,'')
  }
  const head = /^((?:我(?:得|还|也|先|想|要|有|需要|正|准备)|有(?:个|点|件|一|些|笔)|还有|还得|正好要|接下来要|现在要|这[次回]|[看写做用弄核改]完了|[弄做选收]好了)[^，,。]{0,18}?)\s*[，,。]?\s*((?:麻烦|请|劳驾|帮我|替我|给我|带我|现在|把|将|直接).+)$/u.exec(words)
  if (head && !otherIntent.test(head[1]!) &&
      !/等|过会|待会|之后|一会|明天|晚点|过后|再来|搜|查|切|觉得|知道|曾|本来|同事|有人|请|麻烦|[?？]|编号|第|转发|上传|下载|复制|修改|编辑/u.test(head[1]!) &&
      (!head[1]!.includes('找') || /^(?:请|麻烦|帮我|替我|给我|带我)/u.test(head[2]!))) words = head[2]!
  // A purpose can follow the destination even when ASR omitted a
  // comma. Only collapse a self-contained, first-person or time-bounded
  // reason. Preserve any extra operation, named item, or alternative.
  const purpose = /^([^，,。]+?)[，,。]?((?:留(?:着|给我)|用来|拿来|方便|好让|这样|等会儿?|一会儿?|下午|上午|中午|明早|晚上|今天|明天|我(?:还要|想|得|要|来|自己|先|再)?(?:查|找|对|核对|对照|翻|读|补|看|写|记))[^，,。]{1,14})$/u.exec(words)
  if (purpose && !/(?:给|帮|替|带|让)$/u.test(purpose[1]!) &&
      !otherIntent.test(purpose[2]!) && !/去|屏|切|搜|换|过会|操作|过后|再|[?？]|他|同事|密码|号码|创建|分享|点开|删除|改|转发|复制|安装|下载|上传|发给/u.test(purpose[2]!) &&
      /(?:用|看|一下|资料|材料|内容|情况|数据|文件|开会|记录|东西|记录下|讨论|结果|信息|细节|清楚|方便)(?:点|些|一下|的)?$/u.test(purpose[2]!) &&
      !/找|搜|查|检索|编号|序号|第|转发|上传|下载|复制|保存|修改|编辑/u.test(purpose[1]!)) words = purpose[1]!
  if (/找|搜|查|检索|编号|序号|第|[?？]|转发|上传|下载|输入|复制|保存|填入|修改|编辑/u.test(words)) return words
  // Keep an explicit blank-document action separate from its setup.
  // Neither an unspecified file nor an implicit create is inferred here.
  words = words.replace(/^(?:[这那][回次]|现在|今天|接下来)?(?:咱们|我)?(?:从(?:头|零)(?:开始|来)|重新开始)[，,。]?(?=(?:再|先|直接|请|麻烦|帮我|给我)*(?:新开|新建|创建|建|开).{0,4}空白)/u,'')
    .replace(/^(?:这[回次]|现在|今天)?(?:暂时|先)?不用(?:现成的?)?模板了?[，,。]?(?=(?:直接|请|麻烦|给我|帮我)*(?:新开|新建|创建|开|建).{0,4}空白)/u,'')
  const tail = /^([^，,。]+?)[，,。]?((?:我(?:自己|再|来|想|从|好|先|可以|看看|瞧瞧|试试|核对|整理|检查|记|写|做|准备|得|需要|要|用|列|对比|算)|正好(?:我|把|用|可以)|这样|方便我|好让|留点|省点)[^，,。]{1,14})$/u.exec(words)
  if (tail && !/(?:给|帮|替|带|让)$/u.test(tail[1]!) && !otherIntent.test(tail[2]!) && !/换|进|(?<![写记留做提加算看抄填])点|提交|并|再去|等|退出|取消/u.test(tail[2]!)) words=tail[1]!
  return words
}

// Spoken commands may lack punctuation. Only infer a boundary where
// both sides have a complete panel target and their own direction.
// Tab choice inherits the preceding right pane within this utterance.
function panelSequence(words:string):string[]|undefined {
  if (!/[左右底下]/u.test(words) || /搜|找|查询|第|编号|新建|创建|选择|名为|标题/u.test(words)) return
  const pieces = words.split(/[，,。；;、]|(?<=吧|了|起|开|下|来|去|好|掉|上)(?=(?:把|将)?(?:左|右|底部|底下|下方|下面)|切换?到|换成|落在)/u)
  if (pieces.length!==2 || !pieces[0] || !pieces[1]) return
  const first = clause(pieces[0])
  if (typeof first!=='string' || !/^(?:打开|关闭)(?:[左右]侧栏|底部面板)$/u.test(first)) return
  const second = pieces[1].replace(qualifier,'')
  if (first==='打开右侧栏' && /^(?:(?:切换?|换|改)(?:到|成|回)|落在|停在|选中?|挑)/u.test(second)) {
    const tab = tabRequest('右侧'+second.replace(suffix,'').replace(/^(?:落在|停在|挑|选中?)/u,'切到').replace(/上$/u,''))
    if (tab) return [first,tab]
  }
  const next = clause(second)
  if (typeof next==='string' && /^(?:打开|关闭)(?:[左右]侧栏|底部面板)$/u.test(next) &&
      first.slice(2)!==next.slice(2)) return [first,next]
}

// One explicit change of view. This closed subset is also used to check
// eligibility for corroborated local navigation. Never strip unknown tails
// here, even if the more general spoken planner can understand them.
export const publicPages: readonly string[] = ['工作首页','首页','笔记','电子表格','表格','演示文稿','研究看板','知识库','插件中心','定时任务','计划任务','图像工厂','聊天']
export const publicPageName = '(?:' + publicPages.join('|') + ')'
const paneName = '(?:[左右](?:[边侧]的)?(?:侧边?栏|边栏)|右侧屏|底部面板)'
const closingPane = new RegExp('^(?:(?:关闭|关掉|关上)(?:一下)?' + paneName + '|(?:把|将)?' + paneName + '(?:关掉|关闭|关上))$', 'u')
const paneAction = '(?:展开来?|打开|拉开|显示|折叠(?:起来)?|隐藏(?:起来)?|收起来?|合起来)'
// A destination can follow a first-person request to take the speaker
// somewhere. Consume the entire location and any repeated imperative.
// Never treat a document, a recipient or the start of a search as a page.
const pagePlace = '(?:[这那]一?页|页面|(?:[这那][边里儿]|里面?)去?)?'
const pageOpening =
  '^(?:(?:打开|点开|调出|进入?|去|到|转到|前[往去]|(?:切换?|换)[到去回]|跳到|回到|返回到?)(?:一下)?|' +
  '(?:把|将)(?:我(?:带|切换?)|(?:当前页面?|页面|(?:当前)?界面)切换?)[到去])'
// Accept the short directional particle only before a complete built-in
// page or after its complete name. Do not expand partials or item titles.
const shortVisit = new RegExp('^(?:去|进|进入|到|切换?到|转到|跳到)(?:一下|下)?(' + publicPageName +
  ')(?:去(?:看看|看一眼|看两眼)?|看两眼)?$', 'u')
const pageRequest = new RegExp(
  pageOpening + '(' + publicPageName + ')' +
  pagePlace + '(?:去?(?:看看|看一下|看一眼|瞧一眼)|[，,]?(?:现在就|马上|立刻|赶紧)(?:进去?|切过去))?$', 'u',
)
// “回” alone can be part of a description. Require an explicit first
// person request and a page locator, never a file name or a search term.
const returnToPage = new RegExp('^(?:快点儿?|赶紧|马上|立刻|先|请)?[，,]?' +
  '我(?:现在)?(?:想要?|要|得)[，,]?回(?:到|去)?(' + publicPageName +
  ')(?:[这那](?:一?页|个页面|边|里|儿)|页面)(?:去?(?:看看|看一下|看一眼))?$','u')
// A complete page is a distinct target from an extension, job or
// document. “开起来” must not be matched inside another instruction.
const centerPage = /^(?:去|请|麻烦你?|帮我|给我)?[把将](插件中心|任务中心|知识库)(?:页面|这页)?给?(?:开起来|打开来)$/u
const wantedPage = new RegExp('^我(?:得|要|想要?)看(' + publicPageName + ')(?:页面?)?了[，,]?(?:请你?|麻烦你?|帮我|给我)(?:现在|马上|赶紧)?打开(?:一下)?$','u')
const pageFirst = new RegExp('^去?(?:把|将)(' + publicPageName + ')(?:[这那]一?页|页面)?(?:给我)?(?:打开|调出来)(?:一下)?$', 'u')
// An emphatic restatement must point back to the named public page.
// Never strip an arbitrary second verb (search, edit, send, etc.).
const goNow = /[吧呀啊呗]?[，,]?(?:现在就?|马上|立刻)(?:带我)?(?:过去|去|进去|切过去)$/u
const changeView = new RegExp('^(?:把|将)当前(?:页面|界面)(?:换成|改成)(' + publicPageName + ')(?:页面?)$', 'u')
// With a demonstrative or a purpose clause, “那个笔记” and “看看表格”
// can refer to a document. Only standalone workspace names are unambiguous.
export const workspaceName = '(?:工作首页|研究看板|知识库|插件中心|定时任务|计划任务|图像工厂)'
const namedWorkspace = new RegExp('^(?:(?:把|将)当前(?:页面|界面)(?:换成|改成|转到|换到|切换?到|跳到)|开到|过去看(?:看|一下)|(?:打开|点开)那个)(' +
  workspaceName + ')$', 'u')
// A possessive belongs to a built-in workspace only if its object is
// the view itself. Never shorten “知识库的页面标题” or “笔记的页面”.
const viewNoun = '(?:的|[这那]个)(?:页面|界面)'
const workspaceView = new RegExp('^(?:(?:打开|调出|进入?|前往|转到|切换?到|去)(?:一下|下)?|' +
  '(?:把|将)当前(?:页面|界面)(?:转到|换到|切换?到|跳到))(' + workspaceName + ')' + viewNoun + '$', 'u')
const workspaceFirst = new RegExp('^去?[把将](' + workspaceName + ')' + viewNoun +
  '(?:给我)?(?:打开|调出来)(?:一下)?$', 'u')
const lookInside = new RegExp('^(?:去|进到?|进入|到)(' + workspaceName + ')里头(?:看看|看一下)$','u')
// An emphatic tail like “现在就弄” has no destination of its own.
// Require a complete page action, a known workspace and a request
// for help. Do not apply to arbitrary names, searches or documents.
const assistedEntry = new RegExp('^(?:请你?|麻烦你?|(?:你|您)?(?:帮我|给我|替我|带我))(?:现在|先)?' +
  '(?:去|进到|进入|转到|切换?到|打开|到)(' + workspaceName + ')(?:[那这]一?页|页面)?(?:去?(?:看看|看一下|看一眼))?' +
  '[吧呀啊呗]?[，,]?(?:现在就|马上|立刻)(?:做|弄|切过去|进去)$','u')
const urgentOpening = new RegExp('^去?(?:把|将)(' + workspaceName + ')(?:页面?)?(?:给我)?(?:打开|调出来)(?:一下)?' +
  '[吧呀啊呗]?[，,]?(?:现在就|马上|立刻)去?做$', 'u')
// Leaving the current view is ordinary navigation, never a request to
// close a tab or document. The whole destination must be a built-in page.
const leaveView = new RegExp('^(?:离开|从)(?:当前|现在的?|现在这个|这一个|这个)(?:页面?|界面)[，,]?' +
  '(?:然后|接着|再)?(?:直接|马上|现在就)?(?:去|前[往去]|转到|跳到|回到|切换?到)(' + publicPageName +
  ')(?:[这那]一?页|页面)?$', 'u')
// “我想看…” by itself may be a document question. Require a separate
// explicit imperative without a second object or an arbitrary title.
const showPage = new RegExp('^我(?:想要?|要)(?:去?看看|看到?|看一下)(' + publicPageName + ')' +
  '(?:[这那](?:一?页|个页面)|页面|界面)?[，,]?(?:请你?|你?帮我|你?给我|直接|马上|你?现在就?|立刻){0,2}' +
  '(?:(?:打开|点开)(?:一下)?它?|切换?过去|进去|前往|(?:执行)?跳转(?:过去|操作)?)$','u')
// “切过去看…” and “回…一趟” require an explicit addressee.
// A request about a file, a word after the destination or a future
// intention cannot be shortened to a page switch.
const pageVisit = new RegExp('^(?:(?:快点?|赶紧|马上|现在就|先)[，,]?)?(?:请你?|麻烦你?|你?[帮替给]我)' +
  '(?:切换?过去看(?:看|一下)?|回到|回(?=.{2,10}一趟[嘛呀]?$))(' + publicPageName + ')(?:一趟[嘛呀]?)?$', 'u')
const takeMe = new RegExp('^(?:嘿[，,]?)?我(?:这会?儿?|现在)?(?:想要?|要)去(' + workspaceName +
  ')[，,]?你?(?:快点?|赶紧|马上|现在就)?(?:给我带|帮我切|带我)(?:过|进)去$', 'u')
// A workspace may come first. Keep the movement verb and the speaker
// explicit so an arbitrary document or a request to forward content
// cannot be reduced to navigation.
const routeThere = new RegExp('^(?:(?:快点?|现在就?|赶紧|马上)[，,]?)?(' + workspaceName +
  ')(?:[这那](?:儿|里|边|一?页))?[，,]?(?:你?(?:帮我|给我|替我)(?:切换?|转|跳)过去|你?带我(?:过|进)去)$','u')
const openThere = new RegExp('^(?:麻烦一下|请你?|麻烦你?)[，,]?(' + workspaceName +
  ')(?:[这那](?:边|里|儿))?[，,]?你?(?:帮我|给我)(?:开开|打开|点开)(?:一下)?$', 'u')
// The speaker may name a tool first, then ask to switch there. Only
// consume the time adverb with an immediate instruction back to that
// same built-in page. A statement of intent or a named file is not one.
const usePage = new RegExp('^(?:(?:这会儿?|现在|此刻)[，,]?)?我(?:现在)?(?:想要?|要|得)用(' + publicPageName +
  ')(?:应用|页面)?[，,]?(?:直接|马上|现在就|立刻|请你?|帮我|给我|替我|带我){0,3}' +
  '(?:切换?过去|转过去|跳过去|切到那一?页)$','u')
// In “去把 X 那个打开，顺便给我拉出来” both verbs display the
// same named page. Never consume a second object, a query or an edit.
const repeatDisplay = new RegExp('^去[把将](' + publicPageName + ')(?:[这那]个(?:页面|应用)?)?' +
  '(?:给我)?(?:打开|点开)[，,]?(?:顺便|顺手|再)?(?:给我|帮我|替我)(?:调出来|拉出来|显示出来)$','u')
// A location followed by “看看” is an explicit request to enter the
// page. Do not accept a bare document name or an action after the visit.
const visitPage = new RegExp('^(?:去|进|进入|到)(' + publicPageName +
  ')(?:里面?|[这那]边)(?:去)?(?:看看|看一下|看一眼)[吧呀啊呗]?[，,]?(?:现在就|立刻|马上就?)(?:做|办|弄|进去)$','u')
// After an explicit switch, the speaker may add how soon or who will
// look. Keep the complete page and the entire tail in the same match:
// an extra object, operation or a different subject cannot disappear.
const switchNow = new RegExp('^[把将](?:当前)?(?:界面|页面)切换?[到去](' + publicPageName + ')' +
  '[吧呀啊呗]?[，,]?(?:现在就|马上就?|立刻)(?:去?[做办]|切过去)$','u')
const selfVisit = new RegExp('^(?:去|进入|前往|转到|切换?到|回到)(' + publicPageName + ')' + pagePlace +
  '[吧呀啊呗]?[，,]?我(?:(?:自己|来|自己来)(?:看看|看一下|看一眼|瞧一眼)|还?有点?事要(?:办|处理))$','u')
// The speaker, not the assistant, is collecting their own thoughts.
// An attachment, a name or something to edit stays in the full request.
const openForWork = new RegExp('^去?[把将](' + publicPageName + ')(?:页面|应用)?(?:给我)?(?:打开|调出来)(?:一下)?[，,]?' +
  '我(?:要|想|得|需要|自己)(?:先)?(?:整理|梳理|理一?理)(?:一?下)?(?:思路|想法|头绪)$','u')
const paneRequest = new RegExp('^(' + paneAction + ')(?:一下)?(' + paneName + ')$', 'u')
const paneFirst = new RegExp('^(?:把|将)?(' + paneName + ')(?:马上|赶紧|直接|快点|先|给我|替我|帮我)?(' + paneAction + ')(?:一下)?$', 'u')
// 收了 can also report a past action. A reason after it only belongs
// to a request with an explicit imperative and no other object.
const closeForWork = new RegExp('^(?:(?:请你?|麻烦你?|帮我|给我|替我|你?(?:马上|赶紧|立刻|快点?))[，,]?){1,3}' +
  '(?:把|将)(' + paneName + ')(?:收了|收起来?|折叠起来|关掉|隐藏)[吧呀啊呗]?[，,]?' +
  '我(?:现在)?(?:要|得)(?:赶工|赶时间|赶进度|接着(?:干活|工作))$', 'u')

function navigationBody(words: string) {
  // 来回 and 来去 can describe movement. Only strip a separate
  // invitation before a complete, fixed page or pane instruction.
  return words.replace(/^喂[，,]?(?=(?:请你?|帮忙|麻烦你?|你?帮我|你?给我|赶紧|赶快|快点?|马上|立刻|直接|先|再|[把将](?:当前)?(?:页面|界面)切|切换?[到回去]))/u,'')
    .replace(/^来(?:吧[，,]?|[，,]|(?=带我|帮我|请|麻烦|给我|直接))/u,'')
    .replace(/^好(?:的[，,]?|[，,]|(?=切换?[到去]|帮我|带我|请|给我))/u,'')
    .replace(/^(?:(?:嗯|哎|诶|欸|嘿|请你?|你?帮我|你?给我|替我|劳驾|麻烦你?|顺手|你?帮忙|带我|我想要?|我要|先|再|(?:咱们?|你)?现在就?|接下来|然后|接着|你?(?:马上|赶紧|赶快|立刻|立马|快点?|直接))[，,]?){0,4}/u, '')
}

// A scheduling hint for a second local acoustic read, never a route.
// Require at least the start of a built-in name. Return no completion.
const pageOpeningPattern = new RegExp(pageOpening, 'u')
const unfinishedPlace = new RegExp('^' + publicPageName + '[这那]一?$', 'u')
function pageFragment(body: string, streaming: boolean) {
  const lead = pageOpeningPattern.exec(body)
  if (!lead) return
  const name = body.slice(lead[0].length)
  if (streaming && name.length < 2 && /^(?:去|到|进)(?:一下)?$/u.test(lead[0])) return
  if (name && ((!streaming && unfinishedPlace.test(name)) ||
      publicPages.some(page => page.length > name.length && page.startsWith(name)))) return name
}
export function pendingPageName(text: string) {
  return text.length <= 36 && !/[\r\n?？]/u.test(text) && !!pageFragment(navigationBody(text.replace(/ /gu,'')),false)
}

// Streaming only. An adverb by itself, a bare verb or a title cannot
// start a read. 去/到/进 also occur in casual remarks, so wait for two
// characters of a built-in name there. Never supply a missing character.
const panePrefix = new RegExp('^' + paneAction + '(?:一下)?([左右](?:侧边?|边|[边侧]的)|底部面?)$', 'u')
export function navigationPrefix(text: string) {
  if (text.length > 36 || /[\r\n?？]|^我(?:要|想)/u.test(text)) return
  const body = navigationBody(text.replace(/ /gu,''))
  // 打开左侧的… can introduce an arbitrary item on the rail.
  const pane = panePrefix.exec(body)?.[1]
  if (pane && (!body.startsWith('打开') || /(?:侧边|底部面)$/u.test(body))) return pane
  return pageFragment(body,true)
}

// An intention followed by a request to go somewhere is not yet
// an edit or a selection. Only consume a first-person reason for
// that same destination, with a complete page-only second clause.
export function visitForPurpose(raw: string) {
  if (raw.length>48 || /[\r\n?？]/u.test(raw))return
  const words=raw.replace(/ /gu,'').replace(/[吧啊呗呀]?[。.!！]?$/u,'')
  const match=/^我(?:现在|还)?(?:想要?|得|要|准备)([^,，。]{2,14})[，,。]([^,，。]+)$/u.exec(words)
  if (!match) return
  const action=navigationBody(match[2]!)
  const page=(pageRequest.exec(action)??shortVisit.exec(action))?.[1]
  const task=match[1]!
  if (page==='插件中心'&&/^(?:检查|查看|看看?|核对|盘点)(?:我|自己)?(?:已(?:经)?)?(?:安装|装|添加|接入)(?:了|过|好)?的(?:应用|技能|插件|MCP)$/iu.test(task))return page
  if (page==='笔记'&&/^(?:记|写)(?:几|一|两|三|两三)(?:句|行|段|条)(?:话|字|笔记)?$/u.test(task))return page
}

export function fixedNavigationPhrase(text: string) {
  const visit=visitForPurpose(text)
  if (visit)return {kind:'page',phrase:'打开'+visit} as const
  if (text.length > 36 || /[\r\n?？]/u.test(text)) return
  const words = text.replace(/ /gu, '').replace(/[。.!！]$/u, '').replace(/[，,]?快点$/u, '').replace(/[吧呀啊呗]$/u, '')
  const body = navigationBody(words.replace(/^(?:[嗨嘿喂][，,]?|请)搭档[，,]?(?=(?:快点?|赶紧|立刻|马上)?[把将](?:当前)?(?:界面|页面)切)/u,''))
  // A first-person purpose may point back to that same built-in page.
  // Never discard another destination, a page number or document content.
  const instruction = body.replace(goNow,'').replace(/[，,]?我(?:现在)?(?:想要?|要)(?:看一?下|看看?|看一眼)[那这](?:一?页|个页面)$/u,'')
  // Courtesy and urgency can follow a complete page request; never
  // drop an aside from a panel action, search, or authored content.
  const tail = /[，,]?(?:麻烦(?:你了?|啦|了)|快点儿?[啊吧呀]?|赶紧的?)$/u
  const page = pageRequest.exec(instruction.replace(tail,'')) ?? shortVisit.exec(instruction.replace(tail,'')) ?? returnToPage.exec(words.replace(tail,'')) ?? pageFirst.exec(instruction) ??
    centerPage.exec(instruction) ?? wantedPage.exec(words) ?? changeView.exec(body) ??
    workspaceView.exec(body) ?? workspaceFirst.exec(body) ?? lookInside.exec(body) ??
    namedWorkspace.exec(body) ?? urgentOpening.exec(body) ?? assistedEntry.exec(words) ?? leaveView.exec(body) ??
    showPage.exec(words) ?? usePage.exec(words) ?? repeatDisplay.exec(body) ?? visitPage.exec(body) ?? openForWork.exec(body) ??
    switchNow.exec(body) ?? selfVisit.exec(body) ?? pageVisit.exec(words) ?? takeMe.exec(words) ?? openThere.exec(words) ?? routeThere.exec(words)
  if (page) return { kind: 'page', phrase: '打开' + page[1] } as const
  // A repeated invitation belongs to the command only before an
  // explicit object marker and a complete panel. Keep 来回, 来去,
  // dictation and names intact everywhere else.
  const invitation=/^来[，,]?(?:来[，,]?)?(?=(?:[帮给替]我|麻烦你?|请你?)?[把将])/u
  const panelBody=invitation.test(words)?navigationBody(words.replace(invitation,'')):body
  const pane = paneRequest.exec(panelBody)
  // A direction and a literal sidebar noun must both be present.
  // 右边那个 on its own might refer to any control in the document.
  const assigned = panelBody
    .replace(/^([把将])([左右])[边侧]的?(?:[这那]一?[个条]?)?(侧边?栏|边栏)给?(?=打开|展开|拉开|显示|收起|合起来|折叠|隐藏)/u,'$1$2$3')
    .replace(/^([把将][左右])[边侧]的?[这那]一?(?:个|条)?栏(?=打开|展开|拉开|显示|收起|合起来|折叠|隐藏)/u,'$1侧栏')
  const reversed = pane ? undefined : paneFirst.exec(assigned)
  const close = !pane && !reversed ? closeForWork.exec(words) : undefined
  const target = (pane?.[2] ?? reversed?.[1] ?? close?.[1])?.replace(/^([左右])[侧边]的/u,'$1')
  const action = pane?.[1] ?? reversed?.[2] ?? (close && '收起')
  if (target && action)
    return { kind: 'pane', phrase: (/^(?:展开|打开|拉开|显示)/u.test(action) ? '打开' : '关闭') + target } as const
}

export function spokenNavigation(text: string) {
  // A complete closing aside is not the start of "别…". Only this fixed
  // reason may be elided, and only after closing a named client panel.
  text = text.replace(/((?:设置|探索|[左右]侧栏|底部面板)(?:先)?(?:收起来?|关了|关掉|关上|关闭|隐藏))[，,。]?\s*我(?:还要|得|想要?)接着(?:干|做)(?:别的|其他[事活])了?[。！!]?$/u,'$1')
  if (text.length > 240 || literal.test(text) || unsafe.test(text) || withdrawnRequest(text)) return
  const simple = fixedNavigationPhrase(text)
  if (simple) return [simple.phrase]
  const trimmed = text.trim().replace(/[。！!]+$/u,'')
  // Leave user data in a query intact, even when it contains action verbs.
  const query = trimmed.replace(qualifier,'')
  if (/^(?:翻翻|翻一翻|找找|查一下|去看|打开|调出)(?:历史)?(?:会话|对话|聊天记录)/u.test(query)) {
    const command = lookup(query)
    if (command && !/然后|接着|接下来|并且|之后|随后/u.test(query)) return [command]
  }
  const phrase = /搜|找|查|检索/u.test(trimmed) ? trimmed : trimmed.replace(/\s+/gu,'')
  let words = context(phrase).replace(qualifier,'').replace(tag,'')
  words = words.replace(/^(?:还是)?(按(?:照)?(?:时间|工作区|目录|最近)[^，,]*)[，,](?:左侧栏?|左边)?的?(?:会话|对话|列表)(?:列表)?$/u,'$1')
    .replace(/^(?:还是)(?=按(?:照)?(?:工作区|目录|时间|最近))/u,'')
    .replace(/^(?:这[儿里]的)(?=主题|壁纸|应用程序|管理用量)/u,'')
    .replace(/^(?:已经)?(?:[看用弄做听写读]完|搞定|[做弄算选]好|[合对接]上)了[，,。]?(?=现在|帮我|请|把|给我|去)/u,'').replace(qualifier,'')
    .replace(/^(.*?(?:新建|新开|创建|起草|开[一张个份篇]|建[一张个份篇]).*?空.*)就(?:行|好)了?$/u,'$1')
  words = words.replace(/^(?:[这那]几?个)?(?:控件|按钮|图标|选项|字|文字)(?:我)?(?:都|太小)?(?:看不清|分不清|认不出|看不见)了?[，,]\s*(?=能不能|请|帮我|麻烦)/u,'')
  if (request.test(words)) words = words.replace(request,'').replace(/(?:吗|么|嘛)?[呀啊]?[?？]?$/u,'').replace(qualifier,'')
  else if (/[，,、]?(?:你|您)?(?:能不能|可不可以|可以|能否|能)(?:帮我|给我|替我)/u.test(words)) words = words.replace(/(?:吗|么|嘛)?[呀啊]?[?？]?$/u,'')
  if (/[?？]/u.test(words)) return
  words = words.replace(/(?:暂时)?不用了[，,]\s*(?=(?:帮我|给我)?(?:收|关|隐藏|折叠))/u,'')
  if (!lookup(words)) words = words.replace(/[，,](?=(?:打开|点开)(?:给我|我)?(?:看看|瞅瞅|瞧瞧)$|(?:就)?在右(?:边|侧|手边)(?:切换?|打开|显示)?$)/u,'').replace(/(打开|点开)我(?=看看|瞅瞅|瞧瞧)/u,'$1')
  if (lookup(words) && /然后|接着|接下来|并且|之后|随后/u.test(words)) return
  const shared = sharedSides.exec(words.replace(/^(?:请你?|帮我)?搭把手[，,]?/u,''))
  if (shared) words = (shared[1]!.startsWith('右') ? '把右侧栏和左侧栏' : '把左侧栏和右侧栏') + shared[2]
  const pair = panelSequence(words)
  if (pair) return pair
  const parts = words.split(/(?:[，,、。；;]?\s*(?:然后|接下来|接着|并且|之后|随后|完事(?:儿)?(?=回|去|再|切|打|进))\s*[，,、]?|[。；;])/u)
    .flatMap(pauses)
    .flatMap(part => {
      const next = part.split(/再(?=打开|切|换|回|进|看|收|关|按|点|选|把|帮我|去|新建|创建)/u)
      if (next.length===1 || !clause(next[0]!) || lookup(part.trim().replace(qualifier,''))) return [part]
      return next
    })
  if (parts.length>5) return
  const candidates: string[] = []
  for (const part of parts) {
    const candidate = clause(part)
    if (!candidate) return
    if (Array.isArray(candidate)) candidates.push(...candidate)
    else candidates.push(candidate)
    if (candidates.length>5) return
  }
  return candidates
}
