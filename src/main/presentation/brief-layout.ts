import { randomUUID } from 'node:crypto'
import type { Deck } from './store'

type Page = Deck['slides'][number]
type Element = Page['elements'][number]
const ink = '#102F39'
const jade = '#08776D'
const paper = '#FAFAF6'
const mint = '#91E1C3'

// The editor and export pipeline both understand these native elements.
// Master ornament is excluded from the editable text and AI element index.
function ornament(left:number, top:number, width:number, height:number, fill:string, path='M0 0 H100 V100 H0 Z'): Element {
  return { type:'shape', id:randomUUID(), left, top, width, height, fill, path,
    rotate:0, viewBox:[100,100], fixedRatio:false, odysseyMaster:true, lock:true }
}

function number(index:number, dark:boolean): Element {
  const color=dark?mint:jade
  return { type:'text',id:randomUUID(),left:884,top:36,width:58,height:25,rotate:0,
    odysseyMaster:true,odysseyPageNumber:1,lock:true,inset:[0,0,0,0],lineHeight:1.1,
    defaultFontName:'Arial',defaultColor:color,paragraphSpace:0,
    content:'<p style="text-align:right"><span style="font-size:18px;color:'+color+'">'+(index+1)+'</span></p>' }
}

// A small allowance for the editor's Chinese/Latin font substitution and
// line-break punctuation keeps the final glyphs clear of the artwork.
function lines(text:string, width:number, size:number, projection=false) {
  const capacity=width/(size*1.09)
  let count=0
  for(const row of text.split('\n')){
    count++
    let used=0
    // Chromium and PowerPoint keep closing punctuation off the next line.
    // A comma landing at the boundary can push a whole word to a third line.
    const groups = projection ? row.match(/[《（【“‘「『〈]*.[，。！？；：、…）》】”’」』〉]*/gu) ?? [] : row
    for(const group of groups){
      let units = 0
      for (const char of group) units += /[ ilI1.,:;|!']/.test(char) ? .36 : /[a-zA-Z0-9]/.test(char) ? .65 : 1
      if(used && used+units>capacity){count++;used=0}
      used+=units
    }
  }
  return count
}

function typeset(element:Element,value:string,box:[number,number,number,number],size:number,min:number,color:string,title:boolean,projection=false) {
  const [left,top,maxWidth,height]=box
  let width=maxWidth
  const gap=title?0:9
  const spacing=title?1.22:1.42
  const padding=gap*(value.split('\n').length-1)
  while(size>min&&lines(value,width,size,projection)*size*spacing+padding>height)size--
  if(lines(value,width,size,projection)*size*spacing+padding>height)throw Error('单页文字过多，请缩短正文或拆分成更多页')
  if (projection && /[\p{Script=Han}]/u.test(value)) {
    // Keep short statements together on the screen. For longer copy,
    // balance the lines without inserting line breaks into the editable text.
    const rows = value.split('\n')
    const longest = Math.max(...rows.map(row => Array.from(row).length))
    const fit = Math.floor(width / (longest * 1.04))
    if (fit >= Math.max(min, size * .82)) size = Math.min(size, fit)
    else {
      const count = lines(value, width, size, true)
      if (count > rows.length) {
        const step = size / 2
        while (width - step >= maxWidth * .62 && lines(value, width - step, size, true) === count) width -= step
      }
    }
  }
  const content=element.content!.replace(/<p(?: [^>]*)?>/g,'<p style="font-size:'+size+'px">')
  Object.assign(element,{left,top,width,height,content,defaultColor:color,inset:[0,0,0,0],
    paragraphSpace:gap,lineHeight:spacing,odysseyBriefText:title?'title':'body'})
  if(title)element.content=content.replaceAll('px">','px"><strong>').replaceAll('</p>','</strong></p>')
}

function coverArt(): Element[]{
  // Interlocking quarter circles, using filled paths rather than a bitmap.
  const top='M0 100 C0 44.8 44.8 0 100 0 L100 100 Z'
  const bottom='M0 0 H100 C100 55.2 55.2 100 0 100 Z'
  const crescent='M0 100 C0 44.8 44.8 0 100 0 V17 C54.2 17 17 54.2 17 100 Z'
  return [ornament(661,114,277,277,'#1B4950',top),
    ornament(689,142,249,249,'#22635F',top),
    ornament(717,170,221,221,'#28887A',top),
    ornament(745,198,193,193,mint,top),
    ornament(773,226,165,165,ink,top),
    ornament(661,404,277,83,'#5FC5AA',bottom),
    ornament(661,82,58,58,'#F1C77C',crescent)]
}

export function designBriefPage(page:Page,index:number,title:string,body:string,projection=false) {
  const heading=page.elements[0], copy=page.elements[1]
  if(!heading||!copy||!title||!body)return
  const cover=index===0&&lines(title,556,30)<=2&&lines(body,551,19)<=7
  const accent=cover?mint:jade
  const master=[ornament(59,46,62,5,accent),number(index,cover)]
  if(cover){
    typeset(heading,title,[59,112,556,130],51,29,paper,true,projection)
    typeset(copy,body,[61,265,551,238],25,17,'#DCECE9',false,projection)
    master.push(...coverArt())
  }else{
    const short=lines(body,625,24)<=7&&lines(title,840,36)<=1
    typeset(heading,title,[58,83,878,99],42,26,ink,true,projection)
    master.push(ornament(60,191,878,1.5,'#B8CDC8'))
    if(short){
      // Reserve the left edge for a chapter motif. The body stays one
      // addressable text box, including after a later spoken rewrite.
      const curve='M0 100 C0 44.8 44.8 0 100 0 V24 C58 24 24 58 24 100 Z'
      for(let i=0;i<3;i++)master.push(ornament(60+i*31,250+i*31,142-i*31,142-i*31,[jade,'#51B89D','#B3E7D7'][i]!,curve))
      typeset(copy,body,[266,231,671,282],31,18,ink,false,projection)
    }else{
      typeset(copy,body,[60,222,878,299],27,16,ink,false,projection)
    }
  }
  page.background={type:'solid',color:cover?ink:paper}
  page.odysseyBrief=true
  page.elements.push(...master)
}

// Use the same two editable text elements and master geometry as other
// native decks. A dark closing slide is legible on the theater's projection.
export function designTheaterPage(page: Page, index: number, total: number, title: string, body: string) {
  const closing = total > 1 && index === total - 1
  const split = !closing && index > 0 && index % 2 === 0
  if ((!closing && !split) || lines(title, 380, 31) > 4 || lines(body, 430, 21) > 10) {
    designBriefPage(page, index, title, body, true)
    return
  }
  const color = closing ? mint : jade
  const text = closing ? paper : ink
  const heading = page.elements[0]!
  const copy = page.elements[1]!
  typeset(heading, title, [60, 132, 380, 258], 47, 27, color, true, true)
  typeset(copy, body, [495, 138, 439, 340], 28, 18, text, false, true)
  page.background = { type: 'solid', color: closing ? ink : paper }
  page.odysseyBrief = true
  page.elements.push(
    ornament(59, 46, 62, 5, color), number(index, closing),
    ornament(457, 134, 1.5, 303, closing ? '#457478' : '#B8CDC8'),
    ornament(60, 444, 64, 42, color, 'M0 40 H65 L42 0 H66 L100 50 L66 100 H42 L65 60 H0 Z'),
  )
}
