import { publicPageName, publicPages } from '../../shared/spoken-navigation'
import { interfaceFields, type InterfaceField } from '../../shared/command-interface'
import { fixedNavigation } from './choice-confirmation'
import { sameLabel } from './interface-sounds'

// Only normalize a complete instruction. Do not rewrite view titles,
// free text or anything inside an explicit quote. The original utterance
// still passes the privacy and withdrawal checks before normal routing.
const lead = /^(?:(?:呃|嗯|嗨|诶|哎|唉|哦|那个|好吧|咱们?|帮个忙|麻烦[你您]?|请[你您]?|帮忙|帮我|给我|替我|快点?|赶紧|先|直接|要不|现在)[，,]?){0,6}/u
const softEnd = /(?:就行了?|就好|好了|吧|呗|啊|呀|哈|嘛){1,2}$/u
const verb = '(?:去|前往|进(?:入)?|到|切换?到|切换?回|打开|回到|回|转到|点开)(?:一下|下)?'
const visit = new RegExp('^'+verb+'('+publicPageName+')(?:[这那]一?页|这个页面)?$','u')
const fields = {status:'状态',category:'分类',library:'页签',type:'类型'} as const
const modes = {status:'scheduled',category:'integrations',library:'knowledge',type:'scheduled'} as const
const tabs = (Object.keys(interfaceFields) as InterfaceField[]).flatMap(field =>
  Object.values(interfaceFields[field]).map(label => ({label,field,mode:modes[field]})))
  .sort((a,b)=>b.label.length-a.label.length)
const option = '(' + tabs.map(x=>x.label).join('|') + ')'
const decoration = '(?:[这那]一?(?:类|项|栏|页|组|个)|的?[页标]签|分类|内页|状态|类型)?'
const front = '(?:(?:筛选|选择|切换|改成|修改|设定|设置|筛|选|切|换|改|调|设|看|用|点)(?:一下|下|出|中|到|成|回|为)?|只[看留]|点击)'
const value = (word: string) => tabs.find(x=>x.label.toLowerCase()===word.toLowerCase())
const compact = (s:string) => s.replace(/[ ，,]/gu,'').replace(/[。!.！]$/u,'').replace(softEnd,'')
const note = '(?:对不起|我?(?:说错了|说反了|说岔了|口误了?)|不对|错了)'
const selfEdit = new RegExp('^(?:把)?(分类|状态|页签)?(?:先)?'+front+option+decoration+'(?:哎|啊|诶|哦)?'+note+
  '(?:我)?(?:现在|先|还是|应该)?(?:请|帮我|给我)?'+front+option+decoration+'$','iu')
const preferred = new RegExp('^(?:(?:我想看|我要看)的?)?不是'+option+decoration+'(?:而)?(分类|状态|页签)?'+
  '(?:是|改成|换成|选|切到|要看|要)'+option+decoration+'(?:按这个筛选?|就选这个|按这个选)?$','iu')
const repeated = new RegExp('^(?:我要看|我想看|只看|选|切到)'+option+decoration+'不是'+option+decoration+
  '(?:就|请|帮我)?'+front+option+decoration+'$','iu')

// A repair needs two distinct labels from the very same visible selector.
// A page, a row name, an implicit "other one" and any extra instruction
// cannot be interpreted as a replacement. Never apply the first option.
export function onlineRevision(raw:string, mode:string|undefined) {
  if (raw.length>56 || /[?？\r\n]/u.test(raw))return
  const text=compact(raw).replace(lead,'')
  const self=selfEdit.exec(text), want=preferred.exec(text), again=repeated.exec(text)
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
  if(raw.length>30 || /[?？\r\n]/u.test(raw))return
  const body=compact(raw).replace(lead,'')
  const spoken=/^(进一下|直接进|去一下|切换到|返回|回到|回|打开|进|去)([\p{Script=Han}]{4,6})$/u.exec(body)
  const pages=publicPages
  const candidates=pages.filter(label=>{
    if(spoken&&spoken[2]!==label){
      const heard=spoken[2]!
      if(heard.length===label.length&&[...label].filter((c,i)=>c===heard[i]).length>=2&&sameLabel(heard,label))return true
    }
    if(!body.endsWith(label))return false
    const heard=body.slice(0,-label.length)
    return !/[不别无禁莫停否没勿甭]/u.test(heard)&&['进一下','直接进','进入','去一下'].some(v=>heard!==v&&sameLabel(v,heard))
  })
  return candidates.length===1 ? fixedNavigation('打开'+candidates[0]!) : undefined
}

// A single control may be named before or after the instruction. Only
// after consuming the entire sentence do we produce the ordinary command
// for that control. Live field checks still run in ClientInterface.
const chooseFirst = new RegExp('^(?:把)?(状态|分类|类型|页签)?(?:筛选|选择)?(?:还?是|直接|先)?'+front+option+decoration+'$','iu')
const namedFirst = new RegExp('^'+option+decoration+'(?:给我|帮我|替我|麻烦你?)?(?:选[中上]?|切(?:换)?过去|切一下|切过去|打开这一栏|筛出来|给我选)(?:一下|下)?$','iu')
const revert = /^(?:把)?(状态|分类|类型)(?:筛选|选择)?(?:改回|恢复(?:成|到|为)?|回到|换回|切回)(全部类型|全部)$/u
const scopeThenSearch = new RegExp('^(?:(?:把)?(?:状态|分类)?(?:选择?|切换?到|换成|只看|先筛选?|筛选?[出到]?|只留|看(?:看)?))?'+
  option+'(?:的|分类|状态)?(?:列表|结果)?(?:里面?|当中|中|内)?(?:再|然后|接着)?(?:在(?:这里|这儿?|列表里))?(?:帮我|给我|替我)?'+
  '(?:搜索|搜一下|搜|查一下|查找|查|找一下|找下|检索)([\\p{Script=Han}A-Za-z0-9]{2,13})$','iu')
const plainNoun = (s:string) => !/然后|接着|另外|顺便|随后|再|帮我|给我|点击|下载|调整|选中|就行|不要|改成|打开|修改|添加|创建|那一|这个|先去|一下|内容|结果|清空|清除|问问|取消|删|搜|查|筛|[吗呢啊呀吧呗]$/u.test(s)
const select = (label:string,mode?:string,role?:string)=>{
  const slot=value(label)
  if(!slot||slot.mode!==mode || (role&&role!==fields[slot.field]))return
  return slot.field==='type'?'类型选'+slot.label:'点击'+slot.label+'标签'
}
const columns = new RegExp('^(?:把)?(?:任务)?(?:状态)?(?:先)?(?:选[中择]?|筛选?[到出]?|换成|只留|只看)'+option+'的?(?:再|然后)?(?:把)?类型(?:嘛)?(?:要|选[择中]?|切换?到|设为|改成)'+option+'$','iu')

export function onlineControl(raw:string, mode:string|undefined) {
  if(raw.length>70 || /[?？\r\n“”‘’"「」『』《》]/u.test(raw))return raw
  const text=raw.replace(/ /gu,'').replace(/[。!.！]$/u,'')
  // A lookup can end in a particle that belongs to the original term.
  // Only normalize the surrounding syntax for completely delimited forms.
  const spoken=text.replace(lead,'')
  const body=compact(spoken)
  const page=visit.exec(body)
  if(page)return '打开'+page[1]
  const fold=/^(?:把|将)?([左右])(?:手)?(?:边|侧)?(?:的)?(?:侧边栏|边栏|栏|面板)(?:给我|帮我)?(?:折|收)(?:起来|一收)(?:一下|下)?$/u.exec(body)
  if(fold)return '收起'+fold[1]+'侧栏'
  const pair=/^(?:我还?(?:想|得|要)看([左右])边)?([左右])(?:边|侧)(?:栏)?(?:先)?(?:展开|打开)([左右])(?:边|侧)(?:栏)?(?:先)?(?:收一收|收起来|收起|折叠起来)$/u.exec(body)
  if(pair&&(!pair[1]||pair[1]===pair[2])&&pair[2]!==pair[3])
    return '展开'+pair[2]+'侧栏，收起'+pair[3]+'侧栏'
  const cross=/^(?:去|到|打开|切到|进(?:入)?)(?:一下|下)?(插件中心|知识库)(?:里|的)?(?:选[择中]?|点[开击]?|切换?到)(技能|插件|应用|MCP|文件资料|经验记忆)(?:分类|[这那]一?栏|页签|标签)?$/iu.exec(body)
  if(cross&&value(cross[2]!)?.mode===(cross[1]==='插件中心'?'integrations':'knowledge'))
    return '去'+cross[1]+'，选'+cross[2]
  if(!mode||!['scheduled','integrations','knowledge'].includes(mode))return raw
  const reset=revert.exec(body)
  if(reset)return select(reset[2]!,mode,reset[1])??raw
  const single=chooseFirst.exec(body)
  if(single)return select(single[2]!,mode,single[1])??raw
  const named=namedFirst.exec(body)
  if(named)return select(named[1]!,mode)??raw
  // A leading one-syllable selector can share a pronunciation with a
  // noun. Accept it only when BOTH fields have literal, distinct roles.
  const action=body.slice(0,1)
  const both=columns.exec(body) ?? (sameLabel(action,'选') && columns.exec('选'+body.slice(1)))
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
    return raw
  }
  if(mode==='integrations'){
    // Keep the order: the empty query belongs to the new category only.
    const cleared=/^(?:我(?:现在)?(?:腾不出手|没空操作))?(?:帮我|给我|替我)?(?:换到|切换?到|选中?)(技能|应用|插件|MCP)(?:分类|[这那]一?栏)?(?:顺便|然后|再|顺手)(?:清(?:一?下|空|除)|清理)(?:搜索[框栏]|搜索词)$/iu.exec(body)
    if(cleared)return '把分类切到'+cleared[1]+'，再清空搜索框'
  }
  const counted=/^([\p{Script=Han}]{2,8}?)[，,]?(?:这|那)?([两俩二三四五六七八2-8])个?字[，,]?(?:请|给我|帮我|麻烦你?)?(?:搜搜|搜一下|找一下|搜索|查一下|查找|检索)(?:吧|呗)?$/u.exec(spoken)
  if(counted&&raw.includes(counted[1]!)&&plainNoun(counted[1]!)){
    const count=Number(counted[2])||'零一二三四五六七八'.indexOf(counted[2]!.replace(/[两俩]/u,'二'))
    if(count===[...counted[1]!].length)return '搜索'+counted[1]
  }
  const literal=spoken.replace(/[，,]/gu,'')
  const lookup=scopeThenSearch.exec(literal)
  if(lookup&&plainNoun(lookup[2]!)&&value(lookup[1]!)?.mode===mode&&
      raw.replace(/[。!.！]$/u,'').endsWith(lookup[2]!)){
    if(mode==='scheduled'&&value(lookup[1]!)?.field==='status'&&!/分类|类型/u.test(literal))
      return '状态改成'+lookup[1]+'，再搜一下'+lookup[2]
  }
  const fronted=/^([\p{Script=Han}a-zA-Z0-9]{2,9})[，,]?(?:帮忙|麻烦你?|给我|帮我|替我)(?:在这(?:里|儿)?|在列表里)(?:搜搜|搜一下|找一下|查一下|检索一下)$/u.exec(spoken)
  if(fronted&&raw.includes(fronted[1]!)&&plainNoun(fronted[1]!)&&!/打开|前往|我|他|她|说|去|想|在|不用|看到|看下|还是|等下|能否|是否/u.test(fronted[1]!))
    return '搜索'+fronted[1]
  return raw
}
