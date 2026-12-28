// Serialized only by the trusted Cartesian renderer. The values, labels and
// original series order belong to the verified chart, including absent cells.
// No external scripts, dynamic HTML or second copy of the observations.
export function installChartComparison(spec,svg,seriesNames,unit,focusRow,currentRow){
  const rows=spec.labels.length,columns=spec.series.length
  const figure=svg.parentElement,context=figure.querySelector('.chart-context')
  if (!context || !['groupedBar','line'].includes(spec.variant) || rows<4 || columns<2 ||
      rows*columns>600 || figure.querySelector('.comparison-switch'))return
  const values=spec.series.flatMap(s=>s.values).filter(Number.isFinite)
  if(!values.length)return
  const max=Math.max(...values.map(Math.abs))
  const signed=values.some(v=>v<0)
  const rowNames=spec.labels
  const calendar=rowNames.every(s=>/^\d{4}(?:[-/]\d\d(?:[-/]\d\d)?)?$/u.test(s))
  const years=calendar&&rowNames.every(s=>s.length===4)
  const delta=years&&spec.variant==='groupedBar'&&seriesNames.every(name=>/\S\s+−\s+\S/u.test(name))
  const make=(tag,cls,text)=>{
    const el=document.createElement(tag)
    if(cls)el.className=cls
    if(text!==undefined)el.textContent=text
    return el
  }
  const style=make('style')
  style.textContent=`
  .chart-context:has(.comparison-switch){display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:0 0 4px;min-width:0}
  .comparison-switch{order:-1;display:inline-flex;align-items:center;padding:2px;border-radius:7px;background:var(--sherlock-surface-muted);font-size:12px;line-height:18px}
  .comparison-switch button{border:1px solid transparent;border-radius:5px;color:var(--sherlock-muted);padding:2px 9px;font:inherit;font-weight:500;cursor:pointer;background:none;white-space:nowrap}
  .comparison-switch button:hover{color:var(--sherlock-text)}
  @layer ework-workbench{
    body .comparison-switch button[aria-pressed=false]{background:var(--sherlock-surface-muted)!important;color:var(--sherlock-text)!important;border-color:transparent!important}
    body .comparison-switch button[aria-pressed=false]:hover{background:var(--sherlock-row-selected)!important}
    body .comparison-map tbody tr{background:var(--sherlock-surface)!important}
    body .comparison-map tbody th{background:var(--sherlock-surface)!important}
    body .comparison-map tbody td[data-empty]{background:repeating-linear-gradient(135deg,transparent 0 4px,var(--sherlock-border) 4px 5px)!important}
  }
  .comparison-switch [aria-pressed=true]{background:var(--sherlock-surface);color:var(--sherlock-text);border-color:var(--sherlock-border);box-shadow:0 1px 2px #00000008}
  .comparison-switch button:focus-visible,.comparison-map:focus-within{outline:2px solid var(--sherlock-chart-1);outline-offset:-1px}
  figure[data-comparison]>.chart-context{grid-column:1/-1}
  figure[data-comparison]>:is(.legend,svg.template-chart,.chart-readout),figure:not([data-comparison])>.comparison-grid,figure:not([data-comparison]) .comparison-key{display:none!important}
  .comparison-key{margin-inline-start:auto;font-size:11px;display:flex;align-items:center;gap:5px}
  .comparison-key i{width:38px;height:7px;border-radius:2px;background:linear-gradient(to right,var(--cool),var(--sherlock-surface-muted),var(--warm))}
  .comparison-grid,.comparison-key{--cool:#168b86;--warm:#d2763a}
  .comparison-key:not([data-signed]) i{background:linear-gradient(to right,var(--sherlock-surface-muted),var(--warm))}
  .comparison-grid{min-width:0;grid-column:1/-1;margin-top:4px;order:0;color:var(--sherlock-text);font-size:12px}
  figure[data-comparison]>figcaption{order:1}
  .comparison-map{position:relative;overflow:auto;max-width:100%;scrollbar-width:thin;border:1px solid var(--sherlock-border);border-radius:7px;scroll-padding:38px 4px 5px 69px}
  .comparison-map table{border-spacing:0;border-collapse:separate;width:100%;table-layout:fixed;font:inherit;font-variant-numeric:tabular-nums}
  .comparison-map th,.comparison-map td{padding:5px 6px;line-height:17px;text-align:right}
  .comparison-map th{background:var(--sherlock-surface);font-size:11px;color:var(--sherlock-muted);font-weight:500}
  .comparison-map tr>th:first-child{position:sticky;left:0;z-index:1;box-shadow:1px 0 var(--sherlock-border);text-align:left}
  .comparison-map thead th{position:sticky;top:0;z-index:2;background:var(--sherlock-surface-muted);color:var(--sherlock-text);overflow-wrap:anywhere;white-space:normal;text-align:center}
  .comparison-map thead tr>th:first-child{z-index:3}
  .comparison-map td{border-right:1px solid var(--sherlock-surface);border-bottom:1px solid var(--sherlock-surface);cursor:pointer;white-space:nowrap;text-align:center}
  .comparison-map tbody tr:last-child>*{border-bottom:0}
  .comparison-map td[data-empty]{color:var(--sherlock-muted);background:repeating-linear-gradient(135deg,transparent 0 4px,var(--sherlock-border) 4px 5px)}
  .comparison-map tr:has([aria-selected=true]) th,.comparison-map [data-active]{color:var(--sherlock-text);font-weight:650}
  .comparison-map td[aria-selected=true]{outline:1.5px solid var(--sherlock-text);outline-offset:-2px;border-radius:4px;font-weight:650}
  .comparison-map td:hover{box-shadow:inset 0 0 0 1px var(--sherlock-muted)}
  .comparison-value{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 12px;padding-top:6px;font-size:12px;font-variant-numeric:tabular-nums;color:var(--sherlock-muted);overflow-wrap:anywhere}
  .comparison-value strong{color:var(--sherlock-text);font-weight:650}
  `
  document.head.append(style)
  const controls=make('div','comparison-switch'),chart=make('button','','图表'),matrix=make('button','','矩阵')
  controls.setAttribute('role','group')
  controls.setAttribute('aria-label','对比视图')
  chart.type=matrix.type='button'
  controls.append(chart,matrix)
  const key=make('span','comparison-key')
  if(signed)key.dataset.signed=''
  key.append(signed?'负':'低', make('i'),signed?'正':'高')
  key.title=signed?'同一色阶，深浅表示与零的距离':'同一色阶，深浅表示数值大小'
  context.append(controls,key)
  const stack=make('div','comparison-grid'),map=make('div','comparison-map'),value=make('div','comparison-value')
  const name=make('span'),detail=make('strong')
  value.append(name,detail)
  value.setAttribute('aria-live','polite')
  stack.append(map,value)
  figure.append(stack)
  const brief=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:5,signDisplay:signed?'exceptZero':'auto'})
  const reading=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:7,signDisplay:signed?'exceptZero':'auto'})
  const number=v=>!Number.isFinite(v)?'—':(Math.abs(v)>=1e6 || v!==0&&Math.abs(v)<.001)?
    v.toExponential(2):brief.format(v)
  const full=v=>!Number.isFinite(v)?'来源缺失':String(v)+(unit?' '+unit:'')
  let active=false, built=false, cell, column=0
  const position=(r,c,move)=>{
    const row=Math.min(rows-1,Math.max(0,r))
    column=Math.min(columns-1,Math.max(0,c))
    const grid=map.firstElementChild
    const next=grid.rows[row+1].cells[column+1]
    if(next===cell&&!move)return
    if(cell)cell.removeAttribute('aria-selected')
    cell=next
    cell.setAttribute('aria-selected','true')
    grid.setAttribute('aria-activedescendant',cell.id)
    for(const header of grid.rows[0].cells)header.toggleAttribute('data-active',header.cellIndex===column+1)
    name.textContent=rowNames[row]+' · '+seriesNames[column]
    const raw=spec.series[column].values[row]
    detail.title=full(raw)
    detail.textContent=Number.isFinite(raw)?reading.format(raw)+(unit?' '+unit:''):detail.title
    focusRow(row)
    if(!move)return
    const rect=cell.getBoundingClientRect(),clip=map.getBoundingClientRect()
    const left=grid.rows[row+1].cells[0].getBoundingClientRect().right
    // Only the header cells stick. The row itself scrolls away.
    const top=grid.rows[0].cells[0].getBoundingClientRect().bottom
    const bottom=clip.top+map.clientTop+map.clientHeight
    if(rect.left<left)map.scrollLeft+=rect.left-left-1
    else if(rect.right>clip.right)map.scrollLeft+=rect.right-clip.right+2
    if(rect.top<top)map.scrollTop+=rect.top-top
    else if(rect.bottom>bottom)map.scrollTop+=rect.bottom-bottom
  }
  // The human-readable series headings can be shortened. Cross the chart
  // boundary only by the original, unique name and only on explicit input.
  const linked=()=>document.body.hasAttribute('data-reading-mounted')
  const announce=()=>{
    if(linked())svg.dispatchEvent(new CustomEvent('sherlock-chart-subject',
      {detail:spec.series[column].name,bubbles:true}))
  }
  svg.addEventListener('sherlock-reading-subject',event=>{
    if(event.target!==svg||!linked())return
    const i=spec.series.findIndex(s=>s.name===event.detail)
    if(i<0||i===column||spec.series.some((s,k)=>k!==i&&s.name===event.detail))return
    column=i
    if(active)position(currentRow(),column,true)
  })
  const build=()=>{
    const grid=make('table'),head=grid.createTHead().insertRow(),body=grid.createTBody()
    const labelWidth=years?54:calendar?90:Math.min(145,Math.max(62,...rowNames.map(s=>Array.from(s).length*12+14)))
    const first=make('th','',years?'年份':calendar?'日期':'分类')
    first.scope='col'
    first.style.width=labelWidth+'px'
    head.append(first)
    for (const label of seriesNames) {
      const th=make('th','',label)
      th.scope='col'
      head.append(th)
    }
    const minCell=Math.max(68,...values.map(v=>number(v).length*7+15))
    grid.style.minWidth=(labelWidth+minCell*columns)+'px'
    for(const [i,label] of rowNames.entries()){
      const tr=body.insertRow(),th=make('th','',label)
      th.scope='row'
      th.style.whiteSpace='normal'
      th.style.overflowWrap='anywhere'
      tr.append(th)
      for(const [s,series] of spec.series.entries()){
        const raw=series.values[i],td=tr.insertCell()
        td.id='comparison-'+i+'-'+s
        td.setAttribute('role','gridcell')
        td.textContent=number(raw)
        td.title=label+' · '+seriesNames[s]+' · '+full(raw)
        td.setAttribute('aria-label',td.title)
        if(!Number.isFinite(raw))td.dataset.empty=''
        else if(raw!==0&&max){
          const intensity=5+Math.abs(raw)/max*32
          td.style.setProperty('background-color','color-mix(in srgb, var('+(raw<0?'--cool':'--warm')+') '+intensity+'%, var(--sherlock-surface))','important')
        }
      }
    }
    grid.setAttribute('role','grid')
    grid.setAttribute('aria-label',spec.title+'，方向键选择，回车查看图表')
    grid.tabIndex=0
    map.append(grid)
    grid.addEventListener('click',event=>{
      const td=event.target.closest('td')
      if(!td)return
      grid.focus({preventScroll:true})
      position(td.parentNode.sectionRowIndex,td.cellIndex-1,false)
      announce()
    })
    const arrows={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}
    grid.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey)return
      const key=event.key
      if(key==='Enter'){
        event.preventDefault()
        show(false)
        svg.focus({preventScroll:true})
        return
      }
      const offset=Object.hasOwn(arrows,key)&&arrows[key]
      if(!offset&&key!=='Home'&&key!=='End')return
      event.preventDefault()
      if(offset)position(currentRow()+offset[0],column+offset[1],true)
      else position(key==='Home'?0:rows-1,column,true)
      announce()
    })
    built=true
  }
  const show=useGrid=>{
    active=useGrid
    figure.toggleAttribute('data-comparison',active)
    matrix.setAttribute('aria-pressed',String(active))
    chart.setAttribute('aria-pressed',String(!active))
    if(active&&!built)build()
    if(active)position(currentRow(),column,true)
    window.dispatchEvent(new Event('sherlock-presentation-change'))
  }
  chart.addEventListener('click',()=>show(false))
  matrix.addEventListener('click',()=>show(true))
  // An annual matrix of pairwise differences is usually too dense as a
  // cluster of small bars. Keep the original chart directly accessible.
  show(delta && rows*columns>=18)
  return align => {
    if(!active)return false
    if(align===true)position(currentRow(),column,true)
    // In a workbench the tab bar, price readout and table
    // disclosure vary with the selected date and available width. Measure
    // their actual space, including the two map borders, instead of
    // reserving a fixed footer or counting the current scroll displacement.
    let space=window.innerHeight-map.getBoundingClientRect().top-89,edges=0
    if(map.clientHeight&&(document.body.hasAttribute('data-reading-integrated')||
        getComputedStyle(figure).getPropertyValue('--workbench-fit-chart').trim()==='1')){
      const rect=map.getBoundingClientRect()
      space=window.innerHeight-document.body.getBoundingClientRect().height+map.clientHeight
      if(getComputedStyle(map).boxSizing==='border-box')edges=rect.height-map.clientHeight
    }
    // Use complete source rows for both the host's preferred size and the
    // available space. A wrapped header or category can change the stride.
    const grid=map.firstElementChild
    const head=grid.rows[0].getBoundingClientRect()
    const available=Math.max(158,Math.min(320,space))
    let full=0,fit=0
    for(const row of grid.tBodies[0].rows){
      const bottom=Math.round(row.getBoundingClientRect().bottom-head.top)
      if(bottom>320)break
      full=bottom
      if(bottom<=available+.5)fit=bottom
    }
    const headSize=Math.round(head.height)+'px'
    if(map.style.getPropertyValue('--map-head')!==headSize)map.style.setProperty('--map-head',headSize)
    const height=String(full||320)
    if(map.dataset.rowsHeight!==height)map.dataset.rowsHeight=height
    const size=(fit||available)+edges+'px'
    if(map.style.maxHeight!==size){
      map.style.maxHeight=size
      position(currentRow(),column,true)
    }
    return true
  }
}
