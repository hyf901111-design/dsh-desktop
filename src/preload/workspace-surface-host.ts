export type WorkspaceSurface = 'scheduled' | 'integrations' | 'notes' | 'browser' | 'knowledge' | 'shared-session' | 'image-factory' | 'app-factory' | 'app-welcome' | 'messaging';
type SurfaceLocation = {
    surface: WorkspaceSurface;
    route?: string;
};
const switchableApps = new Set<WorkspaceSurface>(['browser', 'image-factory', 'knowledge', 'integrations', 'scheduled', 'app-factory', 'app-welcome', 'messaging']);
/** Native theme markers precede the text-color fallback for older client shells. */
export function workspaceColorScheme(doc: Document): 'light' | 'dark' {
    const html = doc.documentElement;
    const explicit = html.dataset.odysseyTheme;
    if (explicit === 'light' || explicit === 'dark') return explicit;
    if (doc.body.hasAttribute('data-ds-dark-theme') || html.dataset.theme === 'dark' || html.classList.contains('dark')) return 'dark';
    if (html.dataset.theme === 'light') return 'light';
    const color = doc.defaultView?.getComputedStyle(doc.body).color || '';
    return Number(color.match(/\d+/)?.[0] || 0) > 180 ? 'dark' : 'light';
}
/** Coordinates owned workspace surfaces without unmounting their drafts or the conversation. */
export class WorkspaceSurfaceHost {
    private surfaces = new Map<WorkspaceSurface, HTMLElement>();
    private history: SurfaceLocation[] = [];
    private departure?: { source: SurfaceLocation[]; target: string | null; element?: HTMLElement; wasInert: boolean };
    private openedFromHome = false;
    private visits = new WeakSet<SurfaceLocation>();
    private background?: HTMLElement;
    private backgroundWasInert = false;
    private observer?: MutationObserver;
    private resizeObserver?: ResizeObserver;
    private expanded = false;
    private positionFrame = 0;
    constructor(private document: Document) {
        if (!document.getElementById('sherlock-workspace-surface-style')) {
            const style = document.createElement('style');
            style.id = 'sherlock-workspace-surface-style';
            // Body portals owned by the resident workspace need the same visibility
            // boundary as its center pane. The active surface owns its own overlays.
            style.textContent = `
                [data-workspace-surface-hidden=true] { visibility: hidden !important; }
                [data-workspace-conversation-covered] { opacity:0 !important; pointer-events:none !important; }
                body[data-workspace-surface] :is([data-workspace-background-portal], [data-ework-toolbar-owner]) { display: none !important; }
            `;
            document.head.append(style);
        }
        document.addEventListener('sherlock:search-session-opened', this.onSessionOpened);
        document.addEventListener('sherlock:history-session-selected', this.onHistorySelected);
        document.addEventListener('sherlock:sidebar-document-will-open', this.onSidebarDocumentWillOpen);
        document.addEventListener('sherlock:sidebar-home-opened', this.onHomeOpened);
        document.addEventListener('sherlock:conversation-exit-failed', this.restoreDeparture);
        document.addEventListener('click', this.onNavigate, true);
        document.defaultView?.addEventListener('resize', this.schedulePosition);
        document.defaultView?.addEventListener('sherlock:workspace-panel-state', this.onPanelState);
        const Observer = document.defaultView?.MutationObserver;
        if (Observer) {
            this.observer = new Observer(this.onDomChanged);
            this.observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-dsh-sidebar-wide', 'data-odyssey-theme', 'data-theme', 'data-ds-dark-theme', 'class', 'data-odyssey-panel-right','data-odyssey-page','data-ework-turn-session'] });
        }
        const Resize = document.defaultView?.ResizeObserver;
        const sidebar = document.querySelector('[data-dsh-sidebar-root]');
        if (Resize) {
            // ResizeObserver runs after layout and before paint. The fixed
            // surface needs the resident pane's new bounds in this same frame.
            this.resizeObserver = new Resize(this.position);
            if (sidebar) this.resizeObserver.observe(sidebar);
        }
    }
    private usesCenterBounds(surface: WorkspaceSurface) {
        return ['knowledge', 'shared-session', 'image-factory', 'app-factory', 'app-welcome', 'messaging', 'integrations', 'scheduled'].includes(surface);
    }
    register(surface: WorkspaceSurface, element: HTMLElement) {
        this.surfaces.set(surface, element);
        element.hidden = true;
        element.style.display = 'none';
        element.dataset.workspaceSurface = surface;
        // Notes use viewport coordinates from the shared header and pane.
        // The blurred frame creates a fixed-position containing block.
        ((surface === 'notes' || surface === 'browser' || this.usesCenterBounds(surface)) ? this.document.body : this.document.querySelector('.pI_x6G_frame') || this.document.body).append(element);
        if (this.current()?.surface === surface) this.position();
    }
    open(surface: WorkspaceSurface, route?: string, navigation: 'switch' | 'visit' = 'switch') {
        if (this.settingsOpen() && !['notes','browser','knowledge','shared-session'].includes(surface)) { this.closeAll(); return; }
        this.clearDeparture();
        // A note can mount before its open request resolves. The launcher is
        // spent once the editor takes over, including on a history selection.
        if (surface === 'notes' && this.current()?.surface === 'app-welcome') this.history.pop();
        const current = this.history.at(-1);
        if (!current) this.openedFromHome = this.conversationReady(null);
        if (current?.surface !== surface || current.route !== route) {
            const next = { surface, route };
            if (current && switchableApps.has(current.surface) && switchableApps.has(surface)) {
                if (navigation === 'visit') {
                    this.visits.add(next);
                    this.history.push(next);
                } else {
                    // Switching a workspace tab ends the nested app visit.
                    while (this.visits.has(this.current()!) && this.history.length > 1 &&
                        switchableApps.has(this.history.at(-2)!.surface)) this.history.pop();
                    this.history[this.history.length - 1] = next;
                }
            } else this.history.push(next);
        }
        this.sync();
    }
    back() {
        if (this.history.length===1 && this.openedFromHome) {
            const rail=this.document.querySelector('[data-dsh-sidebar-root]');
            if (rail && !rail.dispatchEvent(new this.document.defaultView!.CustomEvent('sherlock:sidebar-show-home',{bubbles:true,cancelable:true}))) return;
        }
        this.popSurface();
    }
    private popSurface() {
        this.clearDeparture();
        const previous = this.history.pop(); this.sync(!!previous);
    }
    close(surface: WorkspaceSurface) { this.history = this.history.filter(location => location.surface !== surface); this.sync(); }
    revealConversation() { this.closeAll(); }
    current() { return this.history.at(-1); }
    currentElement() {
        const location = this.current()
        return location && this.surfaces.get(location.surface)
    }
    setRightPaneExpanded(expanded: boolean) {
        // The native pane owns visibility; only its acknowledgement updates UI state.
        this.dispatch('sherlock:workspace-panel', { surface: this.current()?.surface, open: expanded });
    }
    isRightPaneExpanded() { return this.expanded; }
    private dispatch(name: string, detail: unknown) {
        const EventType = this.document.defaultView?.CustomEvent;
        if (EventType)
            this.document.dispatchEvent(new EventType(name, { detail, bubbles: true }));
    }
    private sync(back = false, notify = true) {
        const current = this.current();
        const previous = this.document.body.dataset.workspaceSurface;
        if (previous && previous !== current?.surface) this.dispatch('sherlock:workspace-surface-will-close', { surface: previous });
        for (const [name, element] of this.surfaces) {
            element.hidden = name !== current?.surface && element !== this.departure?.element;
            element.style.display = element.hidden ? 'none' : '';
        }
        if (current) {
            if (!this.background) {
                this.background = this.document.querySelector<HTMLElement>('.pI_x6G_centerCol') || undefined;
                if (this.background) {
                    this.backgroundWasInert = this.background.inert;
                    this.background.dataset.workspaceSurfaceHidden = 'true';
                }
            }
            // Notes share the resident native header; hidden conversation
            // content cannot receive focus, while the header stays interactive.
            if (this.background) this.background.inert = ['notes','browser','knowledge','shared-session'].includes(current.surface) ? this.backgroundWasInert : true;
            this.document.body.dataset.workspaceSurface = current.surface;
        }
        else {
            if (this.background && !this.departure) {
                this.background.inert = this.backgroundWasInert;
                delete this.background.dataset.workspaceSurfaceHidden;
            }
            if (!this.departure) this.background = undefined;
            delete this.document.body.dataset.workspaceSurface;
            delete this.document.body.dataset.workspaceRightExpanded;
        }
        this.position();
        if (notify) this.dispatch('sherlock:workspace-surface-change', {
            ...current, active: !!current, appInHistory: this.history.some(({ surface }) => switchableApps.has(surface)),
            ...(back && { back })
        });
    }
    private settingsOpen() { return !!this.document.querySelector('.VOzbGW_overlay'); }
    private onDomChanged = () => {
        if(this.departure && this.conversationReady(this.departure.target)) {
            this.clearDeparture();
            this.sync(false,false);
        }
        if (!this.current()) return;
        // Native settings can also mount through keyboard or programmatic navigation.
        // End the surface session instead of concealing it behind another layer.
        if (this.current() && !['notes','browser','knowledge','shared-session'].includes(this.current()?.surface ?? '') && this.settingsOpen()) { this.closeAll(); return; }
        this.schedulePosition();
    };
    private schedulePosition = () => {
        const view = this.document.defaultView;
        if (!this.current() || this.positionFrame || !view) return;
        this.positionFrame = view.requestAnimationFrame(() => { this.positionFrame = 0; this.position(); });
    };
    private position = () => {
        if (this.positionFrame) this.document.defaultView?.cancelAnimationFrame(this.positionFrame);
        this.positionFrame = 0;
        const current = this.current();
        if (!current) return;
        const sidebarElement = this.document.querySelector('[data-dsh-sidebar-root]');
        if (sidebarElement) this.resizeObserver?.observe(sidebarElement);
        const sidebar = sidebarElement?.getBoundingClientRect();
        const left = `${Math.max(10, sidebar?.right || 10)}px`;
        const html = this.document.documentElement;
        const dark = workspaceColorScheme(this.document) === 'dark';
        for (const [name, element] of this.surfaces) {
            if (name !== current.surface) continue;
            element.dataset.settingsOpen = String(this.settingsOpen());
            // BrowserAppView positions both its toolbar and native viewport from
            // the center column. During the sidebar reveal, the inner content
            // can already be 80 or 240 px while the column is still moving.
            if (name !== 'browser' && !this.usesCenterBounds(name) && element.style.left !== left)
                element.style.left = left;
            if (element.dataset.dark !== String(dark))
                element.dataset.dark = String(dark);
            if (this.usesCenterBounds(name)) {
                const center = this.document.querySelector<HTMLElement>('.pI_x6G_centerCol');
                if (center) {
                    const box = center.getBoundingClientRect();
                    const view = this.document.defaultView;
                    const reserved = name !== 'knowledge' ? 0 : Math.max(0, parseFloat(view?.getComputedStyle(html).getPropertyValue('--dsh-sidebar-height') || '') || 0);
                    const paneHeight = Math.max(0, Math.min(box.bottom, view?.innerHeight ?? box.bottom) - box.top);
                    // The native splitter updates this CSS variable throughout dragging.
                    const height = name === 'image-factory' || name === 'app-factory' || name === 'integrations' || name === 'scheduled'
                        ? `max(0px, calc(${paneHeight}px - var(--dsh-sidebar-height, 0px)))`
                        : `${Math.max(0, paneHeight - reserved)}px`;
                    const bounds = { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height };
                    for (const [property, next] of Object.entries(bounds)) {
                        if (element.style.getPropertyValue(property) !== next) element.style.setProperty(property, next);
                    }
                    this.resizeObserver?.observe(center);
                }
            }
            if (element.dataset.workspaceSurface === 'notes') {
                const center = this.document.querySelector<HTMLElement>('.pI_x6G_centerCol');
                const header = this.document.querySelector<HTMLElement>('[data-ework-notes-session]');
                if (center && header) {
                    const pane = center.getBoundingClientRect(), chrome = header.getBoundingClientRect();
                    const viewport = header.closest<HTMLElement>('.wSkVaW_root[data-odyssey-page]');
                    const bottom = Math.min(pane.bottom, viewport?.getBoundingClientRect().bottom ?? pane.bottom);
                    const view = this.document.defaultView;
                    element.style.left = `${Math.max(0, pane.left)}px`;
                    element.style.top = `${Math.max(0, chrome.bottom)}px`;
                    element.style.right = `${Math.max(0, (view?.innerWidth || pane.right) - pane.right)}px`;
                    element.style.bottom = `${Math.max(0, (view?.innerHeight || pane.bottom) - bottom)}px`;
                    this.resizeObserver?.observe(center);
                    this.resizeObserver?.observe(header);
                    if (viewport) this.resizeObserver?.observe(viewport);
                }
            }
        }
    };
    private onPanelState = (event: Event) => {
        const detail=(event as CustomEvent<{surface?:string;open?:boolean}>).detail;
        if((detail?.surface==='integrations' || detail?.surface==='scheduled') && typeof detail.open==='boolean') {
            this.expanded=detail.open;
            if (this.current()?.surface === detail.surface) {
                this.document.body.dataset.workspaceRightExpanded=String(detail.open);
                // The same native button remains mounted in both states, so focus stays put.
            }
        }
    };
    private conversationReady(target: string | null) {
        const pane = this.document.querySelector('.pI_x6G_centerCol');
        if (!pane) return false;
        return [...pane.querySelectorAll<HTMLElement>('.wSkVaW_root[data-odyssey-page]')].some(root =>
            !root.closest('[data-odyssey-subagent-panel],[hidden]') &&
            (root.dataset.eworkTurnSession ?? null) === target &&
            (root.dataset.odysseyPage === 'home' || target !== null &&
                root.dataset.odysseyPage === 'conversation' && !!root.querySelector('[class*="_openError"]')));
    }
    private clearDeparture() {
        const departure = this.departure;
        if (!departure) return;
        if (departure.element) departure.element.inert = departure.wasInert;
        this.background?.removeAttribute('data-workspace-conversation-covered');
        this.departure = undefined;
    }
    private onHomeOpened = (event: Event) => {
        const target = (event as CustomEvent).detail?.conversationTarget;
        const current = this.current(), element = current && this.surfaces.get(current.surface);
        this.clearDeparture();
        if (target === null || typeof target === 'string') {
            if (!this.background) {
                this.background = this.document.querySelector<HTMLElement>('.pI_x6G_centerCol') ?? undefined;
                this.backgroundWasInert = this.background?.inert ?? false;
            }
            if (this.background) {
                // Close the logical app before notifying its session listeners, but
                // expose the native pane only after React has committed that Home.
                this.departure = {source: this.history, target, element, wasInert: element?.inert ?? false};
                if (element) element.inert = true;
                this.background.inert = true;
                this.background.setAttribute('data-workspace-conversation-covered', '');
            }
        }
        this.history = [];
        this.sync();
        if (this.departure && this.conversationReady(target)) this.onDomChanged();
    };
    private restoreDeparture = () => {
        if (!this.departure) return;
        this.history = this.departure.source;
        this.clearDeparture();
        this.sync();
    };
    private closeAll = () => { this.clearDeparture();this.history = []; this.sync(); };
    // The native notes view owns its lifecycle. Opening the same session does
    // not unmount it and must not hide its content behind a selected tab.
    private onSessionOpened = () => { if (this.current()?.surface !== 'notes') this.closeAll(); };
    private onHistorySelected = () => { if (this.departure || this.current()?.surface === 'app-welcome') this.closeAll(); };
    private onSidebarDocumentWillOpen = (event: Event) => {
        const {view,history} = (event as CustomEvent<{ view?: 'chat' | 'research' | 'notes' | 'spreadsheet' | 'presentation'; history?:boolean }>).detail ?? {};
        const surface = this.current()?.surface;
        if (surface && ((history && surface === 'image-factory') || view === 'chat' || view === 'research' || view === 'presentation' || view === 'spreadsheet' || (view === 'notes' && surface !== 'notes')))
            this.closeAll();
    };
    private onNavigate = (event: Event) => {
        const target = event.target as Element;
        if(target?.closest?.('[data-sidebar-home],[data-sidebar-chat-entry],[data-sidebar-session-view],[data-sidebar-add-workspace]')) return;
        // Restoring the rail during an app exit is not another navigation.
        if (target?.closest?.('[data-dsh-sidebar-root] .hHd-Xa_toggle')) return;
        if (this.document.documentElement.dataset.sidebarFilter && target?.closest?.('[data-srb-workspace-list],[data-srb-section-header]')) return;
        if(this.departure && target?.closest?.('[data-dsh-sidebar-root] button,[data-dsh-sidebar-root] [role=row],.VOzbGW_trigger')) this.closeAll();
        if (!this.current())return;
        // History preflight snapshots the current canvas before it dispatches
        // sidebar-document-will-open. Closing here would record the chat behind it.
        if (this.current()?.surface === 'image-factory' && target?.closest?.(
            '[data-sidebar-research-entry], [data-srb-workspace-list] [role=treeitem][aria-selected], .srb-board-title'
        )) return;
        if (this.current()?.surface === 'notes' && target?.closest?.('[data-srb-tabs] [data-conversation-view-id]:not([data-conversation-view-id="notes"])')) { this.closeAll(); return; }
        // Account/settings entries ultimately click this existing native trigger.
        // Release inert and cancel the active surface before React mounts settings.
        if (target?.closest?.('.VOzbGW_trigger')) { if (!['notes','browser','knowledge','shared-session'].includes(this.current()?.surface ?? '')) this.closeAll(); return; }
        if (target?.closest?.('[data-sidebar-session-search],.st-more-zone,[data-dsh-sidebar-root] .YDXeBa_rowActions'))
            return;
        if (this.current()?.surface !== 'notes' && !target?.closest?.('[data-sidebar-browser],[data-sidebar-knowledge],[data-sidebar-image-factory],.st-more-zone') && target?.closest?.('[data-dsh-sidebar-root] [class*="_sessionRow"],[data-dsh-sidebar-root] [role=row],.hHd-Xa_newSession'))
            this.closeAll();
    };
    dispose() {
        this.closeAll();
        this.observer?.disconnect();
        this.resizeObserver?.disconnect();
        this.document.removeEventListener('sherlock:search-session-opened', this.onSessionOpened);
        this.document.removeEventListener('sherlock:history-session-selected', this.onHistorySelected);
        this.document.removeEventListener('sherlock:sidebar-document-will-open', this.onSidebarDocumentWillOpen);
        this.document.removeEventListener('sherlock:sidebar-home-opened', this.onHomeOpened);
        this.document.removeEventListener('sherlock:conversation-exit-failed', this.restoreDeparture);
        this.document.removeEventListener('click', this.onNavigate, true);
        this.document.defaultView?.removeEventListener('resize', this.schedulePosition);
        this.document.defaultView?.removeEventListener('sherlock:workspace-panel-state', this.onPanelState);
        this.surfaces.clear();
    }
}
