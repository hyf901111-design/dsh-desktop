export const imagePosterTemplate = 'steady-horizon'
export const imagePosterArtwork = 'efund-index-bridge'
export const imagePosterGuideCopy = {
  zh: {
    template: '山海长跑', subtitle: '每一步，都算数',
    prompt: '把这张海报改成「易方达沪深300ETF」的产品介绍。保留竖版布局和品牌标识，改写标题和说明，加入基金代码 510310 和风险提示。主图换成蓝调城市天际线与跨江大桥，背景图里不要生成文字。',
    title: '易方达沪深300ETF',
    description: '510310 · 跟踪沪深300指数\n基金有风险，投资需谨慎 · 功能演示',
    intro: '我会沿用这张竖版模板的版式，把产品名称、代码和风险提示放到原有文字图层，并把山海跑道换成蓝调城市和跨江大桥。\n\n正在更新画板…\n\n',
    reply: '海报已更新。产品名、基金代码和风险提示已写入文字图层，主图已替换为蓝调城市与跨江大桥。文字和图片可以分别继续编辑。'
  },
  en: {
    template: 'The long view', subtitle: 'Every step counts',
    prompt: 'Adapt this poster to introduce E Fund CSI 300 ETF. Keep the portrait layout and brand mark, rewrite the title and description, and add fund code 510310 and a risk notice. Replace the main image with a blue-toned city skyline and river bridge. Keep lettering out of the image.',
    title: 'E Fund CSI 300 ETF',
    description: '510310 · Tracks the CSI 300 Index\nInvesting involves risk · Demo',
    intro: 'I’ll keep the portrait layout, rewrite the existing text layers with the fund details and risk notice, and replace the coastal road with a blue-toned city skyline and river bridge.\n\nUpdating the canvas…\n\n',
    reply: 'The poster is updated. The fund name, code and risk notice are in the text layers, and the city-and-bridge artwork is in the image layer. You can keep editing them separately.'
  }
}

export function imagePosterLayerPlan(layers, locale) {
  if (!Array.isArray(layers)) return
  const copy = imagePosterGuideCopy[locale]
  const images = layers.filter(layer => layer.kind === 'image')
  const text = layers.filter(layer => layer.kind === 'text')
  const contents = layer => {
    try { return JSON.parse(layer.description).content } catch { return undefined }
  }
  const title = text.find(layer => contents(layer) === copy.template)
  const subtitle = text.find(layer => contents(layer) === copy.subtitle)
  if (images.length !== 1 || text.length !== 2 || !title || !subtitle) return
  return {
    imageKey: images[0].key,
    edits: [
      { key: title.key, patch: { text: copy.title } },
      { key: subtitle.key, patch: { text: copy.description } }
    ]
  }
}
