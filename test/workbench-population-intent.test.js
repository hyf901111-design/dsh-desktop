import { expect, it } from 'vitest'
import { planningBindings } from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import { panelComposition } from '../packages/dsh-research-task-runtime/workbench-composition.js'

const plan=question=>planningBindings('使用世界银行数据做个研究工作台，中国、日本、韩国 2014 到 2024 年的'+question).views
const args=view=>JSON.parse(view.publicData.requests[0].parameters_json)

it('uses the same series as the annual denominator only for a fixed reference and level',()=>{
  for(const [request,year] of [
    ['总人口，按占2018年的百分比查看原数',2018],
    ['港口集装箱吞吐量（TEU），各自以 2017 年为 100%，保留原数',2017],
    ['铁路运营里程（公里），2016 年 = 100',2016],
    ['航空客运量，以 2019 年为基准比较恢复比例，也能查看人次和占 2019 年的百分比',2019],
  ]){
    const views=plan(request)
    expect(views.map(v=>v.id),request).toEqual(['world-bank-trend'])
    expect(panelComposition(views[0],request)?.rows).toEqual(['baseline: '+year])
  }
  for(const request of [
    '航空客运量，比较占2010年的百分比','航空客运量，以2019年为100%，对比同比增速',
    '总人口，以2019年为100%还要看占全球人口的比例','总人口，按占中国2015年的百分比查看',
    '城镇人口占比，以2017年为100%','失业率，以2018年为100%',
    '航空客运量，以2019年为100%，占2020年的百分比','总人口，按2015年为100%，并按增长率排序',
    '港口集装箱吞吐量，以2016年为基准，比较占全球的比例','航空客运量，比较从低点恢复了多少',
  ]){
    for(const view of plan(request)){
      const rows=panelComposition(view,request)?.rows??[]
      expect(rows.some(row=>row.startsWith('baseline:')),request).toBe(false)
    }
  }
})

it('selects a population share independently of its denominator and uses points for a change in share',()=>{
  for (const [indicator,phrases] of [
    ['SP.POP.65UP.TO.ZS',['65 岁及以上人口占总人口的比例','65岁及以上人口占比','65+人口比重',
      '65岁以上人口在总人口中所占比重','Population ages 65 and above (% of total population)','SP.POP.65UP.TO.ZS']],
    ['SP.URB.TOTL.IN.ZS',['城市化率','城镇化率','城市化率，用世界银行城镇人口占比','城镇人口占总人口比例','城市人口比重',
      'Urban population (% of total population)','SP.URB.TOTL.IN.ZS']],
  ]) for(const metric of phrases){
    const question=metric+'，按期末水平和十年变动的百分点比较，保留历年原值。'
    const views=plan(question)
    expect(views.map(v=>v.id),metric).toEqual(['world-bank-trend'])
    expect(args(views[0])).toEqual({country:'CHN;JPN;KOR',indicator,start:2014,end:2024})
    expect(panelComposition(views[0],question)?.rows).toEqual(['endpoints'])
    expect(panelComposition(views[0],metric+'，按期末水平和五年变动的百分点比较。')?.rows).not.toEqual(['endpoints'])
    expect(panelComposition(views[0],metric+'，按期末水平和累计变化的百分点比较。')?.rows).toEqual(['endpoints'])
    for(const extra of ['累计增长率','五年累计变动的百分点','每五年变化几个百分点','两年变化的百分点','期末变动的千分点','增幅的百分比','五年内累计上升了多少个百分点','逐年变化的百分点','涨了百分之几','不比较变动的百分点']){
      expect(panelComposition(views[0],metric+'，按期末水平和'+extra+'比较。')?.rows,extra).not.toEqual(['endpoints'])
    }
  }
  expect(args(plan('总人口对照，保留原始人数。')[0]).indicator).toBe('SP.POP.TOTL')
  expect(args(plan('人口总数')[0]).indicator).toBe('SP.POP.TOTL')
})

it('does not rebind a different age group, numerator, denominator or a multi-indicator question to a total',()=>{
  for(const text of ['65岁以下人口占总人口的比例','60岁及以上人口占总人口比重','65岁及以上女性人口占总人口的比例',
    '65岁及以上人口占劳动力的比例','老年人口占总人口比例','0至14岁人口占总人口比例','农村人口占总人口的比重',
    '65岁及以上人口数量','总人口和65岁以上人口占比','城镇人口总数','65岁及以上人口总量',
    '老年人口抚养比和总人口','城市化率与城镇人口增速','城镇化率和总人口','总人口中65岁以上的人数',
    'SP.POP.TOTL 的65岁及以上人口占比','65岁及以上人口占比与城市化率','65岁以上人口占比和60岁以上人口的占比',
    '城市化率和城镇人口总数','Urban population growth (% of total population)',
    '总人口中的儿童比例','儿童占人口总量的比重','15 岁以下人口/总人口','地区总人口占全国总人口比重',
    '人口总数中儿童的占比','人口总数和生育率','总人口占全球人口的比例','Total population under 15',
    '城镇化率和儿童人口数','总人口中城镇人口数量','65 岁以上人口占比和老年人口数量','常住人口总数']) {
    expect(plan(text).filter(v=>v.id.startsWith('world-bank-')),text).toEqual([])
  }
})
