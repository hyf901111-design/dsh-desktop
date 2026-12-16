import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'
import tar from 'tar-stream'

// This runs before signing. Read the editor's own source selection, never
// extract an old archive into the checkout or use it as a list of inputs.
async function members(archive) {
  const input = tar.extract()
  const entries = new Map()
  const done = new Promise((accept, reject) => {
    input.once('finish', accept)
    input.once('error', reject)
    input.on('entry', ({ name, type, mode }, stream, next) => {
      buffer(stream).then(data => {
        if (!['file', 'directory'].includes(type) || entries.has(name)) throw Error('Unsupported source entry: ' + name)
        // bsdtar emits AppleDouble companions for Finder metadata.
        if (!(basename(name).startsWith('._') && data.length >= 26 && data.readUInt32BE() === 0x00051607)) {
          entries.set(name, { name, type, mode, data })
        }
        next()
      }).catch(reject)
    })
  })
  input.end(gunzipSync(archive, { maxOutputLength: 128 * 1024 * 1024 }))
  await done
  if (!entries.size) throw Error('Empty editor source archive')
  return entries
}

export async function stableSource(current, previous) {
  const entries = await members(current)
  // Preserve the old gzip stream across the transition, but only if every
  // source path, type, permission and byte still matches the freshly built one.
  if (previous) {
    const old = await members(previous).catch(() => null)
    if (old?.size === entries.size && [...entries.values()].every(({ name, type, mode, data }) => {
      const entry = old.get(name)
      return entry?.type === type && entry.mode === mode && entry.data.equals(data)
    })) return previous
  }
  const output = tar.pack()
  const bytes = buffer(output)
  for (const name of [...entries.keys()].sort()) {
    const { data, ...header } = entries.get(name)
    output.entry({ ...header, mtime: new Date(0), uid: 0, gid: 0 }, data)
  }
  output.finalize()
  return gzipSync(await bytes)
}

if (process.platform === 'darwin' && resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const source = 'out/presentation-editor/source/editor.tgz'
  const base = 'dist-release/sherlock-mac-' + process.arch + '.zip'
  let previous
  if (existsSync(base)) {
    try {
      previous = execFileSync('/usr/bin/unzip', ['-p', base, 'EWork Odyssey.app/Contents/Resources/app/' + source],
        { maxBuffer: 64 * 1024 * 1024 })
    } catch {
      console.warn('No usable prior macOS editor archive. Building portable source.')
    }
  }
  writeFileSync(source, await stableSource(readFileSync(source), previous))
}
