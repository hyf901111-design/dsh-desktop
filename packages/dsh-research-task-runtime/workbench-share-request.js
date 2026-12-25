// Only turn a request for shares of the named group into a cumulative
// comparison. A filter on an individual item or a market-share estimate
// has a different denominator.
export function countShareRequest(raw){
 if(typeof raw!=='string'||raw.length>2400)return
 const text=raw.normalize('NFKC')
 // A coverage target belongs to the combined selection. A threshold
 // applied separately to each row cannot be used as that target.
 const level=/(?:[一二三四五六七八九十\d]成|%)/u
 const group=/(?:累[计加]|合计|合起来|加(?:起来|在一起)|凑(?:到|出|足|够)|占到(?:总|总体|这组|这些|全部|整体)|至少(?:要|取|选)?几[个项名]).{0,12}(?:[一二三四五六七八九十\d]成|%)/u.test(text)
 if(level.test(text)&&/(?:单[项个家只]|每(?:一)?[个项家只]|各自|逐[项个])[^，,。；;？！\n]{0,12}(?:占|达到|达标|超过|高于|低于|不少于|至少|[<>])[^，,。；;？！\n]{0,9}(?:[一二三四五六七八九十\d]成|%)/u.test(text))return
 if(!group&&!/(?:占(?:比|几成|多少|了?总|了?这)|累计.{0,6}(?:贡献|比例|达到|覆盖|超过)|集中度|帕累托|(?:覆盖|贡献|凑够|达到|超过).{0,7}(?:[一二三四五六七八九十\d]成|%)|pareto|cumulative share)/iu.test(text)||
    /(?:不看|跳过|不要|不必|不用|不需要|别[用算看]|忽略|无需).{0,7}(?:占比|累计|累加|集中度|帕累托)|市场份额|全市场|全站|行业占比|占市场|市场占有|独立用户占|(?:小于|不超过|至多|最多|低于|少于).{0,10}[%成]|(?:各自|单项|每项|每个).{0,6}占比.{0,3}(?:高于|低于|超过|大于)|HHI|赫芬达尔/iu.test(text))return
 const digits='〇一二三四五六七八九十'
 const number=s=>/^\d+$/u.test(s)?Number(s):s==='两'?2:digits.indexOf(s)
 const levels=[...text.matchAll(/(?<![\d.+-])([1-9]\d?|100)\s*%|([一二三四五六七八九十\d])成(?![功交本长绩立果])/gu)]
 const top=[...text.matchAll(/(?:前|top\s*)([一二两三四五六七八九十]|[1-9]\d?)(?![\d年月日天.])/giu)]
 if(levels.length>1||top.length>1||/[\d.]\.\d+\s*%/u.test(text))return
 const hit=levels[0]
 if(hit){
  const n=hit[1]?Number(hit[1]):number(hit[2])*10
  const strict=/(?:超过|超出|大于|高于|多于|>)\s*(?:[^\s，,。;；]{0,6}的)?\s*$/u.test(text.slice(0,hit.index))
  if(n<1||n>100||strict&&n===100)return
  return 'share: '+(strict?'>':'')+n+'%'
 }
 if(top.length){
  const n=number(top[0][1])
  if(n>0&&n<=32)return 'share: '+n
 }
 return 'share'
}
