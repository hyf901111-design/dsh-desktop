import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const imageTypes = new Map([
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp']
])
const usage = '用法：node scripts/render-ascii-wallpaper.mjs <输入图片> [输出.jpg]'

async function launch(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log(`${usage}\n支持 JPG、PNG、WebP（20 MB 以内）。默认在原图旁保存「原文件名-ascii.jpg」。`)
    return
  }
  if (args.length < 1 || args.length > 2) throw Error(usage)
  const input = resolve(args[0])
  const extension = extname(input)
  if (!imageTypes.has(extension.toLowerCase())) throw Error('请选择 JPG、PNG 或 WebP 图片。')
  const output = args[1] ? resolve(args[1]) : `${input.slice(0, -extension.length)}-ascii.jpg`
  if (!/^\.jpe?g$/i.test(extname(output))) throw Error('输出文件后缀应为 .jpg 或 .jpeg。')

  const profile = await mkdtemp(join(tmpdir(), 'sherlock-ascii-'))
  try {
    const electron = createRequire(import.meta.url)('electron')
    process.exitCode = await new Promise((done, fail) => {
      const worker = spawn(electron, [fileURLToPath(import.meta.url), input, output, profile], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '' }, stdio: 'inherit', timeout: 30_000
      })
      worker.once('error', fail)
      worker.once('exit', (code, signal) => {
        if (signal) fail(Error(`转换进程已中止（${signal}）。`))
        else done(code ?? 1)
      })
    })
  } finally {
    await rm(profile, { recursive: true, force: true })
  }
}

async function render([input, output, profile]) {
  const { app, BrowserWindow } = await import('electron')
  try {
    app.setPath('userData', profile)
    app.dock?.hide()
    const info = await stat(input)
    if (!info.isFile() || info.size === 0 || info.size > 20 * 1024 * 1024) {
      throw Error('请选择不超过 20 MB 的图片文件。')
    }
    const inputUrl = `data:${imageTypes.get(extname(input).toLowerCase())};base64,${(await readFile(input)).toString('base64')}`
    const { outputFiles } = await build({
      stdin: {
        resolveDir: fileURLToPath(new URL('../src/preload/', import.meta.url)),
        contents: `
          import { prepareWallpaperArtwork, wallpaperReference } from './custom-wallpaper-renderer'
          window.renderAscii = async (url) => {
            try {
              const blob = await (await fetch(url)).blob()
              const source = await wallpaperReference(document, new File([blob], 'reference', { type: blob.type }))
              return { image: (await prepareWallpaperArtwork(document, source, 'ascii')).image }
            } catch {
              return { error: '无法读取或转换图片，请检查文件是否完整。' }
            }
          }
        `
      },
      platform: 'browser', bundle: true, write: false
    })
    await app.whenReady()
    const window = new BrowserWindow({
      show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    await window.loadURL('data:text/html,<!doctype html><title>ASCII Wallpaper</title>')
    await window.webContents.executeJavaScript(outputFiles[0].text)
    const { image, error } = await window.webContents.executeJavaScript(`window.renderAscii(${JSON.stringify(inputUrl)})`)
    if (error) throw Error(error)
    await writeFile(output, Buffer.from(image.split(',')[1], 'base64'), { flag: 'wx' })
    console.log(output)
    app.exit(0)
  } catch (error) {
    console.error(error?.code === 'EEXIST' ? `输出文件已存在：${output}` : error?.message ?? '转换失败。')
    app.exit(1)
  }
}

if (process.versions.electron) {
  // Let Electron finish loading the main module before waiting for app.ready.
  void render(process.argv.slice(2))
} else {
  try { await launch(process.argv.slice(2)) }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
