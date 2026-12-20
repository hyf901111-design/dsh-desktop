import { load, type CheerioAPI } from 'cheerio'
import type { Deck } from './store'
import layouts from '../../../packages/presentation-editor/overlay/efund-layouts.json'
import { presentationTextSegments } from '../../shared/presentation-element-text'

type Page = Deck['slides'][number]
type Element = Page['elements'][number]
export type Section = { from: number; to: number }
export type Role = 'title'|'subtitle'|'heading'|'body'|'date'|'byline'|'caption'|'kicker'|'footer'|'chartTitle'|'label'
export type TextStyle = { font?: string; latinFont?:string; pt?: number; lineHeight?: number; color?: string; bold: boolean; italic?:true; underline?:true; align: string }
type ParagraphLayout = { count: number; consistent: boolean; direction: string }
export type Field = { layout?: ParagraphLayout; role: Role; style: TextStyle; text: string; section?: Section }
export type SlideField = Pick<Element,'id'|'type'|'left'|'top'|'width'|'height'> & {
  layout?:ParagraphLayout; role:string; area:string; layoutSlot?:string; authored?:boolean; locked:boolean; text:string; style?:TextStyle; section?:Section
  reference?:{style:TextStyle; pages:number}
}
const catalog = new Map(layouts.map(layout => [layout.id, layout]))
const source = (e: Element): string => e.content ?? e.text?.content ?? ''
const raw = (e: Element) => source(e).replace(/<[^>]+>/g,'').trim()
const css = (value:string, key:string) => new RegExp('(?:^|;)\\s*'+key+'\\s*:\\s*([^;]+)','i').exec(value)?.[1]?.trim()
const measured = (value:string|undefined,width:number) => {
  const size = /^(\d+(?:\.\d+)?)\s*(pt|px)$/i.exec(value??'')
  if (!size) return
  // PPTist exports a ten inch wide page at any editor zoom.
  return Math.round(Number(size[1]) * (size[2] === 'pt' ? 1 : 720 / width) * 10) / 10
}
const isText = (e:Element) => e.type === 'text' || e.type === 'shape' && typeof e.text?.content === 'string'
const onPaper = (e:Element,w:number,h:number) => e.left+e.width>1 && e.top+e.height>1 && e.left<w && e.top<h
const visible = (e:Element,w:number,h:number) => !e.odysseyMaster && onPaper(e,w,h)
const colorOf = (value?:string) => {
  const rgb = value?.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/i)
  return rgb ? '#'+rgb.slice(1).map(v=>Number(v).toString(16).padStart(2,'0')).join('').toUpperCase() :
    value && /^#[0-9a-f]{3,8}$/i.test(value) ? value.toUpperCase() : undefined
}
const peak = (e:Element,w:number) => {
  let largest = 0
  for (const match of source(e).matchAll(/font-size:\s*([\d.]+(?:pt|px))/gi)) largest=Math.max(largest,measured(match[1],w)??0)
  return largest
}

// Imported PowerPoints do not always retain placeholder IDs. Prefer inherited
// layout metadata, then the visible page structure. Page one can be a notice.
export function pageDesign(page:Page, w:number, ratio:number, index:number) {
  const h=w*ratio, layout=catalog.get(page.odysseyLayoutId)
  const texts=page.elements.filter(e=>visible(e,w,h)&&isText(e)&&raw(e))
  const branded=!!layout||page.elements.some(e=>e.odysseyMaster&&/易方达基金|E Fund Management/i.test(source(e)))||
    texts.some(e=>/华文黑体_易方达/.test(source(e)))
  const headers=texts.filter(e=>e.top<h*.16 && e.left<w*.35)
  const face=texts.find(e=>e.top>=h*.16&&e.top<h*.48&&peak(e,w)>=24)
  const name=layout?.name??''
  const kind:string=/章节|公司概况/.test(name)?'section':/封面|首页|业务介绍/.test(name)?'cover':
    /结尾/.test(name)?'closing':/目录/.test(name)?'agenda':layout?'content':
    ['section','cover','content','closing'].includes(page.odysseyVoiceKind)?page.odysseyVoiceKind:
    page.odysseyBrief ? (index===0?'cover':'content') :
    headers.length?'content':face && /^(?:谢谢|thank you)/i.test(raw(face))?'closing':
    face && (index===0||branded||texts.some(e=>e.textType==='subtitle'))?'cover':'content'
  const legal=branded && headers.some(e=>/^[！!\s]*(?:重要提醒|重要提示|风险提示|免责声明|重要声明|risk reminder|disclaimer)/i.test(raw(e)))
  return {kind, template:layout?.group==='master'?'efund-classic':branded?'efund':undefined,
    layout:layout?.name, layoutId:layout?.id, legal:legal||undefined}
}
type Design = ReturnType<typeof pageDesign>

// Match the typeface to the script of each run. A date or an acronym at
// the beginning of a line must not identify the entire field as Latin.
export const chineseFace='华文黑体_易方达'
function fontName(value:string){
  return value.split(',')[0]?.replace(/["']/g,'').trim().slice(0,60)
}
function scriptRuns($:CheerioAPI,p:ReturnType<CheerioAPI>,fallback:string,
  visit:(node:ReturnType<CheerioAPI>,text:string,font:string)=>void){
  p.find('*').addBack().contents().each((_,n)=>{
    if(n.type!=='text'||!n.data.trim())return
    const node=$(n)
    const attr=node.parents().toArray().map(parent=>css($(parent).attr('style')??'','font-family')).find(Boolean)
    visit(node,n.data,fontName(attr||fallback)??'')
  })
}

// Escape words as text. Only wrap runs whose script changes, inheriting
// size, weight, links and color from the original paragraph.
export function applyBrandFonts($:CheerioAPI,p:ReturnType<CheerioAPI>,before?:Map<object,string>){
  const original=p.text()
  scriptRuns($,p,chineseFace,(node,text,font)=>{
    if(before?.get(node[0]!)===text||![chineseFace,'Arial'].includes(font))return
    const pieces=text.split(/([a-zA-Z0-9]+(?:[ .:/,+%-]+[a-zA-Z0-9]+)*%?)/u)
    const runs=pieces.flatMap((part,i)=>part?[{part,face:i%2?'Arial':/\p{Script=Han}/u.test(part)?chineseFace:font}]:[])
    if(runs.every(r=>r.face===font))return
    const parent=node.parent()
    if(runs.length===1&&parent.is('span')&&parent.contents().length===1){
      const css=(parent.attr('style')??'').split(';').filter(v=>v&&!/^\s*font-family\s*:/iu.test(v))
      parent.attr('style',['font-family:'+runs[0]!.face,...css].join(';'))
      return
    }
    node.replaceWith(runs.map(({face,part})=>{
      const span=$('<span></span>').text(part)
      if(face!==font)span.attr('style','font-family:'+face)
      return span[0]!
    }))
  })
  if(p.text()!==original)throw Error('中英文字体分段后文字有变化，已保留原稿')
}

function paragraphStyle($:CheerioAPI, p:ReturnType<CheerioAPI>, e:Element, width:number,branded:boolean):TextStyle {
  // Read the ancestry of the first visible character, skipping empty
  // formatting runs left by a previous edit (including nested font spans).
  let lead=p
  while(lead.length){
    const first=lead.contents().filter((_,n)=>!!$(n).text().trim()).first()
    if(!first.length||first[0]!.nodeType!==1)break
    lead=first
  }
  const chain=[lead,...lead.parents().toArray().map(node=>$(node)),p]
  const value=(name:string)=>chain.map(node=>css(node.attr('style')??'',name)).find(Boolean)
  const style = e.type==='shape'?e.text as Record<string,any>:e
  const font=fontName(value('font-family')||style.defaultFontName||'')
  let han:string|undefined,latin:string|undefined
  if(branded&&/[a-zA-Z0-9]/u.test(p.text())){
    scriptRuns($,p,style.defaultFontName??'',(_,text,face)=>{
      if(/\p{Script=Han}/u.test(text))han||=face
      if(/[a-zA-Z0-9]/u.test(text))latin||=face
    })
  }
  const line = style.lineHeight
  // A paragraph override or a mixed shape cannot be represented by one
  // element-wide multiplier. Do not guess a default for imported slides.
  const spacing =
    typeof line === 'number' && Number.isFinite(line) && line > 0 && !/line-height\s*:/iu.test(source(e))
      ? { lineHeight: line }
      : {}
  return {
    ...spacing,
    font: han || font || undefined,
    ...(han && latin ? { latinFont: latin } : {}),
    pt: measured(value('font-size'), width),
    color: colorOf(value('color') || style.defaultColor),
    bold: value('font-weight') ? /bold|^[6-9]00$/i.test(value('font-weight')!) : chain.some((el) => el.is('strong,b')),
    ...((value('font-style') ? /italic|oblique/iu.test(value('font-style')!) : chain.some(el=>el.is('i,em'))) ? {italic:true as const}:{}),
    ...((/underline/iu.test(value('text-decoration')??'')||chain.some(el=>el.is('u')))?{underline:true as const}:{}),
    align: value('text-align') ?? 'left',
  }
}

// Title and subtitle (or heading and body) often share a single native
// shape. A model only sees logical, addressable fields, never editor HTML.
function parts(e:Element,w:number,h:number,design:Design,primary:boolean):Field[] {
  const $=load(source(e),null,false)
  const paragraphs=$('p')
  const lines=(paragraphs.length?paragraphs.toArray():[$.root()[0]!]).map(node=>{
    const p=$(node)
    const text=presentationTextSegments(node).map(s=>s.text).join('')
    return {text,style:paragraphStyle($,p,e,w,!!design.template)}
  })
  const whole=lines.map(l=>l.text).join('\n')
  const fields:Field[]=[]
  const slot=e.odysseyLayoutSlot
  const declared=e.odysseyVoiceRole??e.odysseyBriefText
  // A PowerPoint shape can contain several logical placeholders. A free-form
  // date or an unlabelled source no longer carries the clues used on import.
  const sections=Array.isArray(e.odysseyVoiceSections)&&e.odysseyVoiceSections.length===lines.length?
    e.odysseyVoiceSections:undefined
  const cover=design.kind==='cover',section=design.kind==='section'
  const title=primary||e.textType==='title'||e.textType==='header'||
    slot===(section?'body':'title')
  const mainSize=lines[0]?.style.pt??0
  const smaller=lines.some(l=>l.text.trim()&&(l.style.pt??mainSize)<mainSize)
  const roleAt=(i:number):Role=>{
    const {text,style}=lines[i]!
    const pt=style.pt??0
    if(section&&slot==='title')return 'kicker'
    if(e.textType==='footer'||e.top>=h*.91)return 'footer'
    const remembered=sections?.[i]
    if(!title&&['date','byline','caption','chartTitle','body','heading'].includes(remembered))return remembered
    if(title && i>0 && pt && pt<mainSize)return 'subtitle'
    if(declared&&['title','body','heading','date','byline','subtitle','caption','kicker','chartTitle'].includes(declared))return declared
    if(title)return 'title'
    if(e.textType==='subtitle'||e.textType==='subTitle')return 'subtitle'
    if(cover && (slot==='body'||e.top>=h*.56)){
      if(/(?:[0-9x]{2,4}\s*[年./-]|日期|date|(?:january|february|march|april|may|june|july|august|september|october|november|december)\b)/i.test(text)||slot==='body')return 'date'
      return 'byline'
    }
    if(cover&&e.top>h*.2&&e.top<h*.56)return 'subtitle'
    if(e.textType==='itemTitle')return 'heading'
    if(e.textType==='item'||slot==='body')return 'body'
    if(/^(?:注[：:（，,]|来源[：:，,]|数据来源[：:，,]|source:)/i.test(text.trim())||pt&&pt<10&&e.top>h*.72)return 'caption'
    if(text.trim().length<=42 && (style.bold||pt>=14&&smaller) &&
      ((i===0&&smaller)||(style.bold&&pt>=14&&style.color==='#005096')||
        lines.length===1&&style.bold&&e.height<h*.14))return 'heading'
    return 'body'
  }
  for(const [i,line] of lines.entries()){
    const role=roleAt(i), last=fields.at(-1)
    if(last?.role===role&&role!=='heading'){
      last.text+='\n'+line.text
      last.section!.to=i+1
    }else fields.push({...line,role,section:{from:i,to:i+1}})
  }
  // Compare actual paragraph formatting within this logical field. Do
  // not extrapolate the style of the first row to the rest of the list
  // or put the presentation's HTML in the spoken answer.
  for (const field of fields) {
    const range = field.section!
    if (range.to - range.from < 2 || range.to - range.from > 60) continue
    const keys: string[] = []
    for (let i = range.from; i < range.to; i++) {
      const line = lines[i]!
      if (!line.text.trim()) continue
      const parent = paragraphs.eq(i)
      const cssAt = (name: string) => css(parent.attr('style') ?? '', name) || ''
      const offset = ['margin', 'margin-left', 'padding', 'padding-left', 'text-indent', 'direction'].map(cssAt)
      keys.push(JSON.stringify([line.style.align, offset, parent.parents('li').length]))
    }
    if (keys.length > 1)
      field.layout = { count: keys.length, consistent: new Set(keys).size === 1, direction: field.style.align }
  }
  if(fields.length===1){fields[0]!.text=whole;delete fields[0]!.section}
  return fields
}

export function pageFields(page:Page,w:number,ratio:number,design:Design) {
  const h=w*ratio
  const elements=page.elements.filter(e=>visible(e,w,h))
  const labels=elements.filter(e=>isText(e)&&raw(e))
  const slot=design.kind==='section'?'body':'title'
  const explicit=labels.filter(e=>e.odysseyLayoutSlot===slot||e.odysseyVoiceRole==='title'||e.odysseyBriefText==='title'||e.textType==='title')
  const pool=labels.filter(e=>e.top<h*(design.kind==='content'?.2:.51)&&e.left<w*.48&&
    !e.odysseyVoiceRole&&e.textType!=='footer'&&!e.odysseyLayoutSlot)
  const candidates=pool.map(e=>({e,pt:peak(e,w)})).sort((a,b)=>b.pt-a.pt||a.e.top-b.e.top)
  const top=candidates[0],second=candidates[1]
  const primary=explicit[0]??(top && (top.pt>=17 || top.e.width>w*.55) &&
    (!second||top.pt>second.pt||top.e.top+top.e.height<=second.e.top)?top.e:undefined)
  return elements.flatMap<SlideField>(e=>{
    const mid=(e.left+e.width/2)/w
    const area=e.width>w*.61?'full':mid<.43?'left':mid>.57?'right':'center'
    const geometry={id:e.id,type:e.type,left:e.left,top:e.top,width:e.width,height:e.height,area,...e.rotate?{rotated:true}:{}}
    const locked=!!(e.lock||e.odysseyPageNumber!==undefined||design.legal)
    if(!isText(e))return [{...geometry,role:e.type,locked,text:'',
      ...(e.type==='chart'?{chartType:e.chartType,data:e.data,themeColors:e.themeColors}:{}),
      ...(e.type==='table'?{cells:e.data?.map((r:any[])=>r.map(c=>load(c.text??'',null,false).root().text()))}:{})}]
    const fields=parts(e,w,h,design,e===primary)
    if(fields.length===1 && fields[0]!.role==='body' && e.height<h*.1){
      const overChart=elements.some(chart=>chart.type==='chart' && Math.abs(chart.top-e.top)<h*.07 &&
        e.left+e.width/2>chart.left && e.left+e.width/2<chart.left+chart.width)
      if(overChart)fields[0]!.role='chartTitle'
      else if(e.type==='shape' && e.width<w*.3 && e.fill)fields[0]!.role='label'
    }
    return fields.map(part=>({...geometry,...part,
      ...e.odysseyLayoutSlot?{layoutSlot:e.odysseyLayoutSlot}:{},
      ...e.odysseyVoiceRole?{authored:true}:{},locked:locked||part.role==='footer'}))
  })
}

// Count weighted glyphs in editor coordinates. Guard single-line roles and
// bounded body regions before saving, without shrinking inherited type.
export function checkFieldFit(field:SlideField, text:string, width:number, template:boolean) {
  const pt=field.style?.pt
  if(!pt || !field.width || !text.trim())return
  const capacity=field.width/(pt*width/720)
  const lines=(s:string)=>s.split('\n').reduce((n,line)=>{
    let used=0
    for(const c of line)used+=/^[ ilI1.,:;'!]$/u.test(c)?.34:/^[a-zA-Z0-9]$/u.test(c)?.64:1
    return n+Math.max(1,Math.ceil(used/capacity-.001))
  },0)
  const before=lines(field.text), after=lines(text)
  if(after<=before)return
  if(['title','subtitle','heading','kicker','byline','date','chartTitle'].includes(field.role)&&template)
    throw Error('标题或短字段超出版式，请缩短文字，原字号保持不变')
  const count=Math.floor(field.height/(pt*width/720*1.34))
  if(template && after>Math.max(1,count) && field.role==='body')
    throw Error('正文超出版式，请精简文字或拆页')
}

function rewriteLine($:CheerioAPI, p:ReturnType<CheerioAPI>, value:string) {
  const segments=presentationTextSegments(p[0]!)
  const nodes=segments.filter(s=>s.node)
  const original=segments.map(s=>s.text).join('')
  if(original===value)return
  if(!nodes.length) {
    const run=p.find('span,b,strong,i,em').last()
    p.find('br').remove()
    ;(run.length?run:p).text(value)
    return
  }
  if(segments.some(s=>!s.node))throw Error('文本含有手动换行，请选中要修改的文字')
  // Preserve inline formatting on unchanged prefixes/suffixes (a common
  // case for dates, highlighted amounts, links and bilingual templates).
  let start=0,end=0
  while(start<original.length&&original[start]===value[start])start++
  while(end<original.length-start && end<value.length-start &&
    original[original.length-1-end]===value[value.length-1-end])end++
  const stop=original.length-end
  const affected=nodes.filter(s=>start===stop?s.start<=start&&s.start+s.text.length>=start:
    s.start<stop&&s.start+s.text.length>start)
  const insert=Array.from(value.slice(start,value.length-end))
  let placed=0
  for(const [i,segment] of affected.entries()){
    const a=Math.max(0,start-segment.start),b=Math.min(segment.text.length,stop-segment.start)
    const until=i===affected.length-1?insert.length:Math.round(insert.length*(segment.start+b-start)/Math.max(1,stop-start))
    segment.node!.data=segment.text.slice(0,a)+insert.slice(placed,until).join('')+segment.text.slice(b)
    placed=until
  }
}

// Remember only the roles, never a second copy of the user's words. When
// a section gains/loses lines, shift the following sections with it.
export function rememberFieldRoles(el:Element, fields:SlideField[], field:SlideField, content:string){
  const {section,role}=field
  if(!section){
    delete el.odysseyVoiceSections
    if(['caption','chartTitle','date','byline'].includes(role))el.odysseyVoiceRole=role
    return
  }
  const roles=fields.filter(f=>f.id===el.id&&f.section)
    .flatMap(f=>Array<string>(f.section!.to-f.section!.from).fill(f.role))
  roles.splice(section.from,section.to-section.from,...content.split('\n').map(()=>role))
  el.odysseyVoiceSections=roles
}

// Replace one logical field (possibly one of several in a shape). Reuse
// the matching paragraphs, runs and list items instead of rebuilding HTML.
export function rewriteField(html:string, field:Pick<SlideField,'section'|'text'|'role'>, content:string,branded=false) {
  const $=load(html,null,false)
  const ps=$('p')
  const {from,to}=field.section??{from:0,to:ps.length}
  if(!ps.length){
    if(content.includes('\n'))throw Error('未找到可复用的段落样式')
    rewriteLine($,$.root(),content)
    return $.html()
  }
  const values=content.split('\n')
  if(from<0||to<=from||to>ps.length)throw Error('演示文稿中的段落位置已改变')
  if(values.length!==to-from){
    const last=ps.eq(to-1)
    const row=(p:ReturnType<CheerioAPI>)=>p.parent().is('li')?p.parent():p
    if(last.parents('li').length>1||row(last).is('li')&&row(last).find('p').length>1)
      throw Error('多级列表请逐项修改，避免破坏原有层级')
    for(let i=to-1;i>=from+values.length;i--){
      const old=row(ps.eq(i))
      if(old.is('li')&&old.find('p').length!==1)throw Error('多级列表请逐项修改')
      old.remove()
    }
    let tail=row(last)
    for(let i=to-from;i<values.length;i++){
      const next=tail.clone()
      tail.after(next)
      tail=next
    }
  }
  const after=$('p')
  for(const [i,line] of values.entries()){
    const p=after.eq(from+i)
    // Imported year/month digits often use separate Latin runs. For a
    // wholly Chinese replacement use the existing Chinese run in that line.
    if(field.role==='date'&&/^\p{Script=Han}+$/u.test(line)&&/\d/u.test(p.text())){
      const runs=presentationTextSegments(p[0]!)
      const han=runs.find(r=>r.node&&/\p{Script=Han}/u.test(r.text))
      if(han&&runs.every(r=>r.node)){
        for(const r of runs)r.node!.data=r===han?line:''
        continue
      }
    }
    const before=branded?new Map<object,string>(presentationTextSegments(p[0]!).flatMap(s=>s.node?[[s.node,s.text] as const]:[])):undefined
    rewriteLine($,p,line)
    if(branded)applyBrandFonts($,p,before)
  }
  return $.html()
}
