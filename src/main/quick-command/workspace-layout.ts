import { pinyin } from 'pinyin-pro'
import type { WorkScope } from './workspace'
import type { WorkDocument } from './workspace-document'
import { names, readingRoles, requestedRoles } from './workspace-fields'

type Media='chart'|'table'|'image'
type Relation={role:'chartTitle'|'caption'; media?:Media; side:'above'|'below'; align:'left'|'center'|'keep'}
const labels={chart:'图表',table:'表格',image:'图片'}
// The editor calls vertical bars "bar" and horizontal bars "column".
const chartKinds:Record<string,string>={饼图:'pie',柱状图:'bar',折线图:'line',条形图:'column',环形图:'ring',圆环图:'ring',面积图:'area',散点图:'scatter',雷达图:'radar'}

function relation(text:string,read:boolean):Relation|undefined{
  const roles=read?readingRoles(text):requestedRoles(text)
  if(roles.size!==1||(!roles.has('chartTitle')&&!roles.has('caption')))return
  const role=roles.has('chartTitle')?'chartTitle':'caption'
  if(/另[外一]|顺便|再把|然后|一起|同时|对调|所有|每[个张页]|尺寸|缩小|放大|改成|换成|样式|字号|加粗|润色|删|加上|保留原位|右对齐|厘米|像素|毫米/u.test(text))return
  if(read){
    if(!/重[合叠]|遮[挡住]|压[在住到]|盖[住在]|挡[住到]|叠[在到]|挤在/u.test(text))return
  }else{
    if(!/(?:[挪移搬放调摆排](?:动|一下)?[到在至往去]|[移挪]到)/u.test(text)||
        /[?？]|(?:是|会|要|能)不|不[许要想]|是否|讨论|考虑|如果|假[如设]|只[说读看]|为什么|怎么|想想|建议/u.test(text))return
  }
  const lower=/(?:下[方面边头]|底下|之下)/u.test(text),upper=/(?:上[方面边头]|上端|之上)/u.test(text)
  if(!read&&(lower===upper||lower!==(role==='caption')))return
  const media:Media|undefined=/表格|表注|数据表/u.test(text)?'table':/图片|插图|配图|照片/u.test(text)?'image':
    /图表|饼图|柱状图|折线图|条形图|圆环图|环形图/u.test(text)?'chart':undefined
  const align=/左对齐|靠左|对齐左[侧边]|左[缘边侧]对齐/u.test(text)?'left':
    /居中|中间对齐/u.test(text)?'center':'keep'
  return {role,media,align,side:role==='caption'?'below':'above'}
}

export const layoutQuestion=(text:string)=>!!relation(text,true)

// Resolve only a complete relationship. A syllable match is usable in a
// noun slot only when the other stream supplied an exact editor term.
const location=/^(?:这(?:一|张|个)?页|当前页|本页|第[一二三四五六七八九十\d]+页)?的?$/u
const subject=/^(?:图注|表注|图表标题|图题|图表的标题)$/u
const object=/^(?:图表|图片|插图|配图|照片|表格|饼图|柱状图|条形图|折线图|环形图|圆环图)$/u
function movePhrase(text:string){
  const words=text.replace(/[\s，,。！!]/gu,'')
  return /^(?:先|再|接着)?(?:请你?|帮我|替我|麻烦你?)*(?:把|将)(.{1,7}的|.{1,5}页|)([\p{Script=Han}]{2,5})(?:挪|移|放|摆|排)(?:动)?(?:到|在|至)([\p{Script=Han}]{2,4})(下方|下面|底下|上面|上方)((?:并|跟|与|和|并与)?(?:图表|图片|表格)?(?:左对齐|居中|靠左))?$/u.exec(words)
}
export function explicitMove(cloud:string,local:string){
  const a=movePhrase(cloud),b=movePhrase(local)
  if(!a||!b||!relation(cloud,false)||!subject.test(a[2]!)||!object.test(a[3]!))return false
  if(!location.test(a[1]!)&&!location.test(b[1]!))return false
  if(/第/u.test(a[1]!+b[1]!)&&(!location.test(a[1]!)||!location.test(b[1]!)))return false
  const sound=(word:string)=>pinyin(word,{toneType:'none'})
  return a.slice(1).every((word,i)=>word===b[i+1]||i<3&&word&&b[i+1]&&sound(word)===sound(b[i+1]!))
}

type Box=Record<string,any>
function intersects(a:Box,b:Box,pad=0){
  return a.left<b.left+b.width+pad&&a.left+a.width+pad>b.left&&
    a.top<b.top+b.height+pad&&a.top+a.height+pad>b.top
}

// Derive the geometry from a unique caption/title and the adjacent media.
// Model-generated coordinates never authorize a move on a branded page.
export function relativeLayout(doc:WorkDocument,scope:WorkScope,text:string){
  const read=scope.intent==='read'
  if(doc.mode!=='presentation'||scope.selected||(!read&&
    (scope.intent!=='edit'||scope.actions.length!==1||scope.actions[0]!=='move')))return
  const relationSpec=relation(text,read)
  if(!relationSpec)return
  if(doc.pages.size!==1)throw Error('请指出需要核对布局的页码')
  const page=[...doc.pages.values()][0]!
  const {role,media,align,side}=relationSpec
  const sideTag=text.match(/([左右])(?:栏|半|侧的?|边的?)(?=的?(?:图注|图片|表格|图表|配图|饼图|图题))/u)?.[1]
  const fields=page.elements.filter(f=>f.role===role&&(!sideTag||f.area===(sideTag==='左'?'left':'right')))
  if(fields.length!==1)throw Error('没有定位到唯一的'+names[role]+'，请指出具体位置')
  const target=fields[0]!
  const kinds=Object.keys(chartKinds).filter(name=>text.includes(name))
  const candidates=page.elements.filter(e=>['chart','image','table'].includes(e.type)&&(!media||e.type===media)&&
    kinds.every(name=>e.type==='chart'&&e.chartType===chartKinds[name])&&
    Math.min(target.left+target.width,e.left+e.width)-Math.max(target.left,e.left)>=Math.min(target.width,e.width)*.5)
  if(candidates.length!==1)throw Error('需要明确对应哪一幅图或表格，请说明位置')
  const anchor=candidates[0]!
  if(anchor.rotated||target.rotated)throw Error('请先确认旋转对象的位置')
  if(read)return {answer:names[role]+'和'+labels[anchor.type as Media]+'的边界'+
    (intersects(anchor,target)?'有重叠。':'没有重叠。')}
  if(page.design?.legal||target.locked||target.section||page.elements.some(e=>e.id===target.id&&e!==target))
    throw Error('不能单独移动受保护或共用文本框的内容')
  const [width,ratio]=doc.view.dimensions
  if(!(width>0&&ratio>0))throw Error('没有读到页面尺寸')
  const gap=width/120
  const left=align==='left'?anchor.left:align==='center'?anchor.left+(anchor.width-target.width)/2:target.left
  const top=side==='below'?anchor.top+anchor.height+gap:anchor.top-gap-target.height
  const moved={...target,left,top}
  const height=width*ratio
  // The visible foreground excludes the master. Reserve the entire title
  // strip and footer instead of reasoning about an unseen logo or folio.
  const [start,end]=page.design?.template?[height*.16,height*.9]:[gap,height-gap]
  if(![left,top].every(Number.isFinite)||top<start||top+target.height>end||
     left<gap||left+target.width>width-gap||
     page.elements.some(e=>e.id!==target.id&&intersects(moved,e,gap/2)))
    throw Error('目标位置空间不足或会遮挡其他对象，已保留原位')
  return {args:{operations:[{op:'move',slideId:page.id,elementId:target.id,left,top}]}}
}
