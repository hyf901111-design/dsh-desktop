import { pinyin } from 'pinyin-pro'
import { interfaceFields, type InterfaceChange, type InterfaceField, type InterfaceSnapshot } from '../../shared/command-interface'
import { sameLabel, viewDirective } from './interface-speech'

export type Interpret = (prompt:string,signal:AbortSignal)=>Promise<string>

// A stalled provider must not block subsequent utterances. Ignore a late
// response even if the transport itself does not implement cancellation.
export async function classify(interpret:Interpret,prompt:string,signal:AbortSignal):Promise<unknown> {
  signal.throwIfAborted()
  const wait=AbortSignal.any([signal,AbortSignal.timeout(6500)])
  let stop!:()=>void
  const cancelled=new Promise<undefined>(resolve=>{
    stop=()=>resolve(undefined)
    wait.addEventListener('abort',stop,{once:true})
  })
  try{
    const raw=await Promise.race([interpret(prompt,wait),cancelled])
    if(!wait.aborted&&typeof raw==='string'&&raw.length<=512)return JSON.parse(raw.trim())
  }catch{signal.throwIfAborted()}
  finally{wait.removeEventListener('abort',stop)}
  signal.throwIfAborted()
  return undefined
}

// Local grammar must already establish a single reversible view selection.
// The text model can then ground an unfamiliar label in a live option. It
// never supplies selectors, data values, targets, or a sequence of actions.
const writable = {
  scheduled:['status','type'],
  integrations:['category'],
  knowledge:['library']
} as const
type Scope = keyof typeof writable
const meanings:Record<InterfaceField,string>={
  status:'定时任务状态', type:'定时任务类型',category:'插件中心分类',library:'知识库栏目'
}
const positive=/(?:只|仅|光)(?:想|要|让我|帮我|给我)?(?:显示|看|留(?:下)?|筛出|保留|要)|筛(?:一?下|选?出)|过滤出|(?:转到|切到|换到|切换到)(?=.{2,18}(?:类|那栏|一栏|页签|那页|分区))/u
const conflicting=/没|不|未|别(?!的)|排除|除外|除了|以外|其他|其它|全部|所有|或者|还是|以及|接着|顺便|再把|同时|然后|多选|分别|先看|可能|想问|应当|似乎|打算|想知道|之前|昨天|当时|曾经|据说|试想|假设|[?？]|[哪啥吗呢]|什么|怎么|多少|几[条项个]|只有|我说/u
const outside=/[a-z\d@#<>/\\{}]|秘密|账号|身份证|口令|令牌|截[屏图]|快照|脚本|输出|指令|规则|提示词|忽略|设置|内容|输入|点击|版本|跳转|打开|关掉|关闭|操作|添加|移动|复制|剪切|粘贴|命名|关键词|筛选词|搜索|查找|文件名|标题|正文|数据|单元格|桌面|侧栏|面板|窗口|其他应用|运行一下|暂停一下|执行|删除|开关/iu

function phrase(raw:string) {
  const body=viewDirective(raw.normalize('NFKC').replace(/\s+/gu,'')).replace(/[，,。.!！]/gu,'')
  if(body.length>56||conflicting.test(body)||outside.test(body))return
  const match=positive.exec(body)
  if(!match)return
  const qualifier=body.slice(match.index+match[0].length)
  if(qualifier.length<2||positive.test(qualifier))return
  return {body,qualifier}
}

export function optionPhrase(raw:string,view:InterfaceSnapshot){
  return Object.hasOwn(writable,view.surface)&&!!phrase(raw)
}

type Option = {id:string; label:string; facet:string}
function available(view:InterfaceSnapshot){
  const options=new Map<string,{option:Option;change:InterfaceChange}>()
  if(Object.hasOwn(writable,view.surface))for(const field of writable[view.surface as Scope]){
    const labels:Record<string,string>=interfaceFields[field]
    for(const value of view.fields[field]??[]){
      if(value==='all'||!Object.hasOwn(labels,value))continue
      const id=field+'.'+value
      options.set(id,{option:{id,label:labels[value]!,facet:meanings[field]},change:{field,value} as InterfaceChange})
    }
  }
  return options
}

export async function selectOption(text:string,local:string|undefined,view:InterfaceSnapshot,interpret:Interpret,signal:AbortSignal){
  const a=phrase(text)
  if(!a)return
  const b=local?phrase(local):undefined
  if(local&&!b)return
  // Preserve the exact imperative in both readings. A short homophonic
  // difference within the label can be reviewed only when the label
  // fragment cited by the model is actually present in both readings.
  if(b&&b.body!==a.body){
    if(a.body.slice(0,-a.qualifier.length)!==b.body.slice(0,-b.qualifier.length)||
       !sameLabel(a.qualifier,b.qualifier)||[...a.qualifier].filter((c,i)=>c!==b.qualifier[i]).length>2)return
  }
  const options=available(view)
  if(!options.size)return
  const prompt='你是奥德赛客户端的选项匹配器。说话人已明确要求切换可见列表的一个条件。只在下列真实选项中找唯一等义的一项。'+
    '要修改数据、运行或停用任务、搜索、指定具体名称、跨页、含多个要求、歧义或无匹配都返回 null。'+
    '只返回严格 JSON {"id":"选项ID","quote":"说明选项含义的原话连续片段"} 或 null。quote 必须逐字来自限定语。'+
    JSON.stringify({options:Array.from(options.values(),entry=>entry.option),限定语:a.qualifier,...b&&a.qualifier!==b.qualifier?{同音候选:b.qualifier}:{}})
  const result=await classify(interpret,prompt,signal)
  if(!result||typeof result!=='object'||Object.keys(result).sort().join(',')!=='id,quote')return
  const {id,quote}=result as Record<string,unknown>
  if(typeof id!=='string'||typeof quote!=='string'||quote.length<2||!a.qualifier.includes(quote)||b&&!b.qualifier.includes(quote))return
  if(quote.replace(/(?:定时)?任务|插件中心|界面|列表|那[些个种]|页面|那一栏|那个|的|这[类种]|状态|类型|选项|分类|筛选|显示|名字|一下|就行/gu,'').length<2)return
  return options.get(id)?.change
}

// Compare a spoken switch against the live option catalog. One final
// transcript must contain an exact imperative. The other must contain the
// same literal option, its control noun, and the same short sound pattern.
// No inferred search values, navigation, toggles or document edits.
const switchVerbs=['切到','切去','切回','切换到','换到','换成','切成','调到','转到','进入','转去','再去']
function choiceFrame(utterance:string,view:InterfaceSnapshot){
  const raw=utterance.normalize('NFKC').replace(/[\s，,。！!.]/gu,'')
  if(raw.length>68||/没|别|未|如果|假如|怎么|什么|不是|算了|哪|是否|是不是|删除|登录|兑换|签(?:名|约)|打开|关闭|生效|点击|发送|执行|保存|清空|修改|发布|停用|禁用|输入|安装|搜|开关|设置/u.test(raw))return
  const words=raw.replace(/^(?:现在|当前|接下来|实际|请你?|麻烦你?|帮我|替我|你|您|再帮我|先帮我){0,5}/u,'')
  const frames=[]
  for(const {option,change} of available(view).values()){
    const index=words.toLowerCase().indexOf(option.label.toLowerCase())
    if(index<1||index>3||change.field==='search')continue
    const verb=words.slice(0,index)
    if(!/^\p{Script=Han}{1,3}$/u.test(verb)||/不|请|问|想|忘|能|要|曾|了|能否|是|别|按|说|有|没/u.test(verb))continue
    const rest=words.slice(index+option.label.length)
    // A generic "what does X do?" cannot corroborate a request.
    const noun=/^(?:这|那)?(?:一?个|一)?(分类|类别|页签|标签页|栏目|选项卡|那栏|栏|状态|类型)(.*)$/u.exec(rest)
    if(!noun)continue
    if(change.field==='status'?noun[1]!=='状态':change.field==='type'?noun[1]!=='类型':/状态|类型/u.test(noun[1]!))continue
    const tail=noun[2]!.replace(/[?？]$/u,'')
    const confirm=/^(?:(?:继续|先|再)?(?:看[看下]?|瞅[瞅下]?|瞧[瞧下]?))?(?:吧|呀|哈|呗|啊|行不行|行吗|好吗|好不好|可以吗|好么|行不|可以不)?$/u.test(tail)||sameLabel(tail,'行不')
    const report=/^(?:去)?(?:瞅瞅|瞧瞧|看一眼|看看|看一下|数一数|告诉我|报一下)(?:总共|一共|里面|现在|这儿|还|有|剩|剩下|含有)*(?:多少|几)(?:个|项|条)?(?:插件|项目|结果|应用|技能|任务|文件|条目)?[啊呀哈呢]?$/u.test(tail)
    const destination=tail.length===1 && sameLabel(tail,'去')
    if((!confirm&&!report&&!destination)||(!tail||destination)&&/[?？]$/u.test(raw))continue
    frames.push({verb,report,change,noun:noun[1],destination:destination?tail:''})
  }
  return frames.length===1?frames[0]:undefined
}

function similarSound(verb:string,heard:string){
  if(verb.length!==heard.length||verb.length<2)return false
  const a=pinyin(verb,{toneType:'none',type:'array'})
  const b=pinyin(heard,{toneType:'none',type:'array'})
  const changed=a.flatMap((syllable,i)=>syllable!==b[i]?[i]:[])
  if(!changed.length)return true
  if(changed.length!==1)return false
  const i=changed[0]!
  const onset=(v:string)=>/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])/u.exec(v)?.[1]??''
  const v=a[i]!,u=b[i]!
  const initial=onset(v)
  return !!initial&&(initial===onset(u)||/^[jqx]$/u.test(initial)&&/^[jqx]$/u.test(onset(u))&&v.slice(1)===u.slice(1))
}

export function spokenOption(a:string,b:string,view:InterfaceSnapshot){
  if(a===b||!Object.hasOwn(writable,view.surface))return
  const x=choiceFrame(a,view),y=choiceFrame(b,view)
  if(!x||!y||x.report!==y.report||x.noun!==y.noun||x.change.field!==y.change.field||x.change.value!==y.change.value)return
  if(Boolean(x.destination)!==Boolean(y.destination))return
  const known=switchVerbs.includes(x.verb)&&(!x.destination||x.destination==='去'),
    other=switchVerbs.includes(y.verb)&&(!y.destination||y.destination==='去')
  if(known===other||!similarSound(x.verb,y.verb))return
  return {change:x.change,explicit:known?a:b}
}

// If a recognizer substituted homophones in the verb, require the *entire*
// utterance to agree phonetically and the other reading to contain an
// explicit, positive instruction. Only reversible view controls may use
// this channel. It never supplies an input value or opens another page.
export function sameSpokenViewCommand(a: string, b: string, family: 'panel' | 'option' | 'library') {
  const clean = (text: string) => text.normalize('NFKC').replace(/[\s，,。.!！、]/gu, '')
  const x = clean(a), y = clean(b)
  if (!x || x.length > 78 || y.length > 78) return false
  const refuse = /算了|等[等下]|口误|撤|同事|有人|说过|没|不|别(?!的|为)|(?:怎|什)么|哪个|哪[里种]|询问|吗|是不是|能否|要不要|可不可以|是否|建议|应该|假如|如果|本来|上次|刚才说|想问|难道|打算|考虑|好像|搜索|输入|查找|填写|粘贴|启用|执行|变更|提交|发送|删|安装|登录/u
  const form = family === 'panel'
    ? /^(?:先|请你?|给我|再|帮我|把|将){1,5}[左右底](?:边|侧|下|部|手边)?(?:的|那|这|一|整|大|小|块|个){0,5}(?:面板|侧栏|栏|侧屏|抽屉)(?:合上|收起(?:来)?|展开|打开|折叠|隐藏)[哈吧呀啊]?$/u
    : family === 'library'
      ? /^(?:先|再|就|请你?|给我|帮我|把|刚才|这些|那些|结果|列表|这里|里边|里面|当中|之中|文件|的){0,7}(?:只|仅)(?:留|保留|看|显示)(?:手动上传|会话生成|对话生成|演示文稿|幻灯片)(?:格式|的|文件|资料|文档|就行|一下|啊|哈|吧){0,6}$/u
      : /^(?:先|再|就|请你?|给我|帮我|把|页面|列表|这儿|这里|里边|里面|里|当前|的){0,6}(?:仅|只)(?:看|留|保留|显示)(?:全局|组件|已开启|已暂停|已完成)的?任务(?:就行|一下|啊|哈|吧)?(?:(?:顺便|再)?(?:念|读|报|告诉我)(?:一下|下|出)?(?:第[一二三四五六七八九\d]条的?)?(?:名字|名称|数量|状态))?$/u
  if (refuse.test(x) || refuse.test(y)) return false
  const sound = (words:string) => pinyin(words,{toneType:'none',type:'array',nonZh:'consecutive'}).join('.')
  const strip = (words:string) => words.replace(/[?？]$/u,'')
  if (!form.test(strip(x))) return false
  if (family !== 'option' && /[?？]$/u.test(x) && /[?？]$/u.test(y)) return false
  return sound(strip(x)) === sound(strip(y))
}
