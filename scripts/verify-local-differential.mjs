// Run the desktop downloader against actual local builds. Never touches the
// installed application's cache or an update feed. Pass old and new filenames.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, open, readFile, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const { NodeHttpExecutor } = require('builder-util/out/nodeHttpExecutor')
const { CancellationToken } = require('builder-util-runtime')
const { GenericDifferentialDownloader } = require('electron-updater/out/differentialDownloader/GenericDifferentialDownloader')
const { FileWithEmbeddedBlockMapDifferentialDownloader } = require('electron-updater/out/differentialDownloader/FileWithEmbeddedBlockMapDifferentialDownloader')

async function sha512(file) {
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('base64')
}

async function mapFor(file) {
  return JSON.parse(gunzipSync(await readFile(file + '.blockmap'), { maxOutputLength: 32 * 1024 * 1024 }))
}

const [oldFile, target] = process.argv.slice(2)
if (!target || !/\.(zip|exe|AppImage)$/.test(target) || path.extname(oldFile) !== path.extname(target)) {
  throw Error('Provide matching previous and target ZIP, EXE or AppImage paths')
}
const info = { size: (await stat(target)).size, sha512: await sha512(target) }
if (target.endsWith('.AppImage')) {
  const handle = await open(target, 'r')
  try {
    const { buffer } = await handle.read(Buffer.alloc(4), 0, 4, info.size - 4)
    info.blockMapSize = buffer.readUInt32BE()
    if (!info.blockMapSize || info.blockMapSize > Math.min(info.size - 4, 4 * 1024 * 1024)) throw Error('Invalid embedded blockmap')
  } finally {
    await handle.close()
  }
}
let transferred = 0
let requests = 0
const server = createServer((req, res) => {
  const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '')
  const start = Number(range?.[1])
  const end = Number(range?.[2])
  if (!range || req.url !== '/target' || start > end || end >= info.size) {
    res.writeHead(416).end()
    return
  }
  requests++
  res.writeHead(206, {
    'Content-Length': end - start + 1,
    'Content-Range': 'bytes ' + start + '-' + end + '/' + info.size,
    'Connection': 'close'
  })
  const stream = createReadStream(target, { start, end })
  stream.on('data', chunk => { transferred += chunk.length })
  stream.on('error', err => res.destroy(err))
  res.on('close', () => stream.destroy())
  stream.pipe(res)
})
const scratch = await mkdtemp(path.join(tmpdir(), 'verify-update-'))
try {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const options = {
    oldFile, newFile: path.join(scratch, 'result'),
    newUrl: new URL('http://127.0.0.1:' + server.address().port + '/target'),
    isUseMultipleRangeRequest: false,
    cancellationToken: new CancellationToken(), requestHeaders: null,
    logger: { info() {}, warn: console.warn, error: console.error }
  }
  const executor = new NodeHttpExecutor()
  if (info.blockMapSize) {
    await new FileWithEmbeddedBlockMapDifferentialDownloader(info, executor, options).download()
  } else {
    await new GenericDifferentialDownloader(info, executor, options).download(await mapFor(oldFile), await mapFor(target))
  }
  if (await sha512(options.newFile) !== info.sha512) throw Error('Reconstructed file differs from the target')
  console.log(JSON.stringify({ oldFile, target, ...info, requests, transferred, verified: true }))
} finally {
  server.close()
  await rm(scratch, { force: true, recursive: true })
}
