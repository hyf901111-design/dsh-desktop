# EWork Odyssey

[English](README.md) · 简体中文

EWork Odyssey 是一个和 AI 一起做项目的桌面工作空间。同一项工作往往要查资料、核对数字，最后还要交付一份别人能继续修改的文件。在 Odyssey 里，工作区收拢这些材料；中央打开正在处理的表格、笔记、研究看板或演示文稿，右侧对话可以引用当前内容。你可以自己改一格数字、选中一页幻灯片，再请 AI 接着处理。

![EWork Odyssey 演示工作区，中央正在编辑渠道复盘简报，右侧可引用当前幻灯片撰写讲稿](docs/images/odyssey-presentation.webp)

图中，作者正在编辑一份渠道复盘简报，并在右侧起草给 AI 的讲稿要求。下面沿着这份简报回看它用到了哪些材料。三张图均截自 macOS 客户端，使用同一组虚构的经营数据。

## 在 Mac 上安装和更新

Homebrew 版支持 Apple Silicon Mac，系统要求为 macOS 12 Monterey 或更高版本。已安装 [Homebrew](https://brew.sh/) 的用户可以运行以下命令，然后从「应用程序」打开 EWork Odyssey。

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

更新前先退出 EWork Odyssey，再运行以下命令。客户端也支持应用内更新，使用 Homebrew 时请显式指定 Cask 名称。

```sh
brew update
brew upgrade --cask ework-odyssey
```

从手动安装版迁移到 Homebrew 的步骤见[安装说明](docs/sherlock-homebrew.md)。

## 一次渠道复盘怎样完成

**从问题找到证据。** 把季度渠道表放进工作区，从文件面板拖到输入框，问「哪个渠道带来了最多的新增订单？」示例会话把自然搜索、社群推荐和付费投放并排列出。结论下面就是 Excel 和 PowerPoint 文件卡片，可以直接打开对应的客户端应用。

![季度渠道复盘会话中的原始问题、各渠道订单对比、结论和两张交付文件卡片](docs/images/odyssey-conversation.webp)

**打开表格复核分母。** 三季度订单从 800 单增加到 960 单。自然搜索从 320 单增加到 440 单，贡献了 160 单增量中的 120 单。因此简报里的 **75% 指新增订单占比**。打开工作表就能查到这几项数字，也可以在右侧选择「参考当前表格内容」继续追问。

![表格工作区显示两个季度的渠道明细、净增订单和新增贡献，右侧对话可引用当前表格](docs/images/odyssey-spreadsheet.webp)

**把结论带到汇报。** 从 PowerPoint 文件卡片选择「在演示中打开」，就能逐页编辑开头配图中的简报。先选中要讲的那一页，再让右侧对话参考当前幻灯片撰写讲稿。下一次做复盘时，可以回到项目会话查看当初的提问，也可以从知识库找到已收录的交付文件。

## 本地开发

首次检出后运行 `npm ci` 安装依赖。在 macOS 上构建并启动本地测试版请遵循[本地测试手册](docs/sherlock-local-test-runbook.md)。源码使用 [MIT 许可证](LICENSE)。客户端集成了 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)，第三方组件遵循各自的许可证。
