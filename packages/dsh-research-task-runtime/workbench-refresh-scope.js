export const fixedPeriod=/(?:^|[^\d])(?:19|20)\d{2}\s*(?:[-/.年]\d{1,2}|年|[Q季][1-4]|\d{4}(?!\d))|(?:固定|指定)(?:的)?(?:日期|区间|窗口|时点)|回测|复盘|历史快照|历史报告|(?:年报|季报|财务报告|研报|研究报告)(?!更新|监控)|\b(?:backtest|as of \d|historical snapshot|fixed (?:date|period))\b/iu
const staticOnly=/(?:只|仅)(?:要|用|需|使用|保留|显示|提供)?(?:一份|本次)?(?:静态|快照|已取得的资料|附件)|(?:禁止|不要|不许|不得|无需|不用)联网|(?:不|不要|无需|禁止|不用|不需要)(?:建立|启用)?(?:刷新绑定|刷新|更新)|\b(?:static only|snapshot only|offline only|do not refresh)\b/iu
export const scopeText=value=>typeof value==='string'?value.replace(/```[\s\S]*?```/gu,'').replace(/^\s*>.*$/gmu,''):''
const ongoing=/(?:实时|盯盘|盯(?:着|住)|监控|监测|跟踪|追踪|滚动|持续(?:查看|看|关注|观察|更新)|一直(?:看|关注)|(?:每(?:天|日|周|月)|日常|平时)(?:都)?(?:要)?(?:查看|看|关注|打开)|自动(?:刷新|更新)|定时更新|每\s*\d*\s*(?:分钟|小时|日|天|周|月)(?:自动)?(?:更新|刷新)|\b(?:live|monitor(?:ing)?|track(?:ing)?|rolling|daily watch|auto[- ]?refresh)\b)/iu
const watch=/(?:^|工作台|看板|帮我|日常|持续|需要|我想|请|用来|给我)(?:上|里|来|帮我)?\s*盯(?!一下|一眼|一会|一次|几分钟|不|了)(?=\s*[\p{L}\d])/u
const current=/(?:现价|当前|最新|现在|行情|当日|盘中|\b(?:current|latest|quotes?)\b)/iu
const stopped=/(?:不|不要|不用|不需要|禁止|无需|请勿|不必|关闭|取消|停止)(?:再|做|开启|使用|启用)?\s*(?:实时|盯|追踪|跟踪|(?:持续|自动|定时|周期|滚动)(?:刷新|更新)|监控|联网)|\b(?:offline|don't monitor|no live updates)\b/iu
const frozen=/(?:只|仅)(?:要|需要|保留|看|查看)?(?:一次|当时|[^\n，。；]{0,8}快照)|(?:定格|冻结|静态快照|固定快照|回顾|回看|固定复盘)|\b(?:historical review|one[- ]off|frozen snapshot)\b/iu
const parts=text=>text.split(/[，,。；;\n]|(?:另外|再放|另一块|同时|另做|但(?:是)?|而是)/u)
const offline=/(?:禁止|不要|不许|不得|无需|不用|不允许|不)联网|仅(?:基于|使用|用)附件|\b(?:offline|no network)\b/iu
const boardWide=/(?:整个|全部|所有|每张|整(?:台|个看板)|全局|整组)|\b(?:all panels|entire dashboard|whole board)\b/iu
const closed=text=>fixedPeriod.test(text)||frozen.test(text)

// Scope time per card, before verifying the actual tool, identity and query.
// An authored live clause on another panel cannot reopen a dated query, and
// neither a generated card title nor a product default can override a ban.
export function panelTimeScope(original,local) {
 const request=scopeText(original), panel=scopeText(local)
 if(!request || offline.test(request) || staticOnly.test(panel)||closed(panel)||stopped.test(panel))return 'fixed'
 const clauses=parts(request)
 const denies=s=>staticOnly.test(s)||stopped.test(s)||
   /(?:只|仅)(?:需|需要|要)?(?:看|查看|取|读|查|获取|查询)?一次(?![性]|[以之]后)|仅此一次/u.test(s)
 // Scope a negative to a historical clause only if the user explicitly gave
 // both periods. A bare ban or board-wide prohibition remains authoritative.
 if(clauses.some(s=>denies(s)&&(boardWide.test(s)||!fixedPeriod.test(s)&&!/历史|复盘|回顾|回看/u.test(s))))return 'fixed'
 const tracks=clauses.some(s=>!closed(s)&&!denies(s)&&(ongoing.test(s)||watch.test(s)))
 if(closed(request)){
  if(!tracks||!(current.test(panel)||ongoing.test(panel)))return 'fixed'
  return 'tracking'
 }
 return tracks?'tracking':'unspecified'
}
