export const imagePosterTemplate = 'efund-active-prism'
export const imagePosterArtwork = 'blueprint-city'
export const imagePosterReplayModel = {
  provider: 'sherlock-home-image-poster',
  id: 'v1',
  names: { zh: '基金海报演示', en: 'Fund Poster Demo' }
}
export const imagePosterGuideCopy = {
  zh: {
    template: '主动有章法',
    prompt: '把这张新品首发海报改成「易方达沪深300ETF」的产品介绍。保留易方达标识和竖版布局，更新标题、指数说明、交易方式、基金代码 510310 和风险提示。把蓝色骏马替换成蓝调的滨水城市天际线，主图里不加文字。',
    title: '易方达沪深300ETF',
    intro: '我会沿用「新品首发海报」的易方达标识、竖版布局和底部信息区，把主动管理的样板文案改为沪深300指数、场内交易、基金代码和风险提示。蓝色骏马也会替换成滨水城市天际线。\n\n正在更新画板…\n\n',
    reply: '海报已更新。标题、指数简介、交易方式、基金代码 510310 和风险提示已写入原有的文字图层，蓝色骏马已替换为滨水城市天际线。易方达标识和版式保留，文字与主图可以分别编辑。'
  },
  en: {
    template: 'Active, with a method',
    prompt: 'Adapt this fund launch poster to introduce E Fund CSI 300 ETF. Keep the E Fund mark and portrait layout. Update the title, benchmark, trading details, fund code 510310 and risk notice. Replace the blue horse with a blue-toned waterfront skyline. Keep lettering out of the image.',
    title: 'E Fund CSI 300 ETF',
    intro: 'I’ll retain the E Fund mark, portrait layout and product information panel. I’ll update the copy with the CSI 300 benchmark, trading details, fund code and risk notice, and replace the blue horse with a waterfront skyline.\n\nUpdating the canvas…\n\n',
    reply: 'The poster is updated. The benchmark, trading details, fund code 510310 and risk notice are in the original text layers. The waterfront skyline replaces the blue horse. The E Fund mark and layout are preserved, and you can edit the text and image separately.'
  }
}

// Match the launch template's content so that brand, layout and unrelated layers stay intact.
export const imagePosterText = [
  [['新品前瞻 · 主动管理', 'FUND PREVIEW / ACTIVE STRATEGY'], ['基金产品 · 指数 ETF', 'FUND PROFILE / INDEX ETF']],
  [[imagePosterGuideCopy.zh.template, imagePosterGuideCopy.en.template], ['读懂沪深300', 'Tracking the CSI 300']],
  [['从研究出发，看懂主动管理 ETF', 'Understand active ETFs through research'], ['一图了解易方达沪深300ETF', 'A guide to E Fund CSI 300 ETF']],
  [['01  投资框架', '01  INVESTMENT FRAMEWORK'], ['01  跟踪标的', '01  BENCHMARK']],
  [['以基金合同载明的策略及投资范围为准。', 'See the fund contract for the strategy and investment scope.'],
    ['跟踪沪深300指数，了解 A 股大盘宽基。', 'Tracks the broad-market CSI 300 Index.']],
  [['发行安排及上市信息请查阅正式公告。', 'Check the official announcements for offer and listing details.'],
    ['可在上海证券交易所场内交易。', 'Trades on the Shanghai Stock Exchange.']],
  [['易方达〔产品名称〕', 'E Fund [fund name]'], [imagePosterGuideCopy.zh.title, imagePosterGuideCopy.en.title]],
  [['从选股研究、组合构建到场内交易，了解主动管理 ETF 的投资框架与交易机制。',
    'Explore the investment framework and trading mechanics, from security research to portfolio construction.'],
  ['跟踪沪深300指数，力求将跟踪偏离度和跟踪误差最小化。', 'Aims to track the CSI 300 Index with minimal tracking error.']],
  [['〔代码〕', '[code]'], ['510310', '510310']],
  [['〔填写发布安排〕', '[launch details]'], ['上海证券交易所 · 上市交易', 'SHANGHAI STOCK EXCHANGE']],
  [['基金有风险，投资需谨慎。请补充经审核的产品风险提示。\n注：此处填写正式公告、数据来源及适用日期。',
    'Funds involve investment risk. Add approved fund-specific disclosures.\nNote: Add the relevant announcement, source and date.'],
  ['基金有风险，投资需谨慎。指数波动可能导致基金净值下跌。\n资料来源：易方达基金产品资料概要。此海报为功能演示。',
    'Funds involve risk. Index declines may reduce fund value.\nSource: E Fund product summary. This poster is a demo.']]
]

export function imagePosterLayerPlan(layers, locale) {
  if (!Array.isArray(layers)) return
  const language = locale === 'en' ? 1 : 0
  const images = layers.filter(layer => layer.kind === 'image')
  const text = layers.filter(layer => layer.kind === 'text')
  const contents = layer => {
    try { return JSON.parse(layer.description).content } catch { return undefined }
  }
  if (images.length !== 1) return
  const edits = []
  for (const [previous, next] of imagePosterText) {
    const matches = text.filter(layer => contents(layer) === previous[language])
    if (matches.length !== 1) return
    edits.push({ key: matches[0].key, patch: { text: next[language] } })
  }
  return { imageKey: images[0].key, edits }
}
