// The first filing supplies a denominator, not a zero growth rate.
// Only a closed interval with an explicit base and a named numerator
// authorizes the all-company spread. Retain unrecognized instructions
// for the planner; do not infer a CAGR or an earlier filing.
export function revenueGrowthStudy(text){
 if(typeof text!=='string'||text.length>800)return
 const s=text.normalize('NFKC').replace(/\s+/gu,'')
 if(!/(?:年报|年度报告|年度财报|年度利润表)/u.test(s)||
    !/归母净利(?:润)?率/u.test(s)||
    /(?:不想|不看|不要|不用|无需|不需要|禁止|别)(?!(?:自动|定时|滚动)?(?:更新|刷新))|复合|年化|环比|折线|柱状|散点|热力|另[外做加]|另起|单独|单列|独立|分开|分[页栏]|分成|并排放|各做|分别(?:放|列|展示|画)|[两二三四五2-5](?:张|个(?:组件|图|面板|卡|表))|原表优先|先看原|只看|原始公告|页签|选项卡|摘要|总览|概览|KPI/iu.test(s))return
 const range=/(?<!\d)((?:19|20)\d{2})年?(?:[-~–—至到]|一直到|截至)((?:19|20)\d{2})(?!\d)/u.exec(s)
 if(!range)return
 const start=Number(range[1]),end=Number(range[2])
 if(start<1990||end>=new Date().getUTCFullYear()||end-start<2||end-start>9)return
 let base=0,observed=0
 const remaining=s.replace(/(?<!\d)(?:以|用|把)?((?:19|20)\d{2}年?|首年|第一年|起始年)(?:的?(?:营收|营业收入))?(?:作为|当作|设为|作|为|算作|是)(?:同比)?(?:基期|基年)(?=[,，。;；、!！]|$)/gu,(word,year)=>{
   if(/^\d/u.test(year)&&Number.parseInt(year,10)!==start)return word
   base++
   return ''
  })
  .replace(/(营业收入|营收)的?(?:逐年|年度|各年)?(?:同比(?:增长率|增长|增速|增幅|变化率)?|增长率|增速)(?!额|量|值|金额|贡献|加速度)/gu,(_,measure)=>{
   observed++
   return measure
  })
  .replace(/(?:我)?(?:想看|想知道|想找出|看|找出|标出|定位)?哪一?年(?:的)?(?:营收|营业收入)?(?:同比)?(?:增速|增长率?|增幅)?(?:分化|差距|差异|差值|极差)(?:是)?最大/gu,'')
  .replace(/(?:^|[,，。;；])(?:我)?(?:想看|想知道|想找出|看|找出|标出|定位)?(?:各家|各公司|公司间|各家公司)?(?:营收|营业收入)?(?:同比)?(?:增速|增长率?|增幅)?(?:分化|差距|差异|差值|极差)最大(?:的)?(?:是哪一?年|年份|年度|一年)/gu,'')
 if(!observed||base!==1||/同比|增长|增速|增幅|复合|基期|基年/u.test(remaining))return
 const years=remaining.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/gu)
 if(years?.length!==2||Number(years[0])!==start||Number(years[1])!==end)return
 return {start,end,remaining}
}
