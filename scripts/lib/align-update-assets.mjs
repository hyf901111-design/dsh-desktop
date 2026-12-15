import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { lstat, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import ts from 'typescript'

// SquashFS uses 128 KiB blocks. Eight blocks make one independently compressed
// NSIS LZMA2 chunk. Keep large inline assets at a stable byte offset so a small
// edit above them doesn't shift every subsequent block. Preloads remain single
// sandboxed scripts. Only insert spaces before complete statements (never inside
// strings/templates), before code signing and before calculating any hashes.
const block = 128 * 1024
const bundles = [
  'out/main/index.js',
  'out/preload/index.cjs',
  'node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js'
]

export function alignUpdateAssets(source) {
  if (source.length < block) return source
  const file = ts.createSourceFile('bundle.js', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS)
  if (file.parseDiagnostics.length) throw Error('Invalid JavaScript in unpacked update payload')
  const parts = []
  let previous = 0, bytes = 0
  function visit(node) {
    if (node.end - node.pos < block) return
    if (ts.isVariableStatement(node) && node.declarationList.declarations.some(decl =>
      decl.initializer && ts.isStringLiteral(decl.initializer) && decl.initializer.text.length >= block)) {
      const start = node.getStart(file)
      const line = source.lastIndexOf('\n', start - 1) + 1
      if (!/^[ \t]*$/.test(source.slice(line, start)) || line - previous < 1024 * 1024) return
      const prefix = source.slice(previous, line)
      bytes += Buffer.byteLength(prefix)
      const padding = (block - bytes % block) % block
      const spaces = ' '.repeat(padding)
      parts.push(prefix, spaces)
      bytes += padding
      // Exclude existing padding from the distance to the next anchor.
      previous = source.startsWith(spaces, line) ? line + padding : line
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return parts.join('') + source.slice(previous)
}

export async function prepareAlignedBundles(runtimeRoot) {
  const root = await realpath(runtimeRoot)
  for (const relative of bundles) {
    const file = path.join(runtimeRoot, relative)
    // Older layouts may omit a bundle. Never modify a symlink or a
    // hard-linked source dependency in the developer's checkout.
    const stat = await lstat(file).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (!stat?.isFile() || await realpath(file) !== path.join(root, relative)) continue
    const original = await readFile(file, 'utf8')
    const aligned = alignUpdateAssets(original)
    if (original === aligned) continue
    const temp = file + '.' + randomUUID()
    try {
      await writeFile(temp, aligned, { flag: 'wx', mode: stat.mode })
      await rename(temp, file)
    } finally {
      await rm(temp, { force: true })
    }
  }
}
