import { pinyin } from 'pinyin-pro'
import { describesRewrite, fieldEdits, fieldTarget, requestedRoles } from './workspace-fields'

// Resolve a spoken colour against the inspected text run. Keep near-neutral
// inks out of the hue wheel and never use theme names as evidence.
export function inkFamily(hex?:string){
  if(!hex||!/^#(?:[\da-f]{3}|[\da-f]{6})$/iu.test(hex))return
  const rgb=hex.length===4?hex.slice(1).replace(/./gu,'$&$&'):hex.slice(1)
  const [r,g,b]=[parseInt(rgb.slice(0,2),16),parseInt(rgb.slice(2,4),16),parseInt(rgb.slice(4),16)] as const
  const max=Math.max(r,g,b),min=Math.min(r,g,b),chroma=max-min
  if(chroma<18)return max<=30?'黑':min>=230?'白':'灰'
  if(chroma<max*.18||max<38)return
  const h=((max===r?(g-b)/chroma:max===g?2+(b-r)/chroma:4+(r-g)/chroma)*60+360)%360
  if(h<16||h>=346)return '红'
  if(h<44)return '橙'
  if(h<70)return '黄'
  if(h<162)return '绿'
  if(h<193)return '青'
  if(h<258)return '蓝'
  return h<307?'紫':'粉'
}

const qualifier=/[，,。 ]*(左|右)(?:边|侧|栏|列|手边|半边)(?:的)?(?:文[字案]|内容|标题|小标题|正文|那[行段])?(?:就|都|还|要)*(?:原样保留|保留原样|保持原样|维持原样|保持不变|原封不动|照旧|(?:不用|别)(?:碰|改|修改))(?:啊|呀|哦|吧|就好|就行)?[。.！!]*$/u
const sides=(instruction:string)=>[...new Set(instruction.match(/[左右](?=边|侧|栏|列|手边|半边)/gu)??[])]
const change=/改成|换成|修改为|改为|写成|替换为/u

// An ASR transcript need not have a comma before "keep the other
// column". Require a single assignment, an explicit opposite side and
// a nonempty payload. Do not strip a quotation or infer a missing side.
export function protectedAssignment(text:string){
  const tail=qualifier.exec(text)
  if(!tail||!change.test(text)||text.length>240)return text
  const instruction=text.slice(0,tail.index).trim()
  const [target,copy,...extra]=instruction.split(change)
  const areas=sides(target??'')
  if(!copy?.trim()||extra.length||areas.length!==1||areas[0]===tail[1]||/[“「"][^”」"]*$/u.test(copy))
    throw Error('保留范围与修改范围不明确，请分别说明两栏')
  return instruction
}

// Admission alone cannot grant a new scope. Negative tails need one
// literal replacement on the opposite side in both readings.
export function protectedColumn(raw:string){
  if(raw.length>240||!/(?:不用|别)(?:碰|改|修改)[。.！!]*$/u.test(raw))return
  const text=raw.trim()
  const tail=qualifier.exec(text)
  if(!tail)return
  const instruction=text.slice(0,tail.index)
  if(/[不别]|等等|稍等|算了|停止|取消|顺便|如果|假如|说|支付|发送|密码|删除|授权|提交/u.test(instruction))return
  const fields=fieldEdits(instruction)
  if(fields?.length!==1||fields[0]?.area!==(tail[1]==='左'?'right':'left'))return
  return {instruction,exact:true,protected:tail[1]}
}

export function inkReference(raw:string){
  const address=fieldTarget(raw)
  const ink=[...new Set(Array.from(address.matchAll(/([黑白灰红橙黄绿青蓝紫粉])(?:色(?=的|那|这|[字文]|[大小主副]?标题|正文)|(?=字))/gu),m=>m[1]!))]
  if(ink.length!==1)return
  const areas=sides(address)
  return {ink:ink[0]!,area:areas.length===1?areas[0]==='左'?'left':'right':undefined}
}

// Only an explicit assignment to a field may take the short local path.
// Neither a request to recolour text nor a writing brief is literal copy.
export function visualAssignment(raw:string,witness=false){
  if(raw.length>150||/[？?]|是否|如果|假设|比如|选中|选区|同时|顺便|然后|请问|为什么|能不能|怎么|可否|是不是/u.test(raw))return
  const [address,copy,...extra]=raw.split(change)
  if(!address||!copy||extra.length)return
  const ref=inkReference(address)
  if(!ref)return
  const role=requestedRoles(address)
  const syntax=address.replace(/^([左右])栏，/u,'').replace(/[\s，,。]/gu,'')
    .replace(/^(?:请你?|麻烦你?|你?帮我|先|再|替我|给我|把|将|在)*(?:(?:第[一二三四五六七八九十两\d]+|当前|本|这[一张]?)页|封[面底])?的?/u,'')
    .replace(/^[左右](?:边|侧|栏|列|手边|半边)的?/u,'')
    .replace(/^[黑白灰红橙黄绿青蓝紫粉]色?的?(?:[那这](?:一|1)?)?/u,'')
  const line=/^(?:行|行字|行文字|文字|字|文本|段|段话|段文字)$/u.test(syntax)||witness&&syntax.length===1&&pinyin(syntax,{toneType:'num'})===pinyin('行',{toneType:'num'})
  if(!line&&!(role.size===1&&/^(?:[主副大小页]?标题|栏目名|正文|内文|图注|图题|图表标题|署名|日期)$/u.test(syntax)))return
  const value=copy.trim().replace(/^[，,：:]\s*/u,'').replace(/[。.]$/u,'')
  if(!value||value.length>50||describesRewrite(value)||/[，,；;。\n]|样式|字号|字体|格式|改成|保留|原样|保持|不变|翻译|缩短|精简|加粗|颜色|对齐|换个|更加|改为|意思|说法|帮我|设为|然后|再[改把加换]|照旧|别动|改掉|一[种句段个]|字以内|更大|更小|[红蓝绿黑灰黄白青橙紫粉]色$/u.test(value))return
  return {...ref,role:[...role][0],line,value:value.replace(/^[“「"](.+)[”」"]$/u,'$1')}
}
