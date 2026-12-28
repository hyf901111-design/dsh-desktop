import { capacityPlan, pairedCounts } from './checks.mjs'
import { priceAndNotice, wantsNotice } from './notices.mjs'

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
// A meeting title alone doesn't make a cost calculation a timetable.
const timedMeeting = (text) =>
  /例会|周会|晨会/.test(text) && /分钟|小时|总长|时长|起止|时段/.test(text)

// “决策” can be an agenda item rather than a request to compare options.
function wantsChoice(text) {
  if (/比选|优先选|选一个|二选一|取舍|评选|对比.{0,8}方案|方案.{0,8}对比|比较.{0,12}方案|选型/.test(text))
    return true
  return (
    /决策/.test(text) &&
    !/议程|日程|议题|每段起止|会议时间表/.test(text) &&
    !timedMeeting(text) &&
    !wantsNotice(text)
  )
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
  // A requested decision, study or set of questions can mention a fault
  // without asking the team to troubleshoot it. Assign the output first.
  {
    when: /试点实验|试点方案|对照实验|试验设计|实验设计|设计.{0,10}(?:对照试验|验证实验|小规模试验)|[Aa][\s/]*[Bb]\s*(?:实验|试验)/,
    open: true,
    experiment: true,
    check:
      '随机分配可比样本，对照组维持原样，实验组只改一项。按原始记录同一标准逐组核验，不能挑样本。严格沿用题面给定的期限和门槛。若未指定，建议事先约定观察周期和判据，用两组指标直接比较，不凭空给出百分比。明确何时继续、何时停止，不能编造已有结果。',
    roles: [
      '设计对照与试验两组的具体做法，只改变待验证因素，其他条件相同。优先利用现有工具。',
      '只定义结果指标的分子、分母和核实方法。以完整原始记录为基准，明确识别目标事件的办法，切勿只统计经过筛选的样本。',
      '说明如何不挑样本地分组及何时判断。给出具体观察期，若无指定请明确标为建议。按两组同一指标的高低或题面给定的门槛判断，不擅定百分比。',
      '构造能识别假改善的反例，给出不增加开发工作的校正办法。',
      '从执行者角度描述用现有工具记录和复核一次样本的步骤。',
    ],
  },
  {
    when: /访谈(?:问题|提纲|脚本|大纲)|开放(?:式)?(?:问题|访谈|提问)|采访提纲/,
    open: true,
    check:
      '按指定数量交付可直接提问的问题。首问只请对方回忆最近一次具体任务。把研究目的留给访谈者，不能假定对方用过或没用过某种产品。后续依次追问做法、选择依据、结果。要求开放提问时，以“怎样”“当时做了什么”“如何选择”发问。禁止“是否”“有没有”和“吗”，不预设问题，不给选项，不能重复问同一件事。',
    roles: [
      '从受访者最近一次具体经历切入，拟出完整的问题顺序，让从未使用过该产品的人也能回答。',
      '只问动作和选择依据。给出能让对方自然描述过程的具体追问，不提供任何选项。',
      '从未用过该功能的受访者角度独立改写。去除暗示失败、预设困难或仅需回答是和否的问句。',
      '用一句中立追问引出真实结果及后续行动，不暗示需要改善。',
      '从主持人角度检查每个问题只问一件事，给出更口语的版本。',
    ],
  },
  {
    when: /反对意见|反方观点|最强反驳|支持和反对|优先级排序|唯一目标|权衡利弊/,
    open: true,
    check:
      '清楚给出选择和材料支持的理由。提出真正支持另一种选择的论据，正面回应它并承认放弃的收益。理由只依据原始事实和给定的时间预算。先核实备选各自的真实优势。只用题面明确的资源、工时与已观察到的问题，不能假定多个选项互为前提，不能保证结果。按“理由一、理由二、反对意见、回应”分别写清，优先遵守用户指定的格式。',
    roles: [
      '提出首选。第一句说明该选项解决的具体问题，第二句核验能否在已有资源和时间内完成。',
      '站在不同立场为最有竞争力的备选辩护。直接讲它的实际好处和放弃它的代价。',
      '替决策者回应最强异议，承认取舍，剔除题面没有的严重程度、范围或收益承诺。',
      '在相同资源和时间限制下核算每个选项的机会成本。',
      '指出足以改变优先级的关键信息，不把缺失信息当作事实。',
    ],
  },
  {
    when: /起名|取名|命名(?:方案|创意)|(?:个|组|款).{0,7}(?:名字|名称)/,
    open: true,
    check:
      '给出易懂、读起来顺口、含义各异的名字。若需要配文，每行采用“名字　说明”格式，用具体动词告诉读者怎么用，说明中保留指定词，不自行设定截止期限、责任或审批要求。不要写口号、宣传语或解释命名思路。',
    roles: [
      '按核心动作取一个直观的短名。若有说明，写出使用者怎么做、能得到什么。',
      '从使用者能拿到的具体结果取名，优先使用日常用语，遵守配文限制。',
      '从具体使用场景提出全新名字。让第一次使用的人看懂用途，不增加题面外的要求。',
      '逐个核对必含字词、禁用字词和长度，给出合规候选。',
      '检查名称是否易混淆或容易读错，提供更自然的替代名。',
    ],
  },
  {
    when: /玩法|脑暴|头脑风暴|创意点子/,
    open: true,
    check:
      '创意要有实质差别。逐个交付可直接使用的候选，按用户要求每项一行，保留必含词，不重复约束、不自评。只用题面已有条件，不能新增时间、权限、承诺或参与要求。名称和配文面向实际使用者，说明具体动作和用途。',
    roles: [
      '用最直观、易懂的方式给出可直接采用的候选，先保证首次参与者一看就会做。',
      '围绕操作步骤或参与者如何配合，另想一个具体候选，要有明确动作和结果，不能简单换词。',
      '从共同目标或可观察的结果出发独立创作，避免照搬他人思路。严格遵守每项限制。',
      '逐项找出执行困难或容易误解之处，只给出能当场使用的替代版本。',
      '检查候选之间的差异，提出一个采用不同机制的新选项。',
    ],
  },
  {
    when: /(?:分工|并行|每岗|各岗位).{0,50}(?:交给谁|交付物|怎样验收|验收方式)|交给谁.{0,18}验收/,
    open: true,
    handoff: true,
    check:
      '按岗位专长分配。每岗一行，逐行写清岗位、交给哪个岗位、交付物和可现场验证的验收动作。各项应能立即并行启动，组合起来必须能实际走完任务要求的流程。演示时必须有可操作的版本，不能只做静态说明。缺少依赖时注明模拟了什么、仍未验证什么。',
    roles: [
      '按岗位各列一项马上能做的事，逐个指明接收人和产物。涉及软件演示，界面开发者负责能运行、可逐步操作的版本。',
      '逐岗设计收件人能亲手验证的验收动作和可观察的通过条件。',
      '找出不能并行的依赖，改用已具备的条件推进。写一句应主动披露的演示边界。',
      '从接收方检查各份交付如何拼接，找到最小接口约定。',
      '按实际演示顺序检查关键步骤，指出交付物缺口及可行替代。',
    ],
  },
  {
    when: /整理.{0,12}(?:会议纪要|讨论记录|本次讨论)|(?:会议记录|会议纪要|已决定).{0,20}(?:待确认|待核实|下一步)/,
    open: true,
    check:
      '只用原文，按用户指定的栏目整理。区分已决定、提议和待定项，暂未确定的事项不能任选一个结论。完整保留原文给出的责任人、后续动作和接收方。',
    roles: [
      '提取最后明确确认的决定，逐条核对是否被后续发言推翻。',
      '只找没有定论或意见不一致的事项，不替当事人决定。',
      '只按原文提取后续动作、负责人和向谁反馈，缺失时不猜。',
      '按要求整理为可直接发出的全文，删去重复信息。',
      '检查每条结论有无记录可追溯，剔除推测和擅自补充。',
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
    when: { test: wantsChoice },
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
    writing: true,
    when: {
      test: (text) =>
        wantsNotice(text) ||
        /起草|文案|写.{0,12}(邮件|讲话|发言稿|推文|信件)|润色|撰写|改写|翻译|成稿/.test(text),
    },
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
    schedule: true,
    when: {
      test: (text) => /议程|例会|周会|晨会|议题|复盘会/.test(text) &&
        !/(?:\d|[一二两三四五六七八九十半])\s*(?:分钟|小时|时[段至点]|点|:\d\d|元)|时长|限时|时间表|起止|倒计时|预算|费用|成本/.test(text.normalize('NFKC')),
    },
    check: '按发起人给出的议题、负责人和交付要求组织议程。责任人或时间缺失时写待确认，不编造姓名、时长或具体钟点。后续指定了时长时再排时间。',
    roles: [
      '整理议题和讨论顺序，列出每项要解决的问题和预期结论。仅在发起人给出时长后再安排起止时间。',
      '逐项核对议题负责人和交付内容，未明确的人员标为待确认，不猜人名。补充时长后复核各段衔接，不能擅自平均分配。',
      '区分会上需要决策的事项与只需同步的信息，列出还缺少的材料。',
      '整理会后待办和跟进方式，缺少截止日期时标为待确认。',
    ],
  },
  {
    schedule: true,
    when: {
      test: (text) =>
        timedMeeting(text) ||
        /议程|排期|流程表|时间表|日程|(?:活动|会议|培训|讲座)(?:的)?(?:时间段|起止时间)|分段时长|流程安排|环节.{0,16}分钟|起止分钟|相对时间|每段起止|复盘会|分享会|培训安排|活动策划|活动安排|主持词|里程碑|项目计划/.test(text),
    },
    check:
      '按最新要求锁定各环节的指定时长和固定时段，再分配剩余时间。整场起止单独标为“整场时间”，不能算作一个环节。只交付指定内容，不增加考核标准或未给出的指标。检查起止相接、各段时长、合计和已取消项目。未给开始时间时从第 0 分钟算起，不设具体钟点。不可行时明确冲突。采用一套时间划分，按各段起止点核算时长，不能把平均值当成每段的实际时长。',
    roles: [
      '按最新时长给出可用的时间表，逐段列起止点。下一段起点等于上一段终点，时长等于终点减起点。',
      '只复算用户指定的总时长、固定时段与剩余时间，用一行算式给出结果，无需另排时间表。未指定等分时不按段数平分总时长。',
      '只列出已指定的环节名称和先后顺序，按原时长逐项核对，不得擅自增删。',
      '逐段核实起止和衔接，检查遗漏、空档或重叠。只报告核对结果，不增加议题、指标或规则。',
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
      '只对照原题检查遗漏、矛盾或未经证实的说法，提出可直接采用的修改。',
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
// A closed list of roles in the task describes the handoff, not the
// identities of the assistants. Do not infer a role from an assistant's name.
export function trackFor(text) {
  const track = tracks.find((track) => track.when.test(text)) ?? tracks.at(-1)
  if (!track.handoff) return track
  const group = text.match(
    /(?:团队|小组|项目组)(?:里|中)?(?:有|包含|包括|分为|由|只有)\s*([\p{L}、和与\s]{3,66}?)\s*([2-9二两三四五六七八九])\s*个(?:岗位|角色)/u,
  )
  if (!group) return track
  const count = Number(group[2]) || '〇一二三四五六七八九'.indexOf(group[2].replace('两', '二'))
  const names = group[1].split(/、|和|与/).map((s) => s.trim())
  if (names.length !== count || new Set(names).size !== count || names.some((s) => !/^\p{L}{1,10}$/u.test(s)))
    return track
  return {
    ...track,
    check:
      track.check +
      '逐行按“负责岗位 → 接收岗位　产物　验收动作”填写，交付方依次为' +
      names.join('、') +
      '。接收方从这份名单的其他岗位中选，除非题面明确指定了外部接收人。请删去擅自设置的工具和性能门槛。',
    namedRoles: names,
    roles: names
      .map(
        (name) =>
          '只负责“' +
          name +
          '”这一岗的交付。给出符合该岗位专长的产物、接收岗位和现场验收动作。以已知条件为限，不假定缺失条件已经具备。',
      )
      .concat(track.roles.slice(1)),
  }
}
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

// Keep a request for a specific group ahead of an inferred priority. Only
// compare the paired counts which were unambiguously parsed from this task.
export function adviceFocus(text, counts = pairedCounts(text)) {
  if (!counts || !wantsAdvice(text)) return ''
  const rates = counts.ratios.map((r) => r.value / r.base)
  const low = Math.min(...rates)
  const tail = text
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .replace(/[\p{L}][\p{L}\d_-]{0,10}?\s*:?\s*\d+\s*\/\s*\d+/gu, '')
  if (low === Math.max(...rates))
    return '各组比率持平，不能指定落后组。只在存在差距时才需建议的，说明持平后结束。'
  const named = counts.groups.some((g) => tail.includes(g))
  const lowest = counts.groups.filter((_, i) => rates[i] === low)
  const infer =
    !named && lowest.length === 1 && !/越低越好|降低|压低|减少|削减|成本|质量|抽检|合规|风控/.test(text)
  const group = infer ? '如未指定，优先看比率最低的「' + lowest[0] + '」。' : ''
  return (
    '按题目指定对象提建议。' +
    group +
    '只提一个可实际尝试的流程改动，说明理由和衡量办法，以原指标对照复验。不猜原因、不虚构人数或目标值。'
  )
}

// A schedule and a cost calculation are separate deliverables, even when
// only two people participate. Exact, unambiguous role labels may guide the
// preview. Never reorder recipients or use user-suggested text as a label.
function scheduleBriefs(text, track) {
  if (
    !/\d+\s*(?:元|块钱)|[¥￥]\s*\d/.test(text) ||
    !/(?:预算余额|结余|缺口|(?:预算|经费)(?:余量|是否|够不够)|剩余预算|总(?:费用|价|额|成本|开支)|合计费用|(?:计算|核算|复核|估算|列出).{0,10}(?:费用|预算|开销|成本|支出))/.test(
      text,
    ) ||
    /(?:不必|不要|不用|无需|不再|不含|不考虑|忽略|省略|取消).{0,8}(?:费用|预算|开销|成本|经费)/.test(text)
  )
    return
  return [
    '只核对整场起止时间和各指定时段。全程包含固定环节，按题面列出时间段。',
    '只核算所需数量、总费用与预算余额或缺口，列明算式和单位。请省略其他成员负责的时间安排。',
    ...track.roles.slice(1),
  ]
}

const noticeBriefs = [
  '只写可发给参与者的通知正文。点明活动，邀请大家参与。时间和地点未定就省略。费用另有人核算。',
  '只核算总费用和预算余额或缺口，列出算式及单位，核对题目中的单价与数量。',
  '独立复算金额。区分预算上限和实际支出，并核实是否超预算。',
  '对照原题核对通知中的每项事实及篇幅，去掉未经确认的时间、地点和承诺，交付精简成稿。',
  '从收件人角度优化通知措辞，突出主题和已明确的行动，不补写未提供的信息。',
]

function matchSeats(agents, briefs, { schedule, pricing }) {
  const tagged = (pattern) =>
    agents.flatMap(({ name, owner }, i) => (pattern.test(name) || pattern.test(owner) ? [i] : []))
  const time = tagged(/^(?:日程|议程|时间)(?:安排|规划|协调|管理)(?:席|岗|助手|专员|智能体)?$/)
  const cost = tagged(/^(?:预算|费用|经费|成本)(?:核算|管理|测算|复核)(?:席|岗|助手|专员|智能体)?$/)
  if ((schedule && time.length > 1) || (pricing && cost.length > 1) || time.some((i) => cost.includes(i)))
    return briefs

  // The schedule template puts timing first. The priced templates put
  // cost second. Swap only the briefs involved, leaving other duties alone.
  const order = briefs.map((_, i) => i)
  function assign(slot, seat) {
    if (seat === undefined) return
    const from = order.indexOf(slot)
    order[from] = order[seat]
    order[seat] = slot
  }
  if (schedule) assign(0, time[0])
  if (pricing) assign(1, cost[0])
  return order.map((i) => briefs[i])
}

export function briefsFor(text, size, suggestions, agents) {
  const track = trackFor(text)
  const records = !suggestions && recordCount(text)
  const counts = !suggestions && size > 1 && track.data && pairedCounts(text)
  const capacity = !suggestions && !counts && size > 1 && track.data && capacityPlan(text.normalize('NFKC'))
  const notice = track.writing && !suggestions && size > 1 && priceAndNotice(text)
  const mixed = notice
    ? noticeBriefs
    : track.schedule && !suggestions && size > 1 && scheduleBriefs(text, track)
  const primary =
    suggestions ??
    (counts
      ? countBriefs(counts, size)
      : capacity
        ? capacityBriefs
        : track.namedRoles?.length > size
          ? Array.from(
              { length: size },
              (_, i) =>
                track.namedRoles.filter((_, n) => n % size === i).join('、') +
                '各给一项，写明交付物、接收岗位和可操作的验收办法。',
            )
          : mixed || track.roles)
  if (counts) primary[0] += adviceFocus(text, counts)
  const rules = !suggestions && track.when === tests ? rulesFor(text) : undefined
  const contents = Array.from({ length: size }, (_, i) => {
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
    return content
  })
  const matched =
    !suggestions && size > 1 && agents?.length === size && (track.schedule || capacity || notice)
      ? matchSeats(agents, contents, { schedule: !!track.schedule, pricing: !!(mixed || capacity) })
      : contents
  return matched.map((content, i) => '分工 ' + (i + 1) + '/' + size + ' · ' + content)
}
