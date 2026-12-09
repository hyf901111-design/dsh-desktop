import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('..', import.meta.url))
const source = join(root, 'src/preload/app-factory/document-compare')
const pdfRoot = dirname(require.resolve('pdfjs-dist/package.json'))
const pdfAssets = {
  cmaps: { directory: join(pdfRoot, 'cmaps'), extension: '.bcmap', keepExtension: false },
  fonts: { directory: join(pdfRoot, 'standard_fonts'), extension: /\.(pfb|ttf)$/, keepExtension: true }
}
const iconFiles = {
  file: 'browser/assets/file.svg',
  folder: 'browser/assets/folder.svg',
  close: 'browser/assets/close.svg',
  export: 'browser/assets/external.svg',
  search: 'browser/assets/search.svg',
  down: 'browser/assets/chevron.svg',
  sun: 'explore-assets/sun.svg',
  moon: 'explore-assets/moon.svg'
}

async function clientIcon([name, file]) {
  const svg = await readFile(join(root, 'src/preload', file), 'utf8')
  const viewBox = svg.match(/viewBox="[^"]+"/)[0]
  const content = svg.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '')
    .replace(/ id="[^"]*"/g, '').replaceAll('#AAAAAA', 'currentColor')
  return `<symbol id="compare-icon-${name}" ${viewBox}>${content}</symbol>`
}

export async function renderDocumentCompare() {
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: [join(source, 'view.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'es2022',
    plugins: [{
      name: 'embedded-document-compare-pdf-assets',
      setup(builder) {
        builder.onResolve({ filter: /^document-compare-pdf-(cmaps|fonts|samples)$/ }, args => ({
          path: args.path.split('-').at(-1), namespace: 'pdf-assets'
        }))
        builder.onLoad({ filter: /^(cmaps|fonts|samples)$/, namespace: 'pdf-assets' }, async ({ path }) => {
          if (path === 'samples') {
            const [left, right] = await Promise.all(['sample-old.pdf', 'sample-new.pdf'].map(async name =>
              (await readFile(join(source, name))).toString('base64')
            ))
            return { contents: JSON.stringify({ left, right }), loader: 'json' }
          }
          const { directory, extension, keepExtension } = pdfAssets[path]
          const names = (await readdir(directory)).filter(name =>
            typeof extension === 'string' ? name.endsWith(extension) : extension.test(name)
          )
          const entries = await Promise.all(names.map(async name => [
            keepExtension ? name : name.slice(0, name.lastIndexOf('.')),
            (await readFile(join(directory, name))).toString('base64')
          ]))
          return { contents: JSON.stringify(Object.fromEntries(entries)), loader: 'json' }
        })
      }
    }]
  })
  const [template, native, segmented, styles, exportToolbar, icons] = await Promise.all([
    readFile(join(source, 'index.html'), 'utf8'),
    readFile(join(source, '../native-ui.css'), 'utf8'),
    readFile(join(source, '../../segmented-tabs.css'), 'utf8'),
    readFile(join(source, 'view.css'), 'utf8'),
    readFile(join(source, 'export-toolbar.css'), 'utf8'),
    Promise.all(Object.entries(iconFiles).map(clientIcon))
  ])
  const script = outputFiles[0].text.replaceAll(/<\/script/giu, '<\\/script')
  return template
    .replace('<!-- COMPARE_CLIENT_ICONS -->', () => icons.join('\n'))
    .replace('<!-- COMPARE_STYLE -->', () => `<style>${native}\n${segmented}\n${styles}</style>\n<style id="document-compare-export-toolbar">${exportToolbar}</style>`)
    .replace('<!-- COMPARE_SCRIPT -->', () => `<script>${script}</script>`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destination = resolve(process.argv[2] ?? join(root, 'output/document-compare/index.html'))
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, await renderDocumentCompare())
  console.log(destination)
}
