# EWork Odyssey

[English](README.md) · 简体中文 · [在 Mac 上安装](#在-mac-上安装和更新) · [Windows 和 Linux 下载](https://updates.evanarts.com/download/ework-odyssey)

EWork Odyssey 是面向金融机构的 **AI 工作操作系统**。它为研究员、产品经理和运营团队提供一个共同的工作环境（Harness），把项目资料、会话、模型、工具和可编辑的应用放在一起。你可以从一个问题开始，查看公告、核对表格、记录判断，再将结论整理成报告或演示文稿。

![新对话首页：深色蓝光主题、工作区选择、输入框与九个应用入口](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/home.png)

## 金融机构为什么需要自己的 Harness

投委会前，研究员要解释一家公司的利润增长来自哪里。模型可以读财报，但要写出这一次汇报，还要知道采用哪一期公告、是否扣除非经常性损益、上季度的判断是什么，以及委员想听到什么。**模型会升级，机构仍需要保有这些材料、口径和判断的来历。** Odyssey 的设计是让它们随着实际工作被记录、核对和复用。

**机构级 Harness 管理一项工作的共同背景。** 在 Odyssey 里，工作区确定项目和文件范围，会话记录问题、引用的材料、讨论和交付物。模型提供推理能力，插件、MCP 和技能提供可调用的工具与做事方法。研究员可以把本期公告和上期底稿带进会话，说明截止日期和比较口径，核实结论后再决定哪些内容值得留下。

**垂直应用在这一层之上提供各自的 Harness。** 每个模式都要回答三个具体问题：当前在处理哪个对象，AI 能对它做什么，人在哪里检查结果？研究看板认识标的、数据组件及其连接；表格认识工作表、单元格和选区；演示认识当前页、文字和图表。因此同一条分析，在看板里可以成为一张证据卡，在笔记里可以成为正文，在演示中可以成为一页汇报或一段讲稿。

**切换模式时，项目背景可以接续，操作对象跟随当前界面。** 在同一会话中从研究切到表格，仍可回看此前的讨论和文件，再用「参考当前表格内容」核对一个数字。切到演示后，右侧对话可改为参考当前幻灯片。跨会话继续工作时，可以从知识库找到已收录的成果，主动引用需要的材料。哪些判断可以推广为团队的方法，仍需要业务人员审阅、整理并在适当范围内共享。

## 第一次打开，从自选股研究工作台开始

展开 **看板区 → 个人看板 → 自选研究看板**。首次安装即有 5 只股票和 2 个指数。上方的市场指数让你先了解大盘，再从自选列表选中一只股票，横向对照它的日 K、成交量和均线。图中选中的是徐工机械。看板可以按自己的覆盖范围增删标的、调整组件布局，也可以删除。

![首次打开即可找到的自选研究看板，市场指数、自选列表和徐工机械日 K 并列显示](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/watchlist.png)

这也是研究 Harness 如何组织证据的例子。切换到长江电力，关联的行情、新闻和公司公告随标的一起切换；点开公告可以继续核对原文。组件底部显示来源和获取时间，研究员可以判断看到的是哪一天、哪一来源的数据。截图保留的是当时的行情快照。

![长江电力的行情、新闻与公司公告联动，组件下方保留数据来源和时间](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/watchlist-sources.png)

## 各应用怎样接续一项工作

### 对话与工作区文件

一次复盘通常从问题和原始材料开始。先选工作区，再把右侧文件目录或知识库中的文件拖到输入框，说明要比较什么、按什么口径计算、希望交付什么。下图是虚构的渠道复盘：三个渠道的订单放在同一张对照表里，回复下方列出可打开的 Excel 工作簿和 PowerPoint 简报。回到这条会话时，既能看到文件，也能找回当初的问题。

![季度渠道复盘会话、渠道对照表和两张交付文件卡片](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/conversation.png)

### 浏览器

查找财报或公告时，可以在内置浏览器的不同标签分别打开来源，收藏常用站点，并通过最近访问或下载记录找回材料。网页留在中央，右侧可以继续项目对话。例如在整理研究底稿时，一边核对公告日期和披露期间，一边记录需要引用的段落；下次更新观点时，还能回到原始网页检查口径是否发生变化。

![深色浏览器中的多标签导航、收藏、最近访问和右侧对话](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/browser.png)

### 知识库

知识库让一次交付的文件可用于下一项任务。已收录的文件可以按研究、笔记、表格、图像或收藏筛选；来自项目的条目会显示工作区或来源会话。比如下次月报还要用到渠道底表，可以从这里找回工作簿、查看来源，再拖进新会话。使用者可以决定引用哪一份资料，并沿着来源了解上次如何使用它。

![知识库按类型整理成果，并显示工作簿与简报的来源](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/knowledge.png)

### 表格

在表格里，可以导入已有 Excel、编辑单元格、选择一段数据，并围绕当前工作表或选区继续分析。示例里，自然搜索从 320 单增到 440 单，全部渠道从 800 单增到 960 单，所以 **75% 是自然搜索占新增订单的比例**，分母是新增的 160 单。汇报前可以逐行复核，把已经核准的数字带到下一页简报中。

![两期订单、净增和贡献占比在同一工作表中，右侧可引用当前表格](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/spreadsheet.png)

### 笔记与文档

笔记用来保存结论形成的过程。把对话中的分析「添加到笔记」，就能在正文中继续编辑表格和文字，补上出处、假设以及尚待核实的问题。渠道复盘里，可以把“自然搜索贡献了 120 单”作为已核对的事实，把“是否值得增加渠道投入”留作下一轮验证。右侧可参考当前笔记，让 AI 协助检查论证，作者决定如何修订。

![笔记保留分析正文和表格，右侧仍可查看形成判断的对话](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/notes.png)

### 公司研究报告

在「探索 → 从问题到研报」中，可以回看一份公司研究报告怎样形成。内置腾讯控股示例先确定研究时点，区分公司披露、计算结果与情景假设，再组织财务分析、估值、风险和后续验证项，最后交付 HTML 与 PDF。读者可以对照来源和计算依据审阅关键数字。这是有明确时点的预置案例，演示如何核验和交付，不代表对该证券的当前判断。

![客户端内置腾讯控股研究报告示例，展示任务、研究内容与交付](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/report.png)

### 演示文稿

从 PPTX 文件卡片选择「在演示中打开」，就可以在应用内逐页查看和编辑。先确定听众最需要记住的一点，再选择对应幻灯片，让右侧对话参考这一页起草讲稿；需要调整时，可以直接编辑文字或图表。在渠道简报里，首页突出 75% 的贡献占比，讲稿则解释分母，以及为什么下一步还要检查转化率。

![渠道简报的当前页、幻灯片缩略图，以及针对该页起草的讲稿要求](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/presentation.png)

### 图像

图像模式适合把已经审阅的内容做成活动海报、会议背景或长图。在模板库选择目标尺寸，点「做同款」进入画布，逐层修改文字、图像和排版；也可以用提示词起稿。比如同一场投研活动的会议背景和移动端长图可以使用不同的画幅，各自保留可继续修改的作品，并在知识库「我的图像」中查找。

![深色图像应用中的模板画廊、画幅信息和做同款入口](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/image.png)

### 创建自己的应用

在首页应用快捷区点击「创建新应用」。可以在右侧对话里描述任务，也可以先在中央画板画出原型，再让智能体根据画板生成应用。已有项目时，可从同一入口部署受支持的 GitHub Vite 项目。

「极品卡车」是部署现有项目的示例。打开后，可以直接在 Odyssey 里用方向键驾驶，按 M 查看地图。 [Bruno Simon 的交互式 3D 作品集](https://bruno-simon.com/)

![极品卡车在 EWork Odyssey 中运行，红色卡车位于可探索的三维场景内](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@1ab2a5190e1b6e29b326fb06fb5fee728d600f81/docs/odyssey/app-factory-truck-run.png)

在预览中可点选控件或框选区域，把修改要求交给右侧对话。准备好后可发布应用，从首页快捷区打开。在「应用管理」中可以修改名字、说明和图标，以及查看版本和上架状态。

![极品卡车的应用管理面板，显示应用名称、说明、卡车图标、版本和上架状态](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@1ab2a5190e1b6e29b326fb06fb5fee728d600f81/docs/odyssey/app-factory-truck-manage.png)

### 插件、MCP 与技能

机构的资料和工具可以通过扩展进入工作流程。插件页列出安装及启用状态，MCP 连接提供外部工具接口，技能则保存一项工作的步骤和输出要求。比如研究报告技能规定报告要包含哪些证据，已启用的数据工具负责取数，人员负责核对口径和结论。日常使用前可以在这里确认有哪些能力可用，再按任务选择。

![插件管理页列出可用能力、启用状态、MCP 和技能入口](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/plugins.png)

### 定时任务

对需要重复执行的工作，可以指定工作区和专属对话，设置重复周期、时区、通知条件及允许使用的工具。例如安排每个工作日整理关注公司的新公告，并在有重要变化时提醒研究员。运行记录和产出留在任务对应的会话中，便于追查一次提醒的依据。本地调度在客户端运行期间执行。

![深色定时任务创建页展示执行位置、重复计划、通知条件与工具授权](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/scheduled.png)

## 从本期工作到下期复核

本期报告交付后，下一位同事最需要知道的往往是“这个判断基于什么，下次要验证什么”。工作区、来源文件、会话和可编辑成果为这件事提供了起点。Odyssey 的长期方向，是让机构把经过验证的研究方法整理成可共享的模板、技能和流程，让后续模型在授权范围内使用这些积累。衡量它的价值，可以看下一次更新财报时能否找回依据、复用口径，并说清这次为何改变判断。

## 在 Mac 上安装和更新

手动安装可[下载 Apple Silicon 版 DMG](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)。

Homebrew 版支持 Apple Silicon Mac，要求 macOS 12 Monterey 或更高版本。安装 [Homebrew](https://brew.sh/) 后执行：

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

从「应用程序」打开 EWork Odyssey。更新前先退出客户端，再执行：

```sh
brew update
brew upgrade --cask ework-odyssey
```

客户端也支持应用内更新。[查看 1.8.5 更新日志](docs/releases/sherlock-1.8.5.md)。从手动安装版迁移到 Homebrew，请参阅[安装说明](docs/sherlock-homebrew.md)。

## Linux x86_64

Linux 使用同一套 EWork Odyssey 源码，提供 AppImage 和 Debian 安装包构建目标。安装、构建、更新和平台适配状态见 [Linux 客户端手册](docs/sherlock-linux.md)。

## 本地开发

首次检出后运行 `npm ci` 安装依赖。构建并启动 macOS 客户端见[本地测试手册](docs/sherlock-local-test-runbook.md)。源码使用 [MIT 许可证](LICENSE)。客户端集成了 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)，第三方组件遵循各自的许可证。
