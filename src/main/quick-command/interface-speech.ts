import { pinyin } from 'pinyin-pro'
import { interfaceFields, type InterfaceSnapshot } from '../../shared/command-interface'
import { withdrawnRequest } from '../../shared/spoken-navigation'

// The only exception to the general speech veto is a question with an
// explicit "keep the screen as it is" qualification. An admitted request
// remains read-only even if the second recognizer omits the qualification.
const surface = /页签|侧栏|侧屏|边栏|面板|标签页|页面|界面|应用|任务|插件|技能|知识库|搜索结果|筛选|当前页|分类|列表|分组/u
const question = /什么|哪[个一几里儿种类页些]|啥|多少|几[条项个类种]|是否|是不是|有没有|怎么排|怎么分|还[有剩]|[吗呢][呀啊]?[?？]?$|读出来|念一下|报一下|列出/u
const protection = /(?:请|也|就|先)?(?:别|不用|不要)(?:给我)?(?:改动?|动|修改|变动|更改|换|切换?|跳转)(?:当前的?|我的?)?(?:页(?:面|签)?|界面|见面|设置|筛选(?:条件)?|状态|排序|分类|列表|选项|主题|内容|位置|标签页)(?:哈|啊|哦|了|呀|吧)?/u
const danger = /别(?!的|为)|不要|不许|禁止|先不|没让|如果|要不要|假如|说过|[他她我你]说|转述|有人|同事|算了|等等|等一|稍等|打住|撤回|取消|不对|改主意|先停|密码|验证码|密钥|隐私|付款|支付|转账|发[送给到]|授权|安装|下载|上传|保存|提交|复制|粘贴|写入|填入|修改|改成|换到|切换|打开|关闭|点开|点击|展开一下|收起来|清空|删|新建|创建|切到|执行|启动|添加|移动|挪|操作|只看|只显示|只留|筛出|筛一下|搜一下|输入/u
export function protectedInterfaceRead(raw:string,partial=false):string|undefined {
  const text=raw.replace(/\s+/gu,'')
  if(text.length>240)return
  const body=text.replace(protection,'')
  if(body!==text && surface.test(body)&&question.test(body)&&!danger.test(body)&&!withdrawnRequest(body))return body
  if(!partial)return
  // Buffer an unfinished protective suffix locally. A retraction or an
  // incomplete final never consumes the held audio.
  const prefix=text.replace(/(?:先)?(?:别|不要|不用)(?:改动?|动|修改|换|切换?)?[页界见设筛状排分列标]?[，。！？,?!]?$/u,'')
  if(prefix!==text && surface.test(prefix)&&question.test(prefix)&&!danger.test(prefix)&&!withdrawnRequest(prefix))return prefix
}

const syllables=(text:string)=>pinyin(text,{toneType:'none',type:'array',nonZh:'consecutive'}).join('.')
const terms=[
  ...Object.values(interfaceFields).flatMap(field=>Object.values(field)),
  '状态筛选','筛选条件','搜索词','搜索框','关键词','关键字','会话列表','筛出来','筛一下','筛选出','全局的','组件的'
].filter(word=>word.length>=3 && /^\p{Script=Han}+$/u.test(word))
const sounds=new Map<string,string>()
// Final transcripts only, never repair action verbs on their own or any
// characters in the dictated search term. Limit to one different character
// in a known, multi-syllable control label.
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
