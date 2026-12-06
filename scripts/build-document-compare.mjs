import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('..', import.meta.url))
const source = join(root, 'src/preload/app-factory/document-compare')
const destination = resolve(process.argv[2] ?? join(root, 'output/document-compare/index.html'))
const cMapsPath = join(dirname(require.resolve('pdfjs-dist/package.json')), 'cmaps')

const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: [join(source, 'view.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  minify: true,
  target: 'es2022',
  plugins: [{
    name: 'embedded-pdf-cmaps',
    setup(builder) {
      builder.onResolve({ filter: /^document-compare-pdf-cmaps$/ }, () => ({ path: 'cmaps', namespace: 'pdf-assets' }))
      builder.onLoad({ filter: /^cmaps$/, namespace: 'pdf-assets' }, async () => {
        const names = (await readdir(cMapsPath)).filter(name => name.endsWith('.bcmap'))
        const entries = await Promise.all(names.map(async name => [
          name.slice(0, -6), (await readFile(join(cMapsPath, name))).toString('base64')
        ]))
        return { contents: JSON.stringify(Object.fromEntries(entries)), loader: 'json' }
      })
    }
  }]
})
const [template, native, segmented, styles] = await Promise.all([
  readFile(join(source, 'index.html'), 'utf8'),
  readFile(join(source, '../native-ui.css'), 'utf8'),
  readFile(join(source, '../../segmented-tabs.css'), 'utf8'),
  readFile(join(source, 'view.css'), 'utf8')
])
const script = outputFiles[0].text.replaceAll(/<\/script/giu, '<\\/script')
const html = template
  .replace('<!-- COMPARE_STYLE -->', () => `<style>${native}\n${segmented}\n${styles}</style>`)
  .replace('<!-- COMPARE_SCRIPT -->', () => `<script>${script}</script>`)
await mkdir(dirname(destination), { recursive: true })
await writeFile(destination, html)
console.log(destination)
