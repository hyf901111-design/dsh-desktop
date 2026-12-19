import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { inflateRawSync } from 'node:zlib'
import { deltaDeflate, usesDeltaDeflate } from './mac-update-layout.mjs'
import { prepareUpdateZip, verifyZipTimestamps } from './normalize-zip-timestamps.mjs'

// Fingerprint the actual stream, including flush boundaries. Node builds with
// the same major version can use different zlib implementations.
const baseline = 'aaf7cbe0f931a9fd96ba55cd121094092d9d7441ed5063942ef93709e4feb6d1'
const self = fileURLToPath(import.meta.url)
const exec = promisify(execFile)

function compressionFingerprint() {
  const fixture = Array.from({ length: 12000 }, (_, i) =>
    'const key' + i + ' = load("asset' + (i % 137) + '", ' + (i % 257) + ')\n'
  ).join('')
  return createHash('sha256').update(deltaDeflate(Buffer.from(fixture))).digest('hex')
}

async function verifyMember(member, read) {
  if (!usesDeltaDeflate(member)) return
  const packed = await read(member.offset + member.localLength, member.compressed)
  const raw = inflateRawSync(packed, { maxOutputLength: member.size })
  if (raw.length !== member.size || !deltaDeflate(raw).equals(packed)) {
    throw Error('Noncanonical macOS ZIP compression in ' + member.name + '. Prepare both ZIPs again.')
  }
}

// Keep the release toolchain independent of npm's PATH and the bundled app runtime.
export async function runMacZipTask(action, filename, previous) {
  if (!['prepare', 'verify'].includes(action)) throw Error('Invalid macOS ZIP operation.')
  const explicit = process.env.SHERLOCK_MAC_ZIP_NODE
  const candidates = explicit ? [explicit] : [
    process.execPath, '/opt/homebrew/opt/node@22/bin/node', '/usr/local/opt/node@22/bin/node'
  ]
  for (const node of new Set(candidates)) {
    if (!path.isAbsolute(node) || !existsSync(node)) continue
    try {
      const { stdout } = await exec(node, [self, 'probe'], { timeout: 10000 })
      if (stdout.trim() !== baseline) continue
    } catch {
      continue
    }
    const { stdout, stderr } = await exec(node, [self, action, filename, ...(previous ? [previous] : [])])
    console.error(stderr.trim())
    return action === 'prepare' ? JSON.parse(stdout) : undefined
  }
  throw Error('Incompatible macOS ZIP encoder. Set SHERLOCK_MAC_ZIP_NODE to a compatible absolute Node path (reference Node 22.23.2, zlib 1.2.12).')
}

if (path.resolve(process.argv[1] ?? '') === self) {
  const [, , action, filename, previous] = process.argv
  const fingerprint = compressionFingerprint()
  if (action === 'probe') {
    console.log(fingerprint)
  } else {
    if (fingerprint !== baseline) throw Error('Incompatible macOS ZIP compression fingerprint.')
    if (action === 'prepare') {
      const { buildBlockMap } = createRequire(import.meta.url)('app-builder-lib/out/targets/blockmap/blockmap')
      await prepareUpdateZip(filename, previous)
      // Gzip the final blockmap in the same runtime so its bytes are reproducible too.
      const { size, sha512 } = await buildBlockMap(filename, 'gzip', filename + '.blockmap')
      console.log(JSON.stringify({ size, sha512 }))
    } else if (action === 'verify') {
      await verifyZipTimestamps(filename, verifyMember)
    } else {
      throw Error('Invalid macOS ZIP operation.')
    }
    console.error('macOS ZIP', action, path.basename(filename), process.execPath, process.version, 'zlib', process.versions.zlib, fingerprint)
  }
}
