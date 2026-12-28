import { publicPageName, publicPages } from '../../shared/spoken-navigation'
import { interfaceFields } from '../../shared/command-interface'
import { continuedSelection, fields, tabs } from './online-selector'
import { fixedNavigation } from './choice-confirmation'
import { sameLabel } from './interface-sounds'
import { searchThenFilter } from './interface-batch'

// Only normalize a complete instruction. Do not rewrite view titles,
// free text or anything inside an explicit quote. The original utterance
// still passes the privacy and withdrawal checks before normal routing.
const lead = /^(?:(?:对了(?=[，,]|帮我|麻烦|请)|呃|嗯|嗨|诶|哎|唉|哦|啊|喂(?=[，,]|去|请|打开|帮我)|搭档(?=(?:[，,]|帮忙|请|麻烦|帮我|给我))|那个|好吧|咱们?|帮个忙[呗吧哈啊]?|劳驾[你您]?|麻烦[你您]?|请[你您]?|帮忙|帮我|给我|替我|快点?|赶紧|先|直接|要不|现在)[，,]?){0,6}/u
const softEnd = /(?:就行了?|就好|好了|吧|呗|啊|呀|哈|嘛){1,2}$/u
const verb = '(?:带我去|带我?到|去到?|前往|进(?:入)?|到|切换?[到至去]|切换?回|打开|回到|回|转到|点开)(?:一下|下)?'
const pageEnding='(?:(?:[这那]一?页|(?:[这那]个|的)?页面?|[这那]边)(?:去)?)'
const visit = new RegExp('^'+verb+'('+publicPageName+')'+pageEnding+'?(?:一下)?$','u')
const labels = tabs.map(x=>x.label).join('|')
const option = '(' + labels + ')'
const decoration = '(?:[这那]一?(?:类|项|栏|页|组|个)|的?[页标]签|分类|内页|状态|类型)?'
const front = '(?:(?:筛选|选择|切换|改成|修改|设定|设置|筛|选|切|换|改|调|设|看|用|点)(?:一下|下|出|中|到|成|回|为)?|只[看留]|点击)'
const value = (word: string) => tabs.find(x=>x.label.toLowerCase()===word.toLowerCase())
const compact = (s:string) => s.replace(/[ ，,]/gu,'').replace(/[。!.！]$/u,'').replace(softEnd,'')
const note = '(?:对不起|我?(?:说错了|说反了|说岔了|口误了?)|不对|错了)'
const selfEdit = new RegExp('^(?:把)?(分类|状态|页签)?(?:先)?'+front+option+decoration+'(?:哎|啊|诶|哦)?'+note+
  '(?:我)?(?:现在|先|还是|应该)?(?:请|帮我|给我)?'+front+option+decoration+'$','iu')
const restated = new RegExp('^(?:刚才|刚刚|方才)(?:我)?(?:(?:说|选)?的|说选[择中]?)(分类|状态|页签)?'+option+decoration+
  note+'(?:现在|还是)?(?:(?:换成|改成|改为)(?:选[中择]?)?|选中?|选择|切换?到)'+option+decoration+'$','iu')
const preferred = new RegExp('^(?:'+note+'|(?:我想看|我要看)的?)?不是'+option+decoration+'(?:而)?(分类|状态|页签)?'+
  '(?:是(?:选[中择]?)?|改成|换成|选|切到|要看|要)'+option+decoration+'(?:按这个筛选?|就选这个|按这个选)?$','iu')
// A retrospective statement on its own isn't an instruction. Require
// a second, affirmative selection verb and two literal choices.
const clarified = new RegExp('^(?:(?:刚才|刚刚|方才)(?:我)?)?不是选[中择]?'+option+
  '(?:啊|哦|呀)?(?:而)?是选[中择]?'+option+'$','iu')
const repeated = new RegExp('^(?:我要看|我想看|只看|选|切到)'+option+decoration+'不是'+option+decoration+
  '(?:就|请|帮我)?'+front+option+decoration+'$','iu')

const chooseInstead=new RegExp('^(状态|分类|页签)(?:筛选)?(?:不要|别)选[择中]?'+option+
  '(?:改成|换成|就|请)?选[择中]?'+option+'$','iu')

// “不对，别选 A，选 B” identifies the selector by A. A bare
// “全部” cannot identify a selector. Only allow it as the second
// literal status, with both choices independently visible at dispatch.
const correctedChoice=new RegExp('^'+note+'[哦噢啊呀啦]?(?:不要选[择中]?|别选[择中]?|不要|不是(?:选[择中]?)?)'+option+
  '(?:改成|换成|就|请)?选[择中]?'+option+'[哦啦噢]?$','iu')

// “Don't pick A, switch to B” has an explicit positive operation.
// Require literal, unambiguous options, never a standalone refusal or
// the general word 全部 without a named field.
const switchInstead=new RegExp('^(?:不要|别)选[择中]?'+option+'(?:哦|啊|呀)?(?:换成|切换到|改成|(?:而是|就|要)选[中择]?)'+option+'(?:哦|啦)?$','iu')

// Without a named field or a spoken restart, a separate second
// imperative is required. “全部” cannot identify the first control.
const contrastChoice=new RegExp('^(?:不要(?:选[择中]?)?|别选[择中]?)[，,]?'+option+'[，,](?:请|就)?选[择中]?[，,]?'+option+'(?:吧|哈|呀|啦|哦)?[。！.!]?$','iu')

// A repair needs two distinct labels from the very same visible selector.
// A page, a row name, an implicit "other one" and any extra instruction
// cannot be interpreted as a replacement. Never apply the first option.
export function onlineRevision(raw:string, mode:string|undefined) {
  if (raw.length>56 || /[\r\n]/u.test(raw))return
  // Cloud punctuation can end “别选 A，选 B 吧” with a question mark.
  // Never generalize this to a bare question, even about a visible option.
  const instead=chooseInstead.exec(compact(raw.replace(/吧[?？]$/u,'')).replace(lead,''))
  if(!instead&&/[?？]/u.test(raw))return
  const text=compact(raw).replace(lead,'').replace(/[。！!](?=(?:啊|哦|哎|诶)?(?:对不起|我?说[错反岔]了|我?口误|不对|错了))/gu,'')
  const swap=clarified.exec(text)??switchInstead.exec(text)??contrastChoice.exec(raw.replace(/ /gu,'').replace(lead,''))
  const explicitSwap=swap&&!swap.includes('全部')?[swap[0],undefined,swap[1],swap[2]]:undefined
  const cue=correctedChoice.exec(text)
  const corrected=cue&&cue[1]!=='全部'&&(cue[2]!=='全部'||/(?:别|不要)选/u.test(text))?[cue[0],undefined,cue[1],cue[2]]:undefined
  const self=instead??corrected??explicitSwap??selfEdit.exec(text)??restated.exec(text), want=preferred.exec(text), again=repeated.exec(text)
  if(!self&&!want&&!again)return
  const role=self?.[1] ?? want?.[2]
  const from=value((self?.[2]??want?.[1]??again?.[2])!)
  const to=value((self?.[3]??want?.[3]??again?.[3])!)
  if(!from||!to||from===to||from.mode!==mode||from.field!==to.field||from.field==='type'||
      (role&&fields[from.field]!==role)||(again&&value(again[1]!)!==to))return
  const scope=from.field==='status'?/分类|页签|标签|类型/u:
    from.field==='category'?/状态|类型/u:/状态|类型|分类/u
  if(scope.test(text))return
  return {before:'点击'+from.label+'标签',after:'点击'+to.label+'标签'}
}

// Only exact-sounding public destinations or a verb followed by a literal
// public page are eligible for a second look. Require the matching rail
// control as independent evidence. Never infer an item or a search string.
export function onlinePageCandidate(raw:string) {
  if(raw.length>30 || /[\r\n]/u.test(raw))return
  // An explicit request to take the speaker to the preceding destination.
  // It still needs one unique page with a visible control in this window.
  const request=/^我(?:要|想)(?:看看|看一下)([\p{Script=Han}，, ]{4,9})[，,]?(?:请)?你带我(?:过去|进去)(?:[呀啊吧][?？]?|[。！!]?)$/u.exec(raw)
  if(!request&&/[?？]/u.test(raw))return
  const body=request?'去'+compact(request[1]!):compact(raw).replace(lead,'')
  // ASR may split 去到 as two verbs. Resolve only the direction,
  // with a literal page name, a page marker and the visible rail.
  const direction=/^去([\p{Script=Han}])(.+?)页面?$/u.exec(body)
  if(direction&&sameLabel(direction[1]!,'到')&&publicPages.includes(direction[2]!)&&
      /(?:帮我|给我|麻烦你?|请你?|替我)去/u.test(compact(raw)))
    return fixedNavigation('打开'+direction[2]!)
  const spoken=/^(进一下|直接进|去一下|切换到|返回|回到|回|打开|进|去)([\p{Script=Han}]{4,6}?)(?:的?页面)?$/u.exec(body)
  const pages=publicPages
  const candidates=pages.filter(label=>{
    if(spoken&&spoken[2]!==label){
      const heard=spoken[2]!
      if(heard.length===label.length&&[...label].filter((c,i)=>c===heard[i]).length>=2&&sameLabel(heard,label))return true
    }
    if(request)return body==='去'+label
    if(!body.endsWith(label))return false
    const heard=body.slice(0,-label.length)
    return !/[不别无禁莫停否没勿甭]/u.test(heard)&&['进一下','直接进','进入','去一下'].some(v=>heard!==v&&sameLabel(v,heard))
  })
  return candidates.length===1 ? fixedNavigation('打开'+candidates[0]!) : undefined
}

// A single control may be named before or after the instruction. Only
// after consuming the entire sentence do we produce the ordinary command
// for that control. Live field checks still run in ClientInterface.
const chooseFirst = new RegExp('^(?:把|将)?(状态|分类|类型|页签|标签页?)?(?:那边|这边|那儿|这儿|那栏|这一栏)?'+
  '(?:筛选|选择)?(?:还?是|直接|先|给我|帮我|请|快)?(?:挑[选中]?|挑一下|点开|换回|切换回|切换到|'+front+')'+
  option+'('+decoration+'|的任务|的|这个分类|那个分类|这个选项|这个类型)$','iu')
const roleName='(分类|状态|类型|页签|标签页?)'
const chooseLast='(?:请|[你您]?(?:给我|帮我|替我)|麻烦[你您]?|快点?|直接)?'+
  '(?:选[中上]?|点开|点一下|切(?:换)?过去|切一下|打开这一栏|筛出来|给我选)(?:一下|下)?$'
const namedFirst=new RegExp('^'+option+'(?:[这那]一?个)?(?:选项|的?'+roleName+'(?:选项)?|[这那]一?(?:类|项|栏|页|组))?'+chooseLast,'iu')
const fieldFirst=new RegExp('^(?:在)?'+roleName+'(?:筛选)?(?:栏|框)?(?:里面?|中|内)的'+option+chooseLast,'iu')
const fieldRole=(name?:string)=>name?.startsWith('标签')?'页签':name
const revert = /^(?:把)?(状态|分类|类型)(?:筛选|选择)?(?:改回|恢复(?:成|到|为)?|回到|换回|切回)(全部类型|全部)$/u
const scopeThenSearch = new RegExp('^(?:(?:把)?(?:状态|分类|范围)?(?:就用|选择?|切换?到|换成|只看|先筛选?|筛选?[出到]?|只留|看(?:看)?))?'+
  option+'(?:的任务|的|分类|状态)?(?:列表|结果)?(?:里面?|当中|中|内)?(?:再|然后|接着)?(?:在(?:这里|这儿?|列表里))?(?:帮我|给我|替我)?'+
  '(?:搜索|搜一下|搜|查一下|查找|查|找找|找一下|找下|检索)([\\p{Script=Han}A-Za-z0-9]{2,13})$','iu')
const plainNoun = (s:string) => !/然后|接着|另外|顺便|随后|再|帮我|给我|点击|下载|调整|选中|就行|不要|改成|打开|修改|添加|创建|那一|这个|先去|一下|内容|结果|清空|清除|问问|取消|删|搜|查|筛|[吗呢啊呀吧呗]$/u.test(s)
const select = (label:string,mode?:string,role?:string)=>{
  const slot=value(label)
  if(!slot||slot.mode!==mode || (role&&role!==fields[slot.field]))return
  return slot.field==='type'?'类型选'+slot.label:'点击'+slot.label+'标签'
}
// A single online final may contain one sound-alike in a closed control.
// The field must be literal. Never correct a label and its verb together,
// a row title, or text inside a query. The live page still checks the value.
const assignTask=/^(?:选[择中]?|设(?:置)?[为成]|改[为成]|切换?到|换成|筛选?|只看)$/u
function taskClause(text:string){
  const named=/^(?:把|将|在)?(?:任务)?(状态|类型)(?:筛选(?:框|栏)?|筛(?=设[成为]|改[成为]|换成))?(?:里面?|中|内|[这那](?:里|边|儿))?([\p{Script=Han}]{3,8})$/u.exec(text)
  if(!named||/(?:[没别不禁勿撤删拒]|停用)/u.test(text))return
  const field:'status'|'type'=named[1]==='状态'?'status':'type'
  const tail=named[2]!
  const choices=Object.values(interfaceFields[field]).flatMap(label=>{
    const action=tail.slice(0,-label.length),end=tail.slice(-label.length)
    if(!action)return []
    const verb=assignTask.test(action)
    if(end===label){
      if(!verb&&!['选','设成','设为','改成'].some(v=>sameLabel(v,action)))return []
    }else if(!verb||label.length<4||[...label].filter((c,i)=>end[i]!==c).length!==1||!sameLabel(label,end))return []
    return [{field,label,adjusted:!verb||label!==end} as const]
  })
  if(choices.length===1)return choices[0]
}

function namedTaskControls(body:string){
  const literal=body.replace(/(?:哦|啦)$/u,'')
  const one=taskClause(literal)
  if(one)return select(one.label,'scheduled',fields[one.field])
  // A clipped/homophonous “快” is only disposable before two
  // complete, different assignments. Require both to be literal.
  const text=literal.replace(/^块(?=(?:任务)?(?:状态|类型)筛选)/u,'')
  // “全部类型” is a value unless a second, fully named type filter
  // follows the status 全部. Both assignments must parse independently.
  const split=/^(.{4,16}?)(?:接着|随后|然后再?|再|并且)?((?:把|将|在)?(?:任务)?(?:状态|(?<!全部)类型|类型(?=筛(?:选|设[成为]|改[成为]|换成))).{3,12})$/u.exec(text)
  if(!split)return
  const a=taskClause(split[1]!),b=taskClause(split[2]!)
  if(!a||!b||a.field===b.field||a.adjusted&&b.adjusted||(text!==literal&&(a.adjusted||b.adjusted)))return
  if(split[1]!.endsWith('全部') && split[2]!.startsWith('类型') && (a.adjusted||b.adjusted)){
    // The repeated selector disambiguates 全部 / 类型 even when ASR
    // spells the second verb phonetically. Both values must be literal.
    if(a.adjusted||!split[2]!.startsWith('类型筛选')||!split[2]!.endsWith(b.label))return
  }
  const [status,type]=a.field==='status'?[a,b]:[b,a]
  return '状态选'+status.label+'，类型选'+type.label
}

// Two complete controls on the current task list can be checked together.
// Require a spoken conjunction (not an ASR comma), and the same literal
// word in the existing list grammar. A destination or row stays outside.
function currentTaskSearch(spoken:string){
  const parts=/^((?:在)?(?:当前|这个)?(?:任务)?列表(?:里面?|中|内)(?:搜索|搜一下|搜|检索|查找))([\p{Script=Han}A-Za-z0-9]{2,13})[，,]?(?:然后再?|再|接着)(?:在|把)?状态筛选(?:里面?|中|内)?(?:选[中择]?|设为|改成)[，,]?(已暂停|已开启|已完成|全部)$/u.exec(spoken)
  if(!parts||!plainNoun(parts[2]!))return
  const [,prefix,term,label]=parts
  const check=searchThenFilter(prefix!+term+'，再把状态选'+label)
  if(check?.boundary&&!check.go&&check.change.field==='status'&&check.query===term&&interfaceFields.status[check.change.value]===label)
    return '状态改成'+label+'，再搜一下'+term
}

const columns = new RegExp('^(?:把)?(?:任务)?(?:状态(?:那边|那儿|这里|栏)?)?(?:先)?(?:选[中择]?|筛选?[到出]?|[调条]成|换成|只留|只看)'+option+'的?(?:再|然后)?(?:把)?类型(?:嘛|那边|那儿|这里|栏)?(?:要|只留|只看|选[择中]?|切换?到|设为|改成)'+option+'$','iu')

// A field can precede the verb ("在状态里选…") or follow it ("选状态里的…").
// Resolve the complete selector against the current mode before letting a
// following search use it. Never shorten the term to recover a selector.
const namedScope = new RegExp('^(?:在?(分类|状态|页签|标签)(?:筛选[栏框]?)?(?:里面?|中|内)选[中择]?|'+
  '选[中择]?(分类|状态|页签|标签)(?:筛选[栏框]?)?(?:里面?|中|内)的)'+option+
  '(?:(?:然后|接着|再)?(?:在?(?:列表|结果)(?:里面?|中|内))?(?:帮我|给我|替我)?(?:搜索|搜一下|搜|查找|查一下|检索)([\\p{Script=Han}A-Za-z0-9]{2,13}))?$','iu')
function scopedSearch(raw:string,label:string,field:'category'|'status',word:string){
  // Keep both the politely directed verb and a possible literal 下.
  // The complete destination list disambiguates them, after the switch.
  const head=raw.replace(/[。!.！]$/u,'').slice(0,-word.length)
  const polite=word.startsWith('下')&&/(?:帮我|给我|替我)搜$/u.exec(head)
  if(polite)return fields[field]+'选'+label+'，'+polite[0]+word
  return (field==='category'?'把分类切到':'状态改成')+label+'，再搜一下'+word
}
// For a complete list command, validate the noun but keep the full
// spoken word for the destination list, including a possible literal 呗.
const listNoun=(word:string)=>plainNoun(word)||
  (word.length>2&&word.endsWith('呗')&&plainNoun(word.slice(0,-1)))
function explicitScope(spoken:string,mode:string,raw:string){
  const plain=spoken.replace(/[，,]/gu,'')
  // Keep the final syllable as part of the query, even when the
  // recognizer punctuates it separately. Only groundQuery may shorten
  // it after checking the literal against the destination's full list.
  const utterance=raw.replace(/[。!.！]$/u,'').replace(/[，,](?=[哈哦呀啊]$)/u,'')
  if(mode==='scheduled'){
    const withQuery=/^(.{4,15}?)(?:再|然后|接着)?(?:在)?列表(?:里|中|内)(?:搜索|搜一下|搜|检索|查找)([\p{Script=Han}A-Za-z0-9]{2,13})$/u.exec(plain)
      ?? /^(.{4,15}?)(?:然后再?|接着|再)(?:搜索|搜一下|搜|检索|查找)(?:当前|这个)?列表(?:里面?|中|内)的([\p{Script=Han}A-Za-z0-9]{2,13})$/u.exec(plain)
    const chosen=withQuery&&taskClause(withQuery[1]!)
    const word=withQuery?.[2]
    if(chosen?.field==='status'&&word&&listNoun(word)&&utterance.endsWith(word))
      return scopedSearch(utterance,chosen.label,'status',word)
  }
  const hit=namedScope.exec(plain)
  if(!hit)return
  const role=hit[1]??hit[2], slot=value(hit[3]!), term=hit[4]
  if(!slot||slot.mode!==mode||fields[slot.field]!== (role==='标签'?'页签':role))return
  if(!term)return select(slot.label,mode)
  if(!utterance.endsWith(term)||!(slot.field==='library'?plainNoun(term):listNoun(term)))return
  if(slot.field==='library'){
    if(!raw.replace(/[。!.！]$/u,'').endsWith(term))return
    // The file port independently checks the active library and revision.
    if(slot.label==='文件资料'&&!/^(?:个|一下)|移动|改名|分享|上传|打开|发[给送]|复制|[和及并]且?/u.test(term))
      return '在文件资料里搜索'+term
    return
  }
  if(slot.field==='category')return scopedSearch(utterance,slot.label,'category',term)
  if(slot.field==='status')return scopedSearch(utterance,slot.label,'status',term)
}

const pageMode={插件中心:'integrations',知识库:'knowledge',计划任务:'scheduled',定时任务:'scheduled'} as const
const pageOption=new RegExp('^(去到?|到|打开|切换?[到至去]|进入|进|倒|前往|转到|跳转到|找)(?:一下|下)?(插件中心|知识库|定时任务|计划任务)'+
  '(?:页面?|里|的|中|里面|[那这]边|[那这]里)?(?:再|然后)?(?:在?(状态|分类|页签)(?:筛选[栏框]?)?(?:里面?|中|内)?)?(选[择中]?|点[开击]?|切换?到|筛选?[出到]?|只看|只留|[\\p{Script=Han}])?'+option+
  '(分类|[这那]一?(?:栏|类|项)|页签|标签|的任务|的)?(?:再|然后|接着)?(?:在[那这](?:里|儿)?|[去在]?列表(?:里面?|中|内)|列表(?=搜|查|检索))?'+
  '(?:(?:搜索|查找|检索|搜一下|查一下|找一下|搜|查)([\\p{Script=Han}A-Za-z0-9]{2,13}))?$','iu')
function routeAndSelect(text:string,raw:string){
  // Accept a stated purpose only if followed by a complete imperative
  // that repeats exactly the same keyword after the search verb.
  const purpose=/^要(?:找|搜|查)([\p{Script=Han}A-Za-z0-9]{2,13})的话先(?=去|打开|进入|切到|切换到)/u.exec(text)
  const match=pageOption.exec(purpose?text.slice(purpose[0].length):text)
  if(!match)return
  const [,verb,page,field,action,label,role,word]=match
  if(verb==='找'&&(!field||!action||!word))return
  if(purpose&&(!word||purpose[1]!==word||!field||!action))return
  // A misheard one-syllable verb needs both a literal field and a
  // value in the destination's selector. Never alter the query itself.
  if(action?.length===1&&!/^[选点筛]$/u.test(action)&&(!field||!sameLabel(action,'选')))return
  const slot=value(label!)
  if(!slot||slot.mode!==pageMode[page as keyof typeof pageMode]||slot.field==='type'||
     (field&&(!action||fields[slot.field]!==field))||
     !action&&!(role&&word)||verb==='倒'&&(!action||word||field)||
     (role==='分类'||role?.endsWith('类'))&&slot.field!=='category'||
     role==='的任务'&&slot.field!=='status')return
  if(word&&(!plainNoun(word)||slot.field==='library'||!raw.replace(/[。!.！]$/u,'').endsWith(word)))return
  return '去'+page+'，选'+slot.label+(word?'，再搜索'+word:'')
}

// A homophone may stand in for “只清” only when the rest is a
// literal search input and nothing else. Never rewrite its contents.
function onlyClearInput(text:string) {
  if(/^(?:只)?(?:把|将)(?:当前的?)?搜索[框栏](?:里面?|中)?的(?:字|文字|内容)只?(?:清掉|清空|清除)$/u.test(text))return true
  if(/^(?:只|就)?清(?:空|除|掉)搜索[框栏](?:里面?|中)?的(?:字|文字|内容)$/u.test(text))return true
  // 楚 and 除 can coincide in the final. Only the restrictive command
  // with an explicit field and its letters qualifies, never “看清楚”.
  if(/^就清楚搜索[框栏](?:里面?|中)的字$/u.test(text))return true
  const clear=/^([\p{Script=Han}]{2})(?:空|除|掉|调)?搜索[框栏](?:里|中)的(?:字|文字|内容)$/u.exec(text)
  return !!clear && sameLabel(clear[1]!,'只清')
}
const assignmentAndReset=new RegExp('^(?:在|把)?(?:页面的)?(?:任务)?(状态|类型|分类)(?:筛选|选择)?(?:栏|框)?(?:里|中)?'+
  '(?:选[择中]?|筛选?|改成|换成|切换?到)'+option+'(?:然后|接着|再|顺便)?(.+)$','iu')

// In "选 X 分类，把搜索框里的字清掉" the field follows the option.
const categoryThenReset=new RegExp('^(?:选[择中]?|切换?到|点选)'+option+'分类(?:然后|接着|再|顺便)?(.+)$','iu')

// Only a complete, explicit search-box reset can contain the exception
// “leave the filters alone”. A general retraction still vetoes everything.
export function onlineQueryReset(raw:string,mode?:string) {
  if(!mode||!['scheduled','integrations'].includes(mode)||raw.length>42||/[?？\r\n]/u.test(raw))return
  const text=compact(raw).replace(/^(?:好了|好|行了)/u,'').replace(lead,'').replace(/[哦啦]$/u,'')
  if(onlyClearInput(text))return '清空搜索框'
  if(/^(?:清空|清除|清掉)(?:搜索框|搜索栏|搜索词|搜索的内容|搜索框里的字)(?:其他|其它)?(?:筛选(?:条件)?(?:不动|保持不变)|别动(?:其他)?筛选(?:条件)?)$/u.test(text))
    return '清空搜索框'
}

// Restrict ASR punctuation repair to complete, closed commands. A
// question about an option, or a spoken label by itself, is not a click.
const courteous = /^(?:能不能|能|可不可以|可以)(?:帮我|给我|替我|麻烦你)(.+?)(?:吗|么|不)?[?？。！!]?$/u
const pageThenVerb = new RegExp('^('+publicPageName+')(?:[这那]一?页|页面|页|这边|那边)?'+
  '(?:我(?:得|要|想)(?:用(?:一下)?|看看?|看一下))?(?:请你?|给我|帮我|麻烦你?)?(?:切换?过去|切到那边|打开|点开|进去)(?:一下|下)?$','u')
const openClose = '(展开|打开|展一下|折叠|收一收|收起|收起来|收(?=一下)|折起来|关上|关闭|隐藏)(?:一下|下)?'
const side='(?:手)?(?:边|侧)?的?(?:[这那]一?个)?(?:侧边栏|边栏|侧栏|栏|面板)'
const together=new RegExp('^(?:把|将)?(?:左'+side+'(?:跟|和|还有|以及|与)右'+side+'|左右(?:两边|两侧)?的?(?:侧边栏|侧栏|边栏|面板|栏)|两边的?(?:侧边栏|侧栏|栏|面板))'+
  '(?:一起|同时|一并|都|全都)?'+openClose+'$','u')
const oneSide=new RegExp('^(?:把|将)?([左右])'+side+'(?:先|给我|帮我)?'+openClose+'(?:先)?$','u')
const toggle=(word:string)=>/^(?:展|打)/u.test(word)?'展开':'收起'
// An explicit connector and two different sides distinguish two
// imperatives from a question about the state of one sidebar.
const directedSides=new RegExp('^'+openClose+'([左右])'+side+'(?:然后再?|接着|随后|再|并且)'+
  openClose+'([左右])'+side+'$','u')

// An explicit follow-up directive must identify one closed selector.
// "这个选项在哪里" without the subsequent instruction is just a question.
const locateAndPick=new RegExp('^'+option+'(?:在)?哪(?:里|儿)(?:呢|啊)?[，,?？]'+
  '(?:帮我|给我|请你?)?(?:选中|选|切到|点选|点击)它(?:吧|一下)?[。.!！]?$','iu')
const continuePick=new RegExp('^(?:然后|接着|接下来)[，,]?(状态|分类|页签|类型)(?:选[择中]?|切换?到|改成)'+
  option+'(?:啊|呀|呗|吧)[?？。.!！]?$','iu')

// Cloud punctuation can attach a question mark to a sentence-final
// particle. Only consume it inside a complete, explicitly addressed
// route or a named field with both its option and role. Never trim a query.
const directedVisit = new RegExp('^(?:我(?:现在)?(?:想|要|得)(?:先)?)?(?:跳转到|转到|跳到|前往|切换?到|进入|去|打开)('+
  publicPageName+')'+pageEnding+'?$','u')
const statedDestination=new RegExp('^(?:我)?(?:想|要)找('+publicPageName+')(?:这个页面)?'+
  '(?:请|帮我|就)?(?:去|带我去|切换?到|转到)(?:那里|那儿|那边)$','u')
const reaffirmedPage=new RegExp('^(?:我)?(?:要|想)(?:进(?:入)?|去|打开)('+publicPageName+')(?:页面|那一页|这页)?'+
  '(?:请你?|帮我|就)?(?:切换?|转|带我)过去$','u')
const confirmedVisit = new RegExp('^('+publicPageName+')(?:对|没错)(?:去|打开|进入|前往)\\1(?:那边|这边|页面)?$','u')
// Keep the entire introduction bound to its selector. Looking at
// a field alone, a reported choice, or another field is not a click.
const inspectField = new RegExp('^先看(?:看|一下)?(分类|状态|类型|页签|标签页?)(?:筛选)?(?:栏|框)?'+
  '(?:然后再?|接着|再)?(?:选中|选择|点选|选)(?:里(?:面)?的|其中的)?'+option+'$','iu')
const inspectPage = new RegExp('^先看(?:看|一下)?('+publicPageName+')'+pageEnding+'$','u')
const fieldSelection = new RegExp('^(?:就在|在|从)?(?:这些|这组|这个|那个)?(状态|分类|类型|页签|标签页?)'+
  '(?:筛选[栏框]?|选项|栏)?(?:里(?:面)?|当中|中|内|那里|这里|那边|这边)(?:先)?(?:请你?|帮我|给我|替我)?(?:选择|选中|选|点选|点击)(?:一下)?'+
  '(?:[这那]一?个)?('+labels+'|[\\p{Script=Han}]{4})(?:的项|的?(?:[这那]一?个)?(选项|分类|状态|类型|页签|标签页?))?$','iu')

// A sound-alike is eligible only between a literal selector and its
// option marker. Never use this for an unlabelled noun or a search term.
function markedOption(label:string,role:string,mode?:string) {
  if(label.length!==4||/[不别禁勿停删撤]/u.test(label))return
  const matches=tabs.filter(x=>x.mode===mode && fields[x.field]===role && x.label.length===label.length &&
    [...label].filter((c,i)=>x.label[i]===c).length>=2 && sameLabel(label,x.label))
  return matches.length===1?matches[0]!.label:undefined
}
// A spoken field can be repeated around the choice. Require them
// to agree instead of treating the first occurrence as a pane request.
const repeatedField=new RegExp('^(?:我)?(?:看下|看看|看一下)(标签页?|页签|分类|状态|类型)[，,]'+
  '(?:选[择中]?|点选|切换?到)(?:[那这]个)?'+option+'的?\\1(?:吧|哈|呀)?[。！.!]?$','iu')
const resumePage=new RegExp('^我(?:先)?(?:停下|放下|放一放)(?:手头|手上)的(?:活儿?|事|工作)[，,]现在(?:请|帮我)?'+
  '(?:前往|切换?到|进入|打开)('+publicPageName+')(?:页面)?[。！.!]?$','u')
function addressedControl(words:string,mode?:string) {
  // Keep the object/verb order. An imperative with 把 and a literal
  // side can end in an ASR question mark. A status query without that
  // construction must still return the current state without a click.
  const imperative=compact(words.slice(0,-1)).replace(/^[你您](?=帮我|给我)/u,'').replace(lead,'')
  if(/^(?:把|将)/u.test(imperative)&&/[啊呀呗][?？]$/u.test(words)){
    const both=together.exec(imperative)
    if(both)return toggle(both[1]!)+'左侧栏，'+toggle(both[1]!)+'右侧栏'
    const side=oneSide.exec(imperative)
    if(side)return toggle(side[2]!)+side[1]+'侧栏'
  }
  const repeated=repeatedField.exec(words)
  if(repeated)return select(repeated[2]!,mode,fieldRole(repeated[1]))
  const resume=resumePage.exec(words)
  if(resume)return '打开'+resume[1]
  const softQuestion=/[啊呀吧呗哦][?？]$/u.test(words)
  const body=compact(words.replace(/[啊呀吧呗哦][?？]$/u,'').replace(/[哦啦][。！.!]?$/u,''))
    .replace(/^[你您](?=帮我|给我|替我)/u,'').replace(lead,'')
  if(!body||/[?？]/u.test(body))return
  const sides=directedSides.exec(body)
  if(sides&&sides[2]!==sides[4])
    return toggle(sides[1]!) + sides[2] + '侧栏，' + toggle(sides[3]!) + sides[4] + '侧栏'
  if(!softQuestion){
    const instruction=compact(words).replace(/[哦啦]$/u,'')
    const inspect=inspectField.exec(instruction)
    if(inspect)return select(inspect[2]!,mode,fieldRole(inspect[1]))
    const goal=inspectPage.exec(instruction)??statedDestination.exec(body)??reaffirmedPage.exec(body)
    if(goal)return '打开'+goal[1]
    const field=fieldFirst.exec(body)
    if(field)return select(field[2]!,mode,fieldRole(field[1]))
    const named=namedFirst.exec(body)
    if(named)return select(named[1]!,mode,fieldRole(named[2]))
  }
  const command=body.replace(/^(?:对了|接下来|然后|接着)(?:我要|请|帮我)?(?=在|从)/u,'')
  const field=fieldSelection.exec(command)
  if(field){
    const [,role,label,end]=field
    if(softQuestion&&!end&&!/^(?:在)?(?:状态|类型|分类)筛选(?:里面?|中|内)选/u.test(command))return
    const name=fieldRole(role)!
    if(end&&end!=='选项'&&end!==name&&!(name==='页签'&&end.startsWith('标签')))return
    const literal=select(label!,mode,name)
    if(literal||end!=='选项')return literal
    const heard=markedOption(label!,name,mode)
    return heard?select(heard,mode,name):undefined
  }
  if(softQuestion&&!/^(?:麻烦[你您]?|请你?|帮我|给我|替我)/u.test(words))return
  const visit=directedVisit.exec(body)??confirmedVisit.exec(body)
  if(visit)return '打开'+visit[1]
}

// A spoken heading can only qualify a selector or sidebar on the
// page we already occupy. It cannot initiate navigation, set a search
// string, or silently discard another request in front of the action.
function publicControl(speech:string,mode?:string) {
  let words=speech.replace(/ /gu,'')
  const heading=/^(?:在)?(插件(?:中心)?|知识库|定时任务|计划任务)(?:[这那](?:边|里|儿))[，,]?(.+)$/u.exec(words.replace(lead,''))
  if(heading){
    const current=heading[1]!.startsWith('插件')?'integrations':heading[1]==='知识库'?'knowledge':'scheduled'
    if(current!==mode)return
    words=heading[2]!.replace(lead,'')
    if(!/^(?:(?:把|将)?[左右]|(?:在|从)?(?:分类|状态|类型|标签|页签))/u.test(words))return
  }
  const next=continuedSelection(words)
  if(next)return select(next.label,mode,fields[next.field])
  const directed=addressedControl(words,mode)
  if(directed)return directed
  const ask=locateAndPick.exec(words)
  if(ask)return select(ask[1]!,mode)
  const follow=continuePick.exec(words)
  if(follow)return select(follow[2]!,mode,follow[1])
  const polite=courteous.exec(words)?.[1]
  const body=compact(polite??words).replace(/[哦啦]$/u,'').replace(/^(?:啊|嗯|哦)[?？]/u,'').replace(lead,'')
  if(!body||/[?？]/u.test(body))return
  const page=visit.exec(body)??pageThenVerb.exec(body)
  if(page)return '打开'+page[1]
  const pair=together.exec(body)
  if(pair)return toggle(pair[1]!)+'左侧栏，'+toggle(pair[1]!)+'右侧栏'
  const single=oneSide.exec(body)
  if(single)return toggle(single[2]!)+single[1]+'侧栏'
  const reset=revert.exec(body)
  if(reset)return select(reset[2]!,mode,reset[1])
  const choice=chooseFirst.exec(body)
  if(choice){
    const suffix=choice[3]!
    const role=suffix==='的任务'||suffix==='状态'?'状态':suffix.endsWith('分类')?'分类':suffix.endsWith('类型')?'类型':undefined
    const field=fieldRole(choice[1])
    if(role&&field&&field!==role)return
    return select(choice[2]!,mode,role??field)
  }
}

export function onlineControl(raw:string, mode:string|undefined) {
  if(raw.length>70 || /[\r\n“”‘’"「」『』《》]/u.test(raw))return raw
  const closed=publicControl(raw,mode)
  if(closed)return closed
  if(/[?？]/u.test(raw))return raw
  const text=raw.replace(/ /gu,'').replace(/[。!.！]$/u,'')
  // A lookup can end in a particle that belongs to the original term.
  // Only normalize the surrounding syntax for completely delimited forms.
  const spoken=text.replace(lead,'')
  const body=compact(spoken)
  const pair=/^(?:我还?(?:想|得|要)看([左右])边)?([左右])(?:边|侧)(?:栏)?(?:先)?(?:展开|打开)([左右])(?:边|侧)(?:栏)?(?:先)?(?:收一收|收起来|收起|折叠起来)$/u.exec(body)
  if(pair&&(!pair[1]||pair[1]===pair[2])&&pair[2]!==pair[3])
    return '展开'+pair[2]+'侧栏，收起'+pair[3]+'侧栏'
  const route=routeAndSelect(spoken.replace(/[，,]/gu,''),raw)
  if(route)return route
  if(!mode||!['scheduled','integrations','knowledge'].includes(mode))return raw
  const scoped=explicitScope(spoken,mode,raw)
  if(scoped)return scoped
  // A leading one-syllable selector can share a pronunciation with a
  // noun. Accept it only when BOTH fields have literal, distinct roles.
  if(mode==='scheduled'){
    const task=currentTaskSearch(spoken)??namedTaskControls(body)
    if(task)return task
  }
  const controls=body.replace(/^我(?:手头|这边|现在)?(?:得|要|准备|想)(?:先)?(?:统计|登记|核对|汇总|排查|记录|整理|检查)(?:一下|下)?(?=状态)/u,'')
  const action=controls.slice(0,1)
  const both=columns.exec(controls) ?? (sameLabel(action,'选') && columns.exec('选'+controls.slice(1)))
  if(mode==='scheduled'&&both&&value(both[1]!)?.field==='status'&&value(both[2]!)?.field==='type')
    return '状态选'+both[1]+'，类型选'+both[2]
  if(mode==='knowledge'){
    const target='(?:当前)?文件资料(?:里(?:面)?|中|内|[这那内]一?页|这个页签|[这那]一?栏)?'
    const files=new RegExp('^(?:到|去|在|从)?'+target+'[，,]?(?:请|帮我|给我|再)?'+
      '(?:搜索|检索|查找|搜一下|查一下|找一下|(?:搜|查|找)个(?!人|体|税|性|别|股|头|案|数|资|位|子|唱|中|展)|搜|查|找)'+
      '([\\p{Script=Han}A-Za-z0-9_-]{2,26})$','u').exec(spoken)
    const word=files?.[1]
    if(word&&raw.replace(/[。！.!]$/u,'').endsWith(word)&&plainNoun(word)&&
        !/^(?:个|下|一[下个])|排序|移动|改名|分享|上传|打开|发[给送]|复制|[和及并]且?|^出/u.test(word))
      return '在文件资料里搜索'+word
    if(/^(?:把)?(?:当前)?文件资料(?:里|中)?(?:的)?搜索框(?:清空|清除)$/u.test(body))return '清空文件资料搜索框'
    // The file port verifies that this section is already active and
    // that the only write is to its query. Never switch tabs to clear.
    const clear=/^(.{4,18}?)(?:再|然后|接着|随后)(.+)$/u.exec(body.replace(/[哦啦]$/u,''))
    if(clear&&onlyClearInput(clear[2]!)){
      const chosen=fieldSelection.exec(clear[1]!)
      if(chosen&&fieldRole(chosen[1])==='页签'&&chosen[2]==='文件资料'&&
          (!chosen[3]||chosen[3]==='选项'||fieldRole(chosen[3])==='页签'))return '清空文件资料搜索框'
    }
    return raw
  }
  const reset=assignmentAndReset.exec(body)
  if(reset&&onlyClearInput(reset[3]!)){
    const slot=value(reset[2]!)
    if(slot&&slot.mode===mode&&fields[slot.field]===reset[1]&&(mode==='scheduled'||!body.includes('任务'))){
      const target=mode==='scheduled'?'任务'+reset[1]:reset[1]
      return '把'+target+'改成'+slot.label+'，再清空搜索框'
    }
  }
  if(mode==='integrations'){
    // Keep the order: the empty query belongs to the new category only.
    const cleared=/^(?:我(?:现在)?(?:腾不出手|没空操作))?(?:帮我|给我|替我)?(?:把)?(?:分类)?(?:换到|切换?到|选中?)(技能|应用|插件|MCP)(?:分类|[这那]一?栏)?(?:顺便|然后|再|顺手)(?:清(?:一?下|空|除)|清理)(?:搜索[框栏]|搜索词)$/iu.exec(body)
    const trailing=/^(?:把)?(?:分类)?(?:换到|切换?到|选中?)(技能|应用|插件|MCP)(?:分类|[这那]一?栏)?(?:顺便|然后|再|顺手)?(?:之前|以前|原来|刚才|上次)(?:输入|填|搜)?的(?:搜索[框栏]|搜索词|关键词)(?:给我|帮我)?(?:清空|清除|去掉|清掉)$/iu.exec(body)
    const pick=categoryThenReset.exec(body)
    const category=(trailing??cleared)?.[1]??(pick&&onlyClearInput(pick[2]!)?pick[1]:undefined)
    const slot=category&&value(category)
    if(slot&&slot.field==='category')return '把分类切到'+slot.label+'，再清空搜索框'
  }
  const counted=/^([\p{Script=Han}]{2,8}?)[，,]?(?:这|那)?([两俩二三四五六七八2-8])个?字[，,]?(?:请|给我|帮我|麻烦你?)?(?:搜搜|搜一下|找一下|搜索|查一下|查找|检索)(?:吧|呗)?$/u.exec(spoken)
  if(counted&&raw.includes(counted[1]!)&&plainNoun(counted[1]!)){
    const count=Number(counted[2])||'零一二三四五六七八'.indexOf(counted[2]!.replace(/[两俩]/u,'二'))
    if(count===[...counted[1]!].length)return '搜索'+counted[1]
  }
  const literal=spoken.replace(/[，,]/gu,'')
  // In “search the list for the keyword X”, the word marker names
  // the argument. Require a literal list, contiguous word and marker.
  const literalTerm=/^(?:在|从)(?:当前|这个)?列表(?:里面?|中|内)(?:搜索|查找|检索|搜一下|搜)([\p{Script=Han}a-zA-Z0-9]{2,13}?)(?:这个|这组)(?:关键[词字]|词)[，,]?[哦啊呀哈]?$/u.exec(spoken)
  if(literalTerm&&plainNoun(literalTerm[1]!)&&!/关键词|关键字|这个|这组|别动|不用|不必|先别|不要|算了|稍等|停止|取消/u.test(literalTerm[1]!))
    return '搜索'+literalTerm[1]
  // A continuation may refer to the current list, but it must name a
  // search action and the entire literal. It cannot supply a new scope.
  const followSearch=/^(?:还有[哦啊]?|接着|然后|接下来|再)[，,]?(?:去|到|在)(?:这个|当前)?列表(?:里面?|中|内)(?:搜索|搜一下|搜|检索|查找)([\p{Script=Han}A-Za-z0-9]{2,13})$/u.exec(spoken)
  if(followSearch&&mode!=='knowledge'&&plainNoun(followSearch[1]!)&&!/怎么|哪个|可以|能否|好[么吗]|一下|还是|取消|别动/u.test(followSearch[1]!))
    return '搜索'+followSearch[1]
  const inList=/^(?:在|从)(?:这[里儿]|这(?:个)?列表(?:里|中)|当前列表(?:中|里)?)(?:帮我|给我)?(?:找一下|查一下|查找|检索)([\p{Script=Han}A-Za-z0-9]{2,13})$/u.exec(literal)
  if(inList&&plainNoun(inList[1]!)&&raw.replace(/[。!.！]$/u,'').endsWith(inList[1]!))return '搜索'+inList[1]
  const lookup=scopeThenSearch.exec(literal)
  if(lookup&&plainNoun(lookup[2]!)&&value(lookup[1]!)?.mode===mode&&
      raw.replace(/[。!.！]$/u,'').endsWith(lookup[2]!)){
    if(mode==='scheduled'&&value(lookup[1]!)?.field==='status'&&!/分类|类型/u.test(literal))
      return scopedSearch(raw,lookup[1]!,'status',lookup[2]!)
    if(mode==='integrations'&&value(lookup[1]!)?.field==='category'&&!/状态|类型/u.test(literal))
      return scopedSearch(raw,value(lookup[1]!)!.label,'category',lookup[2]!)
  }
  const fronted=/^([\p{Script=Han}a-zA-Z0-9]{2,9})[，,]?(?:帮忙|麻烦你?|给我|帮我|替我)(?:在这(?:里|儿)?|在列表里)(?:搜搜|搜一下|找一下|查一下|检索一下)$/u.exec(spoken)
  if(fronted&&raw.includes(fronted[1]!)&&plainNoun(fronted[1]!)&&!/打开|前往|我|他|她|说|去|想|在|不用|看到|看下|还是|等下|能否|是否/u.test(fronted[1]!))
    return '搜索'+fronted[1]
  return raw
}
