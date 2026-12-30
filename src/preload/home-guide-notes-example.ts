import type { NotesGuideDiagnostic } from '../shared/notes-guide-diagnostics'

// The home example has one correction. Its initial draft must not contain the
// valuation and style mistakes used by the longer, step-by-step walkthrough.
export const HOME_NOTES_EXAMPLE_WRITING = [
  [
    { id: 'guide-note-intro', type: 'paragraph', content: '用2026年中报复盘增长兑现与估值。对比2025年10月23日至2026年10月23日的股价与沪深300价格指数，起点均为100。' },
    { id: 'guide-note-growth', type: 'paragraph', content: '二季度收入由半年累计数减去一季度测算为222.81亿元，同比增长174.57%、环比增长174.57%。' }
  ],
  [
    { id: 'guide-note-logic', type: 'paragraph', content: '中际旭创股价上涨39.65%，沪深300同期下跌10.88%，相差50.53个百分点。这里只比较历史价格，未计分红再投资。' }
  ],
  [
    { id: 'guide-note-cashflow', type: 'paragraph', content: '上半年归母净利润136.51亿元，经营现金流净额18.00亿元，同比下降44.08%。判断估值前，还要核对采购支出、营运资本占用和回款。' }
  ]
]

export const HOME_NOTES_EXAMPLE_SCENES = [
  ['write', '写下复盘问题', '记下观察区间和待核对的季度收入。', 1100],
  ['note-chart-compose', '用空格画一年价格比较图', '比较中际旭创与沪深300在243个共同交易日的表现。', 450],
  ['note-chart-review', '阅读一年股价与基准曲线', '两条曲线都从100开始，方便比较涨跌幅。', 2450],
  ['note-chart-apply', '确认图表', '接着在图下记录两条曲线的差距。', 500],
  ['note-write-middle', '记录价格表现', '两者的价格涨跌幅相差50.53个百分点。', 800],
  ['note-slash-quote', '用斜杠插入行情', '在曲线下方加入行情面板。', 500],
  ['note-quote-configure', '查看中际旭创行情', '行情面板显示当前报价，上图保留原来的历史区间。', 2000],
  ['note-write-tail', '写下后续观察项', '把净利润与经营现金流放在一起看。', 850],
  ['challenge', '打开 AI 随航，选择严格', '检查笔记里的数据。', 500],
  ['review', '查看标记', '二季度的同比和环比写成了同一个数。', 1100],
  ['select', '查看环比统计的评论', '同比比较去年同期，环比比较上个季度。', 1200],
  ['growth-evidence', '回到报告核对计算', '用半年报收入减去一季度收入，再与一季度比较。', 2500],
  ['optimize', '核对修订建议', '同比仍是174.57%，环比应为14.29%。', 2200],
  ['replace', '替换并保存', '只修正环比，保留图表、行情和核验依据。', 1650],
  ['note-return-top', '回到笔记开头', '复盘已保存，可以继续编辑。', 1400]
] as const satisfies readonly (readonly [NotesGuideDiagnostic['step'], string, string, number])[]
