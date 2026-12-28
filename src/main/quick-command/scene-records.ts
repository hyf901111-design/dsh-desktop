import { isDeepStrictEqual } from 'node:util'
import type { InterfaceProbe, InterfaceSnapshot } from '../../shared/command-interface'
import { groupLabels } from './interface-facets'
import { taggedTaskCandidate, literalFilter, literalTaskAssignments } from './interface-form'
import { sameLabel, syllables } from './interface-sounds'
import { sceneObjects } from './scene-objects'

const inspect = /类型|种类|类别|状态|完成情况|进度|启用情况|开关|运行情况|是[否不]|有没|还在|还是|启用[的了]?吗/u
const action =
  /搜|检索|查询框|过滤|切回|保留|清[掉了]|只看|筛[选出]|只显示|切换|打开|新建|设为|改成|切到|暂停一下|停用|恢复|删除|清空|清除|执行一下|点击|帮我(?:开|关|暂停)|帮我把/u
const prelude =
  /^(?:请你?|帮我|麻烦你?|给我|先|再|那|嗯|现在|目前|看看?|查查?|确认|核实|核对|告诉我|读|说说|念|一下|下|我想知道|问一下|那个|这个|任务|插件|技能){0,9}/u
const nouns =
  /^(?:◉(?:(?:这个|这条|那个|那条)?(?:定时任务|任务|插件|应用|技能(?:插件)?|条目|工具))?(?:(?:和|跟|与|还有|以及)?(?=◉))?){1,5}/u
const attributes = /任务类型|启用情况|完成情况|运行情况|类型|种类|类别|状态|进度|开关|开启|启用|关闭|运行|暂停|完成/gu
function fields(frame: string) {
  const s = frame.replace(prelude, '')
  const head = nouns.exec(s)?.[0]
  if (!head) return
  const part = s.slice(head.length)
  const fields = part.match(attributes)
  if (
    !fields ||
    part
      .replace(attributes, '')
      .replace(
        /它们?|各自|分别|现在|目前|当前|具体|到底|还有|以及|有没有|是否|是不是|还是|对吧|对不对|什么|如何|怎么样?|怎样|一样|相同|一致|麻烦|告诉我|帮我|给我|一下|[的都是和跟与已未啥报说读看念查下哈呢吗呀啊吧了着?]/gu,
        '',
      )
  )
    return
  return fields
}
// A missing subject cannot be satisfied by showing totals for the
// whole list. Never choose a row from a fuzzy match, even for a read.
function requestedTitle(text: string) {
  const item=/^([\p{L}\p{N}]{2,35}?)(?:这个|那个|这条|那条)(?:技能(?:插件)?|插件|应用|定时任务|任务|工具|条目)/u.exec(text)?.[1]
  if(item&&!/分类|总共|全部|目前|当前|刚才|这些|有没|多少|结果|列表|三个|两个|那几|这一|唯一|最后|\d/u.test(item)&&fields('◉'+text.slice(item.length)))return item
  const subject =
    /^([\p{L}\p{N}]{2,35}?)(?:这个|那条|这条|那个)?(?:插件|任务|技能)?的(?:任务|插件|技能)?(?:类型|类别|状态|完成情况|启用情况|运行情况|开关)/u.exec(
      text,
    )?.[1]
  if (
    subject &&
    fields('◉' + text.slice(subject.length)) &&
    !/这俩|那俩|这些|那个|当前|这批|匹配|过滤|列表|分类|结果|这页|里面|筛|剩|顺序|总|全部|所有|它|那几|刚才|上次|多少|哪|什么|分别|几个|前|后|第|个|条|项|^任务$|^插件$|^技能$|^工具$|全局|组件|暂停|完成|启用|开启|定时|每一?|不同|各|都有|默认|展示|显示|页面|上述/u.test(
      subject,
    )
  )
    return subject
}
const cleanName = (s: string) =>
    s
      .normalize('NFKC')
      .replace(/[\s,。!「」“”]/gu, '')
      .replace(prelude, '')

// When the user names a record hidden by the search box, resolve only
// that exact display name within the same mounted list. Never carry a
// position into a follow-up action on a different result set.
export function inspectHiddenName(view:InterfaceSnapshot,raw:string,local:string|undefined,probe:InterfaceProbe,signal:AbortSignal) {
 const group=view.groups?.results
 if(!group||view.busy||!['scheduled','integrations'].includes(view.surface)||view.facts.search!=='已输入搜索词'||!view.fields.search)return
 const target=(s:string)=>{
   if(s.length>100||!inspect.test(s)||action.test(s)||/别|不要|怎么|如何|筛|搜索|结果|分类|第[一二三四五六七八九十\d]|这里|这些|上面|当前这|刚才的|列表|和|还有|以及|分别|各自/u.test(s))return
   const body=cleanName(s)
   const name=requestedTitle(body)
   if(!name||group.names.some(title=>title.toLowerCase()===name.toLowerCase()))return
   const spec=body.slice(name.length)
   if((view.surface==='scheduled'?/技能|插件|应用|工具|启用/:/任务|完成情况|任务类型/).test(spec))return
   return {name,spec:fields('◉'+spec)}
 }
 const a=target(raw)
 if(!a)return
 if(local&&!isDeepStrictEqual(a,target(local)))throw Error('两次没有指向同一个项目，请再说一次完整名称')
 return (async()=>{
   const next=await probe({token:view.token,readName:a.name,describeName:true},signal)
   signal.throwIfAborted()
   const result=next.matchedNames
   if(next.busy||next.surface!==view.surface||!isDeepStrictEqual(view.selected,next.selected)||!result?.hasQuery||
      group.count!==result.total||!result.exact)throw Error('当前筛选已变化，请重新核对')
   const {count,attributes,visible}=result.exact
   if(count>1)throw Error('当前分类有多项同名记录，请缩小范围后用序号指定')
   if(count!==1)decline(a.name,group.names)
   if(!attributes?.length||!attributes.every(k=>Object.hasOwn(groupLabels,k)))throw Error('未读到完整的条目状态')
   return (visible?'':'当前搜索结果之外，')+a.name+'，'+attributes.map(k=>groupLabels[k]).join('、')
 })()
}
function decline(name: string, labels: string[]) {
  const near = labels.filter(
    (s) =>
      s.length >= 2 &&
      (syllables(s) === syllables(name) || s.endsWith(name.slice(-2)) || s.startsWith(name.slice(0, 2))),
  )
  throw Error(
    '当前列表里没能确认「' +
      name +
      '」。' +
      (near.length === 1 ? '你指的是「' + near[0] + '」吗？' : '') +
      '请说完整名称或序号',
  )
}

export function recordDetails(view: InterfaceSnapshot, raw: string, local?: string) {
  const group = view.groups?.results
  if (
    !group?.attributes ||
    view.busy ||
    !['integrations', 'scheduled'].includes(view.surface) ||
    raw.length > 108 ||
    /(?:倒数)?第[一二三四五六七八九十0-9两]+|(?:最后|最前|前面|后面)[一二三四五六两0-9]?个/u.test(raw) ||
    !inspect.test(raw) ||
    action.test(raw) ||
    (local && action.test(local))
  )
    return
  const labels = group.names
  const entries = labels.map((name, i) => ({ name, i }))
  const scene = sceneObjects(entries, (entry) => entry.name)
  const a = scene.resolve(raw)
  const b = local ? scene.resolve(local, a) : a
  const keys = a && fields(a.frame),
    peer = b && fields(b.frame)
  if (!keys && !peer) {
    const name = requestedTitle(cleanName(raw))
    if (name && !a && !b) decline(name, labels)
    return
  }
  if (
    !a ||
    !b ||
    !keys ||
    !peer ||
    !isDeepStrictEqual(a.subjects, b.subjects) ||
    !isDeepStrictEqual(keys, peer) ||
    new Set(a.subjects).size !== a.subjects.length
  )
    throw Error('两次识别没能确认同一组条目和字段，请再说一下名称或序号')
  if (group.count !== labels.length || group.attributes.length !== group.count)
    throw Error('预览没有包含所有项目，请先缩小范围')
  const lines = a.subjects.map(({ i, name }) => {
    const attrs = group.attributes![i]
    if (!attrs?.length || !attrs.every((k) => Object.hasOwn(groupLabels, k))) throw Error('列表中缺少这一项的状态')
    return '第 ' + (i + 1) + ' 项' + name + '，' + attrs.map((k) => groupLabels[k]).join('、')
  })
  return {
    answer: (view.facts.filters ? view.facts.filters + '。' : '') + lines.join('。'),
    positions: a.subjects.map((n) => n.i),
  }
}

// Point a human at one real switch for a consequential change. A hint
// is not a click capability, even if the user next asks to "click it".
// A requested transition on one record is not a status filter. Only a
// visible, unambiguous switch can be pointed out; never write to it.
function transition(raw:string){
 if(!raw||raw.length>94||/不|别|没|取消|停一下|先停|算了|等等|等会|建议|说|如何|什么|是否|如果|筛选|全部|所有|搜索|分类|过滤|列表|显示|查[上看]|目前|删除|点击|发送|输入|还是|然后|以及|还有|并且|重置|启用的|暂停的/u.test(raw))return
 const body=raw.normalize('NFKC').replace(/\s+/gu,'')
 const match=/^(?:请你?|麻烦你?|现在|帮我|给我|先|把|将){0,7}([\p{L}\d+_.-]{2,38}?)(?:(?:这|那)?[个项条]?)?(任务|插件|应用|技能)?(?:的?状态)?(?:切换|改|设|设置|调)(?:为|成|到)(?:已)?(开启|暂停|启用|停用|关闭|禁用)(?:,?(?:能做到吗|可以吗|行吗|好吗|吧|呀|一下|[!。?])){0,3}$/u.exec(body)
 if(!match||!raw.includes(match[1]!)||/^(?:任务|插件|技能|应用|定时任务|类别|状态|开关|那个|这个|当前|现在|它|任务状态|任务类型)$/u.test(match[1]!))return
 const task=match[3]==='开启'||match[3]==='暂停'
 if(match[2]&&task!==(match[2]==='任务'))return
 // Without a comma a complete type assignment can look like the
 // name of a task before 状态改成已开启. Only yield to a verbatim,
 // fully consumed selector request. The form still checks both readings.
 if(task && (taggedTaskCandidate(raw) || literalTaskAssignments(raw) || literalFilter(raw)?.field==='status'))return
 const verb=match[3]==='开启'?'继续':match[3]==='关闭'||match[3]==='禁用'?'停用':match[3]
 return {task,name:match[1]!,kind:match[2],verb}
}
export function wantsRecordControl(raw:string){
 if(transition(raw))return true
 return raw.length<=100&&/继续|恢复|暂停|启用|停用|禁用/u.test(raw)&&
   /^(?:请你?|帮我|给我|麻烦你?|先|现在|我想|告诉我|给我指一下|教我|怎么|如何|我该|[，,\s]){0,8}(?:恢复|继续|暂停|启用|停用|禁用).{2,}|(?:恢复|继续|暂停|启用|停用|禁用)(?:开关|按钮|好|一下|下|吧|哈|啊|呀|在哪儿?|在哪里|[。，！？]){0,3}$/u.test(raw)&&
   !/不要|先不|不用|没让|别|不对|取消|等等|算了|如果|要是|他说|她说|我说|同事|有人|停一下|删除|授权|发送|输入|搜索|搜一下|筛选|哪里有|哪些|哪个|哪条|哪项|还是|几个|多少|状态|全部|所有|是不是|有没|了没|入口|比例|占比/u.test(raw)
}
function switchRequest(view:InterfaceSnapshot,text:string){
 const group=view.groups?.results
 if(!group?.attributes||!wantsRecordControl(text)||group.names.length!==group.count||group.count>6)return
 const task=view.surface==='scheduled'
 if(!task&&view.surface!=='integrations')return
 const change = transition(text)
 if (change) {
   if (task !== change.task || !group.names.includes(change.name)) return
   if (
     !task &&
     change.kind &&
     change.kind !==
       ({ plugins: '插件', apps: '应用', skills: '技能' } as Record<string, string>)[view.selected?.category ?? '']
   )
     return
   text = change.verb + change.name
 }
 const scene=sceneObjects(group.names.map((name,index)=>({name,index})),r=>r.name)
 const found=scene.resolve(text)
 if(!found?.literal||!found.continuous||found.subjects.length!==1)return
 const {name,index}=found.subjects[0]!
 const guide=/教我|怎么|如何|指一下|在哪|在哪里/u.test(text)
 const body=found.frame
   .replace(/(\p{Script=Han}{2})(?=任务$|任务(?:恢复|继续|暂停))/gu,s=>sameLabel(s,'组件')?'组件':s)
   .replace(/^(?:请你?|帮我|给我|麻烦你?|先|现在|我想|告诉我|我自己来|我来|给我指一下|教我|怎么|如何|在哪儿?|哪儿能|我该|把|将){0,6}/u,'')
   .replace(/(?:开关|按钮|操作|好|一下|下|怎么操作|在哪里|在哪儿?|怎么弄|哈|呀|啊|吧|呢|[?]){0,4}$/u,'')
 const act='(恢复运行|继续运行|恢复|继续|暂停|启用|停用|禁用)'
 const object=task?'(?:定时任务|任务)?◉(?:这|那)?[一1]?[个条]?(?:已经?|当前)?(暂停|开启)?的?(全局|组件)?(?:任务)?':'(?:插件|应用|技能)?◉(?:这|那)?[一1]?[个项]?(插件|技能|应用)?'
 const lead=new RegExp('^'+act+object+'$','u').exec(body)
 const end=lead?null:new RegExp('^'+object+act+'$','u').exec(body)
 if(!lead&&!end)return
 const verb=lead?lead[1]!:end![end!.length-1]!
 const facets=lead?lead.slice(2):end!.slice(1,-1)
 const info=group.attributes[index]
 if(!info?.length)return
 if(task){
   if(!/继续|恢复|暂停/u.test(verb))return
   if(facets[0]&&!info.includes(facets[0]==='暂停'?'paused':'enabled')||
     facets[1]&&!info.includes(facets[1]==='全局'?'global':'component'))throw Error('任务属性与当前行不一致，未标记也未修改')
 }else if(!/启用|停用|禁用/u.test(verb))return
 else if(facets[0]&&facets[0]!==({plugins:'插件',apps:'应用',skills:'技能'} as Record<string,string>)[view.selected?.category??''])
   throw Error('分类和当前页面不一致，未标记也未修改')
 const operation:import('../../shared/command-interface').RowHint['operation']=task?verb==='暂停'?'pause':'resume':verb==='启用'?'on':'off'
 const expected=operation==='pause'?'enabled':operation==='resume'?'paused':operation==='on'?'off':'on'
 return {guide,hint:{index,operation},name,details:info.map(k=>groupLabels[k]).join('、'),available:info.includes(expected)}
}

export function recordHint(view:InterfaceSnapshot,text:string,local?:string){
 const a=switchRequest(view,text),b=local?switchRequest(view,local):a
 if (!a && !b) {
   if (transition(text) || (local && transition(local)))
     throw Error('当前列表没有确认到唯一可用的开关，未修改。请先显示对应条目，再手动确认')
   return
 }
 if(!a||!b||view.busy||!isDeepStrictEqual(a,b))throw Error('没有确认同一项和操作，未标记也未修改')
 return a
}
