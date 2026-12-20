import { pinyin } from 'pinyin-pro'
import { spokenOrdinal } from '../../shared/command-navigation'

// The early speech gate, style reader and edit binder share the same
// semantic roles. Editing still requires a live target and a scoped plan.
export const names:Record<string,string>={title:'页标题',heading:'栏目小标题',subtitle:'副标题',body:'正文',chartTitle:'图表标题',
  caption:'图注',date:'日期',byline:'署名',kicker:'章节编号',footer:'页脚'}
const roles:[string,RegExp][]=[
  ['subtitle',/副标[题提]|副题|\bsubtitle\b/iu],
  ['chartTitle',/(?:图表?|柱状图|饼图|折线图)(?:上[方面边]?)?(?:那[个行])?的?(?:小?标题|题目)|图题|chart title/iu],
  ['heading',/小标题|栏[目框]?名|栏(?:目)?的?标题|内文标题|模块标题|分标题|段落标题|\bheading\b/iu],
  ['kicker',/章节(?:号|编号)|章号/iu],
  ['footer',/页脚|页面底部|footer/iu],
  ['date',/日期|汇报时间|落款时间|\bdate\b/iu],
  ['byline',/署名|汇报人|报告人|演讲人|作者|\bauthor\b/iu],
  ['caption',/图注|表注|图表?(?:下方|下面|底下)(?:的|那行)?(?:来源|注释|说明)|图例说明|来源说明|\bcaption\b/iu],
  ['body',/正文|内文(?!标题)|段落(?!标题)|\bbody\b/iu],
  ['title',/标题|题目|\btitle\b/iu]
]
// Page, role and column references inside a replacement are dictation.
// Keep all clauses of a compound request for the scoped planner.
export function fieldTarget(text:string){
  const rest=text.replace(/[“「《"][^”」》"]*[”」》"]/gu,'')
  if((rest.match(/改成|换成|写成|替换为|改为|修改为/gu)?.length??0)>1||/分别|同时|[，,](?:再|把|并|还|顺便|然后|给|将|为|接着)/u.test(rest))return rest
  return rest.split(/改成|换成|写成|替换为|改为|命名为|改叫|改名叫|修改为|更名为/u,1)[0]!
}

// Recover an ordinal page address before a field, never inside the
// dictated replacement. Agreement does not provide a page the speaker
// did not name. Downstream parsing still verifies the actual page list.
export function pageAddress(text:string,witness:string){
  const prefix=/^((?:(?:麻烦你?|请你?|帮我|给我|替我|先|再|把|将|在|给|[，, ])*)(?:倒数)?第([零一二两三四五六七八九十\d]+))[，, ]*(\p{Script=Han})[，, ]*(?=的?(?:[左右](?:栏|边|侧|列)的?)?(?:[主副大小页]?标题|正文|内文|图题|图注|日期|署名|栏目|备注|演讲备注))/u
  const a=prefix.exec(text),b=prefix.exec(witness)
  if(!a||!b||a[2]!==b[2]||a[1]!.includes('倒数')!==b[1]!.includes('倒数')||
     ![a,b].every(m=>pinyin(m[3]!,{toneType:'num'})==='ye4'))return text
  return a[1]+'页'+text.slice(a[0].length)
}

// Use the second reading only as evidence for a complete field address.
// Both transcripts must pronounce the same word at the same position.
// No change to quoted text, left/right, numbers, or the dictated payload.
export function corroborateField(text:string,witness:string){
  if(text===witness||text.length>220||witness.length>220||/[“「"《]/u.test(text+witness))return text
  const prefix=(s:string)=>s.split(assignment,1)[0]!
  const address=prefix(text),other=prefix(witness)
  const compact=(s:string)=>s.replace(/[\s，,。、]/gu,'')
  const words=compact(address),reading=compact(other)
  // A visual locator is part of the address only when it precedes an
  // explicit page-title role. Require a literal classifier in one reading.
  const loc=/(?:顶部|上面|上方|上边)(?:那|这)(?:一|1)?(行|排)(?=的?[大主页]标题$)/u.exec(reading)
  if(loc&&words.length===reading.length){
    const offset=loc.index+loc[0].length-1
    if(words.slice(0,offset)===reading.slice(0,offset)&&words.slice(offset+1)===reading.slice(offset+1)&&
       /^\p{Script=Han}$/u.test(words[offset]!)&&
       pinyin(words[offset]!,{toneType:'num'})===pinyin(loc[1]!,{toneType:'num'}))return reading+text.slice(address.length)
  }
  // Require a literal side and an otherwise identical address. Only
  // the suffix of the side can be repaired, never the side itself.
  for(const match of reading.matchAll(/[左右](?:手边|半边|侧|栏|列|边)/gu)){
    const start=match.index+1,end=start+match[0].length-1
    const suffix=words.slice(start,end),expected=reading.slice(start,end)
    if(suffix!==expected&&words.slice(0,start)===reading.slice(0,start)&&words.slice(end)===reading.slice(end)&&
       /^\p{Script=Han}+$/u.test(suffix)&&!/[左右]/u.test(suffix)&&
       pinyin(suffix,{toneType:'num'})===pinyin(expected,{toneType:'num'}))return reading+text.slice(address.length)
  }
  for(const [role,pattern] of roles){
    if(role==='title'||pattern.test(words))continue
    const match=pattern.exec(reading)
    if(!match||!/^\p{Script=Han}{2,12}$/u.test(match[0]))continue
    const start=match.index,word=words.slice(start,start+match[0].length)
    if(words.slice(0,start)!==reading.slice(0,start)||!address.includes(word)||words.indexOf(word)!==start||
       address.indexOf(word)!==address.lastIndexOf(word)||word.length!==match[0].length||
       !/^\p{Script=Han}+$/u.test(word)||/[左右零一二两三四五六七八九十]/u.test(word+match[0])||
       pinyin(word,{toneType:'none'})!==pinyin(match[0],{toneType:'none'}))continue
    const explicit=roles.find(([,rx])=>rx.test(word))?.[0]
    if(explicit&&explicit!=='title'||/^[主大页]标题/u.test(word))continue
    return address.replace(word,match[0])+text.slice(address.length)
  }
  return text
}

export function requestedRoles(text:string){
  const edits=fieldEdits(text)
  if(edits)return new Set(edits.map(e=>e.role))
  let rest=fieldTarget(text)
  const wanted=new Set<string>()
  for(const [role,pattern] of roles){
    if(!pattern.test(rest))continue
    wanted.add(role)
    rest=rest.replace(new RegExp(pattern,'giu'),'')
  }
  return wanted
}

export const hasPresentationField=(text:string)=>roles.some(([,pattern])=>pattern.test(text))

// ASR may split a field name at a punctuation mark or substitute another
// character with the same sound. Resolve only the fixed editor vocabulary
// during inspection. Never return corrected dictation or write permissions.
const fieldTerms=[...Object.values(names),'小标题','主标题','内文标题','表注','标题','汇报人']
  .sort((a,b)=>b.length-a.length)
const readings=fieldTerms.map(term=>({term,sounds:pinyin(term,{type:'array',toneType:'none'})}))
export function readingRoles(text:string){
  if(text.length>160||/[“「《"]|改成|改为|换成|写成|替换|重写|新建|输入|键入/u.test(text))return requestedRoles(text)
  const words=Array.from(text.replace(/[\s，,。、：:]/gu,''))
  const sounds=pinyin(words.join(''),{type:'array',toneType:'none',nonZh:'spaced'})
  if(sounds.length!==words.length)return requestedRoles(text)
  let resolved=''
  for(let i=0;i<words.length;){
    const match=readings.find(entry=>entry.sounds.every((syllable,k)=>sounds[i+k]===syllable))
    if(match){resolved+=match.term;i+=match.sounds.length}
    else resolved+=words[i++]
  }
  return requestedRoles(resolved)
}

// A grammatical brief describes the desired result. It must never be
// pasted verbatim just because it follows “改成”. Quoted copy is explicit.
const interrogative=/(?:疑问句|设问句?|反问句?|问句|提问的?(?:形式|语气)|(?:一个|一句)问题)/u
export function describesRewrite(payload:string){
  if(/^[“「"][^”」"]+[”」"]$/u.test(payload.trim()))return false
  if (/^(?:更|尽量|稍微|比较|特别|相对|偏|适合|贴合|面向|给|符合|针对|让|以|偏向)?[\p{Script=Han}]{1,22}(?:的|用|式)(?:说法|写法|表述|表达|语气|口吻|措辞|版本|风格|讲法)$/u.test(payload.trim()) ||
      /^(?:更|稍微|再)?[\p{Script=Han}]{2,12}(?:一点|一些|一点儿)$/u.test(payload.trim()))return true
  return interrogative.test(payload)||/^(?:给|针对|面向|供)?[\p{Script=Han}]{2,18}(?:的|用)版本[。！!]?$/u.test(payload.trim())||/(?:陈述|肯定|否定|祈使|感叹|倒装|排比|被动|主动)句|(?:意思|含义|大意|主题|核心|重点|想表达的?)(?:大概|就|主要)?是|(?:表达|体现|突出|强调|传达|围绕|说明)(?:出|一下|的是)|(?:简洁|通俗|口语|书面|有力|吸引人|更短)(?:化|点|一些|一点|的)?(?:表达|说法|形式|语气|文字|措辞|标题)|(?:一[种句个段]|用)[^，。]{0,12}(?:说法|写法|表述|口吻|文案)|[一二两三四五六七八九十百\d]+个?字(?:以内|左右|以下|的)/u.test(payload)
}

export function validateRewrittenCopy(instruction:string,value:string){
  const brief=instruction.split(assignment).at(-1)?.trim().replace(/[。.！!]$/u,'')
  if(!brief||!describesRewrite(brief))return
  const result=value.trim()
  if(describesRewrite(result)||/^(?:改成|改为|换成|修改为|新标题[：:]|可以改|建议改|我(?:将|会|已))/u.test(result)||
    interrogative.test(brief)&&!/[?？][”」"]?$/u.test(result))
    throw Error('改写结果仍含指令或不符合要求，已保留原文')
}

const digits='零一二三四五六七八九'
const count=/(?<![零一二两三四五六七八九十百千万\d.点])([一二三四五六七八九]?十[一二三四五六七八九]?|[1-9]\d|[零一二两三四五六七八九\d])([ \t\u00a0]*)(?=[个台件份家本条张次人支只位班把副辆艘间套名根箱瓶册组场座枚项批])/gu
const numberOf=(d:string)=>String(spokenOrdinal(d))
function hanCount(n:number):string{
  if(n<10)return digits[n]!
  return (n<20?'':digits[Math.floor(n/10)]!)+'十'+(n%10?digits[n%10]!:'')
}

// A bare spoken number must land on a complete quantity, not on
// part of a code, decimal, range, ordinal, negative value or year.
// Both recognizers have already agreed on source and destination.
// Keep the text's numeral convention, spacing, unit and punctuation.
export function spokenCount(s: string) {
  if (!/^(?:[1-9]\d?|[一二两三四五六七八九]|[二三四五六七八九]?十[一二三四五六七八九]?)$/u.test(s)) return
  const n = spokenOrdinal(s)
  if (n && n > 0 && n < 100) return n
}
export function countTokens(text: string, from: number) {
  return [...text.matchAll(/[零〇一二两三四五六七八九十百千万亿\d]+/gu)].filter((m) => spokenCount(m[0]) === from)
}
export function replaceCount(text: string, from: number, to: number) {
  const found = countTokens(text, from)
  if (found.length !== 1) return
  const m = found[0]!,
    a = text.slice(0, m.index),
    b = text.slice(m.index! + m[0].length)
  if (
    /[a-zA-Z.点负第零〇一二两三四五六七八九十百千万亿\d%+-\/:：−–—~至到]\s*$/u.test(a) ||
    /\d[,，]\s*$/u.test(a) ||
    /^\s*[,，]\d/u.test(b) ||
    !/^\s*(?:分钟|小时|秒|公里|千米|米|千克|公斤|吨|升|[页个台件份家本条张次人支只位班把副辆艘间套名根箱瓶册组场座枚项批天周月元户桌])/u.test(
      b,
    )
  )
    return
  const written = /^\d+$/u.test(m[0]) ? String(to) : hanCount(to)
  return a + written + b
}

// ASR renders the same spoken time as either a clock or words. Only
// compare complete whole-minute times, never a ratio or a decimal.
function compareClock(text:string){
  return text.replace(/(凌晨|清晨|早上|上午|中午|午后|下午|傍晚|晚上|夜里|今晚|明早|今晚的)[ \t]*(0?\d|1\d|2[0-3])(?:[:：]([0-5]\d)|[点时](?:(?:([0-5]?\d)分)|整)?)(?![\d.:：点半刻分])/gu,
    (_,period,hour,digital,minute)=>period+Number(hour)+'点'+Number(digital??minute??0)+'分')
}
const normalizeCount=(s:string)=>s.replace(count,(_,d)=>numberOf(d))

// When streaming ASR terminates a sentence between a digit and its
// classifier, join only two corresponding counts, never free prose.
function countPair(a:string,b:string){
  const join=(s:string)=>s.replace(/(?<=[零一二两三四五六七八九\d])[，,。]\s*(?=\p{Script=Han})/gu,'')
  const left=join(a),right=join(b)
  if(left===a&&right===b)return
  if(!/^[零一二两三四五六七八九\d]/u.test(left)||!left.match(count)||left.replace(count,'#')!==right.replace(count,'#'))return
  return {left,right}
}

// Only single counts with an explicit classifier can have two spellings.
// Match against the original UTF-16 offsets, keep the document's number
// convention and spacing, and reject repeated or partial numbers.
export function sourceFragment(source:string,from:string,to:string){
  const escape=(s:string)=>s.replace(/[.*+?^$(){}|[\]\\]/gu,'\\$&')
  const counts=[...from.matchAll(count)]
  if(!from)return
  // An exact amount is still a token. Don't splice 12 or 0.4 out of 112,
  // 12.5, 10.4 or a longer identifier made up of digits.
  let pattern=/^\d/u.test(from)?'(?<![\\d.点])':'',offset=0
  for(const match of counts){
    const n=numberOf(match[1]!)
    pattern+=escape(from.slice(offset,match.index))+String.raw`(?<![零一二两三四五六七八九十百千万\d.点])`+
      '('+n+'|'+hanCount(Number(n))+(n==='2'?'|两':'')+')([ \\t\\u00a0]*)'
    offset=match.index!+match[0].length
  }
  pattern+=escape(from.slice(offset))
  if(/\d$/u.test(from))pattern+='(?!\\d|[.点]\\d)'
  const re=new RegExp(pattern,'gu')
  const hit=re.exec(source)
  if(!hit)return
  re.lastIndex=hit.index+1
  if(re.exec(source))return {multiple:true,text:source}
  const replacement=counts.length===1&&to.replace(count,'#')===from.replace(count,'#')
    ?to.replace(count,(_,d)=>(/\d/u.test(hit[1]!)?numberOf(d):/\d/u.test(d)?hanCount(Number(d)):d)+hit[2]!):to
  return {multiple:false,text:source.slice(0,hit.index)+replacement+source.slice(hit.index+hit[0].length)}
}

// Parse complete literal assignments, not arbitrary editing instructions.
// A repeated column address starts a new clause. Quoted prose and requests
// to transform text remain the planner's responsibility.
export type FieldEdit={role:string;area?:'left'|'right';from?:string;to:string}
const assignment=/改成|换成|写成|替换为|修改为|改为/u
const column=/^([左右])(?:栏|边|手边|列|侧|半边)的?(?:(?:这|那)(?:一|1)?[段行个块栏])?/u
const preservation=/[，, ]*(?:其余|其他|其它|别的|剩下的)(?:的|内容|部分|文字|字|段落|行|栏目|对象|格式|都|就|保持|照样)*(?:原样|不变|原封不动|照旧|维持原样|(?:不用|别)(?:碰|动|改|修改))$/u

// A cover assignment with an explicit, different protected field.
// Accept only a complete literal copy. The executor needs both readings
// to agree, with at least one literal cover address.
export function protectedCover(raw:string,partial=false){
  if(raw.length>100)return
  const text=raw.replace(/\s+/gu,'').replace(/[。.]$/u,'')
  const tail=partial?/(主|副)标题(?:不[要用]?(?:改|动|碰)?)$/u:/(主|副)标题不[要用](?:改|动|碰)$/u
  const guard=tail.exec(text)
  if(!guard)return
  const body=text.slice(0,guard.index).replace(/[，,]$/u,'')
  const field=/^((?:麻烦你?|请你?|你?帮我|替我|给我)*(?:把|将)?)(封[面免])的?([主副])标题(?:改成|改为|换成|修改为|写成|替换为)[，,：:]?[\p{Script=Han}A-Za-z0-9]{1,32}$/u.exec(body)
  if(!field||field[3]===guard[1]||/不|别|先等|稍等|等等|停|取消|算了|说|然后|接着|发送|删除|点击|密码|验证码|支付|授权|转账|提交|操作|再把|顺便|到时候|还是/u.test(body))return
  // Strip the restriction on the original string, preserving spacing
  // in dictated names. Whitespace in the address may differ by decoder.
  const original=raw.replace(/[，,\s]*(?:主|副)\s*标\s*题\s*不\s*[要用]\s*(?:改|动|碰)\s*[。.]*\s*$/u,'')
  const instruction=original.replace(/封\s*[面免]/u,'封面')
  if(fieldEdits(instruction)?.length!==1)return
  return {instruction,exact:field[2]==='封面',protected:guard[1]}
}


// A speaker may fence off another semantic role at the end of a literal
// command. Only the part preceding that fence is editable. Never use the
// fenced-off noun as the target, or feed an unresolved fence to a planner.
const fieldFence=/(?:别|不要|不用)(?:把|将)/u
// The speaker can reserve a field for manual work. Detect the ownership
// clause independently of ASR punctuation; derive its noun from the same
// role vocabulary used by the editor, not the presentation's text.
const manualEnd=/(?:(?:那|这)(?:一|1)?[行栏块项段])?(?:由|留给|交给)?我(?:自己(?:来)?|来)(?:填[写上]?|改|修改|写|补[上充]?|处理|调整)(?:吧|就行)?[。.]*$/u
function reservedRole(raw:string, ending=manualEnd){
  const end=ending.exec(raw)
  if(!end)return
  const source=raw.slice(0,end.index)
  for(const [role,pattern] of roles){
    const noun=new RegExp('(?:'+pattern.source+')$','iu').exec(source)
    if(!noun)continue
    const start=role==='title'?source.slice(0,noun.index).replace(/[大主页]$/u,''):source.slice(0,noun.index)
    return {instruction:start.replace(/[，,。；; ]+$/u,''),role}
  }
}
// A trailing preservation clause may have no comma or subject boundary
// in ASR. Resolve the longest known field before considering any copy.
// A copied directive inside quotes is literal text, not a suffix.
const preserveEnd =
  /(?:先|都|也|就)?(?:不要改动?|别(?:动|碰|修改|改动?)|不(?:用|要)?(?:修改|动|碰|调整|改动?)|保持(?:原样|不变)|不变|照旧|原封不动)(?:了|哈|啊|哦|吧)?[。.!！]*$/u
export function preservedRole(raw: string) {
  if (raw.length > 200 || !assignment.test(raw)) return
  const text = raw.replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, '').trimEnd()
  const field = reservedRole(text, preserveEnd)
  if (!field) return
  const qualifiers = /(?:[，,。；;]*)(?:(?:原来|原先|之前|原有)的?)?(?:(左|右)(?:边|侧|栏|列|边栏)的?)?$/u.exec(
    field.instruction,
  )!
  const instruction = field.instruction.slice(0, qualifiers.index).replace(/[，,。；;]+$/u, '')
  return { instruction, role: field.role, side: qualifiers[1] }
}

export function hasFieldFence(text:string){
  return assignment.test(text)&&(fieldFence.test(text)||manualEnd.test(text))
}
export function protectedField(raw:string,partial=false){
  if(raw.length>200||!assignment.test(raw))return
  const tail=/[，,。 ]*((?:别|不(?:要|用)?)\s*[^，,。！？?!]{0,24})[。.]*$/u.exec(raw)
  const reserved=manualEnd.test(raw)&&reservedRole(raw)
  if(!tail&&!reserved)return
  const instruction=reserved?reserved.instruction:raw.slice(0,tail!.index).trim()
  if(/[不别]|等等|稍等|算了|停止|取消|顺便|如果|假如|说|支付|发送|密码|删除|授权|提交/u.test(instruction))return
  const edits=fieldEdits(instruction)
  if(edits?.length!==1)return
  const guard=tail?.[1]?.replace(/\s+/gu,'')??''
  const match=/^(?:别|不用|不要)(?:把|将)([\p{Script=Han}]{2,8}?)(?:也|一起|一并|都|给)*(?:修改|改动|改|换|动|碰)(?:掉|了|掉了)?$/u.exec(guard)
  const label=match?.[1]
  const role=reserved?reserved.role:label&&roles.find(([,r])=>r.exec(label)?.[0]===label)?.[0]
  if(role){
    const edited=edits[0]!.role
    if(role===edited||role==='title'&&['heading','chartTitle','subtitle'].includes(edited))return
    return {instruction,protected:'role:'+role,exact:true}
  }
  // While the address is incomplete buffer locally, never send the tail
  // or treat a prefix as permission. The final check always requires a role.
  if(partial&&/^(?:别|不[要用]?)(?:[把将][\p{Script=Han}]{0,12})?$/u.test(guard)&&
     !/别动|别再|取消|算了|等等|密码|发送|删除|支付|执行/u.test(guard))
    return {instruction,protected:'',exact:false}
}

// A "leave the rest alone" clause can narrow an already complete literal
// assignment. It cannot make an arbitrary negative sentence a command.
export function preservesOtherFields(raw:string,partial=false){
  if(raw.length>250||!/[不别]/u.test(raw))return false
  let text=raw.replace(/\s+/gu,'').replace(/[。.]$/u,'')
  if(partial)text=text.replace(/(?:不(?:用)?|别)$/u,'不用动')
  const instruction=text.replace(preservation,'')
  return instruction!==text&&!/不|别|取消|等等|算了|停止|发送|密码|验证码|支付|删除|授权|转账|提交/u.test(instruction)&&
    !!fieldEdits(instruction)
}

// An exact pair of fields is a content exchange. Leave shape moves,
// formatting, partial selections and further instructions to their own scopes.
export function pairedRoles(text:string){
  if(text.length>130||!/对调|交换|互换/u.test(text)||
    /位置|布局|顺序|移动|挪|排列|然后|顺便|接着|(?:同时|再|并)(?:把|将|改|换|调|加|补)|除非|还是|吗|呢|[?？]|选中|选区|改成|修改|替换|翻译|润色|新建|添加|补充|加粗|调整|颜色|大小|字号|字体|格式|样式/u.test(text))return
  const before=text.split(/对调|交换|互换/u)[0]!
  const after=text.slice(before.length+2).replace(/[\s，,。.！!]/gu,'')
  if(!/^(?:一下|下)?(?:文字|文本|内容)?(?:(?:其余|其他|别的|上面|下面|底下|下方|上方|剩下)的?(?:内容|文字|部分|正文|图形|图表)?(?:都)?(?:留在原地|原封不动|不变|照旧|保持原样))?$/u.test(after))return
  const roles=requestedRoles(before)
  if(roles.size!==1||!fieldPair(before))return
  return [...roles][0]
}
export function fieldPair(text:string){
  return /(?:两个|2个|两块|两行|2行|两处|两段|两条|那俩)(?:[黑白蓝红绿灰]色?的?)?(?:[主副小]?标题|栏目名|内文标题|正文|图题|图表标题|图注|表注|段落|内文)|左右|两[边栏侧]|左[侧边栏].{0,32}右[侧边栏]|右[侧边栏].{0,32}左[侧边栏]/u.test(fieldTarget(text))
}

// Quoting a piece of existing copy is also an address. No field
// classification is inferred until that fragment resolves in the editor.
export function quotedChange(raw:string){
  if(raw.length>140||/然后|顺便|(?:再|同时|并)把|选中|确认|还是|所有|如果|替换所有|全部|吗|[?？]/u.test(raw))return
  const clean=raw.replace(/[\s，,。]/gu,'')
  const match=/^(?:请你?|你?帮我|麻烦你?|给我|把|将|在)*((?:这[一张]?页|本页|当前页|封面|封底|第[一二三四五六七八九十两\d]+页))(?:上|里)?(?:的|把|将)?[“「"]?([\p{Script=Han}A-Za-z\d]{2,32}?)[”」"]?[这那](?:几个字|个词|句话|一行|段话)(换成|换乘|改成|改为|替换为)[“「"]?([\p{Script=Han}A-Za-z\d]{1,48})[”」"]?$/u.exec(clean)
  if(!match||assignment.test(match[2]!+match[4]!)||describesRewrite(match[4]!)||
     hasPresentationField(match[2]!)||/[左右](?:栏|边|侧|手|面)|帮我|把|替我|给我/u.test(match[2]!)||
     /[A-Za-z]\s+[A-Za-z]|(?:换成|换乘|改成|改为|替换为)[，,。 ]*[^，,。]+[，,。].+/u.test(raw))return
  return {page:match[1]!,from:match[2]!,verb:match[3]!,to:match[4]!}
}

export function agreedQuote(primary:string,local:string){
  const a=quotedChange(primary),b=quotedChange(local)
  if(!a||!b||a.verb==='换乘'||a.page!==b.page||a.from!==b.from||
     a.verb!==b.verb&&!(a.verb==='换成'&&b.verb==='换乘'))return
  if(a.to!==b.to&&(!/^\p{Script=Han}+$/u.test(a.to+b.to)||a.to.length!==b.to.length||
     pinyin(a.to,{toneType:'num'})!==pinyin(b.to,{toneType:'num'})))return
  return {from:a.from,to:a.to}
}

export function fieldEdits(raw:string):FieldEdit[]|undefined{
  if(hasFieldFence(raw))return
  if(raw.length<=250&&/[?？]$/u.test(raw)&&/(?:标题|题目)[，,\s]*(?:改成|换成|写成|改为|修改为|替换为)[^?？吗呢，,。；;]{0,20}(?:怎么|为什么|哪[里个儿]|什么|多少|如何|谁|何时)[^?？吗呢，,。；;]{0,20}[?？]$/u.test(raw)){
    const edits=fieldEdits(raw.slice(0,-1))
    if(edits?.length===1&&!edits[0]!.from&&['heading','title','subtitle','chartTitle'].includes(edits[0]!.role))
      return [{...edits[0]!,to:edits[0]!.to+raw.slice(-1)}]
    return
  }
  if(raw.length>250||!assignment.test(raw)||/[《》？?!！]|顺便|如果|假如|等一下|所有|分别|选择|选中|字体|字号|样式|正文格式|加粗|然后|一起|同时|语气|翻译|润色|撤销|只读|新增/u.test(raw))return
  const plain=raw.replace(/(?:[，,；;]|(?<=[”」"]))\s*(?:其他|其余|其它)(?:内容|文字|部分|格式|样式)?(?:都)?保留[。.]*$/u,'').replace(/[“「"]([^“”「」"。，,；;]{1,48})[”」"]/gu,(all,phrase)=>assignment.test(phrase)?all:phrase)
  if(/[“”「」"]/u.test(plain))return
  const words=plain.trim().replace(/[。.]\s*$/u,'').replace(preservation,'')
    .replace(/第[一1]页的?封面(?=的?[主副]?标题)/u,'封面')
    .replace(/^(?:请你?|你帮我|帮我|麻烦你?|替我|给我|先|再|接着|，|,|。| )*(?:把|将)?(?:在(?=(?:这(?:一|张)?页|当前页|本页|第[零一二两三四五六七八九十\d]+页|封面|封底)))?(?:这(?:一|张)?页|当前页|本页|第[零一二两三四五六七八九十\d]+页|封面|封底)?的?/u,'')
  // ASR may omit every comma, including the one between complete
  // left/right addresses. Never split on a position noun in the value alone.
  const clauses=words.replace(/((?:改成|换成|写成|替换为|修改为|改为)[^，,；;]{1,50}?)(?=[左右](?:栏|侧|边|手边|半边|列)的?[\p{Script=Han}]{2,6}(?:改成|换成|写成|替换为|修改为|改为))/gu,'$1，')
  // In a single assignment a pause before “把” belongs to the address.
  const parts=clauses.split(assignment).length===2?[clauses]:clauses.split(/[，,；;]\s*(?![这那](?:一句|句|个词|几个字|段|行))(?=(?:再|并|把|将)*(?:[左右](?:栏|边|手边|列|侧|半边)的?)?[\p{Script=Han}]{2,7}(?:改成|换成|写成|替换为|修改为|改为))/u)
  if(!parts.length||parts.length>6)return
  const result:FieldEdit[]=[]
  for(let i=0;i<parts.length;i++){
    const part=i?parts[i]!.replace(/^(?:再|并)?(?:把|将)?/u,''):parts[i]!
    const [target,payload,...more]=part.split(assignment)
    if(!target||!payload||more.length)return
    const areaName=column.exec(target)?.[1]
    const targetWords=target.replace(/[，, ]+$/u,'').replace(column,'')
      .replace(/^(?:顶部|上面|上方|上边)(?:那|这)(?:一|1)?(?:行|排)的?(?=[大主页]标题$)/u,'')
      .replace(/(?:麻烦你?|请你?|帮我|替我|给我)$/u,'').replace(/^(?:页内|页|大|主)(?=标题)/u,'')
    // In a spoken quotation, the old copy can itself contain "中", a
    // quantity or an action verb. Bind it as a literal precondition.
    const quote=/^([^，,]{2,12}?)(?:(?:里面?|当中|中)的?|[，, ]*(?:帮我|请你?|替我|麻烦你?|给我)?(?:把|将))([^，,；;]{1,35}?)[，, ]*(?:这|那)(?:一句话?|句话?|个词|几个字|段话?|行字)$/u.exec(targetWords)
    const scoped=/^([^，,]{2,12}?)(?:里面?|当中|中)[，, ]*(?:帮我|请你?|替我|麻烦你?|给我)?(?:把|将)([^，,；;]{1,35})$/u.exec(targetWords)
    const [label,fragment,...surplus]=(quote??scoped)?.slice(1)??targetWords.split(/(?:里面?|当中|中)的?/u)
    const role=roles.find(([,r])=>label?.match(r)?.[0]===label)?.[0]
    if(!role||surplus.length||fragment!==undefined&&(!fragment.trim()||fragment.length>35))return
    const value=payload.trim().replace(/^[，,：:]\s*/u,'')
    const pair=fragment?countPair(fragment,value):undefined
    const from=pair?.left??fragment?.trim(),to=pair?.right??value
    if(!to||to.length>50||describesRewrite(to)||/[，,。；;\n]|改一下|增加|标红|设为|格式|简短|排版|扩写|精简|风格|语气|翻译|缩写|更[加好有像]|适合|能不能|可以吗|简洁|精炼|概括|更短|简练|风趣|专业|醒目|一句|建议|突出|原来|形式|一样|正式|一点|一些|字以|左右$|保留|保持|照旧|不动|不变|帮我|改掉|就行|再[给把将加换改]|并[且把将加]|对齐|不要|别动|删|原文|的意思|换个|跟.+一样|中英文|中文|英文|同样/u.test(to))return
    // Never reinterpret a paragraph rewrite as permission to clear all
    // existing body lines, or a source attribution as arbitrary title text.
    if(!from&&!['title','heading','subtitle','chartTitle','date','byline'].includes(role))return
    result.push({role,area:areaName==='左'?'left':areaName==='右'?'right':undefined,from,to})
  }
  return result
}

// When the verb and the dictated text agree exactly, compare a closed
// vocabulary of bound page/field nouns by sound. Never repair a number,
// a direction, arbitrary prose, or a disagreement between actual fields.
export function alignSpokenTarget(cloud:string,local:string){
  if(!fieldEdits(cloud))return local
  return alignCoverAddress(cloud,local)
}

export function alignCoverAddress(cloud:string,local:string){
  if(cloud===local||cloud.length>180||!assignment.test(cloud))return local
  const compact=(s:string)=>s.replace(/\s+/gu,'').replace(/[。.]$/u,'')
  const a=compact(cloud),b=compact(local)
  const loc=/^(?:请你?|麻烦你?|帮我|给我|替我|把|将)*((?:封面|封底|首页)的?(?:主标题|大标题|副标题|标题|日期|署名))(?=(?:麻烦你?|请你?|帮我|给我|替我)?(?:写成|换成|改为|改成|替换为|修改为))/u.exec(a)
  if(!loc||a.length!==b.length)return local
  const start=a.indexOf(loc[1]!),end=start+loc[1]!.length
  if(a.slice(0,start)!==b.slice(0,start)||a.slice(end)!==b.slice(end))return local
  const word=b.slice(start,end)
  if(!/^\p{Script=Han}+$/u.test(word)||pinyin(word,{toneType:'none'})!==pinyin(loc[1]!,{toneType:'none'}))return local
  return b.slice(0,start)+loc[1]+b.slice(end)
}

const quantities=(value:string)=>normalizeCount(compareClock(value)).match(/[-−]?\d+(?:[.．]\d+)?%?/gu)??[]

// A classifier can disappear into a digit. When that also prevents
// parsing the edit, explain the disagreement without granting a retry.
export function disputedEditNumbers(cloud:string,local:string){
  if(![cloud,local].every(s=>assignment.test(s)&&hasPresentationField(s)))return false
  const values=(s:string)=>quantities(s.replace(/第\s*\d+\s*页/gu,''))
  const a=values(cloud),b=values(local)
  return a.length>0&&b.length>0&&a.join()!==b.join()
}

// A conflict in a numeric value must not fall back to a generated rewrite.
export function conflictingQuantities(cloud:string,local:string){
  const a=fieldEdits(cloud),b=fieldEdits(local)
  if(!a||!b||a.length!==b.length)return false
  return a.some((e,i)=>[e.from??'',e.to].some((part,k)=>{
    const first=quantities(part),second=quantities(k?b[i]!.to:b[i]!.from??'')
    return first.length&&second.length&&first.join()!==second.join()
  }))
}

// Both readings must retain the literal values. Page numbers are checked by parseScope.
export function agreedFieldText(cloud:string,local:string){
  // A pause can produce a comma inside a short, unquoted heading. Only
  // discard it if the other reading supplied the identical uninterrupted
  // phrase. This never removes a dictated character, number or quote.
  const phrase=fieldEdits(cloud)?cloud:cloud.replace(/((?:改成|修改为|写成|换成|改为)[，,：: ]*)([\p{Script=Han}]{1,10})[，,]([\p{Script=Han}]{1,10})([。.]?)$/u,
    (all,verb,a,b,end)=>a.length+b.length<=12&&local.includes(a+b)&&a.length!==b.length?verb+a+b+end:all)
  const fields=fieldEdits(phrase)
  if(!fields||phrase!==cloud&&(fields.length!==1||fields[0]?.from||
     !['title','subtitle','heading','chartTitle'].includes(fields[0]!.role)))return
  // parseScope independently compares the actual page numbers. Do not
  // normalize digits inside the new words or a quoted source fragment.
  const compact=(value:string)=>compareClock(value).replace(/(?<=\d)[.．](?=\d)/gu,'点').replace(/[\s，,。；;：:.]/gu,'')
    .replace(/^((?:请你?|你帮我|帮我|替我|麻烦你?|给我|先|接着|再)*(?:把|将)?第)[一二两三四五六七八九十\d]+页/u,'$1#页')
  const a=compact(phrase),b=compact(local)
  if(a===b)return phrase
  // Compare fully parsed changes, not the surrounding courtesy and
  // assignment verb. Coordinates and role must still match independently.
  const alternate = fieldEdits(local)
  if (
    alternate &&
    fields.length === alternate.length &&
    !/[？?]|保留|不变|照旧|原样|别动|不动/u.test(phrase + local) &&
    fields.every((part, i) => {
      const other = alternate[i]!
      return part.role === other.role && part.area === other.area && part.from === other.from && part.to === other.to
    })
  )
    return phrase
  if(fields.length===1&&/[?？]/u.test(phrase+local)&&fieldEdits(local)?.length===1&&
     a.replace(/[?？]$/u,'')===b.replace(/[?？]$/u,''))return phrase
  // One recognizer may suppress a spoken 儿 suffix in demonstratives.
  // Keep a witnessed syllable in literal copy, never in a selector.
  if(fields.length===1&&!fields[0]!.from&&fieldEdits(local)?.length===1){
    const longer=a.length>b.length?phrase:local,shorter=longer===phrase?b:a
    const offset=longer.search(assignment)+2
    if(offset>=2&&compact(longer).length===shorter.length+1&&
       compact(longer.slice(0,offset)+longer.slice(offset).replace(/([哪这那])儿/u,'$1'))===shorter)return longer
  }
  // A missing pause between *two complete* title assignments is common.
  // Match both field addresses literally and every syllable with its tone.
  // Use the primary spelling intact. Never guess quantities or directions.
  if(fields.length===2&&new Set(fields.map(e=>e.role)).size===2&&
     fields.every(e=>!e.area&&!e.from&&['title','subtitle','chartTitle','heading'].includes(e.role))&&
     a.length===b.length&&a.length<112&&/^[\p{Script=Han}#]+$/u.test(a+b)){
    const diffs=[...a].flatMap((ch,i)=>ch===b[i]?[]:[ch,b[i]!])
    if(diffs.length<=4&&!/[零一二三四五六七八九十两百千万亿左中右上下东西南北不没别无非]/u.test(diffs.join(''))&&
       !/[前后](?:面|方|页|栏|段|侧|边|列|行|者|移)|[向往][前后]/u.test(a+b)&&
       pinyin(a,{toneType:'num'})===pinyin(b,{toneType:'num'})){
      const labels=a.split(assignment)
      const boundary=labels[1]?.slice(fields[0]!.to.length)
      if(labels[0]&&boundary&&b.startsWith(labels[0])&&
          b.startsWith(boundary,labels[0].length+2+fields[0]!.to.length))return phrase
    }
  }
  // Seed may return digits for a spoken count. Only accept another
  // rendering if both readings agree about the count and its unit and
  // there is an existing phrase to match inside the document.
  if(fields.length===1&&fields[0]?.from&&normalizeCount(a)===normalizeCount(b)&&fieldEdits(local)?.[0]?.from)
    return local
  const parts=cloud.split(assignment)
  if(parts.length!==fields.length+1)return
  let pos=0
  for(const m of a.matchAll(/[左右]栏(?=的?(?:小标题|正文|标题|图注|内文|图表标题))/gu)){
    const start=m.index!
    if(a.slice(pos,start+1)!==b.slice(pos,start+1)||pinyin(b[start+1]??'',{toneType:'none'})!=='lan')return
    pos=start+2
  }
  if(pos>0&&a.slice(pos)===b.slice(pos))return phrase
}
