// Reconcile after sidebar hydration and tab mutations, not only when entering Research.
export function reconcileResearchConversation(coordinator) {
  const service = coordinator.service;
  const snapshot = service?.getSnapshot?.();
  const sessionId = snapshot?.sessionId;
  if (!sessionId) return;
  const activeBinding = coordinator.stores?.get(sessionId)?.getSnapshot().binding?.active;
  // The workbench hides Chat when the center owns it. Keep the saved tab
  // selection intact while a project's right-side conversation is binding.
  if (activeBinding === false) return;
  if (activeBinding === undefined && !coordinator.previous.has(sessionId)) return;
  const find = node => node?.kind === 'leaf'
    ? node.tabs?.find(tab => tab.id === 'sherlock-research-conversation')
    : node?.children?.map(find).find(Boolean);
  const tab = find(snapshot.state?.splits);
  const scope = { sessionId };
  const activeLeaf = node => node?.kind === 'leaf' ? (node.id === snapshot.state?.activePane ? node : null) : node?.children?.map(activeLeaf).find(Boolean);
  const active = activeLeaf(snapshot.state?.splits)?.active;
  const meta = { sherlockPinned: true, sherlockClosable: false };
  if (!tab) {
    service.openTab({ id: 'sherlock-research-conversation', type: 'sherlock-research-conversation',
      title: coordinator.title, path: 'sherlock://research/conversation', meta }, scope);
    if (active && snapshot.state?.rightTabDefault !== true) service.activateTab?.(active, scope);
  } else if (tab.meta?.sherlockPinned !== true || tab.meta?.sherlockClosable !== false) {
    service.updateTab(tab.id, { meta: { ...tab.meta, ...meta } }, scope);
  }
}
export function patchResearchResidentConversation(source) {
  const marker = '/* sherlock:resident-research-conversation:v1 */';
  const entry = 'service.setPanelState?.({ open: true, width: this.researchWidths.get(sessionId) ?? 340 }, scope);';
  if (!source.includes('/* ework:knowledge-resident-conversation */') && source.includes(entry)) source = source.replace(entry, `/* ework:knowledge-resident-conversation */ if (document.body.dataset.workspaceSurface === 'knowledge') {
                  if (this.previous.get(sessionId)?.open === false) {
                    service.setPanelState?.({ open: false }, scope);
                  }
                } else ${entry}`);
  const reconcileStart=source.indexOf('function reconcileResearchConversation(');
  if(reconcileStart>=0) {
    const end=source.indexOf('const defaultResearchSidebar =',reconcileStart);
    if(end<0)throw Error('Resident conversation function boundary missing');
    source=source.slice(0,reconcileStart)+reconcileResearchConversation.toString()+'\n'+source.slice(end);
  }
  const openAnchor="const scope={sessionId:parent};";
  if(!source.includes('/* sherlock:subagent-keeps-parent-chat:v1 */')) {
    if(source.split(openAnchor).length!==2)throw Error('Subagent parent scope anchor missing');
    source=source.replace(openAnchor,openAnchor+"\n          /* sherlock:subagent-keeps-parent-chat:v1 */\n          reconcileResearchConversation(coordinator);");
  }
  const publishAnchor='this.storeFor(sessionId).update({ binding });';
  const publishHook = '/* sherlock:research-binding-reconcile:v1 */\n                ';
  const reconcileBinding = 'if(binding)queueMicrotask(()=>reconcileResearchConversation(this));';
  if (!source.includes(publishHook)) {
    if(source.split(publishAnchor).length!==2)throw Error('Research binding anchor missing');
    source=source.replace(publishAnchor,publishAnchor+'\n                '+publishHook+reconcileBinding);
  } else {
    source=source.replace(publishHook+'if(binding?.active)queueMicrotask(()=>reconcileResearchConversation(this));',publishHook+reconcileBinding);
  }
  const selectionMarker = '/* sherlock:restore-session-sidebar-selection */';
  if (!source.includes(selectionMarker)) {
    const change = (before, after) => {
      if (source.split(before).length !== 2) throw Error('Sidebar selection anchor missing: '+before);
      source = source.replace(before, after);
    };
    change('leave(sessionId) {', 'leave(sessionId, detached = false) {\n                '+selectionMarker+' if (detached) return;');
    // Session switches retain the old session's tab and current selection.
    change('if (sessionChanged && previous.active && previous.sessionId !== void 0) researchSidebar.leave(previous.sessionId);',
           'if (sessionChanged && previous.active && previous.sessionId !== void 0) researchSidebar.leave(previous.sessionId, true);');
    change('if (previous.active && previous.sessionId !== void 0) researchSidebar.leave(previous.sessionId);',
           'if (previous.active && previous.sessionId !== void 0) researchSidebar.leave(previous.sessionId, sessionChanged);');
    change('researchSidebar.leave(current.sessionId);','researchSidebar.leave(current.sessionId, true);');
    change('const researchWidth = service.getSnapshot?.().state?.width;',
           'const sidebarState = service.getSnapshot?.().state;\n                const selectedChat = activeSidebarTabId(sidebarState) === "sherlock-research-conversation";\n                const researchWidth = sidebarState?.width;');
    change('if (previous?.activeTabId !== null && previous?.activeTabId !== void 0) service.activateTab(previous.activeTabId, scope);',
           'if (selectedChat && previous?.activeTabId != null) service.activateTab(previous.activeTabId, scope);');
  }
  const placement = 'conversationPlacement: sessionId => coordinator.storeFor(sessionId),';
  if (!source.includes(placement)) {
    const title = 'title: () => t("research.right.conversation"),';
    if (source.split(title).length !== 2) throw Error('Resident conversation placement anchor missing');
    source = source.replace(title, title + '\n                    ' + placement);
  }
  if (!source.includes('enter(sessionId, preservePanel = false) {')) {
    const change = (before, after) => {
      if (source.split(before).length !== 2) throw Error('Workspace conversation panel anchor missing: '+before);
      source = source.replace(before, after);
    };
    change('enter(sessionId) {', 'enter(sessionId, preservePanel = false) {');
    change('/* ework:knowledge-resident-conversation */ if', 'if (preservePanel) return;\n                /* ework:knowledge-resident-conversation */ if');
    change('leave(sessionId, detached = false) {', 'leave(sessionId, detached = false, preservePanel = false) {');
    change('const previous = this.previous.get(sessionId);\n\t\t\t\tthis.previous.delete(sessionId);\n\t\t\t\tif (service === null) return;',
           'const previous = this.previous.get(sessionId);\n\t\t\t\tthis.previous.delete(sessionId);\n\t\t\t\tif (service === null || preservePanel) return;');
  }
  if (source.includes(marker)) return source;
  const replace = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Research resident conversation anchor missing: '+before);
    source = source.replace(before, after);
  };
  replace('const coordinator = this;', `const coordinator = this;
    ${marker}
    let disposed=false, queued=false;
    const reconcile=()=>{
      if(queued||disposed)return;
      queued=true;
      queueMicrotask(()=>{queued=false;if(!disposed)reconcileResearchConversation(coordinator);});
    };
    const unsubscribeResident=service.subscribeState?.(reconcile);
    reconcile();`);
  replace('unregisterSubagent?.();', 'disposed=true;unsubscribeResident?.();\n          unregisterSubagent?.();');
  replace('const defaultResearchSidebar = new ResearchSidebarCoordinator();', reconcileResearchConversation.toString()+'\nconst defaultResearchSidebar = new ResearchSidebarCoordinator();');
  return source;
}
