# EWork Odyssey

[English](README.md) · 简体中文

EWork Odyssey 把 Mac 上的项目工作组织成一个 **AI 工作 OS**。左侧工作区保存项目会话和文件，中央是人可以直接操作的应用，右侧对话让 AI 围绕手头的对象工作。一项研究可以从浏览器里的资料开始，在看板上比较证据，到表格里核对数字，最后做成演示。切换应用时，可以沿用项目里的问题和材料；选中哪一页、引用哪张表，则由眼前的工作决定。

## 第一次打开，从自选股研究工作台开始

展开左侧 **看板区 → 个人看板 → 自选研究看板**。这是首次安装时就备好的个人研究工作台，预填 5 只股票和 2 个指数。先看上方的市场指数，再点自选列表中的一行，右侧行情就会切到对应标的。下图选中了徐工机械，可以直接对照日 K、成交量和均线。

![真实客户端的预置自选研究看板，左侧是首次打开即可找到的入口，中央是市场指数、七项自选和徐工机械日 K](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/watchlist.png)

看板把自选列表、行情、新闻和公告连在一起。换一只股票，关联组件也随之切换；在公司公告里可以继续打开原文。你可以增删自选、调整布局，也可以删掉整个示例看板。图中数值是截图时的状态，使用时可在组件中查看数据来源和刷新时间。

![切换至长江电力后，行情面板、新闻列表和公司公告显示同一标的，组件底部注明来源和抓取时间](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/watchlist-sources.png)

## 在 Mac 上安装和更新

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

客户端也支持应用内更新。从手动安装版迁移到 Homebrew，请参阅[安装说明](docs/sherlock-homebrew.md)。

## 工作 OS 如何协作

首页可以选定工作区、开始对话，或直接打开应用。同一项目里有两层上下文：会话保留要解决的问题、已经作出的判断和交付文件；应用提供当前可引用的对象。在研究模式里可以把一条回复放上画布，在演示模式里可以把内容添加到演示文稿。切到表格后，右侧提供「参考当前表格内容」。

![客户端首页，输入框上方可选工作区，下方可进入各个应用](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/home.png)

### 对话与文件交付

把文件从右侧文件目录或知识库拖进输入框，就能围绕这份材料提问。下面的虚构案例要回答「哪个渠道带来了最多的新增订单？」回复把三个渠道放到同一张表里，并在下方列出可以继续编辑的工作簿和简报。

![季度复盘会话包含原始提问、渠道对照表，以及 Excel 和 PowerPoint 交付卡片](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/conversation.png)

### 浏览器与知识库

浏览器用标签页打开原始资料，可以收藏网页、查看下载和回到最近访问的页面。知识库则跨项目整理已经收录的文件与成果，可以按研究、笔记、表格或图像查找。图中的工作表带着所属工作区，两份交付文件列出了来源会话。

![浏览器的新标签页，包含地址栏、收藏、历史入口和右侧对话](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/browser.png)

![知识库中的季度渠道表和渠道复盘简报，文件名下方可见工作区或来源会话](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/knowledge.png)

### 表格与笔记

复盘里有个容易混淆的数字：自然搜索由 320 单增至 440 单，全部渠道由 800 单增至 960 单。因此 **75% 是自然搜索占新增订单的比例**。在表格里可以对照明细、编辑单元格，再引用当前工作表追问。

![表格应用并排显示两个季度的订单、净增和贡献占比，右侧可引用当前表格](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/spreadsheet.png)

笔记适合保留数字背后的判断。用回复下方的「添加到笔记」将分析放进正文，再补上待验证的问题，例如「新增访问来自哪些搜索词？」之后打开这篇笔记，分析表和文字仍可以继续编辑。

![笔记正文收录了助手回复中的渠道分析，右侧保留原始对话](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/notes.png)

### 演示与图像

从 PPTX 交付卡片选择「在演示中打开」，即可逐页编辑。在这个案例里，汇报的第一页只讲自然搜索贡献了 120 单增量。选中这一页，右侧对话就可以参考当前幻灯片，继续写讲稿。

![演示应用中的两页渠道简报，中央显示首页，右侧正在起草针对当前页的讲稿要求](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/presentation.png)

图像应用提供海报、会议背景、长图等模板。选「做同款」进入画布，可编辑图层和文字；也可以从提示词开始制作，生成或修改后的作品可在知识库「我的图像」中查找。

![图像应用中的不同尺寸模板和做同款入口](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/image.png)

### 插件与定时任务

插件管理显示已安装和启用的能力，也提供应用、MCP 和技能入口。图中的「电脑控制」用于需要操作其他桌面应用的步骤。可以在这里核对哪些工具已经启用。

![插件管理页显示电脑控制的启用状态，以及应用、MCP 和技能入口](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/plugins.png)

定时任务把重复工作安排到指定工作区。例如，每个工作日整理关注公司的新公告，将结果放进专属对话。创建时可以设置重复周期、时区、通知条件和允许使用的工具；本地调度在客户端运行期间执行。

![定时任务创建面板，可选择工作区、执行时间、通知和工具授权](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/scheduled.png)

## 本地开发

首次检出后运行 `npm ci` 安装依赖。构建并启动 macOS 客户端见[本地测试手册](docs/sherlock-local-test-runbook.md)。源码使用 [MIT 许可证](LICENSE)。客户端集成了 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)，第三方组件遵循各自的许可证。
