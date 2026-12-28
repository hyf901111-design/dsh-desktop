// Cumulative shares are defined only over the displayed, comparable
// counts. The underlying rows remain in source order. Never add prices,
// rates, snapshots of the same series or a total to its own components.
export function countCoverage(d,goal=''){
 if(!d||d.ticks.length!==1||d.ticks[0]!==''||d.series.length<2||d.series.length>32||
    d.alreadyDifferenced||d.clock||d.record?.eventTime!==undefined||
    !/^(?:|次|个|件|笔|条|份|篇|项)$/u.test(d.unit)||
    !/(?:下载[量数]|次数|件数|交易数|笔数|条数|篇数|引用数|论文数|文章数|开放项(?:（含 PR）)?|Stars?|Forks?|downloads?)$/iu.test(d.name)||
    /累计|平均|人均|每[万人笔]|增长|新增率|变[动化]|涨跌|估[算计]|差[额值距]|[%％]|[÷/]/u.test(d.name))return
 const ranked=d.series.map(({name,values},i)=>({name,i,n:values[0]}))
 if(ranked.some(r=>!Number.isSafeInteger(r.n)||r.n<0||
    /^(?:合计|小计|总计|全部|总数|汇总|全体|平均|所有|总和|total|subtotal|all)(?:$|[\s:：\-（(]|下载|项目|包|仓库)/iu.test(r.name.trim())))return
 const total=ranked.reduce((s,r)=>s+r.n,0)
 if(!Number.isSafeInteger(total)||!total)return
 ranked.sort((a,b)=>b.n-a.n)
 let past=0
 for(const row of ranked){
  past+=row.n
  row.sum=past
 }
 const match=/^(>?)([1-9]\d?|100)%$/u.exec(goal)
 let cutoff
 if(match){
  const target=BigInt(match[2])*BigInt(total)
  cutoff=ranked.findIndex(r=>match[1]?BigInt(r.sum)*100n>target:BigInt(r.sum)*100n>=target)+1
 }else if(/^(?:[1-9]|[12]\d|3[0-2])$/u.test(goal)){
  cutoff=Number(goal)
 }
 return {total,ranked,cutoff:cutoff>0&&cutoff<=ranked.length?cutoff:undefined}
}
