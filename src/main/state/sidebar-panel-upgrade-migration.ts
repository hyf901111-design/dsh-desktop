import { access, copyFile, link, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ResearchCanvasStorage, SIDEBAR_PANEL_MAX_LENGTH, SIDEBAR_PANEL_PREFIX } from './research-canvas-storage'

const originMetadataPrefix = 'META:http://127.0.0.1:'
const loopbackPort = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

// Chromium stores the origin's last write in field 1 of its metadata protobuf.
function lastOriginWrite(metadata: Buffer): bigint {
  if (metadata[0] !== 8) return 0n
  let timestamp = 0n
  for (let index = 1; index < metadata.length && index <= 10; index++) {
    const part = metadata.readUInt8(index)
    timestamp |= BigInt(part & 127) << BigInt(7 * (index - 1))
    if (part < 128) return timestamp
  }
  return 0n
}

function savedSidebarPanel(encoded: Buffer): string | undefined {
  if (encoded.length > SIDEBAR_PANEL_MAX_LENGTH * 2 + 1) return
  const format = encoded[0]
  if (format !== 1 && (format !== 0 || encoded.length % 2 !== 1)) return
  const value = encoded.toString(format === 1 ? 'latin1' : 'utf16le', 1)
  if (value.length > SIDEBAR_PANEL_MAX_LENGTH) return
  try {
    const record = JSON.parse(value)
    if (record && typeof record.panelOpen === 'boolean' && Number.isFinite(record.width) &&
        Number.isSafeInteger(record.nextTerminal) && record.nextTerminal > 0 &&
        (typeof record.activePane === 'string' || record.activePane === null) &&
        Array.isArray(record.expanded) && record.expanded.every((item: unknown) => typeof item === 'string') &&
        ['leaf', 'split'].includes(record.splits?.kind)) return value
  } catch { /* Skip invalid records and keep looking in older origins. */ }
}

/** Import only the desktop sidebar's own keys before the first renderer reads them. */
export async function migrateLegacySidebarPanels(userData: string, target: ResearchCanvasStorage): Promise<number> {
  const done = join(userData, 'sidebar-panel-upgrade-v1')
  const directory = join(userData, 'Local Storage', 'leveldb')
  if (await exists(done) || !await exists(join(directory, 'CURRENT'))) return 0

  const snapshot = await mkdtemp(join(userData, '.sidebar-panel-upgrade-'))
  try {
    for (const file of await readdir(directory)) {
      const source = join(directory, file)
      const destination = join(snapshot, file)
      if (/^\d+\.(?:ldb|sst)$/.test(file)) {
        // LevelDB table files are immutable. Copy mutable logs and manifest below.
        try { await link(source, destination) } catch { await copyFile(source, destination) }
      } else if (file === 'CURRENT' || /^MANIFEST-\d+$/.test(file) || /^\d+\.log$/.test(file)) {
        await copyFile(source, destination)
      }
    }

    const { ClassicLevel } = await import('classic-level')
    const db = new ClassicLevel<Buffer, Buffer>(snapshot, {
      keyEncoding: 'buffer', valueEncoding: 'buffer', createIfMissing: false
    })
    let imported = 0
    try {
      await db.open()
      const version = await db.get(Buffer.from('VERSION'))
      if (version?.toString() !== '1') return 0

      const origins: Array<{ origin: string; modified: bigint }> = []
      for await (const [key, metadata] of db.iterator({
        gte: Buffer.from(originMetadataPrefix), lt: Buffer.from(originMetadataPrefix + '~'), fillCache: false
      })) {
        const origin = key.toString().slice('META:'.length)
        const port = loopbackPort.exec(origin)?.[1]
        if (port && Number(port) <= 65535) origins.push({ origin, modified: lastOriginWrite(metadata) })
      }
      origins.sort((a, b) => a.modified > b.modified ? -1 : a.modified < b.modified ? 1 : 0)

      for (const { origin } of origins) {
        const prefix = Buffer.from(`_${origin}\0\x01${SIDEBAR_PANEL_PREFIX}`)
        const end = Buffer.from(prefix)
        const last = end.length - 1
        end.writeUInt8(end.readUInt8(last) + 1, last)
        for await (const [key, encoded] of db.iterator({ gte: prefix, lt: end, fillCache: false })) {
          const sessionId = key.toString('utf8', prefix.length)
          if (!/^[a-zA-Z0-9:_-]{1,256}$/.test(sessionId)) continue
          const targetKey = SIDEBAR_PANEL_PREFIX + sessionId
          if (target.getItem(targetKey) !== null) continue
          const value = savedSidebarPanel(encoded)
          if (value === undefined) continue
          if (!target.setItem(targetKey, value)) throw new Error('Unable to persist the migrated sidebar panel')
          imported++
        }
      }
    } finally {
      await db.close()
    }
    await writeFile(done, '1\n', { mode: 0o600 })
    return imported
  } finally {
    await rm(snapshot, { recursive: true, force: true })
  }
}
