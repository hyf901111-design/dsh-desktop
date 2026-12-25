import { standIns } from './identity'
import type { Feedback, Reply, Task } from './collaboration'
import type { FloorProgress } from './meeting'

// Fictitious, local-only example. No network client, account or contact is
// passed in here. The actors' real arrivals drive both parts of the example.
const parts = [
  [
    '松果',
    '安排演示',
    '建议用一份虚构的会议记录，现场把它改成行动清单。',
    '演示用 8 分钟，先圈出结论，再补齐负责人和时间。',
  ],
  [
    '小满',
    '明确主题',
    '选一个大家明天就能用的技巧吧。比如开完会，怎么让每件事都有下文。',
    '题目定为「让会议纪要变成行动」。每人带走一张可复用的行动表。',
  ],
  [
    '阿澄',
    '设计练习',
    '只看演示不容易记住，可以留时间让每个人自己写一条。',
    '练习题为「下周再看一版方案」，请补齐负责角色、截止时间和交付物。',
  ],
  [
    '谷雨',
    '控制时间',
    '午休时间短，开场尽量压缩到两分钟。',
    '开场 2 分钟，演示 8 分钟，练习 10 分钟，交流 7 分钟，收尾 3 分钟。',
  ],
  [
    '秋实',
    '准备问题',
    '如果记录里没有说截止时间，大家会怎么填？这可以是讨论的重点。',
    '交流时请两组各分享一条，重点讨论哪些信息还需要当事人确认。',
  ],
  [
    '小禾',
    '制作模板',
    '行动表里再加一列「如何验收」，可以减少理解偏差。',
    '模板包含行动、负责人、截止时间、验收方式，缺失字段写「待确认」。',
  ],
  [
    '星野',
    '安排场地',
    '两人一组就地讨论，不用搬桌椅，节省时间。',
    '使用会议室大屏，两人一组。远程同事可在共享文档里同步练习。',
  ],
  [
    '云朵',
    '起草邀请',
    '邀请里把时长写清楚，说明不需要提前准备材料。',
    '周五 12:30，带上好奇心来会议室。半小时练会把讨论变成可执行的清单。',
  ],
  [
    '南风',
    '核对示例',
    '练习素材最好完全虚构，避免投屏时带出内部项目。',
    '示例采用虚构的读书会筹备记录，不含真实姓名、客户和项目资料。',
  ],
  [
    '小树',
    '准备备选方案',
    '如果大屏连不上，纸质材料也能照常开展练习。',
    '准备一页纸，正面是虚构记录，背面是空白行动表。',
  ],
  ['知夏', '收集反馈', '结尾只问一个问题，大家更愿意回答。', '离场问题为「下一次会议，你会先确认哪一项？」。'],
  [
    '北辰',
    '跟进行动',
    '分享后把空白表和样例放在一起，方便大家下次复用。',
    '会后整理空白表、填写样例与待确认事项，交由主持人核对后分享。',
  ],
]
export const cast = standIns.map((a, i) => ({ ...a, name: parts[i][0] }))
const finalText = `周五午间分享会
让会议纪要变成行动

12:30–12:32　开场，介绍目标。
12:32–12:40　演示如何从一段虚构的读书会记录里提取行动。
12:40–12:50　两人一组，把「下周再看一版方案」改成可执行的任务。
12:50–12:57　两组展示，核对有哪些信息还缺当事人确认。
12:57–13:00　收集反馈，分享空白模板。

行动模板
做什么 ｜ 谁负责 ｜ 何时交付 ｜ 如何验收
未明确的字段标为「待确认」。

邀请文案
周五 12:30，来会议室用半小时练会把讨论变成行动清单。无需准备，现场有样例和模板。`

export class Rehearsal {
  task: Task
  private next = 1.6
  private clock = 0
  private arrived = new Map<number, number>()
  constructor() {
    this.task = {
      id: 'example-' + Date.now(),
      created: Date.now(),
      target: '*',
      mode: 'meeting',
      text: '策划一场 30 分钟的午间分享会',
      auto: true,
      writing: false,
      round: 'discussion',
      parts: cast.map((agent, i) => ({ id: 'proposal-' + i, agent, brief: parts[i][1], status: 'waiting' })),
    }
  }
  respond(change: Feedback) {
    const job = this.task
    const revision = (job.interventions?.length ?? 0) + 1
    if (job.id !== change.id || revision !== change.revision + 1) throw Error('演练进度已变化，请核对后再试。')
    const { parts: previous, discussion, minutes, assignedAt, summary, round } = job
    const edits = new Map(change.edits.map((e) => [e.agent, e.brief]))
    this.task = {
      id: job.id,
      created: job.created,
      text: job.text,
      mode: job.mode,
      target: '*',
      auto: true,
      writing: false,
      round: 'discussion',
      past: [...(job.past ?? []), { parts: previous, discussion, minutes, assignedAt, summary, round }],
      interventions: [
        ...(job.interventions ?? []),
        { id: change.request, at: Date.now(), revision, text: change.text, edits: change.edits },
      ],
      parts: previous.map((p, i) => ({
        id: 'proposal-' + revision + '-' + i,
        agent: p.agent,
        brief: edits.get(p.agent.id) ?? p.brief,
        status: 'waiting',
      })),
    }
    this.arrived.clear()
    this.next = this.clock + 0.7
  }
  // The rehearsal deliberately stays offline. Reflow its example agenda
  // for a changed duration, and carry explicit assignments into the sample.
  private schedule() {
    const changes = this.task.interventions ?? []
    const duration = changes.flatMap((v) => [...v.text.matchAll(/(\d{1,3})\s*分钟/g)]).at(-1)?.[1]
    const total = Number(duration) > 4 && Number(duration) <= 180 ? Number(duration) : 30
    const limits = [0, 0.08, 0.36, 0.72, 0.9, 1].map((p) => Math.round(total * p))
    for (let i = 1; i < 5; i++) limits[i] = Math.min(total - 5 + i, Math.max(limits[i - 1] + 1, limits[i]))
    const labels = ['开场', '演示', '练习', '交流', '收尾']
    const plan = labels.map((label, i) => label + ' ' + (limits[i + 1] - limits[i]) + ' 分钟').join('，')
    const notes = changes.map((v) => v.text).filter(Boolean)
    const revised = this.task.parts
      .filter((p, i) => p.brief !== parts[i][1])
      .map((p) => p.agent.name + ' · ' + p.brief)
    const report = [
      '周五午间分享会 · ' + total + ' 分钟',
      '让会议纪要变成行动',
      '',
      plan + '。',
      '用一段虚构的会议记录，两人一组，补齐行动、负责人、截止时间与验收方式。',
      ...(notes.length ? ['', '补充要求', ...notes] : []),
      ...(revised.length ? ['', '调整后的分工', ...revised] : []),
    ].join('\n')
    return { notes, report, total, plan, limits }
  }
  private sample(i: number, n: number) {
    const job = this.task
    if (!job.interventions?.length) return parts[i][n]
    const { notes, total, plan, limits } = this.schedule()
    const brief = job.parts[i].brief
    if (brief !== parts[i][1])
      return n === 2
        ? '我来负责「' + brief + '」，会按新要求调整。'
        : '更新后的任务清单已列入「' + brief + '」，按 ' + total + ' 分钟的流程核对。'
    if (i === 3) return (n === 2 ? '时间可以这样分配。' : '') + plan + '。'
    if (i === 0)
      return n === 2
        ? '按 ' + total + ' 分钟重新安排，先保留最重要的演示和练习。'
        : '演示用 ' + (limits[2] - limits[1]) + ' 分钟，展示一条完整的行动记录。'
    if (i === 1 && notes.length)
      return (
        (n === 2 ? '这条补充要放进目标里。' : '已加入本次活动要求。') +
        '「' +
        [...notes.at(-1)!].slice(0, 80).join('') +
        '」'
      )
    if (i === 7 && n === 3) return '周五 12:30，用 ' + total + ' 分钟把会议记录变成行动清单。'
    return parts[i][n]
  }
  advance(dt: number, progress: FloorProgress) {
    const job = this.task
    if ((progress.revision ?? 0) !== (job.interventions?.length ?? 0) || job.summary || job.stopped || dt <= 0)
      return false
    const now = (this.clock += dt)
    const stamp = () => Date.now()
    if (now < this.next) return false
    const reply = (i: number, n: number): Reply => ({
      ...job.parts[i],
      status: 'answered',
      answer: this.sample(i, n),
      answeredAt: stamp(),
    })
    if (job.round === 'discussion') {
      const order =
        job.interventions?.at(-1)?.edits.map((e) => job.parts.findIndex((p) => p.agent.id === e.agent)) ?? []
      const i = [...order.filter((i) => progress.present.includes(i)), ...progress.present].find(
        (i) => !job.parts[i].answer,
      )
      if (i !== undefined) {
        job.parts[i] = reply(i, 2)
        this.next = now + 2.38
      } else if (progress.present.length === cast.length) {
        job.round = 'minutes'
        this.next = now + 2.35
      } else return false
    } else if (job.round === 'minutes') {
      job.minutes =
        '主题定为「让会议纪要变成行动」。先用虚构记录演示，再两人一组练习。重点核对负责人、时间和验收方式，未确定的内容保留为待确认。'
      if (job.interventions?.length) job.minutes = this.schedule().plan + '。按最新补充和分工核对邀请、样例及行动表。'
      job.assignedAt = stamp()
      job.round = 'work'
      job.discussion = job.parts
      job.parts = job.parts.map(({ agent, brief }, i) => ({
        id: 'result-' + (job.interventions?.length ?? 0) + '-' + i,
        agent,
        brief,
        status: 'waiting',
      }))
    } else if (job.writing) {
      job.summary = job.interventions?.length ? this.schedule().report : finalText
      job.reportedAt = stamp()
      job.writing = false
    } else {
      for (const i of progress.seated) if (!this.arrived.has(i)) this.arrived.set(i, now)
      const i = progress.seated.find((i) => !job.parts[i].answer && now - this.arrived.get(i)! > 4.2 + (i % 3) * 0.8)
      if (i !== undefined) {
        job.parts[i] = reply(i, 3)
        this.next = now + 0.6
      } else if (job.parts.every((p) => p.answer)) {
        job.writing = true
        this.next = now + 2.6
      } else return false
    }
    return true
  }
}
