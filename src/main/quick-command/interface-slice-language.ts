import { spokenOrdinal } from '../../shared/command-navigation'
import { withdrawnRequest } from '../../shared/spoken-navigation'

export type RowScope =
  | { kind: 'indices'; side: 'first' | 'last'; count: number }
  | { kind: 'name'; match: 'starts' | 'ends' | 'contains'; literal: string; count?: number }
  | { kind: 'current'; count:number }
  | { kind: 'previous'; count?: number }

const previous =
  /^(?:那|就|再|在|从|看下|看看|帮我|请|你|对了|嗯|啊|那么|所以|按){0,5}(?:刚才|刚刚|上次|上一句)(?:你|报|读|念|提|过|到|出|了|给我|的|提到|列出){0,8}(?:那|这)?[,。]?([一二三四五六两1-6])?(?:几个?|些|条|项|个|一批|一组|一拨)(?:个|条|项)?(?:插件|技能|任务|应用|条目|结果)?(?:的|当中|里[面头边]?|中|之中|，|,|。)*/u
const ordinal =
  /(?:最)?(前|后|开头|头|最后)(?:面|边|头|排)?[,.。]?(?:的|那|这)?([1-9]\d?|[一二两三四五六七八九十]{1,3})(?:个|项|条)(?:(?:定时)?任务|插件|技能|应用|结果|条目)?(?:当中|里[边面头]?|中|之中|以内|之内)(?:的)?/u
const predicate =
  /(?:名称|名字|标题)[,。]?(?:(?:里[头面边]?|中|当中|上)[,。]?)?(?:是)?(?:有|带着|带有?|包含|含有?|以|用)[,。]?(?:[“「'‘"]([^”」'’"]{1,32})[”」'’"]|([\p{Script=Han}\da-zA-Z]{1,24}?))(?:(?:这|那)?(?:一|两|二|三|四|五|六|几|[1-6])?(?:个字|个词|俩字|字样))?(开头|结尾|打头|起头|收尾)?的(?:这|那)?(?:[一二三四五六两1-6几]?[项条个]|些)?(?:(?:定时)?任务|插件|技能|应用|条目|结果)?(?:里[面头边]?|中|之中|当中)?/u
const read =
  /[?？吗呢]|多少|几[项条个类]|有哪|哪[一几个些条项种]|数[一数下]|有没有|叫什么|是谁|啥|什么|列出|念|告诉|报[个一下给]|读出|比[重例较]|占比|差多少|各自|分别|是不是|是否|还是/u
const unsafe =
  /转述|下令|说过|[你他她我]说|当时|刚才说|上次说|假如|有人|说的|如果|怎么做|教我|算了|等等|不对|取消|不想|不许|不要|(?<![分特识区级差])别(?!的)|停一下|打开(?!的|了没)|关闭(?!的)|删|执行|修改|改[成掉为]|改名|设置|启用一下|暂停一下|先把|编辑|点击|点[一开]|添加|开启一下|清除|重置|清空|搜(?!索结果)|查找|切[换回到]|换[到成]|筛选(?!结果|条件)|筛一?下|筛出|过滤出|只[看留要]|只显示|给我开|发[送给到]|支付|授权|密码|密钥|私钥|验证码|上传|付款|操作|创建|复制|写入|填入|粘贴|转账|外部|微信|看板|幻灯|表格|单元格|文稿|画布|知识库|浏览器|文件|侧栏|面板|页签|主题/u

// “Which entries have … in their name?” has the same population as
// “entries containing …, which ones?”. Keep the entire tail as data.
// If a qualifier cannot be resolved, a generic list answer would lie.
const trailingName = /(?:哪(?:些|几[条个项]?|[一]?[个条项])|多少[条个项]?|几[条个项]|有没有)(?:(?:定时)?任务|插件|技能|应用|结果|条目)?(?:的)?[,。]?(?=(?:名字|名称|标题)(?:[,。]?(?:里[头面边]?|中|当中|上))?[,。]?(?:是|没|不)?(?:有|带|包含|含|以|用))/u

export function hasTrailingName(raw:string){
  const s=raw.normalize('NFKC').replace(/\s+/gu,'')
  return s.length<=148 && !unsafe.test(s) && trailingName.test(s)
}

function trailingScope(text:string, m:RegExpExecArray) {
  const start=m.index+m[0].length
  const question=text.slice(0,start)
  // No implicit intersection with a numbered or a previously reported subset.
  if(previous.test(question)||ordinal.test(question)||/这[一二三四五六七八九十两\d]+[条个项]|排除|不算|除去|之外|以外|除了|全局|组件|完成|暂停|开启|启用|停用|第|最后|最前|倒数|刚才|上次/u.test(question))return
  const tail=text.slice(start).replace(/[吗啊呀呢吧嘛哦啦]?[?!.。！]*$/u,'')
  const source=tail.endsWith('的')?tail:tail+'的'
  const title=predicate.exec(source)
  if(!title||title[0]!==source)return
  const literal=title[1]??title[2]!
  if(!title[1]&&/以及|或者|还是|同时|还有|并且|中间|除了|分别|多少|几个|哪些|这个|那个|怎么|什么|(?<!^)[或和跟]|的|头为|结尾为|[个俩]字|字样/u.test(literal))return
  const width=source.slice(title[0].indexOf(literal)+literal.length).match(/([一二两三四五六1-6])个字/u)
  if(width&&spokenOrdinal(width[1]!)!==[...literal].length)return
  if(/^(?:名称|名字|标题)(?:里[面头边]?|中|当中|上)?(?:是)?(?:以|用)/u.test(source)&&!title[3])return
  return nameSlice(title,question)
}

function nameSlice(title:RegExpExecArray,question:string,expected?:number):{scope:RowScope;question:string}{
  const literal=title[1]??title[2]!
  const match=title[3]?(/结尾|收尾/u.test(title[3])?'ends':'starts'):'contains'
  return {scope:{kind:'name',match,literal,...(expected!==undefined?{count:expected}:{})},question}
}

// A slice only licenses a question about the visible rows. It cannot be
// translated into a filter, a text entry, a switch or a document action.
export function rowSlice(raw: string): { scope: RowScope; question: string } | undefined {
  if (raw.length > 148) return
  // Only repair sounds in bounded *grammar* positions, never edit a
  // quoted title, a value following the predicate, or the actual transcript.
  let expected: number | undefined
  const text = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    // A stated size is a check on the named subset, not a substitute
    // for finding its members on the current screen.
    .replace(
      /^(?:现在|当前|这会儿|再|帮我|请你?|看[看下]|确认一下|列表里|结果里|问下|查一下|就){0,6}[这那]([一二两三四五六七八九十俩1-9][一二三四五六七八九十0-9]?)[条个项][,，。]?(?=(?:名称|名字|标题)?(?:里|中)?(?:带|包含|含有|以|用).{1,36}的(?:定时任务|任务|技能|插件|应用|条目|结果))/u,
      (_all, n, _offset, full) => {
        expected = spokenOrdinal(n.replace('俩', '两')) ?? 0
        return /^(?:标题|名称|名字)/u.test(full.slice(_all.length)) ? '' : '名称'
      },
    )
    .replace(
      /^((?:请你?|帮我|给我|想知道|读出|看看|查下|查一下|念一下|说一下|列出|数数|那|再){0,4})(?=(?:带|包含|含有).{1,24}的(?:定时任务|任务|技能|插件|应用|条目|结果))/u,
      '$1名称',
    )
    .replace(/^([^“「'‘"]*?(?:名字|标题|名称))[李离](?=(?:带|含|包含|有|以))/u, '$1里')
    .replace(/^([^“「'‘"]*?(?:名字|标题|名称))适宜(?=.{1,24}(?:打头|开头|结尾|收尾)的)/u, '$1是以')
    .replace(/^((?:刚才|刚刚|上一句)(?:这|那)?[一二三四五六两1-6几])箱(?=里|中|当中)/u, '$1项')
    .replace(
      /^((?:最)?(?:开头|头|前|后)(?:面|边)?(?:那|这)?[一二三四五六两1-6几][条个项])离(?=未|没|启用|开|关|有)/u,
      '$1里',
    )
  if (!read.test(text) || unsafe.test(text) || withdrawnRequest(text)) return
  const tail=trailingName.exec(text)
  if(tail)return trailingScope(text,tail)
  // A bare cardinal ("these three") is a claim about the visible
  // population. Do not silently answer about a larger list. Keep named,
  // ordinal, and explicit previous-result references on their own paths.
  const current =
    /^(?:现在|当前|这里|这会儿|再|帮我|请你?|看[看下]|确认一下|列表里|结果里|问下|查一下|就){0,6}[这那]([一二两三四五六七八九十1-9][一二三四五六七八九十0-9]?)[条项个]((?:(?:定时)?任务|插件|应用|技能|条目|结果)?(?:中|里|里面|当中|之中)?[,，。]?(?:看看|请问|确认下|查下|再)?(?:还|一共|总共)?(?:有(?:哪|多少|几[个条项])|多少|几[个条项]|哪[个些几]|有?没(?:有)?(?:做完|完成|启用|暂停)|未(?:完成|暂停|启用)).*)$/u.exec(
      text,
    )
  if (current && !predicate.test(text) && !ordinal.test(text)) {
    const count = spokenOrdinal(current[1]!)
    if (count) return { scope: { kind: 'current', count }, question: current[2]! }
  }
  const prior = previous.exec(text)
  const span = ordinal.exec(text)
  const title = predicate.exec(text)
  if (Number(!!prior) + Number(!!span) + Number(!!title) !== 1) return
  if (prior) {
    if (!/刚才|刚刚|上一句/u.test(prior[0])) return
    return {
      scope: {
        kind: 'previous',
        count: prior[1] ? spokenOrdinal(prior[1]) : /(?:那|这)(?:条|项|个)/u.test(prior[0]) ? 1 : undefined,
      },
      question: text.slice(prior[0].length),
    }
  }
  const m = span ?? title!
  const leading = text.slice(0, m.index)
  // A condition on the list *before* its first N entries would give a
  // different population. Never silently reverse those operations.
  if (
    /全局|组件|开启|暂停|完成|启用|关闭|停用|开着|关着|第[一二三四五六\d]|倒数|未|后来|未来|小时|天|日期/u.test(leading)
  )
    return
  const question = leading + text.slice(m.index + m[0].length)
  if (
    ordinal.test(question) ||
    predicate.test(question) ||
    /除去|以外|含有|不含|排除|之外|除外|不算|前后|没有算|也算上/u.test(question)
  )
    return
  if (span) {
    const count = spokenOrdinal(span[2]!)
    if (!count) return
    return { scope: { kind: 'indices', side: span[1]!.includes('后') ? 'last' : 'first', count }, question }
  }
  const literal = title![1] ?? title![2]!
  if (!literal || /以及|或者|还有|包含|开头|结尾|帮我|然后|当中|[，,。?？]|这个|那个|哪些|几个/u.test(literal)) return
  return nameSlice(title!,question,expected)
}

export function pendingRowSlice(raw: string) {
  const text = raw.replace(/[\s，,。]/gu, '')
  return (
    text.length < 48 &&
    !unsafe.test(text) &&
    !withdrawnRequest(text) &&
    /^(?:那|就|再|在|从|看下|看看|帮我|请|你|对了|嗯|啊|那么|所以){0,5}(?:刚才|刚刚|上一句)(?:你|报|读|念|提|过|到|出|了|给我|的|提到|列出){0,8}(?:(?:那|这)?[一二三四五六两1-6几]?(?:项|条|个|些)?(?:任务|插件|技能|应用|结果|条目)?(?:里面?|中|之中|当中|里头)?(?:有|哪|几|都|还|是|它们|分别|的|各自|启用|完成|暂停|全局|组件|状态|类型|什么|开关){0,6})?$/u.test(
      text,
    )
  )
}
