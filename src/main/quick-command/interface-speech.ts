import { pinyin } from 'pinyin-pro'
import { interfaceFields, type InterfaceSnapshot } from '../../shared/command-interface'
import { withdrawnRequest } from '../../shared/spoken-navigation'

// The only exception to the general speech veto is a question with an
// explicit "keep the screen as it is" qualification. An admitted request
// remains read-only even if the second recognizer omits the qualification.
const surface = /页签|侧栏|侧屏|边栏|面板|标签页|页面|界面|应用|任务|插件|技能|知识库|结果|筛选|当前页|分类|列表|分组|条目|状态|类型|主题/u
const question = /什么|哪[个一几里儿种类页些]|啥|多少|几[条项个类种]|是否|是不是|有没有|怎么排|怎么分|还[有剩]|[吗呢][呀啊]?[?？]?$|读[给出一下]|念[给一出下]|名字|名称|报一下|列出/u
const protection = /(?:请|也|就|先)?(?:别|不用|不要)(?:给我)?(?:改动?|动|修改|变动|更改|换|切换?|跳转)(?:(?:当前|现在|刚才|原来|已有|现有|我)的?)?(?:页(?:面|签)?|界面|见面|设置|筛选(?:条件)?|状态|排序|分类|列表|选项|主题|内容|位置|标签页|什么|啥)(?:哈|啊|哦|了|呀|吧)?/u
const danger = /别(?!的|为)|不要|不许|禁止|先不|没让|如果|要不要|假如|说过|[他她我你]说|转述|有人|同事|算了|等等|等一|稍等|打住|撤回|取消|不对|改主意|先停|密码|验证码|密钥|隐私|付款|支付|转账|发[送给到]|授权|安装|下载|上传|保存|提交|复制|粘贴|写入|填入|修改|改成|换到|切换|打开|关闭|点开|点击|展开一下|收起来|清空|删|新建|创建|切到|执行|启动|添加|移动|挪|操作|只看|只显示|只留|筛出|筛一下|搜一下|输入/u
export function protectedInterfaceRead(raw:string,partial=false):string|undefined {
  // Seed can segment one spoken qualifier into several fragments. This
  // normalization is limited to a read-only question, never literal input.
  const text=raw.replace(/[\s，,。！!]+/gu,'')
  if(text.length>240)return
  const body=text.replace(protection,'')
  if(body!==text && surface.test(body)&&question.test(body)&&!danger.test(body)&&!withdrawnRequest(body))return body
  if(!partial)return
  // Buffer an unfinished protective suffix locally. A retraction or an
  // incomplete final never consumes the held audio.
  const prefix=text.replace(/(?:先)?(?:别|不要|不用)(?:改动?|动|修改|换|切换?)?[页界见设筛状排分列标]?[，。！？,?!]?$/u,'')
  if(prefix!==text && surface.test(prefix)&&question.test(prefix)&&!danger.test(prefix)&&!withdrawnRequest(prefix))return prefix
}

// A narrowly bounded exception for clearing an existing query while the
// speaker explicitly protects a separate facet. No generic action can use it.
export function clearOnly(text:string){
  const raw=text.replace(/\s+/gu,'')
  if(raw.length>120)return
  const body=raw.replace(/(?:请|也|先)?(?:别|不要|不用)(?:改动?|动|换|切换?|修改)(?:(?:现在|当前|原来|刚才|已有)的?)?(?:状态|类型|分类|类别|排序|其他条件|其他筛选|页面|页签)(?:哈|哦|呀|啊)?/u,'')
  if(body!==raw)return singleSearchClear(body)
}
function singleSearchClear(body:string){
  if(withdrawnRequest(body))return
  // A literal field name is required and the whole clause is consumed.
  const request=body.replace(/[，,。!！.、]/gu,'')
  const target='(?:搜索(?:框|栏)?(?:的)?(?:关键[词字]|内容|词|文字)?|关键[字词])'
  const verb='(?:清[空除掉理了]|去掉|拿掉|抹掉)'
  if(new RegExp('^(?:请|帮我|给我|替我|把|将|先|再|这个|当前|刚才|的)*(?:'+target+verb+'|'+verb+target+')(?:哈|呀|吧|哦|就行)?$','u').test(request))return request
}

// This is an exclusion of the complementary set in a positive filter, not
// permission to drop arbitrary negations or to undo a document operation.
// Local partials often retract a syllable (e.g. after “别的格式”).
// This predicate may hold a stream, never start one or release buffered PCM.
export function pendingViewQualifier(text:string){
  const words=text.replace(/[\s，,]/gu,'')
  if(words.length>120)return false
  const prefix=words.replace(/(?:先)?(?:别|不用|不要)(?:改动?|动|修改|换|切换?)?(?:(?:现在|原来|当前|刚才)的?)?(?:其|其他|其他筛|其他条|状|类|分|排|页)?$/u,'')
  if(prefix!==words&&singleSearchClear(prefix))return true
  return words.length<=90&&!withdrawnRequest(words)&&
    /(?:只|仅)(?:看|显示|保留|留|筛出)(?:PDF|PPTX?|Excel|Word|Markdown|表格|文档|幻灯片|图片|照片|视频|音频|和|跟|以及|、|与|的|文件)+(?:就行|即可)?[其别的它他格件类型式文暂时先都就一律不用要显示列出来源现]{1,16}$/iu.test(words)
}
export function onlyFormats(text:string){
  const body=text.replace(/\s+/gu,'')
  const m=/^((?:请|给我|帮我|把|当前|的|知识库|文件|列表|里|这次|这页|中|在)*(?:只|仅)(?:看|显示|保留|留|筛出)(?:PDF|PPTX?|Excel|Word|Markdown|表格|文档|幻灯片|图片|照片|视频|音频|和|跟|以及|、|与|的|文件)+(?:就行|即可)?)[，,]?(?:其他|其它|别的)(?:的)?(?:格式|文件类型)(?:先|暂时|都|就|一律)*(?:别|不用|不要|不)(?:显[示出]|列出|出现|出来|显示出来)[。!！]*$/iu.exec(body)
  return m?.[1]
}
export const undoFileFilter=(text:string)=>/^(?:请你?|帮我|给我|再|把|就)*(?:撤销|撤消)(?:上一步|上一?[次轮]|刚刚|刚才)(?:的)?(?:知识库|文件)?筛选(?:操作|条件)?(?:[，,]?(?:把)?(?:之前|刚才|原来)(?:的|那一步|那一组|的条件|的筛选)?恢复(?:回来)?(?:就好|就行)?)?[吧啊呀哈]?[。!！]*$/u.test(text.replace(/\s+/gu,''))
export const qualifiedInterface=(text:string,partial=false)=>protectedInterfaceRead(text,partial)??clearOnly(text)??onlyFormats(text)??(undoFileFilter(text)?'恢复上一步的文件筛选':undefined)

// A single view edit followed by an inspection. Only detach a trailing
// report from a positive directive. Nothing resembling a second operation,
// a reversal, or an additional target can become part of the report.
export function viewDirective(text:string) {
  const directive=/(?:只|仅|光|就)(?:想|要|帮我|给我|留|显示|看|保留)|调出|切[到成换]|[换改调]成|[清去抹拿撤][掉除理空了]|重置|恢复|筛出|筛选出|过滤出|搜(?:索|一搜|一下|搜)|查找|显示全部|打开|展开|收起|按.{1,9}排|从[大小新旧]到/u
  const tail=/[，,。]?(?:顺便|然后|接着|并且|同时|并|再|也|之后)?(?:再|也)?(?:帮我|给我)?(?:告诉我|看看|看下|看一下|报一下|数一下|说一下|数数|念[一给下出]?|读[一给下出]?|列[出一]|就想看|我想看|想知道|剩(?:下|余)?|筛完(?:还|剩下)?|还剩|现在还剩|还有|共|一共|总共)(?=.{0,24}(?:几[个条项份]|多少|数量|名字|名称|叫啥|叫什么|哪些|第一|前[一两二三四五\d]))/gu
  for(const m of text.matchAll(tail)){
    const head=text.slice(0,m.index)
    const report=text.slice(m.index)
    if(!directive.test(head)||/[?？]|假如|如果|问一下|是不是|可不可以只查|怎么|想知道|看看当前|什么|啥|是否/u.test(head))continue
    if(report.length>46||/切到|打开|换成|设为|执行|删除|保存|发[到给送]|搜(?:一下|索)|[改清关写填]|然后把|接着把|筛出|再把|只看/u.test(report))continue
    return head
  }
  return text
}

const syllables=(text:string)=>pinyin(text,{toneType:'none',type:'array',nonZh:'consecutive'}).join('.')
const terms=[
  ...Object.values(interfaceFields).flatMap(field=>Object.values(field)),
  '底部面板','右侧页签','左侧面板','状态筛选','筛选条件','搜索词','搜索框','关键词','关键字','会话列表','筛出来','筛一下','筛选出','全局的','组件的'
].filter(word=>word.length>=3 && /^\p{Script=Han}+$/u.test(word))
const sounds=new Map<string,string>()
// Final transcripts only, never repair action verbs on their own or any
// characters in the dictated search term. Limit to one different character
// in a known, multi-syllable control label.
export function sameLabel(a:string,b:string){
  return a===b||a.length===b.length&&/^\p{Script=Han}+$/u.test(a)&&syllables(a)===syllables(b)
}
export function interfaceLabels(text:string){
  if(text.length>240)return text
  const marker=/搜(?:索|搜|一搜)?|查找|填入|输入/u.exec(text)
  const end=marker?marker.index+(/^(?:搜索.|搜.词|搜.框)/u.test(text.slice(marker.index))?3:marker[0].length):text.length
  let head=text.slice(0,end)
  for(const label of terms){
    if(!head.includes(label[0]!)&&!head.includes(label.at(-1)!))continue
    for(let i=0;i<=head.length-label.length;i++){
      const fragment=head.slice(i,i+label.length)
      if(fragment===label||Array.from(fragment).filter((v,j)=>v!==label[j]).length!==1||!/^\p{Script=Han}+$/u.test(fragment))continue
      if(!sounds.has(label))sounds.set(label,syllables(label))
      if(syllables(fragment)===sounds.get(label))head=head.slice(0,i)+label+head.slice(i+label.length)
    }
  }
  // Homophones are usable as control labels only in a UI collocation.
  // Keep all raw search terms intact.
  head=head.replace(/([左右](?:[侧边面]|手边).{0,10}?)(\p{Script=Han}{2})(?=都|上|换|转|切|[，,。？?]|$)/gu,
    (raw,prefix,word)=>sameLabel(word,'页签')?prefix+'页签':raw)
    .replace(/\p{Script=Han}{2}(?=(?:的)?(?:那|这)?(?:个|一块)?(?:面板|窗口|栏|抽屉))/gu,
      word=>sameLabel(word,'底部')?'底部':word)
    .replace(/\p{Script=Han}(?=(?:有)?启用的)/gu,word=>sameLabel(word,'没')?'没':word)
  return head+text.slice(end)
}

// Disambiguate two actual readings against *visible* rows on this device.
// Never extract a new spelling from a title, send a list to a model, or
// guess between two different matches.
export function corroborateQuery(a:string,b:string,view:InterfaceSnapshot){
  if(a===b)return a
  if(!/^\p{Script=Han}{2,12}$/u.test(a)||!/^\p{Script=Han}+$/u.test(b)||a.length!==b.length)return
  // Also tolerate a single common front/back nasal substitution. This
  // is a choice between the two recordings of a reversible search only.
  const sounds=(word:string)=>syllables(word).replace(/([aei]n)g(?=\.|$)/gu,'$1')
  if(Array.from(a).filter((c,i)=>c!==b[i]).length!==1||sounds(a)!==sounds(b))return
  const rows=Object.values(view.groups??{}).flatMap(group=>group.names)
  const matches=[a,b].filter(value=>rows.some(name=>name.includes(value)))
  if(matches.length===1)return matches[0]
}
