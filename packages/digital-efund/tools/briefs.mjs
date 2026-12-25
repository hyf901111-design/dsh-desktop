import { capacityPlan, pairedCounts } from './checks.mjs'

// First drafts must work before approval, without sending the task, profiles
// or roster to a model. Match the requested deliverable, not the job title.
const tests = /测试用例|验收测试|回归测试|测试清单|测试方案|测试计划|test cases?\b/i
// Explicit lack of records changes the deliverable. Avoid assigning
// everyone an impossible calculation that can then contaminate the minutes.
export function missingData(text) {
  return (
    /(?:没(?:有)?|尚未|并未|未|暂未)(?:提供|给出?|附上?|上传|拿到|收到|给到).{0,14}(?:数据|明细|资料|原文|记录|报表|清单|附件)|(?:数据|明细|资料|报表|记录|原文)(?:缺失|尚未提供|暂缺|未提供)/.test(
      text,
    ) &&
    /占比|排名|计算|统计|数量|金额|人数|次数|不能编|不可估|不(?:能|得|要)(?:估|猜|编)|缺数据|补充清单/.test(
      text,
    ) &&
    !/举例|允许估算|请估算|给出示例|用模拟|使用模拟|假设数据|虚构数据/.test(text)
  )
}
// Count only a continuous, explicit set of source IDs for single-label
// grouping. A feedback item can repeat an issue but must not count twice.
export function recordCount(text) {
  if (
    !/归类|分类|合并同类|按问题(?:整理|合并|去重)|按主题合并/.test(text) ||
    !/次数|频次|条数/.test(text) ||
    /多选|多标签|多类计|重复计数|可以重复|多次计入/.test(text)
  )
    return
  const circled = [...text.matchAll(/[①-⑳]/gu)].map((m) => m[0].charCodeAt(0) - 9311)
  const ids = circled.length
    ? circled
    : [...text.matchAll(/(?:^|[\s；;。:：])(\d{1,2})[.、)](?!\d)/g)].map((m) => Number(m[1]))
  if (ids.length >= 2 && ids.length <= 50 && ids.every((v, i) => v === i + 1)) return ids.length
}
const tracks = [
  {
    when: { test: (t) => !!recordCount(t) },
    check:
      '按用户想完成的动作与对象归类。相同目标下不同说法、不同原因合并为一类，不分开列。次数为该组原始记录数，每个编号只计一次。',
    roles: [
      '识别不同说法中的同一个问题，将它们的次数合并。每个类别按用户要求交付一行。',
      '独立核对近义内容，指出应合并到同一类的编号，并给出各类准确次数。',
      '按原记录逐项追溯漏计和重复计数，按用户要求给出每类的验收条件或说明。',
      '只核对每组是否对应同一个使用问题，不能因用词相似把不同需求混为一类。',
      '按题面指定格式给出简明的逐类结果，再核对总数。',
    ],
  },
  {
    when: { test: missingData },
    check:
      '原始资料尚未提供。只交付完成任务必需的最小补充清单。不得生成排名、示例数值、比例、虚构字段值或断言已完成核验。',
    roles: [
      '只给出完成原任务必须补充的字段清单。没有明细，不估计任何结果。',
      '只说明需要哪些时间、范围或分组字段，避免索取无关个人信息。',
      '指出为避免重复统计所需的标识或汇总口径，不推测实际数值。',
      '说明发起人可用哪种最简单的脱敏格式提供资料，不填样例数据。',
      '压缩为一条可直接发送的补充请求，只保留必要字段。',
    ],
  },
  {
    when: /交接(表|清单|记录)|整理.{0,8}(成表|表格|台账)|提取.{0,8}(字段|清单)|按列整理/,
    check:
      '按原始记录逐行输出表格，严格遵从列顺序与指定的缺失值写法。截止时间列只放日期、时间或期限，验收标准列放判断完成的条件或依据。缺失不得猜测。',
    roles: [
      '逐条提取事项和字段，按指定列顺序交付可直接使用的表格。',
      '独立核实每项的负责人和截止时间，只记录题面明确给出的人名与时间。',
      '核对每项的完成标准和未知字段，缺失信息严格使用指定占位词。',
      '检查每行是否串项、漏项、重复，给出纠正后的对应关系。',
      '仅提取原文中可以用作验收依据的信息，标明关联事项。',
    ],
  },
  {
    when: tests,
    check:
      '按原始规则和指定条数设计独立用例，逐条写明输入、操作和可断言的预期结果。要求严格早于、晚于、大于或小于时，用两端相等的具体输入验证拒绝。涉及撤销后复用时，要实际用相同条件重做并验证成功。除非用户指定正例，否则必须或禁止类需覆盖反例。',
    roles: [
      '按规则逐条设计测试，写明前置条件、输入和预期，严格控制条数。',
      '只设计边界用例，分别验证刚好满足和刚好越界。',
      '专查非法输入和拒绝路径，提供可复现的反例与预期。',
      '验证撤销、重试或状态切换后，原操作能否正确再次执行。',
      '从需求反查用例覆盖，列出每条规则最小可验证的样例。',
    ],
  },
  {
    when: /故障|异常排查|排障|排查|报错|根因|复现|告警|定位.{0,8}失败|incident\b/i,
    check:
      '已知事实只摘录任务原文里的观察记录，逐字核对提示和时间。把假设与事实分开，未经验证的原因不可下结论。',
    roles: [
      '按时间还原现象，给出最短排查路径和通过标准。',
      '逐项引用原始现象，说明能证明什么、不能证明什么。',
      '给出区分不同原因的验证步骤，写清每一步的观察结果意味着什么。',
      '设计可重复的复验步骤，覆盖成功、失败和恢复三种状态。',
      '分析影响范围与止损办法，注明何时需要升级处理。',
    ],
  },
  {
    when: /选择.{0,7}不同(?:的)?(?:场地|资源|房间|地点|人选|方案)|分别(?:选择|挑选|安排|分配).{0,7}(?:场地|房间|资源|地点|人选)|资源分配/,
    check:
      '先排除不可用及保留项，给每项需求单独匹配约束。只给选择与题面明确的依据，严禁假设条件可改变，不添加补救措施。',
    roles: [
      '逐项匹配可用选项，按每项任务的实际要求选定，保留项不可选。',
      '只核对入选项的原始条件，逐项写明是否符合要求，不假设能改善条件。',
      '检查有无重复占用或动用了保留项，逐项核验后明确结果，不自行增加限制。',
      '检查各项需要能否同时满足，找出资源冲突时才说明阻碍。',
      '按题面指定的格式与字数给出一版最终分配及直接依据。',
    ],
  },
  {
    when: /比选|优先选|选一个|二选一|取舍|决策|评选|对比.{0,8}方案|方案.{0,8}对比|比较.{0,12}方案|选型/,
    check: '先逐一应用所有硬条件，再在可行项中按偏好排序。没有可行项时明确说明，禁止放宽条件。',
    roles: [
      '给出推荐项和关键依据，逐项说明入选或被排除的原因。',
      '逐一核对各选项的硬约束，特别验证等于上下限的情形。',
      '独立寻找足以推翻首选项的反例，说明是否成立。',
      '只在符合条件的选项中比较成本、时间和实际收益。',
      '标出结论依赖的输入，说明哪项变化可能改变选择。',
    ],
  },
  {
    when: /起草|文案|写.{0,8}(邮件|通知|公告|邀请|讲话|发言稿|推文|信件)|润色|撰写|改写|翻译|成稿/,
    check: '只保留发起人提供的事实、时间、地点、对象和行动要求，不能添加承诺或准备事项。遵守文体和字数限制。',
    roles: [
      '按指定受众、文体和篇幅写出可直接使用的成稿。',
      '只做事实校对，逐项列出必须保留的原文信息和不可擅自增加的内容。',
      '站在收件人角度检查行动要求，给出准确、简短的替换句。',
      '精简一版，在字数限制内保留所有关键条件。',
      '检查时间顺序、称谓与语气，给出自然且无歧义的表述。',
    ],
  },
  {
    when: /议程|排期|流程表|时间表|日程|分段时长|流程安排|环节.{0,16}分钟|起止分钟|相对时间|每段起止|复盘会|分享会|培训安排|活动策划|活动安排|主持词|里程碑|项目计划/,
    check:
      '按最新要求锁定固定时段，再分配剩余时间。检查起止相接、各段时长、合计和已取消项目。未给开始时间时从第 0 分钟算起，不设具体钟点。不可行时明确冲突。',
    roles: [
      '按最新时长给出可用的时间表，逐段列起止点。下一段起点等于上一段终点，时长等于终点减起点。',
      '只复算用户指定的总时长、固定时段与剩余时间，用一行算式给出结果，无需另排时间表。',
      '只列出必须保留的环节及顺序，说明如何落实首尾要求，不额外增加流程。',
      '把关键环节拆成具体操作，给出每步完成的判断标准。',
      '在固定环节不变的前提下给出一套应对延误的调整方案。',
    ],
  },
  {
    data: true,
    when: /转化|到场率|出席率|通过率|完成率|成功率|占比|环比|同比|比率|增速|增长率|达成率|数据分析|统计|合计|总计|总额|汇率|总量|加权|复算|计算|预算|核算|成本|费用|花费|单价|百分比|均值|平均|销量|\d+\s*[%％]/,
    check:
      '从题面原数独立重算，不能采信多数答案。分组先分别求和再算总体比率，注意分子分母、整数上取整和单位，最后才舍入。总体比率要给出合计分子和分母。若要求改善比率，给出可验证的改进，不能仅建议增加数量。不可行时明确哪项硬约束需获准变更。',
    roles: [
      '从原始数值列出算式，完成计算后按题目要求交付结论。',
      '只做独立验算。按字段列出原始值、求和或取整过程及复核结果。',
      '按题面独立复核分母、单位与边界。给出核验依据，无误就确认，不能臆测他人犯错。',
      '按同一口径分项比较，说明排名或差异的具体依据。',
      '只基于已知数字给出优先行动和验证指标，不能推断未提供的原因。',
    ],
  },
  {
    when: /./s,
    check: '逐项对照原任务与最新补充，去掉重复内容。只保留有依据的结论和用户要求的交付物。',
    roles: [
      '交付一份可直接使用的完整初稿，覆盖用户的全部要求。',
      '提取影响结论的事实与约束，标明哪些假设无法核实。',
      '独立寻找一个会使方案失效的反例，给出具体修订。',
      '按优先级拆解执行步骤，标注依赖和完成标准。',
      '从使用者视角走一遍关键流程，给出带场景的改进。',
    ],
  },
]
const checks = [
  '用另一种方法独立求解，说明适用条件和取舍。',
  '列出最容易漏掉的例外情况及相应处理办法。',
  '区分必要与可选内容，交付满足硬性要求的最简版本。',
  '只核对信息来源，标出无法由现有材料支持的说法。',
  '从交付对象角度写出两个关键追问及有依据的答复。',
  '给出一组可直接用于验收的输入和预期结果。',
  '按先后顺序检查依赖，指出不可同时满足的条件。',
  '用一个具体情境验证结论，示例与已知事实要分开。',
  '检查容易引起误解的措辞，给出更准确的替代表达。',
  '复核范围与权限，指出不应承诺或代为执行的操作。',
  '设计失败后的补救步骤，说明触发条件和恢复标准。',
  '逐项对照交付格式、数量和篇幅，给出合规的定稿。',
]
export const trackFor = (text) => tracks.find((track) => track.when.test(text)) ?? tracks.at(-1)
export function rulesFor(text) {
  const rules = text
    .match(/(?:规则|验收条件|验收标准)(?:如下|包括|为|是)?[：:\s]*([^。！？!?]{1,480})(?:[。！？!?]|$)/)?.[1]
    ?.split(/[，,；;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
  if (rules?.length >= 2 && rules.length <= 12) return rules
}

// A one-rule/one-case mapping is only appropriate when the requested
// number matches the explicit list. Do not override a user's test strategy.
export function acceptancePlan(input) {
  const text = input.normalize('NFKC')
  if (
    !tests.test(text) ||
    /只(?:写|要|做|测|验证).{0,5}(?:正例|反例|正向|负向|正常|异常|失败|成功)|正向用例|负向用例/.test(text)
  )
    return
  const rules = rulesFor(text)
  const count = text.match(
    /(?:^|[^\d])(\d{1,2})\s*(?:条|个|组|项)(?:可执行的?|独立的?|完整的?)?(?:验收)?(?:测试)?用例/,
  )
  if (!rules || Number(count?.[1]) !== rules.length) return
  const adjacent = rules.some((s) => /允许|可以/.test(s) && /首尾相接|首尾衔接|相邻/.test(s))
  return rules.map((rule, index) => {
    let goal = '用一个独立输入验证该规则，写出具体预期。'
    let reject = false
    if (/不能|不得|禁止|不允许/.test(rule)) {
      goal =
        adjacent && /重叠/.test(rule)
          ? '令第二段的开始时间严格位于第一段内部，确保实际重叠。仅端点相接合法，不可用于本反例。期望拒绝。'
          : '构造实际发生此禁止行为的输入，期望明确拒绝，写明原因。'
      reject = true
    } else if (/(?:早于|晚于|大于|小于|高于|低于)/.test(rule) && !/不[得能]?|等于|允许|包括|含/.test(rule)) {
      goal = '两端恰好相等，输入具体边界值，期望拒绝。'
      reject = true
    } else if (/后.{0,8}(?:可|允许|能|重|再|恢复)/.test(rule)) {
      goal = '实际执行前置操作，再用完全相同的输入重做一次，写出重做结果。'
    } else if (/允许|可以|可用/.test(rule)) goal = '构造恰好符合该条件的输入，验证操作成功。'
    return { number: index + 1, rule, goal, reject }
  })
}

// Do not ask a roomful of people for the same calculation. Split only
// explicitly named counts. With fewer seats than groups, cover every row
// once before allocating any cross-checks. Keep the preview under 240 chars.
function countBriefs({ left, right, groups }, size) {
  const seats = Math.max(1, Math.min(groups.length, size - 1))
  const focus = Array.from({ length: seats }, (_, i) => {
    const rows = groups.filter((_, j) => j % seats === i)
    const names = rows.map((name) => '「' + name + '」').join('、')
    const scope =
      names.length <= 128
        ? names + (rows.length === 1 ? '一组' : '各组')
        : '序号为 ' + rows.map((_, j) => i + 1 + j * seats).join('、') + ' 的各组'
    return '只核算' + scope + '的' + right + '÷' + left + '，逐组列出分子、分母和比率。'
  })
  return [
    '负责总体结论。用总数分别列出' + right + '与' + left + '，给出总体比率及一条算式。',
    ...focus,
    '只汇总各组的' + right + '，用一行加法给出总数。',
    '只汇总各组的' + left + '，用一行加法给出总数。',
    '按比率从高到低排序，只说明首尾相差多少个百分点。',
    '按' + right + '的绝对数量比较各组，说明数量最高的组是否也是比率最高的组。',
    '从各组占总' + left + '的权重独立复算，说明为什么不能直接平均各组比率。',
    '只核对分母的选择，根据字段含义解释先后关系，勿假设题面外的数据。',
    '列出各组' + left + '与' + right + '之差，反向校验总数能否对上。',
    '只核对总体比率的百分数精度，给出保留两位小数的值。',
    '从各组数据核对总体比率是否落在最高值和最低值之间，说明核对结果。',
    '只检查数据能否支持因果判断，明确可直接得出的事实。',
    '逐组检查' + right + '是否超过' + left + '，逐行比较原数，勿推测原因。',
    '对照题目逐项检查交付字段，指出最容易漏掉的一项并补上它的值。',
    '复核单位与表述，只写一句包含实际数量的比较结论。',
    '按要求精简成一句话，只陈述已知总数与分组结果，勿推断原因。',
  ]
}

const capacityBriefs = [
  '说明按给定总需求和容量上限最少需要多少个单位，核算最低费用，判断原要求能否全部满足。',
  '只根据所需单位数量与单价，独立复算最低成本、预算余额或缺口，写清单位。',
  '只比较实际需求与所需单位能容纳的总量，算出余量。最高容量不要求满载。',
  '验证少用一个单位是否足够，用不等式说明所需数量是否最少。',
  '核对现有约束下可执行的下一步。如有冲突，先暂停并请发起人确认，不能自行放宽条件。',
]

export const wantsAdvice = (text) =>
  /改进建议|优先改善|首要建议|改进措施/.test(text) &&
  !/(?:不要|无需|不需要|不用|不得|取消|去掉|删除|禁止|不含)[^，,。；;\n]{0,8}(?:建议|措施|改善)/.test(text)

export function briefsFor(text, size, suggestions) {
  const track = trackFor(text)
  const records = !suggestions && recordCount(text)
  const counts = !suggestions && size > 1 && track.data && pairedCounts(text)
  const capacity = !suggestions && !counts && size > 1 && track.data && capacityPlan(text.normalize('NFKC'))
  const primary =
    suggestions ?? (counts ? countBriefs(counts, size) : capacity ? capacityBriefs : track.roles)
  if (counts && wantsAdvice(text))
    primary[0] += '结合组间差距提一个具体排查动作，说明优先理由和衡量办法，不能假设原因或设定新数值。'
  const rules = !suggestions && track.when === tests ? rulesFor(text) : undefined
  return Array.from({ length: size }, (_, i) => {
    const review = i - primary.length
    const extra =
      review >= checks.length ? primary[Math.floor(review / checks.length - 1) % primary.length] + ' ' : ''
    let content = primary[i] ?? extra + checks[review % checks.length]
    if (i > 0 && rules && i <= rules.length) {
      const focus = rules.filter((_, index) => index % (size - 1) === i - 1).join('；')
      if (focus.length <= 130)
        content =
          '只为这些规则各写一条带输入和预期的测试：' +
          focus +
          '。严格大小关系用等值反例验证拒绝，状态恢复后以原输入实际重试。'
    }
    if (records && content.length < 165)
      content += '原始记录仅有编号 1 到 ' + records + '，次数之和必须为 ' + records + '，不能自行添加编号。'
    return '分工 ' + (i + 1) + '/' + size + ' · ' + content
  })
}
