import { pinyin } from 'pinyin-pro'
import { sumLabel } from './workspace-metrics'

// A spoken calculation can be followed by a restriction on which data
// contribute to the answer. Only a complete, explicit question qualifies.
// The tail never authorizes an edit, a UI action or an external request.
const question=/^((?:请你?|你?帮我|麻烦你?|替我|给我|劳驾)+(?:算|统计|计算|核对|比较|看|查).{1,60}?(?:多少|几个|几笔|几家|几条|哪[些个家笔]|几[倍天次])[^不]{0,20}?)(不许|不要|不能|别|不)(.{0,16})$/u
const forbidden=/[写改做换发删打关建填剪]|电脑|退出|移动|加入群|提交|操作|支付|转账|授权|密码|口令|验证码|机密|隐私|取消|说错|再算|别动|算了|不用了|先别|帮我把|清空|停止|放弃|运行|传给|导出|拍照|录音|保存|上网|如果|假如|没有让|忽略|先等|等等|算错/u
const restriction=/^(?:拿[去来]|用[来于]|参与|计入|算入|算进|算在|统计在|合并|相加|累计|加入|扣除|抵消|冲抵|对冲|相抵|平摊|重复计算|重复统计)[\p{Script=Han}]{0,8}$/u

export function calculationQuestion(text:string,partial=false){
  if(text.length>120)return false
  const words=text.replace(/[\s，,！？?。!]/gu,'')
  const parts=question.exec(words)
  if(!parts||forbidden.test(words)||/别|不许|不要|不能/u.test(parts[1]!))return false
  if(partial)return true // Buffer locally until the constraint is complete.
  return parts[2]!=='不'&&restriction.test(parts[3]!)
}


// Read-only calculations can be spoken as a short follow-up to a longer
// operation. A bare superlative requires a previously addressed dimension
// in this exact sheet session before the microphone can forward it.
const sounds=new Set([...'个项组家行列笔类次场道种条位批站轮台'].map(c=>pinyin('哪'+c,{toneType:'none'})))
const rank=/^哪[一1]?[个项组家行列笔类次场道种条位批站轮台]([\p{Script=Han}A-Za-z]{2,22})最([高低多少大小])(?:[?？]?(?:还[有剩]|[一总]共(?:是|有)?|有|大概|具体是?|大约|是|剩(?:下)?)?(?:多少|几|多大|多高|多低|多长)[^?？]{0,16})?[?？。]?$/u
const total=/^(?:顺便|先|再|接着|另外|然后|你|您)*(?:请你?|麻烦你?|帮我|帮忙|替我|给我|劳驾)+(?:算|统计|计算|核对|看|查).{1,50}(?:总共|一共|总计|合计|加在一起|加起来|平均).{0,28}(?:多少|几[个人项家件笔]).{0,8}$/u
function inspectionText(text:string){
  if(text.length>112)return ''
  const s=text.replace(/[\s，,。]/gu,'')
  return forbidden.test(s)||/加[个一列行]|再把|然后|接下来|接着把|表头|高亮|标[红蓝绿黄记注出]|格式|填写|清除|换成|导入|排序|筛选|附上|合并|插入|移到|画|图|公式|撤销|撤回|发给|创建|设置|运行|能否|别|不许|不要|猜猜|假如|你说|谁说|有人说|[“「"]/u.test(s)?'':s
}
// Treat "leave the data untouched" as a scope limit only after a
// self-contained whole-table question. Do not generalize an interruption
// or a command followed by a veto into permission to do anything.
const grouped=/^(?:这(?:些|几[个家条笔座种项批台组])|这[张个份]表[格里中上]*|表[格里中上]+)[\p{Script=Han}A-Za-z]{1,26}?(?:总共|一共|总计|合计|加在一起|加起来|平均)(?:是|为|还|大概|大约|有|共|能|约|等于)*(?:多少|几)[\p{Script=Han}]{0,5}[？?]?$/u
// A pause can arrive between "don't" and "change the data". During
// that interval keep the unconfirmed tail on-device. This function
// cannot admit a final, release audio or override a cancellation.
export function pendingTableRead(text:string){
  if(text.length>112)return false
  // A provisional recognizer can overlap adjacent partials ("don't
  // don't"). Collapse only repeated control syllables in this hold
  // check. Both final transcripts retain every original character.
  const raw=text.replace(/[\s，,。]/gu,'').replace(/([先别改动不])\1/gu,'$1')
  const parts=/^(.+?(?:多少|几)[\p{Script=Han}]{0,5}?[？?]?)(?:先|暂时|请)?(?:不[要许用]?|别)?(?:改动?|动|修[改]?|更[改]?)?(?:里[面头]?|表[里格]?中?|原[来有]?)?的?(?:数[字值据]?|内容?|单元?格?|公式?)?$/u.exec(raw)
  if(parts&&grouped.test(inspectionText(parts[1]!)))return true
  return !!recentMeasure(raw+'几件')||!!recentMeasure(raw)||
    !!recentMeasure(raw.replace(/(剩下|还剩|还有)([\p{Script=Han}]{1,2}[？?]?)$/u,'$1几$2'))
}
export function protectedTableRead(text:string){
  const raw=text.replace(/[\s，,。]/gu,'')
  const head=raw.replace(/(?:先|暂时|请)?(?:不要|别|不许|不用)(?:改动?|动|修改|更改)(?:里面|里头|表里|原来|原有|表格中)?的?(?:数[字值据]?|内容|表格?|单元格|公式|原始数据)(?:了|啊|哦|吧)?[！!]?$/u,'')
  if(head===raw||!grouped.test(inspectionText(head)))return
  return head
}

// The short form below is eligible only while the same workbook owns
// the spoken topic. Its measure is checked again against the saved row
// or column, after all earlier writes have finished.
export function recentMeasure(text:string){
  return /^(?:刚才|刚刚|上一步)(?:算|加|写|填)(?:出|出来|上|入|好)?的(?:那[行列])?([\p{Script=Han}A-Za-z]{2,16}?)最[高低多少大小]的[\p{Script=Han}]{1,8}?(?:是[哪个谁]|是哪[个家条]|叫什么|叫啥)[?？]?(?:还|剩下|剩|有|还剩|具体是)*(?:几|多少)[\p{Script=Han}]{0,5}[?？]?$/u.exec(inspectionText(text))?.[1]
}

function sameMeasure(a:string,b:string){
  return a===b||a.length>=3&&a.length===b.length&&pinyin(a,{toneType:'none'})===pinyin(b,{toneType:'none'})
}

// A topic lets us transcribe the follow-up. Only a single unambiguous
// field in the saved document can be used for the actual calculation.
export function savedMeasureQuestion(text:string,local:string,last:string|undefined,names:string[]){
  const primary=recentMeasure(text),secondary=recentMeasure(local)
  if(!last||!primary||!secondary||/最[低少小]/u.test(text)!==/最[低少小]/u.test(local))return
  for(const spoken of [primary,secondary]){
    const matches=names.filter(name=>sameMeasure(spoken,name))
    if(matches.length!==1||matches[0]!==last)return
  }
  return text.replace(/[\s，,。]/gu,'').replace(primary,()=>last)
}

export function matchesTopic(text:string,subjects:string[]){
  const subject=rankingDimension(text)
  if(!subject)return false
  return recentMeasure(text)?subjects.some(word=>sameMeasure(subject,word)):subjects.some(word=>subject.includes(word))
}

export function rankingDimension(text:string){
  const recent=recentMeasure(text)
  if(recent)return recent
  const words=inspectionText(text)
  const dimension=rank.exec(words)?.[1]
  if(dimension)return dimension
  // On-device ASR may collapse 哪 + classifier into a homophone. This
  // only admits a read with an explicit quantity and a live sheet topic.
  if(!/^[\p{Script=Han}]{4,24}最[高低多少大小](?:具体|大约|大概)?是?多少[?？]?$/u.test(words))return
  const sound=pinyin(words.slice(0,2),{toneType:'none'})
  if(sounds.has(sound))return words.slice(2,words.lastIndexOf('最'))
}
export function tableSubjects(previous:string){
  const terms:string[]=[]
  const context=previous.replace(/[\s，,。]/gu,'').replace(/([行列])较(?=[\p{Script=Han}]{2,16}用公式)/u,'$1叫')
  // Require the earlier utterance to name the dimension or the metric,
  // never a generic interrogative, operation or order word.
  for(const anchor of context.matchAll(/(?=(?:每[个家项组笔行列种]|各[个家项组]|按|叫|称为|名为|取名|命名为|比较)([\p{Script=Han}A-Za-z]{2,18}))/gu)){
    const term=anchor[1]!.split(/逐[行列条项笔个]|每[行列笔项组个家条]都?用公式|的|减|加|乘|除|用(?=公式|来|于)|跟|和|与|进行|分别/u)[0]!
    if(term.length>=2){
      terms.push(term)
      const name=/加起来|相加|加上|求和/u.test(context)?sumLabel(term):term
      if(name!==term)terms.push(name)
    }
  }
  return terms
}
const groupRank=/^这(?:几[家组个条项座次批位站]|些)[\p{Script=Han}]{1,9}?[里中]哪[家组个条项座次批位站]的?[\p{Script=Han}A-Za-z]{2,16}最[高低多少大小][啊呀呢]?[？?]?(?:还有|有|大概|是)?(?:多少|几)[\p{Script=Han}]{0,5}[？?]?$/u
// “Which … the most? How many did they …?” can repeat the same
// predicate. Treat it as one reduction only when the second verb is
// already in the first clause. Keep both clauses for header binding.
function repeatedPredicate(words:string){
  const m=/^(.*最[高低多少大小])[？?]?(\p{Script=Han}{1,4})了(?:多少|几)[\p{Script=Han}]{0,4}[?？]?$/u.exec(words)
  if(!m||!rank.test(m[1]!))return false
  const verb=m[2]!
  return Array.from(m[1]!.matchAll(/出去的|出来的|掉的|完的/gu)).some(hit=>{
    const word=m[1]!.slice(Math.max(0,hit.index-verb.length),hit.index)
    return word.length===verb.length&&pinyin(word,{toneType:'num'})===pinyin(verb,{toneType:'num'})
  })
}

export function totalQuestion(text:string){
  const words=inspectionText(protectedTableRead(text)??text)
  // Allow the same complete question with a polite address. Do not
  // admit a fragment, a range qualifier or a second request as a unit.
  const body=words.replace(/^(?:顺便|先|再|另外|你|您)*(?:请你?|麻烦你?|帮我|帮忙|替我|给我|劳驾)+(?:算算?|计算|统计|核对|看看?|查查?|找找?)(?:一下|一遍)?/u,'')
  return total.test(words)||grouped.test(body)||groupRank.test(body)||body!==words&&(rank.test(body)||repeatedPredicate(body))
}
