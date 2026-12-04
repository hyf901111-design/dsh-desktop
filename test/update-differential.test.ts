import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { DownloadedUpdateHelper } from 'electron-updater/out/DownloadedUpdateHelper.js'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater.js'
import type { ResolvedUpdateFileInfo } from 'electron-updater/out/types.js'
import { WindowsPreviewProvider } from '../src/main/update/windows-preview-provider'
import { WindowsPreviewUpdater } from '../src/main/update/windows-preview-updater'

const require = createRequire(import.meta.url)
const { GenericDifferentialDownloader } = require('electron-updater/out/differentialDownloader/GenericDifferentialDownloader')
const { createClient } = require('electron-updater/out/providerFactory')
const { NodeHttpExecutor } = require('builder-util/out/nodeHttpExecutor')
const { CancellationToken } = require('builder-util-runtime')
const { load } = require('js-yaml')
const hash = (data: Buffer) => createHash('sha512').update(data).digest('base64')

// Exercise the shipped updater, against a CDN-like server that only supports single ranges.
describe('packaged differential update transport', () => {
  it('reuses unchanged bytes on every shipped feed without requesting multipart ranges', async () => {
    const packageJson = JSON.parse(await readFile('package.json', 'utf8'))
    const configs = [
      packageJson.build.publish[0],
      require('../electron-builder.notarized.cjs').publish[0],
      load(await readFile('build/app-update-notarized.yml', 'utf8'))
    ]
    const root = await mkdtemp(path.join(tmpdir(), 'sherlock-differential-'))
    const oldChunks = ['AAAA', 'BBBB', 'CCCC', 'DDDD'].map(x => Buffer.from(x))
    const newChunks = ['AAAA', 'xxxx', 'CCCC', 'yyyy'].map(x => Buffer.from(x))
    const target = Buffer.concat(newChunks)
    const blockmap = (chunks: Buffer[]) => ({ version: '2', files: [{ name: 'file', offset: 0, sizes: chunks.map(x => x.length), checksums: chunks.map(hash) }] })
    const requests: string[] = []
    let transferred = 0
    let corrupt = false
    const server = createServer((request, response) => {
      const range = request.headers.range ?? ''
      requests.push(range)
      const match = /^bytes=(\d+)-(\d+)$/.exec(range)
      if (!match) { response.writeHead(200, { 'Content-Type': 'application/zip' }); response.end(target); return }
      const start = Number(match[1]), end = Number(match[2])
      const data = Buffer.from(target.subarray(start, end + 1))
      if (corrupt) data[0] = data[0]! ^ 1
      transferred += data.length
      response.writeHead(206, { 'Content-Type': 'application/zip', 'Content-Range': `bytes ${start}-${end}/${target.length}`, 'Content-Length': data.length, Connection: 'close' })
      response.end(data)
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as { port: number }
    try {
      await writeFile(path.join(root, 'old.zip'), Buffer.concat(oldChunks))
      for (const [index, config] of configs.entries()) {
        const executor = new NodeHttpExecutor()
        const provider = createClient(config, {}, { executor, platform: 'darwin', isUseMultipleRangeRequest: true })
        expect(provider.isUseMultipleRangeRequest).toBe(false)
        const output = path.join(root, `new-${index}.zip`)
        const download = () => new GenericDifferentialDownloader({ size: target.length, sha512: hash(target) }, executor, {
          oldFile: path.join(root, 'old.zip'), newFile: output,
          newUrl: new URL(`http://127.0.0.1:${address.port}/update.zip`),
          isUseMultipleRangeRequest: provider.isUseMultipleRangeRequest,
          cancellationToken: new CancellationToken(), requestHeaders: null,
          logger: { info() {}, warn() {}, error() {} }
        }).download(blockmap(oldChunks), blockmap(newChunks))
        requests.length = 0; transferred = 0
        await download()
        expect(await readFile(output)).toEqual(target)
        expect(requests).toEqual(['bytes=4-7', 'bytes=12-15'])
        expect(transferred).toBe(8)
        // Corrupt changed bytes must never produce an accepted installer.
        corrupt = true
        await expect(download()).rejects.toThrow(/checksum/i)
        corrupt = false
      }
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  })

  it('uses a blockmap bound to the installed Windows installer after an update download is interrupted', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'ework-nsis-differential-'))
    const oldFile = path.join(root, 'installer.exe')
    const pending = path.join(root, 'pending')
    const packages: Record<string, Buffer[]> = {
      '1.8.7': ['AAAA', 'BBBB', 'CCCC', 'DDDD'].map(value => Buffer.from(value)),
      '1.8.8': ['AAAA', 'XXXX', 'CCCC', 'YYYY'].map(value => Buffer.from(value)),
      '1.8.9': ['AAAA', 'ZZZZ', 'CCCC', 'WWWW'].map(value => Buffer.from(value))
    }
    const blockmap = (chunks: Buffer[]) => gzipSync(JSON.stringify({
      version: '2', files: [{ name: 'file', offset: 0, sizes: chunks.map(value => value.length), checksums: chunks.map(hash) }]
    }))
    const requests: string[] = []
    const server = createServer((request, response) => {
      const match = /^\/([\d.]+)\/setup\.exe(\.blockmap)?$/.exec(request.url ?? '')
      const chunks = match && packages[match[1]!]
      if (!chunks) { response.writeHead(404).end(); return }
      const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '')
      requests.push(match[2] ? `map:${match[1]}` : request.headers.range ?? 'full')
      response.setHeader('Connection', 'close')
      if (match[2]) { response.end(blockmap(chunks)); return }
      if (!range) { response.writeHead(416).end(); return }
      const from = Number(range[1]), to = Number(range[2])
      const bytes = Buffer.concat(chunks)
      response.writeHead(206, { 'Content-Range': `bytes ${from}-${to}/${bytes.length}`, 'Content-Length': to-from+1 })
      response.end(bytes.subarray(from, to+1))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as { port: number }
    const origin = `http://127.0.0.1:${port}`
    class TestUpdater extends WindowsPreviewUpdater {
      constructor(version: string) {
        super(null, {
          version, name: 'fixture', isPackaged: true, appUpdateConfigPath: '', userDataPath: root,
          baseCachePath: root, whenReady: async () => {}, relaunch: () => {}, quit: () => {}, onQuit: () => {}
        })
        this.downloadedUpdateHelper = new DownloadedUpdateHelper(root)
        Object.assign(this, { httpExecutor: new NodeHttpExecutor() })
        this.logger = null
      }
      async reconstruct(target: string) {
        const bytes = Buffer.concat(packages[target]!)
        const provider = new WindowsPreviewProvider({ provider: 'generic', url: origin, publicKey: '' }, this, {
          executor: new NodeHttpExecutor(), platform: 'win32', isUseMultipleRangeRequest: false
        })
        const url = new URL(`/${target}/setup.exe`, origin)
        const file: ResolvedUpdateFileInfo = { url, info: { url: url.href, sha512: hash(bytes), size: bytes.length } }
        const options: DownloadUpdateOptions = { requestHeaders: {}, cancellationToken: new CancellationToken(),
          updateInfoAndProvider: { provider, info: { version: target, files: [file.info], path: url.href, sha512: file.info.sha512, releaseDate: '' } }
        }
        const output = path.join(root, 'reconstructed.exe')
        expect(await this.differentialDownloadInstaller(file, options, output, provider, 'installer.exe')).toBe(false)
        expect(await readFile(output)).toEqual(bytes)
      }
    }
    try {
      await mkdir(pending)
      await writeFile(oldFile, Buffer.concat(packages['1.8.7']!))
      await writeFile(path.join(root, 'current.blockmap'), blockmap(packages['1.8.8']!))
      await new TestUpdater('1.8.7').reconstruct('1.8.8')
      expect(requests).toEqual(['map:1.8.8', 'map:1.8.7', 'bytes=4-7', 'bytes=12-15'])

      // Now install 1.8.8 but leave behind a later map from an abandoned download.
      await writeFile(oldFile, Buffer.concat(packages['1.8.8']!))
      await writeFile(path.join(root, 'current.blockmap'), blockmap(packages['1.8.9']!))
      requests.length = 0
      await new TestUpdater('1.8.8').reconstruct('1.8.9')
      expect(requests).toEqual(['map:1.8.9', 'bytes=4-7', 'bytes=12-15'])

      // A same-version installer replacement must also invalidate its old map.
      packages['1.8.8'] = ['AAAA', '1234', 'CCCC', '5678'].map(value => Buffer.from(value))
      await writeFile(oldFile, Buffer.concat(packages['1.8.8']!))
      requests.length = 0
      await new TestUpdater('1.8.8').reconstruct('1.8.9')
      expect(requests).toEqual(['map:1.8.9', 'map:1.8.8', 'bytes=4-7', 'bytes=12-15'])
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  })
})
