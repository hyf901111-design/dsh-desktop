export const compareDemoName = '文档比对'
export const compareDemoDescription = '并排比较 PDF、Word 和文本，定位新增、删除与修改，并使用当前账号的模型解读差异。'
export const compareDraftTitle = '文档版本比对'
export const compareReviewControls = { search: '搜索差异内容', filter: '筛选差异类型' }
export const compareDemoReplayModel = {
  provider: 'odyssey-document-compare-replay', id: 'v1',
  names: { zh: '文档比对演示', en: 'Document Compare Demo' }
}
export const compareDemoTurns = [
  {
    id: 'prototype',
    initialReplyDelay: 1700,
    thinking: '先确定双栏文档和差异列表的结构。',
    prompt: '请在原型画板上画出可编辑的文档比对原型。左边是旧稿、右边是新稿，两栏都能导入 PDF、Word 和文本。旁边放差异列表，先加一个搜索两篇文档的输入框。暂不生成应用。',
    intro: '我会把旧稿和新稿并排放，留出独立的差异区。',
    progress: '三个区域已经画好。我接着补上导入入口、搜索框和一条差异示意。',
    reply: '原型已完成。右侧差异区目前是全文搜索，可以直接在画板上调整交互，再生成应用。',
  },
  {
    id: 'build',
    initialReplyDelay: 2300,
    thinking: '把画板上的审阅交互接到文档解析和差异定位。',
    prompt: '根据现在的原型生成可运行的应用初版。搜索只查差异，按新增、删除和修改筛选。用两张大卡片导入文件，差异列表从底部展开，点击差异定位原文。PDF 多页连续显示，支持同步滚动，并用当前账号的模型解读差异。',
    intro: '我会把画板上的搜索和筛选做成可用的交互。搜索范围限定在差异项。',
    progress: '双栏导入和审阅区的结构已写入源码。接下来接上原文定位、连续 PDF 预览和模型解读。',
    reply: '初版已生成。展开底部的差异列表，就可以搜索、按类型筛选，并跳回原文核对。',
  },
  {
    id: 'revision',
    initialReplyDelay: 1900,
    thinking: '压缩导入区，把差异审阅留在原文旁边。',
    prompt: '改成更适合审阅的布局。把大导入卡片缩成紧凑文件栏，默认打开「变更审阅」，让搜索、类型筛选和 AI 解读随手可用。导出写明 CSV，保留双栏和 PDF 连续阅读。',
    intro: '我先把导入卡片缩成文件栏，给双栏正文腾出阅读空间。',
    progress: '紧凑文件栏和默认展开的审阅面板已写入修改。我正在接上侧栏控件，并明确标出 CSV 导出。',
    reply: '审阅版已更新。文件栏已缩短，差异筛选和 AI 解读随预览打开。现在可以从右侧知识库拖入两版 PDF。',
  },
]
