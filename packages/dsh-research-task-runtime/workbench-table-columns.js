// Column widths are local presentation preferences. Source cells and sort/filter
// controls stay owned by their renderer, including React and sandboxed HTML.
export function installWorkbenchTableColumns(root, options = {}) {
  const doc = root.ownerDocument, win = doc.defaultView, tables = new Map()
  let disposed = false, queued = false
  const valid = (value, count) => value && Array.isArray(value.widths) && value.widths.length === count && value.widths.every(n => Number.isFinite(n) && n >= 48 && n <= 1600) && Array.isArray(value.manual) && value.manual.length === count && value.manual.every(n => typeof n === 'boolean')
  // Keep this helper inside the installer: sandboxed HTML embeds its source.
  const alignment = (header, label, cells) => {
    const type = (header.getAttribute('data-column-type') || header.getAttribute('data-type') || '').toLowerCase()
    if (/^(number|numeric|integer|decimal|currency|percent|percentage)$/.test(type)) return 'right'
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
  // Keep wide source tables reachable without a horizontal wheel. Measure the
  // pinned key and action columns separately so focus never lands under them.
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
    title.append(controls)
    const edges = () => {
      const action = headers.find(el => el.matches('.dv-actions'))
      const key = table.matches('[data-fold-record-key]:not(:has(>colgroup))') ? headers[1] : headers.find(el => el.matches('.dv-identity'))
      const width = pane.clientWidth
      const right = action && action.offsetWidth + 128 <= width ? action.offsetWidth : 0
      const left = key && key.offsetWidth + right + 128 <= width ? key.offsetWidth : 0
      return { key, action, width, left, right, limit: Math.max(0, pane.scrollWidth - width) }
    }
    const priorPadding = pane.style.scrollPaddingInline
    const buttons = () => {
      const {scrollLeft, scrollWidth, clientWidth} = pane
      previous.disabled = scrollLeft <= 1
      next.disabled = scrollLeft >= scrollWidth - clientWidth - 1
    }
    const refresh = () => {
      const {width,left,right,limit} = edges()
      controls.hidden = !width || limit < 2
      buttons()
      table.toggleAttribute('data-release-actions', !right)
      table.toggleAttribute('data-release-key', !left)
      pane.style.scrollPaddingInline = left + 'px ' + right + 'px'
    }
    const move = direction => {
      const {key, action, width, left, right, limit} = edges()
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
      if (header === key && left || header === action && right) return
      const area = pane.getBoundingClientRect(), box = cell.getBoundingClientRect()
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
      controls.remove()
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
          const index = headers.findIndex(header => !header.matches('.dv-identity,.dv-rank,.dv-actions'))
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
        const layout=state||automatic
        if (layout) {
          let group = table.querySelector('colgroup[data-workbench-columns]')
          if (!group) { table.querySelectorAll(':scope>colgroup').forEach(el => el.remove()); group = doc.createElement('colgroup'); group.setAttribute('data-workbench-columns', ''); table.prepend(group) }
          usedGroup = true
          while (group.children.length < headers.length) group.append(doc.createElement('col'))
          ;[...group.children].forEach((col, i) => col.style.setProperty('width', layout.widths[i] + 'px', 'important'))
          table.style.setProperty('width', layout.widths.reduce((a, b) => a + b, 0) + 'px', 'important')
          table.style.setProperty('min-width', '0', 'important')
          table.style.setProperty('table-layout', 'fixed', 'important')
        } else {
          table.querySelector('colgroup[data-workbench-columns]')?.remove()
          if (usedGroup) { for (const group of originalGroups) table.prepend(group.cloneNode(true)); usedGroup = false }
          for (const name of ['width', 'min-width', 'table-layout']) table.style.removeProperty(name)
        }
        for (const row of rows) [...row.cells].forEach((cell, i) => {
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
    if (view?.sections?.length !== 1 || section?.kind !== 'records' || view.reorder ||
        !Array.isArray(section.fields) || section.fields.includes('id') || !Array.isArray(dataset?.fields) ||
        !Array.isArray(dataset.records) || !dataset.records.length || dataset.records.length > 2000 ||
        dataset.fields.find(item => item?.key === 'id')?.label !== '记录编号') return
    const table = root.querySelector('main.dv-shell .dv-records'), title = table?.closest('.dv-section')?.querySelector('h3')
    if (!title || !table.querySelector('th.dv-identity [data-view-sort="id"]') || title.querySelector('[data-toggle-record-key]')) return
    const visibleKeys = new Set([...table.querySelectorAll('thead [data-view-sort]')].map(button => button.dataset.viewSort))
    const candidates = dataset.fields.filter(field => field && visibleKeys.has(field.key) && section.fields.includes(field.key) &&
      /代码|年份|年度|报告期|日期|^(?:年|期间|时间|year|date|time|period|[a-z]*code)$/iu.test(field.label + '')).map(field => field.key)
    if (!candidates.length || candidates.length > 12) return
    const plain = value => (typeof value === 'string' || Number.isSafeInteger(value)) ? String(value).replace(/[-_./]/g, '') : ''
    const projects = (a,b) => dataset.records.every(row => {
      if (!row || typeof row.id !== 'string') return false
      const left = plain(row[a]), right = b ? plain(row[b]) : '', id = plain(row.id)
      return left && (!b || right) && (left + right === id ||
        b && /^\d{6}\.(SH|SZ|BJ)$/.test(row[a]) && left.slice(0,6) + right === id)
    })
    if (!candidates.some(a => projects(a) || candidates.some(b => a !== b && projects(a,b)))) return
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
  const releaseRecordKey = compactRecordKey()
  const scan = () => {
    queued = false
    if (disposed) return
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
  return () => { disposed = true; observer.disconnect(); releaseRecordKey?.(); resizeObserver?.disconnect(); for (const control of tables.values()) control.dispose(); tables.clear() }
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
