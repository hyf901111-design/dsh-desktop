import { pinyin } from 'pinyin-pro'
import { sheetUndoKind } from './workspace-tables'
import { hasPresentationField, requestedRoles } from './workspace-fields'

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
  if(raw.length>150)return false
  const words=compact(raw)
  const keep=/(?:[，,]?)((?:刚才|刚刚|上一步)(?:[加算填写](?:出|出来|上|入)?(?:的[那这]?(?:一|几)?[\p{Script=Han}]?(?:留|保|保留)?)?)?)$/u.exec(words)
  if(keep&&sheetUndoKind(words.slice(0,keep.index))==='addChart')return true
  const base=words.replace(/[，,]*(?:别|不[用要]?)(?:修|更|改|改变|修改|更改|改动|动|碰)?(?:原来?的?|原有的?|文|内|字|正|文案)?$/u,'')
  return base!==words&&!!styleInstruction(base)
}

// The prefix must explicitly ask for a speaker note on an addressed slide.
// Never parse a reminder to do something else as an instruction to the UI.
const noteStart=/^((?:(?:麻烦你?|请你?|替我|帮我|给我|先|再|然后|接着)[，,]*)*(?:为|往|在|给)?(?:最后一页|末页|这(?:一|张)?页|当前页|本页|第[一二三四五六七八九十两\d]+页|封面|封底)(?:上|里)?(?:给我|帮我|请|麻烦)?(?:添[加上]?|补[上充]?|加[上个]?|写[上入]?|追加)(?:一|1)?(?:小?段|个|句|条)?([\p{Script=Han}]{0,4})备注)(.*)$/u
const noteLabels=new Set(['讲者','演讲','演讲者','演示者','讲解','发言人','放映','演示','演说者'].map(s=>pinyin(s,{toneType:'none'})))
const reminder=/^(?:[\p{Script=Han}\d]{2,24}(?:的时候|之后|之前|时)[，, ]*)?(?:提醒(?:我|自己|大家)|记得|别忘|注意|请记住|务必)/u

// The locally detected note and the account transcript must agree about
// the reminder. Permit one uncertain syllable in a longer time clause,
// never an amount, direction, negation, or the action being dictated.
export function sameReminder(main:string,local:string){
  const clean=(s:string)=>s.replace(/[，,。.!！\s]/gu,'')
  const a=clean(main),b=clean(local)
  if(a===b)return true
  if(a.length!==b.length||a.length<12||a.length>120)return false
  const prefix=(s:string)=>/^([\p{Script=Han}]{2,24})(?:的时候|之前|之后|时)(?:提醒|记得|别忘|注意|请记住|务必)/u.exec(s)?.[1]
  const x=prefix(a),y=prefix(b)
  if(!x||!y||x.length!==y.length||a.slice(x.length)!==b.slice(y.length))return false
  const diff=Array.from(x).filter((ch,i)=>ch!==y[i])
  const protectedPart=(s:string)=>s.match(/[零一二两三四五六七八九十百千万亿点左右前后东西南北上下正负不别无非没]/gu)?.join('')
  return diff.length===1&&protectedPart(x)===protectedPart(y)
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
  if(/撤|退回|还原/u.test(raw)&&sheetUndoKind(raw)==='addChart')return '撤销图表'
  const style=styleInstruction(raw)
  if(style&&protectedCopy.test(compact(raw)))return style
  const note=directedNote(raw)
  if(note&&!/别(?!忘)|不|有人说|转述|我说|他说|她说|你说|如果|假如|先等|停下|[?？]/u.test(note.text))return note.target
}
