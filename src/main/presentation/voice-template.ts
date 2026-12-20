import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { load } from 'cheerio'
import { applyMaster, updatePageNumbers } from '../../../packages/presentation-editor/overlay/apply-layout.js'
import layouts from '../../../packages/presentation-editor/overlay/efund-layouts.json'
import { applyBrandFonts, chineseFace, checkFieldFit, pageDesign, pageFields, type Role, type TextStyle, type SlideField } from './voice-fields'
import type { Deck } from './store'

type Page=Deck['slides'][number]
type Shape=Page['elements'][number]
type Layout='cover'|'content'|'columns'|'section'|'closing'
export type TemplatePage={template:'efund'|'efund-classic';layout:Layout;subtitle?:string;date?:string;byline?:string;
  columns?:{heading:string;text:string}[]}
const blue='#005096', gray='#3C3C3C'
const masters={
  // The library also contains English layouts. Use the Chinese artwork,
  // including the original confidentiality notice, legal text and logo.
  efund:{cover:'v6-1',content:'v6-3',columns:'v6-3',section:'v6-10',closing:'v6-6'},
  'efund-classic':{cover:'master-1',content:'master-3',columns:'master-3',section:'master-8',closing:'master-6'}
} as const

// Point sizes for a new field in a ten-inch E Fund deck. The editor
// catalog carries explicit master sizes; the V6 "title and content" generic
// placeholder lacks them, so use its authored body-page heading style.
export function templateStyle(role:string,kind:string,layoutId?:string,bodyPt?:number,
  field?:{area?:string;layoutSlot?:string;authored?:boolean;text?:string}):TextStyle|undefined {
  const layout=layouts.find(l=>l.id===layoutId)
  const slot=layout?.slots.find(s=>s.role===(kind==='section'?'body':'title'))
  const latin=!!field?.text&&/[a-zA-Z0-9]/u.test(field.text)
  const mixed=latin&&/\p{Script=Han}/u.test(field!.text!)
  const style=(pt:number,color:string,bold=false,font=chineseFace):TextStyle=>({
    pt,color,bold,font:latin&&!mixed?'Arial':font,...mixed?{latinFont:'Arial'}:{},align:'left'
  })
  if(role==='title'){
    if(slot && 'size' in slot&&slot.size&&slot.color&&kind!=='section'&&kind!=='agenda')
      return style(Math.round(slot.size*720),slot.color,!!slot.bold,slot.font)
    if(kind==='cover'||kind==='section')return style(28,blue,kind==='section')
    if(kind==='closing')return style(45,blue,true)
    if(kind==='agenda')return style(14,blue)
    return style(23,'#FFFFFF',true)
  }
  if(role==='subtitle')return style(18,blue)
  if(role==='date'||role==='byline'||role==='kicker')return style(14,blue)
  if(role==='heading')return style(15,blue,true)
  if(role==='body'&&kind==='closing'){
    const contact=layout?.slots.find(slot=>slot.role==='body')
    return contact?.size?style(Math.round(contact.size*720),contact.color??blue,!!contact.bold,contact.font):style(12,blue)
  }
  if(role==='body'){
    // A genuine placeholder inherits its master. For generated text use its
    // layout, never the (potentially damaged) point size as the target.
    const body=layout?.slots.find(s=>s.role==='body')
    const size=body?.size?Math.round(body.size*720):15
    if(field?.layoutSlot==='body'&&body?.size)return style(size,body.color??gray,!!body.bold,body.font)
    if(field?.authored)return style(field.area==='full'?size:12,gray)
    if(field?.area==='full'&&body?.size&&![10,11,12].includes(bodyPt??0))return style(size,gray)
    return style(bodyPt&&[10,11,12,15].includes(bodyPt)?bodyPt:12,gray)
  }
  if(role==='chartTitle')return {...style(10,blue),align:'center'}
  if(role==='caption')return style(bodyPt===7||bodyPt===9?bodyPt:8,gray)
}

// Imported presentations may have no named master. A style inferred from
// equivalent fields in this file is a local convention, not a brand rule.
// Do not pass the text of other pages to the planner or accept CSS from it.
function comparable(style?:TextStyle):style is TextStyle {
  return !!(style?.pt&&style.pt>=5&&style.pt<=96&&style.font&&/^[\p{L}\p{N} _.-]{1,60}$/u.test(style.font)&&
    style.color&&/^#[0-9A-F]{6}$/u.test(style.color)&&['left','right','center','justify'].includes(style.align))
}

export function inspectPageFields(deck:Deck,page:Page,design:ReturnType<typeof pageDesign>) {
  const {viewportSize:w,viewportRatio:r}=deck
  const fields=pageFields(page,w,r,design)
  if(design.template||page.odysseyBrief||deck.slides.length<3)return fields
  const targets=fields.filter(f=>f.style&&!f.locked&&f.text.trim()&&
    ['title','subtitle','heading','body','byline','date','chartTitle','caption'].includes(f.role))
  if(!targets.length)return fields
  const peers=deck.slides.flatMap((slide,i)=>{
    if(slide===page||slide.odysseyBrief||slide.odysseyLayoutId||slide.elements.length>160)return []
    const d=pageDesign(slide,w,r,i)
    return d.template||d.kind!==design.kind?[]:[{slide,d,i}]
  })
  if(peers.length<2)return fields
  // A bounded neighborhood matters for long decks which may combine several
  // authors' templates. One slide gets at most one vote for each field.
  const center=deck.slides.indexOf(page)
  const nearby=peers.sort((a,b)=>Math.abs(a.i-center)-Math.abs(b.i-center)).slice(0,12)
    .map(({slide,d})=>pageFields(slide,w,r,d))
  for(const target of targets){
    const votes=new Map<string,{style:TextStyle;pages:number}>()
    let count=0
    for(const other of nearby){
      const matches=other.filter(f=>f.role===target.role&&f.area===target.area&&f.text.trim()&&
        Math.abs(f.left-target.left)<=w*.025&&Math.abs(f.width-target.width)<=w*.05&&
        Math.abs(f.top-target.top)<=w*r*.04)
      if(matches.length!==1)continue
      const style=matches[0]!.style
      if(!comparable(style))continue
      const key=JSON.stringify(style)
      const vote=votes.get(key)??{style,pages:0}
      vote.pages++
      votes.set(key,vote)
      count++
    }
    const best=[...votes.values()].find(v=>v.pages>=2&&v.pages*4>=count*3)
    if(best)target.reference=best
  }
  return fields
}

// Only built-in styles and validated local document styles can be applied.
function declarations(s:TextStyle,width:number) {
  return 'font-family:'+s.font+';font-size:'+(s.pt!*width/720).toFixed(2)+'px;color:'+s.color+';font-weight:'+(s.bold?'bold':'normal')
}
export function restoreFieldStyle(html:string,field:SlideField,style:TextStyle,width:number,properties:string[]=[]){
  if(!comparable(style))throw Error('该字体或字号无法安全复用')
  const $=load(html,null,false)
  const paragraphs=$('p').slice(field.section?.from??0,field.section?.to)
  if(!paragraphs.length)throw Error('无法定位要恢复样式的段落')
  paragraphs.each((_,node)=>{
    const p=$(node)
    if(properties.length){
      // A request for a single property must not reset local emphasis,
      // links, or spacing. Do not reconstruct the paragraph from text.
      const settings:Record<string,[string,string]>={
        size:['font-size',(style.pt!*width/720).toFixed(2)+'px'],
        weight:['font-weight',style.bold?'bold':'normal'],
        underline:['text-decoration','underline'],
        italic:['font-style','italic'],
        color:['color',style.color!],align:['text-align',style.align],font:['font-family',style.font!]
      }
      if(properties.some(k=>!Object.hasOwn(settings,k)))throw Error('未识别要修改的样式')
      const keys=properties.map(k=>settings[k]![0])
      const patch=(el:typeof p,paragraph:boolean)=>{
        const old=(el.attr('style')??'').split(';').filter(t=>t.trim()&&!keys.includes(t.split(':')[0]!.trim().toLowerCase()))
        for(const prop of properties){
          if((prop==='align')!==paragraph)continue
          old.push(settings[prop]!.join(':'))
        }
        if(old.length)el.attr('style',old.join(';'))
        else el.removeAttr('style')
      }
      patch(p,true)
      if(properties.some(k=>k!=='align')){
        if(!p.find('span').length)p.wrapInner('<span></span>')
        p.find('span,b,strong,em,i,a').each((_,run)=>{patch($(run),false)})
        if(properties.includes('font')&&style.font===chineseFace)applyBrandFonts($,p)
      }
      return
    }
    const retain=(s:string)=>s.split(';').filter(v=>v.trim()&&!/^\s*(?:font(?:-family|-weight|-size)?|color|text-align)\s*:/i.test(v)).join(';')
    p.attr('style',retain(p.attr('style')??'')+';text-align:'+style.align)
    p.find('span,b,strong').each((_,run)=>{
      const el=$(run)
      el.attr('style',retain(el.attr('style')??'')+';'+declarations(style,width))
    })
    if(!p.find('span').length)p.wrapInner('<span style="'+declarations(style,width)+'"></span>')
    if(style.font===chineseFace)applyBrandFonts($,p)
  })
  return $.html()
}

function copy(value:unknown,name:string,required=false){
  if(value===undefined&&!required)return ''
  if(typeof value!=='string'||value.length>4000||required&&!value.trim())throw Error(name+'内容不完整')
  return value.trim()
}

function element(role:Role,value:string,kind:Layout,width:number,box:[number,number,number,number],layoutId:string,size?:number):Shape{
  const style=templateStyle(role,kind,layoutId,size)!
  const $=load('',null,false)
  for(const row of value.split('\n')){
    const p=$('<p></p>').attr('style','text-align:'+style.align)
    $('<span></span>').attr('style',declarations(style,width)).text(row).appendTo(p)
    $.root().append(p)
    if(style.font===chineseFace)applyBrandFonts($,p)
  }
  const [left,top,w,h]=box.map(n=>n*width/960) as [number,number,number,number]
  return {type:'text',id:randomUUID(),left,top,width:w,height:h,rotate:0,fixedHeight:true,
    odysseyVoiceRole:role,defaultFontName:style.font,defaultColor:style.color,content:$.html(),vAlign:'top',
    lineHeight:role==='body'?1.5:1.2,inset:[0,0,0,0],paragraphSpace:role==='body'?10*width/960:0}
}

export function templatePage(deck:Deck,index:number,title:string,body:string,data:TemplatePage,artDir?:string):Page {
  if(!artDir||!Object.hasOwn(masters,data.template)||!Object.hasOwn(masters.efund,data.layout)||
     Math.abs(deck.viewportRatio-9/16)>.003)throw Error('当前演示无法使用该 16:9 模板')
  const kind=data.layout, w=deck.viewportSize
  const layout=layouts.find(l=>l.id===masters[data.template][kind])!
  const number=deck.slides.flatMap(p=>p.elements).find(e=>e.odysseyMaster&&typeof e.odysseyPageNumber==='number')?.odysseyPageNumber??1
  const inherited=deck.slides.find((page,i)=> {
    if(!page.elements.some(e=>e.odysseyMaster&&e.odysseyPageNumber===undefined) || page.odysseyLayoutId)return false
    const design=pageDesign(page,w,deck.viewportRatio,i)
    return !design.legal && design.template===data.template && design.kind===(kind==='columns'?'content':kind)
  })
  // Prefer the exact source master of an imported document. Otherwise use
  // the same bundled image and page-number field as the client's gallery.
  const image=inherited?'':('data:image/png;base64,'+readFileSync(join(artDir,layout.art)).toString('base64'))
  const page=applyMaster<Page>(layout,image,{id:randomUUID(),elements:[]},w,deck.viewportRatio,undefined,number)
  page.odysseyVoiceKind=kind==='columns'?'content':kind
  const fields=page.elements.filter(el=>el.odysseyMaster)
  if(inherited){
    page.background=structuredClone(inherited.background)
    fields.splice(0,fields.length,...structuredClone(inherited.elements.filter(e=>e.odysseyMaster)))
    for(const el of fields)el.id=randomUUID()
    delete page.odysseyLayoutId
    delete page.odysseyLayoutVersion
  }
  const add=(role:Role,text:string,box:[number,number,number,number],pt?:number)=>{
    if(text)fields.push(element(role,text,kind,w,box,layout.id,pt))
  }
  title=copy(title,'标题',true)
  if(kind==='cover'){
    add('title',title,[38,126,652,62])
    add('subtitle',copy(data.subtitle||body,'封面副标题'),[38,199,648,78])
    add('byline',copy(data.byline,'署名'),[38,324,535,32])
    add('date',copy(data.date,'日期'),[38,360,535,32])
  }else if(kind==='section'){
    add('kicker',body,[39,153,620,36])
    add('title',title,[39,226,820,90])
  }else if(kind==='closing'){
    add('title',title,[37,134,850,120])
    add('body',body,[38,272,826,130])
  }else{
    add('title',title,[38,20,650,45])
    if(kind==='columns'){
      if(data.columns?.length!==2)throw Error('请分别提供左右两栏的内容')
      data.columns.forEach((part,i)=>{
        const x=i?505:38
        add('heading',copy(part?.heading,'栏目标题',true),[x,133,417,40])
        add('body',copy(part?.text,'栏目正文',true),[x,184,417,292])
      })
    }else add('body',copy(body,'正文',true),[38,136,884,337],15)
  }
  page.elements=fields
  const design=pageDesign(page,w,deck.viewportRatio,index)
  for(const field of pageFields(page,w,deck.viewportRatio,design)){
    if(!field.style)continue
    checkFieldFit({...field,text:''},field.text,w,true)
  }
  updatePageNumbers([...Array.from({length:index},()=>({elements:[]})),page])
  return page
}
