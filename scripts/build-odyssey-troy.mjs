import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../packages/odyssey-troy/', import.meta.url))
const read = name => readFileSync(join(root, name), 'utf8')
const encode = name => readFileSync(join(root, name)).toString('base64')

// The sandbox cannot import modules. Preserve the exact namespace and ordering
// of the offline build, including aliases in the pinned Three.js export list.
function classicThree() {
  const source = read('vendor/three.module.min.js')
  const start = source.lastIndexOf('export{')
  if (start < 0 || source.slice(source.lastIndexOf('}') + 1).trim() !== ';')
    throw Error('Three.js export format changed')
  const exports = source.slice(start + 7, source.lastIndexOf('}')).split(',').map(item => {
    const [local, name = local] = item.trim().split(' as ')
    return name + ':' + local
  })
  return 'var THREE=(function(){' + source.slice(0, start) + '\nreturn {' + exports.join(',') + '};})();'
}

export function renderTroy() {
  const three = classicThree()
  const sources = readdirSync(join(root, 'src')).filter(file => file.endsWith('.js')).sort()
  const game = "(function(){\n'use strict';\n" + sources.map(file => read('src/' + file)).join('\n') + '\n})();'
  if (/<\/script/i.test(three + game)) throw Error('Unsafe closing script tag in Troy')
  const licenses = readdirSync(join(root, 'vendor')).filter(file => file.startsWith('LICENSE')).sort()
  const assets = {
    '/*__THREE__*/': three,
    '/*__GAME__*/': game,
    __FONT__: encode('vendor/pixel.woff2'),
    __CSS__: read('src/screen.css'),
    __NOTICE__: licenses.map(file => read('vendor/' + file)).join('\n')
  }
  for (const [slot, id] of assets.__CSS__.matchAll(/__STAGE_(\d+)__/g)) assets[slot] = encode('art/stage-' + id + '.jpg')
  let html = read('src/shell.html')
  for (const [slot, content] of Object.entries(assets)) {
    if (!html.includes(slot)) throw Error('Missing Troy asset slot ' + slot)
    html = html.replace(slot, () => content)
  }
  return html
}
