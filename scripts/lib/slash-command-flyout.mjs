const branchCommands = '["model","permission","skills","knowledge"]'
const tag = '/* ework:slash-command-flyout */'
const primaryFlyoutHit = 'if (listRef.current?.contains(ev.target) || listRef.current?.eworkCommandChild?.element.contains(ev.target)) return;'
const primarySharedHit = 'if (listRef.current?.contains(ev.target) || listRef.current?.eworkCommandChild?.element.contains(ev.target) || listRef.current?.eworkCommandChild?.element.eworkSharedMenu?.contains(ev.target)) return;'

function replace(source, from, to) {
  if (source.split(from).length !== 2) throw Error('Slash flyout anchor missing or ambiguous: ' + from.slice(0, 90))
  return source.replace(from, to)
}

export function patchSlashLauncher(source) {
  const icon = `children: (0, react_jsx_runtime.jsx)("svg", {
					"aria-hidden": true,
					focusable: "false",
					width: 16,
					height: 16,
					viewBox: "0 0 16 16",
					fill: "none",
					children: (0, react_jsx_runtime.jsx)("path", {
						d: "M5 13L11 3",
						stroke: "currentColor",
						strokeWidth: 2,
						strokeLinecap: "round"
					})
				})`
  if (source.includes(icon)) return source
  source = replace(source, `className: InputBar_module_css_default.add,
				style: {
					width: 32,
					height: 32,
					borderRadius: 9
				},`, 'className: InputBar_module_css_default.add,')
  return replace(source, `children: (0, react_jsx_runtime.jsx)("span", {
					"aria-hidden": true,
					children: "/"
				})`, icon)
}

export function patchSlashFlyoutPrimary(source) {
  if (source.includes(tag)) return source.includes(primarySharedHit) ? source : replace(source, primaryFlyoutHit, primarySharedHit)
  source = replace(source, 'const hoverTimer = (0, react.useRef)();', `${tag}
 const flyoutFor = (row,command,focus) => ({
  row, primary:listRef.current, command, focus,
  closePrimary:()=>{if(row.isConnected)onDismiss();}
 });
 const hoverTimer = (0, react.useRef)();`)
  source = replace(source, `  if (event.nativeEvent.sourceCapabilities?.firesTouchEvents || state.hit?.trigger !== "/" || group.source !== "command" ||
      !${branchCommands}.includes(item.name)) return;
  const row = event.currentTarget;`, `  if (event.nativeEvent.sourceCapabilities?.firesTouchEvents || state.hit?.trigger !== "/") return;
  const row = event.currentTarget, current = listRef.current?.eworkCommandChild;
  if(group.source!=="command" || !${branchCommands}.includes(item.name)){current?.dismiss();return;}
  if(current?.row===row)return;`)
  source = replace(source, '    onPick(group.source, index);\n   }', '    onPick(group.source, index, flyoutFor(row,item.name,false));\n   }')
  source = replace(source, 'onPick(group.source, index);\n\t\t\t\t\t\t\t},', `onPick(group.source, index,state.hit?.trigger==="/"&&group.source==="command"&&${branchCommands}.includes(item.name)?flyoutFor(ev.currentTarget,item.name,true):undefined);
\t\t\t\t\t\t\t},`)
  source = replace(source, 'if (listRef.current?.contains(ev.target)) return;', primarySharedHit)
  source = replace(source, 'pick(source, index) {', 'pick(source, index, flyout) {')
  source = replace(source, 'via: "menu",\n\t\t\t\t\tspan: hit.span', 'via: "menu",\n\t\t\t\t\tflyout,\n\t\t\t\t\tspan: hit.span')
  source = replace(source, 'this.reduce({ type: "close" });\n\t\t\t\tthis.execute(outcome, hit.span);',
    'if (!flyout || outcome !== "handled") this.reduce({ type: "close" });\n\t\t\t\tthis.execute(outcome, hit.span);')
  return replace(source, 'onPick: (source, index) => {\n\t\t\t\t\t\t\t\tcontroller.pick(source, index);',
    'onPick: (source, index, flyout) => {\n\t\t\t\t\t\t\t\tcontroller.pick(source, index, flyout);')
}

export function commandFlyoutPlacement(primary, row, size, viewport, preferredWidth, reserve = 0) {
  const right = viewport.width - primary.right - 8, left = primary.left - 8
  const opensRight = right >= preferredWidth + reserve || right >= left
  const room = opensRight ? right : left
  const nested = room >= 170 + reserve ? reserve : 0
  const width = Math.max(1, Math.min(preferredWidth, room - nested))
  return {
    side: opensRight ? 'right' : 'left',
    width,
    x: opensRight ? primary.right - 1 : primary.left - width + 1,
    y: Math.max(8, Math.min(row.top, viewport.height - size.height - 8))
  }
}

function useSlashCommandFlyout(cardRef, popup, flyout, ready, confirmation) {
  react.useLayoutEffect(() => {
    const element = cardRef.current
    const primary = flyout?.primary, row = flyout?.row
    if (!element || !primary?.isConnected || !row?.isConnected || confirmation) return
    const win = element.ownerDocument.defaultView
    const preferredWidth = flyout.command === 'skills' ? 340 : 264
    const reserve = flyout.command === 'knowledge' ? 198 : 0
    const child = { element, row, dismiss: () => {
      const state = popup.state.getSnapshot()
      if (!state.submitting && !state.confirming) popup.dismiss()
    } }
    let frame = 0
    const place = () => {
      frame = 0
      if (!primary.isConnected || !row.isConnected) { child.dismiss(); return }
      const width = win.innerWidth, height = win.innerHeight
      const root = primary.getBoundingClientRect(), anchor = row.getBoundingClientRect()
      const proposal = commandFlyoutPlacement(root, anchor, { height: 0 }, { width, height }, preferredWidth, reserve)
      element.style.setProperty('width', proposal.width + 'px', 'important')
      // Measure vertical placement after the actual width is known.
      const position = commandFlyoutPlacement(root, anchor, element.getBoundingClientRect(), { width, height }, preferredWidth, reserve)
      element.dataset.eworkCascadeSide = position.side
      element.style.left = position.x + 'px'
      element.style.top = position.y + 'px'
    }
    const schedule = () => { if (!frame) frame = win.requestAnimationFrame(place) }
    const keys = ['position', 'inset', 'margin', 'box-sizing', 'min-width', 'max-width', 'max-height', 'width', 'left', 'top']
    const saved = keys.map(key => [key, element.style.getPropertyValue(key), element.style.getPropertyPriority(key)])
    Object.assign(element.style, { position: 'fixed', inset: 'auto', margin: '0', boxSizing: 'border-box', minWidth: '0', maxWidth: 'none' })
    element.style.setProperty('max-height', 'calc(100vh - 16px)', 'important')
    element.dataset.eworkCommandSurface = ''
    element.setAttribute('popover', 'manual')
    element.showPopover?.()
    row.setAttribute('aria-expanded', 'true')
    primary.eworkCommandChild = child
    place()
    const resize = new win.ResizeObserver(schedule)
    resize.observe(element); resize.observe(primary)
    const remove = new win.MutationObserver(() => { if (!primary.isConnected || !row.isConnected) child.dismiss() })
    if (primary.parentElement) remove.observe(primary.parentElement, { childList: true, subtree: true })
    win.addEventListener('resize', schedule)
    win.addEventListener('scroll', schedule, true)
    return () => {
      if (frame) win.cancelAnimationFrame(frame)
      remove.disconnect(); resize.disconnect()
      win.removeEventListener('resize', schedule); win.removeEventListener('scroll', schedule, true)
      if (primary.eworkCommandChild === child) delete primary.eworkCommandChild
      row.removeAttribute('aria-expanded')
      element.hidePopover?.(); element.removeAttribute('popover')
      delete element.dataset.eworkCascadeSide
      delete element.dataset.eworkCommandSurface
      for (const [key, value, priority] of saved) {
        if (value) element.style.setProperty(key, value, priority)
        else element.style.removeProperty(key)
      }
    }
  }, [cardRef, popup, flyout, ready, confirmation])
}

const nativeSurfaceCall = 'useExpandedCommandMenu(cardRef,state,state.command === "skills");\nuseEWorkCommandPopupSurface(cardRef,state);'
const flyoutCall = `const flyout=state.open?popup.binding?.segment?.flyout:undefined;
 useSlashCommandFlyout(cardRef,popup,flyout,state.open,state.confirming);
 `

// Keep the first installed cascade compatible with the native popup's exact
// restore anchors. The cascade claims its popover before the normal hooks run.
export function migrateSlashFlyoutOptions(source) {
  if (!source.includes('function useEWorkCommandPopupSurface(ref,state,enabled=true){')) return source
  source = replace(source, 'function useEWorkCommandPopupSurface(ref,state,enabled=true){', 'function useEWorkCommandPopupSurface(ref,state){')
  source = replace(source, 'if(!enabled||!element||!state.open||state.confirming!==null||state.command==="skills")return',
    'if(!element||!state.open||state.confirming!==null||state.command==="skills")return')
  source = replace(source, '},[ref,state.open,state.confirming,state.command==="skills",enabled])', '},[ref,state.open,state.confirming,state.command==="skills"])')
  const from = source.indexOf(tag), to = source.indexOf('function PopupSelectView(', from)
  if (from < 0 || to < 0) throw Error('Installed slash flyout source could not be migrated')
  const nativeSurface = '/* ework:command-popup-surface:v2 */'
  source = replace(source.slice(0, from) + source.slice(to), nativeSurface,
    tag+'\n'+commandFlyoutPlacement.toString()+'\n'+useSlashCommandFlyout.toString()+'\n'+nativeSurface)
  return replace(source, `const flyout=state.open?popup.binding?.segment?.flyout:undefined;
 useExpandedCommandMenu(cardRef,state,state.command === "skills"&&!flyout);
 useEWorkCommandPopupSurface(cardRef,state,!flyout);
 useSlashCommandFlyout(cardRef,popup,flyout,state.open,state.confirming);`, flyoutCall + nativeSurfaceCall)
}

function patchSharedMenuBackdrop(source) {
  const marker = '/* ework:knowledge-shared-backdrop */'
  if (source.includes(marker)) return source
  const start = ` , state.command==="knowledge" && shared && !state.search && rows.some(sharedChild) && react_jsx_runtime.jsx('div',{`
  const end = '\n })\n\t\t\t\t]\n\t\t\t}), confirmation !== void 0'
  const from = source.indexOf(start), to = source.indexOf(end, from)
  if (from < 0 || to < 0) throw Error('Knowledge shared submenu fragment missing')
  // The submenu needs a sibling surface to sample pixels outside the parent blur.
  const nested = source.slice(from + ' , '.length, to)
  let sibling = replace(nested, `onPointerDown:event=>event.stopPropagation(),
  style:{position:'absolute',inset:'auto',zIndex:10},
  ref:element=>{
   if(!element)return;
   const card=cardRef.current??element.closest('[data-ework-command=knowledge]');`, `${marker}
  onKeyDown,popover:'manual','data-ework-command-surface':true,
  style:{position:'fixed',inset:'auto'},
  ref:element=>{
   const card=cardRef.current;
   if(!card)return;
   card.eworkSharedMenu=element;
   if(!element)return;
   if(element.showPopover&&!element.matches(':popover-open'))element.showPopover();`)
  sibling = replace(sibling, "element.style.left=(left-box.left-card.clientLeft)+'px';", "element.style.left=left+'px';")
  sibling = replace(sibling, "element.style.top=(top-box.top-card.clientTop)+'px';", "element.style.top=top+'px';")
  source = source.slice(0, from) + '\n\t\t\t\t]\n\t\t\t}), state.confirming === null && ' + sibling +
    '\n }), confirmation !== void 0' + source.slice(to + end.length)
  return replace(source, 'cardRef.current.contains(ev.target)||flyout?.primary?.contains(ev.target)',
    'cardRef.current.contains(ev.target)||cardRef.current.eworkSharedMenu?.contains(ev.target)||flyout?.primary?.contains(ev.target)')
}

export function patchSlashFlyoutOptions(source) {
  const back = 'const showBack=["knowledge","model","permission","skills"].includes(state.command);'
  const hideCascadeBack = input => {
    if (!input.includes(back)) return input
    return replace(
      replace(input, back, back.replace('=["knowledge"', '=!flyout&&["knowledge"')),
      'if(isKnowledge&&shared&&!state.search){ev.preventDefault();goBack();}',
      'if(flyout||isKnowledge&&shared&&!state.search){ev.preventDefault();goBack();}'
    )
  }
  if (source.includes(tag)) return patchSharedMenuBackdrop(hideCascadeBack(source))
  const wrappedSegment = 'via: "menu",\n\t\t\t\t\t\tspan: pick.span'
  if (source.split(wrappedSegment).length !== 3) throw Error('Slash branch dispatch anchors changed')
  source = source.replaceAll(wrappedSegment, 'via: "menu",\n\t\t\t\t\t\tflyout: pick.flyout,\n\t\t\t\t\t\tspan: pick.span')
  source = replace(source, 'open(command, spec, context, segment) {', `open(command, spec, context, segment) {
    const current=this.state.getSnapshot();
    if(segment?.flyout&&(current.confirming||current.submitting))return;`)
  source = replace(source, 'if(binding.command!=="knowledge")this.deps.consume(binding.segment);',
    'if(binding.command!=="knowledge")this.deps.consume(binding.segment);\n binding.segment?.flyout?.closePrimary();')
  const surfaceStart = '/* ework:command-popup-surface:v2 */'
  source = replace(source, surfaceStart, tag+'\n'+commandFlyoutPlacement.toString()+'\n'+useSlashCommandFlyout.toString()+'\n'+surfaceStart)
  source = replace(source, nativeSurfaceCall, flyoutCall + nativeSurfaceCall)
  source = replace(source, 'cardRef.current.contains(ev.target)) return;', '(cardRef.current.contains(ev.target)||flyout?.primary?.contains(ev.target))) return;')
  source = replace(source, 'state.confirming,\n\t\t\t\tpopup\n', 'state.confirming,\n\t\t\t\tpopup,flyout\n')
  source = replace(source,'if (state.open && state.confirming === null) searchRef.current?.focus();',
    'if (state.open && state.confirming === null && (!flyout || flyout.focus)) searchRef.current?.focus();')
  source = replace(source, '}, [state.open, state.confirming]);\n\t\t\tif (!state.open)',
    '}, [state.open, state.confirming, flyout]);\n\t\t\tif (!state.open)')
  source = replace(source, '  const launcher=cardRef.current?.closest', '  if(flyout){popup.dismiss({focusComposer:true});return;}\n  const launcher=cardRef.current?.closest')
  source = replace(source, 'const left=box.right+width-1<=window.innerWidth-8?box.right-1:Math.max(8,box.left-width+1);',
    'const opensLeft=card.dataset.eworkCascadeSide==="left";\n   const left=!opensLeft&&box.right+width-1<=window.innerWidth-8?box.right-1:Math.max(8,box.left-width+1);')
  return patchSharedMenuBackdrop(hideCascadeBack(source))
}
