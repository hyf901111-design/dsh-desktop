import { slideControl } from './slide-request'
import { tableControl } from './table-request'
import { pinyin } from 'pinyin-pro'
import { protectedTableRead } from './workspace-questions'
import { sheetUndoKind, undoWrite } from './workspace-tables'
import { protectedColumn } from './workspace-visual'
import { hasPresentationField, protectedCover, protectedField, requestedRoles } from './workspace-fields'

// Parse a narrow, typed envelope around a document command. At admission
// time it separates a document address from a preservation clause or note.
// It never supplies a page, action, or literal from the other transcript.
const compact=(s:string)=>s.replace(/\s+/gu,'').replace(/[。.]$/u,'')
const restore=/(?:恢复|还原|改回|调回|复原|重置|套回)/u
const protectedCopy=/[，,、]*(?:请)?(?:不要|别|不用)(?:修改|更改|改变|改动|改|动|碰)(?:原有的?|原来?的?)?(?:文字|文案|字|内容|原文|正文|字句|文本)(?:了)?$/u
const properties=[
  ['size',/字号|几号字|字的?大小|字体大小/u],['weight',/字重|粗细|粗体|加粗/u],
  ['color',/颜色|字色/u],['align',/对齐/u],['font',/字体(?!大小|颜色|粗细)|字型/u]
] as const
export function styleProperties(s:string){
  return properties.filter(([,pattern])=>pattern.test(s)).map(([key])=>key)
}
export function styleInstruction(raw:string){
  if(!restore.test(raw)||raw.length>150)return
  const text=compact(raw).replace(protectedCopy,'')
  if(!/样式|模板|母[板版]|规范|默认|标准|格式/u.test(text)&&!styleProperties(text).length)return
  if(/[不别没吗呢?？]|撤销|取消|先等|如果|以前|同时|并且|然后|改成|改为|换成|替换|润色|重写|改文字|发[送给到]|删|添加|打开|点击|插入|保存|填写|写成|输入|[0-9一二三四五六七八九十]+[磅号]/u.test(text))return
  if(!hasPresentationField(text)||requestedRoles(text).size!==1)return
  return text
}

// If the local recognizer has only reached "别改…" hold the audio
// locally. Only the *complete* qualification can authorize a stream.
export function unfinishedQualification(raw:string){
  if(raw.length>200)return false
  if(protectedField(raw,true))return true
  const words=compact(raw)
  const keep=/(?:[，,]?)((?:刚才|刚刚|上一步)(?:[加算填写](?:出|出来|上|入)?(?:的[那这]?(?:一|几)?[\p{Script=Han}]?(?:留|保|保留)?)?)?)$/u.exec(words)
  if(keep&&sheetUndoKind(words.slice(0,keep.index))==='addChart')return true
  const base=words.replace(/[，,]*(?:别|不[用要]?)(?:修|更|改|改变|修改|更改|改动|动|碰)?(?:原来?的?|原有的?|文|内|字|正|文案)?$/u,'')
  return base!==words&&!!styleInstruction(base)
}

// The prefix must explicitly ask for a speaker note on an addressed slide.
// Never parse a reminder to do something else as an instruction to the UI.
const noteStart=/^((?:(?:麻烦你?|请你?|替我|帮我|给我|先|再|然后|接着)[，,]*)*(?:为|往|在|给)?(?:最后一页|末页|这(?:一|张)?页|当前页|本页|第[一二三四五六七八九十两\d]+页|封面页?|首页|封底页?)(?:上|里)?(?:给我|帮我|请|麻烦)?(?:添[加上]?|补[上充]?|加[上个]?|写[上入]?|追加)(?:一|1)?(?:小?段|个|句|条)?([\p{Script=Han}]{0,4})备注)(.*)$/u
const noteLabels=new Set(['讲者','演讲','演讲者','演示者','讲解','发言人','放映','演示','演说者'].map(s=>pinyin(s,{toneType:'none'})))
const reminder=/^(?:[\p{Script=Han}\d]{2,24}(?:的时候|之后|之前|时)[，, ]*)?(?:提醒(?:我|自己|大家)|记得|别忘|注意|请记住|务必)/u

// The locally detected note and the account transcript must agree about
// the reminder. Permit one uncertain syllable in a longer time clause,
// never an amount, direction, negation, or the action being dictated.
export function sameReminder(main:string,local:string){
  const clean=(s:string)=>s.replace(/[，,。.!！\s]/gu,'')
  const a=clean(main),b=clean(local)
  if(a===b)return true
  if(a.length!==b.length||a.length<10||a.length>120)return false
  // Keep Seed's spelling for a dictated reminder. The witness may
  // choose a homophone or a different reading of a polyphone. Bound
  // the disagreement to one short word, never a quantity or negation.
  const changed=Array.from(a, (ch,i)=>ch===b[i]?-1:i).filter(i=>i>=0)
  if(changed.length&&changed.length<=2&&changed[0]!>=4&&changed.at(-1)!-changed[0]!<=1&&
     changed.every(i=>{
       const pair=a[i]!+b[i]!
       if(!/^\p{Script=Han}{2}$/u.test(pair)||immutable.test(pair)||/[请问说谁姓叫名]/u.test(pair))return false
       const variants=(ch:string)=>pinyin(ch,{type:'array',toneType:'num',multiple:true})
       const second=variants(b[i]!)
       return variants(a[i]!).some(sound=>second.includes(sound))
     }))return true
  if(a.length<12)return false
  const prefix=(s:string)=>/^([\p{Script=Han}]{2,24})(?:的时候|之前|之后|时)(?:提醒|记得|别忘|注意|请记住|务必)/u.exec(s)?.[1]
  const x=prefix(a),y=prefix(b)
  if(!x||!y||x.length!==y.length||a.slice(x.length)!==b.slice(y.length))return false
  const diff=Array.from(x).filter((ch,i)=>ch!==y[i])
  const protectedPart=(s:string)=>s.match(/[零一二两三四五六七八九十百千万亿点左右前后东西南北上下正负不别无非没]/gu)?.join('')
  return diff.length===1&&protectedPart(x)===protectedPart(y)
}

// A polite particle after an unquoted dictated question belongs to the
// command only if both final readings place it after the same field verb.
// Preserve quoted text, proper nouns ending in 吧, and yes/no proposals.
export function titleRequest(text:string,witness:string){
  if(text.length>180||witness.length>180||/[「“"《」”》]|原样|照写|逐字|撤回|算了/u.test(text+witness))return text
  const parse=(s:string)=>/(标题|题目)[，, ]*(改成|写成|换成|改为|替换为)[，,：: ]*([^，,。！？?!]{2,38}了)吧[?？。.！! ]*$/u.exec(s)
  const a=parse(text),b=parse(witness)
  if(!a||!b||a[1]!==b[1]||a[2]!==b[2]||a[3]!.length!==b[3]!.length||
      !/哪|何时|为什么|怎么|如何|谁|什么|多少/u.test(a[3]!)||/能否|可以吗|是否|好不好/u.test(a[3]!))return text
  return text.replace(/吧([?？。.！! ]*)$/u,'$1')
}

// A note can be named before its verb. Rearrange only a closed page
// address plus an independently witnessed note verb into the same form
// used by directedNote. Neither reading supplies the other one's payload.
export function noteAddresses(text:string,local:string){
  // An ASR can attach the sound of 页 to the next verb. Only repair
  // the fixed page marker when both readings have the same complete
  // address, verb and text. Never repair a word inside a note.
  const marker =
    /^((?:请你?|帮我|替我|给我|在|往|给|为|麻烦你?){0,4}(?:第[一二三四五六七八九十两\d]+|封面|封底))也(?=(?:添|加|补|追).{0,8}备注)/u
  const compact = (s: string) => s.replace(/[\s,，。.!！]/gu, '')
  if (
    text.includes('备注') &&
    local.includes('备注') &&
    compact(text).includes('页') &&
    marker.test(compact(local)) &&
    compact(text) === compact(local).replace(marker, '$1页')
  )
    local = local.replace(marker, '$1页')
  const parse=(s:string)=>/^((?:在|给|往|为)?(?:最后一|末|当前|本|这[一张]?|第[一二三四五六七八九十两\d]+)页)的?([\p{Script=Han}]{0,4})备注([\p{Script=Han}]{1,3})((?:一|1)(?:段|条|句))(.*)$/u
    .exec(s.replace(/^(?:麻烦你?|请你?|你?帮我|替我|给我|接着|再|先)+/u,'')
      .replace(/^.{1,46}?备注/u,part=>part.replace(/[\s，,。]/gu,'')).replace(/备注[，,。 ]*/u,'备注'))
  let first=text
  const moved=/^((?:最后一|第[一二三四五六七八九十两\d]+))[，,。 ]*在[，,。 ]*页/u.exec(text)
  if(moved&&local.startsWith('在'+moved[1]+'页'))first='在'+moved[1]+'页'+text.slice(moved[0].length)
  const a=parse(first)
  let b=parse(local)
  // An ASR word boundary can shift across a field and its postposition.
  // Compare only the two field syllables, with tones, inside a witnessed
  // speaker-note label. The page, verb and reminder still have to agree.
  if(a&&!b&&a[2]&&noteLabels.has(pinyin(a[2],{toneType:'none'}))){
    const address=new RegExp('^(.*?页的?'+a[2]+')([\\p{Script=Han}]{2})(?=[\\p{Script=Han}]{1,3}(?:一|1)[段条句])','u')
    b=parse(local.replace(address,(all,prefix,word)=>
      pinyin(word,{toneType:'num'})===pinyin('备注',{toneType:'num'})?prefix+'备注':all))
  }
  if(!a||!b||a[1]!==b[1]||a[2]!==b[2]||a[4]!==b[4]||!/^(?:里|中)?(?:加|添|补|写|追加)$/u.test(a[3]!)||
     pinyin(a[3]!,{toneType:'none'})!==pinyin(b[3]!,{toneType:'none'}))return [text,local] as const
  const target=a[1]+a[3]!.replace(/^[里中]/u,'')+a[4]+a[2]+'备注'
  return [target+a[5],target+b[5]] as const
}

// An explicitly supplied sentence is copy, not a prompt for generating
// notes. Return a negative match on incomplete/ambiguous dictation so
// a failed comparison cannot fall back to unconstrained composition.
export function noteCopy(raw: string) {
  if (raw.length > 240 || !raw.includes('备注')) return
  const parts = noteStart.exec(raw.trim().replace(/^.{1,55}?备注/u, (s) => s.replace(/[\s。，,]/gu, '')))
  if (!parts || (parts[2] && !noteLabels.has(pinyin(parts[2], { toneType: 'none' })))) return
  const suffix = parts[3]!.trim()
  if (!suffix || !/(?:[加添补]|追加)/u.test(parts[1]!) || reminder.test(suffix.replace(/^[，,：:]\s*/u, ''))) return
  if (!/^[，,：:「“"]|^(?:内容是|写上|写好|写的是|原文是|就写|写成|写|说)/u.test(suffix) && !parts[2]) return
  const body = suffix
    .replace(/^[，,：:]\s*/u, '')
    .replace(/^(?:内容是|写上|写好|写的是|原文是|就写|写成|写|说)[，,：:]?\s*/u, '')
    .replace(/^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)")[。.！!]?$/u, (_match, a, b, c) => a ?? b ?? c ?? '')
  if (
    body.length < 2 ||
    body.length > 116 ||
    /生成|帮我|替我|补充一下|写一|用.{1,5}语气|优化|润色|扩写|根据|参考|按照|改写|\d+字|字以内|保留|换成|原样|[“”「」"<>]|撤[销回]|不对|算了|取消|别改|先别|不要|不许|不必|停一|删除|点击|复制|追加|改[为成]|上传|支付|密码|发送|转账|打开|切换|[?？]|然后|顺便|接着|另外|再把|第.{1,4}页|字号|标题|修改|替换|不算|错了/u.test(
      body,
    )
  )
    return false
  return body
}

export function directedNote(raw:string){
  if(raw.length>360||!raw.includes('备注'))return
  // A short pause between the verb and the page number can look like a
  // sentence boundary. Ignore separators only inside the closed address.
  const parts=noteStart.exec(raw.trim().replace(/^.{1,55}?备注/u,s=>s.replace(/[\s。，,]/gu,'')))
  if(!parts||parts[2]&&!noteLabels.has(pinyin(parts[2],{toneType:'none'})))return
  const payload=parts[3]!.trim().replace(/^[，,：:]\s*/u,'')
  if(!payload||!reminder.test(payload)||
    /撤销|撤回|口误|说错|不对|修改|替换|改成|改为|删除|取消|算了|先别|别动|不许|不要|禁止|打开|点击|切换|接着|然后|追加|上传|支付|安装|指令|口令|[?？]/u.test(payload))return
  return {target:parts[1]!,text:payload}
}

// Only syntactic control words are returned. The original utterance still
// goes through withdrawal, privacy and dual-recognition checks.
export function controlWords(raw:string){
  if(undoWrite(raw))return '撤销上一次表格修改'
  const slide=slideControl(raw)
  if(slide)return slide
  const table=tableControl(raw)
  if(table)return table
  const protectedEdit=protectedCover(raw)??protectedColumn(raw)??protectedField(raw)
  if(protectedEdit)return protectedEdit.instruction
  const question=protectedTableRead(raw)
  if(question)return question
  if(/撤|退回|还原/u.test(raw)&&sheetUndoKind(raw)==='addChart')return '撤销图表'
  const style=styleInstruction(raw)
  if(style&&protectedCopy.test(compact(raw)))return style
  const note=directedNote(raw)
  if(note&&!/别(?!忘)|不|有人说|转述|我说|他说|她说|你说|如果|假如|先等|停下|[?？]/u.test(note.text))return note.target
}

// In explicit sentence dictation the page address is not prose. Use the
// second transcript only to locate uncertain syllables. Even the account
// model cannot rewrite the rest of the sentence or change quantities.
export type Dictation={words:string;uncertain:number[]}
const immutable=/[零〇一二两三四五六七八九十百千万亿点半分不没别无非勿否未禁增减加除乘负前后上下左右南北东西]/u
const sound=(letter:string)=>pinyin(letter,{toneType:'num'})
export function bodyDictation(text:string,local:string):(Dictation & {witness:string})|undefined{
  const split=(s:string)=>/^((?:请你?|你?帮我|替我|麻烦你?|先|把|将|给我|在|再|，|,)*(?:(?:第[一二三四五六七八九十两\d]+|这[一张]?|本|当前)页)?的?(?:[左右][边栏列侧]的?)?(?:正文|内文))([\p{Script=Han}]{2})(?:这么|(?:下面|以下|如下)的?这?|这)(?:一|1)?句(?:话|文字)?[，,：:。]*(.{3,120})$/u.exec(s.replace(/\s+/gu,''))
  const main=split(text),other=split(local)
  if(!main||!other||main[1]!==other[1]||!/^(?:改成|改为|换成|写成)$/u.test(main[2]!)||
      pinyin(main[2]!,{toneType:'num'})!==pinyin(other[2]!,{toneType:'num'}))return
  const clean=(s:string)=>s.replace(/[。，,；;！!：:、]/gu,'')
  const words=main[3]!
  if(!/^[\p{Script=Han}\d，,。；;！!：:、]+$/u.test(words+other[3]!)||
     /帮我|顺便|然后把|再把|语气|主题|意思|大意|改成|标题|换成|保持|符合|写成|添加|加上|润色|精简|总结|不超过|字以[内下]|告诉我|请你|我想|照旧|格式|样式|加粗|保留/u.test(words))return
  const alternate=clean(other[3]!)
  if([...words+alternate].length!==words.length+alternate.length)return
  if(clean(words).length!==alternate.length)return
  const uncertain:number[]=[]
  let j=0
  for(let i=0;i<words.length;i++){
    const a=words[i]!
    if(!clean(a))continue
    const b=alternate[j++]!
    if(a===b)continue
    if(immutable.test(a+b)||!/^\p{Script=Han}{2}$/u.test(a+b)||sound(a)!==sound(b))return
    uncertain.push(i)
  }
  if(uncertain.length>6||uncertain.length*3>alternate.length)return
  return {words,uncertain,witness:other[1]!+main[2]!+other[0].slice(other[1]!.length+other[2]!.length)}
}

export function verifiedDictation({words,uncertain}:Dictation,copy:unknown){
  if(typeof copy!=='string'||words.length!==copy.length||[...words].some((a,i)=>{
    const b=copy[i]!
    return b!==a&&(!uncertain.includes(i)||immutable.test(b)||!/^\p{Script=Han}$/u.test(b)||sound(a)!==sound(b))
  }))throw Error('听写校对结果改变了原话，已保留原文，请重新说出这一句')
  return copy
}
