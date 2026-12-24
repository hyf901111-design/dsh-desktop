// Styles are scoped inside the same shadow root as the other marks.
export const conditionStyle=`
.where-slot{container:query / inline-size;overflow-wrap:anywhere}
.predicate-top,.predicate-row,.predicate-matches,.predicate-current,.predicate-footer,.predicate-eval,.predicate-entry,.predicate-key{display:flex;align-items:center;flex-wrap:wrap;gap:4px 9px}
.predicate-top,.predicate-current,.predicate-row,.predicate-eval,.predicate-key{justify-content:space-between}
.predicate-top b{font-size:19px;letter-spacing:-.025em;line-height:1.35;margin-right:4px}
.predicate-top .mode,.predicate-editor .mode{border:1px solid var(--rule);font-size:12px}
.predicate-editor{padding:8px 0 2px;display:grid;gap:9px;align-content:start}
.predicate-editor .predicate-row{gap:5px;border-bottom:1px solid var(--rule);padding-bottom:8px}
.predicate-editor select{max-width:100%;width:100%;font-size:12px}
.predicate-entry{gap:4px;flex:1 1 176px}
.predicate-entry:first-child{flex-basis:193px}
.predicate-entry .target-source,.predicate-entry .subject{width:90px;flex:1 1 auto}
.predicate-entry .target-source{min-width:66px}
.predicate-entry .op{flex:0 0 83px;width:83px}
.predicate-entry input{appearance:textfield;width:60px;flex:1 1 auto;min-height:29px;background:var(--sherlock-control-bg);color:inherit;font:inherit;border:1px solid var(--sherlock-control-border);border-radius:5px;padding:4px 6px}
.predicate-entry input:focus-visible{outline:2px solid var(--primary);outline-offset:-1px}
.predicate-entry input[aria-invalid=true]{border-style:dashed;border-color:currentColor}
.predicate-editor .join{width:auto;max-width:145px}
.predicate-editor [role=alert]:not(:empty){padding-inline-start:6px;border-inline-start:2px solid var(--primary)}
.predicate-footer{justify-content:flex-end;gap:5px}
.predicate-footer .apply{background:var(--wash);color:var(--sherlock-link,var(--primary));border:1px solid var(--primary);font-weight:600}
.predicate-description{font-size:12px;line-height:1.65;margin-block:5px}
.predicate-matches{gap:4px;max-height:88px;overflow:auto;scrollbar-width:thin;padding-block:3px}
.predicate-matches button{border:1px solid var(--rule);font-size:12px;max-width:100%;padding:3px 6px;min-height:25px}
.predicate-matches [aria-current=true]{font-weight:650;background:var(--wash);border-color:var(--primary)}
.predicate-scope{display:block;width:100%;cursor:crosshair;overflow:visible;touch-action:pan-y}
.predicate-cursor{pointer-events:none;stroke:currentColor;stroke-width:1;vector-effect:non-scaling-stroke}
.predicate-key{gap:10px;font-size:11px;margin-block:2px;color:var(--muted)}
.predicate-key span{max-width:46%}
.predicate-key span+span{text-align:end}
.predicate-ledger{padding:6px 0;margin:5px 0;border-block:1px solid var(--rule)}
.predicate-current{font-size:13px;margin:0 0 3px}
.predicate-current b{font-weight:630}
.predicate-eval{align-items:baseline;font-size:12px;gap:1px 7px;padding:1px 0}
.predicate-eval span[style]{border-inline-start:3px solid var(--stripe);padding-inline-start:6px}
.predicate-eval .rule-value{font-weight:610}
.predicate-eval .rule-value[data-pass=true]{color:var(--sherlock-link,var(--primary))}
.predicate-eval + .predicate-eval{margin-top:3px}
.predicate-guide{line-height:1.5;font-size:11px;color:var(--muted)}
.predicate-guide summary{cursor:pointer}
.predicate-guide[open] summary{margin-bottom:4px}
.predicate-guide p{margin:2px 0}
@container query (max-width:414px){
 .predicate-editor .predicate-entry{flex:1 1 100%}
 .predicate-footer{justify-content:space-between}
}
`

export function drawCondition(p,space,state,context) {
 const {fields,labels,time,get,peers,score}=space
 const {el,btn,named,pick,vec,fmt,pigment,cleanRules,choose,current,person,active,navigate,edit,commit}=context
 const focused=time?current:person
 const finite=Number.isFinite
 const signs={gt:'>',gte:'≥',lt:'<',lte:'≤'}
 const captions={gt:'高于',gte:'不低于',lt:'低于',lte:'不高于'}
 const ops=Object.keys(signs)
 const title=f=>f.name+(f.unit?' ('+f.unit+')':'')
 const exact=(v,u)=>!finite(v)?'缺测':String(v)+(u&&u!=='%'?' ':'')+u
 const summary=(v,u)=>!finite(v)?'缺测':fmt(v)+(u&&u!=='%'?' ':'')+u
 const evaluation=score(state.rules)
 const empty=()=>({a:(fields.find(f=>f.m===active&&(!time||f.s===person))||fields[0]).key,op:'gt',b:''})
 const editRules=()=>{
  const value=state.rules&&score(state.rules)?state.rules:undefined
  state.draft={join:value?.join??'all',rows:value?value.rows.map(r=>({...r})):[empty()]}
  edit('where-left-0')
 }
 const apply=(rules)=>{
  const result=score(rules)
  if(!result)return
  state.draft=undefined
  state.rules=rules
  commit(result)
 }
 const head=el(p,'div','predicate-top')
 if(state.draft){
  el(head,'strong','',time?'筛选时段':'筛选记录')
  btn(head,'link','取消',()=>{state.draft=undefined;edit('where-edit')},'where-cancel')
  const {rows}=state.draft
  const sheet=el(p,'div','predicate-editor')
  const change=key=>edit(key)
  const update=()=>{
   const outcome=check()
   preview.textContent=outcome?outcome.hits.length+' / '+labels.length+' 符合':''
   alert.textContent=''
  }
  rows.forEach((r,i)=>{
   const box=el(sheet,'div','predicate-row')
   const a=get(r.a)||fields[0],other=peers(a)
   const left=el(box,'div','predicate-entry')
   const target='where-left-'+i
   const label='条件'+(i+1)
   const which=pick(left,fields.map(title),fields.indexOf(a),label+'的指标',j=>{
    const field=fields[j]
    r.a=field.key
    // A threshold is meaningful only in this unit. Do not silently
    // reinterpret wind as temperature or dollars as a percentage.
    if(Array.isArray(r.b)?!peers(field).includes(get(r.b)):field.unit!==a.unit||field.m!==a.m)r.b=''
    change(target)
   },target)
   which.className='subject'
   const op=pick(left,ops.map(k=>captions[k]),ops.indexOf(r.op),label+'的关系',j=>{r.op=ops[j];update()},'where-op-'+i)
   op.className='op'
   const right=el(box,'div','predicate-entry')
   const isField=Array.isArray(r.b)
   if(other.length){
    const key='where-peer-'+i
    pick(right,['数值',...other.map(f=>f.name)],isField?1+other.indexOf(get(r.b)):0,label+'的参照',j=>{
     r.b=j?other[j-1].key:''
     change(j?key:'where-value-'+i)
    },key).className='target-source'
   }
   if(!isField){
    const input=named(el(right,'input'),label+'的数值'+(a.unit?'，单位'+a.unit:''))
    input.value=String(r.b)
    input.inputMode='decimal'
    input.placeholder='填数值'
    input.autocomplete='off'
    input.maxLength=30
    input.dataset.key='where-value-'+i
    input.addEventListener('input',()=>{
     r.b=input.value
     input.removeAttribute('aria-invalid')
     update()
    })
    input.addEventListener('keydown',e=>{
     if(!e.isComposing&&e.key==='Enter'){e.preventDefault();confirm()}
    })
    if(a.unit)el(right,'span','hint',a.unit)
   }
   if(rows.length>1)named(btn(right,'square','×',()=>{
    rows.splice(i,1)
    change('where-left-'+Math.min(i,rows.length-1))
   },'where-remove-'+i),'移除'+label)
  })
  const selection=el(sheet,'div','predicate-top')
  if(rows.length>1)pick(selection,['同时符合','任一符合'],state.draft.join==='any'?1:0,'多项条件的组合方式',i=>{
   state.draft.join=i?'any':'all';update()
  },'where-join').className='join'
  if(rows.length<3)btn(selection,'link','＋ 加条件',()=>{
   rows.push(empty())
   change('where-left-'+(rows.length-1))
  },'where-add')
  const preview=el(selection,'span','hint')
  preview.setAttribute('aria-live','polite')
  const alert=el(sheet,'div','hint')
  alert.setAttribute('role','alert')
  const footer=el(sheet,'div','predicate-footer')
  if(state.defaults)btn(footer,'link','恢复原条件',()=>apply(state.defaults),'where-reset')
  const read=()=>{
   const result=[]
   for(const r of rows){
    const raw=String(r.b).trim().normalize('NFKC').replace(/−/gu,'-')
    if(!Array.isArray(r.b)&&!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(raw))return
    const b=Array.isArray(r.b)?r.b:Number(raw)
    if(!Array.isArray(b)&&(!finite(b)||Math.abs(b)>Number.MAX_SAFE_INTEGER||b===0&&/[1-9]/u.test(raw.split(/[eE]/u)[0])))return
    result.push({a:r.a,op:r.op,b})
   }
   return cleanRules({rows:result,join:state.draft.join})
  }
  const check=()=>score(read())
  const confirm=()=>{
   const next=read()
   if(next&&score(next))return apply(next)
   const empty=[...sheet.querySelectorAll('input')].find(input=>!input.value.trim()||!finite(Number(input.value)))
   alert.textContent=empty?'请填写有效数值，单位已标在输入框旁。':'请核对条件是否重复，数值是否有效。'
   if(empty){empty.setAttribute('aria-invalid','true');empty.focus()}
  }
  btn(footer,'apply','应用条件',confirm,'where-apply')
  update()
  return
 }
 if(!evaluation){
  el(head,'strong','','按条件查看')
  btn(head,'mode','设置条件',editRules,'where-edit')
  el(p,'div','hint',state.rules?'当前字段或单位已经变化，请重新选择条件。':
   time?'选择同一期的参照对象或输入数值，定位符合条件的日期。':'选择数值列并设置条件，查找符合的记录。')
  return
 }
 const {rows,hits,unknown,status}=evaluation
 const total=el(head,'div','')
 el(total,'b','',hits.length+' / '+labels.length)
 el(total,'span','hint',time?'期符合':'项符合')
 if(unknown.length)el(total,'span','hint',' · '+unknown.length+' 项待核')
 const label=row=>row.a.name+' '+signs[row.op]+' '+(row.other?row.other.name:exact(row.b[0],row.a.unit))
 el(context.locations?head:p,'div','predicate-description',rows.map(label).join(state.rules.join==='any'?'　或　':'　且　'))
 btn(head,'mode','调整条件',editRules,'where-edit')
 if(!time&&context.locations){context.locations(p,evaluation);return}
 const verdict=v=>v===null?'缺测':v?'符合':'未满足'
 const jump=j=>{
  if(j===undefined)return
  choose(time?rows[0].a.s:j,time?j:undefined)
 }
 const n=labels.length
 let cursor,chart
 if(time){
  const width=720,step=width/n,h=rows.length===1?106:59,base=h*rows.length
  const x=j=>(j+.5)*step
  const plot=vec(p,'svg',{class:'predicate-scope',viewBox:'0 0 '+width+' '+(base+15),preserveAspectRatio:'none',
   height:base+15,'aria-hidden':true})
  const grid=(y,css,attrs={})=>vec(plot,'line',{x1:0,x2:width,y1:y,y2:y,stroke:css,'vector-effect':'non-scaling-stroke',...attrs})
  rows.forEach((row,lane)=>{
   const offset=h*(lane+.5)
   const delta=row.a.values.map((v,i)=>row.results[i]===null?null:v-row.b[i])
   const max=Math.max(0,...delta.filter(finite).map(Math.abs))
   grid(offset,'var(--rule)')
   for(let j=0;j<n;j++){
    const v=delta[j],w=Math.max(.65,Math.min(step*.76,49))
    if(!finite(v)){
     vec(plot,'path',{d:'M'+(x(j)-w*.4)+' '+(offset-4)+'l'+w*.8+' 8','vector-effect':'non-scaling-stroke',stroke:'var(--muted)',fill:'none'})
     continue
    }
    const size=Math.max(1.6,max?(h*.5-5)*Math.abs(v)/max:0)
    const color=row.results[j]?pigment(lane):'var(--muted)'
    vec(plot,'rect',{x:x(j)-w/2,y:v>0?offset-size:v<0?offset:offset-size/2,width:w,height:size,rx:Math.min(w*.14,2),
      fill:color,opacity:row.results[j]?1:.36})
   }
  })
  const bottom=base+4
  status.forEach((v,j)=>{
   if(v!==false)vec(plot,'rect',{x:j*step+.1,y:bottom,width:Math.max(.5,step-.2),height:6,
      fill:v?'var(--primary)':'var(--muted)',opacity:v ? .9 : .4})
  })
  cursor=vec(plot,'line',{x1:x(focused),x2:x(focused),y1:0,y2:bottom+7,class:'predicate-cursor'})
  chart={plot,x}
  const dates=el(p,'div','predicate-key')
  el(dates,'span','',labels[0])
  el(dates,'span','',labels.at(-1))
 }
 const ledger=el(p,'div','predicate-ledger')
 ledger.dataset.key='where-ledger'
 const at=el(ledger,'div','predicate-current')
 const item=el(at,'b')
 const stateLabel=el(at,'span','hint')
 const inspect=rows.map((row,i)=>{
  const pair=el(ledger,'div','predicate-eval')
  const tag=el(pair,'span','')
  if(time)tag.style.setProperty('--stripe',pigment(i))
  tag.textContent=row.a.name+(row.other?' − '+row.other.name:'')
  const right=el(pair,'span','rule-value')
  return j=>{
   right.dataset.pass=String(row.results[j]===true)
   const delta=row.results[j]===null?NaN:row.a.values[j]-row.b[j]
   const unit=row.a.unit==='%'?'百分点':row.a.unit
   const v=row.other?delta:row.a.values[j]
   const raw=exact(row.a.values[j],row.a.unit)
   const ref=exact(row.b[j],row.a.unit)
   const u=row.other?unit:row.a.unit
   let result=summary(v,u)
   // A displayed tie must never contradict the unrounded comparison.
   if(!row.other&&finite(v)&&v!==row.b[j]&&fmt(v)===fmt(row.b[j]))result=raw
   if(row.other&&finite(v)&&v>0)result='+'+result
   right.textContent=result+' · '+verdict(row.results[j])
   right.title=raw+' 与 '+ref
  }
 })
 const lines=el(p,'details','predicate-guide')
 el(lines,'summary','',time?'核对原值与读图方法':'核对原值与判断方法')
 const values=el(lines,'div')
 el(lines,'p','','条件用原值判断。'+(time?'各行按各自尺度显示左项减去参照的差，上正下负。实色为该行符合，底部色条为组合结果。':'')+
  '缺测不按零计算。')
 let view=-1
 const show=j=>{
  if(j===view)return
  view=j
  if(cursor){
   const x=chart.x(j)
   cursor.setAttribute('x1',x)
   cursor.setAttribute('x2',x)
  }
  item.textContent=labels[j]
  stateLabel.textContent=(j===focused?'已选':'预览')+' · '+verdict(status[j])
  values.replaceChildren()
  for(const [i,row] of rows.entries()){
   inspect[i](j)
   el(values,'p','',row.a.name+' '+exact(row.a.values[j],row.a.unit)+' ／ '+
     (row.other?row.other.name:'设定值')+' '+exact(row.b[j],row.a.unit))
  }
 }
 show(focused)
 if(chart){
  const point=e=>{
   const rect=chart.plot.getBoundingClientRect()
   return rect.width?Math.max(0,Math.min(n-1,Math.floor((e.clientX-rect.left)/rect.width*n))):focused
  }
  chart.plot.addEventListener('pointermove',e=>show(point(e)))
  chart.plot.addEventListener('pointerleave',()=>show(focused))
  chart.plot.addEventListener('click',e=>jump(point(e)))
  ledger.tabIndex=0
  ledger.setAttribute('role','group')
  ledger.setAttribute('aria-label','左右键逐期查看，Home 到开始，End 到末期')
  ledger.addEventListener('keydown',navigate)
 }
 if(!hits.length){
  el(p,'div','predicate-description',unknown.length?'当前没有明确符合的记录，另有缺测项。':'本期没有满足条件的记录。')
  return
 }
 const matches=el(p,'div','predicate-matches')
 matches.setAttribute('aria-label',time?'符合的时段':'符合的记录')
 matches.setAttribute('role','group')
 for(const i of hits){
  const sameDay=time&&/^\d{4}-\d\d-\d\d \d\d:\d\d$/u.test(labels[i])&&labels[0].slice(0,10)===labels.at(-1).slice(0,10)
  const text=sameDay?labels[i].slice(-5):labels[i]
  const control=btn(matches,'',text,()=>jump(i),'where-hit-'+i)
  control.title=labels[i]
  if(!time&&labels.indexOf(text)!==labels.lastIndexOf(text))control.textContent+=' · '+(i+1)
  control.setAttribute('aria-current',String(i===focused))
 }
}
