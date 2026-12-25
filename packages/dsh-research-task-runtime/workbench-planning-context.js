// Also serialized into the renderer. This describes the proposed information
// structure before the model responds; only a submitted plan creates cards.
export function generalFuturesWorkbench(request) {
  return typeof request==='string' && /^(?:(?:请|帮我|给我|为我|我想|我需要|生成|搭建|创建|构建|制作|做|一个|一套|国内|中国|商品|\s)+|(?:please\s+)?(?:build|create|generate)\s+(?:an?\s+)?)?(?:期货(?:及其|及|与|和|和其)?衍生品|商品期货|期货|futures)(?:市场)?\s*(?:研究|分析|research)?\s*(?:工作台|看板|dashboard|workbench)[。.!！\s]*$/iu.test(request.trim())
}

export function taskManagementRequest(request) {
  return typeof request==='string' && /交付|项目|任务|事项|工单|milestones?|deliverables?|project|tasks?/iu.test(request) &&
    /负责人|经办人|执行人|指派|assignees?|owners?/iu.test(request) &&
    /阻塞|待办|完成|状态|逾期|临期|里程碑|blocked|status|due dates?/iu.test(request)
}

export function initialWorkbenchInformationPlan(request, english = false) {
  if (typeof request !== 'string' || !request.trim()) return ''
  const text = request.normalize('NFKC')
  const say = (zh, en) => english ? en : zh
  const portable = /(?:整页|网页|HTML\s*文件).{0,6}(?:带走|下载|导出)|(?:导出|下载|带走|保存).{0,8}(?:网页|HTML\s*文件)|生成.{0,8}(?:独立网页|网页文件|HTML\s*文件)|\b(?:portable|downloadable|standalone)\s+(?:web\s?page|HTML)\b/iu.test(text)
  const sharedInputs = /改.{0,10}(?:计算|重算|就能算|联动)|共享(?:参数|输入)|参数联动|\b(?:recalculate|shared inputs?)\b/iu.test(text)
  if (portable && sharedInputs && !/不要|禁止|不需要|取消|\b(?:without|do not)\b/iu.test(text)) {
    return /预算|人均|\bbudget\b/iu.test(text)
      ? say('会把可改的预算项、人数和方案对比放进同一张网页。改动输入就能核对新的总价与人均费用，也可以从看板下载整页。', 'I’ll put the editable costs, group size and scenarios on one downloadable page so you can compare totals and per-person costs as you change the inputs.')
      : say('会把共用的输入、计算和比较结果放在同一张可交互网页中，在看板内操作，也可以下载整页。', 'I’ll put the shared inputs, calculations and comparisons on one interactive page that you can use on the board and download.')
  }
  if (/附件|上传|原型|仅用|只用|只根据|仅根据|离线|不联网|禁止联网|\.xlsx?\b|\.csv\b|\.docx?\b|\.pdf\b|\b(?:offline|attached|uploaded|prototype)\b/iu.test(text)) {
    return say('先从指定材料提取对象、指标和来源。按这次要求组织图表和明细，并保留原始依据。', 'I’ll extract the subjects, measures and sources from the specified material, arrange the charts and details as requested, and retain the original evidence.')
  }
  if (/禁止|不要|不需要|仅限|只需|只看|只做|只要|仅做|\b(?:only|exclude|without|do not)\b/iu.test(text)) return ''
  if (/交付|项目|工单|project|deliverables?/iu.test(text)&&/负责人|assignees?|owners?/iu.test(text)) {
    return say('会先汇总临期和卡住的事项，再用一份可按状态或负责人筛选的清单查看进度。已有日期的里程碑和有依据的风险单独保留。', 'I’ll put upcoming and blocked work first, then provide a single status and owner view. Dated milestones and documented risks will stay available for review.')
  }
  if (/(?:调调|调整|改改|改动|改一下|修改|adjust|change)/iu.test(text) &&
      /比(?:较|比|两)|对比|比较|compare/iu.test(text) && /差多少|差额|划算|成本|费用|总价|人均|difference|cost/iu.test(text)) {
    return say('会把各方案的可调输入放在同一个比较工具里。改动一个数字，就能看到总额和方案间的差额怎样变化。', 'I’ll put the scenarios and their editable inputs in one comparison tool so you can see how each adjustment changes the totals and their difference.')
  }
  const futures = /期货|\bfutures\b/iu.test(text)
  const specialized = /期权|股指|中金所|大商所|郑商所|广期所|外盘|境外|海外|盘中|分钟|分时|历史|回测|回放|[12]\d{3}年|\b(?:CME|CFFEX|DCE|CZCE|GFEX|intraday|historical|options)\b/iu.test(text)
  const broadFutures = generalFuturesWorkbench(text)
  const ideas = []
  if (/待办|任务清单|\b(?:to-do|todo|checklist)\b/iu.test(text)) {
    ideas.push(say('先把待办整理成可添加、勾选的清单。已给出的事项直接放进去，空清单可以从第一件事开始填。', 'I’ll set up a checklist you can add to and mark complete, starting with any tasks you supplied.'))
  }
  if (futures) {
    ideas.push(!specialized && (broadFutures || /上期所|能源中心|上海期货交易所/iu.test(text))
      ? say('行情先按品种比较近远月结算价，再切到持仓分布或逐合约明细；上期所和能源中心这部分按交易日报更新。', 'For SHFE and INE, I’ll organize daily settlements by product, with a maturity curve, open interest and contract details in the same card.')
      : say('行情先区分市场、合约和所需时点，再用同口径的价格或持仓做对照；每张行情卡会注明数据日期。', 'I’ll match each market and contract to the requested dates, then compare like-for-like prices or open interest and label each observation date.'))
  } else if (/汇率|美元(?:兑|换)人民币|\b(?:USD\s*[/／]\s*CNY|exchange rates?)\b/iu.test(text)) {
    ideas.push(say('先核对货币对、报价方向和数据频率，把最近一次报价和历史走势放在一起，并标出报价日期。', 'I’ll check the currency pair, quote direction and frequency, and show the latest dated observation alongside its history.'))
  } else if (/比较|对比|排名|排行|筛选|compare|rank/iu.test(text)) {
    ideas.push(say('先统一对象、单位和统计区间，用排序图定位差异，再从明细核对数值。', 'I’ll align the subjects, units and dates, show differences in a ranked comparison, and keep the values available for inspection.'))
  } else if (/趋势|走势|时序|历史|监测|监控|trend|monitor/iu.test(text)) {
    ideas.push(say('先确定跟踪指标、时间范围和数据频率，趋势图与逐期明细共用同一组记录。', 'I’ll identify the measure, date range and update frequency, then use the same observations for the trend and the period-by-period detail.'))
  }
  if (/关系|结构图|架构|路径|产业链|传导|hierarchy|relationship/iu.test(text)) {
    ideas.push(say('对象之间的层级或传导关系用关系图呈现，保留每条关系的依据。', 'I’ll map the hierarchy or transmission paths and keep the evidence behind each relationship.'))
  }
  const newsBrief = /早报|晨报|晚报|\b(?:morning|evening) brief(?:ing)?\b/iu.test(text) && /更新|原文|头条|每天|每日|链接|\b(?:daily|update|links?|headlines)\b/iu.test(text)
  if (broadFutures || newsBrief || /资讯|新闻|要闻|公告|舆情|news|headlines|announcements/iu.test(text)) {
    ideas.push(say('同一主题的新闻事件集中浏览，点标题可读原文。持续跟踪时使用可搜索、可刷新的列表。', 'I’ll group news on the same topic into a searchable, refreshable feed with dated entries and links to the originals.'))
  }
  return ideas.join(english ? ' ' : '')
}

// Match decisions and available evidence, not a person's job title. These
// suggestions accompany the planning model only; they never authorize sources
// or add a panel to a user's submitted plan.
function fundDecisionGuidance(request) {
  if (typeof request !== 'string' || !request.trim()) return ''
  const text = request.replace(/```[\s\S]*?```/gu, '').split(/\r?\n/u)
    .filter(line => !/\|.*\|/u.test(line)).join(' ')
  const views = []
  if (/目标|预算|\b(?:target|budget)\b/iu.test(text) && /净申购|保有量|管理规模|管理费|销售额|募集额|\b(?:net sales|net flows?|AUM|management fees?)\b/iu.test(text)) {
    views.push('经营复盘按产品或渠道并列同一期间、同一单位的实际与目标，可用 content 的 groupedBar 保留完整明细。涉及期初期末规模时，只有净申赎、估值等变动能与期末勾稽才用 waterfall。')
  }
  if (/基准|\bbenchmark\b/iu.test(text) && /配置|权重|超配|低配|行业偏离|\b(?:weights?|allocation|overweight|underweight)\b/iu.test(text)) {
    views.push('组合与基准按同一披露日、同一行业分类对齐。权重配对比较可用 groupedBar，突出两端偏离可用 dumbbell；只有组合权重时呈现已有分布。')
  }
  if (/限额|越限|超限|\b(?:limits?|breaches)\b/iu.test(text) && /敞口|风险|集中度|久期|流动性|\b(?:risk|exposure|duration|liquidity)\b/iu.test(text)) {
    views.push('实际敞口与对应限额按产品、日期和计量单位配对。异常清单保留规则、观测值与限额；只有来源提供概率与影响评级时才绘制风险矩阵。')
  }
  if (/财报|业绩会|业绩说明会|\bearnings\b/iu.test(text) && /披露日|日程|日历|催化|排期|\b(?:calendar|schedule|catalysts?)\b/iu.test(text)) {
    views.push('有明确披露日期的财报或业绩会按时序呈现，用 calendar 或 timeline 保留公司、事件、预计或已确认状态和公告出处。日期未定的事项单列。')
  }
  if (/客户|渠道|销售|\b(?:clients?|sales|distribution)\b/iu.test(text) && /转化|漏斗|\b(?:conversion|funnel)\b/iu.test(text)) {
    views.push('同一批客户、相同观察窗口、前后包含的阶段人数可用原生 funnel。分母或人群不一致时并列原始计数，保留各自口径。')
  }
  return views.length ? '\n【业务视图】以用户指定的范围和图形为先，依据本次可读的资料选择适用项。内部持仓、限额和销售台账使用用户提供或已授权的数据。'+views.join('') : ''
}

export const WORKBENCH_PRESENTATION_GUIDANCE = [
  '【按任务选择呈现】用户明确指定的图形、表达形式及交互优先。由本卡要解答的问题和实际字段决定主视图。精确查值、核账用表格，定性材料用可核验的正文，真实上下级关系可用导图。选能回答问题的简单形式，不为凑类型加卡。',
  '看趋势用可比时序；看排序用条形，差距用同口径成对哑铃。看分布用原始样本或已核实分箱的直方图，跨组用同口径箱线图。看关系用同一样本的双数值散点，气泡须有第三个数值，相关性热力图使用已计算的相关矩阵。',
  '看构成用同一整体的非负分项环图或有真实层级的矩形树图。增减归因用可勾稽期初与期末的瀑布图，转化用同批次阶段计数的漏斗图，有来源和去向且流量守恒才用桑基图。金融 K 线需要同标的开高低收，成交量按实际提供；风险矩阵需要来源中的概率和影响等级。',
  '有日期的事件用 timeline，有起止时间的任务排期用 gantt；待办、审批、进度和提醒各用实际状态及动作所支持的原生组件。原生形式符合需求时优先使用，完整高级结构用 artifact。业务交互确实超出原生能力才用自包含 HTML；缺字段时保留已知事实。',
  '首屏先放用户用来判断的主证据，关系图、长横轴和宽对照可用 layout:wide。短结论放主图注释或紧凑卡，精确明细放后。方法、解释和备注集中写在数据说明或行详情，避免在表格前复制整段文字；重要缺失、口径差异和模拟身份要在主视图可见。行业对比的关系与横向排名各回答不同问题；显式要求核对原值时保留明细。事件追踪把日期和状态交给 timeline，能执行的跟进交给 tasks，少量事件可在时间线展开查看。组合与基准比较重点是偏离时优先用同单位哑铃图；正负贡献适合公用零轴的横条，核算或归因有明确累积过程再用瀑布图。',
  '用户已给出数据时直接提交成品。共享散点 fields 按 X、Y，气泡加第三个非负面积字段，字段保存源单位；分类用 sections[0].label。短事件追踪先放时间线和待办，工作台可并排显示。概述只写新增的判断或依赖，时间和任务原文各自保留在对应卡里。时间线用 artifact.items:[{id,title,time,status}] 并保留明确参考日 asOf；待办必填 asOf 与 artifact.items:[{id,title,completed:false,due}]，可勾选时填 mode:local。静态时间线无需 mode。返回某卡错误时只修正该卡并以原请求标识重提。',
].join('')

export function workbenchPlanningContext(now = new Date(), request = '') {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const management = taskManagementRequest(request) ? '\n【项目与事项跟进】同一批任务使用一份完整 sharedDatasets，字段保留事项、负责人、状态、截止日和明确写出的依赖；用户未给出的值留空。先逐条对应用户提供的原文，不能把先后列出的事项推断为依赖，也不能从前序未完成推断新的阻塞状态。摘要给出最早临期或阻塞的事项名、日期和处理人，避免只罗列状态计数。首屏先显示实际阻塞与临期范围，随后在同一张宽 records 视图以 filters 提供状态或负责人筛选。里程碑按已知日期用 timeline，没有起止时间时不补造甘特区间。风险用真实阻塞及依赖说明；能用筛选列表和行详情完成时合并，不把同一条事项复制成多个卡片。只有用户要执行勾选或分配时再规划单独的可操作视图，负责人数量只有能回答负载问题时才作图。需要计数时从主集计算；派生集只填 id、label、aggregate 和可选 note，不能填 fields、records 或 asOf。' : '';
  const crossCompany = /报告期|财报|季报|财务指标|reporting periods?|earnings/iu.test(request) && /比较|对比|横比|横向|compar/iu.test(request)
    ? '\n【跨公司财务对照】同一报告期与计算口径的公司数据共用一个证据集。首卡让用户直接比较同单位或同口径指标，异单位分组展示；在同处保留可查的原值、期间、单位和出处。一个对照能解释的差异不再抄一遍成独立表或口径卡。只为对照取必要证据；可直接挂载的公司卡交由客户端取数，未取得的对照数据随同一次提交交给对应组件继续准备。可换标的的披露、公告用于后续追踪，与冻结的跨公司比较区分。缺失指标保留为空，不用别的指标替代。' : '';
  return `【宿主规划口径】当前日期 ${date}（${zone}）。相对日期以此为锚点；用户明确指定的具体/虚构日期或历史范围原样保留。仅描述实际支持的交互；未实现的跨卡自动执行、冲突校验或撤销不能声称可用。独立判断当前任务需要哪些面板，利用已有原生交互，保留用户明确指定的独立展示。
【先设计信息入口】先用一两句向用户说明准备让他看什么、比较什么、如何追踪变化。由用户要做的判断反推出各卡的研究问题、对象、取数来源、更新节奏和首屏交互，再开始查资料。持续监测用覆盖该对象的原生可刷新面板或成功请求的可重放绑定；指定历史区间保留快照，知识框架作为参考。行情、资讯、公告按各自发布节奏，刷新时点和数据时点分开。
【取数与交付】确认指定来源、范围和联网限制后，直接挂载已有原生入口；同批历史记录用已有授权工具取得。只使用已暴露的真实工具名和已发现的参数 schema；统计在可用工具或脚本中计算，模型接收完整汇总字段和来源定位，原始明细保留可读取的文件引用，不逐卡重复注入。再按实际内容决定呈现。多卡复用同一份数据，保留来源、日期、单位和真实缺失，不为迁就模板改动问题或补造数据。正文、明细或可视化可提交 panel.content；多卡共享 sharedDatasets/view，完整组件可用 artifact；原生能力不足时保留自定义 HTML。实际取得内容前不把占位、规划受理或来源目录当作完成。
${WORKBENCH_PRESENTATION_GUIDANCE}${management}${crossCompany}
【阅读与布局】每卡回答一个问题。合并同一对象、指标和期间的重复卡，保留明确要求的独立卡及对照。核账用原序，追问先看例外，交接先给可核验结论。同一基金同日持仓的净值权重是公允价值除以基金净值；只问权重排名时金额留在明细。同主题内容可在卡内切换，详情保留完整材料。内部页签居左，日期和周期成组靠右，窄卡整组换行。控件与内容用间距和细线分区，相关的标签和读数就近放。布局取决于内容密度与交互；给图例、坐标、换行和来源留足空间，长明细独立滚动，筛选器和页签可键盘操作。跟随用户语言，仅回报新增结果、重要缺失或必要操作。${fundDecisionGuidance(request)}`;
}
