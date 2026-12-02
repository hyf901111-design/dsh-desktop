import { createPublicKey, verify } from 'node:crypto'
import { WINDOWS_PREVIEW_INSTALLER, WINDOWS_PREVIEW_MANIFEST_PATH } from '../desktop-release-channels.mjs'

export const windowsPreviewManifestPath = WINDOWS_PREVIEW_MANIFEST_PATH
export const windowsPreviewInstaller = WINDOWS_PREVIEW_INSTALLER
export const windowsPreviewChannel = 'windows-x64-preview'
export const windowsPreviewManifestLimit = 256 * 1024

function base64(value, maxBytes, exactSize) {
  if (typeof value !== 'string' || value.length > 4 * Math.ceil(maxBytes / 3)) return
  const data = Buffer.from(value, 'base64')
  if (data.length <= maxBytes && (exactSize === undefined || data.length === exactSize) && data.toString('base64') === value) return data
}

function publicKey(value) {
  const data = base64(value, 44, 44)
  if (!data) throw Error('Windows 预览更新公钥无效。')
  const key = createPublicKey({ key: data, format: 'der', type: 'spki' })
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Windows 预览更新公钥必须使用 Ed25519。')
  return key
}

export function readPreviewUpdateConfig(config) {
  if (!config || typeof config !== 'object') throw Error('Windows 预览更新配置无效。')
  publicKey(config.publicKey)
  let origin = 'https://updates.evanarts.com'
  if (config.testOrigin !== undefined) {
    if (typeof config.testOrigin !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(config.testOrigin) ||
        new URL(config.testOrigin).origin !== config.testOrigin) throw Error('Windows 预览测试源必须使用本机回环地址。')
    origin = config.testOrigin
  }
  return { origin, publicKey: config.publicKey }
}

export function previewManifestPayload(payload) {
  const { channel, version, size, sha512, releaseNotes, ...extra } = payload ?? {}
  if (channel !== windowsPreviewChannel || typeof version !== 'string' ||
      !/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(version) ||
      !Number.isSafeInteger(size) || size <= 0 || size > 2 ** 31 || !base64(sha512, 64, 64) ||
      (releaseNotes !== undefined && (typeof releaseNotes !== 'string' || releaseNotes.length > 24576)) ||
      Object.keys(extra).length !== 0) throw Error('Windows 预览更新清单内容无效。')
  const url = `/releases/v${version}/${windowsPreviewInstaller}`
  return {
    version,
    files: [{ url, size, sha512 }],
    path: url,
    sha512,
    releaseDate: '',
    ...(releaseNotes !== undefined ? { releaseNotes } : {})
  }
}

export function verifyPreviewUpdateManifest(text, trustedKey) {
  if (Buffer.byteLength(text) > windowsPreviewManifestLimit) throw Error('Windows 预览更新清单过大。')
  const envelope = JSON.parse(text)
  const data = base64(envelope?.payload, 128 * 1024)
  const signature = base64(envelope?.signature, 64, 64)
  if (!data?.length || !signature || !verify(null, data, publicKey(trustedKey), signature)) {
    throw Error('Windows 预览更新清单签名无效。')
  }
  return previewManifestPayload(JSON.parse(data.toString('utf8')))
}
