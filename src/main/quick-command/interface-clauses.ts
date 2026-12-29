// A dictated literal may not be respelled from visible names.
export const explicitSearch = /[“”‘’「」"'《》]|原样|逐字|字面|就搜|一字不差|精确/u
export const resultComplement = /^出来(?:吧|呗|一下|就好|就行)?$/u

// Parse the observation requested after a command separately from the
// command itself. A report never authorizes a second edit. ASR may remove
// all commas, or insert them between words. Keep the *words* of both
// transcripts available for confirmation, especially for free text.
const observation =
  /(?:[，,。；;、]?(?:然后|完了|接着|再|顺便|并且|并)?(?:请你?|帮我|给我|替我)?(?:核对|和对象(?=是不是|有没有)|和对|确认|检查|验证|看看|看一下|看下|告诉我|报一下|念一下|读一下|看(?=.{1,32}(?:状态|条目|结果|总数|情况|多少|几[个条项份])))(?:一下|下)?|(?<=分组|视图|最近使用|模式|排序)(?=[，,。]?设置对[不部][啊呀呢吧]?[?？。.!！]?$)|(?<=展开|收起|切换|打开|合上|关掉)(?=状态是不是变了)|[，,。](?=.{0,18}(?:对不对|是不是|对了没|有没有|没错吧|正常吗|没问题吧|对吗)))/gu
const unsafeReport =
  /[左右][上下].{0,22}\d{2,}|[宽高]度?(?:调整?|改|设置?)?[到成为]?[0-9一二两三四五六七八九十百千]|别(?!的|名)|不要|不想|不许|不必|不换|不改|不搜|不看|关掉|关上|再把|再将|再点|点开|切成|开一下|重新启动|算了|等一下|等等|口误|停下|如果|假如|要不要|能不能|是否应该|[他她你我]说|改成|改为|修改|切到|切回|切换|换成|重置|清空|清除|去掉|删除|执行|运行一下|停用|禁用|发[到给送]|移动|写入|输入(?!框)|新建|打开(?!了|的|着)|筛[出下]|搜(?:索|搜|一下)(?!框|词|结果)|再搜|设置为|调[成到]|撤销|关闭(?!的|了)|收起(?!了|的)|展开(?!了|的)/u
export function safeViewReport(report:string){
  return report.length>=2&&report.length<=70&&!unsafeReport.test(report.replace(/[，,。]/gu,''))
}
const trailing = /[，,。；;、?!？！]+$/u
const matchedQuote = /“[^”]*”|「[^」]*」|‘[^’]*’|"[^"]*"|'[^']*'|《[^》]*》/gu
export function splitReadback(raw: string) {
  const text = raw.normalize('NFKC').replace(/\s+/gu, '')
  // Preserve offsets, even inside a title containing a supplementary code point.
  const masked = text.replace(matchedQuote, (s) => '·'.repeat(s.length))
  if (/[“”「」‘’《》"']/u.test(masked)) return
  for (const m of masked.matchAll(observation)) {
    const head = text.slice(0, m.index).replace(trailing, '')
    if (head.length < 3 || /[?？]|你觉得|说过|刚才说|我说|为什么|怎么|能不能|要不要|是否|是不是|有没有/u.test(head))
      continue
    const report = text.slice(m.index).replace(/^[，,。；;、]+/u, '')
    if (report.length < 3 || !safeViewReport(report)) continue
    return { head, report, delimited: /^[，,。；;、]/u.test(m[0]) }
  }
}

export function repeatedSearchObject(tail:string,lead:string) {
  // “再搜一遍…” repeats the action. The same syllables can begin a
  // title (“一遍过…”) or be quoted/assigned data. Match the whole verb
  // and remove only one modifier, before unwrapping any explicit text.
  if (/(?:再|重新)(?:帮我|给我|替我)?(?:搜(?:索)?|查找|检索)$/u.test(lead) &&
      /^一遍(?!遍|过|就|又|能|不|再|[的地])[，,:：]?[\p{L}\d“「"‘《'][^。！!?？]+/u.test(tail))
    return tail.slice(2)
  return tail
}
// Consume at most one spoken modifier after a search verb. A single
// 下 needs an explicit boundary, otherwise it can begin 下载 or 下周.
// Never run this again on the literal or inside a matched quote.
export function searchTail(tail: string, lead='') {
  const repeated=repeatedSearchObject(tail,lead)
  if(repeated!==tail)return repeated
  return tail.replace(/^(?:一下子?|下(?=$|[，,。:：「“《‘"']|(?:标题|名称|名字|文件名)?(?:带|含|包含).+的))/u, '')
}

// A sentence particle after a search verb is outside the keyword.
// Preserve short names and lexical endings. Do not apply this to a
// literal assignment, a quoted value or a counted string.
export const searchWordEnding = /(?:[贴酒网水清餐书氧奶茶]|咖啡|音乐|休闲)吧$|(?:花|借|还)呗$/u
// Only an explicit lookup with the complete, unquoted spoken term at
// the end can restore 呗. A literal assignment or a different spelling
// is never a match. Use the same check when validating a task pair.
export function spokenListLiteral(raw:string, parsed:string){
  const text=raw.trim().replace(/[。！!]+$/u,'')
  if(!/^\p{Script=Han}{2,15}$/u.test(parsed)||!text.endsWith(parsed+'呗'))return parsed
  const lead=text.slice(0,-parsed.length-1)
  return /(?:搜(?:索)?|查找|检索)(?:一下)?$/u.test(lead)?parsed+'呗':parsed
}

export function spokenSearchEnd(value: string) {
  return !searchWordEnding.test(value) && /^[\p{L}\d_.-]{2,60}[呗吧]$/u.test(value) ? value.slice(0,-1) : value
}

// The object following 搜 or 查找 can include the list location. Keep
// assignments and quoted text verbatim, including a literal “列表里的…”.
export function lookupObject(text: string) {
  const object = text.replace(/^(?:这个|当前(?:的)?)?列表(?:里面?|中|内)的/u, '')
  return /^(?:“[^“”]+”|「[^「」]+」|"[^"]+")$/u.test(object) ? object.slice(1, -1) : object
}

// A trailing inspection is not dictation. Accept a search predicate only
// when its boundaries are closed. Never use homophones to invent a keyword.
export function searchLiteral(raw: string) {
  const text = raw.replace(/^[，,。；;、]+/u, '').replace(trailing, '')
  const start =
    /^(?:(?:帮我|给我|请你?|再|然后|接着|顺便|就|只|先|来|去|在(?:列表|页面)(?:里|中)?)*)(?:按(?:照)?(?:文件名|名称|名字|标题))?(?:搜索|查找|搜搜|搜一搜|搜)/u.exec(
      text,
    )
  if (!start) return
  const body = searchTail(text.slice(start[0].length),start[0]).replace(/^[，,。:：]/u, '')
  const explicit = /^(?:[“「‘"'])(.{1,60})(?:[”」’"'])$/u.exec(body)
  if (resultComplement.test(body)) return
  const containment =
    /^(?:(?:名字|名称|标题|文件名)(?:里|中|上|里面)?)?(?:含有?|包含|带(?:着|有)?|有)(.+?)的(?:那[些几]|这[些几])?(?:项目|条目|(?:定时)?任务|文件|插件|技能|应用|结果)?(?:给我|就好|就行)?$/u.exec(
      body,
    )
  const term = (explicit?.[1] ?? containment?.[1] ?? lookupObject(body)).replace(/^[“「‘"']([^“”「」‘’"']+)[”」’"']$/u, '$1')
  if (
    !term ||
    term.length > 60 ||
    /[“”「」‘’"'\p{C}<>]|搜索|清空|并且|然后|再搜|核对|确认|看一下|看看|哪[个些]|状态|总数|几[个条项份]|说一下|暂停一下|修改|切[到回]|切换|打开|关闭|别再|帮我|说的|或[者是]|不要|不对|等一下|密码|验证码|然后/u.test(
      term,
    )
  )
    return
  if (!explicit && /[，,。？！!?；;、]|怎么|总共|不搜/u.test(term)) return
  return term
}

// Only a *suffix* can be a postcondition. The check is also used by
// speech admission: replace just the verification idiom. Never truncate
// another verb or erase a real withdrawal in either half.
export function reviewPhrase(raw: string) {
  if (raw.length > 155) return
  const parts = splitReadback(raw)
  if (!parts) return
  const { head, report } = parts
  const role =
    /(?:列表|按(?:照)?(?:文件名|名称|名字|标题)搜|筛选|类型|状态|来源|排序|任务|格式|搜索|组件|全局|分类|文件|知识库|插件|技能|页签|面板|侧栏|边栏|工作区|最近使用|卡片|看板|画布|[左右][上下].{0,32}(?:标题|改[成为]|[宽高]))/u
  const explicit =
    /(?:调[到成为]|[宽高]调|调(?=[左右][上下])|筛|搜|清空|重置|[改设]成|设为|改为|排序|换到|切[换回到]|收起|展开|打开|关闭|换成|只[看留])/u
  if (
    !role.test(head) ||
    !explicit.test(head) ||
    /假设|比如|如果|假如|要不要|怎么|是否|应该|不|别(?!的)|还是|不要|撤回|会不会|听说|原来|建议|只读|只问|只查|只确认|只想知道|不动|说过|口误|让你|隐私|密码|付[款费]|转账|删除|授权|发送|确认|提交|验证码|先停|算了|取消|[他她你我]说|应该|你觉得|你想/u.test(
      head,
    )
  )
    return
  // Only a closed expression of correctness (not “不对” on its own).
  const normalized = report.replace(/^设置对[不部](?=[啊呀呢吧]?[?？。.!！]?$)/u, '核对设置是否正确').replace(/(?<!不)对不对(?=[啊呀呢吧]?[?？。.!！]?$)/u, '正确吗')
  if (
    /只读|只问|只查|只想知道|不对|不(?!是|准|正|[?？吧。]|$)|怎[么样]|说|建议|错了|如果|算了|撤回|取消|[别停]一下|验证码|密[钥码]|隐私|发送|转账|付款|授权|提交|删除|支付/u.test(
      normalized.replace(/是不是/gu, '是'),
    )
  )
    return
  if (
    !/重叠|遮挡|状态|条目|名称|标题|尺寸|大小|[宽高]|是不是|选中|打开|展开|收起|正确|对了|没问题|变了|几[个条项份]|总数|数量|多少|情况|筛选|条件|文件|任务|结果|选了|显示|准不准/u.test(
      normalized,
    )
  )
    return
  return { head, report, checked: head + '，' + normalized }
}
