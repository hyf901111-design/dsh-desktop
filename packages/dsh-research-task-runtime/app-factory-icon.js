import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { abortable } from './context-abort.js'
import { createOpenAIImageProvider, validateGeneratedImage } from './image-generation-provider.js'

const style = '画一个方形应用图标，纯白背景上居中放一个纯黑实心剪影，四周留白约一成。用清楚的镂空和少量细节，在 18 至 28 像素仍可辨认。不要外框、阴影或渐变，文字和符号仅按描述绘制。'
const maxImageBytes = 20 * 1024 * 1024

// Home, the sidebar and application listings all store the same static SVG mask.
// Convert the actual image into filled scanlines; counters and detached shapes stay transparent between runs.
async function iconMask(image, side) {
  const { data, info } = await sharp(image, { limitInputPixels: 16000000 })
    .flatten({ background: '#fff' }).resize(side, side, { fit: 'contain', background: '#fff' })
    .greyscale().median(3).raw().toBuffer({ resolveWithObject: true })
  const level = (x, y) => data[(y * side + x) * info.channels]
  const corners = [level(0, 0), level(side - 1, 0), level(0, side - 1), level(side - 1, side - 1)]
  const darkBackground = corners.filter(value => value < 128).length > 2
  const isInk = (x, y) => (level(x, y) < 128) !== darkBackground
  let left = side, top = side, right = 0, bottom = 0, pixels = 0
  const runs = []
  for (let y = 0; y < side; y++) {
    let x = 0
    while (x < side) {
      if (!isInk(x, y)) { x++; continue }
      const start = x
      while (x < side && isInk(x, y)) x++
      runs.push(`M${start} ${y}h${x-start}v1H${start}z`)
      left = Math.min(left, start); right = Math.max(right, x)
      top = Math.min(top, y); bottom = y + 1
      pixels += x - start
    }
  }
  if (pixels < side * side * .003 || pixels > side * side * .92)
    throw Error('生成的图片中没有清晰的图标轮廓，请重新生成。')
  const scale = 20 / Math.max(right - left, bottom - top)
  const x = 12 - scale * (left + right) / 2, y = 12 - scale * (top + bottom) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path transform="matrix(${scale.toFixed(5)} 0 0 ${scale.toFixed(5)} ${x.toFixed(3)} ${y.toFixed(3)})" d="${runs.join('')}"/></svg>`
}

export async function generateAppFactoryIcon(ctx, description, signal, hostedImage) {
  if (typeof description !== 'string' || !description.trim() || description.length > 4000)
    throw Error('请输入 1 至 4000 字的图标描述。')
  await abortable(() => hostedImage?.ready?.(), signal)
  const hosted = hostedImage?.available() ? hostedImage : undefined
  if (!hosted && hostedImage?.unavailable?.()) throw Error('套餐生图服务暂时不可用，请稍后重试。')
  const provider = hosted ?? createOpenAIImageProvider(ctx)
  const generate = provider.capture?.() ?? provider.generate.bind(provider)
  const input = { model: provider.models[0].id, prompt: style + '\n图标内容：' + description.trim(),
    references: [], size: '1024x1024', quality: 'auto', background: 'opaque' }
  const result = await generate(input, { signal, maxBytes: maxImageBytes, requestId: randomUUID() })
  signal.throwIfAborted()
  const image = validateGeneratedImage(result.data, maxImageBytes)
  let svg = await iconMask(image, 112)
  // Detailed silhouettes still need to fit the existing 32 KiB catalog field.
  if (encodeURIComponent(svg).length + 19 > 32768) svg = await iconMask(image, 48)
  signal.throwIfAborted()
  return svg
}
