// Geometry is normalized to the canvas, except for font sizes (pixels).
// Accept a single title group only. Independent columns, long-form copy and
// rotated compositions need the normal visual layer editor.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi,n))
const area = box => box.width * box.height
const right = box => box.x + box.width
const bottom = box => box.y + box.height
function overlap(a,b,gap = 0) {
  return Math.max(0, Math.min(right(a), right(b)+gap)-Math.max(a.x,b.x-gap)) *
    Math.max(0, Math.min(bottom(a),bottom(b)+gap)-Math.max(a.y,b.y-gap))
}
const patch = (layer,rect) => ({target:layer.key,...rect})

export function titleGroup(factory) {
  const {targetLayers:layers,width,height} = factory
  if (!layers?.length || layers.length > 10 || layers[0].kind !== 'image' || !(width>0 && height>0)) return
  const text = [], marks = [], shapes = []
  for (const {kind,key,description} of layers) {
    let layer
    try { layer = JSON.parse(description) } catch { return }
    if (!layer || layer.rotation || ![layer.x,layer.y,layer.width].every(Number.isFinite) || layer.width<=0) return
    layer.key = key
    if (kind==='text') {
      if (layer.align && !['left','center','right'].includes(layer.align)) return
      if (!Number.isFinite(layer.fontSize) || layer.fontSize<8 || layer.fontSize>600 ||
          typeof layer.content!=='string' || !layer.content.trim() || /[\r\n\t]/u.test(layer.content) ||
          layer.content.length>60) return
      text.push(layer)
    } else {
      if (!Number.isFinite(layer.height) || layer.height<=0) return
      if (kind==='shape') shapes.push(layer)
      if (kind==='brand') marks.push(layer)
    }
  }
  if (!text.length || text.length>4 || marks.length>3 || shapes.length>2) return
  text.sort((a,b) => a.y-b.y)
  shapes.sort((a,b) => area(b)-area(a))
  const panel = shapes[0]?.height >= .04 ? shapes.shift() : undefined
  const line = shapes[0]
  if (panel && (panel.key>Math.min(...text.map(t=>t.key)) || line && line.key<panel.key) ||
      line && (line.height>.035 || line.width<line.height*2) || shapes.length>1) return
  if (text.some((t,i)=> i && t.y-text[i-1].y<.01 && Math.abs(t.x-text[i-1].x)>.15)) return
  return {width,height,photo:layers[0],text,panel,line,marks}
}

// Shift the crop within the source when centering would cut off a subject.
function cropOrigin(length,start,end) {
  const centered = (1-length)/2
  const low = Math.max(1-length,-start*length)
  const high = Math.min(0,1-end*length)
  return low<=high ? clamp(centered,low,high) : clamp(.5-(start+end)*length/2,1-length,0)
}

export function coverFrame(group,source,boxes) {
  const ratio = (source.width/source.height)*(group.height/group.width)
  if (!Number.isFinite(ratio) || ratio<1/8 || ratio>8) return
  const width = Math.max(1,ratio), height = Math.max(1,1/ratio)
  const hard = boxes.filter(b=>!b.soft)
  const x = cropOrigin(width, Math.min(1,...hard.map(b=>b.x)), Math.max(0,...hard.map(right)))
  const y = cropOrigin(height, Math.min(1,...hard.map(b=>b.y)), Math.max(0,...hard.map(bottom)))
  const centered = x===(1-width)/2 && y===(1-height)/2
  if (!centered && width>2) return
  return {
    edit:patch(group.photo,centered ? {cover:true} : {x,y,width}),
    boxes:boxes.map(b=>({...b,x:x+b.x*width,y:y+b.y*height,width:b.width*width,height:b.height*height})),
  }
}

// Conservative one-line advances. Never squeeze a long title into a narrow
// space where it would wrap underneath the next editable text layer.
function advance(text) {
  return [...text].reduce((s,c)=>s+(/[a-z0-9 .,;:!]/u.test(c) ? .67 : 1.05),.12)
}

function measure(group,scale,wide) {
  const {width,height,text,line,panel} = group
  const narrow = wide==='column'
  const inset = narrow ? .02 : wide ? .065 : .035
  const sizes = text.map(t => Math.max(8,Math.round(t.fontSize*scale)))
  const required = Math.max(...text.map((t,i)=>advance(t.content)*sizes[i]/width))
  const w = narrow ? .19 : wide ? 1 : Math.max(.18,required+2*inset)
  if (!narrow && (required>w-2*inset || !wide && w>.9)) return
  // Only use automatic multi-line columns for short, breakable CJK titles.
  if (narrow && text.some(t=>!/^[\p{Script=Han}，、。！？]+$/u.test(t.content))) return
  const gap = clamp(Math.min(...sizes)*.48/height,.008,.026)
  const pad = clamp(gap*1.75,.016,.035)
  let y = pad
  const items = []
  if (line) {
    const h = clamp(line.height,.005,.02)
    items.push(patch(line,{x:inset,y,width:clamp(line.width,.04,w-2*inset),height:h}))
    y += h+gap
  }
  for (const [i,t] of text.entries()) {
    items.push(patch(t,{x:inset,y,width:w-2*inset,fontSize:sizes[i],align:text[0].align??'left'}))
    const perLine = Math.floor((w-2*inset)*width/(sizes[i]*1.05))
    if (narrow && perLine<2) return
    const lines = narrow ? Math.ceil([...t.content].length/perLine) : 1
    y += lines*Math.ceil(sizes[i]*1.2)/height + gap
  }
  const h = y-gap+pad
  if (h>.64) return
  if (panel) items.unshift(patch(panel,{x:0,y:0,width:w,height:h}))
  return {width:w,height:h,items}
}

function placeMark(mark,occupied,soft) {
  let best
  const flush = mark.content==='container-left' || mark.content==='container-right'
  for (const scale of [1,.8,.6,.45]) {
    const width = mark.width*scale, height = mark.height*scale
    if (Math.min(width,height)<.005 || Math.max(width,height)>.95) continue
    const lastX = 1-width, lastY = 1-height
    const margin = flush ? 0 : .035
    const xs = [margin,lastX-margin]
    if (!flush) xs.push(lastX/2)
    for (const x of xs) for (const y of [.035,lastY-.035,clamp(mark.y,.035,lastY-.035),lastY/2]) {
      const rect = {x,y,width,height}
      if (x<0 || y<0 || right(rect)>1 || bottom(rect)>1 || occupied.some(b=>overlap(rect,b,.014))) continue
      const cost = 1-scale + Math.abs(x-mark.x)*.4 + Math.abs(y-mark.y)*.45 +
        soft.reduce((s,b)=>s+overlap(rect,b)/area(rect)*.2,0)
      if (!best || cost<best.cost) best={rect,cost}
    }
  }
  return best
}

function candidate(group,frame,block,x,y,slot,cost) {
  const {width,height,items} = block
  const rect = {x,y,width,height}
  const hard = frame.boxes.filter(b=>!b.soft), soft = frame.boxes.filter(b=>b.soft)
  if (hard.some(b=>overlap(block.textBounds ?? rect,b,block.textBounds ? .002 : .016))) return
  for (const b of soft) cost += overlap(rect,b)/area(rect)*.38
  const occupied = [...hard,block.textBounds ?? rect]
  const edits = [frame.edit,...items.map(item=>({...item,x:item.x+x,y:item.y+y}))]
  for (const mark of group.marks) {
    const fit = placeMark(mark,occupied,soft)
    if (!fit) return
    cost += fit.cost*.55
    occupied.push(fit.rect)
    edits.push(patch(mark,fit.rect))
  }
  return {slot,rect,edits,cost}
}

// When a wide group would be cropped in portrait cover mode, fit the group
// horizontally and extend the existing backing panel into the remaining space.
// Overlap the photo edge by one pixel to avoid a transparent seam.
function splitBand(group,source,subjects,top) {
  if (!group.panel) return
  const block = measure(group,1,true)
  const ratio = source.width/source.height*group.height/group.width
  if (!block || ratio<=1) return
  const hard = subjects.filter(b=>!b.soft)
  const left = Math.min(1,...hard.map(b=>b.x)), end = Math.max(0,...hard.map(right))
  const limit = Math.min(2,1/Math.min(1,end-left+.04))
  const width = clamp(ratio*(1-block.height-.02),1,limit)
  const height = width/ratio
  const band = 1-height+1/group.height
  if (band<block.height || band>.62 || !Number.isFinite(band)) return
  const x = cropOrigin(width,left,end), y = top ? 1-height : 0
  const frame = {edit:patch(group.photo,{x,y,width}),
    boxes:subjects.map(b=>({...b,x:x+b.x*width,y:y+b.y*height,width:b.width*width,height:b.height*height}))}
  // Marks can share a large dedicated band above/below the title, even
  // when there is no empty space at all in the photo.
  const extra = band-block.height
  const offset = extra>.1 && group.marks.length ? (top ? extra : 0) : extra/2
  block.textBounds = {x:0,y:(top?0:1-band)+offset,width:1,height:block.height}
  block.items = block.items.map((item,index)=>index ? {...item,y:item.y+offset} : {...item,height:band})
  block.height = band
  return candidate(group,frame,block,0,top ? 0 : 1-band,top ? 'top' : 'bottom',top ? .2 : 0)
}

export function layoutOptions(group,source,subjects) {
  const frame = coverFrame(group,source,subjects)
  const split = () => [false,true].map(top=>splitBand(group,source,subjects,top)).filter(Boolean)
  if (!frame || frame.boxes.some(b=>!b.soft && (b.x<-.001 || b.y<-.001 || right(b)>1.001 || bottom(b)>1.001))) return split()
  const anchor = group.panel ?? group.text[0]
  const widePreferred = anchor.width>=.72
  const options = new Map()
  for (const scale of [1,.9,.8,.7,.6]) for (const mode of [true,false,'column']) {
    const wide = mode===true
    const block = measure(group,scale,mode)
    if (!block) continue
    const {width,height} = block
    const margin = wide && group.panel ? 0 : .025
    const xs = wide ? [['',0]] : [['-left',margin],['-right',1-width-margin]]
    const ys = [['bottom',1-height-margin],['top',margin],['middle',(1-height)/2]]
    for (const [vertical,y] of ys) for (const [side,x] of xs) {
      const slot = vertical+side
      const cost = (1-scale)*2 + Math.abs(y-anchor.y)*.55 + (wide===widePreferred ? 0 : .3) +
        (vertical==='middle' ? .35 : 0) + (wide ? 0 : Math.abs(x-anchor.x)*.15) + (mode==='column' ? 1 : 0)
      if (cost>=(options.get(slot)?.cost??Infinity)) continue
      const plan = candidate(group,frame,block,x,y,slot,cost)
      if (plan && plan.cost<(options.get(slot)?.cost??Infinity)) options.set(slot,plan)
    }
  }
  return options.size ? [...options.values()].sort((a,b)=>a.cost-b.cost) : split()
}
