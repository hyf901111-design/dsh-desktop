import {isDeepStrictEqual} from 'node:util'

// Historical unit NAVs use valuation dates. An announcement date is provenance,
// never the X coordinate. Do not infer a fund from a six-digit stock code.
const navUrl='https://tushare.pro/document/2?doc_id=119'
const basicUrl='https://tushare.pro/document/2?doc_id=19'
const iso=date=>date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6)
const valid=date=>typeof date==='string'&&/^(?:19|20)\d{6}$/u.test(date)&&Number.isFinite(Date.parse(iso(date)))&&
 new Date(iso(date)).toISOString().slice(0,10)===iso(date)
const compact=at=>new Date(at).toISOString().slice(0,10).replaceAll('-','')
const pad=n=>String(n).padStart(2,'0')

function period(text){
 const quarter=/((?:19|20)\d\d)年?(?:第?([一二三四1-4])季度|[Qq]([1-4]))/u.exec(text)
 if(quarter){
  const year=Number(quarter[1]),q=Number(quarter[2]||quarter[3])||'一二三四'.indexOf(quarter[2])+1
  const start=year+pad(q*3-2)+'01',end=compact(Date.UTC(year,q*3,0))
  return {start,end,name:year+' 年第'+q+'季度',token:quarter[0]}
 }
 const month=/((?:19|20)\d\d)年(1[0-2]|0?[1-9])月(?!\d)/u.exec(text)
 if(month){
  const year=Number(month[1]),m=Number(month[2])
  return {start:year+pad(m)+'01',end:compact(Date.UTC(year,m,0)),name:year+' 年 '+m+' 月',token:month[0]}
 }
 const range=/((?:19|20)\d\d)[年/.-](\d{1,2})[月/.-](\d{1,2})日?(?:至|到|~|—|–)((?:19|20)\d\d)[年/.-](\d{1,2})[月/.-](\d{1,2})日?/u.exec(text)
 if(range){
  const start=range[1]+pad(range[2])+pad(range[3]),end=range[4]+pad(range[5])+pad(range[6])
  if(valid(start)&&valid(end))return {start,end,name:iso(start)+' 至 '+iso(end),token:range[0]}
 }
}

// Check coverage of the *whole* request before narrowing the planning menu.
// A second period, a named data source, custom rendering, analytics, or a
// refresh schedule we did not recognize must keep the full planner available.
function covered(text,count){
 const number=token=>Number(token)||({一:1,两:2,二:2,三:3,四:4})[token]
 const amount=/^([一两二三四1-4])(?:只|支|条|个(?=(?:公募|场外)?基金))/u
 const terms=[
  /^[,.;:?!。、()·+&/]+/u,
  /^(?:请|帮我|我想|想|建一个|创建|新建|生成|搭建|搭|做|建|给我|出|一个|一页|研究|工作台|看板|页面|组件|图表|卡片)/u,
  /^(?:公募|场外|开放式|基金|单位净值|净值日期?|净值|历史|区间|期间|这段|这几|这些|这个|这|以上|上面|每只|两者|各自|每个|每日|每天|逐日|按日|日度|日频|当日|当天|同日|同一天|同一日|所选|日期|时间|公告日(?:期)?|简称|名称|代码|元\/份|单位|数据源|数据|数值)/u,
  /^(?:并排|变化|走势|趋势|折线图?|曲线图?|对比|比较|对照|查阅|明细|原表|表格|拖动|点选|选择?|切换|联动|对齐|先看|查看|看到|看|核对|核实|查询?|画出?|列出?|标出|保留|显示|带上|分别是|分别|对应|多少|是多少|如何|一起|直接)/u,
  /^(?:缺报|缺失值?|没有?(?:公布|发布|数据|记录|披露)|未(?:公布|披露)|空值|留空|空着|不补(?:齐|值)?|不插值|不填充)/u,
  /^(?:不用|不要|无需|不需要|不必|不做|不|别)(?:自动|定时|持续|实时)?(?:更新|刷新|跟踪|监控|推送)/u,
  /^(?:别|不要|不用)(?:拿|用)?(?:沪指|上证(?:综指|指数)|大盘|指数|股票)(?:点位|行情|价格)?(?:代替|替代)?/u,
  /^(?:TUSHARE|FUND_NAV|UNIT_NAV|FUND_BASIC|NAV_DATE|ANN_DATE|TS_CODE|快照|来源|真实|公布|原始)/iu,
  /^(?:只|仅|和|与|及|跟|并|的|各|都|把|能|可(?:以)?|再|按|个|时|为|从|在|上|用|要|需|到|就行|即可|一下|吧|呢)/u
 ]
 while(text){
  const n=amount.exec(text)
  if(n&&number(n[1])!==count)return false
  const word=n??terms.find(re=>re.test(text))?.exec(text)
  if(!word)return false
  text=text.slice(word[0].length)
 }
 return true
}

export function fundNavScope(raw,now=new Date()){
 if(typeof raw!=='string'||raw.length>380||!Number.isFinite(new Date(+now+8*3600000).getTime()))return
 const text=raw.normalize('NFKC').replace(/\s/gu,'')
 if(!/基金/u.test(text)||!/单位净值|unit_nav/iu.test(text)||!/变化|走势|趋势|折线|曲线|对照|比较|对比/u.test(text))return
 const window=period(text)
 if(!window||window.end>=compact(+now+8*3600000)||window.start>=window.end)return
 const days=1+(Date.parse(iso(window.end))-Date.parse(iso(window.start)))/86400000
 if(days<3||days>100)return
 const codes=[]
 const rest=text.replace(window.token,',').replace(/(?<![A-Za-z.\d])(\d{6})(?:\.OF)?(?![A-Za-z.\d])/giu,(_,code)=>{codes.push(code+'.OF');return ','})
 if(codes.length<2||codes.length>4||new Set(codes).size!==codes.length||!covered(rest,codes.length))return
 // A zero-row response and a missing/failed request are different. Permit
 // an entirely empty series only for an explicit request to leave gaps.
 const allowMissing=/(?:缺报|缺失值?|没有?(?:公布|发布|数据|记录|披露)|未(?:公布|披露))(?:的|时|就|则|请)*(?:留空|空着)/u.test(rest)
 return {codes,start:window.start,end:window.end,period:window.name,allowMissing}
}

const navFields=['ts_code','nav_date','unit_nav','ann_date']
const basicFields=['ts_code','name','market']
const contract={
 fund_nav:{url:navUrl,fields:navFields,limit:128},
 fund_basic:{url:basicUrl,fields:basicFields,limit:10}
}

export function navRead(scope,code,api){
 const {fields,limit}=contract[api]
 const params=api==='fund_nav'?{ts_code:code,start_date:scope.start,end_date:scope.end}:{ts_code:code,market:'O'}
 return {api_name:api,params,fields:fields.join(','),limit}
}

function cleanPage(scope,reader,{tool,args,response:r}){
 if(!reader||reader!==tool||!args||typeof args.api_name!=='string'||!Object.hasOwn(contract,args.api_name))return
 const api=args.api_name,code=args.params?.ts_code
 if(!scope.codes.includes(code))return
 const expected=navRead(scope,code,api)
 if(!isDeepStrictEqual(args.params,expected.params)||
    Object.keys(args).some(k=>!['api_name','params','fields','limit','offset'].includes(k))||
    (args.offset??0)!==0||!Number.isInteger(args.limit)||args.limit<1||typeof args.fields!=='string')return
 const fields=args.fields.split(',').map(k=>k.trim()),page=r?.pagination
 if(r?.source!=='Tushare'||r.api!==api||r.sourceUrl!==contract[api].url||
    r.timezone!=='Asia/Shanghai'||!Number.isFinite(Date.parse(r.receivedAt))||
    compact(Date.parse(r.receivedAt)+8*3600000)<=scope.end||
    !Array.isArray(r.records)||r.records.length>args.limit||
    page?.offset!==0||page.limit!==args.limit||page.possiblyMore!==false||
    page.returned!==r.records.length||page.nextOffset!==null||
    !Array.isArray(r.fields)||!contract[api].fields.every(k=>r.fields.includes(k)&&fields.includes(k))||
    r.records.some(v=>v?.ts_code!==code))return
 if(!r.records.length)return scope.allowMissing?{code,api,records:[]}:undefined
 if(api==='fund_basic'){
  const [{name,market}]=r.records
  if(r.records.length!==1||market!=='O'||typeof name!=='string'||!name.trim()||
     name!==name.trim()||name.length>80||/[<>\u0000-\u001f]/u.test(name))return
  return {code,api,name}
 }
 const dates=new Set()
 let count=0
 for(const {nav_date:day,ann_date:ann,unit_nav:value} of r.records){
  if(!valid(day)||day<scope.start||day>scope.end||dates.has(day)||ann!==null&&!valid(ann)||
    value!==null&&(!Number.isFinite(value)||value<=0||value>1e6))return
  dates.add(day)
  if(value!==null)count++
 }
 return count>=2?{code,api,records:r.records}:undefined
}

export function fundNavPages(scope,observed,reader){
 if(!scope||!Array.isArray(observed)||!reader||observed.length>scope.codes.length*2)return
 const received=new Map(),pending=[]
 for(const item of observed){
  const page=item&&cleanPage(scope,reader,item)
  if(!page)return
  const key=page.api+':'+page.code
  if(received.has(key))return
  received.set(key,page)
 }
 for(const api of Object.keys(contract))for(const code of scope.codes){
  if(!received.has(api+':'+code))pending.push(navRead(scope,code,api))
 }
 if(pending.length)return {pending}
 const missing=scope.codes.filter(code=>!received.get('fund_nav:'+code).records.length)
 // Never attribute prices without an exact identity. Never silently change
 // markets or substitute a similarly named share class for an empty result.
 if(missing.length===scope.codes.length||scope.codes.some(code=>
  !missing.includes(code)&&!received.get('fund_basic:'+code).name))return
 const gap=missing.length?missing.join('、')+' 在所选区间未返回净值，保留空列。':''
 // A quarter of two funds often exceeds the table's 100 records when
 // stored vertically. Pair by NAV day, preserving each announcement date
 // and each original value. Never assume the two calendars coincide.
 const days=new Set(),columns=['净值日期']
 const series=scope.codes.map(code=>{
  const name=received.get('fund_basic:'+code).name
  columns.push(code+(name?' '+name:'')+'（元/份）')
  const entries=new Map()
  for(const {nav_date:day,unit_nav:value,ann_date:ann} of received.get('fund_nav:'+code).records){
   days.add(day)
   entries.set(day,[value,ann===null?null:iso(ann)])
  }
  return entries
 })
 if(days.size<3||days.size>100)return
 columns.push(...scope.codes.map(code=>code+' 公告日期'))
 const rows=[...days].sort().map(day=>[iso(day),...series.map(m=>m.get(day)?.[0]??null),...series.map(m=>m.get(day)?.[1]??null)])
 const title=scope.period+' · 基金单位净值'
 const artifact={version:1,type:'market',variant:'table',title,columns,rows,
  asOf:iso(scope.start)+' 至 '+iso(scope.end)+' · 历史快照',
  note:gap+'按净值日期对齐，单位为元/份。只列至少一只基金有记录的日期，缺报留空。基金简称取自基金基本信息。公告日期可能晚于净值日期。',
  sources:[{label:'Tushare · fund_nav 基金净值',url:navUrl},{label:'Tushare · fund_basic 基金基本信息',url:basicUrl}]}
 return {view:{id:'fund-nav',type:'market',artifact,description:scope.period+'，'+scope.codes.join('、')+
  '，按净值日期对齐单位净值，选日联查基金代码、简称和公告日期。保留历史快照及原表。'+gap},
  suggestion:{board:title,card:'每日单位净值与公告日期',complete:true,gap}}
}
