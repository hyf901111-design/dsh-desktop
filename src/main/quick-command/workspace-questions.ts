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
const rank=/^哪[一1]?[个项组家行列笔类次场道种条位批站轮台]([\p{Script=Han}A-Za-z]{2,22})最([高低多少大小])(?:[?？]?(?:还[有剩]|[一总]共|有|大概|具体是?|大约|是|剩(?:下)?)?(?:多少|几|多大|多高|多低|多长)[^?？]{0,16})?[?？。]?$/u
const total=/^(?:顺便|先|再|接着|另外|然后|你|您)*(?:请你?|麻烦你?|帮我|替我|给我|劳驾)+(?:算|统计|计算|核对|看|查).{1,50}(?:总共|一共|总计|合计|加在一起|加起来|平均).{0,28}(?:多少|几[个人项家件笔]).{0,8}$/u
function inspectionText(text:string){
  if(text.length>112)return ''
  const s=text.replace(/[\s，,。]/gu,'')
  return forbidden.test(s)||/加[个一列行]|再把|然后|接下来|接着把|表头|高亮|标[红蓝绿黄记注出]|格式|填写|清除|换成|导入|排序|筛选|附上|合并|插入|移到|画|图|公式|撤销|撤回|发给|创建|设置|运行|能否|别|不许|不要|猜猜|假如|你说|谁说|有人说|[“「"]/u.test(s)?'':s
}
export function rankingDimension(text:string){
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
  const context=previous.replace(/[\s，,。]/gu,'')
  // Require the earlier utterance to name the dimension or the metric,
  // never a generic interrogative, operation or order word.
  for(const anchor of context.matchAll(/(?=(?:每[个家项组笔行列种]|各[个家项组]|按|叫|称为|名为|取名|命名为|比较)([\p{Script=Han}A-Za-z]{2,18}))/gu)){
    const term=anchor[1]!.split(/逐[行列条项笔个]|的|减|加|乘|除|用|跟|和|与|进行|分别/u)[0]!
    if(term.length>=2){
      terms.push(term)
      const name=/加起来|相加|加上|求和/u.test(context)?sumLabel(term):term
      if(name!==term)terms.push(name)
    }
  }
  return terms
}
export const totalQuestion=(text:string)=>total.test(inspectionText(text))
