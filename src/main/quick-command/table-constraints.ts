import { officeQuantity } from './office-numbers'
import { spokenOrdinal } from '../../shared/command-navigation'
import { enclosed, onlyCourtesy } from './spoken-literal'
import { searchWordEnding } from './interface-clauses'

export type Limit = { op: 'lt' | 'le' | 'gt' | 'ge' | 'eq'; value: number }
export type Test = { field: string; limit: Limit }
export type MatrixQuery =
  | { kind: 'match'; category: string; conditions: Test[]; count: boolean }
  | { kind: 'countedSum'; target: string; category: string; size: number }
  | { kind:'lookup'; label:string; axis:'行'|'列'; question:string }
  | { kind:'which'; subject:string; extreme:'max'|'min' }
  | { kind:'whichMatch'; conditions:Test[] }

const relation =
  /^(不少于|不低于|至少|大于等于|不小于|达到|不超(?:过)?|不高于|最多|不多于|不大于|小于等于|超过?|大于|高于|多于|低于|小于|少于|不足|等于)([负零一二三四五六七八九十两百千点\d.-]{1,17})$/u
const comparison = new RegExp('^(.{1,40}?)(' + relation.source.slice(1, -1) + ')$', 'u')
export function numberLimit(raw: string): Limit | undefined {
  const m = relation.exec(raw)
  if (!m) return
  const word = m[1]!
  const op = /^(?:不少于|不低于|至少|大于等于|不小于|达到)$/u.test(word)
    ? 'ge'
    : /^(?:不(?:超|高于|多于|大于)|最多|小于等于)/u.test(word)
      ? 'le'
      : /^(?:超|大于|高于|多于)/u.test(word)
        ? 'gt'
        : word === '等于'
          ? 'eq'
          : 'lt'
  const value = officeQuantity(m[2]!)
  if (value !== undefined) return { op, value }
}
export function satisfies(x: number, b: Limit) {
  switch (b.op) {
    case 'gt':
      return x > b.value
    case 'lt':
      return x < b.value
    case 'ge':
      return x >= b.value
    case 'le':
      return x <= b.value
    case 'eq':
      return x === b.value
  }
}

const unsafe =
  /然后|再把|保留|新增|撤回|放弃|改[成为]|删|替换|写入|点击|执行|打开|生成|发送|如果|取消|别|选择|否定|公式|修改|加载|列宽|粘贴|更新|不想|不要|算了|第[一二三四五六七八九\d]+[行列]|所有工作表/u
const term = /^[\p{L}\d·_.-]{1,40}$/u
export function predicates(raw: string) {
  const parts = raw.split(/,?(?:并且|并要求|同时|而且|且|以及|和),?/u)
  if (!parts.length || parts.length > 5) return
  const conditions: Test[] = []
  for (const part of parts) {
    const parsed = comparison.exec(part)
    if (!parsed || !term.test(parsed[1]!)) return
    const limit = numberLimit(parsed[2]!)
    if (!limit) return
    conditions.push({ field: parsed[1]!, limit })
  }
  return conditions
}
export function matrixQuery(raw: string): MatrixQuery | undefined {
  // Streaming punctuation can appear mid-word in an explicit read.
  // Never join a split number, drop a qualifier, or repair an edit.
  const spoken = raw.replace(/(?<=\p{Script=Han})[。?](?=[\p{Script=Han}\d])/gu, '')
  if (unsafe.test(spoken)) return
  const line = spoken
    .replace(/^(?:(?:请你?|麻烦你?|帮我|能不能|替我|给我|先|再|那)){0,5}/u, '')
    .replace(/[啊吧哈呗呀哦?。!]+$/u, '')
  const counted =
    /^(?:合计|汇总|算算?总数|求和|加起来)(?:一下|下)?(?:这|当前这)([一二三四五六七八九十两\d]{1,3})([\p{L}]{1,16})的([\p{L}\d·_]{1,32})$/u.exec(
      line,
    )
  if (counted) {
    const size = spokenOrdinal(counted[1]!)
    if (size) return { kind: 'countedSum', size, category: counted[2]!, target: counted[3]! }
  }
  const total =
    /^(?:算算?|计算|汇总|看|查|核对|统计)(?:一下)?(?:刚才|刚刚|刚|当前|这)?(?:看到?|查到?|列出|读到|显示)?的?([一二三四五六七八九十两\d]{1,3})(?:个|条|家|处|位|名|座|组|项)([\p{L}]{1,15})的([\p{L}\d·_]{1,32}?)(?:的)?(?:总和|合计|总计|加起来)(?:(?:是|有)?多少)?$/u.exec(
      line,
    )
  if (total) {
    const size = spokenOrdinal(total[1]!)
    if (size) return { kind: 'countedSum', size, category: total[2]!, target: total[3]! }
  }
  if (/刚才|之前|上次|刚刚|昨天|今天|选中|筛选|排序|前[一二三四五六七八九\d]/u.test(line)) return
  const body = line.replace(
    /^(?:(?:麻烦|请|帮忙|帮我)?(?:看(?:一?看|一?下)|查(?:一?查|一?下)|确认一?下|核对一?下|告诉我|找找))?(?:当前)?(?:表格?[里中上]面?)?[,，]?/u,
    '',
  )
  const which = /^哪(?:些|几|一|1)([\p{L}\d·_.-]{2,48}?)最([多少高低大小])(?:呢|了)?$/u.exec(body)
  if (which) return { kind: 'which', subject: which[1]!, extreme: /[多高大]/u.test(which[2]!) ? 'max' : 'min' }
  const prefix = /^哪(?:些|几)(.+)$/u.exec(body)
  if (prefix) {
    const conditions = predicates(prefix[1]!)
    if (conditions) return { kind: 'whichMatch', conditions }
  }
  const lookup =
    /^([\p{L}\d·_.-]{1,28}?)[这那](?:一|1)?(行|列),?的?([\p{L}]{1,24}?(?:是多少|多少|是几)[\p{L}]{0,10})$/u.exec(body)
  if (
    lookup &&
    !/计算|合计|比较|平均|总共|合并|相差|百分|之[和差]|[加减乘除]|比[较上]|或者|以及|分别|和|同时|为什么|怎么|不是|调整|格式|共几|多个|应该|是否/u.test(
      lookup[3]!,
    )
  )
    return { kind: 'lookup', label: lookup[1]!, axis: lookup[2] as '行' | '列', question: lookup[3]! }
  // Leave the first character of the field intact (e.g. 查 + 下单金额).
  const match =
    /^(?:查|找|看|列|报|显示|告诉我|列出|找出|看看|查查)(?:一下|一遍)?(.+?)的(?:所有)?([\p{L}\d_.-]{1,20}?)(有哪些|是哪些|有几个|有多少|是哪几个|有几条|共有多少个|名单|名称)?$/u.exec(
      line,
    )
  if (!match) return
  const conditions = predicates(match[1]!)
  if (!conditions) return
  return { kind: 'match', category: match[2]!, count: /有几个|有多少|几条|共有多少/u.test(match[3] ?? ''), conditions }
}

// Speech usually has no quotation marks. Only accept a fully delimited
// old label + axis + literal new label. Disagreements must never be
// delegated to a planner that might silently pick a homophone.
// In “改一下表头，…改成…” the first verb scopes the edit, the
// second binds both literal labels. The scope is never a label itself.
const headerLead = /^((?:请你?|麻烦你?|帮我|给我|替我){0,3}(?:改|修改|换)(?:一下|下)(表头|行名|列名|行标签|列标签))[,，]?/u
// “把库存这列改成每周库存” could also request an aggregation.
// Keep an ambiguous change out of the general planner. A typed request
// (e.g. a format change) is resolved separately before this check.
export function axisChange(text: string) {
  return text.length <= 132 && /[这那](?:一|1)?[行列栏](?:的?(?:名字|名称|表头|[行列](?:名|标签)))?[,，]?(?:现在)?(?:请你?|麻烦你?|帮我|给我|替我)?(?:直接)?(?:改名|重命名|更名|改[成为]|换成|替换成)/u.test(text.replace(/ /gu,''))
}
export const namingAxis = /[这那](?:一|1)?[行列栏](?:的?(?:名字|名称|表头|[行列](?:名|标签))[,，]?(?:现在)?(?:请你?|麻烦你?|帮我|给我|替我)?(?:直接)?(?:改|换|替换|重命名|更名)|(?:直接)?(?:改名|重命名|更名))/u
// “把应收这列换个名字，就叫…” separates the action and the
// literal replacement. A classifier on its own could mean formatting
// or replacing a column's data. Require both a naming noun and a
// second verb, and retain the full surrounding words for agreement.
const separateName=/[这那](?:一|1)?[行列栏],?(?:我想|请你?|帮我|麻烦你?)?(?:改|换)(?:一?个|一下)(?:名字?|名称|[行列]名)/u
function twoPartHeader(words:string) {
  const topic=/^关于(?:这张?|这个|当前)?表格?,?/u.exec(words)?.[0]
  const lead=topic??/^(?:请你?|帮我|替我|麻烦你?|帮忙|赶紧){0,2}[把将](?:(?:这张?|这个|当前)?表格?[里中]的?)?/u.exec(words)?.[0]
  if(!lead)return
  const body=words.slice(lead.length)
  const hit=/^(\p{Script=Han}{2,26}?)([这那](?:一|1)?([行列栏]),?(我想|请你?|帮我|麻烦你?)?(?:改|换)(?:一?个|一下)(名字?|名称|[行列]名)),?(就?叫(?:做)?)(\p{Script=Han}{2,28}?)(就行|就好|[嘛啊哦呀哈呗吧])?[!。]?$/u.exec(body)
  if(!hit)return
  const [,old,qualifier,axis,appeal,role,verb,value,ending='']=hit
  const row=axis==='行'
  if(topic&&!appeal||appeal==='我想'&&!verb!.startsWith('就')||
    row&&role==='列名'||!row&&role==='行名')return
  if(/^(?:表格?[里中]|把|将|请|麻烦|帮忙)|再把|另外|改动|暂缓|等等|就叫|重命名|请问|可不可以|对吧|好不好|合不合适|还是|打算|之后|过会|提议|考虑/u.test(old!+value!))return
  return axisTitle(words,old!,value!,row,lead.replace(/,/gu,''),qualifier!.replace(/,/gu,''),ending)
}
export const attemptedHeader = (text: string) => {
  const words = text.replace(/\s+/gu, '')
  // Near-homophones can flag a failed dictation, never authorize a
  // rename. In particular a new label has no on-sheet spelling to check.
  return /(?:[行列][明铭民鸣]|[这那](?:一|1)?个[列猎]头|的列头).{0,36}(?:改(?:叫|名|成|为)|更名|重命名|换(?:成|为|个名字)|替换)/u.test(words) ||
    headerLead.test(words) || namingAxis.test(words) || separateName.test(words) ||
    /(?:表头|行名|列名|行标签|列标签).{0,32}(?:改叫|改名|换(?:一?个)?(?:名字|名称)|改成|改为|换成)/u.test(words) ||
    /(?:表头|列名|行名|列标签|行标签)(?:麻烦你?|请你?|帮我)?(?:改|重命名|替换|换|叫|变|设置)/u.test(words) ||
    /^(?:请你?|麻烦你?|帮我|给我|替我|先|再|把|将){0,7}(?:这张表的?)?(?:列表头|表头|行名|列名|列标签|行标签).{1,40}?(?:改[成为]|重命名|替换[成为]|换成)/u.test(words)
}
// A column or row classifier is not itself a request to rename anything.
// The user must name the operation or the label itself. Keep the whole
// request in the agreement, including the bound on each side of the name.
export function namedAxis(words: string) {
  if (!axisChange(words)) return
  const lead = /^(?:[啊哎诶哦嘿嗯](?:对[了啦])?,?)?(?:(?:我看(?:着|下|看|一下)(?:这张?|这个)?表格?|看(?:看|下|一下)?(?:这张?|这个)表格?|给个操作),?)?(?:请你?|麻烦你?|帮我|帮忙|给我|替我|快点?|赶紧){0,3}[把将]((?:当前|这张?|这个)?表格?[里中]的?)?/u.exec(words)
  // A polite imperative must still explicitly say "rename". Keep the
  // closing question in wording for both readers to confirm. Never
  // treat a proposed label or a question about a value as an edit.
  const courtesy = lead && /^(?:请你?|麻烦你?|帮我|替我){1,2}[把将]/u.test(lead[0])
    ? /,?(好吗|可以吗)[?。!]?$/u.exec(words) : null
  const core = courtesy ? words.slice(0,courtesy.index) : words
  const match = /^(\p{Script=Han}{2,26}?)([这那](?:一|1)?([行列栏]))(的?(?:名字|名称|表头|[行列](?:名|标签)))?(,?(?:现在)?(?:请你?|麻烦你?|帮我|给我|替我))?(?:直接)?(改名叫|改名为|重命名为|更名为|改成|改为|换成|替换成)(\p{Script=Han}{2,28}?)(就行|就好|[嘛啊哦呀哈呗吧])?[!。]?$/u.exec(core.slice(lead?.[0].length ?? 0))
  if (!match) return
  const [,old,marker,axis,role='',appeal='',verb,value,ending=''] = match
  if(courtesy && (!verb!.includes('名') || ending || appeal || /[!。]$/u.test(core) ||
      /再|以后|之前|然后|还是|听起来|觉得|合不|行不|好不|适合|已经|将来|考虑|怎样|为好|可行|对吧|先别|暂停|稍后|等会|还要|不必|接着|接下来|之后|结束|关闭|关掉|撤销|另存/u.test(old!+value!)))return
  // A postposed address to the listener also licenses a record-first
  // request, but never infer a rename from a classifier alone.
  if (!role && !verb!.includes('名') ||
      !lead && !appeal && !/^的(?:表头|[行列](?:名|标签))$/u.test(role) ||
      !lead && /把|将|请|麻烦|帮忙|给我|应该|希望|建议|确认|是不是|改动|表里|表中/u.test(old!) ||
      axis === '行' && /^的?(?:表头|列)/u.test(role) || axis !== '行' && /^的?行/u.test(role)) return
  return axisTitle(courtesy ? core+courtesy[1] : words,old!,value!,axis==='行',lead?.[0].includes('看')?lead[0].replace(/,/gu,''):lead?.[1]??'',marker!+role+appeal.replace(',',''),ending)
}
function axisTitle(words:string,old:string,value:string,row:boolean,prefix:string,qualifier:string,ending:string) {
  const names = old + value
  if (/[我你他她它这那吗呢没别勿不]|[行列]的|表格|当前|每一|整个|整张|第一|刚才|刚刚|上次|只要|应该|好不好|怎么|谁|什么|如何|看|查|核对|确认|听|等一下|清零|全部|百分|合适|或者|同时|顺便|改|换|算|求和|进行|试试|需要|名字|名称|标签|数据|格式|单元格|可以|能否|可否|想问|想要|打算|建议|是否|意见/u.test(names) ||
      /^[零一二两三四五六七八九十百千万点负]+$/u.test(value) || searchWordEnding.test(value + ending)) return
  const parsed = literalHeader((row ? '行名' : '列名') + old + '改成' + value)
  if (parsed && parsed.target === old && parsed.value === value)
    return { ...parsed, prefix,qualifier,
      wording:words.replace(/,/gu,'').replace(/[!。]$/u,'') }
}

// A column can precede or follow its classifier. Retain all surrounding
// words for agreement and for the live check against longer headings.
// A plain “这列改成” could change the data. Require a naming verb or role.
function columnTitle(words:string) {
  if(!/列|[这那]栏/u.test(words))return
  const command=/(改叫|改名叫|改名为|重命名为|改成|改为|换成)(\p{Script=Han}{2,28}?)(就行|就好|[嘛啊哦呀哈呗吧])?[!。]?$/u.exec(words)
  if(!command)return
  const address=words.slice(0,command.index)
  const naming=/^(?:改叫|改名|重命名)/u.test(command[1]!)
  const head=/^(?:[啊哎诶哦嘿嗯],?)?(?:(?:请你?|麻烦你?|帮我|给我|替我|快点?|赶紧的?),?){0,2}/u.exec(address)![0]
  const body=address.slice(head.length)
  // Each case captures the left boundary, original name and right boundary.
  const explicit=/^([把将给](?:当前|这张?|这个)?表格?[里中]的?[这那](?:一|1)?(?:列|栏|个))(\p{Script=Han}{2,26}?)(的(?:列名|表头))$/u.exec(body) ??
    /^(我看(?:看|下|一下)(?:这张?|这个)?表格?[啊呢]?,?)?(\p{Script=Han}{2,26}?)([这那](?:一|1)?[列栏]的?(?:表头|列名|名字|名称),?(?:麻烦你?给它|请你?给它|帮我把它|给))$/u.exec(body)
  const hit=explicit??(naming&&(
    /^([把将给](?:当前|这张?|这个)?表格?[里中]的?[这那](?:一|1)?[列栏])(\p{Script=Han}{2,26})$/u.exec(body) ??
    /^([把将给](?:当前|这张?|这个)?表格?[里中]的?)?(\p{Script=Han}{2,26}?)([这那](?:一|1)?[列栏])$/u.exec(body)
  ))
  if(!hit || !explicit&&!hit[1]&&!/赶紧|请|帮我|给我|麻烦/u.test(head))return
  if(hit[1]?.startsWith('我看')&&/帮我|请|给我|替我|麻烦/u.test(head))return
  const [,prefix='',old,qualifier='']=hit
  if(/^(?:[把将给]|那个|这个|表里)|帮忙|请|麻烦|刚才|表格|表中|表里|建议|希望|应该|可能|打算|赶紧|列名|表头|原来|之前|的话|暂缓|对吧|补全/u.test(old!+command[2]!))return
  return axisTitle(words,old!,command[2]!,false,(head+prefix).replace(/,/gu,''),qualifier.replace(/,/gu,''),command[3]??'')
}

// Both recognizers must keep the entire frame. The leading role, filler
// after it, and any qualifier following the literal name are used again
// when ruling out a longer or homophonic label on the active sheet.
export function spokenHeader(words:string) {
  const column=columnTitle(words)
  if(column)return column
  if (separateName.test(words)) {
    const pair=twoPartHeader(words)
    if(pair)return pair
  }
  if (!/表头|列头|[行列](?:名|标签)|[行列栏](?:的|改(?:一?个|一下))(?:名字|名称)/u.test(words)) return
  const lead=/^(?:[啊哎诶哦嘿嗯](?:对[了啦]?)?,?)?(?:请你?|麻烦你?|帮我|给我|替我|快点?|赶紧){0,3},?/u.exec(words)![0]
  const body=words.slice(lead.length)
  // A first-person aside can precede a complete rename without 把. Never
  // consume the 我 of 帮我看看, or infer a rename from the aside alone.
  const aside=/^我看看(?:这张?|这个)?表格?呢?,?/u.exec(body)?.[0]??''
  if (aside && /请|麻烦|帮|给|替/u.test(lead)) return
  // An explicit “看着这张表，把…” can locate a rename. Do not
  // swallow the listener's instruction to inspect (帮我看着…).
  const scope=!lead && /^看着(?:这张?|这个)表格?,?[把将]/u.exec(body)
  const edit=aside
    ? aside+(/^[把将]/u.exec(body.slice(aside.length))?.[0]??'')
    : scope ? scope[0]
    : /^((?:我(?:正在|正)?看(?:着|一下|下)(?:这张?|这个)?表格?呢?,?)?[把将](?:(?:当前|这张?|这个)?表格?[里中]的?)?|(?:改|修改|换)(?:一下|下)(?:这张?)?表格?[里中]的?)/u.exec(body)?.[0]??''
  const request=body.slice(edit.length)
  const urgent=/,?((?:现在|马上|立刻)(?:就)?(?:做|执行))[!。]?$/u.exec(request)
  const action=/,?(换(?:一?个)?(?:名字|名称)(?:叫|为)|改名叫|改名为|重命名为|更名为|改叫|改成|改为|换成)(\p{Script=Han}{2,28}?)(就行|就好|[嘛啊哦呀哈呗吧])?[!。]?$/u.exec(urgent ? request.slice(0,urgent.index) : request)
  if (!action || urgent && (!edit || action[3] || /[!。]$/u.test(action[0]))) return
  const [,verb,value,ending='']=action
  const address=request.slice(0,action.index)
  const first=/^((表头|行名|列名|行标签|列标签),?(?:[这那](?:一|1)?个)?)(\p{Script=Han}{2,26}?)([这那](?:一|1)?格)?$/u.exec(address)
  const last=edit?/^(\p{Script=Han}{2,26}?)((?:的|[这那](?:一|1)?个)(表头|列头|列名称?|行名称?|列标签|行标签)|[这那](?:一|1)?([行列栏])(?:的|改(?:一?个|一下))(?:名字|名称))$/u.exec(address):null
  if (Boolean(first)===Boolean(last)) return
  const old=first?first[3]!:last![1]!
  const role=first?first[2]!:(last![3]??last![4]!)
  const qualifier=first?(first[4]??''):last![2]!
  const prefix=lead+edit+(first?.[1]??'')
  // Keep direct, unqualified renames on the literal parser. They may
  // include mixed-language names or meaningful leading demonstratives.
  const hurry=/^(?:把|将)$/u.test(edit) && /(?:赶紧|快点?),?$/u.test(lead)
  if (!hurry && !urgent && first && !qualifier && !edit.includes('表') && !/[这那]/u.test(first[1]!) && !/叫|名字|名称/u.test(verb!)) return
  if (/^(?:把|将|请|麻烦|帮忙|给我|快点?|原来|原本)|询问|暂缓|再说|等等|能不能|请问|讨论|之前|以后|一会|下一步|确认|设为|行不行/u.test(old+value!) ||
      ((!urgent || !first || qualifier) && /计划/u.test(old+value!))) return
  const cue=prefix.replace(/,/gu,'')
  const [canonical]=headerScopes(cue)
  const wording=cue===canonical ? words : words.replace(/^我看下/u,'我看一下')
  return axisTitle(wording,old,value!,role.startsWith('行'),canonical,qualifier,ending)
}

// The pause before 把 can disappear along with the 一 in 我看一下.
// Only the complete self preface is interchangeable. Keep both spellings
// for the live sheet: either could be part of a longer literal heading.
export function headerScopes(scope: string): [string, ...string[]] {
  const match=/^我看一?下((?:这张?|这个)?表格?[把将](?:列名|行名|表头))$/u.exec(scope)
  return match ? ['我看一下'+match[1], '我看下'+match[1]] : [scope]
}
export function introducedHeader(words:string) {
  const lead = headerLead.exec(words)
  if (!lead) return
  const rest = words.slice(lead[0].length).replace(/[。!]$/u,'')
  // 把 / 将 can introduce the named operand after the role. Keep the
  // marker in both readings and in the resolver's boundary check. A
  // longer literal label starting with it must not resolve to a sibling.
  const marker=/^[把将]/u.exec(rest)?.[0]??''
  const body = rest.slice(marker.length)
  if (/^(?:把|将|对于|先|再|不要|请)|看|查|问|检查|确认|试试|如果|说|建议|还有|还是|和|或者|比较|是否|行吗|应该|适合/u.test(body)) return
  // A recognizer may put the pause after the name instead of after
  // “改一下表头”. Prove that the comma is exactly at the verb boundary.
  // Both hearings must retain the full instruction, including the verb.
  const clause = body.replace(/,(?=改成|改为|重命名为|换成|替换成)/u, '')
  const parsed = literalHeader(lead[2]! + clause)
  if (!parsed || !body.startsWith(parsed.target)) return
  if (clause !== body && (lead[0] !== lead[1] || body[parsed.target.length] !== ',')) return
  if (/等一等|等下|等我|此后|晚些|暂缓|先缓|停一停|不急|好了没|了没有?$|还没|先放|先留|先等等|缓一缓/u.test(parsed.value)) return
  return { ...parsed, prefix:lead[1]! + marker, wording:lead[1]! + marker + clause }
}
export function literalHeader(line: string) {
  // Quotation marks are not normally spoken. Parse "表头 A 改成 B"
  // only as a whole label edit. The dispatch layer compares both full
  // readings and the resolver checks the actual orientation and revision.
  const named = /^(?:这张表的?)?(列表头|表头|列名|行名|列标签|行标签)([\p{L}\d·_.-]{2,36}?)(?:改成|改为|重命名为|换成|替换成)(\p{L}[\p{L}\d·_.-]{1,35})$/u.exec(line)
  if (named) {
    const [,role,target,value] = named
    if (/^(?:的|第|叫)|[行列]的?$|限定|保持|另存|备注|添加|删除|放弃|原本|改名|名字|表头|标签|行名|列名|名称|全部|之前|以后|当前|撤销|直接|操作|一下|同时|就好|就行|立刻|现在|谢谢|马上|先停|不[动许用要]|取消|顺便/u.test(target! + value!)) return
    return checkedHeader(target!,value!,role!.startsWith('行') ? 'row' : 'column')
  }
  const parts =
    /^([\p{L}\d·_.-]{2,36}?)(?:这|那)(?:一|1)?(栏|列|行)的(表头|列名|行名|列标签|行标签)(?:改成|改为|换成|替换成)(\p{L}[\p{L}\d·_.-]{1,35})$/u.exec(
      line,
    )
  if (!parts) return
  const axis = parts[2] === '行' ? ('row' as const) : ('column' as const)
  if ((axis === 'row') !== parts[3]!.startsWith('行')) return
  return checkedHeader(parts[1]!,parts[4]!,axis)
}

function checkedHeader(target:string,value:string,axis:'row'|'column') {
  // A direction to defer, check or perform another operation can follow
  // an unquoted name without punctuation. Never append it to the cell.
  if (/先[缓慢停放留等]|稍[后等]|过[会几]|晚点|回头|缓一缓|明天再|还有|然后|跟着|增加|减少|加一[行列]|[升降]序|从[高低大小]到|做[个张一]|弄错|错了|的话|的事|行么|行嘛|对吗|对吧|[么了啦吧呀嘛啊哦]$|(?:[对是]|好吗|可以|行不行|先等|等等|算了|放着|做完|好不好|好像|一下子)$/u.test(value)) return
  if (
    unsafe.test(target + value) ||
    /红色|颜色|色$|字体|加粗|斜体|字号|高亮|对齐|格式|像素|磅$|换行|保留|公式|排序|筛选|缩小|放大|之前|以后|不变|原值|原样|一样|其他|再加|样式|上次|然后|接着|给我|改|换|再|撤|别|勿|不要|执行|原来|刚才|刚刚|叫|还是|重命名|^(?:这个|当前|上面|第[一二三四五六七八九十\d])|一下|[呢吗呀吧呗啊]$/u.test(
      target + value,
    )
  )
    return
  return { kind: 'label' as const, target, value, axis }
}

export function quotedHeader(raw: string) {
  const parts = enclosed(raw)
  if (parts?.length !== 2) return
  const [from, to] = parts
  if (
    !from ||
    !to ||
    !onlyCourtesy(to.after) ||
    !term.test(from.value) ||
    !term.test(to.value) ||
    unsafe.test(from.value + to.value)
  )
    return
  const squash = (s: string) => s.replace(/[\s，,]/gu, '')
  const label =
    /^(?:麻烦你?|帮我|请你?|替我|先|把|将){1,5}(?:这张表的?)?(列表头|列名|表头|行标签|行名|行标题|列标题)的?$/u.exec(
      squash(from.before),
    )
  if (!label || !/^(?:改成|修改为|改为|重命名为|替换为|换成)$/u.test(squash(from.after))) return
  return {
    kind: 'label' as const,
    target: from.value,
    value: to.value,
    axis: label[1]!.startsWith('行') ? ('row' as const) : ('column' as const),
  }
}
