import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { abortable } from './context-abort.js'
import { createOpenAIImageProvider, validateGeneratedImage } from './image-generation-provider.js'

const style = [
  '为桌面首页画一个单色应用图标，在纯白背景上居中放一个纯黑实心剪影。',
  '按 24 × 24 网格构图，主体尽量同时占满约 20 格宽和 20 格高，四周留白。优先选最能形成紧凑轮廓的正面、俯视或四分之三视角。',
  '用大块几何形和少数宽镂空交代辨识特征，笔画和镂空至少约 2 格宽。18 像素仍要容易辨认。',
  '保留描述明确要求的构图、视角、组合元素和符号。省去写实纹理、细描边、装饰外框、阴影和渐变。'
].join('')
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
    references: [], size: '1024x1024', quality: 'low', background: 'opaque' }
  const result = await generate(input, { signal, maxBytes: maxImageBytes, requestId: randomUUID() })
  signal.throwIfAborted()
  const image = validateGeneratedImage(result.data, maxImageBytes)
  // Sample at twice the largest navigation size so incidental raster detail
  // does not turn into fine disconnected lines in an 18–28 px mask.
  let svg = await iconMask(image, 56)
  // Detailed silhouettes still need to fit the existing 32 KiB catalog field.
  if (encodeURIComponent(svg).length + 19 > 32768) svg = await iconMask(image, 48)
  signal.throwIfAborted()
  return svg
}
