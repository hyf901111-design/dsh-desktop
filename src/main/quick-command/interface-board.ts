import { namedMeasures,readLastGroup,groupQuestion,spokenSizeCandidate } from './scene-measure'
import { samePixels } from './pixel-unit-review'
import type { Interpret } from './interface-choice'
import { clarifySelectedTitle, resolveCanvas } from './canvas-address'
import { cornerTitlePhrase,boardRename,boardFieldCheck,boardRanking,projectRank,receiptQuestion,boundedTitle,groupUndo } from './interface-board-scope'
import { matchSize, sizeRelation } from './interface-board-relation'
import { BoardHistory, pointedCard, compareCards, comparesCards } from './interface-board-history'
import { latestBoardField, protectedBoardUndo, singleBoardUndo } from './recent-edit'
import { boardRange, possibleCorner, readAddress } from './interface-board-range'
import { boardRequest, cornerUndo, currentCard, geometry, namedAddress, literalSizeTarget, propertyLead, namedDimensions, orderedDimensions, pairedCurrentSize, pairedGeometry, pairedSizeNotation, sharedGeometry, selectionEcho, spatialReference, type GeometryChange } from './interface-spatial'
import { isDeepStrictEqual } from 'node:util'
import { spokenOrdinal } from '../../shared/command-navigation'
import { sameBinding, type WorkBinding } from './workspace-intent'
import { recentCardQuestion, recalledDimension, boardMeasurement, spokenBoardMeasurement, protectedInterfaceRead, implicitBoardUndo, undoBoard, undoTarget, sameLabel } from './interface-speech'
import type { InterfaceCommand } from './interface-native'
import type { WorkLease } from './workspace'

import type { CanvasBounds as Bounds, CanvasInspection as Board, CanvasNodeSummary as Card } from '../../../packages/dsh-research-task-runtime/canvas-actions.js'
export type BoardEdit =
  | { op:'arrange' }
  | { op:'undo';id?:string;batch?:{field:'width'|'height';count:number} }
  | { op:'dimensions'; changes:GeometryChange[];selection?:string[];reference?:{id:string;selected:boolean} }
  | { op:'update'; id:string; selection?:string[]; fields:{title?:string; width?:number; height?:number} }

const board=/看板|画布|画板|卡片|组件|卡块|张卡(?!号|券|余额)|(?<!信用|银行|会员|储值|储蓄|借记|购物|公交|身份)卡(?=的?(?:宽|高|尺寸|大小|标题|名字|名称|位置|有没有重叠|有没有遮挡))/u
const action=/改|调|换|设(?:[为成置]|(?=[1-9一二两三四五六七八九十]))|变成|命名|改名|整理|排版|排一下|重新排|撤[销消回]|还原/u
const asking=/核对|核查|确认|看下|哪里|哪[个张几些一]|几个|几[张块条]|多少|多大|多高|多宽|是啥|什么|叫啥|标题|名称|读|念|报[出一给]|选中|重叠|遮挡|能编辑|锁定|只读|尺寸|位置|有没|列出|看看|检查|查[一查下]|[?？吗呢]/u
const cannot='请说清要操作的卡片和字段，未更改看板'
const unique='没有唯一对应的卡片，请指定完整标题、序号或选中一张'
const actual='画布已变化，请重新指定组件'

// Only consulted after binding the active research workspace. An explicit
// property can supply the missing object type. The address must still
// identify one current card in both readings before any write.
function directProperty(text:string) {
  if(text.length>154||/表格|单元格|工作表|演示|幻灯片|文稿|笔记|文档|文件|窗口|PPT|网页|屏幕|侧边栏|草稿/iu.test(text))return false
  if(spokenSizeCandidate(text))return true
  return /^(?:请你?|麻烦你?|帮我|先|给我|再){0,4}(?:把|将).{2,50}的(?:主?标题|名字|名称|(?:高度|宽度)(?:都|一起|统一|全部)?)(?:改|更改|调整?|换|设(?:置)?|修改)(?:成|到|为).+/u.test(text)||
    /^(?:结合|就|针对|对|以)?(?:当前|现在|刚才|我|已|被|手动){0,4}(?:选中|选|圈选)的(?:那个|这个|这张|那张)?(?:为准)?(?:把|将)?(?:主?标题|名称|名字|高度|宽度)/u.test(text)
}

// Only a complete literal title on the active board can supply the
// omitted role. The regular field validator still owns the new value.
function implicitTitle(raw:string){
  const match=/^(?:麻烦你?|请你?|帮我|给我|再|先){0,4}(?:把|将)[“「《"]?([\p{L}\p{N}]{2,26})[”」》"]?(?:改成|改为|改名为|更名为)(.{2,92})$/u.exec(raw)
  if(!match||/会话|列表|页签|选项|窗口|主题|面板|侧[边栏屏]|工作区|文件|表格|标题|名字|名称|开关|状态|幻灯片|应用|演示|模板|筛选|排序|知识库|文件夹|文档|笔记|PPT|工作表|浏览器|高度|宽度|尺寸|选中|选的|草稿|^第|[左右][上下]|组件|卡片/iu.test(match[1]!))return
  return {name:match[1]!,value:match[2]!}
}

function namedMeasurement(raw:string) {
  // A recent demonstrative binds to the receipt, never to a card whose
  // title happens to sound like "那两张". A quoted name stays literal.
  if(receiptQuestion(raw))return
  const text=raw.replace(/(?:、)?(?:的)?(?:这张|那个)?(?:卡片|组件|卡块)(?:当前|现在|目前)?(?=的?(?:宽度|高度|尺寸|宽高|大小))/u,'')
  const m=/^(?:麻烦你?|帮我|给我|请你?|看看|核对(?:一下)?|确认(?:一下)?|看下|读一下|报一下|查一下){0,4}((?:刚才|刚刚|刚|上次)(?:调整?|改|改动|修改)(?:过|好|完)?的)?[“「《"]?([^“”《》「」"？?。]{2,52}?)[”」》"]?的?(宽度|高度|宽高|尺寸|大小)(?:现在|目前|看起来|感觉|到底)?(?:有)?(是多少|多少|多大|多高|多宽|合适|合适不|合不合适|合理|行不行|怎么样|有没有重叠|会不会重叠)(?:吗|不|呢|啊|呀|吧)?[?？!！]*$/u.exec(text)
  if(!m||/看板|卡片|组件|选中|选的|圈选|第[一二两三四五六七八九十0-9]|[左右][上下]|[全部所有每]张|文件|标题|窗口|页面|屏幕|笔记|演示|文档|幻灯片|表格|图像/u.test(m[2]!))return
  return {name:m[2]!,recent:m[1]??'',field:m[3]!,check:/合适|合理|行不行|怎么样|重叠/u.test(m[4]!)}
}

// Property names are shared between applications. These two abbreviated
// subjects are resolved only on an active research board and only against
// its current selection or a confirmed receipt for the same revision.
function selectedProperty(text:string){
  return /^(?:请你?|帮我|替我|先|就|直接|把|将|查下|查一下|看[看下]|看一下|读一下|告诉我|确认|核对|给我){0,6}(?:我|刚才|当前|现在|已|被){0,4}(?:选中|圈选)(?:项|向|的|那个|这张|那张|这个|组件|卡片|实际){0,6}(?:宽度?|高度?|尺寸|大小|标题|名字|名称)/u.test(text)
}
function recentProperty(text:string) {
  const q=/^(?:请你?|先|帮我|替我|确认(?:一下|下)?|核对(?:一下|下)?|看[看下]|看一下|查(?:一下|下)?|我){0,6}(?:刚才|刚刚|上次|上一步)(?:改|调|调整|修改|变更)(?:过|好|完)?的(?:那|这个)?(宽度?|高度?|尺寸|标题|名称|名字)(?:现在|有没(?:有)?|已[经]?|是否|还)?(?:生效|改好|改了|改对|成功|变了|是多少|叫什么|是什么|变成什么|怎么样)(?:了|没|吗|呀|啊|呢|吧|呗|[？?]){0,4}$/u.exec(text)
  return q?.[1]&&(/^宽/u.test(q[1])?'width':/^高/u.test(q[1])?'height':q[1]==='尺寸'?'size':'title')
}

export function boardCandidate(raw:string) {
  const text=raw.replace(/[\s，,。]+/gu,'')
  if(spokenBoardMeasurement(raw)||groupQuestion(raw)||boardRename(raw)||sizeRelation(raw)||boardRanking(text)||boardFieldCheck(text)||receiptQuestion(text)||recentCardQuestion(text)||namedMeasurement(text)||undoBoard(text)||implicitTitle(text)||comparesCards(text)||recentProperty(text)||selectedProperty(text))return true
  return (board.test(text)||directProperty(text)||spatialReference(text)||!!possibleCorner(text)||/^(?:请|帮我|给我|麻烦|把)*(?:选中|选的|被选中|当前选中)(?:的|这)[个张块]/u.test(text))&&
    !/侧[边栏屏]|侧面板|会话列表|定时任务|插件|知识库|浏览器|切换到|进入|新建|创建|打开看板|回到/u.test(text)&&
    (asking.test(text)||action.test(text)||!!frontedAssignment(raw)||spatialReference(text)&&/没错|正确|对吗|确认|核实|宽高/u.test(text)||!!boardMeasurement(text)||!!undoTarget(text))
}

async function inspect(lease:WorkLease):Promise<Board>{
  const value=await lease.invoke('canvas.inspect',{})
  if(!value.revision||!Array.isArray(value.nodes)||!Array.isArray(value.operations)||
    value.total!==value.nodes.length||value.nodes.length>1000||!Array.isArray(value.selectedIds))throw Error(actual)
  const seen=new Set<string>()
  for(const node of value.nodes){
    const box=node?.bounds
    if(!node?.id||typeof node.id!=='string'||seen.has(node.id)||!box||
      ![box.x,box.y,box.width,box.height].every(Number.isFinite)||box.width<=0||box.height<=0)throw Error(actual)
    seen.add(node.id)
  }
  // Do not sort the document's own array. Visual order is independent of
  // insertion order, including files mixed with generated cards.
  const nodes=[...value.nodes].sort((a,b)=>a.bounds.y-b.bounds.y||a.bounds.x-b.bounds.x)
  return {...value,nodes} as Board
}
const label=(n:Card)=>typeof n.title==='string'&&n.title.trim()?n.title.replace(/\s+/gu,' ').trim().slice(0,90):'未命名组件'
const sameOrigin=(a:Card,b:Card)=>a.bounds.x===b.bounds.x&&a.bounds.y===b.bounds.y
const position=/(倒数第?|第)([1-9]\d?|[一二两三四五六七八九十]{1,3})(?:个|块|张|项)/u
const corner=/([左右])([上下])(?:方|角|边)?/u
const extreme=/最([上下左右宽高窄矮])(?:方|面|边|侧|头)?/u
const chosen=/选中|选的|圈选/u
const normal=(v:string)=>v.normalize('NFKC').replace(/\s+/gu,'').toLocaleLowerCase()
function reference(s:string) {
  return s.replace(/^(?:(?:请你?|麻烦你?|帮我|给我|替我|一下|再|先|你|把|将|给|看下|看看|查一下|告诉我|读出|念下|念一遍|报一下|报出|在|当前|现在|这[个张]|的|从|[，,])|(?:研究)?(?:看板|画布|画板)(?:上|里|中|内)?)+/u,'')
    .replace(/(?:[的那这张个块]|[那这]一|组件|卡片|卡块|上面|(?<![左右最])上)+$/u,'')
}
// Accept a pause after the role only when both utterances contain
// one complete absolute assignment. A bare “选中那张” could be a
// request to change the selection, so it cannot authorize an edit.
function pausedSelection(view:Board,a:string,b:string) {
  const parse=(s:string)=>{
    const m=/^((现在|当前)(已)?选中(的)?([这那](?:一|1)?[张块个])(卡片?|组件)的?)[，,]?([宽高])度?(给我|帮我)?(弄成|改[成为]|调(?:整)?[到成]|设(?:置)?[为成])([1-9]\d{1,3}|[一二两三四五六七八九十百千零]{2,8})(个?像素|px)?(?:吧|呗)?[。！!]?$/iu.exec(s)
    if(!m)return
    const [,head,when,already,possessive,pointer,role,axis,request,verb,number,unit]=m
    if(!already&&!possessive&&!request)throw Error(unique)
    const reference=[when,pointer!.replace('1','一'),role==='卡'?'卡片':role,axis,verb]
    return {head:head!,reference,value:axis+'度改成'+number+(unit??'')}
  }
  const x=parse(a),y=parse(b)
  if(!x&&!y)return
  if(!x||!y||!isDeepStrictEqual(x.reference,y.reference))throw Error(unique)
  const aliases=[x,y].flatMap(({head})=>[head,head+'的',head.replace('选中','选中的'),head.replace('卡片','卡')])
  if(view.nodes.some(n=>{
    const title=n.title&&normal(n.title)
    return title&&(title==='卡'||aliases.some(label=>title.length>1&&label.includes(title)))
  }))throw Error(unique)
  const prefix='把当前卡片的'
  if(!currentCard(view,prefix))throw Error(unique)
  // Keep distinct numbers and units for the final comparison.
  return [prefix+x.value,prefix+y.value] as const
}

// An explicit axis after a quantity ("设成 300 像素宽") belongs
// to this one card. Never repair a missing axis, alter a numeric unit,
// or take a bare "300 宽" as a complete two-dimensional assignment.
function pairedSizeTail(view: Board, a: string, b: string) {
  const read=(raw:string)=>{
    if(raw.length>82||/[\r\n?？]|[0-9０-９][\s,，。]+[0-9０-９]/u.test(raw))return
    const words=raw.normalize('NFKC').replace(/ /gu,'').replace(/[。!]$/u,'')
    const phrase=/^((?:当前|现在的?这(?:一?[张块个])?|这(?:一?[张块个])?|[左右][上下](?:角|方)?的?[那这]?(?:一?[张个块])?)(?:卡片|组件))(?:,?((?:太|有点)([窄宽矮高])了?))?,?((?:现在就|马上|直接|赶紧)?(?:帮我|给我|请你|替我)?)(?:设(?:置)?|调(?:整)?|改)[成为到]([1-9]\d{1,3})(个?像素|px)?(?:,?(那么|这么))?([宽高])(?:吧|呗)?$/iu.exec(words)
    if(!phrase||(!phrase[6]&&!phrase[7]))return
    if(phrase[3]&&(/[宽窄]/u.test(phrase[3])!==(phrase[8]==='宽')))return
    const corner=/^([左右][上下])/u.exec(phrase[1]!)?.[0]
    return {words,corner,request:phrase[0].replace(/,/gu,'').replace(/^这(?:个)?(?=卡片|组件)/u,'这'),
      number:phrase[5]!,attr:phrase[8]!,unit:phrase[6]??''}
  }
  const x=read(a),y=read(b)
  if(!x&&!y)return
  if(!x||!y||x.request!==y.request)throw Error(unique)
  // If the apparent reference is also a title, leave every card intact.
  if(view.nodes.some(n=>{
    const name=n.title?.normalize('NFKC').replace(/[\s,。]/gu,'')
    return name&&name.length>=2&&[x,y].some(w=>w.words.replace(/,/gu,'').includes(name))
  }))throw Error(unique)
  if(!x.corner&&!currentCard(view,'把当前卡片的'))throw Error(unique)
  const result='把'+(x.corner??'当前')+'卡片的'+x.attr+'度改成'+x.number+x.unit
  return [result,result] as const
}

// Short 卡 is also used for payment cards. Require a live canvas,
// explicit 现在/当前 + 这 + possessive and the same edited property
// on both readings. Keep both values for the normal edit comparison.
function pairedCurrentAddress(view:Board,a:string,b:string){
  if(Math.max(a.length,b.length)>128||/[\r\n？?]/u.test(a+b))return
  const paused=pairedSizeTail(view,a,b)??pausedSelection(view,a,b)
  if(paused)return paused
  const short=/^((?:请你?|麻烦你?|给我|帮我|替我|快点?|赶紧|先){0,3}[把将](现在|当前)这(?:[一1]?([张个块]))?(卡片?)的)((?:主?标题|名称|名字|宽度?|高度?)(?:直接|给我|帮我)?(?:改|换|设置?|调[整]?)(?:成|为|到|至))/u
  const greeting=/^(小?助手|搭档)[，,。]?(?=[把将])/u
  const first=greeting.exec(a),second=greeting.exec(b)
  const x=short.exec(a.slice(first?.[0].length??0)),y=short.exec(b.slice(second?.[0].length??0))
  let heads:string[],phrases:string[]
  if(x?.[4]==='卡'||y?.[4]==='卡'){
    if(!x||!y||x[2]!==y[2]||x[3]&&y[3]&&x[3]!==y[3]||x[5]!==y[5])throw Error(unique)
    if(first?.[1]!==second?.[1])throw Error(unique)
    heads=[(first?.[0]??'')+x[1]!, (second?.[0]??'')+y[1]!]
    phrases=[(first?.[0]??'')+x[0], (second?.[0]??'')+y[0]]
    // Resolve both spellings against the same live board before
    // canonicalizing them. A title matching either form must win a veto.
    for(const h of heads)if(!candidates(view,h.replace(greeting,''),true).selection)throw Error(unique)
  }else{
    // 来把 and 来吧 can meet at the pause before the noun. Keep
    // the explicit imperative on one reading and all quantities on both.
    const lead=/^((来[，,]?把|来吧[，,])当前卡片的)(?=[宽高]度?(?:直接)?改[成为到])/u
    const left=lead.exec(a),right=lead.exec(b)
    if(!left||!right||(!left[2]!.includes('把')&&!right[2]!.includes('把')))return
    heads=[left[1]!,right[1]!]
    phrases=heads
  }
  const aliases=phrases.flatMap(h=>[h,h.replace(/[，,。]/gu,'').replace('1','一')])
  if(view.nodes.some(n=>{
    const title=n.title?.normalize('NFKC').replace(/[\s,。]/gu,'')
    return title&&title.length>=2&&aliases.some(v=>v.includes(title))
  }))throw Error(unique)
  const prefix='把当前卡片的'
  if(!currentCard(view,prefix))throw Error(unique)
  return [prefix+a.slice(heads[0]!.length),prefix+b.slice(heads[1]!.length)] as const
}

// In “我现在选的卡片” the possessive is part of the reference. A
// generic title lookup would strip it and could rename a card called
// “我现在选”. Resolve the full role before either name lookup, keeping
// the property, proposed value and any question intact in each reading.
function pairedSelectionProperty(view: Board, a: string, b: string) {
  const role = /^(?:请你?|麻烦你?|帮我|替我|给我|就|先|你){0,3}(?:把|将)?((?:我(?:现在|当前|目前|正(?:在)?)?|(?:现在|当前|目前)我|(?<=[把将])(?:现在|当前|目前))选(中)?的(?:[这那][一1]?[张块个])?(?:卡片|组件|卡块))的?[，,]?(?=(?:主?标题|名称|名字|[宽高]度?)(?:给我|帮我|直接)?(?:改|更改|换|替换|调|设|变|修改))/u
  const left = role.exec(a), right = role.exec(b)
  if ((!left || left[2]) && (!right || right[2])) return
  const key = (s:string) => s.replace('选中的','选的').replace('1','一')
  if (!left || !right || key(left[1]!) !== key(right[1]!) || view.selectedIds.length !== 1) throw Error(unique)
  const aliases = [left[0],right[0]].flatMap(s => [s,key(s)])
  if (view.nodes.some(n => {
    const title = n.title && normal(n.title).replace(/[，,。]/gu,'')
    return title && title.length >= 2 && aliases.some(s => s.includes(title)||s.includes(key(title)))
  })) throw Error(unique)
  const address = '把选中的这张卡片的'
  return [address + a.slice(left[0].length), address + b.slice(right[0].length)] as const
}

// A short, fixed introduction can sound like a longer name (名叫 / 名教).
// Reconcile only that prefix. The entire literal title, role, property,
// value and unit must agree, including any punctuation inside them.
const namedEdit = /^([把将]名[叫为])(\p{Script=Han}{2,24})的(?:卡片|组件)的?(?:[宽高]度?(?:改|调整?|设置?)(?:为|成|到)[1-9]\d{1,3}像素|(?:标题|名字|名称)(?:改成|改为|换成)\p{Script=Han}{2,24})$/u
function pairedIntroduction(view:Board, a:string, b:string) {
  if(a.length>80||b.length>80||a.slice(0,3)===b.slice(0,3))return
  const x=a.replace(/[。！!]$/u,''), y=b.replace(/[。！!]$/u,'')
  if(x.slice(3)!==y.slice(3))return
  const hit=namedEdit.exec(x)??namedEdit.exec(y)
  if(!hit||!sameLabel(x.slice(0,3),y.slice(0,3)))return
  const name=hit[2]!
  const exact=view.nodes.filter(n=>n.title===name)
  if(exact.length!==1)throw Error(unique)
  for(const node of view.nodes){
    if(!node.title||node===exact[0])continue
    const label=normal(node.title).replace(/[.。,]/gu,'')
    if(label.includes(name)&&(x.includes(label)||y.includes(label)))throw Error(unique)
  }
  return [hit[0],hit[0]] as const
}
// A full stop can split a spatial address syllable by syllable. One
// reading must have an intact address and an unambiguous greeting.
// Keep both literal measurements, including order and units. The caller
// has already rejected punctuation inside a number.
function splitCornerSize(view: Board, a: string, b: string, x: string, y: string) {
  if (!a.slice(0,-1).includes('。') && !b.slice(0,-1).includes('。') &&
      !x.startsWith('黑') && !y.startsWith('黑')) return
  const greeting = (s:string) => s.replace(/^黑/u,'嘿')
  if (greeting(x)!==greeting(y)) return
  const corner = /^((?:嘿|黑|哎|喂|嗯)(?:请你?|赶紧|马上|帮我|快点?)?[把将][左右][上下](?:角|方|边)?的?[这那]?(?:[一1]?[张个块])?(?:卡片|组件)的?)([宽高])度?(?:改|设置?|调整?)[成为到][1-9]\d{1,3}(?:像素|px)?([宽高])度?(?:改|设置?|调整?)[成为到][1-9]\d{1,3}(?:像素|px)?(?:吧|呗)?$/u
  const left = corner.exec(x), right = corner.exec(y)
  if (!left || !right || left[2]===left[3]) return
  const clear = (s:string) => !s.trimStart().startsWith('黑') && !s.trimEnd().replace(/[。！!]$/u,'').includes('。')
  if (!clear(a) && !clear(b)) throw Error(unique)
  const addresses = [left[1]!,right[1]!]
  if (view.nodes.some(node=>{
    const title = node.title && normal(node.title).replace(/[.。,]/gu,'')
    return title && title.length>=2 && addresses.some(h=>h.includes(title))
  })) throw Error(unique)
  return [greeting(x),greeting(y)] as const
}

// A recognizer may segment a title into short sentences. Only reconcile
// an explicit, single dimension request against a literal second address.
// Keep each measurement intact for the ordinary two-plan comparison.
function pairedSizeAddress(view: Board, a: string, b: string) {
  // Both readers must supply the full address, all digits and units.
  // A stop in the address can be checked below, a stop in a numeric
  // token or an extra action can never be removed by this comparison.
  if(a.length<=128&&b.length<=128&&!/[\r\n]|[0-9０-９][\s，,。]+[0-9０-９]/u.test(a+';'+b)){
    const compact=(s:string)=>s.replace(/[\s，,。]/gu,'').replace(/[!！]$/u,'')
    const x=compact(a),y=compact(b)
    const paired = splitCornerSize(view,a,b,x,y)
    if (paired) return paired
    const particle=/(?:宽|高)度?(?:改|设置?|调整?)(?:为|成|到)[1-9]\d{1,3}像素呗$/u
    if(particle.test(x)&&y===x.slice(0,-1)+'北')b=b.replace(/北(?=[。！!\s]*$)/u,'呗')
    if(particle.test(y)&&x===y.slice(0,-1)+'北')a=a.replace(/北(?=[。！!\s]*$)/u,'呗')
    // An initial 把 may be rendered as 法. Require a named card
    // and a complete absolute assignment on each axis. Do not repair
    // either name, and reject any competing interpretation of the title.
    if(x.startsWith('法名')!==y.startsWith('法名')){
      const [clear,noisy]=x.startsWith('法名')?[b,a]:[a,b]
      const target=/^把名[为叫](\p{Script=Han}{2,24})的(?:卡片|组件)的?([宽高])度?(?:设置?|改)(?:为|成|到)[1-9]\d{1,3}(?:像素)?[，,]?([宽高])度?(?:设置?|改)(?:为|成|到)[1-9]\d{1,3}(?:像素)?[。！!]?$/u.exec(clear)
      if(target&&target[2]!==target[3]&&/^法名/u.test(noisy)&&
         noisy.replace(/[，,]/gu,'').replace(/[。！!]$/u,'').slice(1)===compact(clear).slice(1)){
        const name=target[1]!
        const exact=view.nodes.filter(n=>n.title===name)
        const text=compact(noisy)
        if(exact.length!==1||view.nodes.some(n=>n.title&&n.title!==name&&
           [text,compact(clear)].some(s=>s.includes(normal(n.title!))&&normal(n.title!).includes(name))))throw Error(unique)
        return [clear,clear] as const
      }
    }
  }
  const subject = (s: string) =>
    /^(.{2,102}?(?:卡[。，,]?片|组[。，,]?件|卡[。，,]?块)(?:[。，,]?的)?[。，,]?)[宽高]度?(?:改|设置?|调整?)(?:为|成|到)[1-9一二两三四五六七八九十百][\d一二两三四五六七八九十百千零]{0,9}(?:像素|px)?(?:吧|呀|呗|就好|就行)?[。！!]?$/iu.exec(s)?.[1]
  const left = subject(a), right = subject(b)
  if (!left || !right) return
  const fold = (s: string) => s.replace(/[。，,]/gu, '')
  // An immediate follow-up may start with a sequence word. Remove
  // only that word, on both paths, before resolving a complete object.
  // A real card title at any of those boundaries makes this ambiguous.
  const next = /^(接下来|接着|然后|下一步|麻烦一下|来吧|我想好了)[，,。]?((?:请你?|帮我|替我|给我|麻烦你?){0,3}[把将](?:当前(?:这一?[张个块])?|[左右][上下]角?(?:[那这]一?张)?)(?:卡片|组件)的?)$/u
  const one = next.exec(left), two = next.exec(right)
  if (one && two) {
    const address = fold(left)
    if (address !== fold(right) || one[2] !== two[2]) throw Error(unique)
    for (const node of view.nodes) {
      const title = node.title && normal(node.title).replace(/[.。,]/gu,'')
      if (title && address.includes(title)) throw Error(unique)
    }
    return [one[2]! + a.slice(left.length), two[2]! + b.slice(right.length)] as const
  }
  // In "麻烦一下，把当前卡片…" a pause can fall between the role
  // and its noun. Require an unbroken witness, including the courtesy
  // phrase when present. The selection is checked again on apply.
  const literal = [left,right].find(s => s === fold(s) && !s.startsWith('麻烦以下'))
  if (literal && /当前|现在/u.test(literal) && (left !== right || literal.startsWith('麻烦一下'))) {
    const same = (s: string) => fold(s).replace(/^麻烦以下/u, '麻烦一下') === literal
    // A filler can be immediately adjacent to the object marker. Keep
    // it during the address and title checks. Remove it only after the
    // other reading agrees, without touching either numeric expression.
    const role = same(left) && same(right) && spokenProperty(view,literal.replace(/^麻烦一下/u, ''))
    if (role && currentCard(view, role)) {
      for (const node of view.nodes) {
        const title = node.title && normal(node.title)
        if (title) {
          const withoutStops = title.replace(/[。,.]/gu, '')
          if (withoutStops.length >= 2 && literal.includes(withoutStops)) throw Error(unique)
        }
      }
      return [role + a.slice(left.length), role + b.slice(right.length)] as const
    }
  }
  if (!/[。，,]/u.test(left + right)) return
  const [plain, noisy] = left === fold(left) ? [left, right] : [right, left]
  if (fold(noisy) !== plain || !namedAddress.test(plain)) return
  // The recognizer can also delimit the card noun as a short segment.
  // Remove one stop at either grammatical boundary only after the peer
  // supplied the entire address. No part of either number is joined.
  const scoped = noisy.replace(/[。，,]$/u,'')
    .replace(/([的张块个])[。，,](?=(?:卡片|组件)的?$)/u,'$1')
  const parts = namedAddress.exec(scoped)
  if (!parts) return
  const title = parts[2]!
  if (!/^[。，,]?\p{Script=Han}+(?:[。，,]\p{Script=Han}+){0,2}$/u.test(title)) throw Error(unique)
  const name = fold(title)
  const intro = parts[1]!, end = parts[3]! + parts[4]!
  const alternatives = [name, intro + name, name + end, intro + name + end]
  if(scoped!==noisy)alternatives.push(name+parts[3]!,intro+name+parts[3]!,plain)
  for (const node of view.nodes) {
    if (!node.title) continue
    const literal = normal(node.title)
    if (literal !== name && alternatives.includes(literal.replace(/[.。,]/gu, ''))) throw Error(unique)
  }
  return [plain + a.slice(left.length), plain + b.slice(right.length)] as const
}

function namedCard(view:Board, address:string) {
  const named = namedAddress.exec(address)
  if (!named) return
  const intro = named[1]!, title = named[2]!, suffix = named[3]! + named[4]!
  const quoted = /^(?:“(.+)”|「(.+)」|《(.+)》|"(.+)")$/u.exec(title)?.slice(1).find(Boolean)
  const name = normal(quoted ?? title)
  const aliases = [intro + title, title + suffix, intro + title + suffix].map(normal)
  if (!quoted && view.nodes.some(n=>n.title && aliases.includes(normal(n.title)))) throw Error(unique)
  const matches = view.nodes.filter(n=>n.title && normal(n.title)===name)
  if (matches.length!==1) throw Error(unique)
  return matches[0]!
}
function literalSizeCard(view: Board, address: string) {
  const explicit = namedCard(view,address)
  if (explicit) return explicit
  const subject = literalSizeTarget(address)
  if (!subject) return
  const name = subject[2]!
  const labels = [name, name + subject[3]!.slice(0,-2), name + subject[3]!, subject[1]! + name, address].map(normal)
  const cards = view.nodes.filter(n => n.title && labels.includes(normal(n.title)))
  if (cards.length !== 1 || normal(cards[0]!.title!) !== normal(name)) throw Error(unique)
  return cards[0]
}
function candidates(view:Board,raw:string,write:boolean):{matches:Card[];selection?:string[]}{
  const named=write && namedCard(view,raw)
  if(named)return {matches:[named]}
  // A bare role suffix is legal only inside an already-bound board.
  // When a literal title ends in 卡 and the shorter address is also
  // meaningful, require an explicit role instead of choosing between them.
  if(/卡的?$/u.test(raw)){
    // Resolve the whole current-card role before stripping 现在 and
    // 这张 as fillers. The abbreviated titles are still literal names.
    const compact = write && /[把将]((?:当前|现在)的?(这(?:[一1]?[张个块])?卡))的?$/u.exec(raw)
    if (compact) {
      const labels = new Set([raw.replace(/的$/u,''),compact[0]!.replace(/的$/u,''),
        compact[1]!,compact[2]!,compact[2]!.replace(/[一1]/u,''),'卡'])
      if (view.nodes.some(n=>n.title&&labels.has(normal(n.title)))) throw Error(unique)
      const current = currentCard(view,raw.replace(/卡(的?)$/u,'卡片$1'))
      if (!current) throw Error(unique)
      return current
    }
    const subject=reference(raw)
    const short=subject.slice(0,-1)
    const exact=view.nodes.filter(n=>n.title&&normal(n.title)===normal(subject))
    if(exact.length){
      if(view.nodes.some(n=>n.title&&normal(n.title)===normal(short))||spatialReference(short)||chosen.test(short))throw Error(unique)
      return {matches:exact}
    }
    if(short.length<2||/(?:信用|银行|储值|借记|购物|会员|交通|公交|储蓄)$/u.test(short))throw Error(unique)
    raw=raw.replace(/卡的?$/u,'卡片')
  }
  const role=/^(?:请你?|麻烦你?|就|先|帮我|替我|给我|把|将|直接){0,6}(?:当前|现在|已|我|刚才|被){0,4}(?:选中|圈选)项的?$/u.test(raw)
  if(role){
    if(view.nodes.some(n=>n.title&&normal(n.title)===normal(reference(raw))))throw Error(unique)
    raw='选中的'
  }
  const selectedAddress=/^(?:结合|就|针对|对|以)?((?:当前|现在|我|已|被|刚才|手动){0,4}(?:选中|圈选|选)的)(?:这个|那个|这张|那张)?(?:为准)?(?:把|将)?$/u.exec(raw)
  // "我选的" carries the demonstrative. Stripping its final 的 makes
  // the fragment look like a name. Reject a live literal interpretation.
  if(selectedAddress&&write&&view.nodes.some(n=>n.title&&[raw,selectedAddress[1]!,reference(raw)].some(s=>normal(s)===normal(n.title!))))throw Error(unique)
  const target=selectedAddress?.[1]??reference(raw)
  const {nodes}=view
  const selected=chosen.test(target)
  const p=position.exec(raw)
  const edge=extreme.exec(target)
  const dir=corner.exec(target)
  // An address has to consume the entire target. "A 和 B", an
  // unsupported qualifier, or two competing coordinates cannot collapse
  // into an update to just one of them.
  if(selected&&/^(?:现[在有]|当前|已|我|被|刚|刚才|刚刚|正|手动)*(?:选中的?|选的|圈选的?)$/u.test(target)){
    const ids=new Set(view.selectedIds)
    if(!ids.size)throw Error('看板上没有选中的卡片')
    return {matches:nodes.filter(n=>ids.has(n.id)),selection:[...ids]}
  }
  // "选中的那张" is a reference to the selection, not a fragment of
  // a title. Only look for a named card after consuming a bare reference.
  const pointed=write&&(currentCard(view,raw)??pointedCard(view,raw))
  if(pointed)return pointed
  if(p&&target===reference(p[0])){
    const index=spokenOrdinal(p[2]!)
    const n=index&&nodes[p[1]==='第'?index-1:nodes.length-index]
    if(!n||nodes.some(v=>n!==v&&sameOrigin(v,n)))throw Error(unique)
    return {matches:[n]}
  }
  if(target==='最后'||target==='最后一'||target==='末尾'||target==='头一'){
    const n=target==='头一'?nodes[0]:nodes.at(-1)
    if(!n||nodes.some(v=>n!==v&&sameOrigin(v,n)))throw Error(unique)
    return {matches:[n]}
  }
  // A spoken title and a location are independent constraints. A
  // disagreement cannot be resolved by ignoring either one.
  if(dir&&dir.index===0&&dir[0]!==target){
    const tail=target.slice(dir[0].length).replace(/^(?:[，,。]|的|那张|这张|卡片|组件|叫做?|名为|标题是|名称是)+/u,'')
      .replace(/^[“"「《]|[”"」》]$/gu,'')
    const {matches}=candidates(view,dir[0],false)
    const exact=matches.filter(n=>tail.length>=2&&n.title&&normal(n.title)===normal(tail))
    if(exact.length===1)return {matches:exact}
    if(!/^[\p{Script=Han}A-Za-z0-9]{2,24}$/u.test(tail))throw Error(unique)
    const prefix=nodes.filter(n=>n.title&&normal(n.title).startsWith(normal(tail)))
    if(prefix.length!==1||matches.length!==1||prefix[0]!==matches[0])throw Error(unique)
    return {matches:prefix}
  }
  if(dir&&dir[0]===target||edge&&edge[0]===target){
    const at=(cards:Card[],key:string)=>{
      const axes:Record<string,keyof Bounds>={左:'x',右:'x',上:'y',下:'y',宽:'width',窄:'width',高:'height',矮:'height'}
      const axis=axes[key]!
      const values=cards.map(n=>n.bounds[axis])
      const goal=/左|上|窄|矮/u.test(key)?Math.min(...values):Math.max(...values)
      return cards.filter(n=>n.bounds[axis]===goal)
    }
    return {matches:dir?at(at(nodes,dir[2]!),dir[1]!):at(nodes,edge![1]!)}
  }
  const name=target.replace(/^(?:名字|标题|名称)?(?:叫做?|为|是|名为)/u,'').replace(/^[“"'「《]|[”"'」》]$/gu,'')
  if(name.length>=2){
    const matches=nodes.filter(n=>typeof n.title==='string'&&normal(n.title)===normal(name))
    if(matches.length)return {matches}
  }
  if(write||target)throw Error(unique)
  return {matches:nodes}
}

function overlaps(a:Bounds,b:Bounds){
  return a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height
}
// Read an edge row/column by its actual projection on the orthogonal
// axis. Irregular tiles need not have the same height or top coordinate.
// Do not merge a staircase or a tall card spanning two unrelated rows.
// This address is deliberately unavailable to plan() for mutations.
function edgeBand(nodes: Card[], text: string) {
  const pattern=/(最?(?:上|下|左|右|底|顶|靠[左右])(?:面|部|下|边|方|侧|头)?|第一|最后)(?:的)?(?:这|那)?(?:一|1)?(排|行|列)(?:的|上|里|左右|上下|那|这)*(?:([1-9一二两三四五六七八九十]{1,2})(?:张|个|块))?/gu
  const regions=[...text.matchAll(pattern)]
  if(!regions.length)return
  if(regions.length!==1||!nodes.length)throw Error(unique)
  const [,where,role,number]=regions[0]!
  const row=role!=='列'
  if((row?/[左右]/u:/[上下底顶]/u).test(where!))throw Error(unique)
  const start=(n:Card)=>row?n.bounds.y:n.bounds.x
  const length=(n:Card)=>row?n.bounds.height:n.bounds.width
  const end=(n:Card)=>start(n)+length(n)
  const facingEnd=/(?:最后|下|底|右)/u.test(where!)
  const edge=(n:Card)=>facingEnd?-end(n):start(n)
  const seed=nodes.reduce((a,b)=>edge(a)<=edge(b)?a:b)
  const sharesBand=(a:Card,b:Card)=>Math.min(end(a),end(b))-Math.max(start(a),start(b))>=Math.min(length(a),length(b))*0.5
  const group=nodes.filter(card=>sharesBand(card,seed))
  if(group.length>6||number&&group.length!==spokenOrdinal(number)||!group.every(n=>group.every(p=>sharesBand(n,p))))
    throw Error('这一排或列的卡片与描述不一致，请按标题或位置指定')
  return group.sort((a,b)=>row?a.bounds.x-b.bounds.x:a.bounds.y-b.bounds.y)
}

type LastEdit={binding:WorkBinding;revision:string;items:{id:string;fields:string[]}[];at:number}

function overlapReport(view:Board){
  const pairs:string[]=[]
  let count=0
  for(const [i,a] of view.nodes.entries()){
    for(let j=i+1;j<view.nodes.length;j++){
      const b=view.nodes[j]!
      if(overlaps(a.bounds,b.bounds)){
        count++
        if(count<=4)pairs.push(label(a)+'和'+label(b))
      }
    }
  }
  return count?'当前有 '+count+' 组卡片重叠，'+pairs.join('、'):'当前看板的卡片没有重叠'
}

const wantsOverlap=/重叠|遮挡|叠[在到压]|相叠|盖[住着]/u
function attributes(view:Board,card:Card,size:boolean,selection:boolean){
  return label(card)+(size?'，宽 '+card.bounds.width+'、高 '+card.bounds.height+' 像素':'')+
    (selection?(view.selectedIds.includes(card.id)?'，已选中':'，未选中'):'')
}

function read(view:Board,raw:string,last?:LastEdit) {

  // Spatial homophones are usable only in a read and only immediately
  // before the noun they qualify. Never rewrite titles or write targets.
  const text=raw.replace(/[\s，,。？?！!]/gu,'').replace(
    /\p{Script=Han}{3}(?=(?:那|这)?(?:个|张|块)?(?:卡片|组件|卡块))/gu, phrase=>{
      const place=['左上角','右上角','左下角','右下角'].filter(label=>sameLabel(phrase,label))
      return place.length===1?place[0]!:phrase
    })

  // For inspection only, an explicit role can narrow a fragment to a
  // single live title. Never feed a fragment back into a mutation.
  const inspectName=/^(?:请你?|帮我|替我|给我|看看|查一下|看下|核对(?:一下)?|读一下|读|念|报一下|确认|查下){0,5}([\p{Script=Han}A-Za-z0-9]{2,48}?)(?:那张|这张)?(卡片|卡块|组件|卡)的?(?:宽度?|高度?|宽高|尺寸|大小)(?:现在|目前)?(?:有|是|是不是|分别是|为|多少|多大|多高|多宽|各是|是多少)?(?:[0-9一二三四五六七八九十百千零和及乘以×x、像素]{1,24})?(?:没错|正确|对不对|对|吧|吗|呢|呀)*$/iu.exec(text)
  if(inspectName&&!/选中|选的|圈选|刚才|刚刚|上次|第|[左右][上下]|最高|最宽|最窄|最矮|所有|全部|每张|整[个张]|几张|上面|下面|左边|右边|最后|[上下][排列]|看板|画布|排在/u.test(inspectName[1]!)){
    const name=normal(inspectName[1]!)
    const found=view.nodes.filter(n=>n.title&&normal(n.title)===name)
    const literal=inspectName[2]==='卡'?view.nodes.filter(n=>n.title&&normal(n.title)===name+'卡'):[]
    const matches=found.length||literal.length?[...found,...literal]:view.nodes.filter(n=>n.title&&normal(n.title).includes(name))
    if(matches.length!==1)throw Error(unique)
    return attributes(view,matches[0]!,true,false)
  }
  const recentField=recentProperty(text)
  if(recentField){
    if(!last||!last.items.length||!last.items.every(n=>n.fields.some(f=>f===recentField||recentField==='size'&&f!=='title')))
      throw Error('没有可核实的同字段修改，请说一下卡片名称或位置')
    const rows=last.items.map(({id})=>view.nodes.find(n=>n.id===id))
    if(rows.some(n=>!n)||rows.length>6)throw Error(unique)
    return '上次修改已核实。'+rows.map(n=>attributes(view,n!,recentField!=='title',false)).join('。')
  }
  const named=namedMeasurement(text)
  if(named){
    const found=view.nodes.filter(n=>n.title&&normal(n.title)===normal(named.name))
    if(found.length!==1)throw Error(unique)
    const card=found[0]!
    const context=named.recent&&!last?.items.some(c=>c.id===card.id)?'未核实刚才的修改。当前':''
    const summary=attributes(view,card,true,false)
    if(!named.check)return context+summary
    const collisions=view.nodes.filter(n=>n.id!==card.id&&overlaps(n.bounds,card.bounds))
    return context+summary+(collisions.length?'，与 '+collisions.length+' 张卡片重叠':'，与其他卡片没有重叠')
  }
  const overlap=wantsOverlap.test(text)
  const collection=/全部|所有|整个|每(?:一)?[个张块]|各自|每张|逐个/u.test(text)
  const stated=/(?:^|[^第数每那这])([1-9一二两三四五六七八九十]{1,2})(?:个|张|块)(?:卡[片块]?|组件)/u.exec(text)?.[1]
  // A column (selection state) and a predicate (the selected cards)
  // produce different rows. Keep the user's other requested columns,
  // including dimensions, even when asking about intersections.
  const selection=!!last&&/刚.{0,9}(?:调|改).{0,12}状态/u.test(text)||/选中(?:情况|状态|与否)|是否选中|有没(?:有)?选中|谁选中/u.test(text)||
    (collection||!!stated)&&chosen.test(text)&&!/(?:选中|选的)的?(?:那|这|卡片|组件)/u.test(text)
  if(overlap&&!/标题|名称|名字|选中|宽|高|尺寸|大小|各自|叫做|多大|能编辑|可编辑|可写|只读|锁定/u.test(text))return overlapReport(view)
  // “右上 X 是选中的吗” asks about X. It never refers to the
  // already-selected card, and the user's premise may be wrong.
  const check=/^(.{0,15}?[左右][上下].{0,64}?)(?:的)?(?:现在|当前)?(?:还在|仍然|仍是|还是|是否|是不是|是|有没有|有没|有|处于|已|被)*(?:被)?选中(?:的|状态|了|没|吗|呢|对不对|吧|啦|呀)*$/u.exec(text)
  if(check&&!collection&&!/尺寸|宽|高|标题|重叠|遮挡/u.test(text)){
    const {matches}=candidates(view,check[1]!,false)
    if(matches.length!==1)throw Error(unique)
    return label(matches[0]!)+(view.selectedIds.includes(matches[0]!.id)?'已选中':'未选中')
  }
  const measurement=/^(.{0,15}?[左右][上下].{0,64}?)(?:的)?(宽度?|高度?)(?:现在)?(?:是不是|是|为|市|有)?([0-9一二两三四五六七八九十百千零]{1,10})(?:个)?(?:像素|px)?(?:没错|对不对|正确|对|吧|吗|呢|呀|了)*$/iu.exec(text)
  if(measurement){
    const {matches}=candidates(view,measurement[1]!,false)
    if(matches.length!==1)throw Error(unique)
    const card=matches[0]!
    const key=measurement[2]!.startsWith('宽')?'width':'height'
    return label(card)+'，'+(key==='width'?'宽 ':'高 ')+card.bounds[key]+' 像素'+(card.bounds[key]===dimension(measurement[3]!)?'，与所说一致':'，与所说不符')
  }
  const range=boardRange(text,view.nodes,view.selectedIds,value=>candidates(view,value,false).matches)
  if(range){
    const size=/宽|高|尺寸|大小|多大/u.test(text)
    const project=size||/标题|名称|名字|叫|念|读|哪些|哪张|哪个|列出/u.test(text)||selection
    const result=['符合条件的卡片共 '+range.length+' 张']
    if(project){
      if(range.length>6)throw Error('请一次指定不超过六张卡片')
      result.push(...range.map(card=>attributes(view,card,size,selection)))
    }
    if(overlap)result.push(overlapReport(view))
    return result.join('。')
  }
  const result:string[]=[]
  if(/能编辑|可编辑|可写|只读|锁定|能改/u.test(text))result.push(view.writable?'看板可编辑':'看板当前只读')
  const size=/宽|高|尺寸|大小|多大/u.test(text)||!!last&&/刚.{0,9}(?:调|改).{0,12}(?:状态|效果|结果)/u.test(text)
  if(/几[个张块]|多少(?:个|张|块)?(?:卡片|组件)|数量|总共|一共|总数/u.test(text)||!size&&/多少/u.test(text))
    result.push('看板共 '+view.nodes.length+' 张卡片')
  const titles=/标题|名称|名字|叫|念|读|哪些|哪张|哪个|都[有是]|选中|列出/u.test(text)
  const explicit=/(?:叫做?|名为|题为|名字是|标题为|标题是|名称为)[“"《「]?(.{2,78}?)[”"》」]?(?:的|那[个张块]|这[个张块])?(?:卡片|组件)/u.exec(text)?.[1]
  // Resolve each address separately, in the order the user spoke it.
  // A coordinate inside a literal title is never an additional address.
  const references=new RegExp([position,corner,extreme,...selection?[]:[chosen]].map(r=>r.source).join('|'),'gu')
  const band=explicit?undefined:edgeBand(view.nodes,text)
  const refs=explicit?[explicit]:band?[]:text.match(references)??[]
  const recent=/(?:之前|刚(?:才|刚)?|上(?:一)?[次步])(?:帮我|给我|才|被|你)?(?:修改|改|调(?:整)?|改名|编辑|缩小|放大|处理)(?:好|完|动|过|了|整)?(宽度|高度|标题|名字|名称)?的?(?:那|这)(?:一)?(些|[一二两三四五六1-6]?[张个块])/u.exec(text)
  if(!band&&!refs.length&&!recent&&size&&view.nodes.length>1&&!collection&&!stated)throw Error(unique)
  const selected=new Map<string,Card>()
  if(recent){
    if(!last)throw Error('还没有确认刚才改过的卡片，请说标题或位置')
    const noun=recent[2]!
    if(noun!=='些'&&(noun.length===1?1:spokenOrdinal(noun[0]!))!==last.items.length)throw Error(unique)
    const field=recent[1]==='宽度'?'width':recent[1]==='高度'?'height':'title'
    for(const item of last.items){
      if(recent[1]&&!item.fields.includes(field))throw Error('最近一次操作未修改这个字段，请指定卡片')
      const target=view.nodes.find(n=>n.id===item.id)
      if(!target)throw Error(unique)
      selected.set(target.id,target)
    }
  }
  for(const ref of refs){
    const {matches}=candidates(view,ref,false)
    if(!matches.length||explicit&&matches.length!==1)throw Error(unique)
    for(const card of matches)selected.set(card.id,card)
  }
  const addressed=refs.length>0||recent||band
  const matches=band??(addressed?[...selected.values()]:view.nodes)
  if(stated&&spokenOrdinal(stated)!==matches.length)throw Error('读到的卡片数与所说的不符，请说明范围')
  if((addressed||collection||stated)&&matches.length>6)throw Error('请一次指定不超过六张卡片')
  if(titles||addressed||size){
    const selectionOnly=refs.length===1&&!explicit&&!recent&&chosen.test(refs[0]!)
    if(matches.length)result.push((selectionOnly?'选中 '+matches.length+' 张，':matches.length>6?'前六张为':'')+
      matches.slice(0,6).map(n=>attributes(view,n,size,selection)).join('、'))
    else result.push('当前看板暂无卡片')
  }
  if(addressed&&matches.length===2&&/比较|对比|相差|差多少|宽些|高些|更宽|更高|谁宽|谁高|一样[高宽]/u.test(text)){
    const a=matches[0]!, b=matches[1]!
    for(const [word,field]of [['宽','width'],['高','height']]as const){
      if(!text.includes(word)&&!/尺寸|大小/u.test(text))continue
      const delta=a.bounds[field]-b.bounds[field]
      result.push(delta===0?'两张卡片等'+word:label(delta>0?a:b)+'更'+word+'，相差 '+Math.abs(delta)+' 像素')
    }
  }
  if(overlap||recent&&/有没有问题|有问题吗/u.test(text))result.push(overlapReport(view))
  if(!result.length)throw Error('可查询看板的卡片数量、标题、尺寸、选中项和重叠情况')
  return result.join('。')
}

// Accept complete units and integers, never a fragment of a decimal,
// an increment or a percentage.
function dimension(value:string){
  const s=value.replace(/\s+/gu,'').replace(/(?:个)?(?:像素|px)$/iu,'')
  if(/^[1-9]\d{0,4}$/u.test(s))return Number(s)
  const parts=/^(?:([一二两三四五六七八九])千)?(?:零?([一二两三四五六七八九])百)?(零?[一二两三四五六七八九十]{1,3})?$/u.exec(s)
  if(!parts)return NaN
  const [,thousands,hundreds,rest]=parts
  // Bare “三百五” is colloquial, but not unambiguous in a size field.
  if(thousands&&!hundreds&&rest&&!rest.startsWith('零')||hundreds&&rest&&rest.length===1)return NaN
  const remainder=rest?spokenOrdinal(rest.replace(/^零/u,'')):0
  if(rest&&!remainder)return NaN
  return (thousands?1000*spokenOrdinal(thousands):0)+(hundreds?100*spokenOrdinal(hundreds):0)+remainder
}

// Remove speech particles only outside closed quotes. In a typed
// command an unquoted final syllable is always part of the title.
// A second imperative about timing follows the title, even when one
// reader drops the comma. Keep quoted titles and typed text verbatim.
// Reject a longer second action instead of writing it into the card.
function spokenTitleRequest(raw:string) {
  const cue=/(?:[呗吧][，,。]?|[，,。])(?:现在就|马上就?|立刻就?)(?:改|换|做)/u.exec(raw)
  if(!cue||raw.length>180||/[”」"’》]/u.test(raw.slice(cue.index)))return raw
  const head=raw.slice(0,cue.index)
  if(!/(?:标题|名字|名称)(?:更改|修改|替换|改|换|设置?)(?:成|为)[：:,，]?[^，,。]+$|(?:改名|更名|重命名)(?:成|为|叫做?|到)[：:,，]?[^，,。]+$/u.test(head))return raw
  if(!/^(?:吧|呗|一下)?[。!！]*$/u.test(raw.slice(cue.index+cue[0].length)))throw Error(cannot)
  // Leave the particle for literal() to consume exactly once.
  return /^[呗吧]/u.test(cue[0])?head+cue[0][0]:head
}

function literal(raw:string,voice:boolean,title:boolean){
  const value=raw.trim()
  const quoted=/^(?:“(.+)”|"(.+)"|「(.+)」|《(.+)》|‘(.+)’)(?:[，,]?(?:呀|啊|哈|吧|呗|嘛|哦|谢谢|就好|就行))?$/u.exec(value)
  if(quoted)return quoted.slice(1).find(item=>item!==undefined)!.trim()
  if(!voice)return value
  // Remove only a terminal spoken particle, never part of a quoted
  // title or a lexical ending such as 干嘛.
  if(title&&value.length>2&&/(?<![干喇嘛])嘛$/u.test(value))return value.replace(/[，,]?嘛$/u,'').trim()
  return value.replace(/(?:[，,]?(?:就行了?|就好|谢谢|麻烦了|呗|吧|呀|哦|啊)|(?<!哈)[，,]?哈)$/u,'').trim()
}

// A greeting can run into 把 in both transcripts. It can also be part
// of a real card name. Inspect only the address of a complete property
// command and refuse the short reading when the longer label exists.
function spokenProperty(view:Board,address:string) {
  const cue=propertyLead.exec(address)
  if(!cue)return address
  // The greeting and the following imperative can each belong to a
  // longer literal title. Keep the possible boundaries until lookup.
  const labels=new Set([normal(reference(address))])
  const subject=address.replace(/的$/u,'').replace(/[，,。]/gu,'')
  const length=cue[0].replace(/[，,。]/gu,'').length
  for(let start=0;start<length;start++){
    const phrase=subject.slice(start)
    labels.add(normal(phrase))
    labels.add(normal(phrase.replace(/(?:卡片|组件|卡块)$/u,'')))
    labels.add(normal(reference(phrase)))
  }
  if(view.nodes.some(n=>n.title&&labels.has(normal(n.title))))throw Error(unique)
  return address.slice(cue[0].length)
}

function frontedAssignment(raw:string){
  if (raw.length>124 || /[\r\n?？]|能不能|有没有|我说|比如|假如|如果|取消|不要|别动|不对|还是|多选|所有|先不|转述|删除|清空/u.test(raw)) return
  return /^((?:请你?|麻烦你?|帮我|替我|给我|先|直接){0,4})((?:修改|更改|改|设置|设|调整|调|换)(?:一下)?)([左右][上下](?:角|方|边)?的?|当前的?(?:这(?:[一1]?[个张块])?)?|(?:当前|已)?(?:选中|圈选)的?(?:这(?:[一1]?[个张块])?)?)(卡片|组件|卡块)的?(主?标题|名称|名字|宽度|高度)(成|为|到)\s*[:：]?\s*(.+)$/u.exec(raw.trim())
}

// In “修改当前卡片标题为…” the verb precedes both object and field.
// Only reorder a selection or a unique corner. The ordinary property
// parser still validates the complete value, evidence and revision.
function frontedProperty(view:Board,raw:string){
  const hit=frontedAssignment(raw)
  if(!hit)return
  const [,lead,verb,role,kind,field,link,value]=hit
  const title=/标题|名称|名字/u.test(field!)
  if (title&&(/调/u.test(verb!)||link==='到') || !title&&/换/u.test(verb!)) return
  const subject=role!+kind
  const position=corner.exec(role!)
  const names=new Set([role!,role!.replace(/^(?:当前|已)(?=选中|圈选)/u,''),role!.replace(/的$/u,'')])
  if (position) names.add(position[1]!+position[2]!)
  const labels=new Set<string>()
  for (const name of names) {
    const card=name+kind
    for (const prefix of [lead!+verb,verb!,verb!.replace(/一下$/u,''),'']) {
      for (const part of [name,name.replace(/的$/u,''),card,card+'的',card+field,card+'的'+field])
        labels.add(normal(prefix+part))
    }
  }
  const {matches,selection}=candidates(view,'把'+subject+'的',true)
  if(matches.length!==1 || (!position&&(selection?.length!==1||selection[0]!==matches[0]!.id)) ||
     view.nodes.some(n=>n.title&&labels.has(normal(n.title)))) throw Error(unique)
  return '把'+subject+'的'+field+'改为'+value
}

// The first verb announces a rename. Resolve the complete corner
// before shortening the address, but never touch the new title.
function repeatedCornerTitle(view:Board,raw:string){
  // Two verbs may surround the location or follow it. Only collapse
  // the repeated verb after an explicit corner and card role. The
  // unmodified title still passes the normal two-reading validator.
  const follow=cornerTitlePhrase(raw)
  if(follow){
    const address=follow[2]!,verb=follow[4]!
    const full=follow[1]!+address
    const source=spokenProperty(view,full)
    const lead=source.slice(0,-address.length)
    if(!/^(?:请你?|麻烦你?|帮我|替我|给我)?[把将]$/u.test(lead))return
    const names=new Set([full,source,address,follow[3]!].flatMap(v=>[v,v+verb,reference(v)]).map(normal))
    if(view.nodes.some(n=>n.title&&names.has(normal(n.title))))throw Error(unique)
    return address+'的'+follow[5]
  }
  const hit=/^((?:请你?|麻烦你?|帮我|替我|给我)?(?:修改|改|换)一下)(([左右][上下](?:角|方|边)?)(?:的)?(?:这|那)?(?:一?[张个块])?(?:卡片|组件|卡块))的?((?:标题|名称|名字)[，,]?(?:改成|改为|换成|设为).+)$/u.exec(raw)
  if(!hit)return
  const positions=[hit[2]!,hit[3]!]
  const names = new Set(positions.flatMap(part=>[part,hit[1]+part,reference(hit[1]+part)]))
  if(view.nodes.some(node=>node.title && names.has(normal(node.title)))) throw Error(unique)
  return hit[2]+'的'+hit[4]
}

function plan(view:Board,raw:string,voice:boolean):BoardEdit|undefined {

  const relation=sizeRelation(raw)
  if(relation)return {op:'dimensions',...matchSize(view,relation,key=>candidates(view,key,true))}
  const batch=groupUndo(raw)
  if(batch)return {op:'undo',batch:{field:batch.field,count:batch.count}}
  const undo=cornerUndo(raw)
  if(undo){
    const {matches}=candidates(view,undo.address,false)
    if(matches.length!==1)throw Error(unique)
    return {op:'undo',id:matches[0]!.id}
  }
  if(undoBoard(raw))return {op:'undo'}
  if(protectedInterfaceRead(raw))return
  const turn=boardRequest(raw)
  const body=boardRename(raw)??boundedTitle(raw)??turn?.head??raw
  const text=(boardMeasurement(body)??body).trim().replace(/[。!！]+$/u,'')
    .replace(/^((?:请你?|帮我|再|先|给我|就|把|将){0,5}[左右][上下])位置(?=的?(?:标题|名称|名字|宽度?|高度?))/u,'$1角卡片')
    .replace(/^(把|将|给我|帮我|请)[,，。](?=[左右][上下])/u,'$1')
    // 就 modifies the operation on the current selection. Do not
    // strip it from a title, another target or a conditional sentence.
    .replace(/^((?:当前|现在)(?:选中|圈选)的?[这那][个张][,，]?(?:主?标题|名字|名称))就(?=(?:改|换)[成为])/u,'$1')
  const compact=text.replace(/[\s，,]/gu,'')
  if(/想问|想知道|有没有|如何|什么|怎么|可不可以|能不能|能编辑|是啥|吗|呢|[？?]|看下|看看|检查|只读|核对一下|列出|告诉我|读出|念一下|已经|好像|建议|对不对|行不|好不|可否|可以不|会不会|是不是|怎么样|听说|曾经|昨天|之前把|刚才把|刚刚把|还是|应该|据说|说过|要不|想想/u.test(compact))return
  if(namedMeasurement(compact)||!action.test(compact))return
  const order=compact.replace(/^(?:请你?|能否|麻烦你?|帮我|给我|替我|你|把|将|一下|再|先|自动|重新|这[个张]|当前|现在|的)+/u,'')
    .replace(/(?:下|一下|吧|呗|哈|就行|谢谢)+$/u,'')

  // Limit phonetic corroboration to the surface name in an arrange
  // command. At least one transcript must actually name this surface.
  const whole=order.replace(/^(\p{Script=Han}{2})(?=[上下里中内]的?(?:所有|全部)?(?:组件|卡片))/u,
    word=>sameLabel(word,'画布')?'画布':word)
  if(/^(?:(?:整理|排版|重排|排一排|排一下)(?:下|一下|好)?(?:这[个张]|当前|现在|的|整[个张])*(?:研究)?(?:看板|画布|画板)(?:[上里中内]?的?(?:所有|全部)?(?:卡片|组件))?|(?:研究)?(?:画板|看板|画布)(?:[上里中内]?的?(?:所有|全部)?(?:卡片|组件))?(?:都|再|给我|自动|重新|统一|一下)*(?:整理|排版|重排|排一排|排))$/u.test(whole))return {op:'arrange'}
  const resolve=(address:string)=>{
    const {matches}=candidates(view,address,true)
    if(matches.length!==1)throw Error(unique)
    return matches[0]!
  }
  const measurements = voice ? orderedDimensions(text) ?? text : text
  const named = voice && namedDimensions(view,measurements,address=>literalSizeCard(view,spokenProperty(view,address)),dimension)
  if (named) return {op:'update',...named}
  const group=sharedGeometry(view,measurements,resolve,dimension)
  if(group)return {op:'dimensions',...group}
  // A spoken greeting can otherwise take one transcript through the
  // spatial editor and the other through a single-card edit. Resolve the
  // literal address first. Leave values, units and any second clause intact.
  const corner=voice&&/^((?:hey|[嘿喂诶欸哎嗯啊哦](?:[，,。]?对[了啦]?)?|对[了啦])[，,。]?(?:请你?|麻烦你?|给我|帮我|快点?|赶紧|马上|立即|直接){0,2}[把将][左右][上下](?:角|方|边)?的?[这那]?(?:[一1]?[张个块])?(?:卡片|组件|卡块)的?)(?=[宽高])/iu.exec(measurements)
  const spatial=corner?spokenProperty(view,corner[1]!)+measurements.slice(corner[1]!.length):measurements
  const changes=geometry(view,spatial,resolve,dimension)
  if(changes?.length)return {op:'dimensions',changes}
  // An implicit rename needs both an exact old title and a specific
  // location, with an explicit request to check the resulting title.
  const rename=turn&&/标题|名称|名字/u.test(turn.report)&&
    /^(?:请|请你|帮我|把|将|先|再)*([左右][上下](?:角|方|边)?[，,。]?)(.{2,74}?)(?:改成|改为|更名为|改名为)(.{1,90})$/u.exec(text)
  if(rename&&!/标题|名称|名字|宽度?|高度?/u.test(rename[2]!)){
    const {matches}=candidates(view,rename[1]!.slice(0,2),false)
    const old=rename[2]!.replace(/^[“"「《]|[”"」》]$/gu,'')
    if(matches.length!==1||!matches[0]!.title||normal(old)!==normal(matches[0]!.title))throw Error(unique)
    return plan(view,rename[1]!.slice(0,2)+'卡片标题改为'+rename[3],voice)
  }
  let implicit=implicitTitle(text)
  // A single 宽 or 高 can finish a spoken measurement. Do not rename
  // a card called “现在这张卡的宽” or silently prefer the selection.
  if (implicit && /^(?:当前|现在)的?这[一1]?张卡的?[宽高](?:给我|帮我)?(?:直接|刚好|准确地?)?$/u.test(implicit.name)) {
    const label = normal(implicit.name)
    if (view.nodes.some(n=>n.title&&normal(n.title)===label)) throw Error(unique)
    implicit=undefined
  }
  const match=implicit?[text,implicit.name,'标题',implicit.value]:/^(.{2,102}?)(主?标题|名字|名称|宽度?|高度?)\s*[，,]?\s*(?:给我|帮我)?\s*(?:精[准确]地?|准确地?|直接|刚好)?\s*(?:改叫|(?:更改|修改|改|替换|换|调|调整|变|设置|设)(?:成|为|到))\s*[，,:：]?\s*(.+)$/u.exec(text)
  if(!match)throw Error(cannot)
  const original=match[1]!.replace(/[\s，,]/gu,'')
  const address=voice&&!implicit?spokenProperty(view,original):original
  const {matches,selection}=implicit?
    {matches:view.nodes.filter(n=>n.title&&normal(n.title)===normal(implicit.name)),selection:undefined}:
    candidates(view,address,true)
  if(matches.length!==1)throw Error(unique)
  // Without a role, ordinal or live selection the complete literal
  // subject must match the card title. Do not shorten a qualifier.
  if(!implicit&&!selection&&!board.test(address)&&!spatialReference(address)&&directProperty(compact.slice(original.length-address.length))){
    const subject = address.replace(/^(?:请你?|麻烦你?|帮我|先|给我|再){0,4}(?:把|将)/u, '').replace(/的$/u, '')
    const unquote = (name: string) => normal(name.replace(/^[“"「《]|[”"」》]$/gu, ''))
    const bare = subject.replace(/[这那]一?[张个块]$/u, '')
    // A demonstrative may itself be part of a literal title. Demand a
    // unique exact match across both readings, never a title fragment.
    const labels = new Set([unquote(subject), unquote(bare)])
    const exact = view.nodes.filter((n) => n.title && labels.has(normal(n.title)))
    if (exact.length !== 1 || exact[0]!.id !== matches[0]!.id) throw Error(unique)
  }
  const node=matches[0]!
  const field=match[2]!.startsWith('宽')?'width':match[2]!.startsWith('高')?'height':'title'
  if(field!=='title'&&text.includes('改叫'))throw Error(cannot)
  const schema=node.capabilities?.fields?.[field]
  const value=literal(match[3]!,voice||field!=='title',field==='title')
  if(!schema||!value||/[\u0000-\u001F]|然后|顺便|再把|并且|接着|同时|另外|一起|再改|也要|再加|再发|改成|换成|改为|替换|不要|就行|我说|重排|新建|关闭|打[开印]|再(?:改|调|把|修|删)|帮我|顺手|撤销|[；;]|[，,].{0,8}(?:呢|吗|看|啊|吧|呀|呗)|第.{1,4}[张块个].{0,8}(?:标题|宽|高|也)/u.test(value))throw Error(cannot)
  if(field==='title'){
    if(schema.type!=='string'||value.length>Math.min(90,schema.maxLength??90)||/^[啊哈哦吧呀呢]$/u.test(value))throw Error(cannot)
    return {op:'update',id:node.id,selection,fields:{title:value}}
  }
  return validatedDimension(view,node,field,dimension(value.replace(/(?:[，,]?(?:试试|看看效果))$/u,'')),selection)
}
function validatedDimension(view:Board,node:Card,field:'width'|'height',n:number,selection?:string[]):BoardEdit{
  const schema=node.capabilities?.fields?.[field]
  if(!schema||schema.type!=='number'||!Number.isInteger(n)||n<(schema.minimum??80)||n>(schema.maximum??4096))throw Error('请指定卡片支持的完整像素尺寸')
  const changed={...node.bounds,[field]:n}
  if(n>node.bounds[field]&&view.nodes.some(v=>v.id!==node.id&&overlaps(v.bounds,changed)))throw Error('调整后会与其他组件重叠，请先整理看板或减小尺寸')
  return {op:'update',id:node.id,selection,fields:{[field]:n}}
}

// Discard everything except the exposed, editable text. Never turn
// markup or nested component state into a reply or a planner prompt.
async function excerpt(lease: WorkLease, view: Board, id: string, signal: AbortSignal) {
  const card = view.nodes.find((c) => c.id === id)
  if (!card) throw Error(actual)
  const title = card.title || '未命名卡片'
  if (card.capabilities?.fields?.excerpt?.type !== 'string') return title + '没有提供可读正文，无法核对卡内数据'
  const detail = (await lease.invoke('canvas.inspect', { ids: [id] })) as Board
  signal.throwIfAborted()
  const only = detail?.nodes?.[0]
  if (
    !only ||
    detail.nodes.length !== 1 ||
    detail.revision !== view.revision ||
    detail.total !== view.total ||
    !isDeepStrictEqual(detail.selectedIds, view.selectedIds) ||
    only.id !== id ||
    only.title !== card.title ||
    only.kind !== card.kind ||
    !isDeepStrictEqual(only.bounds, card.bounds) ||
    only.capabilities?.fields?.excerpt?.type !== 'string'
  )
    throw Error('看板或选区已变化，请重新指定卡片')
  const body = only.content?.excerpt
  if (
    typeof body !== 'string' ||
    !body.trim() ||
    /^\s*(?:<|\{|\[["{])|<[/!a-z][^>]*>|[\u202A-\u202E\u2066-\u2069]|(?:password|API[_-]?key|Bearer\s+|验证码|密码|私钥|密钥)/iu.test(
      body,
    )
  )
    return title + '没有可安全显示的纯文字摘要'
  const text = Array.from(body.trim().replace(/[\p{C}\s]+/gu, ' '))
  return title + '的正文摘录「' + text.slice(0, 74).join('') + (text.length > 74 ? '…' : '') + '」'
}

export class BoardControls {
  constructor(private interpret?:Interpret){}
  private readonly history=new BoardHistory()
  private lastEdit?:LastEdit
  private previous?:{binding:WorkBinding;revision:string;actionId:string;op:'arrange'|'update'|'dimensions';fields:string[];originals:Map<string,Card>}
  private focus?:{binding:WorkBinding;revision:string;selection:string[];ids:string[];at:number;corroboration?:string}
  private remember(binding:WorkBinding,view:Board,ids:string[],corroboration?:string){
    if(ids.length&&ids.length<=6)this.focus={binding,ids,corroboration,revision:view.revision,selection:[...view.selectedIds],at:Date.now()}
  }
  forgetTarget(){this.lastEdit=undefined;this.focus=undefined}
  leave(){this.forgetTarget();this.history.clear();this.previous=undefined}
  async run(lease:WorkLease,request:InterfaceCommand,signal:AbortSignal) {
    const {binding}=request
    let {text,local}=request
    if(!binding||binding.mode!=='research'||!lease.capabilities.has('canvas.inspect'))throw Error('当前画布不可用')
    const before=await inspect(lease)
    signal.throwIfAborted()
    this.history.synchronize(binding,before)
    const focus = this.focus
    this.focus = undefined
    const sameView =
      focus &&
      sameBinding(focus.binding, binding) &&
      focus.revision === before.revision &&
      Date.now() - focus.at < 30_000 &&
      isDeepStrictEqual(focus.selection, before.selectedIds)
    if (request.pixelUnits) {
      const corrected=!request.readOnly&&local&&samePixels(local,text)
      if(!corrected)throw Error('未核对完整的尺寸、单位和卡片，未改动画布')
      local=corrected
    }
    const reconciled = local && ((!request.readOnly ? pairedCurrentAddress(before,text,local) : undefined) ??
      pairedSelectionProperty(before,text,local) ??
      (!request.readOnly ? pairedIntroduction(before,text,local) : undefined) ??
      pairedSizeNotation(text, local) ?? pairedCurrentSize(before, text, local) ?? pairedSizeAddress(before, text, local))
    if (reconciled) [text, local] = reconciled
    if (local) {
      text=spokenTitleRequest(text)
      local=spokenTitleRequest(local)
      const direct=frontedProperty(before,text), counterpart=frontedProperty(before,local)
      if (direct || counterpart) {
        // A corner and the selection can temporarily coincide. Never
        // use that coincidence as agreement between different addresses.
        const address=(s:string)=>/^把([左右][上下])/u.exec(s)?.[1]
        if (!direct || !counterpart || address(direct)!==address(counterpart)) throw Error(unique)
        text=direct
        local=counterpart
      }
      const title=repeatedCornerTitle(before,text), peer=repeatedCornerTitle(before,local)
      if (title || peer) {
        if(!title || !peer) throw Error(unique)
        text=title
        local=peer
      }
    }
    const namedProperty = (value:string) => {
      const subject = /^(.+?(?:卡片|卡块|组件)的?)(?=(?:主?标题|名字|名称|宽度?|高度?)(?:给我|帮我|直接|刚好|准确地?)?(?:改|更改|调|换|设|变|替换|修改))/u.exec(value.replace(/[\s，,]/gu,''))?.[1]
      // Resolve the possessive before an unquoted, longer card title
      // could absorb the object marker and outrank the live selection.
      if (subject && /[把将]现在的?(?:卡片|卡块|组件)的$/u.test(subject)) {
        const pointed = currentCard(before,subject)
        if (pointed) return pointed.matches[0]
      }
      return subject ? namedCard(before,subject) : undefined
    }
    const pointedMeasurement=spokenBoardMeasurement(text)
    const peerMeasurement=local&&spokenBoardMeasurement(local)
    if (pointedMeasurement || peerMeasurement) {
      // The same card can occupy a corner and be selected. Matching its
      // ID is insufficient if the two readings used different addresses.
      if (!pointedMeasurement || !peerMeasurement || !local ||
          pointedMeasurement.split('卡片')[0]!==peerMeasurement.split('卡片')[0]) throw Error(cannot)
      const addresses=[text,local,pointedMeasurement].map(s=>normal(s).replace(/[，,。]/gu,''))
      if(before.nodes.some(n=>{
        const title=n.title&&normal(n.title)
        return title&&title.length>=2&&addresses.some(s=>s.includes(title))
      })) throw Error(unique)
    }
    const named = namedProperty(text)
    if (local && named?.id !== namedProperty(local)?.id) throw Error(unique)
    const projected = named ? undefined :
      readLastGroup(before, text, local, sameView ? focus.ids : undefined) ??
      (await namedMeasures(before, text, local, dimension, this.interpret, signal, () => inspect(lease),sameView?focus.corroboration:undefined)) ??
      resolveCanvas(
        before,
        text,
        local,
        dimension,
        this.previous &&
          sameBinding(this.previous.binding, binding) &&
          this.previous.revision === before.revision &&
          this.previous.actionId === before.undoActionId
          ? {
              ...this.previous,
              fresh:
                !!this.lastEdit &&
                this.lastEdit.revision === before.revision &&
                sameBinding(this.lastEdit.binding, binding) &&
                Date.now() - this.lastEdit.at < 90_000,
            }
          : undefined,
        !request.readOnly && before.writable && !request.confirmed ? binding : undefined,
      )
    signal.throwIfAborted()
    const answer = request.confirmed
    if (
      answer &&
      (answer.field !== 'canvas.title' ||
        before.revision !== answer.revision ||
        before.selectedIds.length !== 1 ||
        before.selectedIds[0] !== answer.id)
    )
      throw Error('画布或选区已变化，请重新指定名称')
    if (projected && 'read' in projected) {
      const result = 'excerptId' in projected && typeof projected.excerptId === 'string'
        ? await excerpt(lease,before,projected.excerptId,signal)
        : projected.read
      this.remember(binding, before, projected.ids,projected.corroboration)
      return result
    }
    // Only an exact, entire second reading may corroborate a homophone
    // of the selection role. Never repair object names, dimensions or text.
    if(local&&selectedProperty(text)&&text.includes('选中项')&&local.includes('选中向')){
      const clean=(value:string)=>value.replace(/[\s，,。！!]/gu,'')
      const repaired=local.replace(/选中向(?=的?(?:标题|名字|名称|宽度?|高度?))/u,'选中项')
      if(clean(repaired)===clean(text)&&!before.nodes.some(n=>n.title&&local?.includes(n.title)&&n.title.includes('选中向')))local=repaired
    }
    if(local)local=selectionEcho(text,local)??local
    const recall=recalledDimension(text)
    const witness=local?recalledDimension(local):recall
    if(recall||witness){
      if(!recall||!witness||recall.field!==witness.field||dimension(recall.value)!==dimension(witness.value))
        throw Error('两次识别的还原目标不一致，未改动画布')
    }
    const restore=recall&&this.history.restore(before,recall.field,dimension(recall.value))
    const matched=local&&pairedGeometry(text,local,sameLabel)
    const step=projected?.step??(restore?validatedDimension(before,restore.current,restore.field,restore.original):
      plan(before,matched||text,!!local))
    if (named && (step?.op !== 'update' || step.id !== named.id)) throw Error(unique)
    if(answer && (step?.op!=='update'||step.id!==answer.id||!step.fields.title||!isDeepStrictEqual(step.selection,before.selectedIds)))
      throw Error('画布或选区已变化，请重新指定名称')
    const verifiedReport=boardRequest(text)?.report??(matched&&local?boardRequest(local)?.report:'')??''
    if(!projected&&matched&&step?.op!=='dimensions')throw Error(cannot)
    if(!step){
      // Do not present a read-only snapshot as an edit receipt if one
      // transcript has a measured directive and the other lost its verb
      // or broke a number across recognition segments.
      const assignment=(s:string)=>/^(?:请你?|给我|帮我|麻烦你?|先|再)*(?:把|将|调整?|设|改)[左右][上下].{0,58}[宽高]度?(?:改|调整?|设)?[到成为]?[1-9]\d{1,3}/u.test(
        s.replace(/[\s，,。]/gu,''))
      if(local&&!request.readOnly&&!protectedInterfaceRead(text)&&!protectedInterfaceRead(local)&&
          (assignment(local)||assignment(text))&&/[宽高].*\d/u.test(text)&&!/是不是|是否|现在是|有多|是多少|对吗|吗[？?]?$|多宽|多高/u.test(text))
        throw Error('没有核实完整的尺寸指令，未更改看板。请分开说位置、宽度和高度')
      // "The one I just changed" refers to a verified receipt, not the
      // current selection. Expire it on another board, a revision or a pause.
      const ranked=projectRank(before,text,local,label)
      if(ranked)return ranked
      const comparison=compareCards(before,text,local,this.history,key=>candidates(before,key,false).matches,label)
      if(comparison)return comparison
      const last=this.lastEdit
      const verified=last&&last.revision===before.revision&&sameBinding(last.binding,binding)&&
        Date.now()-last.at<90_000?last:undefined
      if(local&&receiptQuestion(text)&&receiptQuestion(local)!==receiptQuestion(text))
        throw Error('两次识别的追问范围不同，请确认要查看的卡片')
      const measurement=(s:string)=>namedMeasurement(s.replace(/[\s，,。？?！!]/gu,''))
      const primary=measurement(text), other=local&&measurement(local)
      if(primary&&other&&normal(primary.name)!==normal(other.name)){
        // Only the temporal modifier may sound alike. The complete card
        // title must occur literally in both readings and a longer title
        // that exists on this board is always a competing target.
        const [short,long]=primary.recent?[primary,other]:[other,primary]
        if(!short.recent||long.recent||short.field!==long.field||short.check!==long.check||
           !long.name.endsWith(short.name)||!sameLabel(long.name.slice(0,-short.name.length),short.recent)||
           before.nodes.some(n=>n.title&&normal(n.title)===normal(long.name)))throw Error(unique)
        return read(before,primary.recent?text:local!,verified)
      }
      return read(before,readAddress(protectedInterfaceRead(text)??text,local),verified)
    }
    // If the requested sizes already match, report the actual dimensions.
    // No apply request or undo entry is necessary. For a noisy introductory
    // word this is allowed only as an inspection of an otherwise identical
    // named measurement. It must never relax the checks for a real edit.
    if(step.op==='dimensions'){
      const already=step.changes.every(c=>{
        const card=before.nodes.find(n=>n.id===c.id)
        return card&&Object.entries(c.fields).every(([key,value])=>card.bounds[key as 'width'|'height']===value)
      })
      if(already){
        const head=(s:string)=>boardRequest(s)?.head.replace(/[\s，,。]/gu,'')
        const a=head(text),b=local&&head(local)
        const inspection=a&&b&&/^把[左右][上下].{2,32}[宽高]/u.test(a)&&/^\p{Script=Han}[左右][上下]/u.test(b)&&a.slice(1)===b.slice(1)
        if(local&&!projected&&!matched&&!inspection&&!isDeepStrictEqual(plan(before,local,true),step))throw Error(cannot)
        const rows=step.changes.map(c=>before.nodes.find(n=>n.id===c.id)!)
        return '看板已是这个状态。'+rows.map(n=>attributes(before,n,true,/选中|状态/u.test(verifiedReport))).join('。')+
          (wantsOverlap.test(verifiedReport)?'。'+overlapReport(before):'')
      }
    }
    const receipt = this.lastEdit
    this.lastEdit=undefined
    const proof=local&&!projected&&!restore&&!request.readOnly?plan(before,matched||local,true):undefined
    if (local && proof && !answer && before.writable) clarifySelectedTitle(before,binding,step,proof,text,local)
    if(request.readOnly||local&&!projected&&!restore&&!isDeepStrictEqual(proof,step)||
      step.op==='arrange'&&!/画布|画板|看板/u.test(text+(local??'')))throw Error('两次识别的对象或修改不一致，已保留原看板')
    if(!projected&&(step.op==='update'||step.op==='dimensions')&&(boardMeasurement(text)||local&&boardMeasurement(local))){
      const readings=[text,local??'']
      // 调到 and 掉到 sound alike. The latter can also describe a
      // measurement. Accept it only with an explicit request in both
      // full readings, agreeing on subject, dimension, value and unit.
      const words=readings.map(t=>t.replace(/[\s，,。！!]/gu,''))
      const directive=words.every(t=>!!boardMeasurement(t)&&/(?:就好|就行|即可)[哈啊吧呀]?$/u.test(t)&&t.includes('掉到'))
      if(!words.some(t=>/(?:像素|px)/iu.test(t))||
          !directive&&!pointedMeasurement&&!words.some(t=>/(?:调|调整|改|变|设|设置)(?:成|到|为)/u.test(t)))throw Error(cannot)
    }
    if(!before.writable)throw Error('看板已锁定或没有编辑权限')
    const {revision}=before
    const previous=this.previous
    if(step.op==='undo'){
      if (implicitBoardUndo(text) || local && implicitBoardUndo(local)) {
        const protectedStep = protectedBoardUndo(text)
        if (singleBoardUndo(text) !== (local ? singleBoardUndo(local) : undefined) ||
            protectedStep !== (local ? protectedBoardUndo(local) : undefined) ||
            protectedStep === 'point' && (previous?.originals.size !== 1 || previous.fields.length !== 1))
          throw Error('未确认只撤回刚才的一处修改，已保留看板')
        const property = latestBoardField(text) ?? (local && latestBoardField(local))
        if (property) {
          const collision = (n:Card)=>n.title?.replace(/\s/gu,'').startsWith(property)
          if (projected || !local || property !== latestBoardField(text) || property !== latestBoardField(local) ||
              before.nodes.some(collision) || (previous && [...previous.originals.values()].some(collision))) throw Error(unique)
        }
        if (!implicitBoardUndo(text) || local && !implicitBoardUndo(local) || !sameView || !receipt ||
            !sameBinding(receipt.binding,binding) || receipt.revision !== revision ||
            Date.now() < receipt.at || Date.now()-receipt.at >= 30_000 ||
            !previous || previous.originals.size !== focus.ids.length ||
            !focus.ids.every(id => previous.originals.has(id)))
          throw Error('没有确认刚才编辑的卡片，请说明要撤销哪次看板修改')
      }
      const field=projected?undefined:undoTarget(text)
      if(step.id&&field==='size'&&[text,...local?[local]:[]].every(w=>cornerUndo(w)?.uncertain))
        throw Error('请确认需要撤回的卡片位置和尺寸')
      const dimensions=previous&&previous.fields.length>0&&previous.fields.every(key=>key==='width'||key==='height')
      if(step.batch&&!groupUndo(text)?.exact&&(!local||!groupUndo(local)?.exact))throw Error(cannot)
      const matches=step.batch?previous?.op==='dimensions'&&previous.fields.length===1&&
        previous.fields.includes(step.batch.field)&&previous.originals.size===step.batch.count:
        field==='layout'?previous?.op==='arrange'||dimensions:field==='size'?dimensions:
        !field||previous?.fields.includes(field)&&previous.fields.length===1&&previous.originals.size===1
      if((!projected&&local&&field!==undoTarget(local))||!matches||step.id&&(!previous?.originals.has(step.id)||previous.originals.size!==1))
        throw Error('上一次操作与要撤回的字段不符，已保留当前内容')
      if(!previous||previous.op!=='arrange'&&field!=='layout'&&/排[列版法]|布局|整理/u.test(text+(local??''))||!sameBinding(previous.binding,binding)||previous.revision!==revision||
         previous.actionId!==before.undoActionId)throw Error('当前看板没有可安全撤销的 Siren 操作')
    }else if(!before.operations.includes(step.op==='dimensions'?'update':step.op))throw Error(cannot)
    const changes=step.op==='dimensions'?step.changes:step.op==='update'?[{id:step.id,fields:step.fields}]:[]
    signal.throwIfAborted()
    const result=step.op==='undo'?
      await lease.invoke('canvas.undo',{revision,actionId:previous!.actionId}):
      await lease.invoke('canvas.apply',{revision,
        ...((step.op==='update'||step.op==='dimensions')&&step.selection?{expectedSelection:step.selection}:{}),
        operations:changes.length?changes.map(c=>({op:'update',id:c.id,fields:c.fields})):[{op:step.op}]})
    const unchanged=result.status==='unchanged'
    if(!unchanged)this.previous=undefined
    signal.throwIfAborted()
    const after=await inspect(lease)
    signal.throwIfAborted()
    if((!unchanged&&result.status!=='applied')||after.revision!==result.revision||unchanged!==(revision===after.revision))
      throw Error('未确认看板的最终状态，请先检查当前画布')
    let message=step.op==='undo'?'已撤销上次看板操作':'已整理看板，共 '+after.nodes.length+' 张卡片'
    if(step.op==='undo'&&previous){
      for(const [id,original] of previous.originals){
        const now=after.nodes.find(n=>n.id===id)
        if(!now||original.title!==now.title||!isDeepStrictEqual(original.bounds,now.bounds))throw Error('看板撤销后的回读未匹配原状态，请检查卡片')
        if(step.id===id||step.batch)message+='。'+label(now)+'，宽 '+now.bounds.width+'、高 '+now.bounds.height+' 像素'
      }
    }
    if (projected && (step.op === 'update' || step.op === 'undo')) {
      if (
        after.nodes.length !== before.nodes.length ||
        before.nodes.some((n) => {
          const expected =
            step.op === 'undo'
              ? (previous?.originals.get(n.id) ?? n)
              : n.id === step.id
                ? { ...n, title: step.fields.title }
                : n
          const actual = after.nodes.find((c) => c.id === n.id)
          return !actual || actual.title !== expected.title || !isDeepStrictEqual(actual.bounds, expected.bounds)
        })
      )
        throw Error('核对时发现其他卡片或字段发生变化，请检查当前画布')
    }
    if (step.op === 'dimensions' && (step.reference || projected)) {
      const byId = new Map(after.nodes.map((n) => [n.id, n]))
      const expected = new Map(step.changes.map((c) => [c.id, c.fields]))
      if (
        byId.size !== before.nodes.length ||
        before.nodes.some((card) => {
          const now = byId.get(card.id)
          return (
            !now ||
            now.title !== card.title ||
            !isDeepStrictEqual(now.bounds, { ...card.bounds, ...expected.get(card.id) })
          )
        })
      )
        throw Error('调整后的卡片或参照尺寸与预期不一致，请检查画布')
    }
    if(changes.length){
      const descriptions=changes.map(change=>{
        const changed=after.nodes.find(n=>n.id===change.id)
        if(!changed||Object.entries(change.fields).some(([key,val])=>val!==(key==='title'?changed.title:changed.bounds[key as 'width'|'height'])))
          throw Error('看板回读与目标不一致，请检查卡片')
        return 'title'in change.fields?(unchanged?'当前标题为':'组件标题已改为')+label(changed):
          attributes(after,changed,true,/选中|状态/u.test(verifiedReport))
      })
      if(!unchanged)this.lastEdit={binding,revision:after.revision,
        items:changes.map(change=>({id:change.id,fields:Object.keys(change.fields)})),at:Date.now()}
      this.remember(binding,after,changes.map(c=>c.id))
      message=descriptions.join('。')
    }
    if(restore){
      // Apply the inverse of exactly one field. Popping the native undo
      // stack here could discard later, unrelated edits.
      if(before.nodes.length!==after.nodes.length||before.nodes.some(n=>{
        const now=after.nodes.find(v=>v.id===n.id)
        const expected=n.id===restore.current.id?{...n.bounds,[restore.field]:restore.original}:n.bounds
        return !now||n.title!==now.title||!isDeepStrictEqual(expected,now.bounds)
      }))throw Error('还原后的看板与预期不符，请检查画布')
      message='已单独还原'+(restore.field==='width'?'宽度':'高度')+'。'+message
    }
    if(!unchanged){
      const single=changes.length===1?changes[0]:undefined
      this.history.remember(binding,before,after,result.canUndo?result.actionId:undefined,single?.id,Object.keys(single?.fields??{}))
    }
    if(unchanged)message='看板已是这个状态'+(changes.length?'。'+message:'')
    if(wantsOverlap.test(verifiedReport))message+='。'+overlapReport(after)
    if(step.op!=='undo'&&!unchanged&&result.canUndo&&result.actionId&&result.actionId===after.undoActionId){
      const originals=new Map(before.nodes.filter(n=>changes.some(c=>c.id===n.id)).map(n=>[n.id,n]))
      this.previous={binding,revision:after.revision,actionId:result.actionId,op:step.op,
        fields:[...new Set(changes.flatMap(c=>Object.keys(c.fields)))],originals}
    }
    return message
  }
}
