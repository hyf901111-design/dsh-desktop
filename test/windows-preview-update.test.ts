import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { readPreviewUpdateConfig, verifyPreviewUpdateManifest } from '../scripts/lib/windows-preview-update.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const trustedKey = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
const payload = {
  channel: 'windows-x64-preview', version: '1.8.7', size: 821_000_000,
  sha512: Buffer.alloc(64, 8).toString('base64'), releaseNotes: 'Windows 预览更新'
}

function signedManifest(value: unknown = payload) {
  const data = Buffer.from(JSON.stringify(value))
  return { payload: data.toString('base64'), signature: sign(null, data, privateKey).toString('base64') }
}

describe('Windows preview update trust', () => {
  it('verifies and resolves an update to the versioned preview installer', () => {
    const verified = verifyPreviewUpdateManifest(JSON.stringify(signedManifest()), trustedKey)
    expect(verified.version).toBe('1.8.7')
    expect(verified.files).toEqual([{ url: '/preview/windows/releases/v1.8.7/sherlock-dev-windows-x64-setup.exe', size: payload.size, sha512: payload.sha512 }])
  })

  it('rejects both unsigned and tampered manifests', () => {
    expect(() => verifyPreviewUpdateManifest(JSON.stringify(payload), trustedKey)).toThrow()
    const tampered = signedManifest({ ...payload, version: '1.8.8' })
    tampered.signature = signedManifest().signature
    expect(() => verifyPreviewUpdateManifest(JSON.stringify(tampered), trustedKey)).toThrow(/签名/)
  })

  it('rejects a differently signed manifest and a signed manifest for a different channel', () => {
    const otherKey = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
    expect(() => verifyPreviewUpdateManifest(JSON.stringify(signedManifest()), otherKey)).toThrow(/签名/)
    expect(() => verifyPreviewUpdateManifest(JSON.stringify(signedManifest({ ...payload, channel: 'stable' })), trustedKey)).toThrow()
  })

  it('rejects signed data with downgrade-like or untrusted artifact fields', () => {
    for (const value of [{ ...payload, version: '../stable' }, { ...payload, url: 'https://other.example/a.exe' },
      { ...payload, sha512: 'AQ==' }, { ...payload, size: 0 }]) {
      expect(() => verifyPreviewUpdateManifest(JSON.stringify(signedManifest(value)), trustedKey)).toThrow()
    }
  })

  it('pins the production origin and only allows a loopback origin in a test package', () => {
    expect(readPreviewUpdateConfig({ publicKey: trustedKey }).origin).toBe('https://updates.evanarts.com')
    expect(readPreviewUpdateConfig({ publicKey: trustedKey, testOrigin: 'http://127.0.0.1:18314' }).origin).toBe('http://127.0.0.1:18314')
    for (const testOrigin of ['https://updates.evanarts.com', 'http://127.0.0.1.example:18314', 'http://127.0.0.1:18314/path']) {
      expect(() => readPreviewUpdateConfig({ publicKey: trustedKey, testOrigin })).toThrow()
    }
  })
})
