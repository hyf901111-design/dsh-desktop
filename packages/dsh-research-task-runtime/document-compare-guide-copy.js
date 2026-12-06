export const compareDemoName = '文档比对'
export const compareDemoDescription = '并排比较 PDF、Word 和文本，定位新增、删除与修改，并使用当前账号的模型解读差异。'
export const compareDraftTitle = '文档版本比对'
export const compareDemoReplayModel = {
  provider: 'odyssey-document-compare-replay', id: 'v1',
  names: { zh: '文档比对演示', en: 'Document Compare Demo' }
}
export const compareDemoTurns = [
  {
    id: 'prototype',
    initialReplyDelay: 7400,
    thinking: '先确定两栏文档的阅读顺序，以及导入按钮在各栏的位置。差异列表沿用独立区域，让用户能在原型上检查整体布局。',
    prompt: '请先在原型画板上生成一个可编辑的「文档比对」原型。左边放旧稿，右边放新稿，旁边放差异列表。两栏都能导入 PDF、Word 和文本。先画原型，暂不生成应用。',
    intro: '我先画出旧稿、新稿和差异列表的布局，再补上导入按钮和示意内容。',
    reply: '原型已绘制。你可以在左侧画板直接修改文字、移动控件，再让我生成应用。',
  },
  {
    id: 'build',
    initialReplyDelay: 10400,
    thinking: '先读取画板上的标题和按钮调整。接着将文件解析、段落对齐和差异定位分开实现，并为连续 PDF 预览保留同一套定位数据。',
    prompt: '根据当前原型生成可运行的初版。顶部用两张大卡片导入旧稿和新稿，差异列表可从底部展开。高亮新增、删除和修改，点击差异能定位原文。PDF 多页连续显示，两侧可以同步滚动。用当前账号的模型对差异做 AI 解读。',
    intro: '我会保留画板上调整过的标题和导入入口，先实现双栏阅读，再接通差异定位和 PDF 原页。',
    reply: '初版已生成。两张导入卡片便于添加文件，底部的差异列表可以按需展开。',
  },
  {
    id: 'revision',
    initialReplyDelay: 8200,
    thinking: '大卡片占用了阅读高度，折叠的差异列表也多出一步操作。将导入区改成紧凑双栏，并让差异审阅随预览一起打开。',
    prompt: '改成更适合审阅的布局。把大导入卡片缩成紧凑文件栏，默认打开「变更审阅」，让搜索、类型筛选和 AI 解读随手可用。导出写明 CSV，保留双栏和 PDF 连续阅读。',
    intro: '我会重新整理文件栏和审阅区，把空间留给正文，并让差异和原文并排工作。',
    reply: '审阅版已更新。文件栏已缩短，差异筛选和 AI 解读随预览打开。现在可以从右侧知识库拖入两版 PDF。',
  },
]
