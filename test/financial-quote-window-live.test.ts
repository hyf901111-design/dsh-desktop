import {expect,it} from 'vitest'
import {createPublicFinancialWidgetData} from '../src/main/financial/public-widget-data'
import {createPublicDataClient} from '../packages/dsh-research-task-runtime/public-data-client.js'
import {bindingOfferReads,pricePlanningOffer,expandWorkbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {financialWidgetSpec} from '../packages/dsh-research-task-runtime/financial-widget-contract.js'
import {financialBarQuote} from '../scripts/lib/financial-widget-client.mjs'
import {closeDrawdown,confirmedDailyCloses,nextMainlandCloseCheck} from '../scripts/lib/financial-close-drawdown.mjs'

const live=it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1')
live('links a verified single name with its rolling daily closes and an ordered peak and trough',async()=>{
  const raw='做个研究工作台，盯贵州茅台最近六十个交易日的日线行情，点选一天能联动查开盘、收盘和当日成交量。想看这段从最高收盘到之后最低收盘最多跌多少，峰值和谷底是哪两天，明天也要能看。'
  expect(pricePlanningOffer(raw,[])).toMatchObject({views:[],hint:expect.stringContaining('tencent-quotes')})
  const args={operation:'query',source:'tencent-quotes',parameters_json:JSON.stringify({symbols:['sh600519']})}
  const response=await createPublicDataClient().query(args)
  const evidence=[{tool:'public_data_query',args,response}]
  const reads=[{type:'tool/call',data:{name:evidence[0]!.tool,arguments:args}}]
  const match=(words:string)=>pricePlanningOffer(words,reads,evidence)
  const offer=match(raw)
  // Recorded scope error on an extra history probe. Only the id is
  // shortened. Neither the error nor the requested symbol supplies data.
  const quote={type:'tool/call',data:{...reads[0]!.data,turn:1,step:1}}
  const callId='fk203t44'
  const probe={type:'tool/call',data:{turn:1,step:2,callId,name:'public_data_query',arguments:{
    operation:'query',source:'tencent-history',parameters_json:'{"symbol":"sh600519","limit":60}'}}}
  const failure={type:'tool/result',data:{turn:1,step:2,message:{role:'user',source:{kind:'tool',callId},
    content:[{type:'tool-result',toolCallId:callId,isError:true,content:[{type:'text',text:'Error: 该工具不在本轮已授权的范围内。'}]}]}}}
  const attempts=[quote,probe],events=[...attempts,failure]
  expect(pricePlanningOffer(raw,attempts,evidence)).toBeUndefined()
  expect(bindingOfferReads(raw,attempts,attempts,evidence)).toBe(attempts)
  expect(bindingOfferReads(raw,attempts,events,[])).toBe(attempts)
  expect(bindingOfferReads(raw.replace('六十','九十'),attempts,events,evidence)).toBe(attempts)
  expect(bindingOfferReads(raw,attempts,events,evidence)).toEqual([quote])
  expect(offer?.views.map((v:{id:string})=>v.id)).toEqual(['equity-drawdown'])
  for(const variant of ['美的集团','贵州茅台和格力电器','贵州茅台、招商银行','贵州茅台与海尔智家','600519 和 000001'])
    expect(match(raw.replace('贵州茅台',variant))?.views?.length||0,variant).toBe(0)
  for(const more of ['只用前复权','只显示固定快照','加上每周成交额','按分钟更新','限定使用其他来源','排除贵州茅台','另外看过去20个交易日','不要回撤','再分析公告','2020 至 2024 年','用实时逐笔价','显示持续天数','关闭自动更新','手动刷新','仅查看静态结果','看看跌了多久'])
    expect(match(raw+more)?.views?.length||0,more).toBe(0)
  for(const size of ['2','九十九','二百零五','三百二十'])
    expect(match(raw.replace('六十',size))?.views?.[0]?.id,size).toBe('equity-drawdown')
  for(const size of ['1','321','一百五','三百五十'])
    expect(match(raw.replace('六十',size))?.views?.length||0,size).toBe(0)
  // This enables the create-only step. A complete source response for one
  // requested price series cannot stand in for additional analysis.
  expect(offer?.suggestion?.complete).toBe(true)
  for(const size of ['20','一百二十','三百二十']){
    for(const ask of [
      '帮我盯600519近'+size+'个交易日的日线和最大收盘回撤，标出峰谷日期。',
      '建一个看板，贵州茅台最近'+size+'个交易日的最大回撤，点击联动收盘价和成交量。',
      '在研究应用里长期观察贵州茅台，做个会更新的工作台。看最近'+size+'个交易日的收盘价曲线和这段时间内从前高到后面低点的最大回撤，能核对峰值、谷底在哪天就好。',
      '想持续跟踪贵州茅台的近'+size+'个交易日。收盘价折线图，最大回撤和峰谷日期，自动刷新。',
    ])expect(match(ask)?.suggestion?.complete,ask).toBe(true)
  }
  for(const extra of ['加个买卖按钮','标注入场日期','看公司新闻','分两张卡','按页签分组','按行业筛选','提供股东名单','也画布林带','写个小结','要个单独的表格','每半天自动更新','另外也要一张说明','价格跌破前高通知我','盘中最高价到最低价','从前高到谷底的时间','改成前复权'])
    expect(match(raw+extra)?.suggestion?.complete,extra).not.toBe(true)
  const view=offer?.views[0]
  if(!view)throw Error('未生成已核实的个股行情视图')
  const plan=validateWorkbench(expandWorkbenchBindings({
   title:'个股观察',requestId:'quote-window-live',originalRequest:raw,
   panels:[{type:view.type,title:'收盘回撤及量价',layout:'wide',binding:view.id}]
  },raw,evidence))
  expect(plan.panels).toHaveLength(1)
  const artifact=plan.panels[0]?.artifact
  expect(artifact).toMatchObject({type:'financial-widget',widget:'quote',period:'1d',adjustment:'none',study:'close-drawdown',visibleBars:60,
    symbols:[{market:'SH',code:'600519',name:response.records[0].name}],refreshEnabled:true})
  const spec=financialWidgetSpec(artifact)
  if(!spec || spec.visibleBars!==60)throw Error('日线跨度未保留在组件中')
  // The production planner repeated candlestick on a registered native
  // quote. Preserve the verified symbol and all supplied quote options.
  const options={symbols:spec.symbols,period:'1d',adjustment:'none',indicators:['MA','VOL','MACD'],
    dataSource:'tushare',refreshEnabled:true,refreshMinutes:5}
  const native={type:'market',title:'日 K',variant:'candlestick',library:{id:'builtin-quote',options}}
  const candle=(panel:typeof native)=>validateWorkbench({requestId:'daily-native',title:'行情',
    dataMode:'source',panels:[panel]}).panels[0]
  const accepted=candle(native)
  expect(accepted?.artifact).toMatchObject({...options,type:'financial-widget',widget:'quote'})
  expect(accepted).not.toHaveProperty('variant')
  expect(native.variant).toBe('candlestick')
  expect(()=>candle({...native,library:{...native.library,options:{...options,period:'1m'}}})).toThrow()
  expect(()=>candle({...native,type:'table'})).toThrow()
  expect(()=>candle({...native,library:{...native.library,id:'builtin-watchlist'}})).toThrow()
  const client=createPublicFinancialWidgetData({identity:()=>null})
  const result=await client.query({action:'history',source:spec.dataSource,symbols:spec.symbols,period:spec.period,adjustment:spec.adjustment})
  const sample=result.bars.slice(-60)
  expect(sample).toHaveLength(60)
  expect(financialBarQuote(sample,0)).toEqual({price:sample[0].close,priceChange:undefined,changePercent:undefined})
  for(let i=1;i<sample.length;i++){
    const pinned=financialBarQuote(sample,i)
    expect(pinned.price).toBe(sample[i].close)
    expect(pinned.priceChange).toBeCloseTo(sample[i].close-sample[i-1].close,8)
    expect(pinned.changePercent).toBeCloseTo((sample[i].close/sample[i-1].close-1)*100,8)
  }
  // Independent quadratic reference over the actual source rows. A
  // trough that precedes a peak can never belong to the same decline.
  const study=closeDrawdown(result.bars,spec.visibleBars)
  if(!study)throw Error('无法根据来源日线计算收盘回撤')
  expect(study.days).toEqual(sample)
  let worst=0
  for(let j=0;j<sample.length;j++)for(let i=0;i<j;i++)worst=Math.min(worst,(sample[j]!.close/sample[i]!.close-1)*100)
  expect(study.loss).toBeCloseTo(worst,10)
  if(worst<0){
    expect(study.low).toBeGreaterThan(study.high)
    expect((sample[study.low]!.close/sample[study.high]!.close-1)*100).toBeCloseTo(study.loss,10)
  }
  expect(closeDrawdown(sample.slice().reverse(),60)).toBeUndefined()
  expect(closeDrawdown(sample.concat(sample.slice(-1)),60)).toBeUndefined()
  expect(closeDrawdown(sample.slice(2),60)?.shortfall).toBe(2)
},70000)

live('finds the first return to a closing peak after the deepest loss in each actual daily window',async()=>{
  const reader=createPublicDataClient()
  const client=createPublicFinancialWidgetData({identity:()=>null})
  for(const [ticker,name] of [['sh600519','贵州茅台'],['sz300750','宁德时代']] as const){
    const args={operation:'query',source:'tencent-quotes',parameters_json:JSON.stringify({symbols:[ticker]})}
    const response=await reader.query(args)
    const raw='给我做一个'+name+'最近六十个交易日最大收盘回撤工作台，点选收盘价看峰值和谷底。'
    const identity={tool:'public_data_query',args,response}
    const offer=pricePlanningOffer(raw,[{type:'tool/call',data:{name:identity.tool,arguments:args}}],[identity])
    const view=offer?.views[0]
    if(!view)throw Error('没有与真实行情匹配的回撤视图')
    const plan=validateWorkbench(expandWorkbenchBindings({
      title:name+' · 最大回撤',requestId:'drawdown-'+ticker,originalRequest:raw,
      panels:[{type:view.type,title:'峰谷与修复',layout:'wide',binding:view.id}]
    },raw,[identity]))
    const spec=financialWidgetSpec(plan.panels[0]?.artifact)
    if(spec?.study!=='close-drawdown')throw Error('未保留回撤分析')
    const {symbols}=spec
    expect(symbols[0]?.name).toBe(name)
    const history=await client.query({action:'history',source:'default',period:'1d',adjustment:'none',symbols})
    expect(history.source).toBe('腾讯财经')
    expect(history.bars.length).toBeGreaterThanOrEqual(60)
    const bars=history.bars
    const last=bars.at(-1)!.date
    const before=Date.parse(last+'T14:59:59+08:00')
    const close=Date.parse(last+'T15:00:00+08:00')
    const refresh=Date.parse(last+'T15:10:00+08:00')
    // Probe the market clock around the date of a genuine source row.
    expect(confirmedDailyCloses(bars,before)).toEqual(bars.slice(0,-1))
    expect(confirmedDailyCloses(bars,close)).toEqual(bars)
    expect(confirmedDailyCloses(bars,Date.parse(history.receivedAt))).toHaveLength(
      Date.parse(history.receivedAt)<close?bars.length-1:bars.length)
    expect(nextMainlandCloseCheck(before)).toBe(refresh)
    expect(nextMainlandCloseCheck(close)).toBe(refresh)
    expect(nextMainlandCloseCheck(refresh)).toBe(refresh+86_400_000)
    for(const count of [2,10,20,30,60,90,120,240,320]){
      const rows=history.bars.slice(-count)
      const result=closeDrawdown(rows,count)
      if(!result)throw Error('缺少可复核的收盘价')
      let high=0,low=0,maxLoss=0
      for(let j=1;j<rows.length;j++)for(let i=0;i<j;i++){
        const loss=1-rows[j].close/rows[i].close
        if(loss>maxLoss){high=i;low=j;maxLoss=loss}
      }
      let day=-1
      if(maxLoss)for(let i=low+1;i<rows.length;i++){
        if(rows[i].close>=rows[high].close){day=i;break}
      }
      expect(result).toMatchObject({high,low})
      expect(result.recovery).toBe(day)
      expect(result.loss).toBeCloseTo(-maxLoss*100,10)
    }
  }
},70000)

live('binds recovery and daily close checks to the verified stock without swallowing another analysis',async()=>{
  const raw='用腾讯行情做一下贵州茅台近60个交易日收盘价的最大回撤工作台，能看从峰值到谷底、最近一次是否修复，收盘后每天更新。'
  const args={operation:'query',source:'tencent-quotes',parameters_json:JSON.stringify({symbols:['sh600519']})}
  const response=await createPublicDataClient().query(args)
  const identity={tool:'public_data_query',args,response}
  const reads=[{type:'tool/call',data:{name:identity.tool,arguments:args}}]
  const offer=(text:string)=>pricePlanningOffer(text,reads,[identity])
  for(const text of [raw,
    '建个看板，贵州茅台最近 60 个交易日最大的收盘回撤，哪天首次修复？每天收盘后更新。',
    '做一下贵州茅台近60个交易日的最大回撤工作台，按收盘价计算，是否回到前高？每个交易日收盘后刷新。']){
    expect(pricePlanningOffer(text,[])?.hint,text).toContain('tencent-quotes')
    const result=offer(text)
    expect(result?.suggestion?.complete,text).toBe(true)
    const view=result?.views?.[0]
    if(!view)throw Error('未提供证券视图')
    const plan=validateWorkbench(expandWorkbenchBindings({
      title:'持仓观察',requestId:'recovery',originalRequest:text,
      panels:[{type:view.type,title:'峰谷与修复',layout:'wide',binding:view.id}]
    },text,[identity]))
    const panel=plan.panels[0]
    expect(panel?.title).toContain(response.records[0].name)
    for(const title of ['近10个交易日回撤','000001 · 近60天','回撤'.repeat(39)]){
      const retitled=validateWorkbench(expandWorkbenchBindings({
        title:'个股复核',requestId:'name-check',originalRequest:text,panels:[{type:view.type,title,binding:view.id}]
      },text,[identity])).panels[0]!.title
      expect(retitled).toContain('贵州茅台')
      expect(retitled).toContain('近60个交易日')
      expect(retitled).not.toContain('000001')
    }
    expect(panel?.artifact).toMatchObject({period:'1d',study:'close-drawdown',visibleBars:60,
      refreshEnabled:true,refreshMinutes:1440,adjustment:'none',symbols:[{code:'600519',market:'SH'}]})
  }
  for(const suffix of ['另外看招商银行','还看年化收益率','盘中修复','回本日期','修复需要多久','改成前复权',
   '修复幅度','按最高价计算','再加一页新闻','每周刷新','看第二大回撤','收盘后 18:00 更新','换成新浪行情']){
    expect(offer(raw+suffix)?.suggestion?.complete,suffix).not.toBe(true)
  }
  for(const phrase of ['什么时候回本','何时反弹','修复一下布局','修复速度','恢复到开盘价','什么时候会修复','不需要修复信息']){
    expect(offer(raw.replace('最近一次是否修复',phrase))?.views.length??0,phrase).toBe(0)
  }
},70000)
