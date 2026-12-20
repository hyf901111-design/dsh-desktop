import { randomUUID } from 'node:crypto'
import { interfaceFields, type InterfaceField, type InterfaceSnapshot } from '../../shared/command-interface'
import type { InterfaceCommand, ViewPort } from './interface-native'
import { sameBinding } from './workspace-intent'

// A question about affordances is never a grant to try them. This is
// independent of any imperative that a later part of the sentence resembles.
export function asksCapabilities(raw: string) {
  const text = raw.normalize('NFKC').replace(/[\s，,。…、]/gu, '')
  if (!text || text.length > 150) return false
  const context =
    /奥德[赛塞]|客户端|当前|这(?:里|儿|页|个(?:页面|界面|窗口|地方|应用|列表|画布|表格))|语音|指令|[你您]|Siren|塞壬/iu
  if (
    !context.test(text) ||
    /(?:输入|口述|写成|改成|换成|填入|改为|设为|加上|搜一下|搜索|标题是|正文是|搜的词).{0,45}(?:你|您|语音|能|可以|支持)/u.test(
      text,
    )
  )
    return false
  // The capability can be the subject of the question. No action can
  // follow from an inventory request, even when it mentions write access.
  if (
    /(?:能|支持|可以|可)(?:够|[用靠]|通过|让|由|被|给|你|我|直接|语音|声控|指令|Siren|来|进行|操作|访问|控制|修改|改变|读写|读取|查看|的|界面|页面|客户端|当前){1,16}(?:功能|操作|控件|内容|界面|页面|选项|命令|指令)(?:都有|都包括|有|包括|都能做)?(?:啥|哪[几些]|什么)/iu.test(
      text,
    )
  )
    return true
  return /(?:能|可以|支持|允许)(?:够|(?:或[者是]?|和|也|以及)|用语音|直接|在这[里儿页]|帮我|替我|为我|给我|让我|做|执行|干|弄|处理|操作|控制|调[整用]|修改|改动?|查[询看]?|读[取出]?|看[到]?|点|些|的|都|有){0,9}(?:(?:什么|啥|哪些|哪几种)(?:事[情儿]?|活儿?|操作|功能|能力|控制|语音|命令|指令|内容|信息|东西|地方|选项)|(?:什么|啥)[呢啊呀来着吗不?？!！]*$)|(?:有哪些|有什么|有啥|哪(?:些|几种))(?:可用的?|可以用的?|支持的?|能用的?)?(?:语音指令|语音命令|语音操作|语音功能|功能能用|功能能用语音|能用语音控制的)|(?:介绍|说说|讲讲|列一下|列出).{0,8}(?:你|语音|当前页面)的?(?:能力|功能|指令)/u.test(
    text,
  )
}

// The keys are capabilities from the same live lease used by execution.
// No title, clipboard contents, description or model-authored text can add
// commands to this catalog. Never invoke an operation to test availability.
type Support = { inspect: [string, string]; edit: [string, string] }
const supported: ReadonlyMap<string, Support> = new Map<string, Support>([
  ['research', {
    inspect: ['canvas.inspect', '卡片位置、尺寸和重叠情况'],
    edit: ['canvas.apply', '改卡片标题、调整大小或整理看板']
  }],
  ['messaging', {
    inspect: ['messaging.draft.inspect', '当前草稿状态'],
    edit: ['messaging.draft.write', '编辑聊天草稿，发送需手动确认']
  }],
  ['knowledge', {
    inspect: ['knowledge.inspect', '文件名称、数量和大小'],
    edit: ['knowledge.filter', '按文件类型或来源筛选、排序']
  }],
  ['presentation', {
    inspect: ['presentation.inspect', '当前页的标题、正文和样式'],
    edit: ['presentation.apply', '按模板改写标题、正文或调整样式']
  }],
  ['spreadsheet', {
    inspect: ['spreadsheet.inspect', '选区、单元格和公式'],
    edit: ['spreadsheet.apply', '填写单元格、计算或制图']
  }],
  ['notes', {
    inspect: ['notes.blocks.read', '当前笔记的段落'],
    edit: ['notes.blocks.apply', '修改笔记段落']
  }]
])

const fieldNames: Record<InterfaceField, string> = {
  status: '任务状态', type: '任务类型', category: '分类', library: '知识库分区'
}

export async function describeCapabilities(view: InterfaceSnapshot, command: InterfaceCommand,
  port: ViewPort | undefined, signal: AbortSignal) {
  const { fields, facts, surface } = view
  const page = facts.page || '当前页面'
  if (surface === 'dialog') return page
  if (view.busy) return page + (surface === 'messaging' ? '输入框正在编辑，先保留手动输入' : '正在加载，稍后再查询可用操作')
  const read: string[] = []
  const change: string[] = []
  if (view.usageVisible) read.push('5 小时及周剩余额度和重置时间')
  const { binding } = command
  const native = supported.get(surface)
  if (port && native && binding && binding.mode === surface) {
    const check = () => {
      signal.throwIfAborted()
      if (!sameBinding(port.current(), binding)) throw Error('当前工作区已切换，请重新查询')
    }
    check()
    const lease = await port.acquire(binding, command.text, randomUUID(), signal)
    try {
      check()
      if (lease.capabilities.has(native.inspect[0])) {
        read.push(native.inspect[1])
        if (lease.capabilities.has(native.edit[0])) change.push(native.edit[1])
      }
    } finally { lease.close() }
  }
  if (facts.count && !read.length) read.push(facts.names ? '列表数量和名称' : '列表数量')
  if (facts.breakdown) read.push('状态分布')
  if (facts.filters) read.push('当前筛选条件')
  if (facts.choices && !facts.filters) read.push('可选分类')
  const options: string[] = []
  for (const field of Object.keys(fieldNames) as InterfaceField[]) {
    const values = fields[field]
    if (!values || values.length < 2 || !values.every(v => Object.hasOwn(interfaceFields[field], v))) continue
    options.push(fieldNames[field])
  }
  if (options.length) change.push('切换' + options.join('或'))
  if (fields.search) change.push('搜索或清除搜索词')
  if (!change.length && !native && !read.length && facts.left && facts.right) change.push('展开或收起左右侧栏')
  if (!read.length && facts.tabs) read.push('已打开的右侧页签')
  if (!read.length && facts.theme) read.push('界面主题')
  return [page, read.length && '可以查' + read.join('、'),
    change.length ? '可以' + change.join('、') : '没有确认可用的修改操作'].filter(Boolean).join('。')
}
