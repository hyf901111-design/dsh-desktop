import { interfaceFields } from '../../shared/command-interface'

// Match a state and a kind in the same clause before expanding any
// shared modifier. “暂停的全局任务和完成的组件任务” has two answers,
// while “全局任务里暂停和完成的” shares one scope.
// The same lifecycle describes a count, a list of names, and a view
// filter. "执行完" is a result, "正在执行" is an ongoing process. Never
// infer a task operation from either predicate.
const states = {
  enabled: /运行(?:中|的|着|和|[啊呀呢吗？?]|$)|在(?:正常)?(?:运转|工作(?!区)|进行|执行|运行|跑)(?!完|结束|完毕)|开着|开启|已开(?=和|及|跟|还有|与|以及|[、,，]|的|中|$)|启用|(?:进行|运转|执行)中|(?:在|处于)工作状态|打开的|生效/u,
  paused: /暂停|已停|停着|搁置|暂(?:时)?(?:中断|中止|停下|停了|停用)|暂缓|被挂起/u,
  completed: /完成|办妥|收工|结[束项]|完结|(?:做|办|处理)好|(?:做|办|干|跑|执行|处理|运行|办理|收尾)完(?:成|毕)?/u
}
// These constraints have no matching controls. Reject the entire filter
// before applying a supported subset or falling back to the page total.
const unsupported=/卡[住死]|故障|异常|失败|出(?:了)?错|报错|过期|逾期|超时|到期|撤销|取消|归档|删除|回收站|已关|已禁用|已停用|已终止|排队|上次|(?:昨|今|明|前|后)天|[上下这本](?:个)?[周月季年]|星期[一二三四五六天日]|周[一二三四五六天日]|[零一二两三四五六七八九十百数几0-9]+(?:个)?(?:点|小时|天|分钟|个月|周|年)(?:以前|之前|之后|后|前|内|之内|里|半|钟)|将要|即将|快要|才[会能]|预计|打算|差点|来得及|之前|之后/u
const types = { global: /全局/u, component: /组件/u }
function excludesFacet(text:string) {
  if(/以外|除外|除了|之外/u.test(text))return true
  const words=text.replace(/有没有|是不是|对不对/gu,'')
  for(const clause of words.split(/[,，、。；;？?]|(?:还有|以及|和|跟|与|对比|相比)/u)){
    const exclusion=/(?:没|未|不(?!同|变|对)|非|排除|除去)(.+)/u.exec(clause)?.[1]
    if(exclusion&&[...Object.values(states),...Object.values(types)].some(pattern=>pattern.test(exclusion)))return true
  }
  return false
}

function matches<K extends string>(patterns: Record<K,RegExp>, text: string) {
  return (Object.keys(patterns) as K[]).filter(key=>patterns[key].test(text))
}

// A failed assignment can still contain a non-default option. Test the
// same vocabulary before a broader fallback can erase both filters.
export function mentionsTaskOption(text:string){
  return matches(states,text).length>0||matches(types,text).length>0
}

export function taskFacets(text:string) {
  if(unsupported.test(text))throw Error('当前列表仅支持任务状态和类型，无法确认其他条件')
  if(excludesFacet(text))throw Error('当前列表不支持反选，请指定要查看的状态或类型')
  // “已暂停运行” is a single status, not a union of paused and running.
  text=text.replace(/(暂停|结束|停止|中断|完成|暂缓)(?:了)?(?:运行|执行)/gu,'$1')
  return {states: matches(states,text), types: matches(types,text)}
}

// Read only. Apply the same mutually exclusive switch predicates to
// individual counts, named groups and shares. Strip negations first.
export function switchGroups(text: string) {
  const both = /(?:启用|起用|开关|开启)(?:的)?(?:情况|状态)|是否启用|启用了没|开没开|各自.{0,4}(?:状态|情况)/u
  const withoutDisabled = text.replace(/(?:未|还?没(?:有)?|不)(?:能用|可用|启用|启动|开(?!始))|禁用|停用|关着|关了|关闭|是关的/gu, '')
  const on = /启用|开着|开启|已开(?!始)|开了|打开|是开的|能用|可用/u.test(withoutDisabled)
  const off = withoutDisabled !== text
  if (both.test(text) || (on && off)) return ['on', 'off']
  return on ? ['on'] : off ? ['off'] : []
}

export function taskGroups(text:string) {
  const all=taskFacets(text)
  if(!all.states.length||!all.types.length)return [...all.states,...all.types]
  const keys=new Set<string>()
  for(const clause of text.split(/[,，、。；;？?]|(?:还有|以及|和|跟|与|对比|相比)/u)){
    const local=taskFacets(clause)
    if(!local.states.length||!local.types.length)continue
    for(const state of local.states)for(const type of local.types)keys.add(state+'.'+type)
  }
  if(all.states.length===1||all.types.length===1){
    for(const state of all.states)for(const type of all.types)keys.add(state+'.'+type)
  }else{
    const pairs=Array.from(keys,key=>key.split('.'))
    if(all.states.some(key=>!pairs.some(([s])=>s===key))||all.types.some(key=>!pairs.some(([,t])=>t===key)))
      throw Error('请分别说明每个任务类型对应的状态')
  }
  return [...keys]
}

export const groupLabels:Record<string,string>={
  ...interfaceFields.status,...interfaceFields.type,on:'已启用',off:'未启用'
}

const labels = Object.entries(interfaceFields.category)

export function categories(text: string) {
  const subject = text.replace(
    /插件中心|应用中心|应用程序|客户端应用|这个应用|当前应用|应用内|应用模式|插件管理页/gu,
    '',
  )
  // A status-modified noun under a demonstrative refers to a row of
  // the visible list, even when the noun is also the name of a tab.
  // "…的插件" may describe an MCP tool. "插件里…" names the other tab.
  // Resolve this before requesting any data from a non-current category.
  const pointed =
    /^(?:那|这[个些里页边儿]|当前|现在|刚才的|目前|上面|这里|接着|其中|这批|这些|本页)/u.test(subject) ||
    /(?:这|当前|本|现在|眼前|该)(?:一?个|一|的|选中的)?(?:分类|类别|列表|结果|页签|栏目|标签页|页)/u.test(subject) ||
    labels.some(([key, label]) => key !== 'plugins' && subject.includes(label))
  // A tool noun can follow its category or a quantity, as distinct
  // from an explicit tab reference (“插件分类”) or two tab comparisons.
  const scoped = pointed
    ? subject
        .replace(
          /((?:技能|应用|MCP)|(?:多少|几|多|[\d一二三四五六七八九十两]+)[个项条])(插件)(?!中心|管理|分类|类别|栏|页|标签)/gu,
          '$1条目',
        )
        .replace(
          /((?:没(?:有)?启用|未启用|已启用|启用|开着|关着|停用|禁用|开启|关闭)的)(插件)(?!中心|管理|分类|类别|栏|页|里|下|中|标签)/gu,
          '$1条目',
        )
    : subject
  return labels.filter(([, label]) => scoped.includes(label))
}
