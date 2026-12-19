import { pinyin } from 'pinyin-pro'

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
  if(/分别|同时|[，,](?:再|把|并|还|顺便|然后|给|将|为|接着)/u.test(rest))return rest
  return rest.split(/改成|换成|写成|替换为|改为|命名为|改叫|改名叫|修改为|更名为/u,1)[0]!
}

export function requestedRoles(text:string){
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
