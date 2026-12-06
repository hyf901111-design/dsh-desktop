export const compareDemoName = '文档比对'
export const compareDemoDescription = '并排比较 PDF、Word 和文本，定位新增、删除与修改，并使用当前账号的模型解读差异。'
export const compareDemoTurns = [
  {
    id: 'prototype',
    initialReplyDelay: 3900,
    prompt: '请先在原型画板上生成一个可编辑的「文档比对」原型。左边放旧稿，右边放新稿，旁边放差异列表。两栏都能导入 PDF、Word 和文本。先画原型，暂不生成应用。',
    intro: '我先画出旧稿、新稿和差异列表的布局，再补上导入按钮和示意内容。',
    reply: '原型已绘制。你可以在左侧画板直接修改文字、移动控件，再让我生成应用。',
  },
  {
    id: 'build',
    initialReplyDelay: 6800,
    prompt: '根据当前原型生成完整的文档比对应用。高亮新增、删除和修改，点击差异能定位原文。PDF 多页连续显示，两侧可以同步滚动。用当前账号的模型对差异做 AI 解读。',
    intro: '我会沿用刚才调整的原型，先实现两侧导入和差异列表，再检查 PDF 原页与定位控件。',
    reply: '可运行的应用已生成。现在可以在左侧预览检查导入区、对齐文本和差异面板。',
  },
  {
    id: 'revision',
    initialReplyDelay: 3400,
    prompt: '再改一下应用，把审阅面板标题改成「变更审阅」，把导出按钮明确写成「导出差异 CSV」。保留两侧导入和 PDF 连续阅读。',
    intro: '我会调整审阅面板和导出的名称。',
    reply: '两处修改已应用。可以从右侧知识库选取两个版本的 PDF，拖到旧稿和新稿区做一次比对。',
  },
]
