import { pinyin } from 'pinyin-pro'

// An old name heard twice within the same instruction provides an
// independent spelling constraint. Neither a rhyme nor a guessed label
// on the sheet may supply the text of a new heading.
const form=/^((?:请你?|麻烦你?|帮我|替我|给我){0,2})([把发])(表格[里中]的?)(\p{Script=Han}{3,16}?)([这那][一1]列(?:的(?:名字|名称|表头)(?:改成|改为|换成)|改名叫))(\p{Script=Han}{4,26})$/u
const veto=/[\r\n？?]|别|不|没|等下|停|算了|取消|删除|改回|还是|他说|我说|撤|然后|再把|或者|如果|听说|发给|登录|密码|转账|支付|发送|提交|改错|说错|先看|是否|能否|[吗呢]/u
const words=(s:string)=>s.replace(/[ \t]/gu,'').replace(/[。!！]$/u,'')
function parse(text:string) {
  if(!text||text.length>80||!text.includes('列')||veto.test(text))return
  const match=form.exec(words(text))
  if(!match)return
  const lead=match[1]!,verb=match[2]!,place=match[3]!,old=match[4]!,command=match[5]!,value=match[6]!
  if(value.length<=old.length||value.length>old.length+6||[...old].length!==old.length)return
  return {lead,verb,place,old,command,value}
}

export function repeatedHeader(device:string){
  const d=parse(device)
  if(!d)return
  const target=d.value.slice(-d.old.length)
  if([...target].length!==d.old.length||d.value.includes(d.old))return
  const changed=[...d.old].flatMap((c,i)=>c===target[i]?[]:[i])
  if(changed.length!==1)return
  // Tones count. Check the name in context and the changed glyph by
  // itself. The live resolver additionally rejects collisions across tones.
  const i=changed[0]!
  const sound=(s:string)=>pinyin(s,{toneType:'num'})
  if(sound(d.old)!==sound(target)||sound(d.old[i]!)!==sound(target[i]!))return
  const prefix=d.lead+'把'+d.place
  return {expected:prefix+target+d.command+d.value,heard:d.old,originalPrefix:d.lead+d.verb+d.place,
    target,value:d.value,prefix,place:d.place}
}

export function reviewedHeader(device:string,hosted:string){
  const plan=repeatedHeader(device)
  if(plan&&words(hosted)===plan.expected&&!veto.test(hosted))return plan
}

// Trace only the disputed instruction, never a sheet vocabulary. Earlier
// objections and changes of the addressed column cannot be erased by a
// good final read. Completion still needs two verbatim full readings.
export class HeaderReview {
  private blocked=false
  private local=''
  private remote=''
  private readonly subjects=new Set<string>()
  private confirmed?:{device:string;expected:string}

  observe(source:'local'|'remote',text:string) {
    if(this.blocked)return
    if(text.length>100||veto.test(text)){this.blocked=true;return}
    const s=words(text)
    this[source]=s
    if(!s.includes('表格'))return
    const old=/^(.{1,14}表格[里中]的?\p{Script=Han}{2,18}?[这那][一1][行列页])/u.exec(s)?.[1]
    if(old)this.subjects.add(source+':'+old)
    if(this.subjects.size>2)this.blocked=true
  }
  corroborate(device:string,whole:string) {
    const plan=reviewedHeader(device,whole)
    if(plan&&!this.blocked)this.confirmed={device,expected:plan.expected}
  }
  matches(device:string,hosted:string) {
    const r=this.confirmed
    return !!r&&!this.blocked&&r.device===device&&this.local===words(device)&&
      this.remote===r.expected&&r.expected===words(hosted)&&
      [...this.subjects].every(s=>(s.startsWith('local:')?this.local:this.remote).startsWith(s.slice(s.indexOf(':')+1)))
  }
}
