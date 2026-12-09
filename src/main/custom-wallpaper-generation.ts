import { hostedImageModel } from '../../packages/dsh-research-task-runtime/hosted-image-model.js'
import type { CustomWallpaperGeneration } from '../shared/custom-home-wallpaper'

const maxImageBytes = 10_000_000
const unavailable = 'EWork 壁纸生成服务暂时不可用，请稍后重试。'

async function readJson(response: Response, limit: number) {
  const reader = response.body?.getReader()
  if (!reader) throw Error(unavailable)
  try {
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return JSON.parse(Buffer.concat(chunks, size).toString('utf8'))
      size += value.byteLength
      if (size > limit) throw Error(unavailable)
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function generateCustomWallpaperImage(
  { prompt, image }: CustomWallpaperGeneration,
  request: (body: Buffer) => Promise<Response>
): Promise<string> {
  const body = Buffer.from(JSON.stringify({
    model: hostedImageModel,
    size: '1536x1024',
    ...(image && { references: [image] }),
    prompt: (image ? '根据参考图和用户要求' : '根据用户描述') +
      '创作一张适合桌面应用的全幅横向壁纸。保留用户指定的主体和构图，' +
      '以宽屏背景为目标，画面平衡，保留自然的材质与明暗过渡。避免无意的棋盘格和重复纹理，避免界面元素、边框、水印及用户未要求的文字。\n用户要求：' + prompt
  }))
  const response = await request(body).catch(() => { throw Error(unavailable) })
  if (!response.ok) {
    const error = (await readJson(response, 8192).catch(() => null))?.error
    if (response.status === 401) throw Error('请登录 EWork 后使用提示词生成壁纸。')
    if (error?.code === 'HOSTED_AI_NOT_ENABLED') throw Error('当前账号未开通 EWork 云端生图。')
    if (/^AI_QUOTA_(?:FIVE_HOUR|WEEK|MONTH|INELIGIBLE)$/.test(error?.code ?? '') && typeof error.message === 'string')
      throw Error(error.message)
    throw Error(unavailable)
  }
  const result = await readJson(response, Math.ceil(maxImageBytes / 3) * 4 + 1024).catch(() => null)
  if (typeof result?.data !== 'string') throw Error('生图服务未返回有效图片。')
  const bytes = Buffer.from(result.data, 'base64')
  if (bytes.length > maxImageBytes || bytes.length < 45 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    throw Error('生图服务未返回有效图片。')
  return 'data:image/png;base64,' + bytes.toString('base64')
}
