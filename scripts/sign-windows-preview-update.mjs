import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { WINDOWS_PREVIEW_INSTALLER } from './desktop-release-channels.mjs'
import {
  previewManifestPayload,
  verifyPreviewUpdateManifest,
  windowsPreviewChannel
} from './lib/windows-preview-update.mjs'

const { values } = parseArgs({ options: {
  installer: { type: 'string' }, version: { type: 'string' },
  output: { type: 'string' }, notes: { type: 'string' }
} })
const keyFile = process.env.EWORK_WINDOWS_PREVIEW_SIGNING_KEY_FILE
if (!values.installer || basename(values.installer) !== WINDOWS_PREVIEW_INSTALLER ||
    !values.version || !values.output || !keyFile) {
  throw Error('Provide --installer, --version, --output and EWORK_WINDOWS_PREVIEW_SIGNING_KEY_FILE.')
}
const privateKey = createPrivateKey(await readFile(keyFile))
const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64')
if (privateKey.asymmetricKeyType !== 'ed25519') throw Error('The Windows preview signing key must be Ed25519.')
const hash = createHash('sha512')
let size = 0
for await (const chunk of createReadStream(values.installer)) {
  size += chunk.length
  hash.update(chunk)
}
const payload = {
  channel: windowsPreviewChannel, version: values.version, size, sha512: hash.digest('base64'),
  ...(values.notes && { releaseNotes: await readFile(values.notes, 'utf8') })
}
previewManifestPayload(payload)
const bytes = Buffer.from(JSON.stringify(payload))
const json = JSON.stringify({ payload: bytes.toString('base64'), signature: sign(null, bytes, privateKey).toString('base64') })
verifyPreviewUpdateManifest(json, publicKey)
await writeFile(values.output, json + '\n', { flag: 'wx' })
