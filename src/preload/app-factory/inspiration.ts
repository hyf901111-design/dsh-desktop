// Each pair describes the same idea in the two workspace languages.
const ideas = [
  // Investment research
  ['财报对照台。用三家虚构公司的季度数据画出营收和毛利率，点一家公司就能展开明细。', 'an earnings comparison app. Chart quarterly revenue and gross margin for three fictional companies and let me click a company to inspect its figures.'],
  ['投资假设笔记本。每张卡片分别记录假设、支持证据、反例和下次核查日期，可以按日期排序。', 'an investment thesis notebook. Give each thesis a card for supporting evidence, counterexamples and the next review date, sortable by date.'],
  ['基金持仓重叠计算器。粘贴两组持仓和权重，列出共同持股，并算出各股较小权重之和。', 'a fund overlap calculator. Let me paste two sets of holdings and weights, list shared stocks and sum the smaller weight for each shared stock.'],
  ['行业景气温度计。用示例数据展示订单、库存和开工率，让我切换行业并查看指标走势。', 'an industry cycle dashboard. Use sample orders, inventories and capacity utilization so I can switch sectors and inspect trends.'],
  ['估值情景计算器。拖动每股盈利和市盈率滑块，查看对应估值，并保存三种情景作比较。', 'a valuation sandbox. Add sliders for earnings per share and the P/E ratio, show the implied price and let me save three scenarios to compare.'],
  ['财报事件日历。按公司录入披露日期和待问问题，点日历上的事件就能补写跟踪记录。', 'an earnings calendar. Let me enter reporting dates and questions by company, then click an event to add follow-up notes.'],
  ['组合暴露看板。输入资产、行业和权重，用条形图显示行业占比，并提示权重合计是否为 100%。', 'a portfolio exposure board. Enter assets, sectors and weights to chart sector exposure and flag whether the total adds up to 100%.'],
  ['债券久期实验台。输入修正久期，拖动利率变动的基点数，在曲线上查看债券价格的近似变化。', 'a bond duration lab. Enter modified duration and move an interest-rate slider in basis points to plot the approximate price change.'],
  ['调研问题卡片盒。把访谈问题按公司和主题归类，访谈时可逐条勾选并记录回答。', 'an interview question box for company research. Group questions by company and topic, check them off during a call and record each answer.'],
  ['研报观点时间线。录入日期、来源和观点，按主题筛选，在时间线上并排比较两次判断。', 'a research opinion timeline. Record dates, sources and views, filter by topic and compare two entries side by side.'],

  // Work and collaboration
  ['会议行动板。把纪要里的待办分给负责人，设置截止日，首页单列逾期事项。', 'a meeting action board. Assign follow-ups to owners, set due dates and show overdue items together on the home screen.'],
  ['周报拼装器。每天记录完成事项，周五按项目整理成可复制的周报，还能手动调整顺序。', 'a weekly update builder. Log daily accomplishments, group them by project and reorder them into a report I can copy.'],
  ['需求投票墙。添加需求卡片，按影响和工作量打分，在四象限里点开每张卡看详情。', 'a feature prioritization wall. Score request cards by impact and effort and open any card from a four-quadrant view.'],
  ['文本差异对照器。把两个版本并排粘贴，标出增删行，并提供只看差异的开关。', 'a text comparison tool. Paste two versions side by side, highlight added and removed lines and add a differences-only toggle.'],
  ['工时记事本。切换项目时一键开始或停止计时，按周查看各项目用时并导出 CSV。', 'a project time log. Start and stop a timer as I switch projects, view weekly totals and export them as CSV.'],
  ['交接清单。按岗位保存模板，新建交接时逐项勾选，把未完成事项复制给接手的人。', 'a handover checklist. Save templates by role, check off tasks during a handover and copy the open items for the next owner.'],
  ['会议轮流发言计时器。输入名单和每人时长，按顺序计时，到时提示下一位发言。', 'a round-robin meeting timer. Enter names and speaking times, run the timer in order and cue the next speaker.'],
  ['常用回复夹。按场景收藏回复，搜索关键词即可复制，还能在复制前填入称呼。', 'a reply library. Save replies by situation, search by keyword and fill in the recipient’s name before copying.'],
  ['项目风险看板。给风险设置概率、影响和负责人，在矩阵里点开风险即可更新应对措施。', 'a project risk board. Give each risk a likelihood, impact and owner, then open it from a matrix to update its mitigation plan.'],
  ['表格清洗台。粘贴 CSV 后预览空行、重复行和多余空格，勾选清理项再下载结果。', 'a CSV cleanup tool. Preview blank rows, duplicates and extra spaces, choose which fixes to apply and download the result.'],

  // Scheduling and time management
  ['一周时间块日历。把待办拖进每天的时间格，调整时长，发生冲突时高亮重叠的安排。', 'a weekly time-block calendar. Drag tasks onto a day, adjust their duration and highlight overlapping plans.'],
  ['跨时区约会助手。选择三个城市，拖动时间轴，对照当地日期和时间，找出共同的工作时段。', 'a time-zone meeting planner. Choose three cities and scrub a timeline to compare local dates and times and find overlapping work hours.'],
  ['专注计时器。自定义工作和休息时长，每完成一轮就点亮一格，能回看当天的专注记录。', 'a focus timer. Set work and break durations, light up a square after each round and show today’s completed sessions.'],
  ['倒排计划表。输入活动日期和各步骤所需天数，自动倒推出准备日期，修改一步后重新排期。', 'a backward planner. Enter an event date and the number of days each step takes, then recalculate dates whenever a step changes.'],
  ['值班排班表。录入成员和不能值班的日期，生成一周轮班安排，并允许两人交换班次。', 'a duty roster. Enter people and unavailable dates, generate a weekly rotation and let two people swap shifts.'],
  ['习惯打卡日历。自定义三项习惯，点击某天即可打卡或撤销，查看连续完成天数。', 'a habit calendar. Define three habits, click a date to check in or undo it and show the current streak for each habit.'],
  ['约时间投票板。列出候选时段，让每个人标记有空的时间，高亮参与人数最多的时段。', 'a meeting time poll. List possible slots, let people mark their availability and highlight the slots with the most participants.'],
  ['任务耗时校准器。开始前猜测所需时间，结束后记录实际耗时，按任务类型比较两者差距。', 'a task estimation tracker. Predict the time before starting, log actual minutes afterward and compare the gap by task type.'],
  ['里程碑倒数牌。为多个目标设置日期和准备清单，首页按剩余天数排列。', 'a milestone countdown. Give each goal a date and a preparation checklist, then sort the home screen by days remaining.'],
  ['每日三件事便签。每天选三件优先事项，晚上勾选完成，把剩下的移到明天。', 'a daily top-three planner. Pick three priorities each morning, check them off in the evening and move unfinished ones to tomorrow.'],

  // Games and creative breaks
  ['双人记忆翻牌游戏。轮流翻两张牌，配对得分，翻完后显示比分并可重新洗牌。', 'a two-player memory game. Take turns flipping two cards, award points for matches and show the final scores with a reshuffle button.'],
  ['像素画板。在 16×16 的格子上选色绘画，支持撤销，并把作品导出成 PNG。', 'a pixel art studio. Paint a 16×16 grid with a color palette, undo strokes and export the drawing as a PNG.'],
  ['节奏模仿小游戏。让四盏灯依次闪烁，玩家按相同顺序点击，每过一关就增加一步。', 'a rhythm memory game. Flash four lights in sequence, let the player repeat it and add one step after each successful round.'],
  ['故事接龙盒。每轮抽一个人物、一处地点和一件物品，玩家接写一句，最后串成短篇故事。', 'a story relay. Draw a character, place and object each round, let players add a sentence and stitch the entries into a short story.'],
  ['迷你扫雷。支持插旗和一键重开，第一次点击总是安全，通关后显示用时。', 'a mini minesweeper game with flags and a restart button. Make the first click safe and show the completion time.'],
  ['猜色挑战。每轮给出目标色，让我用三个 RGB 滑块调色，提交后按接近程度计分。', 'a color-matching challenge. Show a target color, let me mix it with three RGB sliders and score the match when I submit.'],
  ['桌游计分牌。添加玩家，为每轮记分，随时撤销上一次加分，结束时显示名次。', 'a tabletop scoreboard. Add players, enter scores round by round, undo the last score and show the final ranking.'],
  ['一分钟打字挑战。随机显示短文，实时标出错字，结束后显示速度、准确率和个人最佳成绩。', 'a one-minute typing challenge. Pick a short passage, mark typos as I type and show speed, accuracy and my personal best.'],
  ['电影双选擂台。录入片单，每次从两部电影里选一部晋级，直到选出今晚要看的电影。', 'a movie bracket. Enter a watchlist, pick a winner from each pair and keep going until one film wins movie night.'],
  ['可旋转的拼图盘。把图案拆成九块，点击方块旋转，全部拼对后显示用时和步数。', 'a rotating tile puzzle. Split a pattern into nine tiles, click each tile to rotate it and show the time and move count when solved.'],

  // Everyday life and learning
  ['冰箱食材清单。按到期日期排列食材，标记已用完的项目，让快过期的食材排在最前面。', 'a fridge inventory. Sort ingredients by expiry, mark them as used and put items about to expire at the top.'],
  ['旅行分账本。记录谁垫付、哪些人参与，算出每个人的净余额，并列出结算清单。', 'a travel expense splitter. Record who paid and who shared each expense, calculate net balances and list settlement payments.'],
  ['浇花小管家。给每盆植物设浇水间隔，点一下记录浇水，首页列出今天该照看的植物。', 'a plant watering log. Set intervals per plant, log watering with one click and show which plants need attention today.'],
  ['阅读进度书架。录入书名和总页数，每次更新读到哪页，就能看到进度和阅读日历。', 'a reading shelf. Record each title and page count, log your current page and see progress alongside a reading calendar.'],
  ['单词翻卡盒。正面出题，点击翻面看释义，把答错的词放回本轮练习队列。', 'a vocabulary flashcard box. Show the word first, flip to see its meaning and return missed cards to the practice queue.'],
  ['一周备餐板。把菜谱拖到七天的餐格里，按人数合并同种食材，生成购物清单。', 'a weekly meal planner. Drag recipes onto a seven-day board and combine ingredient quantities into a shopping list for the chosen servings.'],
  ['打包行李清单。按出差、露营和周末游保存模板，出发前逐项勾选，显示还差几件。', 'a packing checklist. Save templates for business trips, camping and weekends, then tick off items and see how many are left.'],
  ['摄影练习卡。按光影、颜色或构图抽取拍摄任务，完成后附上一张照片并写下心得。', 'a photography challenge deck. Draw a lighting, color or composition task, attach a photo and add a reflection when finished.'],
  ['咖啡手冲记录本。输入豆量和水量计算粉水比，记录研磨度和风味评分，比较两次冲煮。', 'a pour-over coffee journal. Calculate the brew ratio from coffee and water weights, log grind and flavor scores and compare two brews.'],
  ['家庭借物簿。记录借出的物品、借用人和约定归还日，支持一键归还并查看借出历史。', 'a household lending log. Track each item, borrower and due date, mark a return in one click and browse the lending history.'],
] as const

type Idea = (typeof ideas)[number]

export function createFactoryInspirationPicker() {
  let remaining: Idea[] = []
  let previous: Idea | undefined
  return (english: boolean) => {
    const refill = remaining.length === 0
    if (refill) {
      // Keep the last draw eligible later in the new round, but never as its first pick.
      remaining = ideas.filter(idea => idea !== previous)
      if (previous) remaining.push(previous)
    }
    const choices = refill && previous ? remaining.length - 1 : remaining.length
    const slot = Math.floor(Math.random() * choices)
    previous = remaining.splice(slot, 1)[0]!
    const [zh, en] = previous
    return english ? 'In the workspace on the left, build ' + en : '请在左侧应用工作区做一个' + zh
  }
}
