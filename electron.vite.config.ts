import { officePages } from './packages/digital-efund/tools/bundle.mjs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { renderTroy } from './scripts/build-odyssey-troy.mjs'
import {buildSync} from 'esbuild'
import {readFileSync} from 'node:fs'
import { renderDocumentCompare } from './scripts/build-document-compare.mjs'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { wrapSandboxPreload } from './scripts/lib/sandbox-preload.mjs'
import { preloadCustomElementsPlugin } from './scripts/lib/preload-custom-elements.mjs'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin(), {
      name: 'siren-reader-process',
      generateBundle() {
        const result = buildSync({entryPoints:['src/main/state/siren-reader-process.ts'],
          platform:'node', target:'node22', external:['onnxruntime-node'], bundle:true, format:'cjs', write:false})
        this.emitFile({type:'asset',fileName:'siren-reader-process.cjs',source:result.outputFiles[0]!.text})
      }
    }, {
      name: 'app-factory-offline-apps',
      async generateBundle() {
        const office = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
        this.emitFile({ type: 'asset', fileName: 'digital-efund.html', source: office.html })
        this.emitFile({ type: 'asset', fileName: 'digital-efund-conversation.html', source: office.conversation })
        // Keep the real Research renderers isolated from both the map and the main preload.
        const { renderTheaterBoard, boardPreload } = await import(pathToFileURL(resolve('scripts/build-theater-board.mjs')).href)
        this.emitFile({ type: 'asset', fileName: 'digital-efund-board.html', source: await renderTheaterBoard() })
        this.emitFile({ type: 'asset', fileName: 'digital-efund-board-preload.cjs', source: boardPreload })
        // Keep the silent tours out of the preload parsed by every desktop window.
        for (const theme of ['light', 'dark']) {
          const fileName = 'town-' + theme + '.webm'
          this.emitFile({ type: 'asset', fileName, source: readFileSync(new URL('./src/preload/post-update-intro-assets/' + fileName, import.meta.url)) })
        }
        this.emitFile({ type: 'asset', fileName: 'odyssey-troy.html', source: renderTroy() })
        this.emitFile({ type: 'asset', fileName: 'document-compare.html', source: await renderDocumentCompare() })
        for (const side of ['old', 'new']) {
          this.emitFile({ type: 'asset', fileName: 'document-compare-guide-' + side + '.pdf',
            source: readFileSync(new URL('./src/preload/app-factory/document-compare/sample-' + side + '.pdf', import.meta.url)) })
        }
      }
    }]
  },
  preload: {
    // Hooks, the renderer, collaborative constructors and sync plugin keys
    // must stay shared when reused dependencies resolve through another physical checkout.
    // CellSelection registers globally in Selection; two table modules crash at load.
    resolve: { dedupe: ['react', 'react-dom', 'yjs', 'y-prosemirror', 'prosemirror-tables', '@blocknote/core', '@blocknote/react', '@blocknote/mantine'] },
    plugins: [{
      name: 'quick-command-preload',
      generateBundle() {
        const result = buildSync({entryPoints:['src/preload/quick-command.cjs'], external:['electron'],
          platform:'browser', bundle:true, format:'cjs', write:false})
        this.emitFile({type:'asset', fileName:'quick-command.cjs', source:result.outputFiles[0]!.text})
      }
    },{name:'browser-find-preload',generateBundle(){this.emitFile({type:'asset',fileName:'browser-find.cjs',source:readFileSync(new URL('./src/preload/browser/find-preload.cjs',import.meta.url),'utf8')});this.emitFile({type:'asset',fileName:'browser-menu.cjs',source:readFileSync(new URL('./src/preload/browser/menu-preload.cjs',import.meta.url),'utf8')});this.emitFile({type:'asset',fileName:'browser-region.cjs',source:readFileSync(new URL('./src/preload/browser/region-preload.cjs',import.meta.url),'utf8')})}},preloadCustomElementsPlugin(),
      { name: 'sandbox-dom-ready', renderChunk: (code, chunk) => ({
        code: wrapSandboxPreload(code, [...chunk.imports, ...chunk.dynamicImports]), map: null
      }) }],
    ssr: { noExternal: true, resolve: { conditions: ['browser'] } },
    define: { 'process.env.NODE_ENV': '"production"' },
    // The sandbox keeps the entire preload source alive alongside the map.
    // Remove formatting at build time without renaming bridge functions
    // or rewriting their bodies (several run in a separate document).
    esbuild: { minifyWhitespace: true, minifyIdentifiers: false, minifySyntax: false, legalComments: 'eof' },
    // Browser editor dependencies must be included: sandboxed Electron preloads
    // cannot require React/BlockNote from node_modules at runtime.
    build: {
      minify: 'esbuild',
      externalizeDeps: false,
      rollupOptions: {
        external: ['electron'],
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          inlineDynamicImports: true
        }
      }
    }
  }
})
