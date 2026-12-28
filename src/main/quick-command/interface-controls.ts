import {
  interfaceFields,
  safeInterfaceQuery,
  type InterfaceChange,
  type InterfaceSnapshot,
} from '../../shared/command-interface'
import { formCandidate, viewForm } from './interface-form'
import { assignedFields, assignmentCandidate } from './interface-assignment'
import { safeViewReport, searchLiteral, splitReadback } from './interface-clauses'
import { sameLabel } from './interface-speech'
import { relatedLabel } from './interface-rows'
import { adjacentLabel } from './interface-sounds'

// A first-party control can be named by its caption, a role ("分类") and
// a follow-up question. Resolve these separately. Do not feed a subsequent
// question back into the planner for the page that is about to be replaced.
const compact = (text: string) => text.normalize('NFKC').replace(/\s+/gu, '')
const lead =
  /^(?:嗯|哎|唉|那|请你?|麻烦你?|再|先|就|现在|把|给我|帮我|替我|你|我想|直接|当前|这里的|这个|到|在|用){0,6}/u
const particles = /(?:就行|即可|一下|吧|呗|啊|哈|啦|哦|呀|[。!，,])+$/u
const nextQuestion =
  /^(?:顺便|然后|再|同时|接着|帮我|告诉|看看|看一下|查看|查|核对|确认|检查|报一下|念|读|里面|这(?:里|个分类|下面)|第|前[一二两三四五六\d]|倒数|末尾|最后|开头|都[有是]|总[共数]|剩|有几|有多少|一共|哪[些几])/u
const reporting =
  /[?？]|名称|名字|多少|数量|几[项个类条]|叫|状态|哪[些几]|读|念|开关|分别|有没有|是否|有哪些|第.{1,4}[项条个]/u
const secondEdit =
  /切[换到回]|换到|改|选择|选中|只[显示看留]|再(?:去|把|来|搜)|清|查找|搜索|筛|跳|启动|打开(?!的)|关[上掉]|关闭(?!的)|(?:停|启|禁)用(?:它|这|那|所有|全部|第)|执行|运行(?:它|这|那|所有|全部|第)|输入|删除|添加|安装|发给|下载|上传|保存|提交|取消|点[开击]|还原|重置|展开|收起/u
const verbs = [
  '进到',
  '进入',
  '跳到',
  '切到',
  '切去',
  '转去',
  '切回到',
  '切回',
  '切换到',
  '换到',
  '换去',
  '转到',
  '换成',
  '调到',
  '选中',
  '选择',
  '换分类到',
  '切换分类到',
  '分类切到',
  '分类换成',
  '分类改为',
  '分类改成',
  '页签切换到',
]
const tabRoles = ['分类', '页签', '标签页', '选项卡', '列表', '栏目', '栏', '分区', '类别', '类']
type Category = {
  value: keyof typeof interfaceFields.category
  report: string
  verb: boolean
  label: boolean
  witnessed?: string
}
const normalized = (text: string) => compact(text).replace(/[。!]/gu, '')
const stripPolite = (text: string) => text.replace(lead, '')
function sound(value: string, word: string) {
  return value.length === word.length && sameLabel(value.toLowerCase(), word.toLowerCase())
}
// Inspect a named row after a tab switch. The suffix is only a reference
// into a fresh snapshot, never an action or a search. Both readings must
// agree verbatim and no term is passed to the application as input.
function inspectReference(text: string) {
  if (
    reporting.test(text) ||
    !safeViewReport(text) ||
    secondEdit.test(text) ||
    /再|然后|并且|接着|的第|前[一二三四五六]|退出|刷新|重启|切回|把|点|所有|全部|排序|扩大|缩小|跳到|保存|启动|提交|登陆|登录|授权|发送|更新|移出|卸载|怎么|要不要|是否/u.test(
      text,
    )
  )
    return
  return /^(?:看看|看下|看一下|查看|核对|检查)([\p{Script=Han}a-zA-Z0-9]{2,20})$/u.exec(text)?.[1]
}
function category(raw: string, withQuery = false): Category | undefined {
  if (
    raw.length > 90 ||
    /不|别(?!的)|吗|呢|要是|听说|刚才|昨天|如果|说过|怎么|能否|应该|考虑|建议|上次|本来|也许|叫我|教我|什么叫/u.test(
      raw,
    )
  )
    return
  const text = stripPolite(normalized(raw))
  for (const verb of verbs) {
    const verbText = text.slice(0, verb.length)
    if (!sound(verbText, verb)) continue
    const subject = text.slice(verb.length).replace(/^(?:插件中心的|当前的|那个|这个|一下|回到|到|分类中的?)/u, '')
    for (const value of Object.keys(interfaceFields.category) as Category['value'][]) {
      const name = interfaceFields.category[value]
      const chunk = subject.slice(0, name.length)
      if (!sound(chunk, name)) continue
      let rest = subject.slice(name.length).replace(/^(?:那个|这个|那一|这一|那|这)/u, '')
      const role = tabRoles.find((w) => sound(rest.slice(0, w.length), w))
      const exactRole = role && rest.startsWith(role)
      if (role) rest = rest.slice(role.length).replace(/^(?:里面|里|中)(?=[，,]|顺便|然后|帮我|看看|查|核对|再|$)/u, '')
      if (!role && /^(?:进|跳)/u.test(verb)) continue
      if (!withQuery && !role && value !== 'mcp' && !verb.includes('分类') && !verb.includes('页签')) continue
      const tail = rest.replace(/^[,，啊呀哈哦呗吧]+/u, '').replace(particles, '')
      // A bare invitation to look carries no request for a second action.
      let report = !withQuery && role && /^(?:继续|先|再)?(?:看[看下]?|瞅[瞅下]?|瞧[瞧下]?)$/u.test(tail) ? '' : tail
      // Once both a tab and its role have been consumed, a readback
      // prefix is never a second command. Preserve every literal after it.
      if (!withQuery && role && /状态|开关|有没有|是否/u.test(report)) {
        const cue = ['核对', '检查', '查看', '看看', '确认', '查'].find((w) => sound(report.slice(0, w.length), w))
        if (cue) report = cue + report.slice(cue.length)
      }
      if (
        report &&
        (!nextQuestion.test(report) ||
          (!reporting.test(report) && !(role && !withQuery && inspectReference(report))) ||
          secondEdit.test(report))
      )
        continue
      const witnessed = exactRole && rest.length ? verbText : undefined
      return { value, report, verb: verbText === verb, label: chunk.toLowerCase() === name.toLowerCase(), witnessed }
    }
  }
}

type Slot = { change: InterfaceChange; report: string; then?: InterfaceChange; listReceipt?: true; verifyNames?: string }

// A query is data. Resolve a bounded widget prefix by sound, then require
// exact agreement on the literal. Never extend a repair through user text.
// Resolve a stated scope as a precondition on the current list. Search
// is the only authorized operation here: never select the scope for them.
function scopedBox(raw: string, view: InterfaceSnapshot, spoken:boolean) {
  const scoped=/^(?:请你?|先|再|就|帮我|麻烦你?|给我|现在){0,4}(?:在|留在|还是在)(.{2,14}?)(?:里面|里|内|中|下|下面)[，,、\s]*(?:用|通过|在)?(?=(?:搜索|检索|查找)[框栏])/u.exec(raw.trim())
  if(!scoped)return queryBox(raw, spoken)
  const label=compact(scoped[1]!).toLowerCase().replace(/(?:的)?(?:分类|目录|页签|选项卡|列表|类别|结果|里面|那一栏)$/u,'')
  const fields=view.surface==='scheduled'?['type','status'] as const:['category'] as const
  const current=fields.some(field=>Object.entries(interfaceFields[field]).some(([id,name])=>
    view.selected?.[field]===id&&(name.toLowerCase()===label||field==='status'&&name+'任务'===label)))
  if(!current)throw Error('当前列表与说的范围不一致，请先选中要查找的分类或任务范围')
  const box=queryBox(raw.trim().slice(scoped[0].length),spoken)
  if(!box)throw Error('请明确搜索框中要查找的文字')
  return {...box,scope:label}
}

// In task and extension lists, a name/keyword constraint is the
// first-party search box. Only translate an explicit field assignment;
// never convert a question, a value, or a status filter into typing.
const keywordField=/^(?:(?:再)?(?:加|添加|增加|叠加)(?:一?个|一?项|一?条)?)?(?:按)?(?:名(?:称|字)的?[,，]?)?(?:(?:搜索)?关键[字词](?:的?(?:筛选|过滤)(?:条件)?)?|(?:名称|名字)(?:的)?(?:筛选|过滤)(?:条件)?)[,，]?(?:就|给我|再)?(?:设(?:置)?[成为]|改[成为]|换成|填入|输入)(?=.)/u

function boxTarget(raw:string) {
  return stripPolite(compact(raw)).replace(/^(?:页面|列表|当前页|这个分类|这页)(?:的|里|上|上面的)?/u, '')
}

// A title in a read is a predicate (rowSlice). An explicit imperative
// may instead set the list search box. The two transcripts must carry
// the same complete keyword, never a homophone or a guessed substring.
function filterByName(raw:string){
  if(raw.length>94||/如果|应该|是否|先别|不用|搜索吗|还是|算了|怎么|帮我想|说过|不对|要不要|然后|以及|再把|同时|顺便|并且|点击|打开|切换|切到|删除|清空|发送|执行/u.test(raw))return
  const m=/^(?:嗯|哎|哦|对了|请你?|现在|麻烦你?|帮我|给我|就|再|在|先|[,，]){0,6}(筛选?一?下|筛选?出|过滤出|只(?:留|看|显示|保留))(?:(?:名字|名称|标题)(?:里|中|里面)?)(?:带有?|含有?|包含|有)[,，]?(?:[“「'‘"]([^”」'’"]{1,32})[”」'’"]|([\p{Script=Han}a-zA-Z0-9_-]{1,24}?))的(内容|结果|条目|(?:定时)?任务|工具|插件|技能|应用)(?:就行|即可|一下|哈|啊|呀|吧|哦|呗)?[。.！!？?]*$/u.exec(compact(raw))
  if(!m)return
  const literal=m[2]??m[3]!
  const quote= /[“「'‘"]([^”」'’"]+)[”」'’"]/u.exec(raw)
  const value=quote?quote[1]!:literal
  if(!safeInterfaceQuery(value)||!value.trim()||/或者|换成|还有|的任务|的内容|修改|状态|类型|启用|禁用|筛选|[?？,，。；;]/u.test(value))return
  // A typed question with no other witness cannot grant write access.
  return { value, role:m[4]!, question:/[？?]/u.test(raw) }
}

function queryBox(raw: string, spoken=false) {
  const text = compact(raw)
  if (text.length > 105 || /[?？]|[。!].+|不|想|如果|哪|说|考虑|什么|应该/u.test(text)) return
  // A continuation can name the visible box again. Keep it out of the
  // generic courtesy grammar so it cannot license a click or an edit.
  const next = /^(?:接着|接下来|然后|劳驾),?(?=(?:请你?|帮我|给我|再){0,2}在?(?:检索|查找|搜索)[框栏](?:里面|里|中|内)?(?:输入|填入|填上|写入|写上|搜索|查找|搜一下|查一下))/u.exec(text)
  const body = next ? text.slice(next[0].length) : text
  if (next && /别|停下|等等|取消|算了|撤销|怎么|是否|吗|呢|再点|再选|还是|或者|接下来/u.test(body)) return
  const target = boxTarget(body).replace(keywordField,'搜索框输入')
  for (const box of ['搜索栏', '搜索框', '查找栏', '查找框', '检索栏', '检索框']) {
    if (!sound(target.slice(0, box.length), box)) continue
    const rest = target.slice(box.length).replace(/^(?:里面|里|中|内|那儿)/u, '')
    for (const verb of [
      '查一下',
      '搜一下',
      '搜下',
      '查下',
      '输入',
      '填入',
      '填上',
      '写入',
      '写上',
      '搜一搜',
      '查找',
      '搜索',
      '查',
      '搜',
      '输',
      '填',
      '写',
    ]) {
      if (!sound(rest.slice(0, verb.length), verb)) continue
      const data = rest
        .slice(verb.length)
        .replace(/[。!]$/u, '')
        .replace(
          /[,，]?(?:过滤|筛选?)(?:一下|下)(?:当前|这页|这些)?(?:列表|内容|结果|条目|项目|任务|插件|技能)?(?:吧|就行|试试)?$/u,
          '',
        )
      // Keep whitespace and Unicode inside a delimited literal. Never
      // treat "filter this list" *inside* the quotes as an instruction.
      const quoted = /[「“《‘"']([^「“《‘"'」”》’]+)[」”》’"']/u.exec(raw)
      const literal = spoken && data.length>=3 && !/(?:哈哈|哦哦|啊啊|吧吧)$/u.test(data)
        ? data.replace(/[，,]?[哈哦啊呗吧]$/u,'') : data
      if (quoted && compact(quoted[0]) !== literal) return
      const value = quoted?.[1] ?? (spoken?literal.replace(/^(.{2,40}?)(?:这个|这组)(?:词|词组|关键[字词]|内容)$/u,'$1'):literal)
      if (
        !safeInterfaceQuery(value) ||
        !value.trim() ||
        /[「“《‘"'」”》’，,。;；、]|然后|顺便|接着|再把|执行|添加|点击|打开|切换|查找|搜索|发送|授权|填入|删除|提交|并且|同时|清空|重置|关闭|切到|不要|再去/u.test(
          value,
        ) ||
        (!quoted &&
          /筛|过滤|多少|几个|有没有|结果|相关|这些|个字|(?:[一二两三四五六七八九俩1-9]字)$|这个词|关键[字词]|就行|一下|[吧呀哦哈]$/u.test(
            value,
          ))
      )
        return
      return { value, box: target.startsWith(box), verb: rest.startsWith(verb),scope:'' }
    }
  }
}

// A directory tab is not a switch on a tool inside it. Check both
// transcripts before any resolver (including the option classifier) can
// reduce a nested request to a successful, but unrelated, tab change.
export function assertDirectoryTarget(view: InterfaceSnapshot, raw: string) {
  const text = compact(raw)
  if (view.surface !== 'integrations' && !/插件中心|管理插件|插件页/u.test(text)) return
  if (
    /(?:开关|开闭|启用状态|启停状态|开关状态)(?:都|给我|直接|先|[，,]){0,4}(?:切换?|打开|关[上掉闭]|调[为成到]|改[为成到]|设[为置成])|(?:切换?|调整?|改|设(?:置)?|变)(?:到|为|成)(?:全[部都]?|都|已|未|暂时)?(?:开|关|启用|禁用)(?:[的着了吧哈呀哦，,。!！]|状态|$)|(?:打开|关闭|切换|点开|关掉|关上|开启)(?:这|那|它|该|这个|那个|.{1,30}的)?开关/u.test(
      text,
    )
  ) throw Error('可以查看工具的启用状态，开关请在插件中心手动更改。当前分类未变')
  // Treat the noun before 到/为 as the field being set. It cannot also
  // supply the value when the actual destination is absent from the view.
  const target = /(?:应用|工具|插件|技能|MCP)(?:的)?(?:分类|页签|选项卡|栏目)(?:切换?|换|更改|改|转)?(?:成|到|为)(.{1,32})/iu.exec(text)
  if (!target) return
  const value = target[1]!.replace(/^(?:这个|那个|这|那)/u, '').toLowerCase()
  if (!Object.values(interfaceFields.category).some((name) => value.startsWith(name.toLowerCase())))
    throw Error('没有找到目标分类。可选分类有' + Object.values(interfaceFields.category).join('、'))
}

export function controlCandidate(text: string, mode?: string) {
  return (
    (mode === 'integrations' && (!!category(text) || !!categorySearch(text))) ||
    (mode === 'scheduled' && !!inclusiveTaskType(text)) ||
    ((mode==='scheduled'||mode==='integrations') && (keywordField.test(boxTarget(text))||!!filterByName(text))) ||
    assignmentCandidate(text, mode) ||
    formCandidate(text, mode)
  )
}

// A tab name, an explicit tab role and the trailing read request can
// independently corroborate a short misheard switch verb. Only the
// device-side witness can be aligned, never the primary action or label.
// No search, row selection, plugin toggle or other write is eligible.
function readbackWitness(primary: Category|undefined, local: string) {
  const literal=category(local)
  if(literal||!primary?.verb||!primary.label||!primary.report||
      !primary.witnessed||!/^[切转换进跳][到回去]$/u.test(primary.witnessed))return literal
  const text=stripPolite(normalized(local)), verb=primary.witnessed, heard=text.slice(0,verb.length)
  if(heard.length!==2||!sound(heard[1]!,verb[1]!)||!adjacentLabel(verb,heard)||/[别不等停说没]/u.test(heard))return
  const other=category(verb+text.slice(verb.length))
  if (!other?.witnessed || !other.label || other.value !== primary.value ||
      !safeViewReport(primary.report) || !safeViewReport(other.report)) return
  // Neither the noun being inspected nor the qualification (first,
  // enabled, etc.) may differ. Never repair a dictated name by sound.
  const subject = inspectReference(primary.report)
  const scope = (s: string) => s.replace(/^(核对|确认|检查)一下/u, '$1下')
    .replace(/里边/u, '里面').replace(/(状态|开关)为$/u, '$1')
  if (subject ? inspectReference(other.report) !== subject :
      (!/多少|几[个条项]|数量|状态|开关/u.test(primary.report) ||
        scope(other.report) !== scope(primary.report))) return
  return {...other,verb:false}
}

function tabAndReport(first: string, local: string | undefined, view: InterfaceSnapshot): Slot | undefined {
  if (view.surface !== 'integrations' || !view.fields.category) return
  const a = category(first),
    b = local ? readbackWitness(a,local) : a
  const rowQuestion = (r: string) =>
    /^(?:核对|检查|查看|看看|确认|查)/u.test(r) &&
    /状态|开关|有没有|是否/u.test(r) &&
    !/(?:多少|几[个条项]|各有|分别有|数量|占比)/u.test(r) &&
    safeViewReport(r)
  const related = a?.report && relatedLabel(a.report)
  const otherLabel = b?.report && relatedLabel(b.report)
  if (related || otherLabel) {
    if (
      !a ||
      !b ||
      related !== otherLabel ||
      !a.verb ||
      !a.label ||
      !b.label ||
      !b.verb ||
      a.value !== b.value ||
      !view.fields.category.includes(a.value)
    )
      throw Error('请核对分类和要查看的名称，未切换分类')
    return { change: { field: 'category', value: a.value }, report: a.report, listReceipt: true }
  }
  const named = a?.report && inspectReference(a.report)
  if (!a || !b || !a.report || !b.report) {
    if (named || (b?.report && inspectReference(b.report))) throw Error('没有确认完整的目标分类和条目，未切换分类')
    return
  }
  if (
    a.verb &&
    a.label &&
    !!a.witnessed &&
    !b.verb &&
    b.label &&
    b.witnessed === a.witnessed &&
    a.value === b.value &&
    view.fields.category.includes(a.value) &&
    /多少|几[项个条]|数量/u.test(a.report) &&
    !/哪些|状态|开关|启用|名字|名称|分别|第|几[种类]|各有|几[个条项]是/u.test(a.report)
  ) {
    return { change: { field: 'category', value: a.value }, report: a.report, listReceipt: true }
  }
  if (!rowQuestion(a.report) || !rowQuestion(b.report)) {
    if (!named && !inspectReference(b.report)) return
    if (!named || named !== inspectReference(b.report)) throw Error('两次识别的条目不同，未切换分类')
  }
  const whole = a.verb || b.verb
  const corroborated =
    a.label &&
    b.label &&
    a.witnessed &&
    b.witnessed &&
    a.witnessed !== b.witnessed &&
    sameLabel(a.witnessed, b.witnessed) &&
    [a.witnessed, b.witnessed].some((v) => /^[切换转]/u.test(v)) &&
    a.witnessed.length === 2 &&
    a.report === b.report
  if (
    a.value !== b.value ||
    !view.fields.category.includes(a.value) ||
    !(a.label || b.label) ||
    !(whole || corroborated)
  )
    throw Error('未能确认目标分类和追问，请重新指定')
  return {
    change: { field: 'category', value: a.value },
    report: named ? '核对' + named + '的状态' : a.report,
    listReceipt: true,
  }
}

export function resolveControl(first: string, local: string | undefined, view: InterfaceSnapshot): Slot | undefined {
  if (view.surface === 'scheduled' || view.surface === 'integrations') {
    const primary = filterByName(first)
    const witness = local ? filterByName(local) : primary
    if (primary || witness) {
      if (
        !primary ||
        !witness ||
        primary.value !== witness.value ||
        primary.role !== witness.role ||
        !view.fields.search ||
        (primary.question && witness.question) ||
        (/任务/u.test(primary.role) && view.surface !== 'scheduled') ||
        (/^(?:技能|插件|应用)$/u.test(primary.role) &&
          !Object.entries(interfaceFields.category).some(
            ([id, name]) => view.selected?.category === id && name === primary.role,
          ))
      )
        throw Error('未确认列表、筛选词或操作意图，已保留原有条件')
      return { change: { field: 'search', value: primary.value }, report: '', verifyNames: primary.value }
    }
  }
  // Once an assignment starts, the field owns the entire utterance.
  // A rejected literal must not fall through to a reset in its suffix.
  if ((view.surface==='scheduled'||view.surface==='integrations') &&
      (keywordField.test(boxTarget(first)) || local && keywordField.test(boxTarget(local)))) {
    const a=queryBox(first,!!local), b=local?queryBox(local,true):a
    if(!view.fields.search || !a || !b || !a.box || !b.box || !a.verb || !b.verb || a.value!==b.value)
      throw Error('未核实完整的名称筛选，已保留原有条件')
    return {change:{field:'search',value:a.value}, report:''}
  }
  const tabRead = tabAndReport(first, local, view)
  if (tabRead) return tabRead
  if (view.surface === 'scheduled' || view.surface === 'integrations') {
    const form = viewForm(first, local, view.surface)
    if (form) {
      const changes = form.cells.map(({ field, id }) => {
        if ((field !== 'type' && field !== 'status' && field !== 'category') || !view.fields[field]?.includes(id))
          throw Error('当前页面没有这个筛选选项')
        return { field, value: id } as InterfaceChange
      })
      return { change: changes[0]!, then: changes[1], report: form.report, listReceipt: true }
    }
    const primary = scopedReset(first),
      secondary = local ? scopedReset(local) : primary
    if (primary || secondary) {
      if (
        !primary ||
        !secondary ||
        JSON.stringify(primary) !== JSON.stringify(secondary) ||
        primary.field === primary.reset.field ||
        view.selected?.[primary.field] !== primary.value
      )
        throw Error((view.facts.filters ?? '未确认当前范围') + '。与要求保留的范围不符，未调整筛选')
      return { change: primary.reset, report: '当前筛选条件' }
    }
  }
  if (view.surface === 'scheduled') {
    const fields = assignedFields(first, local, view)
    if (fields) return fields
    const a = inclusiveTaskType(first),
      b = local ? inclusiveTaskType(local) : a
    if (a || b) {
      if (!a || !b || a.type !== b.type || a.state !== b.state || !(a.exact || b.exact) || a.list !== b.list)
        throw Error('未确认要保留的任务类型及状态范围')
      return {
        change: { field: 'type', value: a.type },
        then: { field: 'status', value: 'all' },
        report: a.list ? '列出名字' : '',
      }
    }
  }
  if (view.surface === 'integrations' && view.fields.category) {
    // Resolve the entire sequence before touching the selected tab. Do
    // not let a partial match fall back to a tab change or a broad clear.
    const query = categorySearch(first, true),
      witness = local ? categorySearch(local, true) : query
    if (query || witness) {
      if (
        !query ||
        !witness ||
        query.value !== witness.value ||
        query.term !== witness.term ||
        !(query.label || witness.label) ||
        !(
          query.verb ||
          witness.verb ||
          (local &&
            query.reinforced &&
            witness.reinforced &&
            query.firstWord !== witness.firstWord &&
            sameLabel(query.firstWord, witness.firstWord) &&
            query.firstWord[1] === witness.firstWord[1])
        ) ||
        !view.fields.category.includes(query.value) ||
        !view.fields.search ||
        !safeInterfaceQuery(query.term) ||
        !!query.report !== !!witness.report ||
        (!local && !(query.verb && query.label))
      )
        throw Error('未确认分类、搜索词或核对范围，未切换页面')
      return {
        change: { field: 'category', value: query.value },
        then: { field: 'search', value: query.term },
        report: query.report,
        listReceipt: true,
      }
    }
    const a = category(first),
      b = local ? category(local) : a
    if (a && b) {
      if (a.value !== b.value || !(a.verb || b.verb) || !(a.label || b.label) || !!a.report !== !!b.report)
        throw Error('未能确认目标分类和追问，请重新指定')
      if (!view.fields.category.includes(a.value)) throw Error('当前列表没有这个分类')
      return { change: { field: 'category', value: a.value }, report: a.report }
    }
  }
  if (!view.fields.search || !['integrations', 'scheduled'].includes(view.surface)) return
  const a = scopedBox(first,view,!!local),
    b = local ? scopedBox(local,view,true) : a
  if (a || b) {
    // A homophone in both verb readings needs a literal on-screen
    // witness. It can never authorize a free-text replacement.
    if (
      !a ||
      !b ||
      a.value !== b.value || a.scope !== b.scope ||
      !(a.box || b.box) ||
      !(a.verb || b.verb || (local && view.groups?.results?.names.filter((name) => name === a.value).length === 1))
    )
      throw Error('未能核对搜索框和关键词，请再说一次')
    return { change: { field: 'search', value: a.value }, report: '' }
  }
}

// Treat “remain in …” as a precondition, never as an instruction to
// silently select a different group to make the request appear to work.
function scopedReset(raw: string) {
  const s = stripPolite(normalized(raw)).replace(/[,，、]/gu, '')
  const split = /^(.{2,40}?)(?:仍然|继续|还是|依然|保持|留在|还在|仍在)(?:在|看|是|显示)?(.{2,32})$/u.exec(s)
  if (!split) return
  const [, , scope] = split
  const change =
    /^(?:我|现在|刚才|刚刚|刚|之前|的|加|家|设|选|上|好|最后|原来|只|就|这一项|那个|任务){0,10}(搜索|检索|查找|关键字|关键词|状态|类型)(?:框|栏|词|条件|筛选|限制)?(?:给我|给|都|就)?(?:去掉|清掉|清除|清空|移除|撤掉|撤了|重置|拿掉)(?:就好|就行|即可|恢复成?全部(?:类型|状态)?的?)?$/u.exec(
      split[1]!,
    )
  if (!change) return
  const keep = scope!
    .replace(/(?:吧|哈|呀|啊|呢|哦|嘛|啦|[?？])+$/u, '')
    .replace(
      /(?:然后|顺便|并且|再)?(?:告诉我|报一下|念一下|看看)(?:现在|目前|当前)?的?(?:选中|选择|选的|正在用的|所在)?(?:的)?(?:分类|类型|状态|筛选条件|条件)$/u,
      '',
    )
  for (const field of ['category', 'status', 'type'] as const) {
    const left = change[1] === '状态' ? 'status' : change[1] === '类型' ? 'type' : 'search'
    for (const [value, name] of Object.entries(interfaceFields[field])) {
      const stem = keep.replace(/(?:这个|那个|这|那)?(?:分类|类别|下面|这个范围|那一栏|里面|里|页签|状态)$/u, '')
      if (stem.toLowerCase() !== name.toLowerCase() && !(field === 'status' && stem === name + '任务')) continue
      const reset: InterfaceChange = left === 'search' ? { field: 'search', value: '' } : { field: left, value: 'all' }
      return { field, value, reset }
    }
  }
}

// A positive and its matching negative explicitly joined by “都” cover
// the entire state dimension. A lone negative is not a supported filter.
function inclusiveTaskType(raw: string) {
  const body = stripPolite(normalized(raw))
    .replace(/[,，、]/gu, '')
    .replace(particles, '')
  const match =
    /^(?:(?:任务)?范围(?:缩小?|划|限制|限定|收窄|调整)(?:在|到|为|成)|仅显示|只看|只留|只显示|只保留)(全局|组件)(?:那|这|的)?(?:一?类|任务|类型)?的?(\p{Script=Han}{2})(?:了)?的(?:还有|和|以及|跟)?(?:还?没(?:有)?|未)(\p{Script=Han}{2})(?:了)?的(?:任务)?(?:全|都|一并|一块|一起)(?:要|给我|要给我|帮我)?(显示|列出(?:来)?|保留|留着|看|有|要)$/u.exec(
      body,
    )
  if (!match) return
  const type: 'global' | 'component' = match[1] === '全局' ? 'global' : 'component'
  // A complementary pair has four syllables. Require a literal pair
  // in at least one transcript. The other must confirm one whole label
  // and at least one syllable of the other, never a different status.
  const states = ['完成', '办完', '做完', '结束', '开启', '暂停', '运行']
  const positive = match[2]!,
    negative = match[3]!
  const state = states.find((value) => sameLabel(value, positive) || sameLabel(value, negative))
  if (!state) return
  for (const part of [positive, negative]) {
    if (sameLabel(part, state)) continue
    if (states.some((other) => sameLabel(part, other)) || /[禁停否别无除不未没勿]/u.test(part)) return
    if (!sameLabel(part[0]!, state[0]!) && !sameLabel(part[1]!, state[1]!)) return
  }
  return { type, state, exact: positive === state && negative === state, list: match[4]!.startsWith('列') }
}

// On this page the tabs own independent lists. Replacing the query also
// clears the old one. A single final value avoids a transient empty filter.
function categorySearch(raw: string, strict = false) {
  if (raw.length > 135) return
  const check = splitReadback(raw)
  const head = compact(check?.head ?? raw).replace(/[。!]/gu, '')
  const marker = /(?:先|再|然后|接着)?(?:清[除空掉]|去掉|抹掉|不搜|搜|查找)/u.exec(head)
  if (!marker || !marker.index) return
  const target = category(head.slice(0, marker.index).replace(/[，,]+$/u, ''), true)
  if (!target || target.report) return
  let query = head.slice(marker.index)
  const noQuery = /^(?:先)?不搜(?:索)?(?:了)?$/u.test(query)
  if (noQuery && !check) return
  // When two short “搜” syllables join, one can belong to the preceding
  // reset. Preserve the search verb and never trim the actual value.
  query = query.replace(
    /^(?:先)?(?:清[除空掉]|去掉|抹掉)(?:原[先来]的?)?(?:(?:搜索框|搜索词|关键词|搜索|搜)(?=[，,]*(?:然后|接着|再)?(?:搜|查找)))?[，,]*/u,
    '',
  )
  const term = noQuery ? '' : searchLiteral(query)
  if (
    term === undefined ||
    (!check && /看.{0,25}(?:状态|条目|总数)|关掉|打开|启用|启动|关闭|再把|算了|稍等/u.test(query)) ||
    /[?？]|吗$|是不是|对不对/u.test(query)
  ) {
    if (strict && (check || /清[除空掉]|不搜|[,，]看|看.{0,25}(?:状态|条目|总数)/u.test(query)))
      throw Error('请分开说明搜索内容和要检查的项目')
    return
  }
  // A reset immediately followed by a literal replacement is a second
  // independent imperative. Both transcripts must retain the exact tab
  // label, direction and literal. Bare phonetic tab names never suffice.
  const prefix = stripPolite(head).slice(0, 2)
  const reinforced =
    !!check &&
    !!term &&
    target.label &&
    /^(?:\p{Script=Han})(?:回|到)$/u.test(prefix) &&
    /(?:清空|清除|清掉)(?:搜索?|搜索框|搜索词)?[，,]*(?:再|然后)?搜/u.test(head)
  return { ...target, term, report: check?.report ?? '', reinforced, firstWord: prefix }
}
