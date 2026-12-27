import { expect, it } from 'vitest'
import { classifyResearchCreationRequest as classify } from '../packages/dsh-research-task-runtime/component-delivery-intent.js'
import { classifyResearchCreationRequest as renderer } from '../scripts/lib/research-creation-progress.mjs'
import { workbenchBindings, planningBindings } from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import { panelComposition } from '../packages/dsh-research-task-runtime/workbench-composition.js'
import { incomeWindow } from '../packages/dsh-research-task-runtime/workbench-income.js'

const menu=raw=>planningBindings(raw).views.map(v=>v.id)

it('recognizes a linked map brief with a time window and refresh instruction only in Research',()=>{
 const quake='想看近期美国地震局记录的全球 4.5 级及以上地震，把过去 7 天按震级和深度分组，重点标出浅源强震，地图与列表联动，半小时更新一次。'
 const weather='我想跟踪深圳的降雨，将近三天的观测按区县分组，地图和明细列表双向联动，每隔 30 分钟自动刷新。'
 for(const fn of [classify,renderer]){
  for(const text of [quake,weather]){
   expect(fn(text,'research'),text).toMatchObject({kind:'workbench',request:text})
   expect(fn(text),text).toBeNull()
  }
  for(const text of [
   quake.split('，地图')[0],quake.replace('过去 7 天','这些数据'),quake.replace('把过去','过去'),
   quake.replace('想看','据说想看'),quake.replace('地图与列表联动','地图旁边有列表'),
   quake.replace('半小时更新一次','半小时更新了一次'),quake.replace('半小时更新一次','不需要半小时更新一次'),
   quake.replace('地图与列表联动','在原来的地图与列表联动'),quake+'原有工作台上改。',
   quake+'这个方案可行吗？',quake+'先别做，只要文字思路。',quake+'请整理成简报。',quake+'是需求举例。',
   quake+'每小时刷新。',quake.replace('分组','不分组'),quake.replace('分组','分组之前先别做'),
   weather.replace('每隔','不要每隔'),weather.replace('地图','已有地图'),weather+'改成蓝色。',
   weather+'解释一下。',weather+'只发消息给我。',weather+'先给我一个设计稿。',weather+'不要新建工作台。',
  ])expect(fn(text,'research'),text).toBeNull()
 }
})


it('recognizes a softened request for a new board while leaving inspection and discussion alone',()=>{
 const prompt='用腾讯行情做一下贵州茅台近60个交易日收盘价的最大回撤工作台，能看从峰值到谷底、最近一次是否修复，收盘后每天更新。'
 const create=[prompt,'麻烦帮我搭一下外汇风险仪表盘。','做一下港口吞吐量对比看板，按年度对比。','根据世界银行的数据帮我做一下六国人口变化工作台。','请用欧洲央行参考汇率搭一下旅行换算工作台吧。']
 for(const fn of [classify,renderer]){
  for(const text of create)expect(fn(text,'research'),text).toMatchObject({kind:'workbench',request:text})
  for(const text of [
   '先不要做一下销售看板','请用汇率数据先别搭一下换汇看板','之前做一下报价工作台就失败了',
   '用腾讯行情做一下行情看板要多久？','帮我做一下现有指标看板的检查','麻烦做一下这个看板的截图',
   '如果做一下基金看板会怎样','如何做一下收益工作台','做一下现有工作台','做一下上一版看板',
   '能不能帮我做一下行情看板？','同事说“做一下持仓工作台”','帮我翻译“做一下宏观工作台”',
   '做一下收益工作台，只给我步骤。','做一下持仓看板，先别建。','做一下收益工作台，不用生成。','做一下收入工作台的演示文稿',
   '做一下已有工作台的布局优化','做一下看板的生成率统计','做一下工作台生成速度分析','做一下生成成功率统计，别动工作台',
   '做一下换汇看板吗？','帮我做一下清理当前看板'
  ]) expect(fn(text,'research'),text).toBeNull()
 }
})

it('routes a new comparison table in Research without assuming an existing card',()=>{
 const brief='我想在研究里做一张能看盘的白酒股对比表，贵州茅台、五粮液、山西汾酒、洋河股份、泸州老窖和古井贡酒这六家，开市后请用最新行情。默认按相对昨收的涨跌幅排序，也能切到相对开盘价看强弱。点开一行要能核对最新价、开盘、昨收、最高、最低和报价时间，原始报价也留着。'
 const requests=[brief,
  '请在研究应用里帮我建个逐日客流对照表',
  '麻烦给我做份外币参考价比较表',
  '帮我做一张追踪开盘后最新价的行情表。',
  '弄一张可筛选的销售排名表。',
  '我想在研究中生成一个成交量比较表。']
 for(const run of [classify,renderer]){
  for(const text of requests)expect(run(text,'research'),text).toMatchObject({kind:'component',request:text})
  for(const text of [
   '我想在研究里做一张能看盘的白酒股对比表吗？',
   '在研究里做一张白酒股对比表，先别建。',
   '他说我想在研究里做一张白酒股对比表',
   '在研究里做一张白酒股对比表，只给操作步骤。',
   '在研究里做一张白酒股对比表，只要 Excel 文件。',
   '新建一个智能容器，里面做份白酒对照表',
   '在研究里做个股票对比表，改的是已有卡片。',
   '如果给我做个汇率比较表，就能查了吗',
   '请把“在研究里做一张能看盘的白酒股对比表”翻译成英语。',
   '怎么在研究里做一张行情表？',
   '在研究里查看上次生成的对比表。',
   '在研究里做一张白酒股对比表，取消。',
   '做一张长三角站点对比表，直接给 Markdown。',
  ])expect(run(text,'research'),text).toBeNull()
 }
})

it('recognizes a comparison requested on a single board with a time window and interactive records',()=>{
 const request='我想在一个看板上比较安徽、江苏、浙江、上海今天的天气，城市就取合肥、南京、杭州和上海。安排外出用，按当地时间看未来24小时的降水概率和温度，标出每个城市最长的降水概率低于30%的连续时间段，点进去能查每小时的原值。明天也要能继续用。'
 const other='帮我在一张研究看板上对照几家银行过去三年的手续费，按年分组，点一行能看到披露日和原值。'
 for (const run of [classify,renderer]) {
  for(const t of [request,other]){
   expect(run(t,'research'),t).toMatchObject({kind:'workbench',request:t})
   expect(run(t,'creation')?.kind,t).not.toBe('workbench')
  }
  for(const t of [request.replace('一个','已有的'),request.replace('一个','当前这个'),request.replace('一个','那个'),
   request.replace('我想','他问我想'),request.replace('我想','假如我想'),request+'先别建。',request+'先解释下怎么做。',
   request+'只用文字回答。',request.replace('比较','查看上次比较'),request.replace('原值。','原值吗？'),
   '我想在一个看板上比较北京和上海今天的天气，明天也要能继续用。',
   '我想在一个看板上对比银行，点进去看明细。', '我想在一个看板上比较过去三年营收，已经列出了排序，点开怎么没明细？'])
   expect(run(t,'research')?.kind,t).not.toBe('workbench')
 }
})

it('routes requested research pages and interactive data briefs only on the research surface',()=>{
 const create=[
  '研究里建一个出差换汇页。按公布日切换币种，明天还能接着看。',
  '我做语音识别，想要个回头还能看的研究页。几个开源库放一起比较，点进去能回原项目。',
  '请给我在研究区里做一张能源价格跟踪页。按日期切换。',
  '给我搭一页可以选日期的研究页面。',
  '研究工作台，想从地图上看全球过去一天的地震。深震和浅震有什么区别？能按深度筛，点一个震中找回详情页。',
  '研究看板：我想看过去三个月的航线，支持按机场分组，点进去能打开航班详情。'
 ]
 for(const raw of create)for(const run of [classify,renderer]){
  expect(run(raw,'research')?.kind,raw).toBe('workbench')
  expect(run(raw,'research')?.request).toBe(raw)
  expect(run(raw,'creation')?.kind,raw).not.toBe('workbench')
 }
 const read=[
  '他说他想做一个研究页。','请举例，研究区里帮我建一个采购页。','用户说，想要个研究页。','她提到，想要个复习用的研究页面。',
  '给我看一下研究页。','想要个之前的研究页。','我想要个研究页的截图。','他问，想要个研究页。',
  '如何在研究里建一个销售页？','研究里建一个报价页需要多久？','研究里建一个登录网页。','研究里建一张海报首页。',
  '我做应用，想要个 HTML 研究页。导出文件。','我想要一个和已有看板相同的研究页链接。',
  '研究里建一个换汇页吗？','研究里建一个汇率页。先不执行。','举个例子，研究里建一个汇率页。',
  '别建一个研究页。','请复述“想要个研究页”。','研究里做一页演示页。','研究工作台，想看看过去一天的成交量。',
  '研究工作台，想知道过去一天的汇率波动，能按小时筛吗？','研究工作台，想看最近两天的行情，告诉我如何按价格筛选，点击行打开详情。',
  '研究看板，想看近三天的库，能按时间筛，点开能看到来源吗？','研究工作台，想看过去一天的快讯，按来源筛，点进去打不开详情。'
 ]
 for(const raw of read)for(const run of [classify,renderer])expect(run(raw,'research'),raw).toBeNull()
})

it('recognizes a new dated comparison page with linked records only in research',()=>{
 const funds='做一页公募基金对比，000001.OF、110022.OF、161725.OF 在 2025 年 8 月每天的单位净值，走势和明细联动，带上简称和公告日。缺报留空。'
 const rain='请搭一页各地降水对照，过去30天走势和逐日明细联动。'
 const trade='帮我创建一页出口分析，点击2024年的柱状图查看当月记录。'
 for(const parse of [classify,renderer]){
  for(const raw of [funds,rain,trade]){
   expect(parse(raw,'research'),raw).toMatchObject({kind:'workbench',request:raw})
   expect(parse(raw,'creation')?.kind).not.toBe('workbench')
   expect(parse(raw,'document')?.kind).not.toBe('workbench')
  }
  for(const raw of [
   rain.replace('联动','暂时不用联动'),rain.replace('联动','无法联动'),
   rain.replace('联动',''),rain.replace('请搭一页','查看现有的'),funds+'导出 CSV。',
   funds+'用 PPT 展示。',funds+'做成研究报告。',funds+'只修改现有的组件。',
   '能不能'+rain+'？',rain+'先别操作。',rain.replace('过去30天','').replace('逐日',''),
   '做一页降水对比，过去30天按地点列出逐日明细。'
  ])expect(parse(raw,'research')?.kind,raw).not.toBe('workbench')
 }
})

it('distinguishes placing a research board and setting up a live monitor from reading an existing one',()=>{
 const placements=[
  '在研究里放一张供应链看板，数据取自年报。',
  '在研究区放一个开源库看板，每百条 Star 对应多少 Fork？按这个数排序。',
  '帮我在研究区摆一个新的天气仪表盘。每天刷新。',
  '请在研究应用中放个汇率工作台，能选基准日。'
 ]
 const monitor='研究工作台帮我盯腾讯行情里的几家家电公司。用公用的零点，列出每只股票的原值，打开时每分钟更新，不要年报。'
 const other='用研究看板帮我跟踪几个开源库。每 2 小时刷新，按提交时间排序。'
 for(const parse of [classify,renderer]){
  for(const text of [...placements,monitor,other])
    expect(parse(text,'research')?.kind,text).toBe('workbench')
  for(const text of [
   '不要在研究里放一张供应链看板。','如果在研究里放一张供应链看板，有什么好处？',
   '在研究里放一张已有的团队看板','在研究区放个看板截图','在研究里放一张看板，怎么操作？',
   '在研究区摆一张这个看板的副本','在研究里放一张供货看板，先不要执行',
   '我刚才说的是“在研究应用中放个汇率工作台”。','在研究里放一张看板，是刚才的例子。',
   monitor.replace('研究工作台','现有研究工作台'),monitor.replace('帮我盯','查看'),monitor.replace('每分钟更新','看一次'),
   monitor.replace('不要年报','不要新建任何看板'),other.replace('每 2 小时刷新','怎么每 2 小时刷新'),
   '研究工作台帮我盯一下最近有没有新论文？','研究工作台帮我盯着上一个组件，每小时更新，显示原值。'
  ])expect(parse(text,'research'),text).toBeFalsy()
 }
})

it('routes an addressed monitor with a ranked question, a row layout and a real update time',()=>{
 const request="研究看板上盯一下场内 ETF，510500、588000 和 512880，最近交易日哪只成交金额最高？同一行放涨跌幅和收盘价。收市后更新，不用实时盯。"
 const forecast='请在研究工作台里跟踪宁波和杭州的天气。每小时刷新，同一行显示气温、风速和降水。'
 const releases='研究看板上帮我盯一下铁路软件发布。哪个项目发布最晚？列出最近版本，每天更新。'
 for(const parse of [classify,renderer]){
  for(const raw of [request,forecast,releases,request.replace('收市后更新','每个交易日收盘后自动刷新')]){
   expect(parse(raw,'research')?.kind,raw).toBe('workbench')
   expect(parse(raw,'creation'),raw).toBeFalsy()
  }
  for(const raw of [
   request.replace('研究看板上','现有研究看板上'),request.replace('盯一下','只查一下'),
   request.replace('哪只成交金额最高？','能这样盯吗？'),request.replace('收市后更新','先看一次'),
   request.replace('收市后更新','不要收市后更新'),request.replace('同一行放','想了解一下'),
   request+'别建新卡。',request+'只回答，不要操作。',request+'只修改原来的组件。',
   request+'只查一下。',request+'怎么实现？',request+'请在现有卡片上修改。',
   '如果'+request,request+'先别动。',forecast.replace('跟踪','查看'),forecast+'不用每隔三小时刷新。',forecast+'只用现成的卡片。',forecast+'我只是问问。',
   '研究看板上盯一下为什么发布失败，列出原因，每天更新。',
   releases.replace('哪个项目发布最晚？','哪个页面坏了？')
  ])expect(parse(raw,'research'),raw).toBeFalsy()
 }
})

it('requires a dated interactive study addressed to the research app, not just a question or a recurring interest',()=>{
 const history='请在研究区里复盘东亚港口，比较 2010—2020 年吞吐量，能按经济体切换年份看原始读数。'
 const live='我想在研究应用里每周看一眼人民币汇率。可以在图中点选日期核对原始值，数据发布后自动刷新。'
 for(const raw of [history,history+'只看这段历史。',live,live.replace('在图中点选日期','在曲线里定位期限')]){
  expect(renderer(raw,'research')).toMatchObject({kind:'workbench',request:raw})
  expect(classify(raw)).toBeNull()
 }
 for(const raw of [
  history.split('，能')[0],history.replace('2010—2020 年','各年'),history.replace('能按','能否按'),
  history.replace('复盘','查看'),history+'只告诉我结果。',history+'不需要创建组件。',
  '他跟我说'+history,history+'这是个设想。',history+'我自己操作。',
  live.split('，数据')[0],live.replace('点选日期','读到'),live.replace('图中','现有图中'),
  live+'不要做看板。',live+'只要一段话。',live+'为什么不行？',live+'做成报告。',
 ])expect(renderer(raw,'research'),raw).toBeNull()
})

it('keeps the original study when an exploration range and a single chart are requested',()=>{
 const text='想要一页可以自己探索的历史研究工作台。世界银行 1995 到 2024 年南苏丹和肯尼亚的实际 GDP 增速，想拖选一段时间看谁高、差距和每年的原值。没公布的年份要保留空缺，别把年份抹掉。只保留一个能切换的组件。'
 for(const parse of [classify,renderer]){
  expect(parse(text,'research')).toMatchObject({kind:'workbench',request:text})
  for(const start of ['想有个新的研究仪表盘','希望有一张城市对比看板','想要一块监控面板'])
   expect(parse(start,'research')?.kind,start).toBe('workbench')
  for(const note of ['想要一页研究看板的操作教程','想要一个看板截图','想要一个介绍工作台的PPT',
   '我刚说过“想要一页交易看板”','想要一个如何使用研究看板的说明','想有个方案解释现有看板',
   '希望有一个文档介绍当前仪表盘','想要一张从以前的工作台导出的图表','想要一页说明看板'])
   expect(parse(note,'research'),note).toBeFalsy()
 }
 const menu=planningBindings(text).views
 expect(menu.map(v=>v.id)).toEqual(['world-bank-trend'])
 expect(panelComposition(menu[0],text,menu)).toMatchObject({rows:['pair'],brush:true,first:'composed'})
})

it('offers a single navigable chart, an explicitly scoped detail, or a requested comparison grid',()=>{
 const coins='跟踪 BTC、ETH 和 SOL，关注美元现价和成交活跃度。'
 expect(menu(coins+'点开看重点币种最近几天的走势。')).toEqual(['crypto-quotes','crypto-activity','coin-picker'])
 expect(menu(coins+'再看 SOL 近七天的日线')).toEqual(['crypto-quotes','crypto-activity','daily-SOL'])
 expect(menu(coins+'全部并排看近七天走势')).toEqual(['crypto-quotes','crypto-activity','daily-BTC','daily-ETH','daily-SOL'])
 expect(menu(coins+'在一张图切换日线，不要并排铺很多图')).toEqual(['crypto-quotes','crypto-activity','coin-picker'])
 expect(menu(coins+'在一张图切换日线，不要每个一张图')).toEqual(['crypto-quotes','crypto-activity','coin-picker'])
 expect(menu(coins+'日线不要切换，每个一张')).toEqual(['crypto-quotes','crypto-activity','daily-BTC','daily-ETH','daily-SOL'])
 expect(menu(coins+'做 3 张日线图，方便比较')).toEqual(['crypto-quotes','crypto-activity','daily-BTC','daily-ETH','daily-SOL'])
 const indices='日常盯盘，观察上证指数、深证成指和创业板指，'
 expect(menu(indices+'再看上证近三个月的走势和成交量。')).toEqual(['indices','daily-000001'])
 expect(menu(indices+'最近三个月的走势切换看。')).toEqual(['indices','index-picker'])
 expect(menu(indices+'三张日线图平铺。')).toEqual(['indices','daily-000001','daily-399001','daily-399006'])
 // Already saved valid bindings remain resolvable.
 expect(workbenchBindings(coins+'点开看近7天的走势').map(v=>v.id)).toContain('daily-BTC')
})
it('keeps a single annual ranking together only for the matching cross-section',()=>{
 const q='世界银行的人均 GDP，中国、日本、韩国 2013–2024 年，每年谁最高、谁最低、差额多大，点击年份核对。'
 const {views}=planningBindings(q)
 expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
 const trend=views[0]
 const expected=['lead | low','gap','rank: name spark value']
 expect(panelComposition(trend,q)?.rows).toEqual(expected)
 expect(panelComposition({...trend,compose:['heat']},q)?.rows).toEqual(['heat'])
 for(const extra of ['，还要比较各自的最高年份','，想看两两差距','，按色阶展示','，给我画曲线','，不要看最高值','，哪年差距最大']){
  expect(panelComposition(trend,q+extra)?.rows,extra).not.toEqual(expected)
 }
 expect(planningBindings(q+'，另加单独的原始表格').views.map(v=>v.id)).toContain('world-bank-table')
})

it('separates signed changes from cross-country gaps, year-over-year rates and absolute movements',()=>{
 const request='比较世界银行的 2005–2020 年英国、法国、德国失业率'
 const reading=suffix=>{
  const raw=request+suffix
  const view=planningBindings(raw).views.find(v=>v.id==='world-bank-trend')
  return view&&panelComposition({...view,title:'年度对照'},raw)?.rows
 }
 expect(reading('，这段时间谁下降最多')).toEqual(['endpoints: down'])
 expect(reading('，两端相差几个百分点，谁增加最多')).toEqual(['endpoints'])
 expect(reading('，第一年和最后一年相差几个百分点，哪个国家的降幅最大？')).toEqual(['endpoints: down'])
 expect(reading('，自选区间看谁降得最多，按百分点比较')).toEqual(['endpoints: down'])
 expect(reading('，比较首尾哪国升幅最大，用百分点表示')).toEqual(['endpoints'])
 for(const q of ['，疫情后谁的相对降幅最大，按百分比算','，按整个区间的降幅排名',
  '，首尾相差几个百分点，不要按降幅最大排名','，在各个区间按相对降幅最大排序，再看下降几个百分点',
  '，第一年和最后一年相差百分之几，期末谁降低最多','，按年度看谁降幅最大，看相差几个百分点',
  '，两两对照差距','，每年谁增加最多','，期间谁变化幅度最大','，不要比较两端变动',
  '，看看年均增长率','，先看走势，再查两端变化','，两端变动和同比增速']){
  expect(reading(q)?.some(r=>r.startsWith('endpoints'))??false,q).toBe(false)
 }
})

it('keeps renewable electricity production separate from consumption and installed capacity',()=>{
 const raw='比较挪威、瑞典、芬兰在 2000 年到 2022 年各年的可再生能源发电量占总发电量的比重，数据用世界银行'
 for(const asked of [raw,raw.replace('可再生能源发电量占总发电量的比重','EG.ELC.RNEW.ZS')]){
  const annual=planningBindings(asked).views.find(v=>v.id==='world-bank-trend')
  expect(JSON.parse(annual.publicData.requests[0].parameters_json)).toEqual({
   country:'NOR;SWE;FIN',indicator:'EG.ELC.RNEW.ZS',start:2000,end:2022
  })
 }
 for(const more of ['，只看装机容量','，只看非水可再生能源','，单位是亿度','，占终端能源消费的比例','，指标为 EG.FEC.RNEW.ZS']){
  expect(menu(raw+more).some(id=>id.startsWith('world-bank-')),more).toBe(false)
 }
})

it('combines country comparisons and raw numbers only on a single-view request',()=>{
 const raw='用世界银行公开数据做一页历史研究工作台，2009–2024 年英国、德国、法国实际 GDP 年增速，关心高低互换。'
 expect(menu(raw+'在一张图里操作，还要能看原数。')).toEqual(['world-bank-trend'])
 expect(menu(raw+'在一张图里操作，另外单独放一张明细表。')).toEqual(['world-bank-trend','world-bank-gap','world-bank-table'])
 expect(menu(raw)).toEqual(['world-bank-trend','world-bank-gap','world-bank-table'])
})

it.each(['做一块出行天气看板','请搭一块市场看板','弄块订阅看板','帮我建一块监控面板'])('recognizes a counter for boards without rewriting the request: %s',text=>{
 for(const parse of [classify,renderer])expect(parse(text,'research')).toMatchObject({kind:'workbench',request:text})
})
it.each([
 '用世界银行公开数据做一页固定的历史研究工作台，比较历年增速，保留每年的原数。',
 '帮我搭一页能源看板，白天看分时。',
 '请给我做一页天气仪表盘',
 '按公开数据建一页跨境观察工作台，方便看汇率',
 '麻烦弄一页研究看板',
])('accepts direct single page board requests in both entry points: %s',text=>{
 for(const parse of [classify,renderer])expect(parse(text,'research')).toMatchObject({kind:'workbench',request:text})
})
it.each([
 '请解释“做一页研究看板”的意思','怎么做一页工作台？','用世界银行数据做一页工作台的截图',
 '帮我做一页PPT介绍研究看板','别做一页工作台','暂时不要用公开数据做一页研究工作台',
 '他说做一页研究看板','昨天做一页研究看板，今天修复现在的加载问题','查看已做完的工作台',
 '做一页使用说明介绍当前工作台','做一页文档讨论监控面板','我需要了解如何做一页研究工作台',
])('keeps plans, explanations and withdrawal out of single page creation: %s',text=>{
 for(const parse of [classify,renderer])expect(parse(text,'research')).toBeFalsy()
})

it('keeps source and display constraints for a new reading collection',()=>{
 const raw="我在研究语音转文字，做个每天更新的论文阅读台，关注 Crossref 的 Speech Communication（ISSN 0167-6393）最近 20 篇正式发表的文章。能按作者或题目找，按出版日期浏览，点题名去 DOI。想先看完整题名和第一作者，保留全部署名备查。"
 for(const parse of [classify,renderer]){
  expect(parse(raw,'research')).toMatchObject({kind:'workbench',request:raw})
  for(const request of ['检查已有的论文阅读台，每天更新，显示作者。','请介绍怎么做一个每天更新的论文阅读台，显示作者。',
   '我在文献阅读台看论文，每天更新，显示题名','帮我做个阅读台的截图，每天更新的论文，显示标题和作者。',
   '他说做个每天更新的论文阅读台，显示作者','请解释这句话，做个每天更新的论文阅读台，显示作者和 DOI。'])
   expect(parse(request,'research'),request).toBeFalsy()
 }
})

it('distinguishes a single annual comparison from a separate request for growth or charts',()=>{
 const demand='用工作台比较家电企业 2020 到 2024 年报的营业收入、净利率和归母净利润。能按报告期选，看两家相差多少，这五个财年就好。'
 expect(incomeWindow(demand)).toMatchObject({compare:true,start:2020,end:2024})
 expect(incomeWindow(demand+'另外显示最新年度概览')).toBeUndefined()
 for(const extra of ['还要算复合增长率','另外显示末年概览','想独立看利润率趋势','分成两张卡','列同比'])
  expect(incomeWindow(demand+extra)?.compare,extra).toBe(false)
})

it('recognizes a new, scoped and interactive study without treating an inspection as a creation',()=>{
 const raw='用工作台看美的集团和格力电器 2020 到 2024 年报的营业收入和归母净利润。主要想知道营收相差多少，哪家净利率更高，能切换年份查原表和出处，固定这五个财年就好。用公开发布的年报口径。'
 for(const parse of [classify,renderer]){
  for(const text of [raw,'请用研究看板比较近 30 天美元和英镑兑人民币的涨跌，支持选择日期查看各自的原始数。']){
   expect(parse(text,'research')).toMatchObject({kind:'workbench',request:text})
   expect(parse(text,'creation')).toBeFalsy()
  }
  for(const text of ['用工作台看选中的财报','用工作台看看最近 30 天的数据，能切换日期吗？','用工作台看我上次的营业收入对比，能切换年份。',
    '怎么用工作台看 2020 到 2024 年报，能切换年份？','用工作台看近 30 天的汇率，支持切换日期，但现在不要新建。',
    raw.replace('用工作台','用当前工作台'),raw.replace('用工作台','请解释用工作台'),raw.replace('能切换年份','按年份'),
    '帮我检查已有看板，逐年营业收入对比是否支持切换年份','用看板比较逐年收入，可以调整区间，帮我排查之前的错误',
    ...['请告诉我','我想了解','帮我梳理需求','我没有说','假定','说的是','看下','不打算建','只是问问'].map(lead=>lead+'，'+raw)]){
   expect(parse(text,'research'),text).toBeFalsy()
  }
 }
})

it('accepts a dated interactive review with a fixed history while preserving explicit non-creation',()=>{
 const motor='我想用研究工作台复盘长城汽车、长安汽车和比亚迪的年报，年份固定在 2020 到 2024 年。用营业收入算各公司的营收同比，2020 年作为基期，再对照逐年的归母净利率。我想看哪一年的增长分化最大，也想选中年份查归母净利润、营业收入和披露日。用真实年报数字，这段历史不用更新。'
 const energy='我想用看板比较 2001 至 2021 年各国可再生电力占比，希望点选年度核对各国读数。这份历史数据无需自动刷新。'
 for(const parse of [classify,renderer]){
  for(const text of [motor,energy,energy.replace('希望点选年度','可切换国家和年份，能选中日期')]){
   expect(parse(text,'research'),text).toMatchObject({kind:'workbench',request:text})
   expect(parse(text,'creation'),text).toBeFalsy()
  }
  for(const text of [
   motor.replace('想选中年份查','不想选中年份查'),motor.replace('选中年份查','选中了年份，已经查了'),
   motor.replace('也想选中年份查','选中年份可以查吗？'),motor.replace('也想选中年份查','也想选中图表然后查'),
   motor.replace('这段历史不用更新','不用更新工作台'),motor.replace('用研究工作台','用已有研究工作台'),
   motor+'不要新建。',motor+'只是问问，不是让你做。',energy+'需要我自己操作。',
   energy.replace('希望点选年度核对','点选年度为什么无法核对')
  ])expect(parse(text,'research'),text).toBeFalsy()
 }
})

it('distinguishes a retained collection from reading an existing page',()=>{
 const raw='想在研究看板上读 Physica A（ISSN 0378-4371），按 Crossref 记录回顾 2023 年最后出版的 12 篇文章。标题直接去 DOI，作者和日期也要，保留为历史资料。'
 expect(classify(raw,'research')).toMatchObject({kind:'workbench',request:raw})
 expect(classify(raw,'creation')).toBeFalsy()
 expect(workbenchBindings(raw).map(v=>v.id)).toEqual(['journal-year'])
})
it.each([
 '暂时不要做一块看板','怎么做一块看板？','请解释“做一块监控面板”的意思','做一块看板截图',
 '查看我已经做好的那块看板','想在研究看板上读已有的文章，显示作者和日期，保留为历史资料',
 '我想在研究看板上读论文','我想在研究看板上浏览作者每天更新的新闻，如何显示标题？',
 '想在看板上读财经新闻，先不要每天更新，显示一下标题','我想在研究看板上读现有期刊，帮我看下昨天更新了吗'
])('does not reinterpret inspection, quotation or negation: %s',text=>expect(classify(text,'research')).toBeFalsy())
