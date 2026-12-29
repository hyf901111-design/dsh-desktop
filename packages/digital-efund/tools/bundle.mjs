import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

// The scene and desktop conversation panel are separate sandbox documents.
// Both use the same local character renderer for transparent animated faces.
export async function officePages(root, threeLicense, includePanel = true) {
  const read = (name) => readFile(join(root, name), 'utf8')
  const [document, shared, css, notice, license] = await Promise.all([
    read('index.html'),
    read('src/compose.css'),
    read('src/office.css'),
    read('assets/LICENSE-Cinderwatch.txt'),
    readFile(threeLicense, 'utf8'),
  ])
  // Keep a portable HTML file for standalone use. The installed client can
  // peel off this inert manifest and share the binary assets across visits.
  const media = {}
  const sceneMedia = {
    name: 'town-media',
    setup(build) {
      build.onLoad({ filter: /\.(webp|png|webm)$/ }, async ({ path }) => {
        const key = relative(root, path).replaceAll('\\', '/')
        const ext = path.split('.').pop()
        const type = ext === 'webm' ? 'video/webm' : 'image/' + ext
        media[key] = 'data:' + type + ';base64,' + await readFile(path, 'base64')
        return { contents: 'export default __townMedia[' + JSON.stringify(key) + ']', loader: 'js' }
      })
    },
  }
  const compile = async (name) => {
    const {
      outputFiles: [bundle],
    } = await build({
      absWorkingDir: root,
      entryPoints: ['src/' + name + '.ts'],
      bundle: true,
      minify: true,
      format: 'iife',
      target: ['chrome110', 'safari16.4'],
      legalComments: 'none',
      write: false,
      plugins: name === 'main' ? [sceneMedia] : [],
      loader: { '.webm': 'dataurl', '.png': 'dataurl', '.svg': 'text', '.webp': 'dataurl', '.css': 'text' },
    })
    return bundle.text.replace(/[ \t]+$/gm, '').replaceAll(/<\/script/gi, '<\\/script')
  }
  const template = document.replace(
    '<link rel="stylesheet" href="./src/compose.css">',
    () => '<style>' + shared + '</style>',
  )
  const page = (styles) =>
    template.replace('<link rel="stylesheet" href="./src/office.css">', () => '<style>' + styles + '</style>')
  const tag = '<script type="module" src="./src/main.ts"></script>'
  const [scene, panel] = await Promise.all([compile('main'), includePanel ? compile('side') : null])
  const manifest = JSON.stringify(media, Object.keys(media).sort())
  const html = page(css)
    .replace(tag, () => '<script type="application/json" id="town-media">' + manifest + '</script>' +
      '<script>{const run=(__townMedia)=>{' + scene + '\n};' +
      'const files=document.getElementById("town-media");' +
      'if(files)run(JSON.parse(files.textContent));else window.digitalOffice.media.then(run)}</script>')
    .replace('</body>', () => '<!--\n' + license + '\n' + notice + '\n-->\n</body>')
  if (html.includes('./src/') || !html.includes('<script>')) throw Error('未能内联全部入口')
  const transcript = `<body class="conversation"><main>
    <div id="room-feed" role="log" tabindex="0" aria-label="聊天记录" aria-live="polite" aria-relevant="additions text"></div>
    <div id="empty" hidden>
      <div class="team-faces" aria-hidden="true"></div>
      <strong></strong>
      <span></span>
    </div>
  </main>`
  const sideCss = includePanel ? await read('src/conversation.css') : ''
  const conversation = panel
    ? page(sideCss)
        .replace(/<body>[\s\S]*?<\/main>/, () => transcript)
        .replace(tag, () => '<script>' + panel + '</script>')
    : ''
  if (panel && (!conversation.includes('class="conversation"') || conversation.includes('id="account"')))
    throw Error('客户端聊天记录模板无效')
  return { html, conversation }
}
