export const compareDemoName = '文档比对'
export const compareDemoDescription = '并排比较 PDF、Word 和文本，定位新增、删除与修改，并使用当前账号的模型解读差异。'
export const compareDraftTitle = '文档版本比对'
export const compareAnalysisTab = 'AI 分析'
export const compareReviewControls = { search: '搜索差异内容', filter: '筛选差异类型' }
export const compareDemoReplayModel = {
  provider: 'odyssey-document-compare-replay', id: 'v1',
  names: { zh: '文档比对演示', en: 'Document Compare Demo' }
}
export const compareDemoTurns = [
  {
    id: 'prototype',
    initialReplyDelay: 950,
    thinking: '先安排两份文档和差异列表的位置。',
    prompt: '请在原型画板上画一个文档比对原型。左边放旧稿，中间放新稿，右边列出差异并支持搜索。',
    intro: '我会把两份文档并排放，方便逐条核对。',
    progress: '正在加入文件导入按钮和差异搜索框。',
    reply: '三栏原型已画好，可以直接在画板上调整。',
  },
  {
    id: 'build',
    initialReplyDelay: 1100,
    thinking: '用原型上的筛选按钮控制差异列表，并加入 AI 分析。',
    prompt: '按这个原型生成应用。支持 PDF 同步滚动、按类型筛选差异和定位原文，在右栏加上「AI 分析」。',
    intro: '我会保留三栏布局，接入文档比对和筛选。',
    progress: '正在把 AI 分析接到差异列表，支持汇总和逐条解读。',
    reply: '应用已生成。拖入两版文档，就能核对差异并查看 AI 分析。',
  },
]
