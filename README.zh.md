# EWork Odyssey

[English](README.md) · 简体中文 · [工作首页](#工作首页) · [应用模式](#应用模式) · [探索与个性化](#探索与个性化) · [安装与更新](#安装与更新)

## 产品设计与架构

EWork Odyssey 是面向金融机构的 AI 工作操作系统。研究、浏览、表格、笔记、演示、图像和沟通都在同一个桌面工作区里进行。人可以直接操作资料和交付物，智能体也可以在用户授权的范围内读取、分析或修改同一个工作对象。用户在原应用里核对来源、审阅变更并决定如何交付。

### 上下文 is all you need

工作中的上下文包括任务目标、原始资料、分析口径、沟通记录和已交付的结果，也包括眼下打开了什么、选中了什么、允许执行哪些操作。Odyssey 通过工作区、会话和知识库保留能再次使用的材料。切换应用时，同一会话里的资料和已确认的口径可以接着使用。

各应用把当前对象和可执行操作提供给智能体。网页可作为来源，表格选区可作为分析输入，笔记段落或幻灯片对象可限定修改范围。生成的工作簿、笔记、演示和图像保留为可编辑内容。

### 系统如何组成

| 组成 | 在工作中承担的职责 |
| --- | --- |
| 桌面工作区 | 通过项目、会话、右侧工作面板和知识库组织资料、引用、任务进度与交付物。 |
| 智能体执行 | 客户端集成 DeepSeek Harness。用户选择模型和工具权限，智能体在会话中执行任务，并按应用提供的操作访问当前内容。 |
| 应用模式 | 浏览器和办公编辑器承载常规工作。研究看板围绕标的、行情、公告和分析组件提供金融投研工作台。 |
| 协作与扩展 | 聊天连接同事、个人智能体和交付物。插件、MCP 与技能提供可复用的能力，应用工厂可以把特定需求做成可运行的应用。 |

## 工作首页

从工作首页开始一项任务，也可以从左侧找回已有项目、会话或看板。

1. 选择本机或项目工作区，添加文件，或引用知识库中的资料。
2. 选择模型和工具权限，用文字或语音交代任务，或直接进入应用开始编辑。
3. 在右侧查看进度和交付物。可以下载文件、在对应应用继续编辑，或按需要回到来源资料。重新打开会话时可恢复上次使用的应用模式和右侧页签。

具备 Seedance 服务权限时，也可引用图片生成视频并导出 MP4。

![深色工作首页展示新版输入框和左侧项目看板](./docs/images/odyssey/work-home-nebula-storm.webp)

EWork 内置托管模型套餐。开通后可在工作首页选择豆包、Kimi、DeepSeek 和 GLM 等国产模型，订阅和剩余用量可在「探索 → 管理用量」查看。

![新版工作首页输入框展开托管模型菜单，当前选择 DeepSeek V4.1 Flash](./docs/images/odyssey/work-home-model-menu.webp)

![工作会话中引用 PDF 和演示技能，查看任务进度并在右侧预览交付的可编辑 PPTX](https://github.com/user-attachments/assets/b141937b-f303-4af1-9aa2-5df965737b08)

*从参考 PDF 生成的演示文稿可以在原会话预览，再打开 PPTX 修改。*

## 应用模式

| 工作 | 应用入口 |
| --- | --- |
| 收集和核对资料 | [浏览器](#浏览器应用模式)、[知识库](#知识库应用模式) |
| 搭建看板和分析数据 | [研究看板](#研究看板应用模式)、[表格](#表格应用模式) |
| 写作、汇报和制作素材 | [笔记](#笔记应用模式)、[演示](#演示应用模式)、[图像](#图像应用模式) |
| 协作与定时处理 | [聊天](#聊天应用模式)、[定时任务](#定时任务应用模式) |
| 接入工具和扩展工作流程 | [插件、MCP 与技能](#插件mcp-与技能应用模式)、[创建新应用](#创建新应用应用模式) |

### 聊天应用模式

从组织通讯录发起单聊或群聊，也可按用户 ID 添加跨组织联系人。消息支持引用、转发、表情、附件、截屏和录屏。右侧助手可以总结讨论、提取待办和起草回复。个人智能体可配置头像、名称、角色、模型和知识库，并拥有独立记忆。受邀进群后，可以接收交办、交付文件或代发带有智能体标识的提醒。

![联系人、子智能体和群内协作对话](https://github.com/user-attachments/assets/34c34fed-7eb1-420d-94c3-a8f5ac6bb429)

*投研群把资料核对与文件交付留在原讨论里，成员可以直接查看智能体的回复。*

![创建智能体设置页中的头像、名称、模型、知识库和角色设定](https://github.com/user-attachments/assets/9d64b16c-938a-4fad-9826-517db2b75b45)

*公告核验智能体设定了两条规则。结论附原文出处，待核实事项单列。*

### 研究看板应用模式

在同一张画布上查看指数、自选、行情、资讯和公告。选中标的时，关联组件联动更新，可直接核对来源和披露时间。可以从组件库搭建看板，也可以描述研究需求，由智能体先规划范围、页签和数据口径，再生成组件。看板可共享，支持深色、浅色、彭博风格和易方达主题，也可在生成时直接指定易方达主题。

![研究看板欢迎页，右侧知识库展示样例资料](https://github.com/user-attachments/assets/af7ff2fc-cc61-44eb-b5d3-d614febced6d)

![市场指数、自选组合和联动行情](https://github.com/user-attachments/assets/d3471c36-b051-4f20-963d-34f8c25724f7)

*从自选列表选择五粮液，行情卡片随标的切换。*

![左侧栏收起后，研究工作台展示规划卡片与右侧研究需求](https://github.com/user-attachments/assets/f6e99c35-5f0d-4af8-969b-ed9efd8e3adc)

*白酒行业工作台先规划行情与业绩、估值与回报、公告与关注三个页签。*

![左侧栏收起后，研究画布刚铺出各组件的生成卡片](https://github.com/user-attachments/assets/d21bf89f-934b-4809-a916-9718a816c42f)

*首个页签的五张组件卡片进入生成阶段，右侧显示 15 个计划组件的完成进度。*

![多页签研究工作台中的公司披露、指标和资讯](https://github.com/user-attachments/assets/9219b5a2-1176-4c90-89a6-a3265a3729c3)

*生成后的工作台按研究页签组织同一组标的，便于在业绩、估值和公告之间核对信息。*

![研究看板切换到易方达主题时的界面](https://github.com/user-attachments/assets/c98f28d8-24f4-4032-8952-8a606f7bf1ff)

### 浏览器应用模式

内置浏览器支持多标签、收藏、历史和下载。浏览网页时，右侧仍保留当前项目的会话和文件。用户可以定位原文和披露日期，再让智能体在授权范围内协助阅读或操作网页，把出处与材料带回工作区，供后续分析和复核。

![浏览器起始页，包含搜索、收藏和常用工具入口](https://github.com/user-attachments/assets/fba3327d-244c-463a-a420-a609e831cb8c)

![内置浏览器打开公司邮箱登录页，右侧是工作面板](https://github.com/user-attachments/assets/010e7ffd-843b-4840-8f5d-99f57e089286)

*企业邮箱登录页与当前项目的工作会话同屏。*

### 表格应用模式

可新建工作簿，也可导入或从知识库拖入 Excel、CSV。工作表、单元格和公式都可以直接编辑。选中一段区域后，可以请智能体清洗数据、写公式、绘图或创建可交互组件。参数与试算过程可保留在工作簿里。用户可以逐项检查改动，对照原表复核计算口径，再将结果用于笔记或演示。

![表格欢迎页，右侧知识库列出 Excel 和其他项目文件](https://github.com/user-attachments/assets/1058429d-a011-454f-b6dd-610fe8c8ee91)

![工作表、趋势图和可交互的现金流拆解组件](https://github.com/user-attachments/assets/f2688d49-3e2c-4ba3-b020-63f35bf27863)

*用现金流拆解组件调整试算参数，保留原始工作表和趋势图供复核。*

### 笔记应用模式

可新建笔记，或导入 PDF、Word、TXT 和 Markdown。正文可组织文字、图片和表格，用来保留证据、假设与分析过程。右侧助手可以引用当前笔记，针对选中的段落核查或建议修改，也可提出待验证的问题。作者可先预览和审阅，再把确认的总结或分析写回正文。

![笔记欢迎页，右侧知识库列出示例文档和研究资料](https://github.com/user-attachments/assets/67ae7ab6-5a84-41b9-a97e-012897cf0f48)

![收起外层会话栏后的研究笔记、正文图表和右侧修订记录](https://github.com/user-attachments/assets/69fd10cc-1426-4607-86c8-fcf487dce050)

*中际旭创研究复盘在正文内保留走势图，侧栏记录修改要求和结果。*

### 演示应用模式

可导入 PowerPoint，也可从知识库拖入已有演示文稿，或依据项目资料生成可编辑的新文稿。支持编辑文字、表格、图表和演讲者备注。可以让右侧助手参考整份文稿、当前页或选中对象来补写内容，也可按批注修改。排练时支持全屏放映、朗读讲稿和自动翻页。审阅后的 PPTX 或 PDF 可以保存到知识库。

![演示欢迎页，旁边的知识库列出简报、汇报提纲和研究资料](https://github.com/user-attachments/assets/656b54d8-d4ab-4ca5-9a04-211d07473336)

![易方达模板中的幻灯片缩略图、编辑画布和讲稿](https://github.com/user-attachments/assets/6998b13f-9ca1-470b-9350-88e1bf65b4fa)

*易方达模板的研究简报，包含可编辑的幻灯片与逐页讲稿。*

### 图像应用模式

可以从模板、提示词或已有图片开始制作海报、会议背景和长图。画布中的文字、图片和品牌元素可逐层编辑。可以让右侧助手基于整张画布或框选区域修改文案、主图和版式。确认后可导出成品，已保存作品可在知识库的「我的图像」中继续使用。

![图像应用入口，可从模板、提示词或已有图片开始](https://github.com/user-attachments/assets/8e94478b-6c35-427d-a185-f4c050793f33)

![图像画布中的品牌海报、可编辑图层与右侧修改记录](https://github.com/user-attachments/assets/3903bf44-5dd4-4b02-a49a-e223124a848f)

*从基金海报模板替换主图和文案，保留品牌元素及可编辑图层。*

### 知识库应用模式

知识库保存项目资料与历史交付物，可按文件类型、来源和收藏状态查找。打开文件可预览内容，并在有记录时回到来源会话。可以把资料拖入工作对话，或交给支持该格式的应用继续编辑。右侧也可打开知识库，用来查找或引用当前任务所需的材料。

![知识库所有文件列表，左侧栏收起，右侧工作区展开](https://github.com/user-attachments/assets/d68b8a33-0b92-4e2a-b0f1-0d3433319274)

### 插件、MCP 与技能应用模式

在插件页管理已安装的扩展，或从市场与团队目录查找可安装的能力。MCP 连接负责按权限访问外部数据和工具。技能记录工作步骤、校验口径和交付要求，供后续任务复用。

![插件入口与右侧知识库示例文件](https://github.com/user-attachments/assets/149d684f-79df-4a9c-bcc0-140213d9fb63)

![技能市场的示例技能目录与分类筛选](https://github.com/user-attachments/assets/1b7ee5cb-24db-4864-b11c-52f7a4f73b0c)

*技能市场示例目录，包含公告核对、周报和会议纪要等工作方法。*

### 定时任务应用模式

将重复工作保存为定时任务，指定执行工作区、专属会话、时间、时区、工具权限和通知条件。每次运行的状态和产出可在对应会话中查看。本机任务需要客户端运行。聊天智能体创建的群提醒由消息服务按计划发送，客户端关闭后也可以送达。

![七项定时任务及盘前简报的重复与通知设置](https://github.com/user-attachments/assets/bbf2f648-2ae3-41ab-b6fd-edb8a4d83d17)

*盘前简报在工作日 08:45 运行，通知条件设为「重要变化」。*

### 创建新应用（应用模式）

可通过对话描述所需的工具，也可先在原型画板上安排页面和交互。智能体可以读写原型、生成代码并提供可操作的预览。用户可框选需要修改的区域，核对结果后发布到应用入口。也可以部署兼容的 GitHub Vite 项目，或从公开仓库构建并预览 Next.js 应用。

![创建新应用欢迎页，提供灵感、原型和最近项目入口](https://github.com/user-attachments/assets/5596e1f5-85bb-4f5c-b727-b9c94602d0d9)

![放大后的文档比对原型画板，清楚显示旧稿、新稿和差异列表三栏](https://github.com/user-attachments/assets/63f7284b-5699-4dad-84f6-34f6704f6edb)

*文件比对原型先确定原稿、修订稿和差异列表的布局。*

![蓝色呼吸边框内正在生成应用代码，右侧保留从原型生成应用的指令](https://github.com/user-attachments/assets/a18df148-7b97-4fd2-8500-321cbf326693)

![修改应用时的进度蒙版与右侧修改指令](https://github.com/user-attachments/assets/f81a6264-ee78-400f-8031-38ae8596f646)

![生成后的文档比对应用并排显示两版 PDF，并高亮差异和提供智能解读](https://github.com/user-attachments/assets/c04f5b10-a7a7-42fd-ab98-ac8455886ad7)

*生成后的文档比对应用支持 PDF、Word 和文本。可以联动滚动、筛选差异、用模型解读并导出 CSV。*

![极品卡车在白天的三维场景中行驶，左侧栏收起，右侧工作区展开](https://github.com/user-attachments/assets/5b35d463-3d2f-4002-a00f-521a48f7ded8)

*已部署的三维驾驶项目，可在 Odyssey 内直接游玩。 [Bruno Simon 原作](https://bruno-simon.com/)*

## 研报交付

在工作会话中明确研究标的、截至时间和分析口径，再请智能体整理公司披露与相关资料。报告可覆盖财务表现、估值、风险和待核实事项。收到结果后，可以对照原文和计算口径审阅，并保留会话与报告供后续更新。支持交付 HTML 和 PDF。

![关闭外层会话栏后的研报结论、HTML 与 PDF 交付文件和报告预览](https://github.com/user-attachments/assets/6d4bd7e4-3699-4c4a-8d5c-20aa56018451)

*腾讯控股研究示例包含 DCF 估值，并从同一会话交付 HTML 与 PDF。*

## 探索与个性化

在探索中可按会话、看板或笔记搜索已有工作。

**快速开始**提供内置演示，可从原会话继续回放。

![探索的快速开始页，显示已登录账号和可回放的演示](https://github.com/user-attachments/assets/d2187a51-49c9-4c4e-ac5e-3dacac4cd3fc)

从**应用程序**打开内置应用或已发布的自建应用。

![登录后的探索应用目录与管理用量页签](https://github.com/user-attachments/assets/ff18dd2c-572c-47e4-8ead-334b3cae8c89)

在 macOS 和 Linux 上，**主题壁纸**支持预览和应用动态背景，也可用参考图或提示词生成壁纸。

![探索中的主题壁纸选择页](https://github.com/user-attachments/assets/0df53655-c286-4b1a-8b1c-98be7e41e900)

登录后，在**管理用量**查看订阅，以及 5 小时与周用量的剩余比例和重置时间。

![登录后探索中的管理用量，展示订阅和剩余额度](https://github.com/user-attachments/assets/9554ea10-ed03-4131-acf3-7eb9c20086a9)

## 安装与更新

- **macOS Apple Silicon** 支持 macOS 12 Monterey 或更高版本，可手动安装或使用 Homebrew Cask。[下载 DMG](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)
- **Linux x64** 提供 AppImage 和 Debian 安装包。[下载与安装](https://updates.evanarts.com/download/ework-odyssey) · [Linux 客户端手册](docs/sherlock-linux.md)
- **Windows x64** 提供 EWork Odyssey Dev 开发预览，在「设置 → 关于」检查后续版本。[下载预览版](https://updates.evanarts.com/download/ework-odyssey)

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

客户端支持应用内更新。Homebrew 安装的用户也可退出应用后运行 `brew update` 和 `brew upgrade --cask ework-odyssey`。[安装与迁移说明](docs/sherlock-homebrew.md) · [更新日志](docs/releases/)

## 本地开发

运行 `npm ci` 后，按手册构建并启动本地 macOS 客户端。客户端集成 DeepSeek Harness，源码使用 MIT 许可证。[本地测试手册](docs/sherlock-local-test-runbook.md) · [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) · [MIT 许可证](LICENSE)
