import { pinyin } from 'pinyin-pro'
import { safeInterfaceQuery } from '../../shared/command-interface'
import { sameLabel } from './interface-speech'
import { explicitSearch, searchTail, spokenSearchEnd } from './interface-clauses'

function countedQuery(text:string) {
  // Treat an explicitly dictated number of characters as a checksum.
  // Match the UI prefix phonetically but extract the literal verbatim.
  const match=/(?:搜索[框栏]?|搜搜|搜一搜|搜一下|查找|搜)(.{1,46}?)(?:[，,](?:就?这)?|这)?(?:([一二三四五六七八九两1-9])个?|([俩]))字$/u.exec(text)
  if(!match)return
  const count=match[2]?(Number(match[2])||'〇一二三四五六七八九'.indexOf(match[2].replace('两','二'))):2
  // With no comma, 就 may belong to the keyword itself (e.g. 成就).
  // Drop it only when the speaker's own count rules that reading out.
  const raw=match[1]!
  const term=Array.from(raw).length===count+1 && raw.endsWith('就') &&
    /就这(?:[一二三四五六七八九两1-9]个?|俩)字/u.test(match[0]) ? raw.slice(0,-1) : raw
  const value=term.replace(/[，,]?(?:(?:再|就)?把)?(?:搜索[框栏]|关键[词字])(?:里|中|内)?(?:填上|输入|填入|写上|写入|放上|留|放|填)$/u,'')
    .replace(/["“”「」‘’']/gu,'')
  const keyword=Array.from(value).slice(-count).join('')
  const prefix=value.slice(0,-keyword.length)
  if(Array.from(keyword).length!==count||!safeInterfaceQuery(keyword)||/[，,。?？:：]|然后|接着|清空|执行|点击|发送|打开|取消|筛选/u.test(keyword))return
  if(!prefix||/^(?:里|中|的|里面|内)?(?:给我|帮我|就|只)?(?:填|输入|写上|填入|留下?|放|填上|查一下|找一下|搜一下|搜|下|一下|关键词)$/u.test(prefix))return keyword
  for(const noun of ['框','栏'])for(const verb of ['就留','只留','就填','里填','填入','里输入','里写上']){
    if(sameLabel(prefix,noun+verb))return keyword
  }
}
export function extractQuery(text:string){
  // In an explicit request for help searching, punctuation can be
  // supplied by just one decoder. Remove only the outer question
  // ending. Stripping 行吗 / 好吗 as a unit would corrupt 银行 / 你好.
  if (/^(?:你|您)?(?:能不能|可不可以|能否|能|可以|方便)(?:帮我|替我|给我)(?:在(?:当前|这个)?列表[里中内])?(?:搜|查找)/u.test(text)) {
    const question = text.replace(/[?？。！!]$/u,'')
    if (/怎么|如何|为什么|什么|哪[个里儿]|能否|行不行|好不好/u.test(question.replace(/^(?:你|您)?能否/u,'')) || /(?:[多这那怎什要]么|[干做]嘛)[呀啊]?$/u.test(question)) return
    const literal = question.replace(/[吗么嘛][呀啊]?$/u,'')
    if (/还是|或者|然后|再点|点开|再选|接着|打开|发送|提交|算了|别动|不用|可以$|[呢吗么嘛]$|[?？]/u.test(literal)) return
    text = literal
  }
  // Discard a discourse particle only after an explicit literal delimiter.
  text=text.replace(/(这个词|这组词|[一二三四五六七八九两1-9俩]个?字|[”’」》"'])[，,]?(?:哈|啊|呀|呗|吧|哦)[。!！]*$/u,'$1')
  // Once a length was spoken, a failed count must never fall through
  // to an unbounded search that includes the spoken instructions.
  const count=/((?:[一二三四五六七八九两1-9]个?|俩)字)儿?[，,]?(?:就行了?|就好|即可)?[吧呗哈呀啊啦哦]?[。!！]*$/u
  if(count.test(text))return countedQuery(text.replace(count,'$1'))
  // 出来 completes the verb. An unscoped fragment must not overwrite
  // the search field. Quoted words and explicit counts remain literal.
  if (/(?:搜(?:索|一搜)?|查找)出来(?:吧|呗|一下|就好|就行)?[。!！]?$/u.test(text) &&
      !/(?:输入|填入|写入|搜索词|关键词|关键字)/u.test(text)) return
  // An unclear widget label is not part of a keyword. Named widgets
  // with a dictation verb are validated as a whole by resolveControl.
  if (/(?:搜索|查找|检索)(?:[栏框]|[蓝兰拦矿旷筐](?:里|内|中|填|输|书|写|搜|查|茶))|(?:过滤|筛选?)(?:一下|下)/u.test(text))return
  const start=/(?:搜索框(?:中|里)?(?:输入|填入|写入)|搜索词(?:为|是|叫)?|搜(?:索|一搜|搜)?|查找|查一下|查查|输入|填入)/u.exec(text)
  if(!start)return
  const tail=text.slice(start.index+start[0].length).replace(/[。!，,.！]+$/u,'')
  // “帮我找找” may be repeated at the end of a complete list search.
  // Require a literal and an explicit list scope. Preserve quoted data.
  const body=/在(?:这个|当前|本)?列表(?:里|中|内)/u.test(text.slice(0,start.index))
    ? tail.replace(/^([\p{L}\d_.-]{2,32})[，,]?(?:帮我|替我|给我)(?:找找|查查|搜搜)(?:看)?$/u,'$1')
    : tail
  const rest=searchTail(body,text.slice(0,start.index+start[0].length)).replace(/^(?:关键[词字](?:为|是)?|名字里有|有没有|包含|名叫|带有|叫做?)/u,'').replace(/^[，,:：]+/u,'')
  // In a scoped lookup the complete list can disambiguate the ending.
  // Let groundQuery inspect it before discarding a character.
  const unquoted=!explicitSearch.test(text) && !/列表(?:里|中|内)$/u.test(text.slice(0,start.index)) &&
    /^(?:搜(?:索|一搜|搜)?|查找|查一下|查查)$/u.test(start[0])
  const spoken=unquoted ? spokenSearchEnd(rest) : rest
  let value=spoken!==rest ? spoken : rest.replace(/(?:这[一二三四五两12345]个字|这个词|相关的|相关|一下|就行|谢谢)$/u,'')
  const quoted=/^(?:“([^”]+)”|「([^」]+)」|‘([^’]+)’|"([^"]+)"|'([^']+)'|《([^》]+)》)$/u.exec(value)
  if(quoted)value=quoted.slice(1).find(Boolean)!
  else if(!value||value==='下'||/[“”「」‘’《》"']/u.test(value))return
  if(value.length>80)return
  const literal=/^(.+?)["'》”」]?([一二两三四五六七八九十1-9])个字$/u.exec(value)
  if(literal){
    const length=Number(literal[2])||'〇一二三四五六七八九十'.indexOf(literal[2]!.replace('两','二'))
    if(Array.from(literal[1]!).length===length)value=literal[1]!
  }
  if(value&&safeInterfaceQuery(value)&&!/[?？,，。!;；]|然后|接着|再把|并且|顺便|同时|点击|打开|关掉|发给|替换|筛选|结果|框里|多少|几个|有几|剩几|名称|什么|哪些|叫啥/u.test(value))return value
}

// In “查一下，列表里搜…” the first verb only introduces the search.
// Match the complete lead, never a location inside a quoted/assigned term
// or after another object. A bare 检索 is not enough to choose this list.
export function explicitListQuery(raw:string) {
  if(raw.length>140)return
  const lead=/^(?:在(?:本页|当前页)[，,]?)?(?:请你?|麻烦你?|帮我|替我|给我|先|再|现在){0,4}(查一下[，,。]?)?在?(?:当前|这个|本)?列表(?:里面?|中|内)(?:帮我|给我|替我)?(检索一下|搜索|搜一搜|搜)(?=.+)/u.exec(raw)
  if(!lead||!lead[1]&&lead[2]!=='检索一下')return
  const verb=lead[2]==='检索一下'?'搜一下':lead[2]!
  return verb+raw.slice(lead[0].length)
}

// A search can carry its own explicit length and a request to retain
// the rest of the filters. Only normalize the spoken delimiter. The
// keyword itself must still agree across both final readings.
const particles=new Set(['吧','啊','呗','呀','哈','哦'].flatMap(word=>pinyin(word,{toneType:'none',multiple:true,type:'array'})))
export function spokenQuery(raw:string) {
  if(!/搜|查找|关键[字词]/u.test(raw))return raw
  const text=raw.replace(/(搜(?:索|一搜|一下|搜)?[^，,。?!！？]{1,60}?)(?:这个|这组|这两个|这两个字的)?关键[词字](?:呗|吧|哈|啊|就好|就行|呀|哦)?[。!！]*$/u,'$1')
    .replace(/[，,]?(?:其他|其余|其它)(?:的)?(?:筛选|条件|筛选条件)(?:全都|都|全部)?(?:保留|照旧|不变|保持原样|维持不变)(?:吧|哈|就行)?[。!！]*$/u,'')
  return text.replace(/(这(?:[一二两三四五六七八九1-9]个|俩))(\p{Script=Han})(\p{Script=Han})?[。!?！？]*$/u,
    (raw,length,unit,tail)=>{
      if(!sameLabel(unit,'字')||tail&&!particles.has(pinyin(tail,{toneType:'none'})))return raw
      return length+'字'
    })
}

// Reconcile a dropped syllable only for an explicit, length-qualified
// search of rows on the current page. Never synthesize a keyword, infer
// free text, or use a same-sounding title not present in either reading.
export function countedViewSearch(first:string,second:string,names:string[]) {
  const parse=(utterance:string)=>{
    const match=/^(?:(?:刚才|刚刚|原来|现有|之前|当前)(?:的|筛的|筛选的|筛选条件|条件|分类|类型)(?:先|都)?(?:保持不变|保留|照旧)[啊哈吧]?)?(?:那|请你?|给我|帮我|把|到|在|再|就|先|这次){0,5}搜索([\p{Script=Han}]{2,5})(\p{Script=Han}{1,8})(?:这)?([二两三四五六七八2-8])个字[呀哈吧啊]?$/u
    const text=utterance.replace(/[\s，,。！!「」“”"]/gu,'')
    if(text.length>66||/[？?]|别|不要|如果|说过|是否|取消|删|发送|算了|然后|还有|顺便|输入密码|执行|打开|粘贴/u.test(text))return
    const parts=match.exec(text)
    if(!parts)return
    const count=Number(parts[3])||'〇一二三四五六七八'.indexOf(parts[3]!.replace('两','二'))
    const body=parts[1]!+parts[2]!
    for(const noun of ['框','栏'])for(const verb of ['输入','填入','写入','输','填','写']){
      for(const where of ['里','中','内','']){
        const label=noun+where+verb
        if(!sameLabel(label,body.slice(0,label.length)))continue
        const value=body.slice(label.length)
        if(!safeInterfaceQuery(value)||value.length<count-1||value.length>count)continue
        return {count,value,exact:body.startsWith(label)}
      }
    }
  }
  const a=parse(first),b=parse(second)
  if(!a||!b||a.count!==b.count||(!a.exact&&!b.exact)||a.value.length===b.value.length)return
  const [full,part]=a.value.length>b.value.length?[a,b]:[b,a]
  if(full.value.length!==full.count||!names.some(n=>n.includes(full.value))||names.some(n=>n.includes(part.value)&&!n.includes(full.value)))return
  if(!Array.from(full.value).some((_,i)=>sameLabel(full.value.slice(0,i)+full.value.slice(i+1),part.value)))return
  return full.value
}
