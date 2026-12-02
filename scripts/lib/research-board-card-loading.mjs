// Each mounted board owns one queue. New cards and tabs opened later are immediately interactive.
export function createBoardCardQueue(snapshot, win) {
  const pending = new Set(
    [...snapshot.files, ...snapshot.artifacts]
      .filter(
        (node) =>
          node.containerSpec?.type !== 'board-tabs' &&
          !['queued', 'running'].includes(node.generationStatus)
      )
      .map((node) => node.id)
  )
  const visible = new Map()
  const background = new Map()
  let frame = 0,
    painted = false
  const schedule = () => {
    if (!frame && (visible.size || background.size)) frame = win.requestAnimationFrame(flush)
  }
  function flush() {
    frame = 0
    if (painted) {
      // Limit a frame's React work. Keep offscreen cards behind the viewport.
      for (let i = 0; i < 3; i++) {
        const source = visible.size ? visible : background
        const entry = source.entries().next().value
        if (!entry) break
        const [id, notify] = entry
        source.delete(id)
        pending.delete(id)
        notify()
      }
    }
    painted = true
    schedule()
  }
  return {
    reveal(id) {
      const notify = visible.get(id) ?? background.get(id)
      if (!notify) return
      visible.delete(id)
      background.delete(id)
      pending.delete(id)
      notify()
    },
    waiting: (id) => pending.has(id),
    subscribe(id, near, notify) {
      if (!pending.has(id)) return () => {}
      const group = near ? visible : background
      group.set(id, notify)
      schedule()
      return () => {
        if (group.get(id) === notify) group.delete(id)
        if (!visible.size && !background.size && frame) {
          win.cancelAnimationFrame(frame)
          frame = 0
        }
      }
    }
  }
}

export function patchResearchBoardCardLoading(source, restore = false) {
  const marker = '/* odyssey:research-board-card-loading:v2 */'
  const previous = source.includes('/* odyssey:research-board-card-loading:v1 */')
  if (previous && !restore) source = patchResearchBoardCardLoading(source, true)
  if (!previous && source.includes(marker) !== restore) return source
  const insert = (anchor, body, name, before = false) => {
    const start = '/* odyssey:research-board-loading:' + name + ':start */'
    const end = '/* odyssey:research-board-loading:' + name + ':end */'
    if (restore) {
      const a = source.indexOf(start),
        b = source.indexOf(end, a + start.length)
      if (a < 0 || b < 0) throw Error('Incomplete saved board loading patch: ' + name)
      source = source.slice(0, a) + source.slice(b + end.length)
    } else {
      const addition = start + body + end
      replace(anchor, before ? addition + anchor : anchor + addition)
    }
  }
  const replace = (before, after) => {
    if (restore) [before, after] = [after, before]
    if (!source.includes(before)) throw Error('Missing research card loading anchor: ' + before)
    source = source.replace(before, () => after)
  }
  if (!restore || source.includes('/* odyssey:research-board-loading:style:start */')) insert(
    'class ResearchWorkspaceRegistry {',
    '\n  openingStyle(id) { return this.sessions.get(id)?.getWorkbenchStyle?.() ?? createWorkbenchStyleState(this.storage, id).get(); }\n',
    'style'
  )
  const snapshot =
    'const snapshot = (0, react.useSyncExternalStore)(workspace.subscribe, workspace.getBoardTabsRenderSnapshot, workspace.getBoardTabsRenderSnapshot);'
  insert(
    snapshot,
    `
    const nativeGuide = react.useContext(HomeGuideNativeFinancialContext)?.runId;
    const waitingForBoard = sherlockShared(sessionId) && (!boardView?.permissions?.read || !boardView?.canvas);
    const boardCardQueue = react.useMemo(() =>
      !sessionId || sessionId.startsWith('knowledge-view:') || nativeGuide || waitingForBoard
        ? undefined : createBoardCardQueue(workspace.getBoardTabsRenderSnapshot(), window),
      [workspace, nativeGuide, waitingForBoard]);
  `,
    'queue'
  )
  const entry = 'const ResearchStableArtifactCard=stableResearchCard(ResearchCanvasArtifactCard);'
  insert(
    entry,
    marker +
      '\n' +
      createBoardCardQueue.toString() +
      `
    function RestoringResearchCard({boardCardQueue, Card, ...props}) {
      const {node, visible} = props;
      const subscribe = react.useCallback(notify => boardCardQueue?.subscribe(node.id, visible, notify) ?? (() => {}), [boardCardQueue, node.id, visible]);
      const waiting = react.useSyncExternalStore(subscribe, () => boardCardQueue?.waiting(node.id) ?? false);
      if (!waiting || props.editing || props.dragging || props.resizing || ['queued','running'].includes(node.generationStatus)) return react.createElement(Card, props);
      const size = normalizeResearchCanvasNodeGeometry(node);
      return react.createElement('div', {'data-research-card-placeholder':node.id, 'aria-hidden':true,
        onPointerDown:event=>{event.stopPropagation();boardCardQueue.reveal(node.id)},
        style:{position:'absolute',left:node.x,top:node.y,width:size.width,height:size.height,zIndex:researchCanvasStackOrder(node.stackOrder),
          transform:'translate(-50%, -50%)'}},
        react.createElement('div',{className:'ew-grid-header'},react.createElement('i',{'data-opening-card-title':'',className:'ew-skeleton-block'})),
        react.createElement('div',{'data-opening-card-body':node.containerSpec?.type==='table'?'table':'content'},
          Array.from({length:node.containerSpec?.type==='table'?6:2},(_,index)=>
            react.createElement('i',{key:index,className:'ew-skeleton-block'}))));
    }
    `,
    'card',
    true
  )
  for (const card of ['ResearchStableFileCard', 'ResearchStableArtifactCard']) {
    const call = 'jsx)(' + card + ', {'
    replace(call, 'jsx)(RestoringResearchCard, { Card: ' + card + ', boardCardQueue,')
  }
  return source
}
