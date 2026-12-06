export const compareDemoName = '文档比对'
export const compareDraftDescription = '并排比较 PDF、Word 和文本，定位新增、删除与修改。'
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
    initialReplyDelay: 1700,
    thinking: '先确定旧稿、新稿和差异列表的三栏结构。',
    prompt: '请在原型画板上画一个可编辑的文档比对原型。左栏是旧稿，中栏是新稿，两栏都能导入 PDF、Word 和文本。右栏放差异列表，先加一个搜索两篇文档的输入框。暂不生成应用。',
    intro: '我会按左栏旧稿、中栏新稿、右栏差异列表来画。',
    progress: '三个区域已经画好。我接着补上导入入口、搜索框和一条差异示意。',
    reply: '原型已完成。右侧差异区目前是全文搜索，可以直接在画板上调整交互，再生成应用。',
  },
  {
    id: 'build',
    initialReplyDelay: 2300,
    thinking: '把画板上的审阅交互接到文档解析和差异定位。',
    prompt: '根据调整好的原型生成可运行的应用初版。保留左栏旧稿、中栏新稿、右栏差异列表。两篇文档分别导入，右侧可以搜索差异、按类型筛选，点击差异定位原文。PDF 支持连续阅读和同步滚动。',
    intro: '我会沿用原型的三栏布局，把右侧的搜索和筛选做成可用的交互。',
    progress: '旧稿、新稿和差异列表已经各自就位。正在接上原文定位、连续 PDF 预览和同步滚动。',
    reply: '初版已经可以使用。导入两份文档后，右栏可搜索和筛选差异，点击某一项就能定位原文。',
  },
  {
    id: 'revision',
    initialReplyDelay: 1900,
    thinking: '保留三栏，在差异列表旁边加入 AI 分析。',
    prompt: '保留现有布局和差异列表，在最右栏增加「AI 分析」页签。支持总结全部差异，也可以分析当前选中的一条差异，使用当前登录账号的模型。',
    intro: '我会在右栏差异列表旁边加一个「AI 分析」页签。',
    progress: '页签已经加好，正在接上当前账号的模型，让它能总结全部差异或分析选中的一项。',
    reply: '现在右栏可以在「差异列表」和「AI 分析」之间切换。可以从知识库拖入两版 PDF，再选择要分析的差异。',
  },
]
