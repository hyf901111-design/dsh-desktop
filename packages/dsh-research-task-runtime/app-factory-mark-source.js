import {load} from 'cheerio'

const normalized = text => text.replace(/\s+/gu,' ').trim()
const escapeText = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const parse = html => load(html,{sourceCodeLocationInfo:true})
function unavailable() {
  throw Error('标记未对应唯一的静态文案。请用 read_source 定位生成该控件的源码，再用带 mark 编号的 patch 仅调整标记位置。')
}

// Parser offsets let a label change without serializing other markup or scripts.
function sourceLabel($,target) {
  let element
  try { element=$(target.selector) } catch { return }
  if (element.length!==1 || element[0].name!==target.tag || element.closest('head,script,style,svg,template').length ||
      element.is('html,body,canvas,select')) return

  const tag=target.tag, type=(element.attr('type') || 'text').toLowerCase()
  let attribute
  if (tag==='input' && ['checkbox','radio'].includes(type)) {
    const id=element.attr('id')
    const labels=$('label').filter((_,label)=>$(label).attr('for')!==undefined
      ? Boolean(id) && $(label).attr('for')===id
      : $(label).find('button,input,meter,output,progress,select,textarea').first()[0]===element[0])
    if (labels.length!==1) return
    element=labels
  } else if (tag==='input') {
    if (['button','submit','reset'].includes(type)) attribute='value'
    else if (['text','search','email','url','tel','password','number'].includes(type)) attribute='placeholder'
    else return
  } else if (tag==='textarea') attribute='placeholder'
  else if (tag==='img') attribute='alt'

  if (!attribute) {
    const leaves=[]
    function visit(node) {
      if (node.type==='text') {
        if (normalized(node.data)) leaves.push(node)
      } else if (node.children && !$(node).is('svg,script,style,template,[hidden],[aria-hidden="true"]')) {
        node.children.forEach(visit)
      }
    }
    element[0].children.forEach(visit)
    if (leaves.length===1) {
      const node=leaves[0]
      if (node.sourceCodeLocation) return {...node.sourceCodeLocation,value:normalized(node.data)}
      return
    }
    if (leaves.length) return
    attribute='aria-label'
  }
  const location=element[0].sourceCodeLocation?.attrs?.[attribute]
  if (location) return {...location,value:element.attr(attribute),attribute}
}

function replaceLabel(html,label,text) {
  if (typeof text!=='string' || text.length>2000 || text.includes('\0')) throw Error('标记文案须为 2000 字以内的文本。')
  const {startOffset,endOffset,attribute}=label
  let replacement=escapeText(text)
  if (attribute) replacement=attribute+'="'+replacement.replaceAll('"','&quot;')+'"'
  else {
    const original=html.slice(startOffset,endOffset)
    replacement=original.match(/^\s*/u)[0]+replacement+original.match(/\s*$/u)[0]
  }
  return html.slice(0,startOffset)+replacement+html.slice(endOffset)
}

function matchesCapture(label,target) {
  return label && (!target.text || normalized(label.value).slice(0,180)===normalized(target.text))
}

export function editFactoryMarkText(html,target,text) {
  const label=sourceLabel(parse(html),target)
  if (label && label.value===text) return html
  if (!matchesCapture(label,target)) unavailable()
  return replaceLabel(html,label,text)
}

/** A general patch may rename a marked button and also rewrite unrelated feedback.
 * Commit the actual marked labels first. Separately requested source edits can follow by mark number. */
export function projectFactoryMarkText(original,proposed,marks) {
  const before=parse(original),after=parse(proposed),changes=new Map()
  for (const mark of marks) {
    for (const [index,target] of mark.target.elements.entries()) {
      const label=sourceLabel(before,target)
      if (!matchesCapture(label,target) || changes.has(label.startOffset)) continue
      const next=sourceLabel(after,target)
      if (next && label.value!==next.value) changes.set(label.startOffset,{label,text:next.value,mark:mark.ordinal,element:index+1})
    }
  }
  if (!changes.size) return
  let html=original
  const edits=[...changes.values()].sort((a,b)=>b.label.startOffset-a.label.startOffset)
  for (const {label,text} of edits) html=replaceLabel(html,label,text)
  return {html,marks:edits.map(({mark,element})=>({mark,element})),scoped:html!==proposed}
}
