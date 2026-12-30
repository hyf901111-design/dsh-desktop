import { afterAll, beforeAll, expect, it } from 'vitest'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { patchDshFileDropClientSource } from '../src/main/state/dsh-file-drop-compat'

let browser
let bundle

beforeAll(async () => {
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH
    ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  browser = await playwright.chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  const output = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
      import { BrowserAppView } from './src/preload/browser/view'
      import { mountFloatingSurfaces } from './src/preload/floating-surfaces'
      import { mountKnowledgeWorkspace } from './src/preload/knowledge/workspace'
      import { keepWorkspaceViewsExpanded, mountWorkspaceViewCustomization } from './src/preload/workspace-view-shortcuts'
      import { mountNavigationShortcuts } from './src/preload/navigation-shortcuts'
      import { mountDesktopShellStyles } from './src/preload/shell-style'
      if (document.body.hasAttribute('data-test-topbar-editor')) {
        mountDesktopShellStyles(document)
        window.editorNavigation = { top: ['spreadsheet', 'image-factory', 'research', 'knowledge'] }
        mountNavigationShortcuts(document, {
          read: () => window.editorNavigation,
          save: value => { window.editorNavigation = value; return true },
          open: () => {}
        })
        mountWorkspaceViewCustomization(document)
      }
      window.keepWorkspaceViewsExpanded = keepWorkspaceViewsExpanded
      import { mountKnowledgePanels } from './src/preload/knowledge/panel'
      import { createHomeGuidePointer } from './src/preload/home-guide-pointer'
      import guideStyles from './src/preload/home-guides.css?raw'
      import { openHomePresentationReference } from './scripts/lib/home-guide-presentation-native.mjs'
      import { installKnowledgeSidebar, installKnowledgeSourceNavigation } from './scripts/lib/knowledge-client.mjs'
      import React from 'react'
      import { createRoot } from 'react-dom/client'
      if (document.body.hasAttribute('data-test-native-drops')) {
        window.installComposerDrop = source => {
          const previous = window.__ModuleLoader__
          window.__ModuleLoader__ = { load: plugin => plugin.factory(() => React).apply({
            effect: setup => setup(),
            slots: {
              inject: (_name, register) => register(),
              register: (slot, render) => {
                if (slot.id !== 'file-drop') return
                createRoot(document.querySelector('[data-test-drop-composer]')).render(render({
                  sessionId: 'composer', input: { draft: '' },
                  inputActions: { insertFilePaths: paths => window.composerPaths.push(...paths) }
                }))
              }
            }
          }) }
          try { new Function(source)() } finally { window.__ModuleLoader__ = previous }
        }
        window.composerPaths = []
        window.dshDesktop = { getPathForFile: file => '/upload/' + file.name }
      }
      const host = new WorkspaceSurfaceHost(document)
      const testPagination = document.body.hasAttribute('data-test-pagination')
      if (testPagination || document.body.hasAttribute('data-test-session-directory')) {
        const byId = testPagination ? Object.fromEntries(['research', 'notes', 'spreadsheet'].flatMap(mode =>
          Array.from({ length: 43 }, (_, index) => ['paged-' + mode + '-' + index, {
            title: '分页会话-' + mode + '-' + index, updatedAt: 1700000000000 - index
          }])
        )) : {
          board: { title: '消费行业研究看板', updatedAt: 1700000000000 },
          board2: { title: '新品调研看板', updatedAt: 1670000000000 },
          note: { title: '季度会议笔记', updatedAt: 1690000000000 },
          sheet: { title: '渠道库存表格', updatedAt: 1680000000000 },
          blankBoard: { title: '空白研究看板' }, blankNote: { title: '空白笔记' }, blankSheet: { title: '空白表格' },
          chat: { title: '普通对话' },
          removed: { title: '已删除表格', removed: true },
          child: { title: '子任务', parentId: 'note' }
        }
        const opened = new Map()
        installKnowledgeSourceNavigation({ document,
          sessions: { list: { getSnapshot: () => ({ ids: Object.keys(byId), byId }) }, subagentAddress: () => undefined,
            open: id => { window.openedSession = { id, view: opened.get(id) } } },
          workspaces: { list: { getSnapshot: () => ({ items: [{ title: '行业跟踪', sessionIds: ['board', 'note', 'sheet'] }] }) } },
          selectView: (id, view) => opened.set(id, view),
          boards: () => ({ isBoardOnly: id => id.startsWith('paged-research-') || ['board', 'board2', 'blankBoard'].includes(id) })
        })
      }
      if (document.body.hasAttribute('data-test-browser-topbar')) {
        const browser = new BrowserAppView(document, {
          subscribe: () => () => {},
          request: async () => ({
            tabs: [{ id: 'start', title: '新标签页', url: '', zoom: 1 }], activeId: 'start',
            history: [], closed: [], bookmarks: [], folders: [], downloads: [], settings: { bookmarksBar: true }
          }),
          layout: async () => true
        }, host)
        window.openBrowser = () => browser.open()
      }
      const longFolder = document.body.dataset.testFolderName
      if (longFolder) mountFloatingSurfaces(document)
      window.openLibrarySettings = () => document.dispatchEvent(new CustomEvent('sherlock:knowledge-show-section', { detail: 'memory' }))
      const moreFormats = document.body.hasAttribute('data-test-formats')
        ? ['pdf', 'docx', 'xlsx', 'png', 'mp3', 'mp4', 'bin'].map((suffix, index) => ({
          id: 'f' + index, name: '格式验收.' + suffix, source: 'upload'
        })) : []
      const pagedFiles = Array.from({ length: 43 }, (_, index) => ({
        id: 'paged-file-' + index, name: '分页文件-' + index + '.md', source: 'upload', folderId: 'f',
        updatedAt: 1700000000000 - index, size: 8192, starred: true, saved: true,
        share: { id: 'share-' + index, category: '行业研究' }
      }))
      const documents = testPagination ? pagedFiles : [
        ...moreFormats,
        ...(document.body.hasAttribute('data-test-factory-archive') ? [
          { id: 'old-png', name: '初稿.png', generatedBy: 'image-factory', source: 'generated', sessionId: 'source-canvas' },
          { id: 'new-png', name: '定稿.png', generatedBy: 'image-factory', source: 'generated', sessionId: 'source-canvas' },
        ] : []),
        { id: 'a', name: '消费行业周报.md', source: 'generated', saved: true },
        { id: 'b', name: '研究写作规范.md', source: 'upload', folderId: 'f', size: 4096 },
        { id: 'c', name: '演示文稿.pptx', source: 'upload', folderId: 'f', size: 16384, updatedAt: 1762080000000 }
      ].map(row => ({ size: 8192, updatedAt: 1761993600000, starred: false, saved: false, ...row }))
      window.data = { documents, folders: [{ id: 'f', name: longFolder || '研究资料' }] }
      window.markdown = { text: '# 研究写作规范', revision: 'first' }
      const nativeTabs = document.querySelector('[data-test-knowledge-native-tabs]')
      if (nativeTabs) {
        const tabRoot = createRoot(nativeTabs)
        const registered = new Map()
        const scope = { sessionId: nativeTabs.dataset.testKnowledgeNativeTabs || 'preview-session' }
        const nativeEditor = nativeTabs.hasAttribute('data-test-real-viewer')
        if (nativeEditor) window.dshDesktop = { knowledgeFilePreview: async () => ({}) }
        let active
        const renderTab = () => tabRoot.render(React.createElement(React.Fragment, null,
          React.createElement('span', { role: 'tab' }, active.title),
          nativeEditor ? React.createElement('output', null, active.type + ' ' + active.path)
            : React.createElement(registered.get(active.type).component, { tab: active, scope })
        ))
        globalThis.react = React
        installKnowledgeSidebar({ document, service: {
          registerTab(descriptor) {
            registered.set(descriptor.id, descriptor)
            return () => registered.delete(descriptor.id)
          },
          getSnapshot: () => scope,
          openTab(tab) {
            if (nativeEditor) nativeTabs.dataset.panelOpen = 'true'
            active = tab
            renderTab()
          },
          closeTab(id) {
            if (id === active?.id) { active = undefined; tabRoot.render(null) }
          },
          setPanelState(patch, targetScope) {
            if (targetScope !== scope && targetScope.sessionId !== scope.sessionId) throw Error('wrong scope')
            nativeTabs.dataset.panelOpen = String(patch.open)
          },
          updateTab(id, patch, targetScope) {
            if (id !== active.id || targetScope.sessionId !== scope.sessionId) throw Error('wrong native tab')
            active = { ...active, ...patch }
            renderTab()
          }
        } })
        const file = documents.find(row => row.id === 'b')
        file.id = '60088dae-e7fe-4b33-ab36-c9dcf069aa58'
        window.openNativeKnowledgePreview = () => document.dispatchEvent(new CustomEvent('sherlock:knowledge-preview-file', {
          detail: { id: file.id, name: file.name }, cancelable: true
        }))
      }
      if (document.querySelector('[data-knowledge-panel-file="decafbaddecafbaddecafbaddecafbad"]')) window.sharedPreview = {
        document: { id: 'decafbad'.repeat(4), name: '可撤销的分享.md', source: 'upload',
          size: 8192, updatedAt: 2, starred: false, saved: false, received: { owner: '共享人', category: '行业研究' } },
        text: '# 初次共享正文'
      }
      window.sharedPreviewReads = 0
      let useMemory = false
      let memoryDocument = { content: '## 记忆验收正文', hash: 'first' }
      const memory = { request: async command => {
        if (command.type === 'settings') useMemory = command.use
        if (command.type === 'document-save') {
          if (command.expectedHash !== memoryDocument.hash) throw Error('修改已冲突')
          memoryDocument = { content: command.content, hash: 'saved' }
        }
        return { owner: 'test-account', settings: { use: useMemory }, document: { ...memoryDocument } }
      } }
      mountKnowledgePanels(document, {
        memory,
        revealConversation: () => host.revealConversation(),
        snapshot: async () => window.panelLocalPending ?? structuredClone(window.data),
        preview: async id => {
          if (id === 'decafbad'.repeat(4)) {
            window.sharedPreviewReads++
            if (!window.sharedPreview) throw Error('该文件已取消共享或不可用。')
            return structuredClone(window.sharedPreview)
          }
          return { document: documents.find(row => row.id === id), text: window.markdown.text }
        },
        markdown: async () => ({ ...window.markdown }),
        saveMarkdown: async (id, revision, text) => {
          if (revision !== window.markdown.revision) throw Error('文件已被修改')
          window.markdown = { text, revision: 'saved' }
          return { document: documents.find(row => row.id === id), revision: 'saved' }
        },
        received: async () => {
          if (window.panelSharedPending) return window.panelSharedPending
          if (window.sharedCatalogError) throw Error(window.sharedCatalogError)
          return [
            ...(window.sharedPreview ? [structuredClone(window.sharedPreview.document)] : []),
            { id: 'r1', name: '共享行业资料.pdf', source: 'upload', size: 1024, updatedAt: 1,
              starred: false, saved: false, received: { owner: '共享人', category: '行业研究' } },
            { id: 'r2', name: '共享数据表.xlsx', source: 'upload', size: 8192, updatedAt: 2,
              starred: false, saved: false, received: { owner: '共享人', category: '数据分析' } }
          ]
        }
      })
      if (document.body.hasAttribute('data-test-ppt-reference')) {
        const style = document.createElement('style')
        style.textContent = guideStyles
        document.head.append(style)
        window.presentationReplay = { createHomeGuidePointer, openHomePresentationReference }
      }
      const uploads = new Map()
      const recentSearches = []
      window.addEventListener('sherlock:workspace-surface-change', () => {})
      window.finishImport = (name, error) => {
        const entry = [...uploads.values()].find(upload => upload.name === name)
        if (!entry) throw Error('missing upload '+name)
        uploads.delete(entry.id)
        if (error) { entry.reject(Error(error)); return }
        const document = { id: entry.id, name, folderId: entry.folderId, source: 'upload',
          size: 16384, updatedAt: Date.now(), saved: false, starred: false }
        window.data.documents.push(document)
        entry.resolve(document)
      }
      mountKnowledgeWorkspace(document, host, {
        cloudRequest: document.body.hasAttribute('data-test-cloud-library') ? command => window.cloudBridge(command) : undefined,
        primaryAssistant: async () => window.libraryAssistant ?? null,
        subscribeAssistant(listener) {
          document.addEventListener('test-assistant-changed', listener)
          return () => document.removeEventListener('test-assistant-changed', listener)
        },
        memory,
        async openFileInEditor(source, mode) { window.openFileRequest = { source, mode } },
        async openImageProject(id) { window.openImageRequest = { id, action: 'project' } },
        async openImageFactoryCopy(id) { window.openImageRequest = { id, action: 'copy' } },
        async openImageFactorySource(id) { window.openImageRequest = { id, action: 'source' } },
        async request(method, args) {
          if (method === 'snapshot') return structuredClone(window.data)
          if (method === 'edit' && args.type === 'create-folder') {
            window.data.folders.push({ id: 'new-folder', name: args.name })
            return structuredClone(window.data)
          }
          if (method === 'edit' && args.type === 'move') {
            window.data.documents.find(row => row.id === args.id).folderId = args.folderId
            return structuredClone(window.data)
          }
          if (method === 'share-session' || method === 'unshare-session') {
            const key = args.mode + ':' + args.id
            window.sessionShareAction = { method, ...args }
            window.data.sessionShares ??= {}
            if (method === 'share-session') window.data.sessionShares[key] = { id: 'a'.repeat(32), category: args.category }
            else delete window.data.sessionShares[key]
            return structuredClone(window.data)
          }
          if (method === 'recent-searches') return [...recentSearches]
          if (method === 'remember-search') {
            const index = recentSearches.indexOf(args.query)
            if (index >= 0) recentSearches.splice(index, 1)
            recentSearches.unshift(args.query)
            return [...recentSearches]
          }
          if (method === 'pick') return ['/tmp/上传成功.md', '/tmp/上传取消.pdf']
          if (method === 'import-file') {
            const name = args.path.split('/').at(-1)
            queueMicrotask(() => window.emitImportProgress({ id: args.transferId, copied: 8192, total: 16384 }))
            return new Promise((resolve, reject) => uploads.set(args.transferId, {
              resolve, reject, id: args.transferId, name, folderId: args.folderId
            }))
          }
          if (method === 'cancel-import') {
            const entry = uploads.get(args.transferId)
            uploads.delete(args.transferId)
            entry?.reject(Error('cancelled'))
            return
          }
          if (method === 'session-evidence') return args.ids.map(id => ({
            id, hasContent: testPagination ? id.startsWith('paged-' + args.mode + '-')
              : ({ research: ['board', 'board2'], notes: ['note'], spreadsheet: ['sheet', 'removed', 'child'] })[args.mode].includes(id)
          }))
          if (method === 'received') {
            if (window.sharedCatalogError) throw Error(window.sharedCatalogError)
            if (window.waitForSharedCatalog) return window.waitForSharedCatalog
            if (testPagination) return pagedFiles.map(({ share, folderId, ...row }) => ({
              ...row, id: 'received-' + row.id, received: { owner: '验收账号', category: '行业研究' }
            }))
            if (document.querySelector('[data-knowledge-panel-file="decafbaddecafbaddecafbaddecafbad"]')) {
              return window.sharedPreview ? [structuredClone(window.sharedPreview.document)] : []
            }
            return [{ id: 'shared-layout', name: '渠道调研验收.md', source: 'upload', size: 1024, updatedAt: 1,
              starred: false, saved: false, received: { owner: '验收所有者', category: '行业研究' } }]
          }
          if (method === 'preview') return { document: documents.find(d => d.id === args.id), text: '# 研究写作规范' }
          throw new Error('Unexpected bridge method '+method)
        },
        subscribe(listener) {
          document.addEventListener('sherlock:knowledge-changed', listener)
          return () => document.removeEventListener('sherlock:knowledge-changed', listener)
        },
        subscribeImportProgress(listener) { window.emitImportProgress = listener; return () => {} },
        subscribeAction(listener) { window.applyKnowledgeAction = listener; return () => {} },
        reply(response) {
          window.knowledgeActionResult = response
          window.rowsAtKnowledgeReply = Array.from(document.querySelectorAll('.knowledge-table tbody .knowledge-file-title')).map(element => element.textContent)
        },
        path: file => document.body.hasAttribute('data-test-native-drops') ? '/upload/' + file.name : ''
      })
      window.dispatchEvent(new Event('sherlock:knowledge-open'))
    ` },
    bundle: true, write: false, format: 'iife', platform: 'browser', loader: { '.css': 'empty' },
    plugins: [{ name: 'inline-design-assets', setup(builder) {
      builder.onResolve({ filter: /\?(inline|raw)$/ }, async args => {
        const resolved = await builder.resolve(args.path.split('?')[0], { resolveDir: args.resolveDir, kind: args.kind })
        return { path: resolved.path, namespace: 'inline-design-assets' }
      })
      builder.onLoad({ filter: /.*/, namespace: 'inline-design-assets' }, async args => {
        const source = await readFile(args.path, 'utf8')
        const content = args.path.endsWith('.svg') ? 'data:image/svg+xml,' + encodeURIComponent(source) : source
        return { contents: JSON.stringify(content), loader: 'json' }
      })
    } }]
  })
  bundle = output.outputFiles[0].text
}, 20_000)

afterAll(async () => { await browser?.close() })

it('resizes the classification rail and preserves room for the file list', async () => {
  const page = await browser.newPage({ viewport: { width: 1260, height: 760 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><main class="pI_x6G_centerCol" style="position:fixed;inset:10px"></main>' }))
    await page.goto('https://knowledge.test/')
    await page.addScriptTag({ content: bundle })
    const rail = page.getByRole('navigation', { name: '知识库分类' })
    const divider = page.getByRole('separator', { name: '调整知识库分类栏宽度' })
    const list = page.locator('.knowledge-file-list')
    const original = await rail.boundingBox()
    const originalList = await list.boundingBox()
    const drag = async delta => {
      const box = await divider.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2 + delta, box.y + box.height / 2, { steps: 5 })
      await page.mouse.up()
    }
    await drag(100)
    await expect.poll(async () => (await rail.boundingBox()).width).toBe(original.width + 100)
    expect((await list.boundingBox()).x).toBe(originalList.x + 100)
    await page.setViewportSize({ width: 420, height: 710 })
    await expect.poll(async () => (await list.boundingBox()).width).toBeGreaterThanOrEqual(240)
    await page.setViewportSize({ width: 1260, height: 760 })
    await expect.poll(async () => (await rail.boundingBox()).width).toBe(original.width + 100)
    await drag(-50)
    await expect.poll(async () => (await rail.boundingBox()).width).toBe(original.width + 50)
    await divider.press('Home')
    expect(await divider.getAttribute('aria-valuenow')).toBe(await divider.getAttribute('aria-valuemin'))
    await divider.dblclick()
    await expect.poll(async () => (await rail.boundingBox()).width).toBe(original.width)

    await page.getByRole('button', { name: /手动收藏 1/ }).click()
    const fileName = list.locator('.knowledge-file-title > span').first()
    for (const width of [900, 720, 480, 420]) {
      await page.setViewportSize({ width, height: 710 })
      await divider.press('End')
      expect((await list.getByRole('heading', { name: '手动收藏' }).boundingBox()).width).toBeGreaterThan(60)
      expect((await fileName.boundingBox()).width).toBeGreaterThan(72)
      expect(await list.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    }
    await divider.hover()
    expect(await divider.evaluate(el => getComputedStyle(el, '::after').width)).toBe('1px')
  } finally { await page.close() }
}, 15_000)

it('manages cloud knowledge files in narrow layouts and opens scoped right-hand tabs', async () => {
  const page = await browser.newPage({ viewport: { width: 1260, height: 760 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: `
      <!doctype html><title>Cloud Knowledge QA</title><body data-test-cloud-library>
        <aside data-test-knowledge-native-tabs data-test-real-viewer style="position:fixed;right:0"></aside>
        <main class="pI_x6G_centerCol" style="position:fixed;inset:10px"></main>
      </body>` }))
    await page.goto('https://knowledge.test/')
    await page.evaluate(() => {
      const make = (id, name, folder, text) => ({ id, name, folder, text, updatedAt: 1788000000000, size: 1536, indexed: true })
      const market = make('10000000-0000-4000-8000-000000000001', '行业研究.md', '研究资料', '模拟资料。正文包含特征词赤道样本。')
      const project = make('project', '项目复盘.md', '', '项目复盘正文。')
      const uploaded = make('10000000-0000-4000-8000-000000000002', '上传的研究笔记.md', '', '本次上传的正文。')
      const nextAccount = make('next', '第二个账号的资料.md', '', '第二个账号的正文。')
      let records = [market, project]
      window.libraryAssistant = { name: '蓝图', avatar: 'data:image/svg+xml,%3Csvg%20xmlns="http://www.w3.org/2000/svg"/%3E' }
      window.cloudActions = []
      window.changeCloudAccount = () => {
        records = [nextAccount]
        window.libraryAssistant = { name: '另一位主智能体' }
        document.dispatchEvent(new Event('sherlock:knowledge-account-changed'))
      }
      const summarize = ({ text, ...summary }) => summary
      window.cloudBridge = async command => {
        window.cloudActions.push(command)
        if (command.action === 'list') {
          if (window.cloudOffline) throw Error('无法连接云端知识库，请检查网络连接后重试。')
          const matches = records.filter(row => [row.name, row.folder, row.text].some(value => value.includes(command.query)))
          const page = command.offset === 0 ? matches.slice(0, 1) : matches.slice(1)
          return { items: page.map(summarize), nextOffset: command.offset === 0 && matches.length > 1 ? 50 : null }
        }
        if (command.action === 'upload') {
          records.unshift(uploaded)
          return { added: 1, failed: [] }
        }
        const row = records.find(row => row.id === command.id)
        if (command.action === 'edit') Object.assign(row, { name: command.name, folder: command.folder })
        if (command.action === 'remove') records = records.filter(row => row.id !== command.id)
      }
    })
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const cloud = library.getByRole('button', { name: '蓝图的知识库', exact: true })
    await cloud.click()
    expect(await cloud.getAttribute('aria-current')).toBe('page')
    expect(await cloud.locator('img').getAttribute('src')).toMatch(/^data:image\/svg\+xml,/u)
    await page.evaluate(() => {
      window.libraryAssistant = { ...window.libraryAssistant, name: '新蓝图' }
      document.dispatchEvent(new Event('test-assistant-changed'))
    })
    await library.getByRole('heading', { name: '新蓝图的知识库', exact: true }).waitFor()
    await library.getByRole('button', { name: '新蓝图的知识库', exact: true }).waitFor()
    expect(await page.title()).toBe('Cloud Knowledge QA')
    expect(page.url()).toBe('https://knowledge.test/')
    await library.getByText('行业研究.md', { exact: true }).waitFor()
    await library.getByRole('button', { name: '加载更多' }).click()
    await library.getByText('项目复盘.md', { exact: true }).waitFor()

    const search = library.getByRole('searchbox', { name: '搜索云端文件名或正文' })
    await search.fill('赤道样本')
    await library.getByText('行业研究.md', { exact: true }).waitFor()
    expect(await library.getByText('项目复盘.md', { exact: true }).count()).toBe(0)
    const list = library.locator('.knowledge-cloud-library')
    const tab = page.locator('[data-test-knowledge-native-tabs]')
    const menu = library.getByRole('group', { name: '更多操作' })
    const more = name => list.getByRole('button', { name: name + '的更多操作' })
    const divider = library.getByRole('separator')
    await list.getByRole('columnheader', { name: '操作' }).waitFor()
    for (const width of [1260, 760, 700, 530, 420]) {
      await page.setViewportSize({ width, height: 760 })
      for (const key of ['Home', 'End']) {
        await divider.press(key)
        await expect.poll(() => list.evaluate(el => {
          const box = node => node.getBoundingClientRect()
          const controls = [...el.querySelectorAll('h2, .knowledge-search, .knowledge-toolbar > button')]
          const bounds = box(el)
          return controls.every((node, i) => {
            const a = box(node)
            return a.width > 0 && a.left >= bounds.left && a.right <= bounds.right + 1 &&
              controls.slice(i + 1).every(other => {
                const b = box(other)
                return a.right <= b.left || a.bottom <= b.top || b.right <= a.left || b.bottom <= a.top
              })
          }) && el.querySelector('.knowledge-file-title').clientWidth >= 72 &&
            box(el.querySelector('td:last-child button')).right <= bounds.right &&
            [...el.querySelectorAll('.knowledge-table-wrap,.knowledge-toolbar')].every(n => n.scrollWidth <= n.clientWidth + 1)
        })).toBe(true)
      }
    }
    await list.getByText('行业研究.md').click()
    await tab.getByRole('tab', { name: '行业研究.md' }).waitFor()
    expect(await tab.getAttribute('data-panel-open')).toBe('true')
    expect(await tab.locator('output').innerText()).toBe('editor knowledge/cloud:10000000-0000-4000-8000-000000000001/行业研究.md')
    expect(await library.locator('.knowledge-preview').count()).toBe(0)
    await more('行业研究.md').click()
    await menu.getByRole('button', { name: '打开文件' }).click()
    await list.getByText('行业研究.md').click({ button: 'right' })
    await menu.getByRole('button', { name: '下载', exact: true }).click()
    expect(await page.evaluate(() => window.cloudActions.find(command => command.action === 'download'))).toEqual({
      action: 'download', id: '10000000-0000-4000-8000-000000000001'
    })
    await page.setViewportSize({ width: 1260, height: 760 })
    await more('行业研究.md').click()
    await menu.getByRole('button', { name: '重命名或移动', exact: true }).click()
    const edit = page.getByRole('dialog', { name: '重命名或移动文件' })
    await edit.getByLabel('文件名').fill('行业研究更新.md')
    await edit.getByLabel('文件夹').fill('档案')
    await edit.getByRole('button', { name: '保存', exact: true }).click()
    await tab.getByText('行业研究更新.md', { exact: true }).waitFor()
    await list.getByTitle('档案', { exact: true }).waitFor()
    await more('行业研究更新.md').click()
    await menu.getByRole('button', { name: '删除', exact: true }).click()
    const remove = page.getByRole('dialog', { name: '删除云端文件' })
    await remove.getByRole('button', { name: '取消', exact: true }).click()
    await more('行业研究更新.md').click()
    await menu.getByRole('button', { name: '删除', exact: true }).click()
    await remove.getByRole('button', { name: '删除', exact: true }).click()
    await library.getByText('没有符合条件的云端文件。').waitFor()
    expect(await tab.getByRole('tab').count()).toBe(0)

    await library.getByRole('button', { name: '清除搜索' }).click()
    await library.getByRole('button', { name: '上传文件' }).click()
    await library.getByText('已上传 1 个文件。').waitFor()
    await library.getByText('上传的研究笔记.md', { exact: true }).waitFor()
    await library.getByText('上传的研究笔记.md', { exact: true }).click()
    await tab.getByRole('tab', { name: '上传的研究笔记.md' }).waitFor()
    await page.evaluate(() => window.changeCloudAccount())
    await library.getByText('第二个账号的资料.md', { exact: true }).waitFor()
    await library.getByRole('heading', { name: '另一位主智能体的知识库', exact: true }).waitFor()
    expect(await tab.getByRole('tab').count()).toBe(0)
    expect(await library.getByText('本次上传的正文。').count()).toBe(0)

    await page.evaluate(() => { window.cloudOffline = true })
    await library.getByRole('button', { name: '刷新云端列表' }).click()
    await library.getByRole('alert').getByText('无法连接云端知识库，请检查网络连接后重试。').waitFor()
    await page.evaluate(() => { window.cloudOffline = false })
    await library.getByRole('button', { name: '重试', exact: true }).click()
    await library.getByText('第二个账号的资料.md', { exact: true }).waitFor()
    await library.getByRole('button', { name: /^所有文件/u }).click()
    expect(await library.getByRole('heading', { name: '所有文件' }).isVisible()).toBe(true)
    expect(errors).toEqual([])
  } finally { await page.close() }
}, 20_000)

it('opens the animated PPT sidebar and keeps its knowledge reference visible after dragging it into the composer', async () => {
  const page = await browser.newPage({ viewport: { width: 980, height: 820 }, reducedMotion: 'reduce' })
  try {
    await page.setContent(`
      <body data-test-ppt-reference data-ds-dark-theme>
        <button data-odyssey-panel-entry="right" aria-expanded="false">展开右侧栏</button>
        <section data-home-guide="ppt-run" data-kind="ppt"><div id="guide"></div></section>
        <textarea style="position:fixed;left:20px;top:260px;width:400px;height:100px"></textarea>
        <aside id="odyssey-right-workspace-panel" aria-hidden="true"
          style="position:fixed;right:0;top:0;width:310px;height:620px;
            transform:translateX(100%);transition:transform 240ms ease;visibility:hidden">
          <div data-test-knowledge-native-tabs="ppt-session"></div>
        </aside>
        <div id="other" data-knowledge-panel-host data-knowledge-panel-session="other-session"
          style="width:395px;margin-top:360px"></div>
      </body>`)
    await page.addScriptTag({ content: bundle })
    const result = await page.evaluate(async () => {
      const id = 'bbbbbbbb-1234-1234-1234-123456789abc'
      const label = 'Vanguard-2026经济与市场展望.pdf'
      window.data.documents.push({ id, name: label, source: 'upload', size: 4096, updatedAt: 1 })
      const guide = document.querySelector('#guide')
      guide.dataset.homePresentationReferenceSession = 'ppt-session'
      guide.dataset.homePresentationReferenceFile = id
      const toggle = document.querySelector('[data-odyssey-panel-entry]')
      const panel = document.querySelector('#odyssey-right-workspace-panel')
      let openAt
      toggle.onclick = () => {
        const opening = toggle.getAttribute('aria-expanded') === 'false'
        if (opening) openAt = performance.now()
        toggle.setAttribute('aria-expanded', String(opening))
        panel.setAttribute('aria-hidden', String(!opening))
        panel.style.visibility = opening ? 'visible' : 'hidden'
        panel.style.transform = opening ? 'translateX(0)' : 'translateX(100%)'
      }
      const { createHomeGuidePointer, openHomePresentationReference } = window.presentationReplay
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
      const waitFor = async (predicate, message) => {
        const deadline = performance.now() + 3500
        while (!predicate()) {
          if (performance.now() >= deadline) throw Error(message)
          await delay(20)
        }
      }
      const pointer = createHomeGuidePointer(document, {
        runId: 'ppt-run', signal: new AbortController().signal, wait: delay,
        waitUntilPlaying: async () => {}
      })
      const labels = []
      const { file } = await openHomePresentationReference(document, id, {
        waitFor,
        cue: (target, label) => {
          labels.push(label)
          return pointer.perform({ target, action: 'click' })
        }
      })
      const transitionDelay = performance.now() - openAt
      const format = 'application/x-ework-knowledge-file'
      const dataTransfer = new DataTransfer()
      file.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }))
      const findPreview = () => document.querySelector('[data-home-guide-drag-file="ppt-run"]')
      const originalTitle = file.querySelector('.knowledge-panel-name span')
      const originalIcon = file.querySelector('.knowledge-file-icon')
      const originalWidth = file.getBoundingClientRect().width
      const beforeDrag = {
        preview: !!findPreview(),
        size: getComputedStyle(file.querySelector('.knowledge-panel-action small')).opacity,
        title: originalTitle?.textContent
      }
      const target = document.querySelector('textarea')
      const inputBounds = target.getBoundingClientRect()
      const phasesWithPreview = new Set()
      let dropped, previewStyle, release
      target.addEventListener('drop', event => { dropped = JSON.parse(event.dataTransfer.getData(format)) })
      file.dataset.homeGuideFileSource = 'ppt-run'
      await pointer.perform({ target, action: 'drag', fromTarget: file, onFrame: frame => {
        const preview = findPreview()
        if (preview) {
          phasesWithPreview.add(frame.phase)
          const clonedIcon = preview.querySelector('.knowledge-file-icon')
          previewStyle = {
            title: preview.querySelector('.knowledge-panel-name span')?.textContent,
            subtitle: preview.querySelector('.knowledge-panel-name small')?.textContent,
            sourceSubtitle: file.querySelector('.knowledge-panel-name small')?.textContent,
            referenceButton: preview.querySelector('.knowledge-panel-action button')?.textContent,
            buttonOpacity: getComputedStyle(preview.querySelector('.knowledge-panel-action button')).opacity,
            iconMatches: clonedIcon.isEqualNode(originalIcon),
            width: preview.getBoundingClientRect().width,
            inert: preview.inert
          }
        }
        if (frame.phase === 'released') release = {
          dx: frame.x - (inputBounds.left + inputBounds.width / 2),
          dy: frame.y - (inputBounds.top + inputBounds.height / 2)
        }
      } })
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }))
      pointer.dispose()
      return {
        knowledgeOpen: toggle.getAttribute('aria-expanded') === 'true' && file.checkVisibility({checkVisibilityCSS:true}), labels, dropped, beforeDrag, previewStyle, originalWidth, release,
        phasesWithPreview: [...phasesWithPreview], previewAfterDrop: !!findPreview(),
        firstId: file.parentElement.firstElementChild.dataset.knowledgeFileId,
        otherFirstId: document.querySelector('#other .knowledge-panel-row').dataset.knowledgeFileId,
        transitionDelay
      }
    })
    expect(result.knowledgeOpen).toBe(true)
    expect(result.labels).toEqual(['展开右侧栏'])
    expect(result.firstId).toBe('bbbbbbbb-1234-1234-1234-123456789abc')
    expect(result.otherFirstId).toBe('c')
    expect(result.dropped).toEqual({ id: result.firstId, label: 'Vanguard-2026经济与市场展望.pdf' })
    expect(result.transitionDelay).toBeGreaterThanOrEqual(220)
    expect(result.beforeDrag).toEqual({ preview: false, size: '1', title: result.dropped.label })
    expect(result.phasesWithPreview).toEqual(['dragging'])
    expect(result.previewStyle).toMatchObject({
      title: result.dropped.label, iconMatches: true, referenceButton: '@文件', buttonOpacity: '1',
      width: result.originalWidth, inert: true
    })
    expect(result.previewStyle.subtitle).toBe(result.previewStyle.sourceSubtitle)
    expect(result.previewAfterDrop).toBe(false)
    expect(result.release).toEqual({ dx: 0, dy: 0 })
  } finally {
    await page.close()
  }
})

it('keeps the session search field one line tall when the directory toolbar stacks', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<body data-test-session-directory><div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div></body>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await library.getByRole('group', { name: '所有文件子分类' }).getByRole('button', { name: '我的笔记' }).click()
    const directory = library.getByRole('main', { name: '我的笔记' })
    const search = directory.getByRole('searchbox', { name: '搜索会话' })
    await search.fill('季度会议')
    const note = directory.locator('.knowledge-session-open').filter({ hasText: '季度会议笔记' })
    await note.waitFor()
    for (const width of [1280, 710, 420, 1280]) {
      await page.setViewportSize({ width, height: 720 })
      await expect.poll(() => directory.evaluate(el => {
        const toolbar = el.querySelector('.knowledge-tools')
        const tools = toolbar.getBoundingClientRect()
        const field = toolbar.querySelector('.knowledge-search').getBoundingClientRect()
        const row = el.querySelector('.knowledge-session-open').getBoundingClientRect()
        return {
          direction: getComputedStyle(toolbar).flexDirection,
          height: field.height,
          width: field.width === tools.width ? 'full' : field.width,
          onScreen: tools.right <= innerWidth,
          nearResults: row.y - tools.y < 100
        }
      })).toEqual({
        direction: width === 1280 ? 'row' : 'column', height: 32,
        width: width === 1280 ? 244 : 'full', onScreen: true, nearResults: true
      })
      expect(await search.inputValue()).toBe('季度会议')
    }
    await note.click()
    expect(await page.evaluate(() => window.openedSession)).toEqual({ id: 'note', view: 'notes' })
  } finally {
    await page.close()
  }
})

it('lists real session modes under all files and opens each one in its native view', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<body data-test-session-directory><div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div></body>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const group = library.getByRole('group', { name: '所有文件子分类' })
    await page.evaluate(() => {
      window.data.documents.push({ id: 'canvas-image', name: '插图.png', imageProject: { canvasId: 'canvas' },
        source: 'generated', updatedAt: 1, size: 10, saved: false, starred: false })
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
    })
    expect(await group.getByRole('button').locator(':scope > span').allTextContents()).toEqual(['文件资料', '我的图像', '我的研究', '我的笔记', '我的表格'])
    await expect.poll(() => group.locator('small').allTextContents()).toEqual(['3', '1', '2', '1', '1'])
    const total = library.getByRole('button', { name: /^所有文件 / }).locator('small')
    await expect.poll(() => total.textContent()).toBe('8')
    const items = library.locator('tbody .knowledge-file-name')
    await expect.poll(() => items.count()).toBe(8)
    await items.filter({ hasText: '插图.png' }).click()
    expect(await page.evaluate(() => window.openImageRequest)).toEqual({ id: 'canvas-image', action: 'project' })
    for (const [title, id, view] of [['消费行业研究看板', 'board', 'research'], ['季度会议笔记', 'note', 'notes'], ['渠道库存表格', 'sheet', 'spreadsheet']]) {
      await items.filter({ hasText: title }).click()
      await library.waitFor({ state: 'hidden' })
      expect(await page.evaluate(() => window.openedSession)).toEqual({ id, view })
      await page.evaluate(() => window.dispatchEvent(new Event('sherlock:knowledge-open')))
    }
    await group.getByRole('button', { name: /^文件资料/ }).click()
    await expect.poll(() => items.count()).toBe(3)
    expect(await library.getByRole('heading', { name: '文件资料' }).isVisible()).toBe(true)
    await group.getByRole('button', { name: /^我的图像/ }).click()
    expect(await items.allTextContents()).toHaveLength(1)
    await library.getByRole('button', { name: /^所有文件 / }).click()
    const query = library.getByRole('textbox', { name: '搜索文件' })
    await query.fill('季度会议')
    await expect.poll(() => items.count()).toBe(1)
    expect(await items.first().innerText()).toContain('季度会议笔记')
    await query.fill('')
    await library.getByRole('button', { name: '筛选', exact: true }).click()
    const filters = library.getByRole('group', { name: '筛选文件' })
    await filters.getByLabel('手动上传').check()
    await filters.getByRole('button', { name: '完成' }).click()
    await expect.poll(() => items.count()).toBe(2)
    await library.getByRole('button', { name: '清除筛选' }).click()
    await library.getByRole('button', { name: '筛选', exact: true }).click()
    await filters.getByLabel('Markdown').check()
    await filters.getByRole('button', { name: '完成' }).click()
    await expect.poll(() => items.count()).toBe(2)
    await library.getByRole('button', { name: '清除筛选' }).click()
    await expect.poll(() => items.count()).toBe(8)
    const badge = element => getComputedStyle(element).backgroundColor
    const fill = await total.locator('span').evaluate(badge)
    expect(fill).not.toBe('rgba(0, 0, 0, 0)')
    const nav = library.getByRole('navigation', { name: '知识库分类' })
    const allIcon = library.getByRole('button', { name: /^所有文件 / }).locator('svg path')
    const filesIcon = group.getByRole('button', { name: /^文件资料 / }).locator('svg path')
    expect(await allIcon.getAttribute('d')).not.toBe(await filesIcon.getAttribute('d'))
    expect(await nav.evaluate(el => el.getBoundingClientRect().left - el.closest('.knowledge-workspace').getBoundingClientRect().left)).toBe(10)
    const add = library.getByRole('button', { name: '新建文件夹' })
    expect(await add.evaluate(badge)).toBe('rgba(0, 0, 0, 0)')
    await add.hover()
    expect(await add.evaluate(badge)).toBe('rgba(0, 0, 0, 0)')
    const sizes = await total.locator('span').evaluate(element => {
      const previous = element.textContent
      const measure = value => {
        element.textContent = value
        const text = document.createRange()
        text.selectNodeContents(element)
        const bounds = element.getBoundingClientRect(), glyphs = text.getBoundingClientRect()
        text.setStart(element.firstChild, value.length - 1)
        const lastDigit = text.getBoundingClientRect()
        return { width: bounds.width, edge: bounds.right, left: glyphs.left - bounds.left, right: bounds.right - glyphs.right,
          unitsCenter: lastDigit.left + lastDigit.width / 2 }
      }
      try { return ['1', '20', '885'].map(measure) }
      finally { element.textContent = previous }
    })
    expect(sizes.map(({ left, right }) => [left, right])).toEqual([[4, 4], [4, 4], [4, 4]])
    expect(sizes[0].width).toBeLessThan(sizes[1].width)
    expect(sizes[1].width).toBeLessThan(sizes[2].width)
    const hit = await add.boundingBox()
    const plus = await add.locator('path').boundingBox()
    for (const size of sizes) {
      expect(size.edge).toBe(hit.x + hit.width)
      expect(Math.abs(size.unitsCenter - (plus.x + plus.width / 2))).toBeLessThan(0.1)
    }
    const countColumn = await library.getByRole('button', { name: /^手动收藏 / }).locator('small').boundingBox()
    for (const count of await group.locator('small').all()) {
      const box = await count.boundingBox()
      expect({ x: box.x, width: box.width }).toEqual({ x: countColumn.x, width: countColumn.width })
      const pill = await count.locator('span').boundingBox()
      expect(pill.x + pill.width).toBe(sizes[0].edge)
    }
    for (const [label, title, id, view] of [
      ['我的研究', '消费行业研究看板', 'board', 'research'],
      ['我的笔记', '季度会议笔记', 'note', 'notes'],
      ['我的表格', '渠道库存表格', 'sheet', 'spreadsheet']
    ]) {
      await group.getByRole('button', { name: label }).click()
      const directory = library.getByRole('main', { name: label })
      const opens = directory.locator('.knowledge-session-open')
      const row = opens.filter({ hasText: title })
      await row.waitFor()
      expect(await opens.count()).toBe(view === 'research' ? 2 : 1)
      expect(await directory.getByRole('button', { name: /空白/ }).count()).toBe(0)
      const tile = row.locator('.knowledge-file-icon')
      expect(await tile.evaluate(el => ({
        width: el.getBoundingClientRect().width,
        format: el.dataset.format,
        fill: el.querySelector('svg').getAttribute('fill')
      }))).toEqual({ width: 32, format: view, fill: 'currentColor' })
      const color = await tile.evaluate(el => getComputedStyle(el).backgroundColor)
      await row.hover()
      await expect.poll(() => tile.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(color)
      if (view === 'research') {
        const boxes = await opens.evaluateAll(items => items.map(el => el.getBoundingClientRect().toJSON()))
        expect(boxes[1].top - boxes[0].bottom).toBe(4)
      }
      const search = directory.getByRole('searchbox', { name: '搜索会话' })
      await search.fill('找不到的项目')
      await directory.getByText('没有符合搜索条件的会话。').waitFor()
      expect(await group.getByRole('button', { name: label }).locator('small').textContent()).toBe(view === 'research' ? '2' : '1')
      await search.fill('行业跟踪')
      await row.click()
      expect(await page.evaluate(() => window.openedSession)).toEqual({ id, view })
      await library.waitFor({ state: 'hidden' })
      await page.evaluate(() => window.dispatchEvent(new Event('sherlock:knowledge-open')))
    }
    await group.getByRole('button', { name: '文件资料' }).click()
    await library.getByRole('button', { name: '添加文件', exact: true }).waitFor()
  } finally { await page.close() }
}, 20000)

it('publishes and manages read-only sharing from each mode with inset dialog controls', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<body data-test-session-directory><div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div></body>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    for (const [label, title, id, mode] of [
      ['我的研究', '消费行业研究看板', 'board', 'research'],
      ['我的笔记', '季度会议笔记', 'note', 'notes'],
      ['我的表格', '渠道库存表格', 'sheet', 'spreadsheet']
    ]) {
      await library.getByRole('button', { name: label }).click()
      await library.getByRole('button', { name: `共享会话「${title}」` }).click()
      const dialog = library.getByRole('dialog', { name: '共享只读会话' })
      expect(await dialog.getByText(/其他已登录用户可在「他人共享」查看/).isVisible()).toBe(true)
      const category = dialog.getByRole('combobox', { name: '共享分类' })
      const inset = await category.evaluate(element => {
        const icon = element.nextElementSibling
        return element.getBoundingClientRect().right - icon.getBoundingClientRect().right
      })
      expect(inset).toBe(12)
      await category.selectOption({ label: '写作模板' })
      await dialog.getByRole('button', { name: '发布', exact: true }).click()
      const manage = library.getByRole('button', { name: `管理共享「${title}」` })
      await manage.waitFor()
      expect(await page.evaluate(() => window.sessionShareAction)).toMatchObject({ method: 'share-session', id, title, mode, category: '写作模板' })
      await manage.click()
      expect(await category.inputValue()).toBe('写作模板')
      expect(await dialog.getByRole('button', { name: '重新发布' }).isVisible()).toBe(true)
      await dialog.getByRole('button', { name: '取消共享' }).click()
      await library.getByRole('button', { name: `共享会话「${title}」` }).waitFor()
      expect(await page.evaluate(() => window.sessionShareAction)).toMatchObject({ method: 'unshare-session', id, mode })
    }
  } finally { await page.close() }
})

it('lists published files and all three session modes in My Shares with session-specific actions', async () => {
  const page = await browser.newPage({ viewport: { width: 1380, height: 850 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`<body data-test-session-directory>
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 330px 10px 10px"></div>
      <aside data-knowledge-panel-host style="position:fixed;inset:10px 10px 10px auto;width:310px"></aside></body>`)
    await page.addScriptTag({ content: bundle })
    await page.evaluate(() => {
      window.data.sessionShares = {
        'research:board': { id: 'b'.repeat(32), category: '行业研究' },
        'notes:note': { id: 'c'.repeat(32), title: '已发布笔记', category: '写作模板', publishedAt: 1700000000000, size: 512 },
        'spreadsheet:sheet': { id: 'd'.repeat(32), category: '数据分析' }
      }
      window.data.documents[0].share = { id: 'e'.repeat(32), category: '行业研究' }
      window.dispatchEvent(new Event('sherlock:knowledge-open'))
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
    })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const mine = library.getByRole('button', { name: /^我的共享 4$/ })
    await mine.click()
    const research = library.getByRole('row', { name: /消费行业研究看板/ })
    await research.waitFor()
    await library.getByRole('button',{ name:/^他人共享 / }).click()
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('sherlock:knowledge-open', { detail:{ section:'shared' } })))
    await library.getByRole('heading', {name:'我的共享',exact:true}).waitFor()
    await research.waitFor()
    expect(await research.getByText('研究模式 · 行业研究', { exact: true }).isVisible()).toBe(true)
    expect(await library.getByRole('row', { name: /已发布笔记/ }).getByText('笔记模式 · 写作模板').isVisible()).toBe(true)
    expect(await library.getByRole('row', { name: /渠道库存表格/ }).isVisible()).toBe(true)
    expect(await library.getByRole('row', { name: /消费行业周报.md/ }).isVisible()).toBe(true)

    const pane = page.getByRole('region', { name: '知识库资料' })
    await pane.getByRole('button', { name: '所有文件', exact: true }).click()
    await pane.getByRole('button', { name: '我的共享', exact: true }).click()
    expect(await pane.getByRole('button', { name: /已发布笔记/ }).isVisible()).toBe(true)
    expect(await pane.getByRole('button', { name: /引用文件 已发布笔记/ }).count()).toBe(0)

    await research.getByRole('button', { name: /的更多操作/ }).click()
    await library.getByRole('button', { name: '管理共享', exact: true }).click()
    await library.getByRole('button', { name: '取消共享', exact: true }).click()
    await library.getByRole('button', { name: /^我的共享 3$/ }).waitFor()
    expect(await research.count()).toBe(0)
    await library.getByRole('button', { name: /渠道库存表格 共享/ }).click()
    expect(await page.evaluate(() => window.openedSession)).toEqual({ id: 'sheet', view: 'spreadsheet' })
  } finally { await page.close() }
})

it('centers empty messages in session, file and shared list content areas', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 330px 10px 10px"></div>
      <aside data-knowledge-panel-host style="position:fixed;inset:10px 10px 10px auto;width:310px;height:auto"></aside>`)
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const categories = library.getByRole('navigation', { name: '知识库分类' })
    const centered = async (hint, container, header) => {
      await hint.waitFor()
      const bounds = await container.boundingBox()
      const contentWidth = await container.evaluate(el => el.clientWidth - (parseFloat(getComputedStyle(el).paddingRight) || 0))
      const top = header ? await header.boundingBox() : null
      const contentStart = top ? top.y + top.height : bounds.y
      const text = await hint.evaluate(element => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return range.getBoundingClientRect().toJSON()
      })
      expect(Math.abs(text.y + text.height / 2 - (contentStart + bounds.y + bounds.height) / 2)).toBeLessThan(2)
      expect(Math.abs(text.x + text.width / 2 - bounds.x - contentWidth / 2)).toBeLessThan(2)
    }
    for (const name of ['我的研究', '我的笔记', '我的表格']) {
      await categories.getByRole('button', { name: new RegExp(`^${name}( |$)`) }).click()
      const directory = library.getByRole('main', { name })
      await centered(directory.getByText('这里还没有会话。'), directory.locator('.knowledge-session-results'))
    }
    const table = library.locator('.knowledge-table-wrap')
    for (const name of [/重点文件/, /^我的共享/]) {
      await categories.getByRole('button', { name }).click()
      await centered(library.getByText('此分类暂无文件。'), table, table.locator('thead'))
    }
    await categories.getByRole('button', { name: /他人共享/ }).click()
    await library.getByPlaceholder('搜索他人共享…').fill('不存在的文件')
    await centered(library.getByText('没有符合条件的文件。'), table, table.locator('thead'))

    const pane = page.getByRole('region', { name: '知识库资料' })
    await pane.getByRole('searchbox').fill('不存在的文件')
    await centered(pane.getByText('暂无符合条件的文件。'), pane.locator('.knowledge-panel-rows'))
  } finally { await page.close() }
})

it('loads the received count when opening My Shares from the library and never invents an empty directory', async () => {
  const page = await browser.newPage({ viewport: { width: 1320, height: 800 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div>')
    await page.addScriptTag({ content: bundle })
    const files = page.getByRole('region', { name: '知识库', exact: true })
    const count = files.getByRole('navigation', { name: '知识库分类' }).getByRole('button', { name: /他人共享/ })
    await count.waitFor()
    await page.evaluate(() => {
      window.waitForSharedCatalog = new Promise(done => { window.resolveLibraryCatalog = done })
      window.dispatchEvent(new CustomEvent('sherlock:knowledge-open', { detail: { section: 'shared' } }))
    })
    const mine = files.getByRole('heading', { name: '我的共享', exact: true })
    await mine.waitFor()
    expect(await count.innerText()).not.toContain('0')
    await page.evaluate(() => window.resolveLibraryCatalog([{
      id: 'a'.repeat(32), name: '阅读清单.md', source: 'upload', size: 18, updatedAt: 1,
      starred: false, saved: false, received: { owner: '同事', category: '技术文档' },
    }]))
    await expect.poll(() => count.locator('small').textContent({ timeout: 1000 })).toBe('1')
    expect(await mine.isVisible()).toBe(true)
    expect(await files.getByText('阅读清单.md').count()).toBe(0)
    await page.evaluate(() => {
      window.waitForSharedCatalog = Promise.resolve([])
      document.dispatchEvent(new Event('sherlock:knowledge-shared-access-changed'))
    })
    await expect.poll(() => count.locator('small').textContent({ timeout: 1000 })).toBe('0')
    await page.evaluate(() => {
      window.sharedCatalogError = 'offline'
      document.dispatchEvent(new Event('sherlock:knowledge-shared-access-changed'))
    })
    await expect.poll(() => count.innerText()).not.toContain('0')
    expect(await mine.isVisible()).toBe(true)
  } finally { await page.close() }
})

it('shows one combined shared file list and each file’s directory', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 820 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 330px 10px 10px"></div>
      <aside data-knowledge-panel-host style="position:fixed;inset:10px 10px 10px auto;width:310px;height:auto"></aside>`)
    await page.evaluate(() => {
      window.waitForSharedCatalog = Promise.resolve(['行业研究', '数据分析'].map((category, index) => ({
        id: 'combined-' + index, name: category + '.pdf', source: 'upload', size: 8192, updatedAt: 1,
        starred: false, saved: false, received: { owner: '共享人', category }
      })))
    })
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await library.getByRole('navigation', { name: '知识库分类' }).getByRole('button', { name: /他人共享/ }).click()
    const shared = library.getByRole('navigation', { name: '共享分类' })
    const all = shared.getByRole('button', { name: '全部文件', exact: true })
    expect(await all.getAttribute('aria-current')).toBe('page')
    await shared.getByRole('button', { name: '行业研究', exact: true }).click()
    expect(await all.getAttribute('aria-current')).toBeNull()
    expect(await shared.getByRole('button', { name: '返回上级目录', exact: true }).count()).toBe(0)
    expect(await library.getByRole('button', { name: /数据分析.pdf/ }).count()).toBe(0)
    await all.click()
    expect(await all.getAttribute('aria-current')).toBe('page')
    for (const category of ['行业研究', '数据分析']) {
      const row = library.getByRole('button', { name: new RegExp(category + '\\.pdf') })
      expect(await row.getByText(category, { exact: true }).isVisible()).toBe(true)
    }

    const pane = page.getByRole('region', { name: '知识库资料' })
    await pane.getByRole('button', { name: '所有文件', exact: true }).click()
    await pane.getByRole('button', { name: '他人共享', exact: true }).click()
    const panelAll = pane.getByRole('button', { name: /^全部文件/ })
    await panelAll.click()
    expect(await pane.getByRole('button', { name: '他人共享 / 全部文件' }).isVisible()).toBe(true)
    expect(await pane.getByText('行业研究 · 共享人').isVisible()).toBe(true)
    expect(await pane.getByText('数据分析 · 共享人').isVisible()).toBe(true)
    await pane.getByRole('button', { name: '返回上级' }).click()
    expect(await panelAll.isVisible()).toBe(true)
  } finally { await page.close() }
})

it('moves existing files into a new folder through the row menu and by dragging', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await library.getByRole('button', { name: '新建文件夹' }).click()
    const create = library.getByRole('dialog', { name: '新建文件夹' })
    await create.getByRole('textbox', { name: '名称' }).fill('已整理')
    await create.getByRole('button', { name: '确认' }).click()
    const folder = library.getByRole('button', { name: /^已整理 / })
    await library.getByRole('button', { name: '消费行业周报.md的更多操作' }).click()
    const moveAction = library.getByRole('button', { name: '移动到文件夹…' })
    expect(await moveAction.locator('svg').count()).toBe(0)
    await moveAction.click()
    const move = library.getByRole('dialog', { name: '移动到文件夹' })
    expect(await move.getByRole('button', { name: '移动', exact: true }).isDisabled()).toBe(true)
    await move.getByRole('combobox', { name: '目标文件夹' }).selectOption({ label: '已整理' })
    await move.getByRole('button', { name: '移动', exact: true }).click()
    await expect.poll(() => folder.textContent()).toBe('已整理1')
    await library.getByRole('button', { name: '研究写作规范.md的更多操作' }).click()
    await library.getByRole('button', { name: '添加至收藏', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    const fileBounds = await library.getByRole('button', { name: /研究写作规范.md 手动上传/ }).boundingBox()
    const targetBounds = await folder.boundingBox()
    await page.mouse.move(fileBounds.x + 24, fileBounds.y + fileBounds.height / 2)
    await page.mouse.down()
    await page.mouse.move(targetBounds.x + 20, targetBounds.y + targetBounds.height / 2, { steps: 10 })
    await expect.poll(() => folder.locator('..').getAttribute('data-move-target')).toBe('true')
    await page.mouse.up()
    await expect.poll(() => folder.textContent()).toBe('已整理2')
    await folder.click()
    await library.getByRole('row', { name: /消费行业周报\.md/ }).waitFor()
    await library.getByRole('row', { name: /研究写作规范\.md/ }).waitFor()
    expect(await page.evaluate(() => window.data.documents.length)).toBe(3)
  } finally { await page.close() }
})

it('shows a two-second toast for file changes without moving the list header', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.clock.install()
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const more = library.getByRole('button', { name: '消费行业周报.md的更多操作' })
    await more.waitFor()
    const header = library.getByRole('columnheader', { name: /文件名/ })
    const originalHeader = await header.boundingBox()
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100))
    await library.getByRole('button', { name: '新建文件夹' }).click()
    const create = library.getByRole('dialog', { name: '新建文件夹' })
    await create.getByRole('textbox', { name: '名称' }).fill('已整理')
    await create.getByRole('button', { name: '确认' }).click()
    const toast = library.locator('.knowledge-toast')
    await expect.poll(() => toast.textContent()).toBe('已更新知识库。')
    expect(await toast.getAttribute('role')).toBe('status')
    expect(await toast.evaluate(element => getComputedStyle(element).position)).toBe('absolute')
    expect(await library.getByRole('button', { name: '关闭提示' }).count()).toBe(0)
    expect(await header.boundingBox()).toEqual(originalHeader)
    await page.clock.runFor(1300)

    await more.click()
    await library.getByRole('button', { name: '移动到文件夹…' }).click()
    const move = library.getByRole('dialog', { name: '移动到文件夹' })
    await move.getByRole('combobox', { name: '目标文件夹' }).selectOption({ label: '已整理' })
    await move.getByRole('button', { name: '移动', exact: true }).click()
    await expect.poll(() => toast.textContent()).toContain('移到「已整理」')
    await page.clock.runFor(1999)
    expect(await toast.count()).toBe(1)
    await page.clock.runFor(1)
    await expect.poll(() => toast.count()).toBe(0)
    expect(await header.boundingBox()).toEqual(originalHeader)
  } finally { await page.close() }
})

it('covers the expanded center pane on its first paint when the right sidebar shrinks', async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<main class="pI_x6G_centerCol" style="position:fixed;inset:10px 350px 10px 150px"></main>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await library.locator('tbody .knowledge-file-title').first().waitFor()
    const firstPaint = await library.evaluate(surface => new Promise(resolve => {
      const center = document.querySelector('.pI_x6G_centerCol')
      const resize = new ResizeObserver(() => {
        const bounds = center.getBoundingClientRect()
        if (bounds.right !== 1190) {
          requestAnimationFrame(() => { center.style.right = '10px' })
          return
        }
        resize.disconnect()
        resolve({
          surfaceRight: surface.getBoundingClientRect().right,
          coversNewSpace: surface.contains(document.elementFromPoint(1150, 200))
        })
      })
      resize.observe(center)
    }))
    expect(firstPaint).toEqual({ surfaceRight: 1190, coversNewSpace: true })
  } finally {
    await page.close()
  }
})

it('aligns the knowledge app icon and title with the browser when switching workspaces', async () => {
  const page = await browser.newPage()
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<body data-test-browser-topbar data-ds-dark-theme><aside data-dsh-sidebar-root style="position:fixed;left:0;top:10px;width:250px"></aside><div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div></body>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const browserApp = page.getByRole('region', { name: '浏览器', exact: true })
    const measure = region => region.locator('.workspace-app-topbar').evaluate(bar => {
      const positions = [...bar.querySelectorAll('.workspace-back-button, .workspace-app-title > i, .workspace-app-title > span')]
        .map(el => { const { x, y, width, height } = el.getBoundingClientRect(); return { x, y, width, height } })
      const icon = bar.querySelector('.workspace-app-title > i')
      return { positions, icon: getComputedStyle(icon).maskImage }
    })
    for (const width of [1200, 870, 700]) {
      await page.setViewportSize({ width, height: 820 })
      await page.evaluate(() => window.openBrowser())
      await expect.poll(() => browserApp.evaluate(el => el.getBoundingClientRect().width)).toBe(width - 260)
      const browserHeader = await measure(browserApp)
      await page.evaluate(() => window.dispatchEvent(new Event('sherlock:knowledge-open')))
      await library.waitFor()
      const knowledgeHeader = await measure(library)
      expect(knowledgeHeader.positions).toEqual(browserHeader.positions)
      expect(knowledgeHeader.icon).toContain('data:image/svg+xml')
      expect(knowledgeHeader.icon).not.toBe(browserHeader.icon)
    }
  } finally {
    await page.close()
  }
})

it('opens the selected archived image separately from its source canvas', async () => {
  const page = await browser.newPage()
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    page.setDefaultTimeout(1800)
    await page.setContent('<body data-test-factory-archive><main class="pI_x6G_centerCol" style="position:fixed;inset:0"></main>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const copy = library.getByRole('button', { name: '在「图像」中编辑副本' })
    const more = name => library.getByRole('button', { name: name + '的更多操作', exact: true })
    await more('初稿.png').click()
    await copy.click()
    expect(await page.evaluate(() => window.openImageRequest)).toEqual({ id: 'old-png', action: 'copy' })
    await more('定稿.png').click()
    await library.getByRole('button', { name: '打开来源画布' }).click()
    expect(await page.evaluate(() => window.openImageRequest)).toEqual({ id: 'source-canvas', action: 'source' })
    await more('研究写作规范.md').click()
    expect(await copy.count()).toBe(0)
  } finally {
    await page.close()
  }
})

it('uses the browser title collapse and drag regions in Image Factory', async () => {
  const page = await browser.newPage()
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <div class="image-factory" style="left:10px;width:760px">
        <section class="if-work">
          <header class="if-top workspace-app-topbar">
            <button type="button">返回对话</button>
            <div class="workspace-app-title"><i></i><span>图像</span></div>
            <div class="eb-workspace-controls"><button class="eb-workspace-toggle" type="button">页签</button></div>
            <button type="button" class="eb-icon-button if-task-add">新建图片任务</button>
            <button type="button" class="if-more" aria-expanded="false">更多</button>
          </header>
        </section>
      </div>`)
    await page.addScriptTag({ content: bundle })
    await page.addStyleTag({ content: await readFile('src/preload/image-factory/style.css', 'utf8') })
    const header = page.locator('.if-top')
    const title = header.getByText('图像',{exact:true})
    const region = el => getComputedStyle(el).getPropertyValue('-webkit-app-region')
    expect(await title.isVisible()).toBe(true)
    expect(await title.evaluate(region)).toBe('drag')
    expect(await header.evaluate(region)).toBe('drag')
    expect(await header.locator('.if-task-add').evaluate(region)).toBe('no-drag')
    expect(await header.getByRole('button', { name: '页签' }).evaluate(region)).toBe('no-drag')
    await header.getByRole('button', { name: '更多' }).evaluate(button => button.setAttribute('aria-expanded', 'true'))
    expect(await title.evaluate(region)).toBe('no-drag')
    expect(await header.evaluate(region)).toBe('no-drag')
    await header.getByRole('button', { name: '更多' }).evaluate(button => button.setAttribute('aria-expanded', 'false'))
    expect(await title.evaluate(region)).toBe('drag')
    const factory = page.locator('.image-factory')
    await factory.evaluate(el => { el.style.width = '481px' })
    expect(await title.isVisible()).toBe(true)
    await factory.evaluate(el => { el.style.width = '480px' })
    expect(await title.isVisible()).toBe(false)
  } finally {
    await page.close()
  }
})

it('lets Image Factory gallery cards reach both edges behind vertically centered arrows', async () => {
  const page = await browser.newPage({ viewport: { width: 1680, height: 960 } })
  try {
    await page.setContent(`
      <div class="image-factory" style="left:88px;width:1200px">
        <section class="if-work"><div class="if-stage"><div class="if-gallery">
          <div class="if-gallery-viewport"><div style="width:1800px;height:500px"></div></div>
          <div class="if-gallery-controls">
            <button type="button" class="if-gallery-page" data-direction="left">←</button>
            <button type="button" class="if-gallery-page" data-direction="right">→</button>
          </div>
        </div></div></section>
      </div>`)
    await page.addStyleTag({ content: await readFile('src/preload/image-factory/style.css', 'utf8') })
    for (const width of [1200, 480]) {
      await page.locator('.image-factory').evaluate((node, width) => { node.style.width = width + 'px' }, width)
      const viewport = await page.locator('.if-gallery-viewport').boundingBox()
      const gallery = await page.locator('.if-gallery').boundingBox()
      const left = await page.getByRole('button', { name: '←' }).boundingBox()
      const right = await page.getByRole('button', { name: '→' }).boundingBox()
      expect(viewport).toEqual(gallery)
      expect(left.y + left.height / 2).toBeCloseTo(gallery.y + gallery.height / 2)
      expect(right.y).toEqual(left.y)
      expect(left.x - gallery.x).toBeCloseTo(gallery.x + gallery.width - right.x - right.width, 0)
      const hitTargets = await page.evaluate(({ left, right }) => [
        document.elementFromPoint(left.x + left.width / 2, left.y + left.height / 2)?.getAttribute('data-direction'),
        document.elementFromPoint(right.x + right.width / 2, right.y + right.height / 2)?.getAttribute('data-direction'),
        !!document.elementFromPoint((left.x + right.x) / 2, left.y + left.height / 2)?.closest('.if-gallery-viewport'),
      ], { left, right })
      expect(hitTargets).toEqual(['left', 'right', true])
    }
  } finally {
    await page.close()
  }
})

it('hides the native add actions on Images and Browser while keeping the other reply controls', async () => {
  const page = await browser.newPage()
  try {
    await page.setContent(`
      <aside class="t8lSSG_panel">
        <button data-browser-canvas-action>添加到画布</button>
        <button data-browser-canvas-action>添加到笔记</button>
        <button>复制</button>
      </aside>`)
    await page.addStyleTag({ content: await readFile('src/preload/figma-panels.css', 'utf8') })
    for (const surface of ['browser', 'image-factory', 'notes']) {
      await page.evaluate(surface => { document.body.dataset.workspaceSurface = surface }, surface)
      for (const action of ['添加到画布', '添加到笔记']) {
        expect(await page.getByText(action, { exact: true }).isVisible()).toBe(surface === 'notes')
      }
      expect(await page.getByRole('button', { name: '复制' }).isVisible()).toBe(true)
    }
  } finally {
    await page.close()
  }
})

it('centers Image Factory notices horizontally below the workspace header', async () => {
  const page = await browser.newPage()
  try {
    await page.setContent(`
      <section class="if-work" style="position:absolute;left:210px;top:20px;width:590px;height:760px">
        <div class="if-toast" role="status">图片已保存。</div>
      </section>`)
    await page.addStyleTag({ content: await readFile('src/preload/image-factory/style.css', 'utf8') })
    const workspace = await page.locator('.if-work').boundingBox()
    for (const headerHeight of [44, 56]) {
      await page.locator('.if-work').evaluate((work, height) =>
        work.style.setProperty('--odyssey-workspace-header-height', height + 'px'), headerHeight)
      const toast = await page.getByRole('status').boundingBox()
      expect(toast.x + toast.width / 2).toBeCloseTo(workspace.x + workspace.width / 2)
      expect(toast.y - workspace.y - headerHeight).toBeCloseTo(8)
    }
  } finally {
    await page.close()
  }
})

it('clips the Image Factory editing animation to the frosted selection and respects reduced motion', async () => {
  const page = await browser.newPage()
  try {
    await page.setContent(`
      <section class="image-factory">
        <div class="if-raster" style="width:800px;height:600px">
          <div class="if-raster-artwork">
            <div class="if-region" data-processing="true" style="left:20%;top:10%;width:60%;height:25%"></div>
          </div>
        </div>
      </section>`)
    await page.addStyleTag({ content: await readFile('src/preload/image-factory/style.css', 'utf8') })
    const selection = page.locator('.if-region')
    const surface = () => selection.evaluate(element => ({
      backdrop: getComputedStyle(element).backdropFilter,
      overflow: getComputedStyle(element).overflow,
      animations: ['::before', '::after'].map(pseudo => getComputedStyle(element, pseudo).animationName)
    }))
    const bounds = await selection.boundingBox()
    expect(bounds).toMatchObject({ width: 480, height: 150 })
    expect(await surface()).toEqual({
      backdrop: expect.stringContaining('blur('),
      overflow: 'hidden',
      animations: ['if-region-flow', 'if-region-sheen']
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await surface()).toMatchObject({ backdrop: expect.stringContaining('blur('), animations: ['none', 'none'] })
    expect(await selection.boundingBox()).toEqual(bounds)
  } finally {
    await page.close()
  }
})

it('centers Image Factory resize handles on the text bounds, including at the image edges', async () => {
  const page = await browser.newPage()
  try {
    const anchors = ['nw', 'ne', 'w', 'e', 'sw', 'se']
    await page.setContent(`
      <div class="image-factory" style="left:10px;width:590px">
        <div class="if-raster" style="margin:32px;width:240px;height:150px;transform:translate(12px,21px)">
          <div class="if-raster-artwork"></div>
          <div class="if-text-bounds" style="left:0;top:0;width:100%;height:50px">
            ${anchors.map(anchor => '<button class="if-text-handle" data-text-resize-handle="' + anchor + '"></button>').join('')}
          </div>
        </div>
      </div>`)
    await page.addStyleTag({ content: await readFile('src/preload/image-factory/style.css', 'utf8') })
    const result = await page.locator('.if-text-bounds').evaluate(el => {
      const bounds = el.getBoundingClientRect()
      return {
        offsets: Array.from(el.querySelectorAll('button'), button => {
          const grip = button.getBoundingClientRect()
          const anchor = button.dataset.textResizeHandle
          const x = anchor.endsWith('w') ? bounds.left : bounds.right
          const y = anchor.startsWith('n') ? bounds.top : anchor.startsWith('s') ? bounds.bottom : bounds.top + bounds.height / 2
          return [grip.x + grip.width / 2 - x, grip.y + grip.height / 2 - y]
        }),
        edgeTarget: document.elementFromPoint(bounds.left - 5, bounds.top - 5)?.dataset.textResizeHandle,
        artworkTarget: document.elementFromPoint(bounds.left + 24, bounds.top + 24)?.className,
      }
    })
    expect(result.offsets).toEqual(anchors.map(() => [0, 0]))
    expect(result.edgeTarget).toBe('nw')
    expect(result.artworkTarget).toBe('if-raster')
  } finally {
    await page.close()
  }
})

it('floats Image Factory layers without moving or resizing the image viewport', async () => {
  const page = await browser.newPage()
  try {
    await page.setContent(`
      <div class="image-factory" style="left:10px;width:830px">
        <section class="if-work">
          <div class="if-stage">
            <div class="if-stage-scroll"><div class="if-raster" style="width:600px;height:420px"></div></div>
            <aside class="if-layers" hidden>图层</aside>
          </div>
        </section>
      </div>`)
    await page.addStyleTag({ content: await readFile('src/preload/image-factory/style.css', 'utf8') })
    const viewport = page.locator('.if-stage-scroll')
    const raster = page.locator('.if-raster')
    const originalViewport = await viewport.boundingBox()
    const originalRaster = await raster.boundingBox()
    await page.locator('.if-stage').evaluate(el => {
      el.dataset.layersOpen = 'true'
      el.querySelector('.if-stage-scroll').dataset.layersOpen = 'true'
      el.querySelector('.if-layers').hidden = false
    })
    const menu = page.locator('.if-layers')
    expect(await menu.isVisible()).toBe(true)
    expect(await viewport.boundingBox()).toEqual(originalViewport)
    expect(await raster.boundingBox()).toEqual(originalRaster)
    expect(await menu.evaluate(el => {
      const bounds = el.getBoundingClientRect()
      const image = el.parentElement.querySelector('.if-raster').getBoundingClientRect()
      return document.elementFromPoint(bounds.right - 20, Math.max(bounds.bottom + 100, image.top + 20))?.className
    })).toBe('if-raster')
  } finally {
    await page.close()
  }
})

it.each([true, false])('keeps the full top-bar editor clear of the knowledge tabs (dark=%s)', async dark => {
  const page = await browser.newPage({ viewport: { width: 1530, height: 844 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <body data-test-topbar-editor ${dark ? 'data-ds-dark-theme' : ''}>
        <main class="pI_x6G_centerCol" style="position:fixed;inset:10px 394px 10px 306px">
          <div class="wSkVaW_root"><header data-srb-session-header data-ework-notes-session="selected"><div data-srb-tabs></div></header></div>
        </main>
      </body>`)
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const header = library.locator('.knowledge-header')
    const toggle = header.getByRole('button', { name: '展开工作区页签' })
    const gear = header.locator('[data-workspace-view-customize]')
    const files = header.locator('.knowledge-header-tabs button').first()
    await toggle.click()
    await expect.poll(() => gear.evaluate(button => button.parentElement.getAnimations().length)).toBe(0)
    const filesBefore = await files.boundingBox()
    await gear.click()
    const dialog = page.getByRole('dialog', { name: '自定义顶栏' })
    await dialog.waitFor()
    const slots = header.locator('[data-workspace-editor-slot]')
    const palette = dialog.getByRole('group')
    expect(await slots.allTextContents()).toEqual(['表格', '图像', '研究', '知识库'])
    const optionalApps = ['保卫特洛伊', '易方达小镇']
    const availableApps = ['笔记', '演示', '浏览器', '聊天', ...optionalApps]
    expect(await palette.getByRole('button').allTextContents()).toEqual(availableApps)
    const headerBottom = (await header.boundingBox()).y + (await header.boundingBox()).height
    expect((await dialog.boundingBox()).y).toBeGreaterThanOrEqual(headerBottom + 4)
    const filesAfter = await files.boundingBox()
    expect(filesAfter.y).toBe(filesBefore.y)
    expect((await gear.boundingBox()).x + (await gear.boundingBox()).width).toBeLessThan(filesAfter.x)
    expect(await header.locator('[data-navigation-delete]').evaluateAll(buttons => buttons.every(button => {
      const box = button.getBoundingClientRect()
      return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    }))).toBe(true)
    await page.locator('.pI_x6G_centerCol').evaluate(center => { center.style.width = '320px' })
    await expect.poll(() => dialog.evaluate(editor => {
      const panel = editor.getBoundingClientRect()
      const header = document.querySelector('.knowledge-header').getBoundingClientRect()
      return panel.left >= header.left && panel.right <= header.right
    })).toBe(true)
    expect((await slots.first().boundingBox()).width).toBeGreaterThanOrEqual(42)
    expect(await palette.getByRole('button').allTextContents()).toEqual(availableApps)
    await palette.getByRole('button', { name: '浏览器' }).dragTo(slots.nth(1))
    expect(await slots.allTextContents()).toEqual(['表格', '浏览器', '图像', '研究'])
    expect(await palette.getByRole('button').allTextContents()).toEqual(['笔记', '演示', '知识库', '聊天', ...optionalApps])
    const currentFiles = await files.boundingBox()
    await page.mouse.click(currentFiles.x + currentFiles.width / 2, currentFiles.y + currentFiles.height / 2)
    await dialog.waitFor({ state: 'detached' })
    expect(await gear.getAttribute('aria-pressed')).toBeNull()
    expect(await header.getByRole('button', { name: '收起工作区页签' }).getAttribute('aria-expanded')).toBe('true')
    expect(await files.getAttribute('aria-current')).toBe('page')
    const more = header.getByRole('button', { name: '更多工作区页签' })
    await more.waitFor()
    const centerOffset = await more.evaluate(button => {
      const bounds = button.getBoundingClientRect()
      const icon = button.querySelector('i').getBoundingClientRect()
      return {
        horizontal: icon.x + icon.width / 2 - (bounds.x + bounds.width / 2),
        vertical: icon.y + icon.height / 2 - (bounds.y + bounds.height / 2)
      }
    })
    expect(centerOffset).toEqual({ horizontal: 0, vertical: 0 })
    expect(errors).toEqual([])
  } finally {
    await page.close()
  }
})

it('keeps the workspace shortcuts open across the draggable knowledge header', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px">
        <div class="wSkVaW_root"><header data-srb-session-header data-ework-notes-session="selected">
          <div data-srb-tabs><button data-conversation-view-id="notes">笔记</button></div>
        </header></div>
      </div>`)
    await page.evaluate(() => {
      document.querySelector('[data-conversation-view-id="notes"]').addEventListener('click', () => {
        document.body.dataset.selectedView = 'notes'
      })
    })
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const header = library.locator('.knowledge-header')
    const title = header.locator('.workspace-app-title')
    const toggle = header.locator('.eb-workspace-toggle')
    const files = header.getByRole('button', { name: '文件资料' })
    const shortcuts = header.getByRole('navigation', { name: '工作区视图' })
    const region = el => getComputedStyle(el).getPropertyValue('-webkit-app-region')
    expect(await header.evaluate(region)).toBe('drag')
    expect(await title.evaluate(region)).toBe('drag')
    expect(await toggle.evaluate(region)).toBe('no-drag')
    expect(await files.evaluate(region)).toBe('no-drag')
    const bodyHeading = library.locator('.knowledge-tools > h2')
    const selectStyle = el => getComputedStyle(el).userSelect
    expect(await files.evaluate(selectStyle)).toBe('none')
    expect(await bodyHeading.evaluate(selectStyle)).toBe('none')
    const start = await files.boundingBox()
    const end = await bodyHeading.boundingBox()
    await page.mouse.move(start.x + 8, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(end.x + end.width - 2, end.y + end.height / 2, { steps: 8 })
    await page.mouse.up()
    expect(await page.evaluate(() => getSelection().toString())).toBe('')
    const search = library.locator('.knowledge-search input')
    await search.fill('拖动选择验证')
    await search.selectText()
    expect(await search.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('拖动选择验证')
    await search.clear()
    await search.blur()
    expect(await header.locator('.knowledge-header-tabs button').evaluateAll(buttons => buttons.map(button => {
      const style = getComputedStyle(button)
      return [style.fontSize, style.height, style.paddingInline]
    }))).toEqual([['13px', '28px', '8px'], ['13px', '28px', '8px']])
    await title.hover()
    expect(await shortcuts.count()).toBe(0)
    await toggle.click()
    await expect.poll(() => header.locator('.eb-workspace-tabs').evaluate(el =>
      el.getAnimations().some(animation => animation.effect.getTiming().duration === 340))).toBe(true)
    expect(await toggle.getAttribute('aria-expanded')).toBe('true')
    await toggle.click()
    expect(await toggle.getAttribute('aria-expanded')).toBe('false')
    await title.hover()
    await toggle.hover()
    expect(await shortcuts.count()).toBe(0)
    await toggle.click()
    await shortcuts.waitFor()
    expect(await shortcuts.locator('[data-workspace-native-view]').allTextContents()).toEqual(['工作', '研究', '笔记', '表格'])
    expect(await shortcuts.getByRole('button', { name: '切换到笔记' }).evaluate(region)).toBe('no-drag')
    await title.hover()
    await files.hover()
    const bounds = await header.boundingBox()
    await header.hover({ position: { x: bounds.width - 16, y: 22 } })
    await page.waitForTimeout(210)
    expect(await toggle.getAttribute('aria-expanded')).toBe('true')
    await library.getByRole('button', { name: '筛选', exact: true }).hover()
    expect(await toggle.getAttribute('aria-expanded')).toBe('true')
    await toggle.click()
    await toggle.focus()
    await toggle.press('Enter')
    await shortcuts.getByRole('button', { name: '切换到笔记' }).press('Escape')
    expect(await toggle.getAttribute('aria-expanded')).toBe('false')
    expect(await toggle.evaluate(el => el === document.activeElement)).toBe(true)
    await toggle.press('Enter')
    await shortcuts.getByRole('button', { name: '切换到笔记' }).click()
    expect(await page.locator('body').getAttribute('data-selected-view')).toBe('notes')
    expect(await library.isVisible()).toBe(false)
    await page.evaluate(() => {
      window.keepWorkspaceViewsExpanded(document, 'selected', 'knowledge')
      window.dispatchEvent(new Event('sherlock:knowledge-open'))
    })
    await shortcuts.waitFor()
    expect(await toggle.getAttribute('aria-expanded')).toBe('true')
    await shortcuts.getByRole('button', { name: '切换到笔记' }).click()
    await page.evaluate(() => window.dispatchEvent(new Event('sherlock:knowledge-open')))
    await toggle.waitFor()
    expect(await toggle.getAttribute('aria-expanded')).toBe('false')
  } finally {
    await page.close()
  }
})

it('preserves filters through return and leaves space around the selected row', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    page.setDefaultTimeout(2500)
    await page.setContent(`
      <body data-ds-dark-theme>
        <aside data-dsh-sidebar-root style="position:fixed;inset:10px auto 10px 10px;width:230px"></aside>
        <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>
      </body>`)
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库' })
    await library.getByRole('navigation', { name: '知识库分类' }).getByRole('button', { name: /研究资料/ }).click()
    const filter = library.getByRole('button', { name: '筛选', exact: true })
    await filter.click()
    const popup = library.getByRole('group', { name: '筛选文件' })
    await expect.poll(async () => {
      const [buttonBounds, popupBounds] = await Promise.all([filter.boundingBox(), popup.boundingBox()])
      return Math.abs(buttonBounds.x + buttonBounds.width - popupBounds.x - popupBounds.width)
    }).toBeLessThan(1)
    await page.getByLabel('Markdown').check()
    await page.getByRole('button', { name: '完成' }).click()
    await expect.poll(() => page.getByRole('row').count()).toBe(2)
    await library.getByRole('button', { name: '研究写作规范.md', exact: false }).first().click()
    await expect.poll(() => library.getByRole('complementary', { name: '文件预览' }).textContent()).toContain('研究写作规范')
    const lines = await library.locator('.knowledge-navigation, .knowledge-body').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().bottom))
    expect(lines[0] - lines[1]).toBe(16)
    const selected = await library.locator('tr[data-selected=true] td').first().evaluate(el => getComputedStyle(el).borderTopWidth)
    expect(selected).toBe('6px')
    await library.getByRole('button', { name: '返回工作区' }).click()
    await expect.poll(() => library.isVisible()).toBe(false)
    await page.evaluate(() => window.dispatchEvent(new Event('sherlock:knowledge-open')))
    await expect.poll(() => library.getByText('找到 1 个文件').isVisible()).toBe(true)
    await library.getByRole('button', { name: '关闭预览' }).click()
    await page.setViewportSize({ width: 720, height: 800 })
    await filter.click()
    await expect.poll(async () => {
      const [menuBounds, bounds] = await Promise.all([popup.boundingBox(), library.locator('.knowledge-tools').boundingBox()])
      return menuBounds.x >= bounds.x - 1 && menuBounds.x + menuBounds.width <= bounds.x + bounds.width + 1
    }).toBe(true)
    if (process.env.KNOWLEDGE_QA_SCREENSHOT) await page.screenshot({ path: process.env.KNOWLEDGE_QA_SCREENSHOT })
  } finally {
    await page.close()
  }
})

it('opens the same file actions from a row right-click and the more button', async () => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, reducedMotion: 'reduce' })
  try {
    page.setDefaultTimeout(2000)
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库' })
    const more = page.getByRole('button', { name: '消费行业周报.md的更多操作' })
    const menu = library.locator('.knowledge-action-menu')
    await more.click()
    const actions = await menu.getByRole('button').allTextContents()
    expect(actions).toContain('重命名')
    await page.keyboard.press('Escape')
    const row = library.getByRole('row').filter({ has: more })
    await row.click({ button: 'right', position: { x: 210, y: 22 } })
    expect(await menu.getByRole('button').allTextContents()).toEqual(actions)
    const origin = await row.boundingBox()
    const opened = await menu.boundingBox()
    expect(Math.abs(opened.x - origin.x - 210)).toBeLessThan(2)
    expect(Math.abs(opened.y - origin.y - 22)).toBeLessThan(2)
    expect(await library.getByRole('complementary', { name: '文件预览' }).count()).toBe(0)
    await row.click({ button: 'right', position: { x: origin.width - 10, y: 22 } })
    const nearEdge = await menu.boundingBox()
    expect(nearEdge.x + nearEdge.width).toBeLessThanOrEqual(1092)
    expect(await menu.getByRole('button').allTextContents()).toEqual(actions)
    await menu.getByRole('button', { name: '重命名' }).click()
    expect(await library.getByRole('dialog', { name: '重命名文件' }).locator('input').inputValue()).toBe('消费行业周报')
  } finally { await page.close() }
})

it('opens the same presentation actions from the sidebar and full library', async () => {
  const page = await browser.newPage({ viewport: { width: 1350, height: 800 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 350px 10px 10px"></div><aside data-knowledge-panel-host style="position:fixed;inset:10px 10px 10px auto;width:320px"></aside>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await library.getByRole('button', { name: '演示文稿.pptx的更多操作' }).click()
    const expected = await library.locator('.knowledge-action-menu button').allTextContents()
    expect(expected).toContain('在演示中打开')
    await page.keyboard.press('Escape')
    const row = page.locator('.knowledge-panel-row[data-knowledge-file-id="c"]')
    await row.click({ button: 'right' })
    const menu = page.locator('.knowledge-panel .knowledge-action-menu')
    expect(await menu.locator('button').allTextContents()).toEqual(expected)
    await menu.getByRole('button', { name: '重命名' }).click()
    const dialog = page.locator('.knowledge-panel').getByRole('dialog')
    expect(await dialog.locator('input').inputValue()).toBe('演示文稿')
    await dialog.getByRole('button', { name: '取消' }).click()
    await row.click({ button: 'right' })
    await menu.getByRole('button', { name: '在演示中打开' }).click()
    expect(await page.evaluate(() => window.openFileRequest)).toEqual({ source: { id: 'c', sessionId: undefined }, mode: 'presentation' })
    expect(await menu.count()).toBe(0)
  } finally { await page.close() }
})

it('edits a Markdown preview and preserves a draft on revision conflicts', async () => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    page.setDefaultTimeout(2500)
    await page.setContent('<aside data-knowledge-panel-host data-knowledge-panel-file="b" style="width:380px;height:720px"></aside>')
    await page.addScriptTag({ content: bundle })
    const pane = page.getByRole('region', { name: '知识库文件预览' })
    await pane.getByRole('button', { name: '编辑', exact: true }).click()
    await pane.getByRole('textbox', { name: 'Markdown 正文' }).fill('# 已保存正文')
    await pane.getByRole('button', { name: '保存' }).click()
    await pane.getByRole('heading', { name: '已保存正文' }).waitFor()
    await pane.getByRole('button', { name: '编辑', exact: true }).click()
    await pane.getByRole('textbox', { name: 'Markdown 正文' }).fill('# 保留用户草稿')
    await page.evaluate(() => { window.markdown.revision = 'newer' })
    await pane.getByRole('button', { name: '保存' }).click()
    await expect.poll(() => pane.getByRole('alert').textContent()).toContain('文件已被修改')
    expect(await pane.getByRole('textbox', { name: 'Markdown 正文' }).inputValue()).toBe('# 保留用户草稿')
  } finally { await page.close() }
})

it('uses the latest file name on the native preview tab and keeps its Markdown draft after a rename', async () => {
  const page = await browser.newPage()
  try {
    await page.setContent('<aside data-test-knowledge-native-tabs style="width:380px;height:720px"></aside>')
    await page.addScriptTag({ content: bundle })
    await page.evaluate(() => window.openNativeKnowledgePreview())
    const pane = page.getByRole('region', { name: '知识库文件预览' })
    await page.getByRole('tab', { name: '研究写作规范.md', exact: true }).waitFor({ timeout: 1500 })
    await pane.getByRole('button', { name: '编辑', exact: true }).click()
    const draft = pane.getByRole('textbox', { name: 'Markdown 正文' })
    await draft.fill('# 用户正在编辑')
    await page.evaluate(() => {
      window.data.documents.find(doc => doc.name === '研究写作规范.md').name = '新版写作规范.md'
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
    })
    await pane.getByText('新版写作规范.md', { exact: true }).waitFor({ timeout: 1500 })
    await page.getByRole('tab', { name: '新版写作规范.md', exact: true }).waitFor({ timeout: 1500 })
    expect(await page.getByRole('tab', { name: '研究写作规范.md', exact: true }).count()).toBe(0)
    expect(await draft.inputValue()).toBe('# 用户正在编辑')
  } finally { await page.close() }
})

it('keeps the native right pane open when creating a file tab already opens it', async () => {
  const page = await browser.newPage()
  try {
    await page.setContent('<button data-odyssey-panel-entry="right" aria-expanded="false">右侧屏</button><aside data-test-knowledge-native-tabs data-test-real-viewer></aside>')
    await page.evaluate(() => document.querySelector('button').addEventListener('click', () => {
      const pane = document.querySelector('aside')
      pane.dataset.panelOpen = pane.dataset.panelOpen === 'true' ? 'false' : 'true'
    }))
    await page.addScriptTag({ content: bundle })
    await page.evaluate(() => window.openNativeKnowledgePreview())
    const pane = page.locator('aside')
    await expect.poll(() => pane.getAttribute('data-panel-open')).toBe('true')
    expect(await pane.locator('output').textContent()).toContain('editor knowledge/')
    await page.evaluate(() => window.openNativeKnowledgePreview())
    expect(await pane.getAttribute('data-panel-open')).toBe('true')
  } finally { await page.close() }
})

it('shows a readable shared directory error and retries from either knowledge surface', async () => {
  const page = await browser.newPage({ viewport: { width: 1380, height: 900 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 390px 10px 120px"></div>
      <aside data-knowledge-panel-host style="position:fixed;inset:10px 0 10px auto;width:380px"></aside>`)
    await page.evaluate(() => {
      window.sharedCatalogError = "Error invoking remote method 'knowledge:request': ResearchBoardsError: NOT_FOUND"
    })
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const panel = page.getByRole('region', { name: '知识库资料' })
    await library.getByRole('button', { name: '他人共享', exact: true }).click()
    await panel.getByRole('button', { name: '所有文件', exact: true }).click()
    await panel.getByRole('button', { name: '他人共享', exact: true }).click()
    for (const surface of [library, panel]) {
      const error = surface.getByRole('alert').filter({ hasText: '暂时无法加载他人共享。' })
      await error.waitFor({ timeout: 2000 })
      expect(await error.textContent()).toBe('暂时无法加载他人共享。')
      expect(await surface.getByText(/ResearchBoardsError|NOT_FOUND/).count()).toBe(0)
    }
    expect(await library.getByRole('button', { name: '他人共享', exact: true }).isVisible()).toBe(true)
    await panel.getByRole('button', { name: '重试', exact: true }).click()
    await panel.getByRole('alert').filter({ hasText: '暂时无法加载他人共享。' }).waitFor()
    await page.evaluate(() => { window.sharedCatalogError = undefined })
    await library.getByRole('button', { name: '重试', exact: true }).click()
    await library.getByRole('button', { name: /渠道调研验收.md/ }).first().waitFor()
    await panel.getByRole('button', { name: '行业研究' }).waitFor()
    expect(await panel.getByRole('alert').count()).toBe(0)
  } finally { await page.close() }
})

it('rechecks an open shared preview on focus, list refresh and a visible timer', async () => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } })
  try {
    await page.clock.install()
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    const id = 'decafbad'.repeat(4)
    await page.setContent(`
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 390px 10px 20px"></div>
      <aside data-knowledge-panel-host data-knowledge-panel-file="${id}" style="position:fixed;right:0;width:380px;height:360px"></aside>
      <aside data-knowledge-panel-host style="position:fixed;right:0;top:400px;width:380px;height:360px"></aside>`)
    await page.addScriptTag({ content: bundle })
    const workspace = page.getByRole('region', { name: '知识库', exact: true })
    const preview = page.getByRole('region', { name: '知识库文件预览' })
    const picker = page.getByRole('region', { name: '知识库资料' })
    const middleFile = workspace.getByTitle('可撤销的分享.md', { exact: true })
    const pickerFile = picker.getByRole('button', { name: /可撤销的分享.md 行业研究 · 共享人/ })
    await preview.getByRole('heading', { name: '初次共享正文' }).waitFor()
    await workspace.getByRole('button', { name: /他人共享/ }).click()
    await middleFile.waitFor()
    await picker.getByRole('button', { name: '所有文件', exact: true }).click()
    await picker.getByRole('button', { name: '他人共享', exact: true }).click()
    await picker.getByRole('button', { name: /行业研究/ }).click()
    await pickerFile.waitFor()
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    expect(await page.evaluate(() => window.sharedPreviewReads)).toBe(1)
    await page.evaluate(() => {
      window.sharedPreview.document.updatedAt++
      window.sharedPreview.text = '# 更新后的正文'
      window.dispatchEvent(new Event('focus'))
    })
    await preview.getByRole('heading', { name: '更新后的正文' }).waitFor({ timeout: 1500 })
    const previous = await page.evaluate(() => {
      const current = window.sharedPreview
      window.sharedPreview = undefined
      return current
    })
    await workspace.getByRole('button', { name: '刷新共享目录' }).click()
    await expect.poll(() => preview.getByRole('alert').textContent()).toBe('该文件已取消共享或不可用。')
    expect(await middleFile.count()).toBe(0)
    expect(await pickerFile.count()).toBe(0)
    expect(await preview.getByRole('heading', { name: '更新后的正文' }).count()).toBe(0)
    expect(await preview.getByRole('button', { name: '下载' }).count()).toBe(0)
    expect(await page.evaluate(() => window.sharedPreviewReads)).toBe(2)
    await page.evaluate(saved => { window.sharedPreview = saved }, previous)
    await page.clock.fastForward(15_000)
    await preview.getByRole('heading', { name: '更新后的正文' }).waitFor()
    await middleFile.waitFor({ timeout: 1500 })
    await pickerFile.waitFor({ timeout: 1500 })
    expect(await preview.getByRole('alert').count()).toBe(0)
    await page.evaluate(() => { window.sharedPreview = undefined })
    await page.clock.fastForward(15_000)
    await expect.poll(() => preview.getByRole('alert').textContent()).toContain('已取消共享')
    expect(await middleFile.count()).toBe(0)
    expect(await pickerFile.count()).toBe(0)
  } finally { await page.close() }
})

it('updates the workspace count when the right knowledge pane loads the shared directory first', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 370px 10px 250px"></div>
      <aside data-knowledge-panel-host style="position:fixed;right:10px;top:10px;width:340px;height:850px"></aside>
    `)
    await page.addScriptTag({ content: bundle })
    const sharedCount = page.getByRole('navigation', { name: '知识库分类' }).getByRole('button', { name: /他人共享/ }).locator('small')
    const pane = page.getByRole('region', { name: '知识库资料' })
    await pane.getByRole('button', { name: '所有文件', exact: true }).click()
    await pane.getByRole('button', { name: '他人共享', exact: true }).click()
    await pane.getByRole('button', { name: '行业研究 1' }).waitFor({ timeout: 2000 })
    await expect.poll(() => sharedCount.textContent()).toBe('2')
  } finally { await page.close() }
})

it.each(['no-preference', 'reduce'])('preserves PDF filtering through drill-down and hover with %s motion', async reducedMotion => {
  const animate = reducedMotion === 'no-preference'
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, reducedMotion })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    page.setDefaultTimeout(2500)
    await page.setContent('<aside data-knowledge-panel-host style="width:340px;height:720px"></aside>')
    await page.addScriptTag({ content: bundle })
    const pane = page.getByRole('region', { name: '知识库资料' })
    await pane.getByRole('button', { name: '所有文件', exact: true }).click()
    expect(await pane.locator('.knowledge-panel-menu').evaluate(el => {
      const css = getComputedStyle(el)
      return [css.animationName, css.animationDuration]
    })).toEqual(animate ? ['knowledge-popup-in', '0.14s'] : ['none', '0s'])
    await pane.getByRole('button', { name: '他人共享', exact: true }).click()
    await pane.getByRole('button', { name: /数据分析/ }).waitFor()
    await pane.getByRole('button', { name: '筛选', exact: true }).click()
    await pane.getByRole('checkbox', { name: 'PDF', exact: true }).check()
    await pane.getByRole('button', { name: '完成' }).click()
    await expect.poll(() => pane.getByRole('button', { name: /数据分析/ }).count()).toBe(0)
    expect(await pane.locator('.knowledge-filter-count').evaluate(el => getComputedStyle(el).animationName))
      .toBe(animate ? 'knowledge-feedback-in' : 'none')
    await pane.getByRole('button', { name: /行业研究/ }).click()
    const file = pane.getByRole('button', { name: /共享行业资料.pdf 行业研究 · 共享人/ })
    await file.waitFor()
    const view = pane.locator('.knowledge-panel-rows')
    expect(await view.evaluate(el => getComputedStyle(el).animationName))
      .toBe(animate ? 'knowledge-state-in' : 'none')
    const currentView = await view.elementHandle()
    const search = pane.getByRole('searchbox')
    await search.fill('共享行业')
    expect(await view.evaluate((el, current) => el === current, currentView)).toBe(true)
    await search.clear()
    await page.mouse.move(1050, 750)
    const row = file.locator('..')
    const actionState = () => row.locator('.knowledge-panel-action').evaluate(action => {
      const size = getComputedStyle(action.querySelector('small'))
      const reference = getComputedStyle(action.querySelector('button'))
      return [size.opacity, reference.opacity, reference.pointerEvents]
    })
    const before = await file.boundingBox()
    expect(await actionState()).toEqual(['1', '0', 'none'])
    await file.hover()
    const action = row.getByRole('button', { name: '引用文件 共享行业资料.pdf' })
    expect(await action.evaluate(el => getComputedStyle(el).animationName))
      .toBe(animate ? 'knowledge-state-in' : 'none')
    await expect.poll(actionState).toEqual(['0', '1', 'auto'])
    expect(await file.boundingBox()).toEqual(before)
    await page.mouse.move(1050, 750)
    await file.focus()
    await page.keyboard.press('Tab')
    expect(await action.evaluate(el => el === document.activeElement)).toBe(true)
    await expect.poll(actionState).toEqual(['0', '1', 'auto'])
    await pane.getByRole('button', { name: '返回上级' }).click()
    await pane.getByRole('button', { name: /行业研究/ }).waitFor()
    await pane.getByRole('button', { name: '他人共享', exact: true }).click()
    await pane.getByRole('button', { name: '研究资料', exact: true }).click()
    await expect.poll(() => pane.getByText('暂无符合条件的文件。').isVisible()).toBe(true)
    await pane.getByRole('button', { name: /筛选/ }).click()
    await pane.getByRole('button', { name: '重置' }).click()
    await pane.getByRole('button', { name: '完成' }).click()
    await pane.getByRole('button', { name: /研究写作规范.md/ }).first().waitFor()
    expect(await view.evaluate(el => getComputedStyle(el).animationName))
      .toBe(animate ? 'knowledge-state-in' : 'none')
  } finally {
    await page.close()
  }
})

it.each(['no-preference', 'reduce'])('provides drag and preview feedback with %s motion', async reducedMotion => {
  const page = await browser.newPage({ viewport: { width: 1380, height: 900 }, reducedMotion })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const list = library.locator('.knowledge-file-list')
    const file = library.getByRole('button', { name: /研究写作规范.md/ }).first()
    const animation = reducedMotion === 'reduce' ? 'none' : 'knowledge-feedback-in'
    await file.waitFor()
    const before = await file.boundingBox()
    const transfer = await page.evaluateHandle(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['正文'], '拖放测试.md'))
      return transfer
    })
    for (let attempt = 0; attempt < 2; attempt++) {
      await list.dispatchEvent('dragenter', { dataTransfer: transfer })
      const overlay = library.getByRole('status').filter({ hasText: /^松开以上传文件$/ })
      await overlay.waitFor()
      expect(await overlay.evaluate(el => getComputedStyle(el).animationName)).toBe(animation)
      expect(await file.boundingBox()).toEqual(before)
      await list.dispatchEvent('dragleave', { dataTransfer: transfer })
      await overlay.waitFor({ state: 'detached' })
    }
    await file.click()
    const preview = library.getByRole('complementary', { name: '文件预览' })
    const content = preview.locator('.knowledge-preview-content')
    await content.waitFor()
    expect(await content.evaluate(el => getComputedStyle(el).animationName)).toBe(animation)
    await preview.getByRole('button', { name: '关闭预览' }).click()
    await preview.waitFor({ state: 'detached' })
    expect(await file.boundingBox()).toEqual(before)
  } finally { await page.close() }
})

it('drops one or several local files into the active knowledge folder with individual progress', async () => {
  const page = await browser.newPage({ viewport: { width: 1380, height: 900 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<body data-test-native-drops><div class="pI_x6G_centerCol" style="position:fixed;inset:10px 340px 10px 250px"></div><aside data-test-drop-composer style="position:fixed;inset:10px 10px 10px auto;width:320px"></aside>')
    await page.addScriptTag({ content: bundle })
    const fileDrop = patchDshFileDropClientSource(await readFile('test/fixtures/dsh-file-drop-1.0.0-client.js', 'utf8'))
    expect(fileDrop).toBeTruthy()
    await page.evaluate(source => window.installComposerDrop(source), fileDrop)
    const composer = page.locator('[data-test-drop-composer]')
    const composerGuide = composer.locator('.dsh-drop-overlay')
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const list = library.locator('.knowledge-file-list')
    const heading = list.locator('thead')
    const pager = list.getByRole('navigation', { name: '文件分页' })
    const folder = library.getByRole('navigation', { name: '知识库分类' }).getByRole('button', { name: /^研究资料 / })
    await folder.click()
    for (const files of [['单文件.md'], ['批量资料一.txt', '批量资料二.pdf']]) {
      const dataTransfer = await page.evaluateHandle(names => {
        const data = new DataTransfer()
        for (const name of names) data.items.add(new File(['正文'], name))
        return data
      }, files)
      await composer.dispatchEvent('dragenter', { dataTransfer })
      await composerGuide.waitFor()
      await heading.dispatchEvent('dragenter', { dataTransfer })
      await heading.dispatchEvent('dragover', { dataTransfer })
      await composerGuide.waitFor({ state: 'detached' })
      const overlay = list.getByRole('status').filter({ hasText: /^松开以上传文件$/ })
      await overlay.waitFor()
      const [target, headerBox, pagerBox] = await Promise.all([overlay.boundingBox(), heading.boundingBox(), pager.boundingBox()])
      expect(target.y - headerBox.y - headerBox.height).toBeCloseTo(8)
      expect(target.y + target.height).toBeCloseTo(pagerBox.y)
      expect(await overlay.evaluate(el => {
        const image = el.querySelector('img'), style = getComputedStyle(el)
        return { border: style.borderTopStyle, radius: style.borderRadius, image: [image.naturalWidth, image.naturalHeight] }
      })).toEqual({ border: 'dashed', radius: '8px', image: [28, 28] })
      await heading.dispatchEvent('drop', { dataTransfer })
      expect(await page.evaluate(() => window.composerPaths)).toEqual([])
      await overlay.waitFor({ state: 'detached' })
      for (const name of files) {
        const progress = list.getByRole('progressbar', { name: `${name}的上传进度`, exact: true })
        await progress.waitFor()
        await expect.poll(() => progress.getAttribute('value')).toBe('8192')
      }
      await page.evaluate(names => names.forEach(name => window.finishImport(name)), files)
      for (const name of files) await list.getByRole('button', { name: new RegExp(name) }).first().waitFor()
      expect(await page.evaluate(names => window.data.documents.filter(row => names.includes(row.name)).map(row => row.folderId), files))
        .toEqual(files.map(() => 'f'))
    }
  } finally { await page.close() }
})

it.each(['no-preference', 'reduce'])('applies reversible list changes with %s motion', async reducedMotion => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    page.setDefaultTimeout(2500)
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库' })
    await library.getByRole('button', { name: '消费行业周报.md', exact: false }).first().waitFor()
    const list = library.locator('tbody')
    await list.evaluate(el => {
      const animate = el.animate.bind(el)
      window.listTransitions = []
      el.animate = (frames, options) => {
        const animation = animate(frames, options)
        window.listTransitions.push({ frames, options, animation })
        return animation
      }
    })
    const transitions = () => page.evaluate(() => window.listTransitions.length)
    const search = library.getByLabel('搜索文件', { exact: true })
    await search.fill('消费')
    await search.clear()
    expect(await transitions()).toBe(0)
    const act = request => page.evaluate(request => {
      window.applyKnowledgeAction({ id: crypto.randomUUID(), ...request })
      return window.knowledgeActionResult
    }, request)
    const { result } = await act({ action: 'inspect' })
    const applied = await act({
      action: 'filter', revision: result.revision, filter: { folderId: 'f', sources: ['upload'], formats: ['markdown'] }
    })
    expect(applied.result.filter).toEqual({ folderId: 'f', sources: ['upload'], formats: ['markdown'] })
    await expect.poll(() => library.getByText('找到 1 个文件').isVisible()).toBe(true)
    expect(await transitions()).toBe(reducedMotion === 'reduce' ? 0 : 1)
    expect((await act({ action: 'filter', revision: result.revision, filter: {} })).error).toContain('筛选条件已变化')
    await library.getByRole('button', { name: '撤销', exact: true }).click()
    await expect.poll(() => library.getByRole('row').count()).toBe(4)
    expect(await transitions()).toBe(reducedMotion === 'reduce' ? 0 : 2)
    const scoped = await act({ action: 'filter', revision: (await act({ action: 'inspect' })).result.revision,
      filter: { folderId: 'f' } })
    await expect.poll(() => library.getByText('找到 2 个文件').isVisible()).toBe(true)
    const sorted = await act({ action: 'filter', revision: scoped.result.revision,
      filter: { ...scoped.result.filter, sort: 'size', ascending: true } })
    expect(sorted.result.filter).toEqual({ folderId: 'f', sort: 'size', ascending: true })
    await expect.poll(() => library.locator('tbody tr').first().textContent()).toContain('研究写作规范.md')
    await library.getByRole('button', { name: '撤销', exact: true }).click()
    await expect.poll(() => library.getByText('找到 2 个文件').isVisible()).toBe(true)
    await expect.poll(() => library.locator('tbody tr').first().textContent()).toContain('演示文稿.pptx')
    expect((await act({ action: 'inspect' })).result.filter).toEqual({ folderId: 'f' })
    if (reducedMotion === 'no-preference') {
      const motion = await page.evaluate(() => window.listTransitions.map(({ frames, options, animation }) =>
        ({ frames, duration: options.duration, state: animation.playState })))
      expect(motion).toHaveLength(5)
      expect(motion.every(item => item.duration === 140 && item.frames.every(frame => Object.keys(frame).join() === 'opacity'))).toBe(true)
      expect(motion.slice(0, -1).every(item => item.state === 'idle')).toBe(true)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect.poll(() => page.evaluate(() => window.listTransitions.at(-1).animation.playState)).toBe('idle')
    } else expect(await transitions()).toBe(0)
    await library.getByRole('button', { name: '返回工作区' }).click()
    expect((await act({ action: 'inspect' })).error).toContain('请先回到知识库')
  } finally {
    await page.close()
  }
})

it('acknowledges the rendered list, preserves the memory tab on inspect, and rejects a previous visit', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库' })
    await library.getByRole('button', { name: /消费行业周报.md/ }).first().waitFor()
    const act = async request => {
      const id = await page.evaluate(request => {
        const id = crypto.randomUUID()
        window.applyKnowledgeAction({ ...request, id })
        return id
      }, request)
      await expect.poll(() => page.evaluate(() => window.knowledgeActionResult?.id)).toBe(id)
      return page.evaluate(() => ({ ...window.knowledgeActionResult, rendered: window.rowsAtKnowledgeReply }))
    }
    const initial = (await act({ action: 'inspect' })).result
    await page.evaluate(() => window.openLibrarySettings())
    await library.getByText('启用记忆', { exact: true }).waitFor()
    expect(await act({ action: 'inspect' })).toMatchObject({ result: { count: 3, section: 'memory' } })
    expect(await library.getByText('启用记忆', { exact: true }).isVisible()).toBe(true)
    await library.getByRole('button', { name: '返回工作区' }).click()
    await page.evaluate(() => window.dispatchEvent(new Event('sherlock:knowledge-open')))
    expect((await act({ action: 'filter', revision: initial.revision, filter: {} })).error).toContain('筛选条件已变化')
    expect(await library.getByText('启用记忆', { exact: true }).isVisible()).toBe(true)
    const current = (await act({ action: 'inspect' })).result
    const response = await act({ action: 'filter', revision: current.revision, filter: { folderId: 'f', formats: ['ppt'] } })
    expect(response).toMatchObject({ result: { count: 1, section: 'files', documents: [{ name: '演示文稿.pptx' }] }, rendered: ['演示文稿.pptx'] })
    const undone = await act({ action: 'undo', revision: response.result.revision })
    expect(undone.result.count).toBe(3)
    expect(undone.rendered).toHaveLength(3)
    const filteredAgain = (await act({ action: 'filter', revision: undone.result.revision, filter: { formats: ['ppt'] } })).result
    const undoReceipt = revision => page.evaluate(revision => !document.dispatchEvent(new CustomEvent('sherlock:knowledge-filter-undo',
      { cancelable: true, detail: { revision } })), revision)
    await expect.poll(() => library.locator('[data-knowledge-undo-revision]').getAttribute('data-knowledge-undo-revision')).toBe(filteredAgain.revision)
    expect(await undoReceipt(response.result.revision)).toBe(false)
    expect(await undoReceipt(filteredAgain.revision)).toBe(true)
    await expect.poll(() => library.locator('tbody tr').count()).toBe(3)
    expect(await undoReceipt(filteredAgain.revision)).toBe(false)
  } finally { await page.close() }
})

it('waits for a shared directory before reporting results and discards the request if the user navigates away', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库' })
    await library.getByRole('button', { name: /消费行业周报.md/ }).first().waitFor()
    const request = () => page.evaluate(() => {
      window.applyKnowledgeAction({ id: 'inspect', action: 'inspect' })
      window.waitForSharedCatalog = new Promise(resolve => { window.completeSharedCatalog = resolve })
      const { revision } = window.knowledgeActionResult.result
      window.applyKnowledgeAction({ id: 'shared', action: 'filter', revision, filter: { category: 'received', sharedCategory: '行业研究' } })
    })
    const resolve = () => page.evaluate(() => window.completeSharedCatalog([{
      id: 'shared-test', name: '行业梳理.pdf', size: 2048, updatedAt: 3, source: 'upload',
      saved: false, starred: false, received: { category: '行业研究', owner: '同事' }
    }]))
    await request()
    expect(await page.evaluate(() => window.knowledgeActionResult.id)).toBe('inspect')
    await library.getByRole('button', { name: '返回工作区' }).click()
    await resolve()
    await expect.poll(() => page.evaluate(() => window.knowledgeActionResult.error)).toMatch(/工作区|筛选条件已变化/)
    await page.evaluate(() => window.dispatchEvent(new Event('sherlock:knowledge-open')))
    await library.getByRole('button', { name: /消费行业周报.md/ }).first().waitFor()
    await request()
    await page.evaluate(() => window.applyKnowledgeAction({ id: 'shared', action: 'cancel' }))
    await resolve()
    expect(await page.evaluate(() => window.knowledgeActionResult.id)).toBe('inspect')
    expect(await library.getByRole('heading', { name: '所有文件' }).isVisible()).toBe(true)
    await request()
    await resolve()
    await expect.poll(() => page.evaluate(() => window.knowledgeActionResult.result?.count)).toBe(1)
    expect(await page.evaluate(() => window.rowsAtKnowledgeReply)).toEqual(['行业梳理.pdf'])
  } finally { await page.close() }
})

it.each(['light', 'dark'])('keeps file icons readable and controls stable in %s mode', async (theme) => {
  const page = await browser.newPage({ viewport: { width: 1380, height: 960 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <body data-test-formats ${theme === 'dark' ? 'data-ds-dark-theme' : ''}>
        <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 380px 10px 120px"></div>
        <aside data-knowledge-panel-host style="position:fixed;inset:10px 0 10px auto;width:370px;
          background:${theme === 'dark' ? '#262626' : '#fff'};
          --dsw-alias-interactive-bg-hover:${theme === 'dark' ? '#333' : '#f2f2f3'}"></aside>
      </body>`)
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const pane = page.getByRole('region', { name: '知识库资料' })
    const tileStyles = library.locator('tbody .knowledge-file-icon')
    await expect.poll(() => tileStyles.count()).toBe(10)
    const styles = await tileStyles.evaluateAll(tiles => tiles.map(tile => {
      const svg = tile.querySelector('svg')
      const css = getComputedStyle(tile)
      const image = tile.dataset.format === 'image'
      return {
        format: tile.dataset.format, background: css.backgroundColor, highlight: css.backgroundImage,
        cover: getComputedStyle(image ? svg.querySelector('rect') : svg.children[2]).fill,
        pageDetail: (image ? svg.querySelector('path') : svg.children[1]).getAttribute('d'),
        hasLandscape: image && !!svg.querySelector('rect + circle + path'),
        viewBox: svg.getAttribute('viewBox')
      }
    }))
    expect(new Set(styles.map(style => style.background)).size).toBe(1)
    expect(new Set(styles.map(style => style.cover)).size).toBe(9)
    expect(new Set(styles.map(style => style.pageDetail)).size).toBe(9)
    const pdf = styles.find(style => style.format === 'pdf')
    const ppt = styles.find(style => style.format === 'ppt')
    expect(styles.find(style => style.format === 'image')).toMatchObject({ cover: 'rgb(115, 64, 149)', hasLandscape: true })
    expect(pdf.cover).toBe('rgb(169, 42, 58)')
    expect(ppt.cover).toBe('rgb(190, 72, 30)')
    expect(pdf.pageDetail).not.toBe(ppt.pageDetail)
    for (const style of styles) {
      expect(style.viewBox).toBe('0 0 24 24')
      expect(style.background).toBe(theme === 'dark' ? 'rgb(48, 48, 50)' : 'rgb(238, 239, 241)')
      expect(style.highlight).toBe('none')
    }
    if (process.env.KNOWLEDGE_QA_SCREENSHOT) {
      await library.getByRole('table').screenshot({
        path: process.env.KNOWLEDGE_QA_SCREENSHOT.replace('.png', '-tiles-' + theme + '.png')
      })
    }
    const checkGeometry = async surface => {
      const popup = surface.getByRole('group', { name: '筛选文件' })
      const geometry = await popup.getByRole('checkbox').evaluateAll(inputs => inputs.map(input => {
        const box = input.getBoundingClientRect()
        const label = input.nextElementSibling.getBoundingClientRect()
        return {
          width: box.width, height: box.height, gap: label.left - box.right,
          centered: Math.abs((box.top + box.height / 2) - (label.top + label.height / 2)) < .5,
          appearance: getComputedStyle(input).appearance
        }
      }))
      expect(geometry.length).toBe(14)
      expect(geometry.every(box => box.width === 14 && box.height === 14 && box.gap === 8 &&
        box.centered && box.appearance === 'none')).toBe(true)
      const limited = popup.getByRole('checkbox', { name: '不限', exact: true })
      expect(await limited.last().isChecked()).toBe(true)
      const markdown = popup.getByRole('checkbox', { name: 'Markdown', exact: true })
      await markdown.focus()
      await markdown.press('Space')
      expect(await markdown.isChecked()).toBe(true)
      expect(await limited.last().isChecked()).toBe(false)
      expect(await markdown.evaluate(input => getComputedStyle(input, '::after').content)).toBe('""')
      return popup
    }
    const panelFilter = pane.getByRole('button', { name: '筛选', exact: true })
    await panelFilter.click()
    const panelPopup = await checkGeometry(pane)
    await panelPopup.getByRole('button', { name: '重置' }).click()
    await panelPopup.getByRole('button', { name: '完成' }).click()
    const filter = library.getByRole('button', { name: '筛选', exact: true })
    await filter.click()
    const popup = await checkGeometry(library)
    expect(await popup.evaluate(el => getComputedStyle(el).animationName)).toBe('none')
    if (process.env.KNOWLEDGE_QA_SCREENSHOT) {
      await popup.screenshot({ path: process.env.KNOWLEDGE_QA_SCREENSHOT.replace('.png', '-filter-' + theme + '.png') })
    }
    await popup.getByRole('button', { name: '完成' }).click()
    expect(await filter.evaluate(button => {
      const css = getComputedStyle(button)
      return { shadow: css.boxShadow, left: css.paddingLeft, right: css.paddingRight, motion: css.transitionDuration, count: button.lastElementChild.textContent }
    })).toEqual({ shadow: 'none', left: '11px', right: '11px', motion: '0s', count: '1' })
    const file = library.getByRole('button', { name: /研究写作规范.md/ }).first()
    const appearance = async () => file.evaluate(el => {
      const tile = el.querySelector('.knowledge-file-icon')
      const sample = document.createElement('canvas').getContext('2d')
      const paint = css => { sample.fillStyle = css; sample.fillRect(0, 0, 1, 1) }
      const luminance = () => [...sample.getImageData(0, 0, 1, 1).data].slice(0, 3)
        .map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0)
      const tileStyle = getComputedStyle(tile)
      const [sheet, , cover, mark] = tile.querySelector('svg').children
      const row = getComputedStyle(el.closest('td')).backgroundColor
      const coverColor = getComputedStyle(cover).fill
      paint(coverColor)
      const background = luminance()
      paint(getComputedStyle(mark).stroke)
      const ink = luminance()
      return {
        foreground: coverColor,
        sheet: getComputedStyle(sheet).fill,
        contrast: (Math.max(ink, background) + .05) / (Math.min(ink, background) + .05),
        row,
        tile: tileStyle.backgroundColor,
        geometry: [tile.offsetWidth, tile.offsetHeight],
        fill: tile.querySelector('svg').getAttribute('fill')
      }
    })
    const normal = await appearance()
    await file.hover()
    const hover = await appearance()
    await file.click()
    await expect.poll(() => file.evaluate(el => el.closest('tr').dataset.selected)).toBe('true')
    await page.mouse.move(0, 0)
    const selected = await appearance()
    expect(new Set([normal.row, hover.row, selected.row]).size).toBe(3)
    expect(new Set([normal.tile, hover.tile, selected.tile]).size).toBe(3)
    for (const state of [normal, hover, selected]) {
      expect(state.foreground).toBe(normal.foreground)
      expect(state.sheet).toBe('rgb(248, 248, 250)')
      expect(state.contrast).toBeGreaterThan(4.5)
      expect(state.geometry).toEqual(normal.geometry)
      expect(state.fill).toBe('currentColor')
    }
    const sidebarFile = pane.getByRole('button', { name: /研究写作规范.md/ }).first()
    const size = pane.getByText('4 KB', { exact: true })
    await size.waitFor()
    const row = sidebarFile.locator('..')
    const before = await sidebarFile.boundingBox()
    await sidebarFile.hover()
    const reference = row.getByRole('button', { name: /引用文件/ })
    expect(await reference.evaluate(el => ({
      opacity: getComputedStyle(el).opacity,
      padding: getComputedStyle(el).paddingInline,
      label: el.textContent
    }))).toEqual({ opacity: '1', padding: '8px', label: '@文件' })
    expect(await sidebarFile.boundingBox()).toEqual(before)
    expect(await sidebarFile.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    if (process.env.KNOWLEDGE_QA_SCREENSHOT) await page.screenshot({ path: process.env.KNOWLEDGE_QA_SCREENSHOT.replace('.png', '-' + theme + '.png') })
  } finally {
    await page.close()
  }
})

it('keeps shared categories and metadata readable as both desktop sidebars narrow the list', async () => {
  const page = await browser.newPage({ viewport: { width: 1720, height: 900 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 360px 10px 280px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    expect(await library.locator('.knowledge-header .knowledge-panel-toggle').count()).toBe(0)
    await library.getByRole('button', { name: /他人共享/ }).click()
    const category = library.getByRole('button', { name: '行业研究', exact: true })
    await category.click()
    const all = library.getByRole('button', { name: '全部文件', exact: true })
    expect(await all.locator('svg[aria-hidden=true]').count()).toBe(1)
    const title = library.locator('.knowledge-file-title > span:first-child')
    await title.waitFor()
    const table = library.locator('.knowledge-table-wrap')
    const metadata = library.locator('.knowledge-shared-metadata')
    const owner = table.locator('tbody td:last-child')
    const date = table.locator('tbody td > time')
    const size = table.locator('tbody td:nth-child(2)')
    const assertDividers = () => library.evaluate(el => {
      const heading = el.querySelector('.knowledge-shared-heading').getBoundingClientRect()
      const folders = el.querySelector('.knowledge-shared-folders')
      const split = folders.getBoundingClientRect()
      const headers = el.querySelector('.knowledge-table thead').getBoundingClientRect()
      const navigation = el.querySelector('.knowledge-navigation').getBoundingClientRect()
      return {
        beginsBelowHeaders: Math.abs(split.top - headers.bottom) < 1 && Math.abs(heading.bottom - headers.bottom) < 1,
        continuousHeader: Math.abs(heading.right - headers.left) < 1,
        alignedBottom: Math.abs(split.bottom - navigation.bottom) < 1,
        selectedInset: split.right - folders.querySelector('[aria-current]').getBoundingClientRect().right,
        tableInset: headers.left - split.right
      }
    })
    const expectAligned = async () => expect(await assertDividers()).toEqual({
      beginsBelowHeaders: true, continuousHeader: true, alignedBottom: true, selectedInset: 9, tableInset: 8
    })
    for (const width of [1720, 1380, 1240, 1100]) {
      const wide = width === 1720
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => library.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(width - 640)
      expect(await category.locator('span').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect(await all.locator('span').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect((await category.boundingBox()).x - (await all.boundingBox()).x).toBe(8)
      expect(await title.evaluate(el => el.clientWidth)).toBeGreaterThanOrEqual(100)
      expect(await table.evaluate(el => el.scrollWidth - el.clientWidth), `at ${width}px`).toBeLessThanOrEqual(2)
      expect(await size.isVisible()).toBe(wide)
      expect(await metadata.getByText('行业研究', { exact: true }).isVisible()).toBe(true)
      expect(await metadata.locator('.knowledge-shared-inline-size').isVisible()).toBe(!wide)
      expect(await date.isVisible()).toBe(width >= 1380)
      expect(await metadata.locator('time').isVisible()).toBe(width < 1380)
      expect(await owner.isVisible()).toBe(width >= 1240)
      if (width >= 1240) expect(await owner.evaluate(el => el.scrollWidth - el.clientWidth), `owner at ${width}px`).toBeLessThanOrEqual(0)
      expect(await metadata.locator('.knowledge-shared-inline-owner').isVisible()).toBe(width === 1100)
      await expectAligned()
    }
    await library.getByRole('button', { name: '筛选', exact: true }).click()
    await library.getByRole('checkbox', { name: 'Markdown', exact: true }).check()
    await library.getByRole('button', { name: '完成', exact: true }).click()
    await library.getByPlaceholder('搜索他人共享…').fill('渠道')
    await library.getByPlaceholder('搜索他人共享…').press('Escape')
    await all.click()
    expect(await all.getAttribute('aria-current')).toBe('page')
    expect(await category.getAttribute('aria-current')).toBeNull()
    expect(await library.getByPlaceholder('搜索他人共享…').inputValue()).toBe('渠道')
    expect(await library.getByText('Markdown', { exact: true }).isVisible()).toBe(true)
    expect(await title.textContent()).toBe('渠道调研验收.md')
    await library.getByRole('button', { name: '清除筛选', exact: true }).click()
    await category.click()
    await page.evaluate(() => {
      const catalog = Array.from({ length: 22 }, (_, index) => ({
        id: `shared-layout-set-${index}`, name: `行业共享验收-${index}.md`,
        source: 'upload', size: 1024, updatedAt: index,
        starred: false, saved: false, received: { owner: '验收所有者', category: '行业研究' }
      }))
      document.dispatchEvent(new CustomEvent('sherlock:knowledge-shared-catalog', { detail: catalog }))
    })
    const pager = library.getByRole('navigation', { name: '文件分页' })
    await pager.waitFor()
    await expectAligned()
    await pager.getByRole('button', { name: '下一页' }).click()
    expect(await pager.getByText('2 / 2', { exact: true }).isVisible()).toBe(true)
    await expectAligned()
  } finally { await page.close() }
})

it('paginates files and native sessions in groups of 20 with a fixed footer', async () => {
  const page = await browser.newPage({ viewport: { width: 1150, height: 650 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({
      contentType: 'text/html', body: `<!doctype html>
        <body data-test-pagination><div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div></body>`
    }))
    await page.goto('https://knowledge.test/')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const nav = library.getByRole('navigation', { name: '知识库分类' })
    const pager = library.getByRole('navigation', { name: /分页/ })
    const previous = pager.getByRole('button', { name: '上一页' })
    const next = pager.getByRole('button', { name: '下一页' })
    const position = async () => (await pager.boundingBox()).y
    const numberTiles = () => pager.getByRole('button', { name: /^第 \d+ 页$/ }).evaluateAll(nodes => nodes.map(node => {
      const { width, height } = node.getBoundingClientRect()
      return { width, height, background: getComputedStyle(node).backgroundColor }
    }))

    await expect.poll(() => nav.locator('small').allTextContents()).toContain('43')
    const counts = await nav.locator('small').evaluateAll(elements => elements.map(element => {
      const text = document.createRange()
      text.selectNodeContents(element)
      return { digits: element.textContent.length, right: text.getBoundingClientRect().right }
    }))
    expect(new Set(counts.map(count => count.digits)).size).toBeGreaterThan(1)
    expect(Math.max(...counts.map(count => count.right)) - Math.min(...counts.map(count => count.right))).toBeLessThan(1)

    for (const label of ['文件资料', '手动收藏', '重点文件', '我的共享', '研究资料', '他人共享', '行业研究',
      '我的研究', '我的笔记', '我的表格']) {
      const category = label === '行业研究' ? library.getByRole('button', { name: label, exact: true })
        : nav.getByRole('button', { name: new RegExp('^' + label + '( |$)') })
      await category.click()
      const session = ['我的研究', '我的笔记', '我的表格'].includes(label)
      const scroller = library.locator(session ? '.knowledge-session-results' : '.knowledge-table-wrap')
      const rows = scroller.locator(session ? 'li' : 'tbody tr')
      await expect.poll(() => rows.count(), label).toBe(20)
      expect(await pager.getByRole('button', { name: '第 1 页', exact: true }).getAttribute('aria-current')).toBe('page')
      if (label === '文件资料') {
        const [current, other, last] = await numberTiles()
        expect(current).toMatchObject({ width: 30, height: 30 })
        expect(other).toMatchObject({ width: 30, height: 30 })
        expect(other.background).toBe('rgba(0, 0, 0, 0)')
        const inactive = pager.getByRole('button', { name: '第 2 页', exact: true })
        await inactive.hover()
        expect(await inactive.evaluate(node => getComputedStyle(node).backgroundColor)).toBe(other.background)
        expect(last.background).toBe(other.background)
        expect(current.background).not.toBe(other.background)
      }
      expect(await previous.isDisabled()).toBe(true)
      const firstPage = await rows.first().innerText()
      const anchor = await position()
      expect((await previous.boundingBox()).x).toBe((await pager.boundingBox()).x)
      expect(await scroller.evaluate(el => getComputedStyle(el).paddingInlineEnd)).toBe('12px')
      await scroller.evaluate(el => { el.scrollTop = el.scrollHeight })
      expect(await scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
      expect(await position()).toBe(anchor)
      await next.click()
      expect(await pager.getByRole('button', { name: '第 2 页', exact: true }).getAttribute('aria-current')).toBe('page')
      expect(await rows.count()).toBe(20)
      expect(await rows.first().innerText()).not.toBe(firstPage)
      expect(await scroller.evaluate(el => el.scrollTop)).toBe(0)
      const jump = pager.getByRole('spinbutton', { name: '跳至页码' })
      await jump.fill('10')
      await jump.press('Enter')
      expect(await rows.count()).toBe(20)
      expect(await jump.getAttribute('aria-invalid')).toBe('true')
      expect(await jump.evaluate(input => input.getAnimations().length)).toBe(0)
      await jump.fill('3')
      await jump.press('Enter')
      expect(await rows.count()).toBe(3)
      expect(await next.isDisabled()).toBe(true)
      expect(await position()).toBe(anchor)
      await pager.getByRole('button', { name: '第 1 页', exact: true }).click()
      expect(await rows.first().innerText()).toBe(firstPage)
      if (session) {
        await library.getByRole('searchbox', { name: '搜索会话' }).fill('不存在的会话')
        expect(await pager.getByText('1 / 1', { exact: true }).isVisible()).toBe(true)
        expect(await previous.isDisabled()).toBe(true)
        expect(await next.isDisabled()).toBe(true)
        expect(await position()).toBe(anchor)
      }
    }
    await page.evaluate(() => {
      const row = window.data.documents[0]
      window.data.documents.push(...Array.from({ length: 160 }, (_, index) => ({
        ...row, id: 'extra-page-' + index, name: '追加分页-' + index + '.md'
      })))
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
    })
    await nav.getByRole('button', { name: /^所有文件/ }).click()
    await pager.getByRole('button', { name: '第 17 页', exact: true }).waitFor()
    expect(await pager.locator('.knowledge-pagination-number').count()).toBe(7)
    const jump = pager.getByRole('spinbutton', { name: '跳至页码' })
    await jump.fill('8')
    await pager.getByRole('button', { name: '跳转', exact: true }).click()
    expect(await pager.getByRole('button', { name: '第 8 页', exact: true }).getAttribute('aria-current')).toBe('page')
  } finally { await page.close() }
})

it('shakes the page field on repeated invalid submissions and suppresses native browser feedback', async () => {
  const page = await browser.newPage({ viewport: { width: 1150, height: 650 }, reducedMotion: 'no-preference' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({
      contentType: 'text/html', body: `<!doctype html>
        <body data-test-pagination><div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div></body>`
    }))
    await page.goto('https://knowledge.test/')
    await page.addScriptTag({ content: bundle })
    const input = page.getByRole('spinbutton', { name: '跳至页码' })
    const button = page.getByRole('button', { name: '跳转', exact: true })
    await input.evaluate(element => {
      const animate = element.animate.bind(element)
      window.pageValidation = { native: 0, shakes: [] }
      element.addEventListener('invalid', () => window.pageValidation.native++)
      element.animate = (frames, options) => {
        window.pageValidation.shakes.push(frames.map(frame => frame.transform))
        return animate(frames, options)
      }
    })
    for (const value of ['33', '1.5', '0', '']) {
      await input.fill(value)
      await input.press('Enter')
      expect(await input.getAttribute('aria-invalid')).toBe('true')
    }
    await button.click()
    expect(await input.evaluate(element => element === document.activeElement)).toBe(true)
    const { native, shakes } = await page.evaluate(() => window.pageValidation)
    expect(native).toBe(0)
    expect(shakes).toEqual(Array.from({ length: 5 }, () =>
      [0, -5, 5, -3, 3, 0].map(offset => `translateX(${offset}px)`)))
    expect(await page.getByRole('button', { name: '第 1 页', exact: true }).getAttribute('aria-current')).toBe('page')
    await input.fill('3')
    await button.click()
    expect(await input.inputValue()).toBe('')
    expect(await input.getAttribute('aria-invalid')).toBeNull()
    expect(await page.getByRole('button', { name: '第 3 页', exact: true }).getAttribute('aria-current')).toBe('page')
  } finally { await page.close() }
})

it('keeps the knowledge pager on one row as its own column shrinks', async () => {
  const page = await browser.newPage({ viewport: { width: 1150, height: 650 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({
      contentType: 'text/html', body: `<!doctype html>
        <body data-test-pagination><div class="pI_x6G_centerCol" style="position:fixed;inset:10px"></div></body>`
    }))
    await page.goto('https://knowledge.test/')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await page.evaluate(() => {
      const row = window.data.documents[0]
      window.data.documents.push(...Array.from({ length: 160 }, (_, index) => ({
        ...row, id: 'responsive-page-' + index, name: '自适应分页-' + index + '.md'
      })))
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
    })
    for (const category of ['所有文件', '我的笔记']) {
      const totalPages = category === '所有文件' ? 17 : 3
      await library.getByRole('navigation', { name: '知识库分类' })
        .getByRole('button', { name: new RegExp('^' + category + ' ') }).click()
      const pager = library.getByRole('navigation', { name: /分页/ })
      const shortcuts = pager.getByRole('button', { name: /^第 \d+ 页$/ })
      const jump = pager.getByRole('spinbutton', { name: '跳至页码' })
      const resizeColumn = width => pager.evaluate((element, width) => { element.style.width = width + 'px' }, width)
      const pagerFits = () => pager.evaluate(element => {
        const bounds = element.getBoundingClientRect()
        return [...element.querySelectorAll('button, input, .knowledge-pagination-status')]
          .filter(control => control.getClientRects().length)
          .every(control => {
            const rect = control.getBoundingClientRect()
            return rect.bottom <= bounds.bottom && rect.right <= bounds.right
          })
      })
      await expect.poll(() => shortcuts.count()).toBe(Math.min(7, totalPages))
      await resizeColumn(490)
      expect(await jump.isVisible()).toBe(true)
      expect(await pagerFits()).toBe(true)
      await resizeColumn(290)
      expect(await jump.isVisible()).toBe(false)
      expect(await shortcuts.count()).toBe(Math.min(5, totalPages))
      expect(await pagerFits()).toBe(true)
      await resizeColumn(230)
      expect(await shortcuts.count()).toBe(3)
      expect(await pagerFits()).toBe(true)
      for (const width of [182, 116]) {
        await resizeColumn(width)
        expect(await shortcuts.count()).toBe(0)
        expect(await pager.getByText(`1 / ${totalPages}`, { exact: true }).isVisible()).toBe(true)
        await pager.getByRole('button', { name: '下一页', exact: true }).click()
        expect(await pager.getByText(`2 / ${totalPages}`, { exact: true }).isVisible()).toBe(true)
        expect(await pagerFits()).toBe(true)
        await pager.getByRole('button', { name: '上一页', exact: true }).click()
      }
      await resizeColumn(490)
      expect(await jump.isVisible()).toBe(true)
      expect(await shortcuts.count()).toBe(Math.min(7, totalPages))
    }
  } finally { await page.close() }
})

it('shows file progress in the selected folder and supports retry and cancellation without duplicate entries', async () => {
  const page = await browser.newPage({ viewport: { width: 1380, height: 900 }, reducedMotion: 'no-preference' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await library.getByRole('button', { name: /研究资料/, exact: false }).first().click()
    await library.getByRole('button', { name: '添加文件' }).click()
    const pending = library.getByRole('row', { name: /上传成功.md/ })
    await expect.poll(() => pending.getByRole('progressbar').getAttribute('value')).toBe('8192')
    expect(await pending.innerText()).toContain('上传中 50%')
    expect(await pending.getByRole('progressbar').evaluate(el => getComputedStyle(el).animationName)).toBe('none')
    await page.evaluate(() => window.finishImport('上传成功.md', '模拟复制失败'))
    await pending.getByRole('button', { name: '重试 上传成功.md' }).click()
    await page.evaluate(() => window.finishImport('上传成功.md'))
    await pending.getByRole('status').filter({ hasText: '上传完成' }).waitFor({ timeout: 2500 })
    expect(await pending.getByRole('progressbar').getAttribute('value')).toBe('16384')
    expect(await pending.getByRole('progressbar').evaluate(el => getComputedStyle(el).animationName)).toBe('knowledge-feedback-in')
    expect(await pending.getByRole('button', { name: '上传成功.md的更多操作' }).count()).toBe(1)
    expect(await pending.count()).toBe(1)
    const cancelled = library.getByRole('row', { name: /上传取消.pdf/ })
    await cancelled.getByRole('button', { name: '取消 上传取消.pdf' }).click()
    await expect.poll(() => cancelled.count()).toBe(0)
    expect(await page.evaluate(() => window.data.documents.find(file => file.name === '上传成功.md').folderId)).toBe('f')
  } finally { await page.close() }
})

it('reuses a manual search without moving the field or losing the format filter', async () => {
  const page = await browser.newPage({ viewport: { width: 1380, height: 900 } })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<div class="pI_x6G_centerCol" style="position:fixed;inset:10px 10px 10px 250px"></div>')
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    await library.getByRole('button', { name: '筛选', exact: true }).click()
    await library.getByRole('checkbox', { name: 'Markdown', exact: true }).check()
    await library.getByRole('button', { name: '完成' }).click()
    const field = library.getByRole('textbox', { name: '搜索文件' })
    const idle = await field.boundingBox()
    await field.fill('周报')
    expect(await field.boundingBox()).toEqual(idle)
    await field.press('Enter')
    await library.getByRole('button', { name: '清除搜索' }).click()
    expect(await field.inputValue()).toBe('')
    const recent = library.getByRole('group', { name: '最近搜索' })
    await field.press('ArrowDown')
    await recent.getByRole('button', { name: '周报' }).press('Enter')
    expect(await field.inputValue()).toBe('周报')
    await library.getByText('找到 1 个文件').waitFor()
    expect(await library.getByRole('button', { name: /消费行业周报.md/ }).count()).toBe(2)
    expect(await library.getByText('Markdown', { exact: true }).count()).toBe(1)
    await library.getByRole('button', { name: '清除搜索' }).click()
    await field.press('Escape')
    expect(await recent.count()).toBe(0)
  } finally { await page.close() }
})

it('switches the right knowledge pane to the shared memory settings and keeps the file search on return', async () => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } })
  page.setDefaultTimeout(2200)
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`
      <div class="pI_x6G_centerCol" style="position:fixed;inset:10px 360px 10px 10px"></div>
      <aside data-knowledge-panel-host style="position:fixed;inset:10px 10px 10px auto;width:340px"></aside>`)
    await page.addScriptTag({ content: bundle })
    const pane = page.getByRole('region', { name: '知识库资料' })
    const files = pane.getByRole('button', { name: '文件资料', exact: true })
    const memory = pane.getByRole('button', { name: '经验记忆', exact: true })
    await pane.getByRole('searchbox', { name: '搜索知识库文件' }).fill('写作')
    await memory.click({ timeout: 1600 })
    expect(await pane.getByRole('searchbox', { name: '搜索知识库文件' }).isVisible()).toBe(false)
    const toggle = pane.getByRole('switch', { name: /启用记忆/ })
    const switchShape = el => {
      const { width, height, appearance } = getComputedStyle(el)
      return { width, height, appearance, thumb: getComputedStyle(el, '::after').width }
    }
    expect(await toggle.evaluate(switchShape)).toEqual({ width: '34px', height: '20px', appearance: 'none', thumb: '14px' })
    await toggle.check()
    expect(await pane.getByText('记忆.md').isVisible()).toBe(true)
    await files.click()
    expect(await pane.getByRole('searchbox', { name: '搜索知识库文件' }).inputValue()).toBe('写作')
    expect(await pane.getByRole('button', { name: /研究写作规范.md/ }).first().isVisible()).toBe(true)
    await memory.click()
    await expect.poll(() => toggle.isChecked()).toBe(true)
    await pane.getByRole('button', { name: '打开完整知识库' }).click()
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const fullMemory = library.getByRole('region', { name: '经验记忆' })
    await fullMemory.waitFor()
    const fullToggle = library.getByRole('switch', { name: /启用记忆/ })
    expect(await fullToggle.isChecked()).toBe(true)
    expect(await fullToggle.evaluate(switchShape)).toEqual(await toggle.evaluate(switchShape))
    const contexts = [fullMemory, pane.getByRole('region', { name: '经验记忆' })]
    const normalHeights = []
    for (const context of contexts) {
      await context.getByRole('heading', { name: '记忆验收正文' }).waitFor()
      expect(await context.getByRole('button', { name: '预览与编辑' }).count()).toBe(0)
      expect(await context.getByRole('dialog').count()).toBe(0)
      const title = context.getByRole('heading', { name: '记忆.md' })
      expect(await title.evaluate(node => {
        const tabs = node.parentElement.querySelector('[role=tablist]')
        return tabs && tabs.getBoundingClientRect().left > node.getBoundingClientRect().right &&
          Math.abs(tabs.getBoundingClientRect().right - node.parentElement.getBoundingClientRect().right) < 1
      })).toBe(true)
      normalHeights.push((await context.getByRole('tabpanel').boundingBox()).height)
    }
    await page.setViewportSize({ width: 1700, height: 1300 })
    for (const [index, context] of contexts.entries()) {
      const preview = context.getByRole('tabpanel')
      await expect.poll(async () => (await preview.boundingBox()).height).toBeGreaterThan(normalHeights[index] + 450)
      expect(await preview.evaluate(node => {
        const region = node.closest('.knowledge-memory')
        return Math.abs(region.getBoundingClientRect().bottom - parseFloat(getComputedStyle(region).paddingBottom) - node.getBoundingClientRect().bottom)
      })).toBeLessThan(2)
    }
    await fullMemory.getByRole('tab', { name: '编辑', exact: true }).click()
    const editor = fullMemory.getByRole('textbox', { name: '记忆 Markdown 内容' })
    expect((await editor.boundingBox()).height).toBeGreaterThan(800)
    const markdown = '## 保存后直接预览\n\n' + Array.from({ length: 80 }, (_, index) => `记忆段落 ${index + 1}`).join('\n\n')
    await editor.fill(markdown)
    await page.setViewportSize({ width: 1100, height: 500 })
    expect(await editor.inputValue()).toBe(markdown)
    expect((await editor.boundingBox()).height).toBeGreaterThan(100)
    await fullMemory.getByRole('button', { name: '保存', exact: true }).click()
    await fullMemory.getByRole('heading', { name: '保存后直接预览' }).waitFor()
    const preview = fullMemory.getByRole('tabpanel')
    await preview.evaluate(node => { node.scrollTop = node.scrollHeight })
    expect(await preview.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
    expect(await preview.getByText('记忆段落 80', { exact: true }).evaluate(node =>
      node.getBoundingClientRect().bottom <= node.closest('[role=tabpanel]').getBoundingClientRect().bottom)).toBe(true)
    await fullMemory.getByRole('tab', { name: '编辑', exact: true }).click()
    await fullMemory.getByRole('textbox', { name: '记忆 Markdown 内容' }).fill('未保存草稿')
    await fullMemory.getByRole('button', { name: '取消', exact: true }).click()
    await fullMemory.getByRole('heading', { name: '保存后直接预览' }).waitFor()
    await files.click()
    await pane.getByRole('button', { name: '打开完整知识库' }).click()
    await library.getByRole('textbox', { name: '搜索文件' }).waitFor()
  } finally { await page.close() }
})

it.each(['light', 'dark'])('aligns folder counts and more actions while keeping long headings clear of the file controls in %s mode', async (theme) => {
  const name = '季度渠道库存与重点公司经营数据跟踪方案及历次研究会议材料'.repeat(4)
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent(`<body data-test-session-directory data-test-folder-name="${name}" ${theme === 'dark' ? 'data-ds-dark-theme' : ''}><div class="pI_x6G_centerCol"
      style="position:fixed;inset:10px 340px 10px 120px"></div></body>`)
    await page.addScriptTag({ content: bundle })
    const library = page.getByRole('region', { name: '知识库', exact: true })
    const nav = library.getByRole('navigation', { name: '知识库分类' })
    const folder = nav.locator('.knowledge-folder')
    const row = folder.getByRole('button').first()
    const label = row.locator('[data-odyssey-truncated-tooltip]')
    const number = folder.locator('small')
    const category = nav.getByRole('button', { name: /所有文件/ }).locator('small')
    const menu = folder.locator('.knowledge-folder-menu')
    const add = nav.getByRole('button', { name: '新建文件夹' })
    const tooltip = page.getByRole('tooltip')
    const center = async target => {
      const box = await target.boundingBox()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    await row.waitFor()
    expect(await library.getAttribute('data-dark')).toBe(String(theme === 'dark'))
    await add.click({ position: { x: 2, y: 2 } })
    const create = library.getByRole('dialog', { name: '新建文件夹' })
    await create.getByRole('button', { name: '取消' }).click()
    expect(await number.textContent()).toBe('2')
    expect(await menu.isVisible()).toBe(false)
    expect((await center(number)).x).toBe((await center(category)).x)
    await label.hover()
    await tooltip.waitFor()
    expect(await tooltip.textContent()).toBe(name)
    expect(await number.evaluate(el => getComputedStyle(el).opacity)).toBe('0')
    expect(await center(menu)).toEqual(await center(number))
    await menu.hover()
    expect(await center(menu.locator('svg'))).toEqual(await center(menu))
    expect(await menu.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
    await menu.click()
    expect(await library.getByRole('button', { name: '重命名文件夹' }).isVisible()).toBe(true)
    await page.keyboard.press('Escape')
    await row.click()
    const heading = library.getByRole('heading', { name })
    const filter = library.getByRole('button', { name: '筛选', exact: true })
    const search = library.getByRole('textbox', { name: '搜索文件' })
    const upload = library.getByRole('button', { name: '添加文件', exact: true })
    const separated = (left, right) => left.x + left.width <= right.x + 1 || left.y + left.height <= right.y + 1
    await page.mouse.move(0, 0)
    for (const width of [1460, 1280, 1060, 910, 800]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => library.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(width - 460)
      const layout = await Promise.all([heading, filter, search, upload].map(target => target.boundingBox()))
      const [titleBox, filterBox, searchBox, uploadBox] = layout
      expect(layout.every(box => box && box.width > 0), `at ${width}px`).toBe(true)
      expect(await heading.evaluate(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true)
      expect(separated(titleBox, filterBox) && separated(filterBox, searchBox) && separated(searchBox, uploadBox)).toBe(true)
      expect(uploadBox.x + uploadBox.width).toBeLessThanOrEqual(width - 340)
      expect((await center(number)).x).toBe((await center(category)).x)
      const pill = await number.locator('span').boundingBox()
      const hit = await add.boundingBox()
      const plus = await center(add.locator('path'))
      expect(hit.width).toBeGreaterThanOrEqual(24)
      expect(hit.height).toBe(hit.width)
      expect(hit.x + hit.width).toBe(pill.x + pill.width)
      expect(Math.abs(plus.x - (pill.x + pill.width / 2))).toBeLessThan(0.1)
      expect(await nav.locator(':scope > button > span').evaluateAll(labels =>
        labels.every(el => el.scrollWidth <= el.clientWidth)), `category labels fit at ${width}px`).toBe(true)
    }
    await heading.hover()
    expect(await tooltip.textContent()).toBe(name)
    expect(await number.evaluate(el => getComputedStyle(el).opacity)).toBe('1')
    expect(await menu.isVisible()).toBe(false)

    await page.evaluate(() => {
      window.applyKnowledgeAction({ id: 'inspect-folder', action: 'inspect' })
      window.applyKnowledgeAction({ id: 'filter-long-folder', action: 'filter',
        revision: window.knowledgeActionResult.result.revision, filter: { folderId: 'f', formats: ['markdown'] } })
    })
    const summary = library.locator('.knowledge-filter-summary')
    const folderTag = summary.getByText(name, { exact: true })
    await folderTag.waitFor()
    expect(await folderTag.evaluate(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true)
    expect(await summary.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await folderTag.hover()
    expect(await tooltip.textContent()).toBe(name)
    await summary.getByRole('button', { name: '撤销', exact: true }).click()
    await folderTag.waitFor({ state: 'detached' })
    expect(await heading.isVisible()).toBe(true)
    expect(await upload.isVisible()).toBe(true)
  } finally { await page.close() }
})

it.each([260, 360, 540])('aligns knowledge panel placeholders with file and shared directory rows at %ipx', async width => {
  const page = await browser.newPage({ viewport: { width: 960, height: 700 }, reducedMotion: 'reduce' })
  try {
    await page.setContent(`<aside data-knowledge-panel-host style="width:${width}px;height:500px"></aside>`)
    await page.evaluate(() => {
      window.panelLocalPending = new Promise(resolve => { window.finishLocalPanel = resolve })
      window.panelSharedPending = new Promise(resolve => { window.finishSharedPanel = resolve })
    })
    await page.addScriptTag({ content: bundle })
    const panel = page.getByRole('region', { name: '知识库资料' })
    const list = panel.locator('.knowledge-panel-rows')
    const measure = async (row, directory, loading) => row.evaluate((el, { directory, loading }) => {
      const list = el.closest('.knowledge-panel-rows'), box = el.getBoundingClientRect()
      const part = selector => el.querySelector(selector).getBoundingClientRect()
      const icon = part(directory ? '.knowledge-icon' : '.knowledge-file-icon')
      const name = part(loading ? '.knowledge-placeholder-name' : directory ? ':scope > span' : '.knowledge-panel-name span')
      const end = part(directory ? ':scope > .knowledge-icon:last-child' : '.knowledge-panel-action')
      return {
        width: box.width, height: box.height, iconX: icon.left - box.left, iconY: icon.top - box.top, iconWidth: icon.width, iconHeight: icon.height,
        nameX: name.left - box.left, nameY: name.top - box.top,
        metadataY: directory ? null : part('.knowledge-panel-name small').top - box.top,
        endInset: box.right - end.right, overflow: list.scrollWidth - list.clientWidth
      }
    }, { directory, loading })
    for (const directory of [false, true]) {
      if (directory) {
        await panel.locator('.knowledge-panel-location-label').click()
        await panel.getByRole('button', { name: '他人共享', exact: true }).click()
      }
      const placeholders = list.getByRole('status', { name: '正在加载文件…' })
      const placeholder = await measure(placeholders.locator('.knowledge-panel-placeholder').first(), directory, true)
      expect(placeholder.overflow).toBe(0)
      await page.evaluate(directory => {
        if (directory) window.finishSharedPanel([{ id: 'received', name: '资料.pdf', received: { owner: '同事', category: '研究' } }])
        else window.finishLocalPanel(structuredClone(window.data))
      }, directory)
      const ready = list.locator(directory ? 'button.knowledge-panel-directory' : '.knowledge-panel-row[data-knowledge-file-id]').first()
      await ready.waitFor()
      expect(await measure(ready, directory, false)).toEqual(placeholder)
      expect(await placeholders.count()).toBe(0)
    }
  } finally { await page.close() }
})

it('sizes pending knowledge panel rows and discards outdated shared results after switching directories', async () => {
  const page = await browser.newPage({ viewport: { width: 960, height: 700 }, reducedMotion: 'reduce' })
  try {
    await page.route('https://knowledge.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://knowledge.test/')
    await page.setContent('<aside data-knowledge-panel-host style="width:340px;height:560px"></aside>')
    await page.evaluate(() => {
      window.panelLocalPending = new Promise(resolve => { window.finishLocalPanel = resolve })
      window.panelSharedPending = new Promise(resolve => { window.finishSharedPanel = resolve })
    })
    await page.addScriptTag({ content: bundle })
    const panel = page.getByRole('region', { name: '知识库资料' })
    const rows = panel.locator('.knowledge-panel-rows')
    const pending = rows.getByRole('status', { name: '正在加载文件…' })
    await pending.waitFor({ timeout: 1200 })
    expect(await rows.getAttribute('aria-busy')).toBe('true')
    const row = pending.locator('.knowledge-panel-placeholder').first()
    const bounds = await row.boundingBox()
    expect(bounds.height).toBeGreaterThanOrEqual(52)
    expect(bounds.width).toBeGreaterThan(200)
    expect(await pending.locator('button,[tabindex]').count()).toBe(0)
    expect(await rows.getByText('暂无符合条件的文件。').count()).toBe(0)

    await page.evaluate(() => {
      window.finishLocalPanel(structuredClone(window.data))
      delete window.panelLocalPending
    })
    await rows.locator('[data-knowledge-file-id]').first().waitFor()
    const choose = async name => {
      await panel.locator('.knowledge-panel-location-label').click()
      await panel.getByRole('button', { name, exact: true }).click()
    }
    await choose('他人共享')
    await pending.waitFor()
    expect(await rows.locator('[data-knowledge-file-id]').count()).toBe(0)
    await choose('所有文件')
    await rows.locator('[data-knowledge-file-id]').first().waitFor()
    await page.evaluate(() => {
      window.finishSharedPanel([])
      delete window.panelSharedPending
      window.sharedCatalogError = '目录暂时不可用'
    })
    await choose('他人共享')
    await panel.getByRole('alert').waitFor()
    expect(await pending.count()).toBe(0)
    expect(await rows.locator('[data-knowledge-file-id]').count()).toBe(0)
    await page.evaluate(() => {
      delete window.sharedCatalogError
      window.panelSharedPending = new Promise(resolve => { window.finishSharedPanel = resolve })
    })
    await panel.getByRole('button', { name: '重试' }).click()
    await pending.waitFor()
    await page.evaluate(() => window.finishSharedPanel([]))
    await rows.getByText('暂无符合条件的文件。').waitFor()
    expect(await pending.count()).toBe(0)
    expect(await rows.getAttribute('aria-busy')).toBe('false')
  } finally { await page.close() }
})
