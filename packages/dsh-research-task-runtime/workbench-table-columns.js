// Column widths are local presentation preferences. Source cells and sort/filter
// controls stay owned by their renderer, including React and sandboxed HTML.
export function installWorkbenchTableColumns(root, options = {}) {
  const doc = root.ownerDocument, win = doc.defaultView, tables = new Map()
  let disposed = false, queued = false
  const valid = (value, count) => value && Array.isArray(value.widths) && value.widths.length === count && value.widths.every(n => Number.isFinite(n) && n >= 48 && n <= 1600) && Array.isArray(value.manual) && value.manual.length === count && value.manual.every(n => typeof n === 'boolean')
  // Keep this helper inside the installer: sandboxed HTML embeds its source.
  const alignment = (header, label, cells) => {
    const type = (header.getAttribute('data-column-type') || header.getAttribute('data-type') || '').toLowerCase()
    if (header.classList.contains('dv-number') || /^(number|numeric|integer|decimal|currency|percent|percentage)$/.test(type)) return 'right'
    if (/^(boolean|bool)$/.test(type)) return 'center'
    if (/^(string|text|date|datetime|time|code|identifier)$/.test(type)) return 'left'
    if (/代码|编号|名称|日期|时间|报告期|证券|公司|(?:^|\b)(?:id|code|symbol|ticker|name|date|time)(?:\b|$)/i.test(label)) return 'left'
    const numeric = header.getAttribute('data-numeric')
    if (numeric !== null) return numeric === 'true' ? 'right' : 'left'
    if (/价格|最新价|开盘|收盘|最高|最低|涨跌|成交|金额|数量|市值|收益|净值|占比|权重|比率|估值|市盈率|市净率|(?:^|\b)(?:price|volume|amount|value|change|ratio|percent)(?:\b|$)/i.test(label)) return 'right'
    const values = cells.map(cell => cell.textContent.trim()).filter(value => value && !/^(?:[-—–]+|N\/?A|null|暂无|缺失)$/i.test(value))
    if (values.length && values.every(value => /^[+\-−]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+\-]?\d+)?(?:%|％|bps|[KMBT]|万|亿|兆|元|美元|港元|点|股|手|倍|户|次|个)?$/i.test(value.replace(/\s/g, '').replace(/^(?:[$¥￥€£]|USD|HKD|CNY)/i, '')))) return 'right'
    return 'left'
  }
  const widthBatch = () => ({ handles: [], notifications: 0 })
  const setAttr = (element, name, value) => {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value)
  }
  const finishWidths = pending => {
    // Handle insertion, wrapping and colgroups affect native (auto) widths. Read
    // final geometry together after those writes, then publish accessible values.
    const widths = pending.handles.map(({header, width}) => String(Math.round(width || header.getBoundingClientRect().width || 80)))
    pending.handles.forEach(({handle}, i) => setAttr(handle, 'aria-valuenow', widths[i]))
    for (let i = 0; i < pending.notifications; i++) win.dispatchEvent(new win.Event('sherlock-presentation-change'))
  }
  // Only promote a unit declared on a numeric field of the complete source
  // dataset. Keep the original text in the cell for copy, hover and export.
  const recordUnits = new Map()
  // Learn the decimal scale from the whole source, never just a filtered
  // page. Only real monetary quantities may be grouped (not IDs or years).
  const moneyScales = new Map(), extraWidth = new WeakMap()
  const measureMoney = (field, stated, rows) => {
    const unit = field.unit || stated
    if (typeof unit !== 'string' || !/^(?:[千百十万亿]{0,2}[美港欧日]?元|英镑|CNY|USD|HKD|EUR|JPY|GBP)$/u.test(unit) ||
        (field.unit && stated && recordUnits.get(field.key) !== field.unit)) return
    let large = false, scale = field.minimumFractionDigits ?? 0
    if (!Number.isInteger(scale)) return
    for (const row of rows) {
      const value = row?.[field.key]
      if (value === null) continue
      if (!Number.isFinite(value) || !/^-?\d+(?:\.\d{1,4})?$/u.test(String(value))) return
      if (Math.abs(value) >= 10000) large = true
      scale = Math.max(scale, String(value).split('.')[1]?.length ?? 0)
    }
    if (large && scale >= 0 && scale <= 4) moneyScales.set(field.key, scale)
  }
  const alignMoney = (headers, rows) => {
    if (!moneyScales.size) return
    headers.forEach((header,i) => {
      const scale = moneyScales.get(header.querySelector('[data-view-sort]')?.dataset.viewSort)
      if (scale === undefined) return
      for (const row of rows) {
        const cell = row.cells[i], raw = cell.firstChild
        if (!cell.matches('.dv-number') || raw?.nodeType !== 3 ||
            raw.nextSibling && !raw.nextSibling.matches?.('[data-record-unit]')) continue
        const found = /^([+−-]?)(\d+)(\.\d+)?$/u.exec(raw.data)
        if (!found) continue
        const [, sign, whole, fraction = ''] = found
        const amount = doc.createElement('span')
        amount.setAttribute('data-record-amount','')
        const first = (whole.length-1)%3+1
        amount.append(sign+whole.slice(0,first))
        // Use spacing, not inserted commas or zeroes. Copy, filter and
        // export retain the source string, including its exact precision.
        for (let start = first; start < whole.length; start += 3) {
          const group = doc.createElement('span')
          group.textContent = whole.slice(start,start+3)
          amount.append(group)
        }
        const gaps = amount.childElementCount
        if (scale) {
          const decimal = doc.createElement('span')
          decimal.setAttribute('data-record-decimal','')
          decimal.style.minInlineSize = (scale + .65)+'ch'
          decimal.textContent = fraction
          amount.append(decimal)
        }
        extraWidth.set(cell, gaps*3 + (scale ? (scale + 1 - fraction.length)*8 + (fraction ? 2 : 0) : 0))
        raw.replaceWith(amount)
      }
    })
  }
  // Keep literal timestamps and URLs for copying. In records with an
  // explicitly named repository, a compact link may stand in for the full
  // address only if it matches that row's owner and project exactly.
  const stamp = /^\d{4}-\d\d-\d\d[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?Z?$/u
  const recordCells = (headers,labels,rows) => {
    const project=labels.findIndex(s=>/^(?:仓库(?:名|名称)?|项目名|repository|repo)$/iu.test(s))
    for(const [i,header] of headers.entries()){
      if(header.matches('.dv-identity,.dv-actions,.dv-rank,.dv-number'))continue
      const clock=/时间|日期|时刻|推送|发布|更新|披露|\b(?:pushed|time|timestamp|date|updated)\b/iu.test(labels[i])
      const link=project>=0&&/^(?:(?:GitHub\s*)?(?:链接|网址|仓库链接)|原仓库|官方仓库|URL|link)$/iu.test(labels[i])
      if(!clock&&!link)continue
      for(const row of rows){
        const cell=row.cells[i],raw=cell.textContent
        if(clock&&!cell.childElementCount&&stamp.test(raw)&&Number.isFinite(Date.parse(raw))){
          const time=doc.createElement('time'),sep=doc.createElement('i'),value=doc.createElement('span')
          time.setAttribute('data-record-stamp','')
          time.dateTime=raw
          time.title=raw
          sep.textContent=raw[10]
          value.textContent=raw.slice(11)
          time.append(raw.slice(0,10),sep,value)
          cell.replaceChildren(time)
        }else if(link&&/^https:\/\/github\.com\/[a-z\d][\w-]{0,62}\/[\w-][\w.-]{0,127}\/?$/iu.test(raw)){
          const name=row.cells[project].textContent.trim()
          if(!name||raw.replace(/\/$/u,'')!=='https://github.com/'+name)continue
          let anchor=cell.querySelector('a[href]')
          if(anchor?anchor.childElementCount||anchor.getAttribute('href')!==raw:cell.childElementCount)continue
          if(!anchor){
            anchor=doc.createElement('a')
            anchor.href=raw
            anchor.target='_blank'
            anchor.rel='noopener noreferrer'
            cell.replaceChildren(anchor)
          }
          anchor.setAttribute('data-record-source','')
          anchor.setAttribute('aria-label','在 GitHub 查看 '+name)
          anchor.title=raw
          const full=doc.createElement('span')
          full.textContent=raw
          anchor.replaceChildren(full)
          // The outer preview handles the trusted link in capture phase.
          // Opening it must not also toggle selection of the source row.
          anchor.addEventListener('click',event=>event.stopPropagation())
        }
      }
    }
  }
  const showColumnUnits = (headers, rows) => {
    if (!headers.some(h=>h.matches('.dv-identity'))) return
    headers.forEach((header,i)=>{
      const sort=header.querySelector('[data-view-sort]'), unit=recordUnits.get(sort?.dataset.viewSort)
      if(!sort)return
      if(!sort.childElementCount){
        const label=sort.textContent.trim(), parts=/^(.+?)([（(][^()（）]*[）)])$/u.exec(label)
        if(!unit&&!parts)return
        const suffix=doc.createElement('span'),subject=doc.createElement('span')
        subject.setAttribute('data-record-subject','')
        subject.textContent=parts?.[1]??label
        suffix.setAttribute('data-record-measure','')
        const includesPR=unit&&/^[项个条][（(]含\s*PRs?[)）]$/iu.test(unit)
        const redundant=!unit||label.toLowerCase()===unit.toLowerCase()||label===unit+'数'||
          label.endsWith(unit+'）')||label.endsWith(unit+')')||label.endsWith('，'+unit+'）')||
          unit==='个'&&/含\s*PRs?/iu.test(label)
        suffix.textContent=(parts?.[2]??'')+(redundant?'':includesPR&&label.includes(unit[0])?'（含 PR）':'（'+unit+'）')
        sort.replaceChildren(subject,suffix)
      }
      if(!unit)return
      for(const row of rows){
        const cell=row.cells[i], text=cell.textContent
        if(cell.childElementCount||!text.endsWith(' '+unit))continue
        const value=text.slice(0,-unit.length-1)
        if(!/^[+−-]?\d[\d,]*(?:\.\d+)?$/u.test(value))continue
        const suffix=doc.createElement('span')
        suffix.setAttribute('data-record-unit','')
        suffix.textContent=' '+unit
        if(!cell.title)cell.title=text
        cell.replaceChildren(value,suffix)
      }
    })
  }
  // Reserve the controls first and share the space between them in whole
  // columns. A clipped digit under a sticky button can look like a real price.
  // This is an automatic layout only: a user's column sizes always take over.
  const recordPages = (table, headers, labels, rows) => {
    if (root !== doc.documentElement || !win.ResizeObserver || !table.matches('body[data-research-kind="view"] .dv-table-wrap > table.dv-records')) return
    const ordered = headers[0]?.matches('.dv-rank'), id = ordered ? 1 : 0
    if (!headers[id]?.matches('.dv-identity') || ordered !== headers.at(-1)?.matches('.dv-actions') ||
        headers.length < (ordered ? 4 : 2)) return
    const width = table.parentElement.clientWidth
    if (width < 168 || !rows.length) return
    const textWidth = value => Array.from(value.slice(0,100)).reduce((w,c) =>
      w + (/[^\u0000-\u007f]/u.test(c) ? 13 : /[iIl.,: /-]/.test(c) ? 4 : /[MW@]/.test(c) ? 12 : 8),0)
    const last = headers.length - (ordered ? 1 : 0)
    // Keep links verifiable even when a long URL uses an ellipsis. Split a
    // repository path at its slash before allowing the name to break inside.
    for (let i=id;i<last;i++) {
      const path = /仓库|repository|repo\b/iu.test(labels[i])
      for (const row of rows) {
        const cell=row.cells[i], anchor=cell.querySelector('a[href]')
        if(anchor&&!anchor.title)anchor.title=anchor.href
        const text=i===id?cell.querySelector('button.dv-record-select')??cell:cell
        if(!(path||i===id)||text.childElementCount||!/^[-\w.]+\/[-\w.]+$/u.test(text.textContent))continue
        const [owner,name]=text.textContent.split('/')
        const leaf=doc.createElement('span')
        leaf.setAttribute('data-record-name','')
        leaf.textContent=name
        text.replaceChildren(owner+'/',doc.createElement('wbr'),leaf)
      }
    }
    const stamps=headers.map((_,i)=>rows.some(row=>row.cells[i].querySelector('[data-record-stamp]')))
    const links=headers.map((_,i)=>rows.every(row=>row.cells[i].querySelector('[data-record-source]')))
    const minimum = headers.map(()=>0)
    const widths = headers.map((header,i) => {
      if (ordered && i === 0) return 46
      if (i === last) return 68
      const isLink=links[i]
      const subject=header.querySelector('[data-record-subject]'),measure=header.querySelector('[data-record-measure]')
      const content=subject&&measure?Math.max(textWidth(subject.textContent),textWidth(measure.textContent)):textWidth(header.textContent.trim()||labels[i])
      const base = Math.max(54, (isLink?Math.min(content,65):content)+30)
      return Math.max(base,...rows.map(row => {
        const cell = row.cells[i]
        if(cell.querySelector('[data-record-source]'))return 84
        if(cell.querySelector('[data-record-stamp]'))return 96
        const value=cell.querySelector('[data-record-unit]') ? cell.firstChild.textContent : cell.textContent.trim()
        const length=textWidth(value)+(extraWidth.get(cell)??0)
        if(cell.matches('.dv-number')||/^\d{4}(-\d\d-\d\d)?$/.test(value))
          minimum[i]=Math.max(minimum[i],width>282?length+18:
            extraWidth.has(cell)?Math.ceil(length*.875)+10:Math.ceil(length*.9)+12)
        return Math.min(cell.querySelector('a') ? 180 : 520,length+18)
      }))
    })
    const folded = table.hasAttribute('data-fold-record-key')
    const keyIndex = folded ? id+1 : id
    // An unconstrained header lays out its subject, unit and sort affordance
    // on one line. Only release automatic widths when that line also fits.
    const natural = widths.reduce((sum,w,i) => folded && i===id ? sum :
      sum+Math.max(w,textWidth(headers[i].textContent.trim()||labels[i])+42),0)
    if (keyIndex>=last || natural <= width) return
    widths[id] = widths[id] >= 102 ? Math.min(142,widths[id]+3) : Math.max(84,widths[id]-10)
    // A record-only table has neither a leading priority nor action buttons.
    // Pin its identity when a value still fits. A folded year alone cannot
    // distinguish issuers, so keep the adjacent company with it when possible.
    const stack = ordered && keyIndex+1<last && width-widths[last]-widths[0]-widths[keyIndex]<104
    if (stack) {
      widths[last]=38
      widths[keyIndex]=Math.min(widths[keyIndex], width<244?width-84:Math.max(76,width-176))
    }
    const space = width - (ordered ? widths[last] : 0)
    // A repository path can break at the slash, leaving a complete
    // amount alongside the project even in a very narrow card.
    if(!ordered&&folded&&keyIndex+1<last&&links.some(Boolean)&&space>=184)
      widths[keyIndex]=Math.min(widths[keyIndex],Math.max(88,space-104))
    const needed=Math.max(104,...minimum.slice(keyIndex+1))
    // Freeze the complete identity of an observation when its record
    // number is folded. A code between the name and financial year is
    // part of that prefix, not the period itself.
    const entity=/^(?:公司(?:名称|简称)?|证券名称|证券简称|企业|国家|地区|股票|城市|基金|机构|company|country|issuer)$/iu
    const period=/^(?:(?:报告|财报|年报)?(?:年度|年份|报告期|年|财年)|期间|月份|year|period)$/iu
    const peer=entity.test(labels[keyIndex])?period:period.test(labels[keyIndex])?entity:null
    const partner=!ordered&&folded&&peer?labels.findIndex((s,i)=>i>keyIndex&&i<last&&peer.test(s)):-1
    const distinct=i=>new Set(rows.map(r=>JSON.stringify([r.cells[keyIndex].textContent,r.cells[i].textContent]))).size===rows.length
    const across=partner>keyIndex&&distinct(partner)&&rows.every(r=>{
      const value=r.cells[partner].textContent.trim()
      return value&&value.length<=18&&!/未提供|暂无|^[—-]$/u.test(value)
    })
    // Keep the issuer and period alongside the amount even when the
    // full-width name column would otherwise force a page of bare digits.
    if(across && width<=282 && space-needed>=54 && headers.some(h=>moneyScales.has(h.querySelector('[data-view-sort]')?.dataset.viewSort)))
      widths[keyIndex]=Math.min(widths[keyIndex],space-needed)
    const pinnedWidth = (ordered ? widths[0] : 0)+widths[keyIndex]
    const pinned = keyIndex+1<last && (stack&&width>=244 || space-pinnedWidth >= (folded&&links.some(Boolean)?96:needed))
    const fixed = !ordered && pinned ? new Map([[keyIndex,0]]) : null
    let start=pinned?keyIndex+1:0, room=space-(pinned?pinnedWidth:0),context
    if(fixed&&start+1<last){
      const next=labels[start]
      const pair=folded&&new Set(rows.map(r=>r.cells[keyIndex].textContent)).size<rows.length&&distinct(start)
      const issuer=!folded&&entity.test(next)&&labels.slice(start+1).some(s=>period.test(s))
      const end=across?partner:start
      const short=end===start||end===start+1&&/^(?:证券|股票|国家|企业)?代码$/u.test(next)
      const margin=widths.slice(start,end+1).reduce((a,b)=>a+b,0)
      if(short&&end+1<last&&room-margin>=Math.max(112,needed)&&(across||pair||issuer)){
        for(;start<=end;start++){
          fixed.set(start,space-room)
          room-=widths[start]
        }
      }else if(across){
        // A secondary line follows the pinned name when the other
        // dimension is outside the visible set of columns.
        context=partner
        const width=Math.max(widths[keyIndex],Math.min(space-needed,widths[partner],112))
        room-=width-widths[keyIndex]
        widths[keyIndex]=width
      }
    }
    // With issuer and period already stacked, let adjacent amounts
    // share a page if both fit with the tighter cell insets.
    if (context != null && width>282) {
      for (let i=start;i<last;i++) {
        if (rows.some(row=>extraWidth.has(row.cells[i])))
          minimum[i]=Math.ceil((minimum[i]-18)*.96)+10
      }
    }
    const pages = []
    for (let i=start;i<last;i++) {
      if (folded && i===id) continue
      // Values prefer a single line. Descriptive labels may wrap, and
      // an oversized field still gets a full page at the narrowest widths.
      const unit = headers[i].querySelector('[data-record-measure]')?.textContent
      const compact=widths[i]<=128&&unit&&headers[i].querySelector('[data-record-subject]')?.textContent.length>=6
      const min = Math.min(room, widths[i], i <= id || compact || stamps[i] ? widths[i] :
        minimum[i] || headers[i].matches('.dv-number') ? Math.max(82,minimum[i],unit ? Math.min(148,32+11*unit.length) : 0,Math.ceil(widths[i]*.67)) : Math.max(90,Math.ceil(widths[i]*.57)))
      let page = pages.at(-1)
      if (!page || page.min + min > room) {
        page = {min:0,natural:0,items:[]}
        pages.push(page)
      }
      page.items.push({i,min})
      page.min += min
      page.natural += widths[i]
    }
    for (const page of pages) {
      let used = 0
      for (const [j,{i,min}] of page.items.entries()) {
        const size = page.natural <= room ? widths[i] * room / page.natural :
          min + (widths[i]-min)*(room-page.min)/(page.natural-page.min)
        widths[i] = j === page.items.length-1 ? room-used : Math.floor(size)
        used += widths[i]
      }
    }
    return {widths,context,manual:widths.map((_,i)=>i>=id&&i<last),stack,pinned:ordered&&pinned,fixed,folded,id,starts:pages.map(page=>page.items[0].i)}
  }
  // Leave both pinned edges clear when moving focus or paging with buttons.
  const recordNavigation = (table, headers) => {
    if (root !== doc.documentElement || !table.matches('body[data-research-kind="view"] .dv-table-wrap > table.dv-records')) return
    const pane = table.parentElement, title = pane.closest('.dv-section')?.querySelector('h3')
    if (!title || !win.ResizeObserver || title.querySelector('[data-record-columns]')) return
    const controls = doc.createElement('span')
    controls.setAttribute('data-record-columns', '')
    controls.hidden = true
    const create = (direction, label) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.title = label
      button.setAttribute('aria-label', label)
      button.addEventListener('click', () => move(direction))
      controls.append(button)
      return button
    }
    const previous = create(-1, '查看左侧列'), next = create(1, '查看右侧列')
    const picker = doc.createElement('select')
    picker.setAttribute('data-record-page-picker','')
    picker.setAttribute('aria-label','选择要查看的列')
    picker.hidden = true
    controls.insertBefore(picker,next)
    picker.addEventListener('change',()=>{
      const {width,left,right} = edges()
      pane.scrollLeft = picker.selectedIndex * (width-left-right)
    })
    // Options name the fields, so the ninth column is a single jump away.
    let previousStarts = ''
    const pages = () => {
      const starts = headers.flatMap((h,i)=>h.hasAttribute('data-record-start')?[i]:[])
      const key = starts.join(',')
      if (key===previousStarts) return
      previousStarts=key
      picker.hidden=starts.length<2
      picker.replaceChildren(...starts.map((start,i)=>{
        const option = doc.createElement('option')
        const fields = headers.slice(start,starts[i+1]??(headers.length-Number(headers.at(-1).matches('.dv-actions'))))
        const names = fields.map(h=>h.textContent.trim()).filter(Boolean).join('、')
        option.textContent = (i+1)+' / '+starts.length+'　'+names
        option.title = names
        return option
      }))
    }
    const position = () => {
      if(table.hasAttribute('data-context-column')){
        const other=headers[Number(table.dataset.contextColumn)]
        const {left,right}=edges(),area=pane.getBoundingClientRect(),rect=other.getBoundingClientRect()
        table.toggleAttribute('data-peer-needed',rect.left<area.left+left-1||rect.right>area.right-right+1)
      }else table.removeAttribute('data-peer-needed')
      if(picker.hidden)return
      const {width,left,right}=edges()
      const index=Math.max(0,Math.min(picker.options.length-1,Math.round(pane.scrollLeft/Math.max(1,width-left-right))))
      picker.selectedIndex=index
      picker.title=picker.options[index].title
      controls.setAttribute('data-record-page-label',(index+1)+' / '+picker.options.length)
    }
    // A wrapped title must not strand its page controls on the left.
    const toggle = title.hasAttribute('data-record-tools') ? null : title.querySelector('[data-toggle-record-key]')
    let actions
    if (toggle) {
      actions = doc.createElement('span')
      actions.setAttribute('data-record-actions','')
      title.append(actions)
      actions.append(toggle,controls)
    } else title.append(controls)
    const edges = () => {
      const action = headers.find(el => el.matches('.dv-actions'))
      const folded = table.matches('[data-fold-record-key]:is([data-record-pages],:not(:has(>colgroup)))')
      const key = folded ? headers[action ? 2 : 1] : headers.find(el => el.matches('.dv-identity'))
      const width = pane.clientWidth
      const right = action && action.offsetWidth + 128 <= width ? action.offsetWidth : 0
      const left = table.hasAttribute('data-record-pages') ?
        table.hasAttribute('data-fixed-record-rank') ? headers[0].offsetWidth + key.offsetWidth :
        headers.reduce((sum,h)=>sum+(h.hasAttribute('data-fixed-record-key')?h.offsetWidth:0),0) :
        key && key.offsetWidth + right + 128 <= width ? key.offsetWidth : 0
      return { key, action, width, left, right, limit: Math.max(0, pane.scrollWidth - width) }
    }
    const priorPadding = pane.style.scrollPaddingInline
    const buttons = () => {
      const {scrollLeft, scrollWidth, clientWidth} = pane
      previous.disabled = scrollLeft <= 1
      next.disabled = scrollLeft >= scrollWidth - clientWidth - 1
      position()
    }
    let firstLayout = true
    const refresh = () => {
      const {width,left,right,limit} = edges()
      controls.hidden = !width || limit < 2
      pane.style.scrollPaddingInline = left + 'px ' + right + 'px'
      pages()
      // On a narrow annual table the first pages can contain nothing
      // but IDs. Reveal the first amount once, keeping issuer and period
      // visible. Do not take over an explicit page or restored scroll.
      if (firstLayout && limit>=2 && left && !picker.hidden && table.hasAttribute('data-context-column') && table.tBodies[0]?.rows.length) {
        firstLayout = false
        // Layout can snap to the unpadded first column before the
        // sticky inset takes effect. This still represents page zero.
        if (pane.scrollLeft<=left) {
          const first = headers.findIndex(h=>h.matches('.dv-number'))
          if (first>0 && moneyScales.has(headers[first].querySelector('[data-view-sort]')?.dataset.viewSort)) {
            const index = headers.slice(0,first+1).filter(h=>h.hasAttribute('data-record-start')).length - 1
            if (index>0) pane.scrollLeft = index * (width-left-right)
          }
        }
      }
      buttons()
      table.toggleAttribute('data-release-actions', !right)
      table.toggleAttribute('data-release-key', !left)
    }
    const move = direction => {
      const {key, action, width, left, right, limit} = edges()
      if (table.hasAttribute('data-record-pages')) {
        const step = width - left - right
        const at = pane.scrollLeft / step
        pane.scrollLeft = (direction > 0 ? Math.floor(at+.01)+1 : Math.ceil(at-.01)-1) * step
        return
      }
      const page = Math.max(48, width - left - right - 4)
      const current = pane.scrollLeft, target = current + page * direction
      const x = pane.getBoundingClientRect().left
      // Snap to a column boundary where possible. A field wider than the
      // available space can still be traversed, one visible width at a time.
      const starts = headers.filter(el => el.offsetWidth && !(el === key && left || el === action && right))
        .map(el => el.getBoundingClientRect().left - x + current - left)
      const aligned = direction > 0 ? starts.filter(n => n > current + 4 && n <= target).at(-1)
        : starts.find(n => n < current - 4 && n >= target)
      pane.scrollLeft = Math.max(0, Math.min(limit, target >= limit || target <= 0 ? target : aligned ?? target))
    }
    const reveal = event => {
      const cell = event.target.closest('td,th')
      if (!cell || cell.closest('table') !== table) return
      const {key, action, left, right} = edges()
      const header = headers[cell.cellIndex]
      if (header.hasAttribute('data-fixed-record-key') || header === key && left || header === action && right || header === headers[0] && table.hasAttribute('data-fixed-record-rank')) return
      const area = pane.getBoundingClientRect(), box = cell.getBoundingClientRect()
      if (table.hasAttribute('data-record-pages')) {
        const step = pane.clientWidth - left - right
        const offset = box.left - area.left - left + pane.scrollLeft
        pane.scrollLeft = Math.floor((offset+1) / step) * step
        return
      }
      if (box.left < area.left + left || box.width > area.width - left - right) pane.scrollLeft += box.left - area.left - left
      else if (box.right > area.right - right) pane.scrollLeft += box.right - area.right + right
    }
    const resize = new win.ResizeObserver(refresh)
    resize.observe(pane)
    resize.observe(table)
    for (const header of headers) resize.observe(header)
    pane.addEventListener('scroll', buttons, {passive:true})
    table.addEventListener('focusin', reveal)
    return () => {
      resize.disconnect()
      table.removeEventListener('focusin', reveal)
      pane.removeEventListener('scroll', buttons)
      pane.style.scrollPaddingInline = priorPadding
      table.removeAttribute('data-release-key')
      table.removeAttribute('data-release-actions')
      table.removeAttribute('data-record-pages')
      table.removeAttribute('data-fixed-record-rank')
      table.removeAttribute('data-stack-record-actions')
      headers.forEach(header=>header.removeAttribute('data-record-start'))
      for(const cell of table.querySelectorAll('[data-fixed-record-key]')){
        cell.removeAttribute('data-fixed-record-key')
        cell.style.removeProperty('--record-left')
      }
      table.removeAttribute('data-context-column')
      table.removeAttribute('data-peer-needed')
      for(const cell of table.querySelectorAll('[data-record-peer]'))cell.removeAttribute('data-record-peer')
      controls.remove()
      if(actions)actions.replaceWith(...actions.children)
    }
  }
  const configure = (table, pending) => {
    // The keyboard-driven value grid sizes each column against its complete
    // series. Column handles belong only on the separate original data table.
    if (table.matches('.comparison-map > table[role="grid"]')) return
    const headers = [...(table.tHead?.querySelector('tr')?.cells || table.querySelector('tr')?.cells || [])]
    if (!headers.length || headers.length > 40 || headers.some(el => el.tagName !== 'TH' || el.colSpan !== 1) || table.querySelector('[colspan]:not([colspan="1"]),[rowspan]:not([rowspan="1"])')) return
    let control = tables.get(table)
    const labels = headers.map(el => el.querySelector('button[aria-label]')?.getAttribute('aria-label')?.replace(/^按(.+)排序$/, '$1') || el.textContent.trim() || el.getAttribute('data-column-label') || '')
    const sameLabels = control && JSON.stringify(control.labels) === JSON.stringify(labels)
    let previousState = null, previousGroups = []
    if (control && (!sameLabels || headers.some((header,i) => header !== control.headers[i]))) {
      if (sameLabels) { previousState = control.snapshot(); previousGroups = control.groups }
      control.dispose(); tables.delete(table); control = null
    }
    if (!control) {
      const owner = table.closest('[data-research-node-id]') || root
      const index = [...owner.querySelectorAll('table')].indexOf(table)
      let state = previousState, automatic = null, dragging = null, usedGroup = false, published = ''
      const currentGroups = [...table.querySelectorAll(':scope>colgroup')].filter(group => !group.hasAttribute('data-workbench-columns')).map(group => group.cloneNode(true))
      const originalGroups = currentGroups.length ? currentGroups : previousGroups
      let labelHash = 2166136261
      for (const char of JSON.stringify(labels)) labelHash = Math.imul(labelHash ^ char.charCodeAt(0), 16777619)
      const key = 'table-columns-' + index + '-' + (labelHash >>> 0).toString(36)
      const apply = pending => {
        const changes = pending || widthBatch()
        setAttr(table, 'data-workbench-table-columns', '')
        // Detail rows span the record; their text must not resize column zero.
        const rows = [...table.rows].filter(row=>row.cells.length===headers.length&&[...row.cells].every(cell=>cell.colSpan===1&&cell.rowSpan===1))
        const bodyRows = rows.filter(row => row.parentElement !== table.tHead)
        // A new entity starts a section only in grouped data. Recompute the
        // boundaries from the rows actually mounted after sorting or filtering.
        if (table.classList.contains('dv-records')) {
          recordCells(headers,labels,bodyRows)
          showColumnUnits(headers,bodyRows)
          alignMoney(headers,bodyRows)
          const first = headers.findIndex(header => !header.matches('.dv-identity,.dv-rank,.dv-actions'))
          // A company block can start with its years. Group by the actual
          // consecutive issuer runs, never just every fourth or fifth row.
          const period = /^(?:报告|年报|财报)?(?:年度|年份|年|财年|报告期)$/u
          const index = period.test(labels[first]) && /^(?:公司|公司名称|股票|证券名称|证券简称|企业|国家|地区)$/u.test(labels[first+1]) ?
            first+1 : first
          const keys = bodyRows.map(row => row.cells[index]?.textContent?.trim() || '')
          const starts = keys.map((value, i) => i === 0 || keys[i-1] !== value)
          const runs = keys.filter((_, i) => starts[i])
          const grouped = runs.length > 1 && runs.length <= Math.ceil(keys.length/2) && runs.every(Boolean) &&
            new Set(runs).size === runs.length && !headers[index]?.classList.contains('dv-number')
          bodyRows.forEach((row,i) => row.toggleAttribute('data-record-break', grouped && i > 0 && starts[i]))
        }
        const columns = headers.map((header, i) => {
          const cells = bodyRows.map(row => row.cells[i])
          const align = alignment(header, labels[i], cells.slice(0, 100))
          const padding = cells[0] && win.getComputedStyle(cells[0])
          // CSSStyleDeclaration is live. Capture both computed strings before
          // applying header styles that would require another layout.
          return { align, left:padding?.paddingLeft || '8px', right:padding?.paddingRight || '8px' }
        })
        headers.forEach((header, i) => {
          const {align, left, right} = columns[i]
          header.style.setProperty('--workbench-column-padding-left', left)
          header.style.setProperty('--workbench-column-padding-right', right)
          header.style.setProperty('--workbench-column-justify', align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start')
        })
        const lengths=headers.map((_,i)=>Math.max(0,...bodyRows.map(row=>(row.cells[i].textContent||'').trim().length)))
        const prose=lengths.map(length=>length>80)
        automatic=null
        // A prose-aware reader already measures its clipped previews and
        // groups whole columns. Avoid overriding them with raw title lengths.
        const available = prose.some(Boolean) && !headers.some(h=>h.hasAttribute('data-reading-prose')) ? table.parentElement?.clientWidth || root.clientWidth || 0 : 0
        if(available>=headers.length*80){
          const base=headers.map((_,i)=>prose[i]?280:Math.max(80,Math.min(240,Math.max(labels[i].length,lengths[i])*8+24)))
          const minimum=base.map((width,i)=>prose[i]?160:80),total=base.reduce((a,b)=>a+b,0),floor=minimum.reduce((a,b)=>a+b,0)
          const budget=Math.max(floor,available)
          const widths=base.map((width,i)=>total>budget?minimum[i]+(width-minimum[i])*(budget-floor)/(total-floor||1):width+(budget-total)*(prose[i]?2:1)/(headers.length+prose.filter(Boolean).length))
          // Fixed column geometry must never leave non-prose cells overflowing
          // into neighbouring columns. Short names can still be wider than a
          // narrow allocated column, especially in CJK tables with many fields.
          const fits=(value,width)=>Array.from(value).reduce((sum,char)=>sum+(/[\u0000-\u007f]/.test(char)?7:14),0)+24<=width
          const wrap=headers.map((_,i)=>prose[i]||!fits(labels[i],widths[i])||bodyRows.some(row=>!fits((row.cells[i].textContent||'').trim(),widths[i])))
          automatic={widths,manual:wrap}
        }
        const pages = state ? null : recordPages(table, headers, labels, bodyRows)
        if (pages) automatic=pages
        if (pages || table.hasAttribute('data-record-pages')) {
          if (pages) setAttr(table,'data-record-pages',String(pages.starts.length))
          else table.removeAttribute('data-record-pages')
          table.toggleAttribute('data-fixed-record-rank',!!pages?.pinned)
          table.toggleAttribute('data-stack-record-actions',!!pages?.stack)
          headers.forEach((header,i)=>header.toggleAttribute('data-record-start',!!pages?.starts.includes(i)))
        }
        // A saved manual width disables both automatic grouping and
        // its secondary context. Never modify the stored labels or data.
        if(pages?.context!=null||table.hasAttribute('data-context-column')){
          if(pages?.context!=null)setAttr(table,'data-context-column',String(pages.context))
          else table.removeAttribute('data-context-column')
          for(const row of rows)for(const [i,cell]of [...row.cells].entries()){
            if(pages?.context!=null&&i===pages.id+1){
              const text=row.parentElement===table.tHead?labels[pages.context]:row.cells[pages.context].textContent
              setAttr(cell,'data-record-peer',text)
            }else cell.removeAttribute('data-record-peer')
          }
        }
        const layout=state||automatic
        if (layout) {
          let group = table.querySelector('colgroup[data-workbench-columns]')
          if (!group) { table.querySelectorAll(':scope>colgroup').forEach(el => el.remove()); group = doc.createElement('colgroup'); group.setAttribute('data-workbench-columns', ''); table.prepend(group) }
          usedGroup = true
          const visibleWidths = layout.folded ? layout.widths.filter((_,i)=>i!==layout.id) : layout.widths
          while (group.children.length > visibleWidths.length) group.lastElementChild.remove()
          while (group.children.length < visibleWidths.length) group.append(doc.createElement('col'))
          ;[...group.children].forEach((col, i) => col.style.setProperty('width', visibleWidths[i] + 'px', 'important'))
          table.style.setProperty('width', visibleWidths.reduce((a, b) => a + b, 0) + 'px', 'important')
          table.style.setProperty('min-width', '0', 'important')
          table.style.setProperty('table-layout', 'fixed', 'important')
        } else {
          table.querySelector('colgroup[data-workbench-columns]')?.remove()
          if (usedGroup) { for (const group of originalGroups) table.prepend(group.cloneNode(true)); usedGroup = false }
          for (const name of ['width', 'min-width', 'table-layout']) table.style.removeProperty(name)
        }
        for (const row of rows) [...row.cells].forEach((cell, i) => {
          if (pages?.fixed?.has(i)) {
            setAttr(cell, 'data-fixed-record-key', '')
            cell.style.setProperty('--record-left',pages.fixed.get(i)+'px')
          } else if (cell.hasAttribute('data-fixed-record-key')) {
            cell.removeAttribute('data-fixed-record-key')
            cell.style.removeProperty('--record-left')
          }
          setAttr(cell, 'data-column-wrap', state?.manual[i] || automatic?.manual[i] ? 'true' : 'false')
          setAttr(cell, 'data-column-align', columns[i].align)
        })
        setAttr(table, 'data-workbench-view-key', key)
        setAttr(table, 'data-workbench-chart-view', JSON.stringify(state || null))
        headers.forEach((header, i) => {
          setAttr(header, 'data-column-label', labels[i])
          let handle = header.querySelector('[data-workbench-column-resize]')
          if (!handle) {
            handle = doc.createElement('span'); handle.setAttribute('data-workbench-column-resize', String(i))
            handle.setAttribute('role', 'separator'); handle.setAttribute('aria-orientation', 'vertical'); handle.tabIndex = 0
            header.append(handle)
          }
          setAttr(handle, 'data-workbench-column-resize', String(i))
          setAttr(handle, 'aria-label', '调整“' + labels[i] + '”列宽'); setAttr(handle, 'title', '拖动调整列宽 · 双击恢复默认')
          setAttr(handle, 'aria-valuemin', '48'); setAttr(handle, 'aria-valuemax', '1600')
          changes.handles.push({header, handle, width:layout?.widths[i]})
        })
        const encoded = JSON.stringify(state)
        if (published !== encoded) { published = encoded; changes.notifications++ }
        if (!pending) finishWidths(changes)
      }
      const save = () => { options.save?.(owner, index, labels, state); table.dispatchEvent(new win.Event('input', { bubbles: true })) }
      const widths = () => state?.widths.slice() || automatic?.widths.slice() || headers.map(el => Math.max(48, Math.min(1600, Math.round(el.getBoundingClientRect().width) || 80)))
      const resize = (i, width, current = widths()) => {
        state = { widths: current.slice(), manual: state?.manual.slice() || automatic?.manual.slice() || headers.map(() => false) }
        state.widths[i] = Math.max(48, Math.min(1600, Math.round(width))); state.manual[i] = true; apply()
      }
      const handleFor = event => event.target.closest?.('[data-workbench-column-resize]')
      const move = event => { if (!dragging || event.pointerId !== dragging.pointerId) return; resize(dragging.i, dragging.width + (event.clientX - dragging.x) / dragging.scale, dragging.widths); event.preventDefault() }
      const finish = event => { if (!dragging || event.pointerId !== dragging.pointerId) return; dragging.handle.releasePointerCapture?.(event.pointerId); dragging = null; doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerup', finish); doc.removeEventListener('pointercancel', finish); save() }
      const down = event => {
        const handle = handleFor(event); if (!handle || event.button !== 0) return
        event.preventDefault(); event.stopPropagation(); handle.focus({ preventScroll: true })
        const i = Number(handle.dataset.workbenchColumnResize), current = widths(), scale = table.offsetWidth > 0 ? table.getBoundingClientRect().width / table.offsetWidth : 1
        dragging = { i, x: event.clientX, width: current[i], widths: current, pointerId: event.pointerId, scale: scale > 0 ? scale : 1, handle }
        handle.setPointerCapture?.(event.pointerId); doc.addEventListener('pointermove', move); doc.addEventListener('pointerup', finish); doc.addEventListener('pointercancel', finish)
      }
      const click = event => { if (handleFor(event)) { event.preventDefault(); event.stopPropagation() } }
      const reset = event => { if (!handleFor(event)) return; click(event); state = null; apply(); save() }
      const keyboard = event => { const handle = handleFor(event); if (!handle || !['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return; click(event); if (event.key === 'Home') reset(event); else { const i = Number(handle.dataset.workbenchColumnResize), current = widths(); resize(i, current[i] + (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 50 : 10), current); save() } }
      const restore = event => { if (event.detail === null || valid(event.detail, headers.length)) { state = event.detail; apply() } }
      try { const saved = previousState || options.load?.(owner, index, labels); if (valid(saved, headers.length)) state = saved } catch {}
      table.addEventListener('pointerdown', down, true); table.addEventListener('click', click, true); table.addEventListener('dblclick', reset, true); table.addEventListener('keydown', keyboard, true); table.addEventListener('sherlock-chart-restore', restore)
      const releaseNavigation = recordNavigation(table, headers)
      control = { labels, headers, groups:originalGroups, snapshot:()=>state, apply, dispose() { releaseNavigation?.(); table.removeEventListener('pointerdown', down, true); table.removeEventListener('click', click, true); table.removeEventListener('dblclick', reset, true); table.removeEventListener('keydown', keyboard, true); table.removeEventListener('sherlock-chart-restore', restore); doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerup', finish); doc.removeEventListener('pointercancel', finish) } }
      tables.set(table, control)
    }
    control.apply(pending)
  }
  // The saved asOf text remains the source of truth. Wrap whole dates
  // and resolve only explicit references to a known display column.
  let recordCaption
  const describeRecords = dataset => {
    const shell = root.querySelector('main.dv-shell')
    if (!shell) return
    const labels = new Map(dataset.fields.filter(f=>typeof f?.key==='string'&&typeof f.label==='string'&&f.label.length<=40).map(f=>[f.key,f.label]))
    const meta = shell.querySelector(':scope > .dv-meta')
    if (meta && !meta.childElementCount && meta.textContent === dataset.asOf && dataset.asOf.length<=2000) {
      const raw=dataset.asOf, result=doc.createDocumentFragment()
      let start=0
      for (const hit of raw.matchAll(/\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?Z?)?|(?:见(?:各行|各条)?\s*|\/\s*)([A-Za-z][A-Za-z_0-9]{1,48})(?:\s*字段)?(?![A-Za-z_0-9])/gu)) {
        const key=hit[1]
        if (key && (!labels.has(key)||labels.get(key)===key||key==='id'||
            hit[0].startsWith('/')&&!/见[^，。；()（）]{1,60}$/u.test(raw.slice(0,hit.index)))) continue
        const prefix=raw.slice(start,hit.index)
        result.append(!key&&hit[0].endsWith('Z')?prefix.replace(/\breceivedAt\s*$/u,'接收于 '):prefix)
        if (key) {
          const field=doc.createElement('span')
          field.title=key
          const label=labels.get(key)
          field.textContent=raw.slice(0,hit.index).replace(/逐条$/u,'').endsWith(label)?'明细':'「'+label+'」'
          field.setAttribute('data-record-field',label)
          result.append(hit[0].slice(0,hit[0].indexOf(key)).trimEnd(),field)
        } else {
          const date=doc.createElement('time')
          date.dateTime=hit[0]
          date.textContent=hit[0].replace(/T(\d{2}:\d{2}(?::\d{2})?)Z$/u,' $1 UTC')
          result.append(date)
        }
        start=hit.index+hit[0].length
      }
      if (start) {
        result.append(raw.slice(start))
        if (!meta.title) meta.title=raw
        meta.replaceChildren(result)
      }
    }
    // A selected record may sit several screens above its details.
    // Copy its short subject into the heading, retaining its original ID.
    const name=[...labels].find(([,label])=>/^(?:(?:上市)?公司(?:名称|简称)?|证券简称|股票名称|城市|国家|地区|项目名|仓库名)$/u.test(label))?.[0]
    if (!name || !shell.querySelector('.dv-detail')) return
    const subjects=new Map(dataset.records.map(r=>[r?.id,r?.[name]]))
    recordCaption = () => {
      const title=shell.querySelector('.dv-detail:has(dl)>h3')
      if (!title || title.childElementCount) return
      const id=shell.querySelector('.dv-records tbody tr[aria-selected=true]')?.dataset.recordId
      if (!id || title.textContent!=='记录 '+id) return
      const text=subjects.get(id)
      if (typeof text!=='string'||!text.trim()||text.length>30||id.includes(text)) return
      const key=doc.createElement('span')
      key.textContent=title.textContent
      title.replaceChildren(text,key)
    }
  }
  // Only fold an implicit record key when the same visible field(s)
  // reproduce it for every row, including records outside the current page.
  // The original controls, sorting, exported values and row IDs stay intact.
  const compactRecordKey = () => {
    if (root !== doc.documentElement || doc.body?.dataset?.researchKind !== 'view') return
    const source = doc.getElementById('dataset-view-source')?.textContent
    if (!source || source.length > 512000) return
    let spec
    try { spec = JSON.parse(source) } catch { return }
    const {view, dataset} = spec || {}, section = view?.sections?.[0]
    if(view?.sections?.length&&Array.isArray(dataset?.fields)&&Array.isArray(dataset.records)&&dataset.records.length&&dataset.records.length<=2000){
      describeRecords(dataset)
      for(const field of dataset.fields){
        const units=/^(?:[千百十万亿]{0,2}元|美元|港元|欧元|CNY|USD|HKD|EUR|百分点|次|个|条|点|小时|天|星标|[%％]|每(?:千|万|十万)人|[项个条][（(]含\s*PRs?[)）]|stars|forks|TEU|km)$/u
        const stated=/[（(，,]([^，,（）()]+)[）)]$/u.exec(String(field?.label))?.[1]
        if(typeof field?.key==='string'&&typeof field.unit==='string'&&units.test(field.unit)&&
           (!stated||!units.test(stated)||stated===field.unit)&&
           dataset.records.every(row=>row&&(row[field.key]===null||Number.isFinite(row[field.key]))))recordUnits.set(field.key,field.unit)
        if(typeof field?.key==='string')measureMoney(field, stated, dataset.records)
      }
    }
    if (view?.sections?.length !== 1 || section?.kind !== 'records' ||
        !Array.isArray(section.fields) || section.fields.includes('id') || !Array.isArray(dataset?.fields) ||
        !Array.isArray(dataset.records) || !dataset.records.length || dataset.records.length > 2000 ||
        dataset.fields.find(item => item?.key === 'id')?.label !== '记录编号') return
    const table = root.querySelector('main.dv-shell .dv-records'), title = table?.closest('.dv-section')?.querySelector('h3')
    if (!title || !table.querySelector('th.dv-identity [data-view-sort="id"]') || title.querySelector('[data-toggle-record-key]')) return
    const visibleKeys = new Set([...table.querySelectorAll('thead [data-view-sort]')].map(button => button.dataset.viewSort))
    const candidates = dataset.fields.filter(field => field && visibleKeys.has(field.key) && section.fields.includes(field.key) &&
      /代码|年份|年度|报告期|日期|^(?:年|期间|时间|year|date|time|period|[a-z]*code)$/iu.test(field.label + '')).map(field => field.key)
    // A visible package or project can already be its own record ID.
    // Exact equality must hold across the complete data, not just this page.
    const adjacent = section.fields[0]
    if (!view.reorder && visibleKeys.has(adjacent) && dataset.records.every(row=>row && row.id===row[adjacent])) {
      if(!candidates.includes(adjacent))candidates.push(adjacent)
    }
    if (!candidates.length || candidates.length > 12) return
    const plain = value => (typeof value === 'string' || Number.isSafeInteger(value)) ? String(value).replace(/[-_./]/g, '') : ''
    const projects = (a,b) => dataset.records.every(row => {
      if (!row || typeof row.id !== 'string') return false
      const left = plain(row[a]), right = b ? plain(row[b]) : '', id = plain(row.id)
      return left && (!b || right) && (left + right === id ||
        b && /^\d{6}\.(SH|SZ|BJ)$/.test(row[a]) && left.slice(0,6) + right === id)
    })
    if (view.reorder) {
      // Only collapse an implicit identifier when the adjacent visible field
      // already supplies its exact value on every record, including other pages.
      const first = section.fields[0]
      if (!candidates.includes(first) || !dataset.records.every(row => row && row.id === String(row[first]))) return
    } else if (!candidates.some(a => projects(a) || candidates.some(b => a !== b && projects(a,b)))) return
    const button = doc.createElement('button')
    button.type = 'button'
    button.setAttribute('data-toggle-record-key', '')
    const show = expanded => {
      button.setAttribute('aria-expanded', String(expanded))
      button.textContent = expanded ? '收起编号' : '显示编号'
      table.toggleAttribute('data-fold-record-key', !expanded)
    }
    button.addEventListener('click', () => {
      show(button.getAttribute('aria-expanded') !== 'true')
      win.dispatchEvent(new win.Event('sherlock-presentation-change'))
    })
    show(false)
    title.append(button)
    return () => { button.remove(); table.removeAttribute('data-fold-record-key') }
  }
  // A single untitled table already has an accessible label and count.
  // Its original search, key toggle and page picker fit on one toolbar.
  const joinSearch = () => {
    if (root !== doc.documentElement || doc.body?.dataset?.researchKind !== 'view') return
    const shell=root.querySelector('main.dv-shell:not([data-records-first])')
    const bar=shell?.querySelector(':scope > .dv-toolbar')
    const title=shell?.querySelector('.dv-sections[data-navigation="flow"] > .dv-section:only-child[data-section-kind="records"] > h3')
    const label=title?.firstChild
    if(!bar||!title||label?.nodeType!==3||label.textContent!=='记录'||bar.childElementCount!==2||
       !bar.firstElementChild.matches('input[data-view-search]')||!bar.lastElementChild.matches('output[data-view-count]'))return
    const controls=[...bar.children]
    const hint=controls[0].placeholder
    controls[0].placeholder='搜索记录'
    title.setAttribute('data-record-tools','')
    title.setAttribute('role','group')
    title.setAttribute('aria-label','记录检索和显示选项')
    label.replaceWith(...controls)
    bar.hidden=true
    return ()=>{
      controls[0].placeholder=hint
      bar.append(...controls)
      bar.hidden=false
      title.prepend(label)
      for(const name of ['data-record-tools','role','aria-label'])title.removeAttribute(name)
    }
  }
  const releaseSearch=joinSearch()
  const search=root.querySelector('main.dv-shell>.dv-toolbar:has(label) input[data-view-search][placeholder="搜索完整数据"]')
  if(search)search.placeholder='搜索记录'
  const releaseRecordKey = compactRecordKey()
  const scan = () => {
    queued = false
    if (disposed) return
    recordCaption?.()
    for (const [table, control] of tables) if (!root.contains(table)) { control.dispose(); tables.delete(table) }
    const pending = widthBatch()
    for (const table of root.querySelectorAll('table')) configure(table, pending)
    finishWidths(pending)
  }
  const observer = new win.MutationObserver(records => {
    const changed = records.some(record => record.type === 'childList' || record.type === 'characterData' && record.target.parentElement?.closest('th') || record.type === 'attributes' && record.target.tagName === 'BUTTON' && record.target.closest('th'))
    if (changed && !queued && !disposed) { queued = true; win.queueMicrotask(scan) }
  })
  const resizeObserver = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => {
    const pending = widthBatch()
    for (const control of tables.values()) control.apply(pending)
    finishWidths(pending)
  }) : null
  resizeObserver?.observe(root)
  observer.observe(root, { childList: true, characterData: true, attributes:true, attributeFilter:['aria-label'], subtree: true }); scan()
  return () => { disposed = true; observer.disconnect(); if(search)search.placeholder='搜索完整数据'; releaseSearch?.(); releaseRecordKey?.(); resizeObserver?.disconnect(); for (const control of tables.values()) control.dispose(); tables.clear() }
}

export function createWorkbenchTableColumnState(storage, sessionId) {
  const key = (id, index, labels) => {
    let hash = 2166136261
    for (const char of JSON.stringify(labels)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
    return 'ework.research.table-columns.v1:' + sessionId + ':' + id + ':' + index + ':' + (hash >>> 0).toString(36)
  }
  return {
    get(id, index, labels) { try { return JSON.parse(storage.getItem(key(id, index, labels)) || 'null') } catch { return null } },
    set(id, index, labels, state) { try { storage.setItem(key(id, index, labels), JSON.stringify(state)) } catch {} }
  }
}

export const WORKBENCH_TABLE_COLUMNS_CSS = `
body table[data-workbench-table-columns]{min-width:max-content!important;max-width:none!important;table-layout:auto!important}
body table[data-workbench-table-columns] :is(th,td){white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important;max-width:none!important}
body table[data-workbench-table-columns] :is(th,td)[data-column-wrap="true"]{white-space:normal!important;overflow-wrap:anywhere!important}
body table[data-workbench-table-columns] :is(th,td)[data-column-align="left"]{text-align:left!important}
body table[data-workbench-table-columns] :is(th,td)[data-column-align="right"]{text-align:right!important;font-variant-numeric:tabular-nums}
body table[data-workbench-table-columns] :is(th,td)[data-column-align="center"]{text-align:center!important}
body table[data-workbench-table-columns] th{position:sticky!important;top:0;height:26px!important;font-size:12px!important;line-height:18px!important;padding-top:4px!important;padding-bottom:4px!important;padding-left:var(--workbench-column-padding-left,8px)!important;padding-right:var(--workbench-column-padding-right,8px)!important}
body table[data-workbench-table-columns] th button{white-space:inherit!important;overflow-wrap:inherit!important;text-align:inherit!important;justify-content:var(--workbench-column-justify,flex-start)!important;box-sizing:border-box;width:100%;height:auto!important;min-height:0!important;line-height:18px!important;padding:0!important}
/* Follow the renderer's actual sort state; do not add pretend sorting to plain
   data headers, or write arrow characters into labels used for width identity. */
body table[data-workbench-table-columns] th:is([aria-sort],:has(>button[data-column]),:has(>button[aria-label*="排序"]),:has(>button[aria-label^="Sort "]))>button::after{content:"↕";display:inline-block;width:10px;margin-left:4px;font:12px/18px system-ui,sans-serif;color:inherit;opacity:.55}
body table[data-workbench-table-columns] th[aria-sort="ascending"]>button::after{content:"↑"!important;opacity:1!important}
body table[data-workbench-table-columns] th[aria-sort="descending"]>button::after{content:"↓"!important;opacity:1!important}
body [data-workbench-column-resize]{position:absolute;inset:0 0 0 auto;width:8px;cursor:col-resize;touch-action:none;user-select:none;z-index:3;background:transparent!important}
body [data-workbench-column-resize]::after{content:"";position:absolute;inset:5px 0 5px auto;width:1px;background:currentColor;opacity:.25}
body [data-workbench-column-resize]:is(:hover,:focus-visible)::after{width:2px;background:var(--sherlock-control-primary,#168cf0);opacity:1}
body [data-workbench-column-resize]:focus-visible{outline:1px solid var(--sherlock-control-primary,#168cf0);outline-offset:-1px}
`
