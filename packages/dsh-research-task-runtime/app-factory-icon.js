import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { traceFactoryIconMask } from './app-factory-icon-contours.js'
import { abortable } from './context-abort.js'
import { createOpenAIImageProvider, validateGeneratedImage } from './image-generation-provider.js'

const style = [
  '根据下方图标内容，在正方形纯白背景上居中画一个纯黑实心剪影。参考图是同一桌面首页的三个不同图标，只借用实心块面、镂空宽度、几何转角和视觉重量。成品只画下方指定的图标。',
  '按 24 × 24 网格构图，四边留白约 2 格。在保持物体自然比例的前提下，选择外形紧凑、占满大部分宽度和高度的视角。',
  '用大块黑色连成主体，少数宽约 2 格的白色切口交代辨识特征。描述点名的物体、视角、方向、组合和特殊符号必须清晰，优先给符号分配足够的实心面或镂空面积，确保缩到 18 像素仍可辨认。',
  '画面保持平面单色，省略装饰底板、额外边框、阴影、纹理、多余文字和参考图的样例。'
].join('')
const maxImageBytes = 20 * 1024 * 1024
// Rasterized from the home browser globe, plugin plug and note SVGs, at their
// actual relative navigation sizes; a single reference for either provider.
const styleReference = new URL('./assets/app-factory-icon-style.png', import.meta.url)

async function iconMask(image) {
  const { data, info } = await sharp(image, { limitInputPixels: 16000000 })
    .resize(160, 160, { fit: 'inside' }).flatten({ background: '#fff' })
    .greyscale().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info
  let darkBorder = 0
  for (let x = 0; x < width; x++)
    darkBorder += Number(data[x] < 128) + Number(data[(height - 1) * width + x] < 128)
  for (let y = 0; y < height; y++)
    darkBorder += Number(data[y * width] < 128) + Number(data[(y + 1) * width - 1] < 128)
  const inverted = darkBorder > width + height
  let pixels = 0
  for (let i = 0; i < data.length; i++) {
    if (!inverted) data[i] = 255 - data[i]
    if (data[i] >= 128) pixels++
  }
  if (pixels < data.length * .003 || pixels > data.length * .92) throw Error('生成的图片中没有清晰的图标轮廓，请重新生成。')
  return traceFactoryIconMask(data, width, height)
}

export async function generateAppFactoryIcon(ctx, description, signal, hostedImage) {
  if (typeof description !== 'string' || !description.trim() || description.length > 4000)
    throw Error('请输入 1 至 4000 字的图标描述。')
  await abortable(() => hostedImage?.ready?.(), signal)
  const hosted = hostedImage?.available() ? hostedImage : undefined
  if (!hosted && hostedImage?.unavailable?.()) throw Error('套餐生图服务暂时不可用，请稍后重试。')
  const provider = hosted ?? createOpenAIImageProvider(ctx)
  const generate = provider.capture?.() ?? provider.generate.bind(provider)
  const reference = await readFile(styleReference, { signal })
  signal.throwIfAborted()
  const input = { model: provider.models[0].id, prompt: style + '\n图标内容：' + description.trim(),
    references: [{ mediaType: 'image/png', data: reference }], size: '1024x1024', quality: 'low', background: 'opaque' }
  const result = await generate(input, { signal, maxBytes: maxImageBytes, requestId: randomUUID() })
  signal.throwIfAborted()
  const image = validateGeneratedImage(result.data, maxImageBytes)
  const svg = await iconMask(image)
  signal.throwIfAborted()
  return svg
}
