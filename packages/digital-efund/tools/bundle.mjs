import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// The scene and desktop conversation panel are separate sandbox documents.
// Only the first entry point includes Three.js, textures or character meshes.
export async function officePages(root, threeLicense, includePanel = true) {
  const read = (name) => readFile(join(root, name), 'utf8')
  const [document, shared, css, notice, license] = await Promise.all([
    read('index.html'),
    read('src/compose.css'),
    read('src/office.css'),
    read('assets/LICENSE-Cinderwatch.txt'),
    readFile(threeLicense, 'utf8'),
  ])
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
      loader: { '.png': 'dataurl', '.svg': 'text', '.webp': 'dataurl', '.css': 'text' },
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
  const html = page(css)
    .replace(tag, () => '<script>' + scene + '</script>')
    .replace('</body>', () => '<!--\n' + license + '\n' + notice + '\n-->\n</body>')
  if (html.includes('./src/') || !html.includes('<script>')) throw Error('未能内联全部入口')
  const thread = `<section id="thread" hidden>
  <section id="panel" aria-label="主智能体对话"></section>
  <form id="direct" class="composer" autocomplete="off" hidden>
    <textarea id="direct-text" aria-label="输入消息或协作任务" rows="1" maxlength="7600" enterkeyhint="send"></textarea>
    <span id="direct-target" class="clip"></span>
    <button type="button" class="send" aria-label="预览消息" disabled></button>
  </form>
</section>`
  const sideCss = includePanel ? await read('src/conversation.css') : ''
  const conversation = panel
    ? page(sideCss)
        .replace(
          /<body>[\s\S]*?(<aside id="meeting"[\s\S]*?<\/aside>)[\s\S]*?<\/main>/,
          (_match, meeting) => '<body class="conversation"><main>' + meeting + thread + '</main>',
        )
        .replace(tag, () => '<script>' + panel + '</script>')
    : ''
  if (panel && (!conversation.includes('class="conversation"') || conversation.includes('id="account"')))
    throw Error('客户端会议面板模板无效')
  return { html, conversation }
}
