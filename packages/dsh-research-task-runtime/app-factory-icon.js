import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { traceFactoryIconMask } from './app-factory-icon-contours.js'
import { factoryGlyphSvg, matchFactoryIconReference } from './app-factory-icon-subjects.js'
import { abortable } from './context-abort.js'
import { createOpenAIImageProvider, validateGeneratedImage } from './image-generation-provider.js'

const style = [
  '根据下方图标内容，在正方形纯白背景上居中画一个纯黑实心剪影。按 24 × 24 网格构图，四边留白约 2 格，物体自然比例与紧凑视角并重。',
  '几何转角清楚，用宽实心块面把主要部件连在一起。保留描述点名的物体、视角、方向、组合和符号，使其在 18 像素仍可辨认。',
  '用户要求镂空时，把整个符号形状挖成一块清晰的纯白负形，内部完全露出白底，外缘直接贴着连续的纯黑主体。保留足够宽的黑色边距和切口，省略套线、内描边、纹理、阴影及装饰边框。'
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
  const subject = matchFactoryIconReference(description)
  const reference = subject
    ? await sharp(Buffer.from(factoryGlyphSvg(...subject.paths)), { density: 1152 }).resize(384, 384)
      .flatten({ background: '#fff' }).png({ palette: true, colours: 32, dither: 0 }).toBuffer()
    : await readFile(styleReference, { signal })
  const guide = subject
    ? '参考图是客户端首页使用的「' + subject.label + '」基础图标。以它的实心外轮廓、主体高度、部件尺寸和黑白面积为底稿，在指定部位直接完成用户要求的改绘。只有用户明确指定的构图或角度优先于底稿。'
    : '参考图是同一桌面首页的三个不同图标，只借用实心块面、镂空宽度、几何转角和视觉重量。成品只画下方指定的图标。'
  signal.throwIfAborted()
  const input = { model: provider.models[0].id, prompt: guide + style + '\n图标内容：' + description.trim(),
    references: [{ mediaType: 'image/png', data: reference }], size: '1024x1024', quality: 'low', background: 'opaque' }
  const result = await generate(input, { signal, maxBytes: maxImageBytes, requestId: randomUUID() })
  signal.throwIfAborted()
  const image = validateGeneratedImage(result.data, maxImageBytes)
  const svg = await iconMask(image)
  signal.throwIfAborted()
  return svg
}
