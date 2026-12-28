import { it, expect, vi } from 'vitest'
import { groundQuery } from '../src/main/quick-command/scene-query'
import { interfaceFields, type InterfaceChange, type InterfaceSnapshot } from '../src/shared/command-interface'
import { assertTaskEdits, listBatch, libraryBatch } from '../src/main/quick-command/interface-batch'
import { controlIntent } from '../src/main/quick-command/interface-activation'
import { pairedPanel, requestedCollapse } from '../src/main/quick-command/interface-series'
import { searchResetTarget, literalFilter, pairedFilterRequest, viewForm } from '../src/main/quick-command/interface-form'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { interfaceCandidate, interfacePlan, interfaceVeto } from '../src/main/quick-command/interface-intent'
import { checkedSearch } from '../src/main/quick-command/interface-search'
import { choiceSequence } from '../src/main/quick-command/choice-sequence'
import { listCorrection } from '../src/main/quick-command/list-correction'
import { searchLiteral } from '../src/main/quick-command/interface-clauses'

it('accepts selector courtesies only around one offered field, value and complete operation',()=>{
  for(const field of ['status','type','category'] as const) {
    const noun={status:'任务状态',type:'任务类型',category:'分类'}[field]
    const surface=field==='category'?'integrations':'scheduled'
    for(const [id,label] of Object.entries(interfaceFields[field])) {
      for(const words of [
        '行，现在'+noun+'那一栏给我选'+label+'吧。',
        '换个'+noun+'，就选'+label+'那个吧。',
        label+'那栏帮我点下，在'+noun+'里面。',
        '嘿，搭档，帮我把'+noun+'筛选成'+label+'吧，就这一个操作。',
        '快，在'+noun+'里点'+label+'嘛，就这！',
        '选'+noun+'这儿我要'+label+'啊。',
      ]) {
        expect(literalFilter(words),words).toEqual({field,id})
        expect(interfaceCandidate(words,surface),words).toBe(true)
        expect(viewForm(words,words.replace(/[，。！]/gu,''),surface)?.cells,words).toEqual([{field,id}])
        for(const bad of ['我在说'+words,'别'+words,words+'先等等',words+'再打开第一行',words+'？',words.replace(label,'并不是'+label),
          words.replace(noun,'订单号'),words.replace(label,label+'或其他')]) {
          expect(literalFilter(bad),bad).toBeFalsy()
        }
      }
    }
  }
  for(const field of ['category','library'] as const) {
    for(const [id,label] of Object.entries(interfaceFields[field])) {
      const click='嘿，助手，快帮我把'+label+'这个'+(field==='category'?'分类':'标签')+'给点开呗！'
      expect(controlIntent(click),click).toEqual({names:[field+'.'+id],area:'center'})
      for(const wrong of ['别'+click,'我说'+click,click+'然后发送',click+'？',click.replace(label,'第一个')])
        expect(controlIntent(wrong),wrong).toBeUndefined()
    }
  }
  for(const invalid of ['嘿搭档，点高亮','嘿搭档，点第一条','嘿搭档，点保存','嘿助手，点右边第二个就行'])
    expect(controlIntent(invalid),invalid).toBeUndefined()
})

it('keeps attention words, a location and an explicit restatement on one named task selector',()=>{
  for(const field of ['status','type'] as const){
    const noun=field==='type'?'任务类型':'任务状态'
    const labels=Object.values(interfaceFields[field])
    const other=field==='type'?'状态':'类型'
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const command=noun+'选'+label
      const phrases=[
        noun+'给筛一下，我现在只想看'+label,
        '我想要在'+noun+'筛选里选'+label+'，你直接帮我做吧'
      ]
      for(const phrase of phrases){
        const local=phrase.replace(/，/gu,'')
        const hosted=phrase+'。'
        expect(pairedFilterRequest(local,hosted,'scheduled'),phrase).toBe(command)
        expect(pairedFilterRequest(local,hosted,'integrations')).toBeUndefined()
        for(const x of [local+'？',local+'再搜东区','别'+local,local+'撤了',local.replace(noun,other),
          '我说'+local,local+'再选其他的',local.replace(label,labels.find(s=>s!==label)!)]){
          expect(pairedFilterRequest(x,hosted,'scheduled'),x).toBeUndefined()
          if(!labels.some(s=>local.replace(label,s)===x))
            expect(pairedFilterRequest(x,x,'scheduled'),x).toBeUndefined()
        }
      }
      for(const where of ['这里','那边','这栏']){
        const value=noun+where+'你给我调成'+label
        const all='我想全看一看，'+value
        expect(pairedFilterRequest(all,all.replace('，',''),'scheduled')).toBe(id==='all'?value:undefined)
        expect(viewForm(value,value,'scheduled')?.cells).toEqual([{field,id}])
      }
      for(const lead of ['你','马上','赶紧','立刻']){
        const request=lead+'把'+noun+'筛选直接改成'+label+'吧'
        expect(viewForm(request,request,'scheduled')?.cells,request).toEqual([{field,id}])
        expect(()=>viewForm(request,request.replace(label,labels.find(s=>s!==label)!),'scheduled')).toThrow()
      }
    }
  }
})

it('keeps the selector and a following imperative together until the two readings agree',()=>{
  for(const field of ['type','status'] as const){
    const noun=field==='status'?'任务状态':'任务类型'
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const choice='把'+noun+'筛选成'+label
      const spoken='你'+choice+'吧'
      const local=spoken+'现在就做'
      const hosted=spoken+'？现在就做。'
      expect(pairedFilterRequest(local,hosted,'scheduled')).toBe(choice)
      expect(pairedFilterRequest(local,hosted,'integrations')).toBeUndefined()
      expect(pairedFilterRequest(local,hosted,'research')).toBeUndefined()
      expect(pairedFilterRequest(choice+'啦',choice+'啦。','scheduled')).toBe(choice)
      for(const other of [spoken,spoken+'？',hosted,spoken+'立刻执行',local+'？',local+'先等等',
        local+'然后打开任务',local+'，查一查',local.replace(noun,field==='type'?'状态':'类型')]){
        expect(pairedFilterRequest(other,hosted,'scheduled'),other).toBeUndefined()
      }
      for(const both of [choice+'了',choice+'了？','我说'+local,'我在问'+spoken,'别'+local,local+'再暂停任务']){
        expect(pairedFilterRequest(both,both,'scheduled'),both).toBeUndefined()
      }
      const all='让我看所有的，'+noun+'这里切成'+label
      const reading=pairedFilterRequest(all,all.replace('，',''),'scheduled')
      if(id==='all')expect(reading).toBe(noun+'这里切成'+label)
      else expect(reading).toBeUndefined()
    }
  }
})

it('keeps a polite or urgent tag paired with the full choice, visible filter mode and field verb',()=>{
 for(const [field,mode,verb] of [['category','integrations','改成'],['type','scheduled','切到'],['status','scheduled','筛选成']] as const){
  const noun={category:'分类',type:'任务类型',status:'任务状态'}[field]
  for(const [id,label] of Object.entries(interfaceFields[field])){
   const change='把'+noun+verb+label
   const polite='麻烦'+change+'吧可以吗'
   const urgent='你快'+change+'吧，现在就做。'
   const peer=urgent.replace('吧，','把').slice(0,-1)
   expect(pairedFilterRequest(polite,polite.replace('吧','吧？')+'？',mode),polite).toBe(change)
   expect(pairedFilterRequest(peer,urgent,mode),urgent).toBe(change)
   expect(literalFilter(change)).toEqual({field,id})
   for(const bad of ['请问'+polite,'别'+polite,'他说'+polite,polite+'不用了',polite+'然后运行它',polite.replace(verb,'看看'),polite.replace('吧','不对'),polite.replace('可以吗','行不行')]){
    expect(pairedFilterRequest(polite,bad,mode),bad).toBeUndefined()
    expect(pairedFilterRequest(bad,bad,mode==='integrations'?'scheduled':'integrations')).toBeUndefined()
   }
   expect(pairedFilterRequest(peer,peer,mode)).toBeUndefined()
   expect(pairedFilterRequest(peer,urgent.replace('马上','现在').replace('就做','就发'),mode)).toBeUndefined()
  }
 }
 for(const text of ['帮我看看状态可以吗','请把状态改成已完成可以吗','帮我把应用安装好吧可以吗','把任务类型筛选成全局任务吗','帮我把分类切到插件吧，可以吗然后打开第一个']){
  for(const mode of ['scheduled','integrations','research'])expect(pairedFilterRequest(text,text,mode),text).toBeUndefined()
 }
})

it('clears only the existing knowledge query when both readings identify text in its search box',()=>{
  const rest={folderId:'folder',savedOnly:true,sort:'name' as const,ascending:true}
  const base={...rest,query:'会务安排'}
  for(const words of [
    '你去文件资料那一页，把上面搜索框里填的东西清了呗。',
    '请把当前检索框里面输入的东西都清掉吧',
    '到知识库的文件资料页，把顶部搜索栏中刚才写入的文字清空',
    '麻烦帮我将上方的搜索框里打的内容抹掉',
    '请清空上面搜索框里填的内容',
    '搜索框里填的文字帮我清掉',
    '把搜索框里刚刚填的字都给我清干净。',
  ]){
    const local=words.replace(/[，。]/gu,'')
    expect(libraryBatch(words,local,base),words).toEqual(rest)
    expect(base.query).toBe('会务安排')
    for(const other of [undefined,'清空所有筛选','查找会议',local+'然后再删记录',local+'吗？',
      '请把当前检索框里面输入的东西别清掉','你去经验记忆那一页把上面搜索框里填的东西清了呗']){
      expect(()=>libraryBatch(words,other,base),String(other)).toThrow()
      if(other)expect(()=>libraryBatch(other,words,base),other).toThrow()
    }
  }
  for(const text of ['把上面搜索框里填的东西','你去文件资料那一页，把上面搜索框里填的东西清了呗？',
    '把当前搜索框里填的东西删除再发给我','上面搜索框里填的东西清了就行吗','请把顶部搜索框中填入的东西清空，再打开第一个']){
    expect(()=>libraryBatch(text,text,base),text).toThrow()
  }
})

it('keeps literal 看 titles unless both readings say a conversational repeat before a separate term',async()=>{
  const binding={mode:'scheduled',ownerAccountId:'qa',sessionId:'list',generation:'one'}
  const read=async(word:string,names:string[],lead='再搜搜',local=lead,count=names.length,search='搜索框为空')=>{
    const view:InterfaceSnapshot={...tasks,facts:{search},groups:{results:{names,count}}}
    const steps:InterfaceChange[]=[{field:'search',value:word}]
    await groundQuery({text:lead+word+'呗。',local:local+word+'呗',binding},steps,view,vi.fn(),new AbortController().signal,()=>{},'literal')
    return steps[0]?.value
  }
  expect(await read('看门店月报',['季度结算'])).toBe('门店月报')
  expect(await read('看台风预报',['天气'])).toBe('台风预报')
  expect(await read('看近期展览',['展览'],'再搜一搜')).toBe('近期展览')
  expect(await read('看北京周报',['看北京周报初稿','北京周报'])).toBe('看北京周报')
  for(const prefix of ['搜索','再搜','搜索词改成','把检索词改成','就搜搜','搜一下','查找']){
    expect(await read('看仓库排班',['仓库排班'],prefix)).toBe('看仓库排班')
    expect(await read('看仓库排班',['仓库排班'],'再搜搜',prefix)).toBe('看仓库排班')
  }
  for(const term of ['看板体验','看房记录','看盘提醒','看图软件','看法研究','看书笔记','看涨期权','看电影','看直播','看一看','看涨行情','看电影指南','看电视推荐','看房计划','看盘助手','看图工具']){
    expect(await read(term,[term.slice(1)])).toBe(term)
  }
  expect(await read('看杭州天气',['杭州天气'],'再搜搜','再搜搜',2)).toBe('看杭州天气')
  expect(await read('看杭州天气',['杭州天气'],'再搜搜','再搜搜',1,'已过滤')).toBe('看杭州天气')
})

it('asks about a changed polyphonic reading only for one complete, visibly different search spelling',async()=>{
  const binding={mode:'scheduled',ownerAccountId:'qa',sessionId:'list',generation:'one'}
  const check=async(word:string,names:string[],count=names.length)=>{
    const view:InterfaceSnapshot={...tasks,groups:{results:{names,count}}}
    const steps:InterfaceChange[]=[{field:'search',value:word}]
    const text='在这里搜一下'+word
    await groundQuery({text,local:text,binding},steps,view,vi.fn(),new AbortController().signal,()=>{},'literal')
    return steps[0]?.value
  }
  await expect(check('调渡',['值班调度'])).rejects.toThrow(/调渡.*调度/u)
  await expect(check('乐张',['第二乐章'])).rejects.toThrow(/乐张.*乐章/u)
  await expect(check('调渡',['值班调度','调度表'])).rejects.toThrow(/调渡.*调度/u)
  await expect(check('调渡',['值班调度','调渡'])).resolves.toBe('调渡')
  await expect(check('调渡',['值班调度'],6)).resolves.toBe('调渡')
  await expect(check('调渡',['医院调班'])).resolves.toBe('调渡')
  await expect(check('调渡',['值班调','度假计划'])).resolves.toBe('调渡')
})

it('separates a short search verb from a supported title only on an empty complete list',async()=>{
  const binding={mode:'scheduled',ownerAccountId:'owner',sessionId:'list',generation:'one'}
  const read=async(word:string,names:string[],lead='再搜',local=lead,count=names.length,search='搜索框为空')=>{
    const view:InterfaceSnapshot={...tasks,facts:{search},groups:{results:{names,count}}}
    const steps:InterfaceChange[]=[{field:'search',value:word}]
    await groundQuery({text:lead+word+'。',local:local+word,binding},steps,view,vi.fn(),new AbortController().signal,()=>{},'literal')
    return steps[0]?.value
  }
  expect(await read('下报表',['报表生成'])).toBe('报表')
  expect(await read('下报表',['报表生成','下载报表'])).toBe('报表')
  expect(await read('下报表',['报表生成','线下报表'])).toBe('下报表')
  expect(await read('下报表',['报表生成'],'搜','搜',7)).toBe('下报表')
  expect(await read('下报表',['报表生成'],'搜','搜',1,'筛选中')).toBe('下报表')
  for(const prefix of ['搜索','搜一搜','搜搜','搜索词改成','把列表里的关键词换成']){
    expect(await read('下报表',['报表生成'],prefix)).toBe('下报表')
    expect(await read('下报表',['报表生成'],'搜',prefix)).toBe('下报表')
  }
  for(const term of ['下周报告','下月计划','下一个客户','下星期','下期安排','下载记录','下班打卡','下单提醒']){
    expect(await read(term,[term.slice(1)]),term).toBe(term)
  }
})

const tasks: InterfaceSnapshot = {
  surface: 'scheduled',
  token: 'seed',
  facts: {},
  fields: {
    status: Object.keys(interfaceFields.status),
    type: Object.keys(interfaceFields.type),
    search: [],
  },
  selected: { status: 'all', type: 'all' },
}

it('consumes conversational selector choices completely and preserves every other field',()=>{
  for(const field of ['status','type','category'] as const) {
    const noun={status:'任务状态',type:'任务类型',category:'分类'}[field]
    const surface=field==='category'?'integrations':'scheduled'
    for(const [id,label] of Object.entries(interfaceFields[field])){
      for(const action of ['挑个','就点','帮我选一下','直接选中']){
        const words='嗯，'+noun+'里'+action+label+'好了'
        const command=pairedFilterRequest(words,words.replace('，','')+'。',surface)
        expect(command,words).toBeTruthy()
        expect(viewForm(command!,command!,surface)?.cells).toEqual([{field,id}])
        for(const other of [words+'？',words+'再打开',words+'，等等',words+'还是算了','别'+words,
          words+'然后搜排班',words+'再选'+label,words.replace(noun,'订单区域')]){
          expect(pairedFilterRequest(other,words,surface),other).toBeUndefined()
          expect(pairedFilterRequest(other,other,surface),other).toBeUndefined()
        }
        expect(pairedFilterRequest(words,words,'knowledge')).toBeUndefined()
      }
    }
  }
  for(const status of Object.values(interfaceFields.status))for(const type of Object.values(interfaceFields.type)){
    const text='麻烦把状态改成'+status+'啊，任务类型选'+type+'就行嘞'
    const command=pairedFilterRequest(text,text.replace('，','')+'！','scheduled')
    expect(command).toEqual('状态选'+status+'，类型选'+type)
    expect(pairedFilterRequest(text,text.split('，')[0]!,'scheduled')).toBeUndefined()
    expect(pairedFilterRequest(text+'，然后呢',text,'scheduled')).toBeUndefined()
  }
})

it('keeps an already selected group as a search constraint and never silently switches it',()=>{
  const lookup=(a:string,b:string|undefined,v:InterfaceSnapshot)=>checkedSearch(a,b,v,()=>undefined)
  for(const field of ['status','type','category'] as const)for(const [id,label] of Object.entries(interfaceFields[field])){
    if(id==='all')continue
    const cat=field==='category'
    const active:InterfaceSnapshot={...tasks,surface:cat?'integrations':'scheduled',
      fields:{[field]:Object.keys(interfaceFields[field]),search:[]},selected:{[field]:id}}
    const phrase='在'+label+(cat?'分类':'的那些')+'里面，再搜下排班'
    const other=phrase.replace('，再搜下','在搜一下')
    expect(lookup(phrase,other,active)).toEqual([{field:'search',value:'排班'}])
    for(const changed of [undefined,other.replace('排班','排版'),other+'再打开',other+'？',
      other.replace(label,cat?'已完成':'应用'),other.replace('搜一下','查找')])
      expect(()=>lookup(phrase,changed,active)).toThrow()
    for(const changed of [{busy:true},{selected:{}},{selected:{[field]:'all'}},{fields:{search:[]}},
      {fields:{[field]:Object.keys(interfaceFields[field])}}])
      expect(()=>lookup(phrase,other,{...active,...changed})).toThrow()
  }
})

it('treats spacing at a spoken clause break as syntax and keeps the full query literal',()=>{
  const apps:InterfaceSnapshot={...tasks,surface:'integrations',fields:{category:Object.keys(interfaceFields.category),search:[]},selected:{category:'plugins'}}
  for(const [value,label] of Object.entries(interfaceFields.category)){
    const phrase='把分类改成'+label+'，再把检索词换成松柏计划'
    const matches=[{field:'category',value},{field:'search',value:'松柏计划'}]
    for(const gap of [' ，','， ','  ,  ','　，　'])
      expect(listBatch(phrase,phrase.replace('，',gap),apps)?.steps).toEqual(matches)
    for(const changed of ['松柏 计划','松柏,计划','松柏计划北','松柏计划然后删除','松柏好了','别动','松柏计划？'])
      expect(()=>listBatch(phrase,phrase.replace('松柏计划',changed),apps)).toThrow()
  }
})

it('keeps the category and the pre-verbal search object together across navigation', () => {
  const apps: InterfaceSnapshot = { ...tasks, surface: 'integrations',
    fields: {category:Object.keys(interfaceFields.category), search:[]}, selected:{category:'plugins'} }
  for (const [value, title] of Object.entries(interfaceFields.category)) {
    const change = {field:'category', value}
    for (const label of value === 'mcp' ? ['M C P ', 'MCP'] : [title]) {
      const q = '在' + label + '分类里，把Q3_对账搜出来'
      const spoken = q.replace(/[， ]/gu, '')
      const move = '赶紧去插件中心，'
      const query = 'Q3_对账'
      expect(listBatch(q, spoken, apps)?.steps).toEqual([change, {field:'search', value:query}])
      expect(choiceSequence(move+q, move+spoken)).toMatchObject({go:'plugin', change, query})
      const result = '我要看到' + label + '分类下搜索' + query + '的结果'
      expect(listBatch(result, result, apps)?.steps).toEqual([change, {field:'search', value:query}])
      for (const sentence of ['把插件中心的分类切换到'+label, '我想在分类里选'+label, label+'那一类给我选上']) {
        expect(interfacePlan(sentence, apps).steps).toEqual([change])
        expect(() => interfacePlan(sentence, {...apps, fields:{category:[]}})).toThrow()
      }
      for (const other of [spoken+'再运行', spoken+'吗', spoken.replace(query, '它们'),
        spoken.replace(query,'Q4_对账'), spoken.replace(query,'Q3_ 对账'), '别'+spoken]) {
        expect(() => listBatch(q, other, apps)).toThrow()
        expect(() => choiceSequence(move+q, move+other)).toThrow()
      }
      expect(() => listBatch(q, undefined, apps)).toThrow()
      expect(() => listBatch(q, q, {...apps,busy:true})).toThrow()
      expect(() => listBatch(q, q, {...apps,fields:{category:[value]}})).toThrow()
    }
  }
  for (const request of ['技能分类里把它们搜出来','应用类别里把升级搜出来再运行','在插件分类里把相机搜出来，先不要动'])
    expect(() => listBatch(request, request, apps)).toThrow()
})

it('parses list locations before search verbs only in complete verified navigation',()=>{
  for(const [page,tab,go,change] of [
    ['插件中心','分类选应用','plugin',{field:'category',value:'apps'}],
    ['定时任务','状态选已完成','scheduled',{field:'status',value:'completed'}],
  ] as const){
    const phrase='去'+page+'，'+tab+'，然后在列表里搜白杨'
    const other='去'+page+tab+'再搜索白杨'
    expect(choiceSequence(phrase,other)).toMatchObject({go,change,query:'白杨'})
    const assign='帮我把'+page+'的'+tab.replace('选','改成')+'，接着在当前列表里搜白杨'
    expect(choiceSequence(assign,assign.replace('，',''))).toMatchObject({go,change,query:'白杨'})
    for(const peer of [assign.replace('改成','是'),assign.replace('改成','别改成'),assign.replace('当前','其他')])
      expect(()=>choiceSequence(assign,peer)).toThrow()
    for(const bad of [phrase.replace('列表里','其他列表里'),phrase.replace('列表里','文档里'),phrase.replace('在列表','别在列表'),
      phrase.replace('白杨','白杨北'),phrase+'并打开',phrase+'吗？',phrase.replace('在列表里','在名单里')])
      expect(()=>choiceSequence(phrase,bad),bad).toThrow()
  }
})

it('keeps every named task selector and the whole search literal in both readings',()=>{
  for(const field of ['status','type'] as const){
    const selector=field==='status'?'状态':'类型'
    const other=field==='status'?'type':'status'
    const second=field==='status'?'类型':'状态'
    for(const [value,label] of Object.entries(interfaceFields[field])){
      // Object.entries widens keys even though they come from this field's menu.
      const edit={field,value} as InterfaceChange
      const head='帮忙把任务'+selector+'这边改成'+label
      for(const [next,option] of Object.entries(interfaceFields[other])){
        const both=head+'，再将'+second+'那一栏选中'+option+'吧'
        const plan=[edit,{field:other,value:next} as InterfaceChange]
        expect(listBatch(both,both.replace('，',''),tasks)?.steps,both).toEqual(plan)
        expect(()=>assertTaskEdits(both,[edit])).toThrow()
        expect(()=>assertTaskEdits(both,plan)).not.toThrow()
      }
      for(const stem of ['下年度','下周','下单','下载','下个月','年中','本月']){
        const term=stem+'进度'
        const both=head+'，再把检索词设成'+term+'，谢谢。'
        const peer=both.replace(/[，。]/gu,'').replace('设成','射程')
        expect(listBatch(both,peer,tasks)?.steps,both).toEqual([edit,{field:'search',value:term}])
        expect(()=>assertTaskEdits(both,[edit])).toThrow()
      }
      for(const word of ['下周总结','下载进度','下单明细','下年度成本','下半年计划','天气','年中报告']){
        const both=head+'，顺便搜'+(word.startsWith('下')?'':'下')+word+'吧'
        expect(listBatch(both,both.replace('，',''),tasks)?.steps,both).toEqual([edit,{field:'search',value:word}])
        expect(()=>listBatch(both,both.replace(word,'月结'),tasks)).toThrow()
      }
    }
  }
})

const sentence = '把类型调成全局任务，然后状态设为已暂停，接着搜索月结'

it('requires the full query and selector in both readings even if a pause disappears', () => {
  for (const [filter, edit] of [
    ['状态选已完成', { field: 'status', value: 'completed' }],
    ['再把类型改成组件任务', { field: 'type', value: 'component' }],
    ['把任务状态设为已暂停', { field: 'status', value: 'paused' }],
  ] as const) {
    for (const term of ['月度更新', '下周课程', 'Q3-2026']) {
      const phrase = '帮我把列表里的关键词换成' + term + '，' + filter
      const { field, value } = edit
      const plan = [{ field: 'search', value: term }, edit] as const
      const peer = phrase.replace('，', '')
      expect(listBatch(phrase, peer, tasks)?.steps).toEqual(plan)
      expect(() => assertTaskEdits(peer, plan)).not.toThrow()
      for (const cell of plan) expect(() => assertTaskEdits(peer, [cell])).toThrow()
      for (const other of [undefined, peer.replace(term, '项目'), peer + '再执行它', peer.replace(filter, '')])
        expect(() => listBatch(phrase, other, tasks)).toThrow()
      expect(() => listBatch(phrase, peer, { ...tasks, busy: true })).toThrow()
      expect(() => listBatch(phrase, peer, { ...tasks, fields: { search: [] } })).toThrow()
      expect(() => listBatch(phrase, peer, { ...tasks, fields: { [field]: [value] } })).toThrow()
    }
  }

  const brief = '把列表里搜索词改成结算状态选全部'
  expect(listBatch('嘿，助手，' + brief + '，就好。', brief + '就好', tasks)?.steps)
    .toEqual([{ field: 'search', value: '结算' }, { field: 'status', value: 'all' }])
  for (const phrase of [brief, brief + '这几个字', brief + '先别办了', brief.replace('状态', '或状态') + '就行',
    brief.replace('状态', '的状态'), brief.replace('全部', '全部类型'), brief.replace('选全部', '换到未知')])
    expect(() => listBatch(phrase, phrase, tasks)).toThrow()
})

it('checks both readings before a scoped keyword edit or a named result view',()=>{
  for(const [raw,value] of [
    ['请把任务状态切到已完成，然后把列表搜索词直接换成发票','发票'],
    ['先看已完成状态里的发票检索结果','发票'],
    ['我想看已完成任务状态下的PPT2的搜索结果','PPT2'],
  ] as const){
    const other=raw.replace(/，/gu,'')+'。'
    expect(listBatch(raw,other,tasks)?.steps).toEqual([
      {field:'status',value:'completed'}, {field:'search',value},
    ])
    for(const alt of [undefined,other.replace(value,'材料'),other.replace('已完成','已暂停'),other+'并运行它'])
      expect(()=>listBatch(raw,alt,tasks)).toThrow()
  }
})

it('binds an explicit lookup to the named list section even without a separate navigation verb',()=>{
  for (const place of ['一栏','那一栏','这一栏']) {
    const spoken = '请从插件中心的技能'+place+'找一下云盘'
    expect(choiceSequence(spoken+'。',spoken)).toMatchObject({
      go:'plugin', change:{field:'category',value:'skills'}, query:'云盘'
    })
    for (const other of [spoken.replace('技能','应用'),spoken.replace('云盘','存储'),spoken+'有几个？',
      spoken+'然后停用',spoken.replace('插件中心','定时任务'), '如果'+spoken]) {
      expect(()=>choiceSequence(spoken,other),other).toThrow()
    }
  }
})

it('requires a Chinese search verb and verbatim page, category and term on both sides of an alias',()=>{
  const request='请去插件中心，MCP分类，搜使用说明。'
  const spoken='请去插件中心MCP分类so使用说明'
  for (const [a,b] of [[request,spoken],[spoken,request]] as const)
    expect(choiceSequence(a,b)).toMatchObject({go:'plugin',change:{field:'category',value:'mcp'},query:'使用说明'})
  for(const word of [spoken.replace('说明','指南'),spoken.replace('使用','使 用'),spoken+'？',
    spoken.replace('MCP','技能'),spoken.replace('中心',''),spoken+'并告诉大家'])
    expect(()=>choiceSequence(request,word),word).toThrow()
  let onlyAlias
  try{onlyAlias=choiceSequence(spoken,spoken)}catch{}
  expect(onlyAlias).toBeFalsy()
})

it('compares the full filter and keyword ending before assigning the selected tab and its query',()=>{
  const apps:InterfaceSnapshot={...tasks,surface:'integrations',fields:{category:Object.keys(interfaceFields.category),search:[]},selected:{category:'plugins'}}
  for(const [view,prefix,word,ending,field,value,expected]of [
    [apps,'你把分类改成技能，再把搜索词改成','剪辑','吧','category','skills','剪辑'],
    [apps,'请将类别改为插件，接着将检索词换成','本周活动','吧','category','plugins','本周活动'],
    [apps,'您把类别改成应用，关键词设为','日志','呗','category','apps','日志'],
    [tasks,'将任务状态设为已完成，然后将关键词换成','例会','吧','status','completed','例会'],
    [tasks,'请把任务类型换成全部类型，再检索词设为','返工安排','吧','type','all','返工安排'],
    [tasks,'将类型换成组件任务，再把关键字设为','借','呗','type','component','借呗'],
    [tasks,'你把状态改为已开启，再把搜索词改成','海边酒','吧','status','enabled','海边酒吧'],
  ]as const){
    const first=prefix+word+ending+'。'
    const second=first.replace(/[，。]/gu,'')
    expect(interfaceVeto(first)).toBe(false)
    expect(listBatch(first,second,view)?.steps,first).toEqual([{field,value},{field:'search',value:expected}])
    for(const peer of [undefined,second.slice(0,-1),second+'算了',second+'？',second+'点第一项',second+'先停',
      second+'然后发给同事',second.replace(word,'下周策划'),second.replace(/改|换|设/u,'别改'),second+'是什么'])
      expect(()=>listBatch(first,peer,view),peer).toThrow()
  }
  const multi='把类型调成全局任务，然后状态筛选为已暂停，接着检索词换成月结吧'
  expect(listBatch(multi,multi.replace(/，/gu,''),tasks)?.steps).toEqual([
    {field:'type',value:'global'},{field:'status',value:'paused'},{field:'search',value:'月结'},
  ])
  for(const other of [multi.replace('全局任务','组件任务'),multi.replace('已暂停','已开启'),multi.replace('吧','')])
    expect(()=>listBatch(multi,other,tasks)).toThrow()
  const typed='把分类改成技能，再把搜索框输入剪辑吧'
  expect(listBatch(typed,typed.replace('，',''),apps)?.steps.at(-1)).toEqual({field:'search',value:'剪辑吧'})
  for(const q of ['分类改为技能，搜索词改成原文吧这个词','状态改成已完成，再把检索词换成对账吧还是算了',
    '分类改成应用，关键字改成交接吧是什么意思','类别改成技能，检索词换成发票吧然后发给同事',
    '把状态改成已暂停，把搜索词改成了么','类型改为组件任务，再把检索词换成进展假如']){
    const view=/分类|类别/u.test(q)?apps:tasks
    expect(()=>listBatch(q,q,view)).toThrow()
  }
})

it('keeps a spliced search attached to the entire destination, field and spoken term',()=>{
  const choices=[
    ['帮我在插件中心的分类里选应用，然后把检索词改成排期','plugin','category','apps','排期'],
    ['直接去定时任务，状态设为已暂停，搜月末','scheduled','status','paused','月末'],
    ['麻烦筛下已完成的，然后搜质检',undefined,'status','completed','质检'],
    ['你在状态那儿筛已开启，再搜一下外出呗',undefined,'status','enabled','外出'],
    ['把分类改成插件，再把列表搜成月历吧',undefined,'category','plugins','月历'],
    ['把分类改成技能，再把列表搜成咖啡吧',undefined,'category','skills','咖啡吧'],
  ] as const
  for(const [text,go,field,value,query] of choices){
    const peer=text.replace('，','').replace('搜成','收成')
    for(const [raw,local] of [[text,peer],[peer,text]] as const){
      const found=choiceSequence(raw,local)
      expect(found?.go,text).toBe(go)
      expect(found,text).toMatchObject({change:{field,value},query})
    }
    for(const other of [undefined,text+'稍后',text+'然后点第一项',text+'，先不要动',text.replace(query,'北区'),
      text.replace((interfaceFields[field] as Record<string,string>)[value]!,'全部'),text.replace('列表搜','消息搜').replace('检索词','标题').replace(/搜(?!成)/u,'发送')]){
      if(other===text)continue
      let result
      try{result=choiceSequence(text,other)}catch{}
      expect(result,other).toBeFalsy()
    }
  }
  const a='你把分类改成技能，再把列表搜成复盘吧'
  expect(choiceSequence(a,a.replace('，',' ，'))?.query).toBe('复盘')
  expect(()=>choiceSequence(a,a.slice(0,-1))).toThrow()
})

it('associates an urgent list keyword with a single attached input, without consuming more actions',()=>{
  const literal='月度明细'
  const now='立刻把检索词改成'+literal
  const first='我要看到搜索结果，'+now
  for(const raw of [first,now,'马上把关键词设成'+literal]){
    expect(listBatch(raw,raw.replace('，',''),tasks)?.steps).toEqual([{field:'search',value:literal}])
    for(const bad of [raw+'，然后发送',raw+'先等一等',raw.replace(literal,'季度'),raw+'吗',raw+'之后再说'])
      expect(()=>listBatch(raw,bad,tasks),bad).toThrow()
  }
  expect(()=>listBatch(first,first,{...tasks,busy:true})).toThrow()
})

it('pairs the reset with the named filter and clears only a spoken search input',()=>{
  const change='帮我把任务状态筛选改成全部，顺便清掉搜索框里的字'
  expect(listBatch(change,change.replace('，',''),tasks)?.steps).toEqual([{field:'status',value:'all'},{field:'search',value:''}])
  expect(()=>listBatch(change,change.replace('全部','已暂停'),tasks)).toThrow()
  const empty='搜索框里那几个字都给我清一下吧'
  const read=(text:string,peer?:string,view=tasks)=>checkedSearch(text,peer,view,()=>undefined)
  expect(read(empty,empty+'？')).toEqual([{field:'search',value:''}])
  for(const bad of [undefined,empty+'等下',empty+'再删掉',empty.replace('搜索框','输入框'),empty.replace('清一下','留着')])
    expect(()=>read(empty,bad)).toThrow()
  expect(()=>read(empty,empty,{...tasks,busy:true})).toThrow()
})

it('parses the end of a search after a list location without trimming an explicit or lexical ending',()=>{
  const read=(a:string,b=a)=>checkedSearch(a,b,tasks,()=>undefined)
  const search=(term:string)=>[{field:'search',value:term}]
  for(const lead of ['再搜一下列表里的','查找当前列表中的','搜一搜这份列表内的','搜索这个列表里面的']){
    for(const [spoken,expected] of [
      ['项目回顾呗','项目回顾'], ['周末数据吧','周末数据'], ['支付宝花呗','支付宝花呗'],
      ['借呗','借呗'], ['还呗','还呗'], ['邻里酒吧','邻里酒吧'], ['百度贴吧呗','百度贴吧'],
      ['“周末数据吧”','周末数据吧'], ['「试试看呗」','试试看呗'],
    ] as const) expect(read(lead+spoken+'！',lead+spoken),lead+spoken).toEqual(search(expected))
    expect(()=>read(lead+'海边画展呗',lead+'海洋画展呗')).toThrow()
    expect(()=>read(lead+'任务呗')).toThrow()
  }
  expect(read('就搜列表里的季度安排呗')).toEqual(search('季度安排呗'))
})

it('keeps list search closings outside the keyword only after a complete agreeing filter',()=>{
  const a='你把状态改成已暂停，再在列表里搜一下东区就行'
  const b=a.replace('，','')
  expect(choiceSequence(a+'。',b)).toMatchObject({change:{field:'status',value:'paused'},query:'东区'})
  expect(choiceSequence(a+'这个词。',b+'这个词')?.query).toBe('东区就行')
  for(const peer of [b.slice(0,-2),b+'算了',b+'？',b.replace('东区','东城'),b.replace('已暂停','已开启')])
    expect(()=>choiceSequence(a,peer),peer).toThrow()
  const noun=a.replace('东区','网页')
  expect(interfaceVeto(noun)).toBe(false)
  expect(interfaceCandidate(noun,'scheduled')).toBe(true)
  expect(choiceSequence(noun,noun.replace('，',''))?.query).toBe('网页')
  for(const external of [noun+'再打开',noun+'？',noun.replace('网页','打开网页'),
    noun.replace('在列表里',''),noun.replace('在列表里','在微信里'),noun.replace('你把','在网页里把')]){
    expect(interfaceVeto(external),external).toBe(true)
  }
  const words='嘿，把任务状态改成已完成，顺便清掉搜索框里的字'
  expect(listBatch(words,words.replaceAll('，',''),tasks)?.steps).toEqual([{field:'status',value:'completed'},{field:'search',value:''}])
  for(const fail of [words+'再删任务',words.replace('已完成','已开启'),words.replace('嘿','听他说')]){
    expect(()=>listBatch(words,fail,tasks)).toThrow()
  }
})

it('matches a polite tab and lookup or a named input only with two complete readings', () => {
  const select = '能不能帮我点击已完成标签页，然后搜一搜展厅'
  const peer = select.replace('，', '')
  expect(choiceSequence(select + '？', peer)).toMatchObject({
    change: { field: 'status', value: 'completed' }, query: '展厅',
  })
  for (const other of [select + '？', peer.slice(0, -1), peer.replace('展厅', '展馆'), peer.replace('完成', '暂停'), peer + '还是算了']) {
    expect(() => choiceSequence(select + '？', other), other).toThrow()
  }
  for (const other of ['就行了', '就好', '还是算了', '可以吗', '然后提交', '如何操作']) {
    expect(() => choiceSequence(select + other + '？', peer + other), other).toThrow()
  }

  const put = (text: string, local?: string, view = tasks) => checkedSearch(text, local, view, () => undefined)
  for (const prefix of ['能不能帮我在搜索框里输入', '您能否替我在检索栏填写', '可不可以给我在查找栏里面写入']) {
    const voice = prefix + '排班'
    expect(interfaceCandidate(voice, 'scheduled')).toBe(true)
    expect(interfaceVeto(voice)).toBe(false)
    expect(put(voice + '？', voice)).toEqual([{ field: 'search', value: '排班' }])
    for (const other of [undefined, voice + '？', voice + '吗', prefix + '排版', prefix + '排', voice + '别动']) {
      expect(() => put(voice + '？', other), other).toThrow()
    }
    expect(() => put(voice, voice, { ...tasks, busy: true })).toThrow()
    expect(() => put(voice, voice, { ...tasks, fields: {} })).toThrow()
    for (const bad of ['发布文章', '密码', '订单再写入备注', '发给同事', '新建任务', '提交表单']) {
      expect(interfaceVeto(prefix + bad), bad).toBe(true)
    }
  }
  for (const other of ['能不能帮我写入展厅', '在文件里写入排班', '搜索框写入密码', '能否替我在检索栏写入然后回车']) {
    expect(interfaceVeto(other), other).toBe(true)
  }
})

it('does not eat the first character of a search term or trim the same verb twice',()=>{
  for(const [phrase,term] of [
    ['在列表里搜索报表，帮我找找。','报表'],['在列表里搜索报表帮我找找','报表'],
    ['查找下单数据','下单数据'],['搜索下个月的计划','下个月的计划'],['搜一下下季度进度','下季度进度'],
    ['搜索“下载吧”','下载吧'],['在列表里搜索“查验”','查验'],['搜索“搜狗”','搜狗'],
    ['搜一下搜索优化','搜索优化'],['搜一下月刊','月刊'],['搜索下，发票','发票'],
    ['查找「关键词优化」','关键词优化'],['搜搜下期安排','下期安排'],['搜索“报表帮我找找”','报表帮我找找'],
  ] as const){
    expect(interfacePlan(phrase,tasks).steps,phrase).toEqual([{field:'search',value:term}])
  }
  expect(searchLiteral('搜索下季度')).toBe('下季度')
  expect(listCorrection('搜索下月报告，不对，搜索下周计划')).toMatchObject({original:'下月报告',text:'搜索“下周计划”'})
  for(const phrase of ['搜索下','搜一下','查找一下','搜索下，','在列表里搜索报表，帮我找找，然后打开','在列表里搜索报表，帮我找找，先别搜']){
    expect(()=>interfacePlan(phrase,tasks),phrase).toThrow()
  }
})

it('corroborates a single homophone inside a named selector with a complete literal peer only',()=>{
  const plans=[
    ['先把类型调整到全局任务，然后状态先换成已开启。','类型','类星',
      [{field:'type',value:'global'},{field:'status',value:'enabled'}]],
    ['任务状态设为已暂停，再把类型先改成组件任务','状态','状太',
      [{field:'status',value:'paused'},{field:'type',value:'component'}]],
  ] as const
  for(const [full,field,sound,steps] of plans){
    const other=full.replace(field,sound).replace(/[，。]/gu,'')
    for(const [a,b] of [[full,other],[other,full]] as const)
      expect(listBatch(a,b,tasks)?.steps,a).toEqual(steps)
    for(const bad of [other+'等一下',other+'？',other+'，',other+'别动',other+'再搜清单',
        other.replace(sound,'任务'),other.replace(sound,'型态'),other.replace(/已开启|已暂停/u,'已完成'),
        other.replace(/全局任务|组件任务/u,'全部类型'),other.replace(/换成|改成/u,'别选')]){
      let result
      try{result=listBatch(full,bad,tasks)}catch{}
      expect(result,bad).toBeFalsy()
    }
    let unsupported
    try{unsupported=listBatch(other,other,tasks)}catch{}
    expect(unsupported).toBeFalsy()
  }
})

it('requires one verbatim task selector when speech merges 选已 into 悬疑',()=>{
  for(const [id,label] of Object.entries(interfaceFields.status)) {
    if(id==='all')continue
    for(const prefix of ['麻烦把','请任务类型选择全部类型，然后任务']){
      const full=prefix+'状态选'+label
      const other=full.replace('，','').replace('选已','悬疑')
      for(const [a,b] of [[full,other],[other,full]] as const)
        expect(viewForm(a,b,'scheduled')?.cells.at(-1),a).toEqual({field:'status',id})
      for(const wrong of [other,other+'取消',full+'吗',full+'别点',full+'？','听别人说'+full,
            full.replace('状态','类型'),full.replace('选已','停用'),full.replace(label,label==='已完成'?'已暂停':'已完成')]){
        let result
        try{result=viewForm(wrong,other,'scheduled')}catch{}
        expect(result,wrong).toBeFalsy()
      }
    }
  }
})

it('distinguishes a leading 类别 from a negative 别 after a category name',()=>{
  for(const label of Object.values(interfaceFields.category)){
    const a='类别这边选下，'+label+'，现在办。'
    const b='类别这边选项'+label+'现在办'
    for(const text of [a,b])expect(interfaceVeto(text),text).toBe(false)
    expect(viewForm(a,b,'integrations')?.cells[0]?.field).toBe('category')
    for(const veto of ['我要看'+label+'类，别点选它','我要看到'+label+'类别直接点选它',
      '类别这边别选'+label+'现在办','类别这边选下'+label+'现在办别动了']){
      expect(interfaceVeto(veto),veto).toBe(true)
      expect(()=>viewForm(a,veto,'integrations')).toThrow()
    }
  }
})

it('requires the whole instruction for a named selector with a delayed verb or a clipped 选下',()=>{
  for(const [field,role,menu,surface] of [
    ['status','状态','任务状态','scheduled'],['type','类型','任务类型','scheduled'],
    ['category','分类','分类','integrations']
  ] as const){
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const pairs=[
        ['我想看到'+label+menu+'，直接点选它。','我想看到'+label+menu+'直接点选他'],
        [role+'这儿选下，'+label+'，现在办。',role+'这选项'+label+'现在办'],
      ]
      if(field!=='category')pairs.push(['把'+menu+'筛到'+label+'呗。','把'+menu+'塞到'+label+'呗'])
      for(const [literal,alternate] of pairs as [string,string][]){
        expect(interfaceCandidate(literal,surface),literal).toBe(true)
        expect(interfaceCandidate(alternate,surface),alternate).toBe(true)
        for(const [a,b] of [[literal,alternate],[alternate,literal]] as const){
          expect(viewForm(a,b,surface)?.cells,a).toEqual([{field,id}])
          expect(()=>viewForm(a,b,surface==='scheduled'?'integrations':'scheduled')).toThrow()
        }
        expect(()=>viewForm(alternate,alternate,surface)).toThrow()
        for(const other of ['不要'+alternate,alternate+'？',alternate+'就别动了','他刚才说'+alternate,
          alternate+'然后删除任务',alternate.replace(label,'未知'),alternate+'再搜索计划',alternate+'还是算了']){
          let result
          try{result=viewForm(literal,other,surface)}catch{}
          expect(result,other).toBeFalsy()
        }
      }
    }
  }
})

it('keeps an announced selector and an explicit present choice together across internal ASR punctuation',()=>{
  for(const [field,role,surface] of [
    ['type','任务类型','scheduled'],['status','状态','scheduled'],['category','分类','integrations'],
  ] as const){
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const a='那个'+role+'呀？我这次想选'+label+'。'
      const b=role+'啊这次我就选'+label
      const expected=[{field,id}]
      expect(viewForm(a,b,surface)?.cells).toEqual(expected)
      expect(viewForm(b,a,surface)?.cells).toEqual(expected)
      expect(()=>viewForm(a,b,surface==='scheduled'?'integrations':'scheduled')).toThrow()
      expect(()=>viewForm(b,undefined,surface)).toThrow()
      for(const other of [
        b+'吗',b+'？','听说'+b,b+'算了',b+'再启动这个',b.replace(role,''),
        b.replace('这次我','上次我'),b.replace('就选','不选'),b.replace(label,'未知'),
      ])expect(()=>viewForm(a,other,surface),other).toThrow()
    }
  }
})

it('resolves a conversational lead only for fixed choices and a single search reset',()=>{
  for(const [id,label] of Object.entries(interfaceFields.status)){
    for(const phrase of ['来吧，切到，'+label+'这一栏。','来吧选'+label+'那个标签']){
      expect(controlIntent(phrase),phrase).toMatchObject({names:['status.'+id]})
      for(const bad of ['如果'+phrase,phrase+'先别动',phrase+'停用任务',phrase+'？'])
        expect(controlIntent(bad),bad).toBeUndefined()
    }
  }
  for(const phrase of ['来吧点击刚才说的','来吧点击鼠标下面的','来吧点击发送按钮','来吧暂停这个任务'])
    expect(controlIntent(phrase),phrase).toBeUndefined()
  for(const lead of ['顺手帮我','麻烦你','顺便','劳驾']){
    const command=lead+'把关键词删掉'
    expect(interfacePlan(command,tasks).steps).toEqual([{field:'search',value:''}])
    const clear=command.replace('删掉','清空')
    for(const bad of [command+'然后停用任务','先不要'+command,lead+'把记录删掉',lead+'删除这些任务','刚才说'+command,
      clear+'，但是取消','刚才说，'+clear,clear+'。不过先取消吧'])
      expect(()=>interfacePlan(bad,tasks),bad).toThrow()
  }
})

it('binds split selector requests to an explicit field and a single observed value',()=>{
  for(const [role,field,page] of [
    ['分类','category','integrations'],['任务状态','status','scheduled'],['类型','type','scheduled'],
  ] as const){
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const expected={field,id}
      for(const phrase of [
        role+'那项改一下呀，我要'+label,
        role+'麻烦你改一下，选'+label,
        '帮我换个'+role+'，我这回用'+label,
        role+'点成'+label+'，我想看这块儿',
      ]){
        expect(literalFilter(phrase),phrase).toEqual(expected)
        expect(viewForm(phrase,phrase.replaceAll('，',''),page)?.cells,phrase).toEqual([expected])
        for(const bad of ['别'+phrase,'他说'+phrase,phrase+'，不对',phrase+'吗？',phrase+'，然后删除',phrase+'和应用']){
          expect(literalFilter(bad),bad).toBeFalsy()
          let cells
          try{cells=viewForm(phrase,bad,page)?.cells}catch{}
          expect(cells,bad).toBeFalsy()
        }
      }
    }
  }
})

it('accepts a delayed imperative for a public tab only, never a row, question about the label or second intent',()=>{
  for(const [text,expected] of [
    ['插件中心这边分类就选插件，帮我切一下','category.plugins'],
    ['分类就选应用替我切一下','category.apps'],
    ['快把分类里技能那个点开','category.skills'],
    ['经验记忆那个标签，你给我点一下吧？','library.memory'],
    ['文件资料页签您帮我选中','library.files'],
  ]){
    expect(controlIntent(text!),text).toEqual({area:'center',names:[expected]})
    for(const bad of ['请问'+text+'的意思','同事说'+text,'不要'+text,text+'，再删除',text+'，取消'])
      expect(controlIntent(bad),bad).toBeUndefined()
  }
  for(const bad of ['插件中心这边分类就选已暂停，帮我切一下','文件资料那个列表你给我点一下','分类里已开启那个点开',
    '技能那个分类你给我点一下吧？','经验记忆那个标签你给我点一下行吗？','任务状态里插件那个点开'])
    expect(controlIntent(bad),bad).toBeUndefined()
})

it('binds a spoken request to change a selector to the following explicit choice in the same turn',()=>{
  for(const [role,field,page] of [
    ['任务状态','status','scheduled'],['任务类型','type','scheduled'],['分类','category','integrations']
  ] as const){
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const request='帮我换一下'+role+'，我想选'+label+'。'
      const peer='帮我换一下'+role+'我想选'+label
      for(const form of [request,peer,'请调整一下'+role+'，就选择'+label+'吧','麻烦换个'+role+'，选中'+label])
        expect(literalFilter(form),form).toEqual({field,id})
      expect(viewForm(request,peer,page)?.cells).toEqual([{field,id}])
      for(const bad of [peer+'吗',peer+'？',peer+'先别点',peer+'还是算了',peer+'再清空搜索',
        '刚才他说'+peer,'不要'+peer,'想知道怎么'+peer,'我想选'+label,'换一下'+role,'换一下'+role+label,
        peer.replace('我想选','我不想选'),peer.replace(role,role==='任务状态'?'任务类型':'任务状态'),
        peer.replace('想选','想选别的'),peer.replace(label,'未知')]){
        expect(literalFilter(bad),bad).toBeFalsy()
        let accepted
        try{accepted=viewForm(request,bad,page)}catch{}
        expect(accepted,bad).toBeFalsy()
      }
    }
  }
})

it('keeps the full value and the following selector after spoken filter box names',()=>{
  const fields=[['任务状态','status'],['任务类型','type']] as const
  for (const [role,field] of fields) {
    for (const [id,label] of Object.entries(interfaceFields[field])) {
      for(const phrase of [
        '替我从'+role+'里挑一下，选一下'+label,
        '帮我在'+role+'里面找一下，选中'+label+'吧。',
        '请把'+role+'筛选框切换到'+label,
        '把'+role+'筛成'+label+'吧，现在就弄啊。',
      ]){
        const peer=phrase.replace(/[，。]/gu,'')
        expect(viewForm(phrase,peer,'scheduled')?.cells,phrase).toEqual([{field,id}])
        for(const other of [peer+'吗',peer+'然后再选别的',peer+'先别改',peer.replace(label,'别的'),
          peer.replace(role,field==='type'?'状态':'类型'),peer+'然后打开第一条']){
          let accepted
          try{accepted=viewForm(phrase,other,'scheduled')}catch{}
          expect(accepted,other).toBeFalsy()
        }
      }
    }
  }
  const q='任务状态改为已完成，然后类型筛选框换到组件任务'
  const local=q.replace('，','')
  expect(listBatch(q,local,tasks)?.steps).toEqual([{field:'status',value:'completed'},{field:'type',value:'component'}])
  for(const b of ['任务状态改为已完成',local.replace('类型','状态'),local+'取消',
    local.replace('组件任务','全局任务'),local.replace('组件任务',''),local+'再点删除']){
    expect(()=>listBatch(q,b,tasks)).toThrow()
  }
})

it('only consumes a spoken urgency phrase after two fully confirmed selectors',()=>{
  const sentence='把任务类型改成组件任务，状态选已开启，现在帮我弄好。'
  const peer=sentence.replace(/[，。]/gu,'')
  expect(listBatch(sentence,peer,tasks)?.steps).toEqual([{field:'type',value:'component'},{field:'status',value:'enabled'}])
  for(const other of [peer+'吗',peer+'然后执行',peer+'先别动',peer.replace('已开启','已完成'),
      peer.replace('组件任务','全局任务'),peer.replace('已开启',''),peer.replace('状态','类型')])
    expect(()=>listBatch(sentence,other,tasks),other).toThrow()
  const search='把状态选已暂停，再把检索词改成周报现在帮我弄好'
  expect(()=>listBatch(search,search,tasks)).toThrow()
  const split=sentence.replace('组件任务，状态','组件，任务状态')
  expect(listBatch(split,peer,tasks)).toEqual(listBatch(sentence,peer,tasks))
  for(const other of [split,peer.replace('组件任务','组件'),peer.replace('现在','马上'),peer.replace('已开启','已暂停')])
    expect(()=>listBatch(split,other,tasks),other).toThrow()
})

it('resolves polite task selectors only when both readings assign every field literally',()=>{
  for(const [text,steps] of [
    ['能不能帮我把状态改成已暂停，然后把任务类型调到全部类型。',[{field:'status',value:'paused'},{field:'type',value:'all'}]],
    ['您能否替我把任务类型换成组件任务，再把任务状态设为已暂停',[{field:'type',value:'component'},{field:'status',value:'paused'}]],
    ['你可不可以给我把状态选成已暂停',[{field:'status',value:'paused'}]]
  ] as const){
    const peer=text.replace(/[，。]/gu,'')
    expect(listBatch(text,peer,tasks)?.steps,text).toEqual(steps)
    for(const other of [peer+'？',peer+'还是已开启',peer+'算了',peer+'然后执行',peer+'吗',peer+'先别动','刚才说'+peer,
        peer.replace('已暂停','已开启'),peer.replace('已暂停','以暂停'),peer.replace('已暂停',''),peer.replace('状态','类型'),
        peer.replace('把','别把'),peer.replace('把','看看'),peer.replace('把','不要把')]) {
      expect(()=>listBatch(text,other,tasks),other).toThrow()
      expect(()=>listBatch(other,text,tasks),other).toThrow()
    }
    expect(()=>listBatch(text,peer,{...tasks,busy:true})).toThrow()
    expect(()=>listBatch(text,peer,{...tasks,fields:{...tasks.fields,status:['all']}})).toThrow()
  }
})

it('keeps the requested list facet when a colloquial reset refers to the text of a query',()=>{
  const apps:InterfaceSnapshot={...tasks,surface:'integrations',fields:{category:Object.keys(interfaceFields.category),search:[]},selected:{category:'plugins'}}
  for(const word of ['擦掉','抹掉','清空']){
    const request='分类我想看技能，顺手给我把搜索框里的字'+word+'吧。'
    expect(listBatch(request,request.replace('，',''),apps)?.steps).toEqual([{field:'category',value:'skills'},{field:'search',value:''}])
    for(const other of [request.replace('技能','应用'),request.replace(word,'输入'),request.replace('搜索框','编辑框'),request+'然后关闭应用'])
      expect(()=>listBatch(request,other,apps),other).toThrow()
  }
  for(const words of ['刚才搜的那几个字清了，别的选项给我留着。','把之前我搜索的那个词抹掉','麻烦把上次搜的关键词清除，其他条件保持不变']){
    expect(searchResetTarget(words)).toBe('current')
    expect(interfacePlan(words,tasks).steps).toEqual([{field:'search',value:''}])
  }
  for(const words of ['刚才搜的那几个字清了','刚才搜的那些字清了吗','她说把刚才搜的关键词清掉','把刚才搜的关键词清掉再点第一个','把刚才搜的那个词换成雨水','刚才搜的字还在吗'])
    expect(searchResetTarget(words)).toBeUndefined()
})

it('binds a collective panel request across a displaced question mark only before an explicit imperative',()=>{
  const action='替我把右侧和左边的边栏一起收一下呗'
  const whole=action+'现在就做'
  const hosted=action+'？现在就做。'
  expect(pairedPanel(hosted,whole)).toBe(whole)
  for(const peer of [action,whole.replace('右侧和',''),whole.replace('收','展开'),whole.replace('一起',''),
    whole+'吗',whole+'？','如果'+whole,whole+'别收',whole+'改天再做',hosted]){
    expect(pairedPanel(hosted,peer),peer).toBeUndefined()
  }
  for (const tail of ['？','？现在就做吗？','。之前做了没有？','？等会就做','？现在就做然后打开笔记','？现在别做！']) {
    expect(pairedPanel(action+tail,whole)).toBeUndefined()
  }
})

it('keeps a complete directional request distinct from a state question, a goal or a withdrawal',()=>{
  for(const [words,side] of [
    ['能把左手边那个侧栏收了不？','左'],
    ['能帮我将右边的这个侧边栏收了不','右'],
    ['请把右边那块面板缩起来吧','右'],
    ['我想看完整个画布，左侧栏给我收起来吧。','左'],
    ['右手边的侧边栏替我折起来吧','右'],
    ['左侧栏折回去，现在就收','左'],
    ['麻烦帮我把右边的侧栏合起来呗？马上做。','右'],
  ] as const){
    const peer=words.replace(/[，。？]/gu,'')
    const expected='收起'+side+'侧边栏'
    expect(pairedPanel(words,peer),words).toBe(expected)
    expect(pairedPanel(peer,peer),words).toBe(expected)
    const opposite=peer.replace(side,side==='左'?'右':'左')
    expect(pairedPanel(words,opposite)).toBeUndefined()
    expect(pairedPanel(opposite,words)).toBeUndefined()
    for(const other of [peer+'，先不收了',peer+'再开右侧栏',
      '如果'+peer,peer+'吗','我刚才说'+peer,peer+'对不对',peer+'取消',peer+'再点应用',peer+'？现在收吗']){
      expect(pairedPanel(words,other),other).toBeUndefined()
      expect(pairedPanel(other,other),other).toBeUndefined()
    }
  }
  for(const s of ['把左边栏收了不？','我能把左边栏收了不','能把那条收了不？','右边的抽屉折回去吧',
    '给我收起左侧栏里的这个文件','要看全主界面','左手边那个侧栏收了','能把左边栏收了吗',
    '右面那条侧栏合起来以后','右手边那条侧栏先缩起来吧？','能把左边栏收了不，算了不动',
    '把左边侧栏收起来呗？','帮忙把右边栏收起来呗？现在做吗？','帮忙把右边栏收起来吗？现在就做']){
    expect(pairedPanel(s,s),s).toBeUndefined()
  }
})

it('requires complete agreement on a past ending followed by an immediate panel request',()=>{
  for(const side of ['左','右']){
    for(const [verb,action] of [['展开','展开'],['打开','展开'],['隐藏','收起'],['收起','收起'],['折叠','收起']] as const){
      const head='请搭档赶紧把'+side+'侧边栏给'+verb+'了吧'
      const words=head+'现在就办'
      const speech=head+'？现在就办。'
      const target=action+side+'侧边栏'
      expect(pairedPanel(speech,words),words).toBe(target)
      expect(pairedPanel(head+'，现在就办！',words)).toBe(target)
      expect(pairedPanel(speech,words.replace(verb,action==='展开'?'收起':'展开'))).toBeUndefined()
      expect(pairedPanel(speech,words.replace(side,side==='左'?'右':'左'))).toBeUndefined()
      for(const other of [head,head+'？',words+'？',speech,head+'现在再说',words+'先不办了','你说'+words,
        '如果'+words,'别'+words,words+'然后打开文件']){
        expect(pairedPanel(speech,other),other).toBeUndefined()
        expect(pairedPanel(other,other),other).toBeUndefined()
      }
    }
  }
})

it('requires an imperative and a fully resolved direction before treating a past ending as a collapse',()=>{
  for(const [key,label] of [['left','左边栏'],['right','右侧边栏'],['bottom','底部面板']] as const){
    const s='赶紧把'+label+'收了'
    const expected={kind:'panel',panel:key,open:false}
    expect(requestedCollapse(s+'，现在就做。')).toEqual(expected)
    expect(interfacePlan(s,tasks).steps).toEqual([{go:expected}])
    for(const other of [label+'收了','刚才'+s,s+'吗',s+'以后再打开',s+'，算了吧','别'+s,'他说'+s,'要是'+s+'会怎么样'])
      expect(requestedCollapse(other),other).toBeUndefined()
    if(key==='bottom')continue
    const misheard=s.replace('栏','来')
    expect(requestedCollapse(misheard)).toBeUndefined()
    expect(pairedPanel(s,misheard)).toBe(s)
    expect(pairedPanel(s,misheard.replace('收了','展开'))).toBeUndefined()
    expect(pairedPanel(s,misheard.replace(/[左右]/u,key==='right'?'左':'右'))).toBeUndefined()
  }
})

it('repairs a disputed greeting only at the start of an otherwise confirmed selector and search',()=>{
  const view={...tasks,facts:{search:'已输入搜索词'}}
  const clear='把任务状态改成已完成，顺便清掉搜索框里的字吧。'
  const words='嘿，助手，'+clear, other='黑助手'+clear
  expect(listBatch(other,words,view)?.steps).toEqual([{field:'status',value:'completed'},{field:'search',value:''}])
  expect(()=>listBatch(words,'黑搭档'+clear,view)).toThrow()
  expect(listBatch(other,other,view)).toBeUndefined()
  const search='把类型改成全局任务，然后在列表里搜黑搭档'
  const literal='嘿搭档，'+search
  expect(listBatch(literal,'黑搭档'+search,view)?.steps).toEqual([{field:'type',value:'global'},{field:'search',value:'黑搭档'}])
  expect(()=>listBatch(literal,'黑搭档'+search.replace('黑搭档','嘿搭档'),view)).toThrow()
})

it('only pairs a disputed connector immediately before a destination search verb',()=>{
  for(const [text,go,field,value,query] of [
    ['把插件中心的分类改成应用，再搜一下在岗津贴','plugin','category','apps','在岗津贴'],
    ['请把定时任务的状态改成已开启，再搜一下排班','scheduled','status','enabled','排班'],
    ['把任务中心类型设为全局任务，再搜索春季','scheduled','type','global','春季'],
    ['麻烦把插件中心的类别换成技能，再检索在职培训','plugin','category','skills','在职培训'],
  ]as const){
    const peer=text.replace('，再','在')
    for(const [a,b] of [[text,peer],[peer,text]] as const)
      expect(choiceSequence(a,b),a).toMatchObject({go,change:{field,value},query})
    for(const altered of [peer.replace(query,'周报'),peer.slice(0,-1),peer+'算了',peer+'先别动',peer.replace('在','再在'),
      peer.replace(query,query.replace('在','再')),peer.replace(query,'')]){
      if(altered===peer)continue
      expect(()=>choiceSequence(text,altered),altered).toThrow()
    }
    let guess
    try{guess=choiceSequence(peer,peer)}catch{}
    expect(guess).toBeUndefined()
  }
})

it('checks the visible selector and the complete search box before clearing its text',()=>{
  const apps:InterfaceSnapshot={...tasks,surface:'integrations',fields:{category:Object.keys(interfaceFields.category),search:[]},selected:{category:'plugins'}}
  for(const [view,a,b,field,id] of [
    [apps,'给我选一下MCP分类再把搜索框里的字删掉','给我选一下 M C P 分类，再把搜索框里的字删掉。','category','mcp'],
    [apps,'先选应用分类，然后把检索栏里剩下的文字抹掉','先选应用分类然后把检索栏里剩下的文字抹掉','category','apps'],
    [apps,'分类换成技能，顺便把搜索框里的字儿清空','分类换成技能顺便把搜索框里的字儿清空','category','skills'],
    [tasks,'把任务状态改成已完成，再把搜索框里剩的字删掉','把任务状态改成已完成再把搜索框里剩的字删掉。','status','completed'],
    [tasks,'把类型改成全局任务，再把搜索框里的内容删除','把类型改成全局任务再把搜索框里的内容删除','type','global'],
  ] as const){
    const live={...view,facts:{search:'已输入搜索词'}}
    expect(listBatch(a,b,live)?.steps,a).toEqual([{field,value:id},{field:'search',value:''}])
    expect(()=>listBatch(a,undefined,live)).toThrow()
    expect(()=>listBatch(a,b,{...live,fields:{...live.fields,search:undefined}})).toThrow()
    expect(()=>listBatch(a,b,{...live,surface:field==='category'?'scheduled':'integrations'})).toThrow()
    for(const peer of [b+'算了',b+'再删一项','别'+b,'如果'+b,b+'吗',b.replace(/(?:搜索|检索)[框栏]/u,'任务列表'),
      b.replace(/(?:搜索|检索)[框栏]/u,'搜索结果'),b.replace(/(?:字儿?|内容|文字)/u,'文件'),b.replace(/M C P|应用|技能|已完成|全局任务/u,'其他')])
      expect(()=>listBatch(a,peer,live),peer).toThrow()
    expect(()=>listBatch(a,b,{...live,busy:true})).toThrow()
  }
})

it('binds clearing the words in the search box as a separate step after a filter',()=>{
  const view={...tasks,facts:{search:'已输入搜索词'}}
  for(const [first,peer] of [
    ['嘿搭档，把任务状态改成已完成，顺便清掉搜索框里的字吧。','黑搭档把任务状态改成已完成顺便清掉搜索框里的字吧'],
    ['请把状态换成已完成，然后清空检索栏里输入的文字','请把状态换成已完成然后清空检索栏里输入的文字'],
    ['把状态换成已完成，接着把查询框里的内容都清掉','把状态换成已完成接着把查询框里的内容都清掉'],
  ] as const){
    expect(listBatch(first,peer,view)?.steps,first).toEqual([{field:'status',value:'completed'},{field:'search',value:''}])
    for(const other of [peer.replace('已完成','全部'),peer.split(/顺便|然后|接着/u)[0]!,peer+'，别清了',peer.replace('清','查看'),
      peer.replace(/(?:搜索|检索|查询)[框栏]/u,'输入框'),peer+'再删掉任务','同事说'+peer,peer+'，顺便点开第一项'])
      expect(()=>listBatch(first,other,view),other).toThrow()
  }
})

it('splits a spoken search after a named filter without losing a literal 下 or a second constraint',()=>{
  const apps:InterfaceSnapshot={...tasks,surface:'integrations',fields:{category:Object.keys(interfaceFields.category),search:[]},selected:{category:'plugins'}}
  for(const [view,text,field,value,term] of [
    [tasks,'请把任务状态筛成已开启，再搜一下年度报告。','status','enabled','年度报告'],
    [tasks,'把状态改成已完成，查找下周计划','status','completed','下周计划'],
    [tasks,'将类型切换到全局任务，再检索说明会','type','global','说明会'],
    [tasks,'把任务状态改成已完成，然后检索下个月的排班','status','completed','下个月的排班'],
    [apps,'把分类换成应用，再搜节日安排','category','apps','节日安排'],
    [apps,'帮我把类别改成技能，搜索翻译','category','skills','翻译'],
  ] as const) {
    const peer=text.replace(/[，。]/gu,'')
    expect(listBatch(text,peer,view)?.steps,text).toEqual([{field,value},{field:'search',value:term}])
    for(const other of [peer.replace(term,'晚报'),peer.replace(term,''),peer+'然后清空',peer+'先不要了',peer+'怎么样',
      peer+'打开第一项',peer.replace(/再?(?:搜(?:一下|索)?|查找|检索).*/u,'')]){
      expect(()=>listBatch(text,other,view),other).toThrow()
    }
  }
  for(const tail of ['然后搜一下','接着查找','然后搜下','再搜','再搜索一下','接着搜一搜']){
    const text='把分类调成技能'+tail
    expect(()=>listBatch(text,text,apps),text).toThrow()
  }
})

it('requires an identical literal filter, connector and keyword when the second search verb sounds like 收',()=>{
  const apps:InterfaceSnapshot={...tasks,surface:'integrations',fields:{category:Object.keys(interfaceFields.category),search:[]},selected:{category:'plugins'}}
  for (const [view,filter,field,value,term] of [
    [tasks,'把状态改成已开启','status','enabled','排班'],
    [tasks,'请把类型切换到组件任务','type','component','器材清单'],
    [apps,'将分类换成技能','category','skills','数据分析'],
  ] as const) {
    const words=filter+'，再搜'+term+'。'
    const peer=filter+'再收'+term
    const expected=[{field,value},{field:'search',value:term}]
    expect(listBatch(words,peer,view)?.steps).toEqual(expected)
    expect(listBatch(peer,words,view)?.steps).toEqual(expected)
    for(const other of ['再收'+term,filter+'再收其他',filter+'收'+term,peer+'？',peer+'先别动',
      peer+'再收起来',peer+'换成明天','他说'+peer,peer+'取消','把状态改成已暂停再收'+term])
      expect(()=>listBatch(words,other,view),other).toThrow()
    for(const tail of ['起面板','集意见','费标准','发邮件','款清单','回消息','件箱','货地址','到账单'])
      expect(()=>listBatch(filter+'再搜'+tail,filter+'再收'+tail,view),tail).toThrow()
    expect(listBatch(peer,peer,view)).toBeUndefined()
  }
})

it('binds an explicit list search before or after a named task filter without dropping its literal',()=>{
  for(const [left,right,q,field,value] of [
    ['请在当前列表里搜下周计划','之后再把类型改成组件任务','下周计划','type','component'],
    ['帮我把列表里搜索展览清单','再把状态选全部呀','展览清单','status','all'],
    ['先在列表内查找下期排班','然后任务状态先换成已开启','下期排班','status','enabled'],
    ['把任务状态筛成全部','再在列表里搜供应商','供应商','status','all'],
    ['状态先改成已完成','然后在列表中检索节日安排','节日安排','status','completed'],
  ] as const) {
    const text=left+'，'+right+'。', peer=left+right
    const steps=[{field:'search',value:q},{field,value}]
    if(right.includes(q))steps.reverse()
    expect(listBatch(text,peer,tasks)?.steps,text).toEqual(steps)
    for(const other of [peer.replace(q,'晚报'),peer.replace(q,''),peer+'算了',peer+'再删除',
      peer.replace(/全部|已开启|组件任务|已完成/u,'已暂停'),peer.replace(/状态|类型/u,'任务名'),
      peer.replace(q,q+'再改成晨报'),peer.replace(q,'先别搜'+q),left,right]){
      expect(()=>listBatch(text,other,tasks),other).toThrow()
    }
  }
})

it('binds combinations and different spoken orders to the actual available radio values', () => {
  for (const [status, s] of Object.entries(interfaceFields.status)) {
    for (const [type, t] of Object.entries(interfaceFields.type)) {
      const a = { field: 'status', value: status },
        b = { field: 'type', value: type }
      const first = '任务状态设为' + s,
        second = '任务类型改成' + t
      const search = { field: 'search', value: '月结' }
      for (const [text, cells] of [
        [first + '，接着' + second + '，然后检索月结', [a, b, search]],
        [second + '，同时' + first, [b, a]],
        ['先搜一下月结两个字，再把' + second + '，然后' + first, [search, b, a]],
      ] as const) {
        expect(listBatch(text, text, tasks)?.steps, text).toEqual(cells)
      }
    }
  }
})
it('requires both readings, unique labels and complete controls before any change', () => {
  for (const view of [
    { ...tasks, busy: true },
    { ...tasks, fields: { ...tasks.fields, type: ['component'] } },
    { ...tasks, fields: { ...tasks.fields, search: undefined } },
  ]) {
    expect(() => listBatch(sentence, sentence, view)).toThrow()
  }
  for (const disagree of [
    sentence.replace('月结', '月饼'),
    sentence.replace('全局', '组件'),
    sentence.replace('已暂停', '已完成'),
    sentence.replace('设为', '别设为'),
    sentence + '但先别动',
    sentence + '然后转账',
    sentence + '同时输入密码',
    sentence.replace('月结', '月结三个字'),
    '把类型调成全局任务',
    '有人说' + sentence,
  ]) {
    expect(() => listBatch(sentence, disagree, tasks)).toThrow()
  }
  expect(listBatch('类型设为组建同时状态保持全部', '类型设为组件同时状态保持全部', tasks)?.steps[0]).toEqual({
    field: 'type',
    value: 'component',
  })
  expect(() => listBatch('类型设为组建同时状态保持全部', undefined, tasks)).toThrow()
})

it('takes the search term before the verb only with an explicit list and two complete imperatives',()=>{
  const base={folderId:'folder',query:'历史简报',savedOnly:true}
  for (const [q,word] of [
    ['给列表里把西区搜了。','西区'],['请在当前列表中把城市纪要搜一下','城市纪要'],
    ['帮我去列表里把四月展览给搜出来吧，现在就做。','四月展览'],
    ['能帮我把列表中的检索词改成开业计划吗？谢谢！','开业计划'],
    ['诶，把列表里的检索词改成返工安排吧。','返工安排'],
    ['嘿，请将当前列表中的关键词换成旅行手册。','旅行手册'],
    ['哎，你可以帮我把这个列表里的搜索词改成展馆吗？','展馆'],
    ['请把列表里的检索词改成档案吧，快点儿。','档案'],
    ['把这个列表里的查询词改成云盘呗，赶紧。','云盘'],
    ['把列表里的搜索词改成跑得快点。','跑得快点'],
  ] as const) {
    const other=q.replace(/[，。？！]/gu,'')
    expect(libraryBatch(q,other,base)).toEqual({...base,query:word})
    expect(listBatch(q,other,tasks)?.steps).toEqual([{field:'search',value:word}])
    for (const bad of [undefined,q.replace(word,'展望'),q+'算了',q+'接着打开第一个',q+'了吗？',q.replace('列表','工作簿')]) {
      expect(()=>libraryBatch(q,bad,base)).toThrow()
      expect(()=>listBatch(q,bad,tasks)).toThrow()
    }
  }
  for (const q of ['给列表里把西区搜了吗','给列表里把西区搜了没','给列表里把西区搜了？',
    '我刚才在列表里把客户服务搜了。','上周在列表里把小吃搜索了。','在列表里把西区和东区搜了',
    '给列表里把西区搜了再点开文件','帮我在列表里把物资补给搜出来','给列表里把西区或者东区搜出来吧',
    '帮我去列表里把客户别名搜出来然后删了','给列表里把西区搜了不要执行','给列表里把西区搜了谢谢',
    '能帮我把列表里的检索词改成周报了吗？谢谢！','能帮我把列表里的检索词改成周报吗？谢谢你先别动！',
    '哎，把列表里的检索词改成展览了吗？','诶，把列表里的检索词改成回访然后点开']) {
    expect(()=>libraryBatch(q,q,base),q).toThrow()
    expect(()=>listBatch(q,q,tasks),q).toThrow()
  }
  for (const q of ['诶，先别把列表里的检索词改成演示吧','嘿，我说的是把列表里的检索词改成星海']) {
    expect(libraryBatch(q,q,base),q).toBeUndefined()
    expect(listBatch(q,q,tasks),q).toBeUndefined()
    expect(()=>listBatch(q,'嘿，把列表里的检索词改成星海',tasks)).toThrow()
  }
})

it('keeps spoken list references and emphatic tails out of search data, with full agreement on both',()=>{
  const current = {...tasks, facts:{search:'已输入搜索词'}}
  const base = {folderId:'notes',query:'年初',savedOnly:true}
  for (const [text,word,ref] of [
    ['来吧，将列表里那个关键词设为出行日历吧。','出行日历',false],
    ['来，帮我把列表里的这个查询词换成仓储费。','仓储费',false],
    ['赶紧把列表里的检索词改成港口成本现在就搞。','港口成本',false],
    ['请把列表里检索的词改成秋季课表，这次找这个。','秋季课表',true],
    ['把当前列表里搜的那个词换成车站，这次就查这个。','车站',true],
    ['把列表里搜索的词改成模拟器。','模拟器',true],
    ['把列表中的检索词改成搞笑片。','搞笑片',false],
  ] as const) {
    const peer=text.replace(/[，。]/gu,'')
    expect(listBatch(text,peer,current)?.steps,text).toEqual([{field:'search',value:word}])
    expect(libraryBatch(text,peer,base),text).toEqual({...base,query:word})
    if (ref) {
      expect(()=>listBatch(text,peer,tasks)).toThrow()
      expect(()=>libraryBatch(text,peer,{...base,query:''})).toThrow()
    } else {
      expect(listBatch(text,peer,tasks)?.steps).toEqual([{field:'search',value:word}])
    }
    for (const other of [undefined, '我说'+peer, peer+'算了', peer+'吗', peer+'然后选第一条',
      peer.replace(word,'台账'),peer.replace('列表','报表'),peer.replace(word,word+'不要改')]) {
      expect(()=>listBatch(text,other,current),other).toThrow()
      expect(()=>libraryBatch(text,other,base),other).toThrow()
    }
  }
  for (const q of ['来，把列表里那个关键词改成报表这次找南山','来把列表里关键词改成月报这次找这个吗',
    '我需要把列表中的搜索词改成暑期现在就搞','来，别把列表里的检索词改成暑期',
    '后来把列表里的检索词改成北区了','来，把列表里检索的词改成西区然后查这个',
    '来，把列表里检索的词改成这次找这个','把列表里检索的词改成厦门不要现在就搞']) {
    let result
    try { result=listBatch(q,q,current) } catch {}
    expect(result,q).toBeFalsy()
  }
})

it('requires two complete readings of the current list, search field and previous text',()=>{
  const live={...tasks,facts:{search:'已输入搜索词'}}
  for (const name of ['搜索词','检索词','关键字','关键词','查询词']) {
    const phrase='我想在当前列表里把'+name+'换成现场演示'
    expect(interfaceCandidate(phrase,'scheduled')).toBe(true)
    expect(listBatch(phrase,phrase+'。',tasks)?.steps).toEqual([{field:'search',value:'现场演示'}])
    for(const other of [undefined,phrase.replace('演示','演出'),phrase.replace('列表','文稿'),phrase+'稍后再改',
      phrase+'再点第一条',phrase+'吗',phrase+'取消',phrase+'的时候',phrase+'以后',phrase+'好吗？']) {
      expect(()=>listBatch(phrase,other,tasks),other).toThrow()
      if(other && !other.endsWith('演出')) {
        let plan
        try {plan=listBatch(other,other,tasks)}catch{}
        expect(plan,other).toBeFalsy()
      }
    }
  }
  const erase='定时任务的搜索框里还有刚才那几个字请清掉'
  expect(interfaceCandidate(erase,'scheduled')).toBe(true)
  expect(listBatch(erase,erase,live)?.steps).toEqual([{field:'search',value:''}])
  for(const view of [tasks,{...live,busy:true},{...live,fields:{...tasks.fields,search:undefined}}])
    expect(()=>listBatch(erase,erase,view)).toThrow()
  for(const other of [undefined,erase+'？',erase+'不要',erase.replace('字','任务'),erase.replace('定时任务','插件中心')])
    expect(()=>listBatch(erase,other,live)).toThrow()
})

it('distinguishes an explicit request to change the query now from a plan or a reference to a missing term',()=>{
  const base={folderId:'keep',query:'发货',savedOnly:true}
  const visible={...tasks,facts:{search:'已输入搜索词'}}
  for(const phrase of ['我得把列表里的检索词改成质检，现在就做。','我需要将当前列表中搜索词设为质检吧，现在就改！',
    '请把列表里搜的那个词换成质检。','帮我把列表里搜索的这个词改成质检，现在就改。']){
    const peer=phrase.replace(/[，。！]/gu,'')
    expect(listBatch(phrase,peer,visible)?.steps,phrase).toEqual([{field:'search',value:'质检'}])
    expect(libraryBatch(phrase,peer,base),phrase).toEqual({...base,query:'质检'})
    for(const other of [undefined,peer+'吗',peer+'算了',peer+'，你别动','他提到'+peer,peer.replace('质检','自检'),
      peer.replace('质检',''),peer.replace('列表','文档'),peer.replace('质检','质检再打开笔记')]){
      expect(()=>listBatch(phrase,other,visible),other).toThrow()
      expect(()=>libraryBatch(phrase,other,base),other).toThrow()
    }
    if(phrase.includes('个词')){
      expect(()=>listBatch(phrase,peer,tasks)).toThrow()
      expect(()=>libraryBatch(phrase,peer,{...base,query:''})).toThrow()
    }
  }
  for(const text of ['我得把列表里的检索词改成校对','我需要把列表里的关键词改成校对，晚点再做',
    '我得把列表里的检索词改成校对，我自己现在就做','我得把列表里的搜索词改成校对现在就做吗',
    '我得把列表里的检索词改成校对你不用现在就做','我得把列表里的检索词改成校对但不是现在就做',
    '我打算把列表里的检索词改成校对现在就做','我刚把列表里搜的那个词换成质检']){
    let result
    try{result=listBatch(text,text,visible)}catch{}
    expect(result,text).toBeFalsy()
  }
})

it('retains the file scope and requires two complete requests to change the current list query', () => {
  const base = {folderId:'keep',query:'历史订单',savedOnly:true}
  const device = '麻烦帮我把当前列表里的检索词改成客户服务好吗'
  const cloud = '麻烦帮我把当前列表里的检索词改成客户服务好吗？'
  expect(libraryBatch(cloud,device,base)).toEqual({...base,query:'客户服务'})
  const simple='能否把列表中的查询词设置为研发计划'
  expect(libraryBatch(simple,simple,base)).toEqual({...base,query:'研发计划'})
  expect(()=>libraryBatch(cloud,undefined,base)).toThrow()
  expect(()=>libraryBatch(cloud,device.replace('服务','反馈'),base)).toThrow()
  for(const text of [
    '帮我把列表里的检索词改成校对了吗？','能帮我把列表中搜索词改成年报了没',
    '把列表里的搜索词换成酒吧','帮我把列表里的关键词改成临时消息然后发给客户',
    '把列表里的检索词改成那个还是这个','你把列表里的查询词设置为研发计划了吗',
    '把列表中检索词改成月度报表吗？','请把列表里的搜索词改成出纳不要改了',
    '请把列表中的搜索词改成出差，明天再办','请把列表中的检索词改成合同，先等会',
  ]) {
    expect(()=>libraryBatch(text,text,base),text).toThrow()
    expect(()=>listBatch(text,text,tasks),text).toThrow()
  }
})

it('applies compound library constraints together and preserves the directory and other fields', () => {
  const base = { folderId: 'keep', query: '上半年', savedOnly: true }
  const change = '只显示会话生成的文件，然后按更新时间升序排序'
  expect(libraryBatch(change, change, base)).toEqual({
    ...base,
    sources: ['generated'],
    sort: 'updatedAt',
    ascending: true,
  })
  const second = '继续限定为自己上传的文件，然后按文件大小把最小的放最后'
  expect(libraryBatch(second, second, base)).toEqual({ ...base, sources: ['upload'], sort: 'size', ascending: false })
  expect(() => libraryBatch(second, second.replace('小', '大'), base)).toThrow()
})

it('stops when a change silently resets an earlier field and never applies the search', async () => {
  const probe = vi.fn(async ({ change }) => {
    const next = change?.field === 'type' ? { type: 'global', status: 'all' } : { type: 'all', status: 'paused' }
    return change ? { ...tasks, selected: next, token: 't' + change.field } : tasks
  })
  const client = new ClientInterface(probe, vi.fn(), () => true)
  await expect(client.run({ text: sentence, local: sentence }, new AbortController().signal, vi.fn())).rejects.toThrow(
    /只完成部分/,
  )
  expect(probe.mock.calls.flatMap(([req]) => (req.change ? [req.change.field] : []))).toEqual(['type', 'status'])
})

it('requires live evidence and two independent constraints for an unclear search verb', () => {
  const typed = {
    ...tasks,
    facts: { search: '搜索框为空' },
    groups: { results: { count: 2, names: ['东湖演示', '东湖三期'] } },
  }
  const a = '仅搜东湖的，类型和状态都保持全部'
  const b = a.replace('仅搜', '紧走')
  expect(listBatch(b, a, typed)?.steps).toEqual([{ field: 'search', value: '东湖' }])
  for (const bad of [
    a.replace('仅搜', '不搜'),
    b.replace('东湖', '东胡'),
    b + '再点开',
    b.replace('保持', '调到'),
    b.replace('走', '看'),
  ]) {
    expect(() => listBatch(bad, a, typed)).toThrow()
  }
  expect(() => listBatch(b, a, tasks)).toThrow()
  expect(() => listBatch(b, a, { ...typed, selected: { status: 'paused', type: 'all' } })).toThrow()
  expect(() => listBatch(b, a, { ...typed, groups: { results: { names: ['东胡演示'], count: 1 } } })).toThrow()
})

it('checks named scopes as preconditions without expanding a file result', () => {
  const base = { folderId: 'quarterly', query: '路演', savedOnly: true, formats: ['pdf' as const] }
  const change = '按当前的PDF范围，来源换成会话生成的，按更新时间从旧到新排'
  expect(libraryBatch(change, change.replaceAll('，', ''), base)).toEqual({
    ...base,
    sources: ['generated'],
    sort: 'updatedAt',
    ascending: true,
  })
  for (const alt of [
    change.replace('旧到新', '新到旧'),
    change.replace('PDF', 'Word'),
    change.replace('会话生成', '手动上传'),
    change.replace('旧到新', '小到大'),
  ]) {
    expect(() => libraryBatch(change, alt, base), alt).toThrow()
  }
  for (const formats of [[], ['word' as const], ['pdf' as const, 'word' as const]]) {
    expect(() => libraryBatch(change, change, { ...base, formats })).toThrow()
  }
})

it('binds the complete file description to source, format and sort without widening the scope', () => {
  const before = {
    query: '三份合同',
    sources: ['generated'],
    formats: ['ppt'],
    sort: 'updatedAt',
    ascending: true,
  } as const
  const base = { ...before, formats: [...before.formats], sources: [...before.sources] }
  for (const [a, b, sources, formats] of [
    ['来源是手动上传的表格找出来，按大小从小到大排', '把来源是手动上传的表格找出来按大小从小到大排', 'upload', 'excel'],
    ['把会话生成的PDF文件筛出来然后按大小从小到大排', '只看绘画生成的PDF文件，按大小从小到大排', 'generated', 'pdf'],
    ['找出我手动上传的演示文稿，按大小从小到大排', '找出手动上传的演示文稿按大小从小到大排', 'upload', 'ppt'],
  ]) {
    expect(libraryBatch(a!, b!, base)).toEqual({
      query: before.query,
      sources: [sources],
      formats: [formats],
      sort: 'size',
      ascending: true,
    })
  }
  const want = '把来源是会话生成的PDF文件找出来，按文件大小从大到小排'
  for (const other of [
    '只按文件大小从大到小排',
    want.replace('PDF', 'PPT'),
    want.replace('会话生成', '手动上传'),
    want.replace('PDF', '不确定哪种'),
    want.replace('找出来', '发给我'),
  ]) {
    expect(() => libraryBatch(want, other, base)).toThrow()
  }
})

it('requires at least one exact limiting verb for each constraint', () => {
  const a = '之显示全局任务，还要检索展亭的内容'
  const b = '只显示全局任务，还要检索展亭的内容'
  expect(() => listBatch(a, a, tasks)).toThrow()
  expect(() => listBatch(a, undefined, tasks)).toThrow()
  expect(listBatch(b, a, tasks)).toEqual(listBatch(b, b, tasks))
})

it('compiles allowed fields and resident conditions, rejecting the whole change on conflicts', () => {
  const plugins: InterfaceSnapshot = {
    surface: 'integrations',
    token: 'r',
    facts: { search: '搜索框为空' },
    fields: { category: ['apps', 'plugins', 'skills'], search: [] },
    selected: { category: 'skills' },
  }
  const clear = '请把关键词清掉，继续留在技能这页，别动开关'
  expect(listBatch(clear, clear, plugins)?.steps).toEqual([{ field: 'search', value: '' }])
  expect(() => listBatch(clear, clear, { ...plugins, selected: { category: 'apps' } })).toThrow()
  const pick = '只换分类，麻烦切到插件这一栏，不要碰开关'
  expect(listBatch(pick, pick, plugins)?.steps).toEqual([{ field: 'category', value: 'plugins' }])
  expect(() => listBatch(pick, pick, { ...plugins, facts: { search: '已输入搜索词' } })).toThrow()
  const reset = '帮我把搜索和筛选条件一起重置，原始任务不要改动'
  expect(listBatch(reset, reset, tasks)?.steps).toEqual([
    { field: 'status', value: 'all' },
    { field: 'type', value: 'all' },
    { field: 'search', value: '' },
  ])
  for (const conflict of [
    reset + '，不对',
    reset + '然后给我删掉',
    reset.replace('原始任务', '任务类型'),
    reset.slice(0, 12),
    reset.replace('原始任务', ''),
  ])
    expect(() => listBatch(reset, conflict, tasks)).toThrow()
  for (const conflict of [
    clear + '，切到插件',
    pick + '，再切到应用',
    pick.replace('开关', '分类'),
    pick.replace('插件', '应用'),
  ])
    expect(() => listBatch(pick, conflict, plugins)).toThrow()
})
