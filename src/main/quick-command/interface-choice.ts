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
