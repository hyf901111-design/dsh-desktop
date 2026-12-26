# EWork Odyssey

[English](README.md) · 简体中文　｜　[工作首页](#工作首页) · [应用模式](#应用模式) · [探索与个性化](#探索与个性化) · [安装与更新](#安装与更新) · [下载客户端](https://updates.evanarts.com/download/ework-odyssey)

EWork Odyssey 是面向金融机构的 AI 工作操作系统。在同一个桌面上，你可以和智能体一起查阅公告、核对表格中的数字、推敲笔记里的结论，再把图表和判断写进演示稿。每一步都能回到原会话，查阅依据或继续修改。

![工作首页的最近会话、工作区选择器和应用快捷栏](https://github.com/user-attachments/assets/a5ff9eea-07a0-44a8-89dd-40c6fd04df38)

*从左侧接着写行业周报，或在首页新建工作。*

## 产品设计与架构

### 上下文 is all you need

从阅读公告到制作汇报，工作上下文既包括任务目标、资料来源和分析口径，也包括正在查看的网页、选中的内容和授予的权限。Odyssey 把需求、处理过程和交付物保留在同一会话里。切换应用后，可以沿用已确认的假设，再选中单元格、段落或图表，明确下一步要改哪里。

开启长期记忆后，**主智能体**会从日常协作中提炼稳定的偏好和约定，在相关的新会话中沿用。你可以随时查看、修改或删除记忆。查阅原始文件仍需相应的知识库权限。

### 系统如何组成

| 组成 | 在工作中的作用 |
| --- | --- |
| 工作区与会话 | 工作区划定可访问的文件范围。会话记录需求、执行步骤和成果，重新打开时可以接着做。 |
| 应用模式 | 中间是网页、表格、文稿或画布，右侧是对话、知识库和文件。你与智能体操作同一份内容。 |
| 智能体与工具 | 主智能体协调任务，子智能体按专长分工。DeepSeek Harness 根据所选模型和授权调用工具，技能保存可复用的做法。 |
| 知识库与记忆 | 知识库存放资料与成果，记忆保存偏好和约定。换到新项目时，可以分别决定引用什么资料、沿用哪些做法。 |

## 工作首页

点首页图标开始新会话，或按最近使用时间和工作区找回看板、笔记与文件。拖动侧栏可以调整宽度或收起列表，常用应用可以重新排序。各应用的最近会话保持同步，重新打开会话时可恢复上次的应用模式和右侧页签。

**模型与执行权限**　选好本机或项目工作区，添加文件或引用知识库资料，设定工具权限后，用文字或语音交办任务。内置模型套餐提供豆包、Kimi、MiniMax、DeepSeek、GLM 等国产模型。执行过程中可以查看进度，打开交付物继续编辑。

![工作首页输入框上方展开的模型菜单](https://github.com/user-attachments/assets/3bd55ede-0ae7-4092-88b6-cf6ee533e412)

*当前选用 DeepSeek V4 Pro，可在这里切换模型或添加自定义模型。*

### Siren 随声指令

**macOS · Beta**　登录后从侧栏开启 Siren。连续说出几步操作，停顿后，Siren 会结合当前页面、选区和筛选条件依次执行。可以指着控件问它的用途，接着说「点这个」。遇到同名选项时，按编号选择即可。

<table>
<tr>
<td width="33.33%" valign="top" align="center">

![Siren 识别打开研究看板的指令](https://github.com/user-attachments/assets/c5413856-6bd5-4a9f-80a0-c0194aaf996b)

*打开研究看板*

</td>
<td width="33.33%" valign="top" align="center">

![Siren 识别对比两张卡片的指令](https://github.com/user-attachments/assets/34b369f0-1508-4639-9f73-49dd0c244519)

*对比这两张卡片*

</td>
<td width="33.33%" valign="top" align="center">

![Siren 识别翻页指令](https://github.com/user-attachments/assets/bfd4ee80-80e2-4685-857e-05b2959de848)

*切换到下一页*

</td>
</tr>
</table>

在研究看板上，可以直接说出想比较的卡片。在表格里，可以按表头查数、汇总或修改单元格。在演示里，可以指定某一页，调整标题、正文和讲稿。

![研究画布上的估值参数、敏感性矩阵和分红记录](https://github.com/user-attachments/assets/c97da6e6-306f-41c4-b9ba-5e92ddf2fc8a)

*在估值与回报页对照每股收益、估值假设和历年分红。*

## 应用模式

| 工作 | 应用与功能 |
| --- | --- |
| 沟通与协作 | [聊天](#聊天应用模式) · [数字易方达](#数字易方达应用模式) · [主智能体与记忆](#主智能体与记忆) · [智能体接待](#智能体接待) |
| 研究与数据 | [研究看板](#研究看板应用模式) · [生成研究工作台](#从需求到研究工作台) · [浏览器](#浏览器应用模式) · [表格](#表格应用模式) · [研报交付](#研报交付) |
| 内容创作 | [笔记与 AI 随航](#笔记应用模式) · [演示](#演示应用模式) · [图像](#图像应用模式) · [视频生成](#在工作会话中生成视频) |
| 知识与自动化 | [知识库](#知识库应用模式) · [插件、MCP 与技能](#插件mcp-与技能应用模式) · [定时任务](#定时任务应用模式) |
| 应用开发 | [创建新应用](#创建新应用应用模式) · [从会话发布应用](#从会话发布应用) |

本指南基于 2.0.6，截图使用演示资料。预览功能已单独标注，部分能力取决于账号和服务权限。

### 聊天应用模式

从组织通讯录发起私聊或群聊，也可以按用户 ID 添加跨组织联系人。支持引用、转发、表情、文件、截屏和录屏，撤回的文字可重新编辑。从搜索结果能回到消息原文，右侧助手可以总结讨论、提取待办和起草回复。

![周五午间分享会群聊中的联系人、三位智能体和讨论记录](https://github.com/user-attachments/assets/3068d4b8-dbde-4989-9a7b-797548d9adcf)

*同事提出把会议纪要改成行动清单，三个智能体分别建议流程、练习材料和模板栏目。*

**创建和邀请智能体**　在「联系人」里描述助手的职责，或逐项设置名称、头像、角色、模型、技能、知识库与使用权限。每个智能体都有独立记忆。把智能体邀请进群后，@ 它即可交办任务或设置提醒。生成的文件会回到原群，成员可在右侧预览文稿或网页。

![创建智能体对话框中的模型、头像、角色、技能和使用范围](https://github.com/user-attachments/assets/5a5dcd8e-e767-4697-9e54-2dce86aa6a6a)

*议程规划助手负责为每个议题安排负责人和讨论时间。*

### 数字易方达应用模式

**功能预览** · 在三维办公区找到同事的数字分身，也就是对方的主智能体。可以单独提问，也可以召集多个分身开会，让它们围绕同一议题讨论、分工。右侧保留发言、任务和交付记录，切换话题后仍能回到原讨论继续追问。

![数字分身在会议桌前讨论，右侧同步保留各方发言](https://github.com/user-attachments/assets/d609e2df-7edb-4e55-8124-de985dcbf73e)

*本地演练中，参会分身讨论如何用半小时把会议纪要改成行动清单。*

<table>
<tr>
<td width="50%" valign="top" align="center">

![数字易方达办公区全景与右侧会议面板](https://github.com/user-attachments/assets/a83667a0-25e8-41a7-a152-c17e959fe888)

*从办公区召集参会分身。*

</td>
<td width="50%" valign="top" align="center">

![分身返回工位，右侧保留协作成果](https://github.com/user-attachments/assets/be368952-ca08-4ada-b990-4328369955fa)

*会后留下分段议程、行动模板和邀请文案。*

</td>
</tr>
</table>

### 主智能体与记忆

在「探索 → 我的分身」中可以搜索、修改和删除主智能体的长期记忆。经常使用的写作格式、图表标注和交付要求可以在后续会话中沿用。预览版还提供独立的「群聊记忆」。其中的团队约定在各个群聊中通用，私聊时不会引用。

![我的分身中的长期记忆开关和三条可编辑的工作约定](https://github.com/user-attachments/assets/fdaaf822-5625-494e-ba12-7652f1bc5de7)

*周报沿用易方达模板，每张图表都要标明数据来源。*

#### 智能体接待

联系人可以从你的资料卡或私聊头像找到主智能体，两个入口通向同一段对话。「智能体接待」与其他会话按时间排列。打开后可按访客查看未读消息，了解智能体已经答复的内容，必要时以本人身份继续回复。

![智能体接待按访客列出未读消息，右侧显示选中的交流记录](https://github.com/user-attachments/assets/c8b3cec7-b6db-41a0-90c5-c4445a60af1a)

*访客确认交稿时间，也问到上次的示例能否再次使用。*

### 研究看板应用模式

从组件库把指数、自选股、行情、资讯与公告放到同一张画布。连接组件后，选中标的就能联动查看走势和披露文件。核对数据时，可以查看卡片上的单位、来源和更新时间。

![研究看板入口和右侧知识库中的研报、公告与工作簿](https://github.com/user-attachments/assets/7bc61752-bb1d-4a89-8497-ec8ef212fa40)

*从知识库选取建看板所需的研究资料。*

<table>
<tr>
<td width="50%" valign="top" align="center">

![自选列表选中五粮液，关联行情、新闻和公告同步更新](https://github.com/user-attachments/assets/39b5c668-a10b-470f-9b3d-b73ba93c2f1a)

*切换到五粮液，行情图和公告列表随选择更新。*

</td>
<td width="50%" valign="top" align="center">

![研究看板上并列的新闻与公司公告列表](https://github.com/user-attachments/assets/1d4018d2-8573-4eee-916a-f2e3c3895c28)

*将新闻报道与公司公告按时间对照。*

</td>
</tr>
</table>

**研究工具预览**　支持并排比较多家公司的年报，按年份查询世界银行指标，或按期限对照美国国债收益率。

#### 从需求到研究工作台

在右侧说明研究对象、时间范围和比较口径。智能体先规划页签，再生成图表、明细和资料卡。生成后可以调整布局，为支持更新的组件设定刷新时间，也可以把看板共享给同事。

<table>
<tr>
<td width="50%" valign="top" align="center">

![研究看板规划卡片与右侧生成需求](https://github.com/user-attachments/assets/568d3579-6d74-479e-beb4-8353626bb32f)

*先确定行情与业绩、估值与回报、公告与关注三个页签。*

</td>
<td width="50%" valign="top" align="center">

![研究看板首批五张组件生成卡片与总体进度](https://github.com/user-attachments/assets/33ddc317-8bc3-4d70-a486-8509a97e13d2)

*首批五张卡片开始生成，右侧跟踪全部 15 个组件。*

</td>
</tr>
</table>

工作台支持深色、浅色、彭博风格和易方达主题。生成前可以直接指定显示风格，之后也可以切换。

<table>
<tr>
<td width="50%" valign="top" align="center">

![白酒行业工作台的自选股、个股行情、业绩趋势和同业比较](https://github.com/user-attachments/assets/d0334a32-b416-49a7-beb8-386b73253809)

*在深色工作台对照三家白酒公司的业绩。*

</td>
<td width="50%" valign="top" align="center">

![同一研究工作台切换为易方达主题](https://github.com/user-attachments/assets/b0d45885-2f3c-4cbb-8fdc-7055c3882c4f)

*切换到易方达主题，保留原有组件和布局。*

</td>
</tr>
</table>

### 浏览器应用模式

在多个标签页之间查阅资料，用收藏、历史记录和下载列表找回来源。右侧保留当前项目的会话与文件。授权后，智能体可以协助阅读网页、定位原文或操作页面，把出处与材料带回项目，供后续分析和复核。

![新标签页与知识库文件列表](https://github.com/user-attachments/assets/c184bcf5-0e0f-43c5-a661-e6b6d3e0f9be)

*打开新标签页时，项目资料仍在右侧。*

![左侧栏收起，企业邮箱登录页与右侧工作区并排显示](https://github.com/user-attachments/assets/21b8ec17-39dd-4481-a188-bfefc00db2f9)

*访问企业邮箱时可以继续查阅项目会话。*

### 表格应用模式

新建工作簿，或从本机和知识库导入 Excel、CSV 文件。框选区域后，可请智能体清洗数据、写公式、绘图或生成交互组件。原始数据、公式与试算参数留在工作簿中，调整假设时能对照原表复核计算结果，再用于笔记或演示。

<table>
<tr>
<td width="50%" valign="top" align="center">

![表格欢迎页与右侧知识库中的工作簿](https://github.com/user-attachments/assets/cdb457e4-4690-4b5e-bd95-7e132876c05b)

*新建工作簿，或从知识库拖入已有文件。*

</td>
<td width="50%" valign="top" align="center">

![同一工作表中的同比趋势图与原始数据](https://github.com/user-attachments/assets/598ec98b-3d4e-46db-8740-0ed47c2b8350)

*两条同比曲线显示净利润和经营现金流走势分化。*

</td>
</tr>
</table>

![工作簿中的现金流拆解组件、瀑布图和回款滑块](https://github.com/user-attachments/assets/48655622-1be6-4d48-8ada-e89904c79900)

*调整回款假设，查看应收款和存货如何影响经营现金流。*

### 笔记应用模式

可以导入 PDF、Word、TXT 或 Markdown，把引文、图表和判断写进同一份笔记。选中段落后，右侧助手可以核对依据、提出修改建议。审阅后可把确认的内容写回正文。

![笔记新建及导入入口，右侧列出研究材料](https://github.com/user-attachments/assets/15298d45-99d1-4b0e-b54b-3610b9418452)

*从研究资料开始整理笔记，保留可追溯的出处。*

**AI 随航**会按选定的检查强度标出数字、归因和表述上的疑点。点开标记可对照原始数据与计算过程，决定保留原文还是采纳修改。

![笔记编辑器中的 AI 随航检查强度菜单](https://github.com/user-attachments/assets/8ec13e41-a325-472a-bbb9-e21b70abd456)

*为研究笔记选择严格模式，检查全文。*

![AI 随航在正文标出增长率问题，右侧显示原值与计算过程](https://github.com/user-attachments/assets/08952d6e-4aa9-4b9e-b5eb-33ec686ed249)

*AI 随航发现同比与环比混用，列出两个比较基期和相应计算过程。*

### 演示应用模式

导入 PPTX，或用项目资料和模板生成可编辑的演示。可以给选中的图表加批注，让智能体只改当前页，或为整套演示补写讲稿。排练时支持全屏放映、朗读备注和自动翻页，定稿后可将 PPTX 或 PDF 存入知识库。

![演示欢迎页与模板、工作簿和参考资料](https://github.com/user-attachments/assets/71cf9849-4e33-4172-a11f-e9793ec87f7b)

*从知识库选取演示模板和参考材料。*

<table>
<tr>
<td width="50%" valign="top" align="center">

![易方达模板中的图表选区、批注与讲稿](https://github.com/user-attachments/assets/357332d3-2a65-48a1-959a-de721d7d10df)

*框选柱状图，要求保留原数据和品牌色。*

</td>
<td width="50%" valign="top" align="center">

![修改后的易方达模板横向条形图和讲稿](https://github.com/user-attachments/assets/f46e9483-2d9d-43d3-b4a5-bdc67ac0e3b9)

*在原页复核横向条形图及讲稿。*

</td>
</tr>
</table>

### 图像应用模式

从模板、提示词或参考图开始，分层编辑文字、主图和品牌元素。框选画布局部后，可让智能体只修改指定区域。成品可以导出或存入知识库，后续从「我的图像」重新打开，继续调整各个图层。

<table>
<tr>
<td width="50%" valign="top" align="center">

![图像画廊中的海报、会议背景和横幅模板](https://github.com/user-attachments/assets/c959bd31-6595-4c24-a42f-57359b7e55be)

*从画廊选择竖版海报或横向会议背景。*

</td>
<td width="50%" valign="top" align="center">

![品牌海报、独立图层和右侧修改指令](https://github.com/user-attachments/assets/44ab1dd4-64fe-4a95-aba2-911e45f9f612)

*更换主图和标题，保留品牌标志、版式和可编辑的文字图层。*

</td>
</tr>
</table>

#### 在工作会话中生成视频

开通 Seedance 服务后，可以引用图片，指定时长、画幅和声音。修改图片、分镜或视频时，原会话会沿用先前的要求。生成后可以在客户端预览和下载成片。

![工作会话内的视频预览、播放速度和下载菜单](https://github.com/user-attachments/assets/e06343f7-8e3c-4799-b08d-018bcf364885)

*在会话中逐段预览产品短片，调整播放速度或下载 MP4。*

### 知识库应用模式

按文件类型、来源或收藏状态筛选资料，在右侧预览、下载或整理。保留来源记录的文件可以回到原会话核对。把文件拖入对话即可引用，也可以在表格、笔记或演示里继续编辑。

![知识库全部文件、筛选项和右侧工作面板](https://github.com/user-attachments/assets/907dc503-7145-4320-adb7-c6e64d493b1c)

*从「全部文件」找回原始工作簿、研报和演示模板。*

**资料访问范围**　只有你私聊自己的智能体时，才能使用「全部知识库」。群聊和联系人私聊分别授权。你离线时，联系人仍可查询获准访问的云端资料。群聊需要查阅本机文件夹时，你的电脑必须在线。

![知识库授权面板中分别设置群聊和私聊权限](https://github.com/user-attachments/assets/ff4d8fcd-79b0-478c-9818-c15623d6fbef)

*这里仅允许联系人在私聊中查阅获授权的云端资料，群聊权限保持关闭。*

### 插件、MCP 与技能应用模式

从市场或团队目录安装插件和技能。通过 MCP 连接外部数据与工具，在右侧对话中配置连接和权限。可以把常用的分析步骤、核对口径和交付要求写成技能，供主智能体或子智能体反复使用。

<table>
<tr>
<td width="50%" valign="top" align="center">

![插件列表、连接开关和知识库侧栏](https://github.com/user-attachments/assets/251c79ef-b59e-4607-9af4-a7a2fc7167b5)

*查看已安装的扩展和连接状态。*

</td>
<td width="50%" valign="top" align="center">

![技能市场中的分类筛选与可安装技能](https://github.com/user-attachments/assets/8282aceb-ee2f-4020-a664-1cb84484c1d2)

*搜索资料引证、公告核对和会议纪要等技能。*

</td>
</tr>
</table>

**共享技能**　为智能体选定技能后，获授权的同事可以通过它使用已同步到云端的技能指令，即使你已离线。取消选择即可撤销相应授权。

![我的分身中为主智能体单独启用的两项技能](https://github.com/user-attachments/assets/73ff88e4-9271-463e-a2d8-3e944f8b786d)

*主智能体可以使用研报写作和演示制作两项技能。*

### 定时任务应用模式

在右侧对话里设置执行时间、时区、工作区、工具权限与通知条件。每项任务都有专属会话，可回看历次运行状态和成果。立即运行或删除前需要确认。本机任务需要客户端运行，聊天智能体设置的群提醒在你离线时也能送达。

![八个定时任务与研究周报的重复、工作区和通知设置](https://github.com/user-attachments/assets/e42ebfe9-672f-404c-9535-edf403897712)

*每周五 16:30 汇总看板和笔记中的新结论，生成保留图表来源的研究周报。*

### 研报交付

在工作会话中明确研究标的、截止日期和分析口径，引用披露文件生成研报。交付前可对照来源复核财务数据和估值假设，审阅风险与待核实事项。报告支持 HTML 和 PDF，后续可在原会话更新，保留前次分析依据。

![研报会话中的估值说明、文件交付与右侧报告预览](https://github.com/user-attachments/assets/a5fc5357-d6f6-4ed4-b095-4808bc8467b9)

*对照会话里的估值假设，逐页核对报告正文。*

### 创建新应用（应用模式）

直接描述需要的工具，或先在原型画板上安排布局、定义交互。智能体根据原型生成代码，你可以在预览中试用，再圈选需要调整的区域并说明要求。也可以部署兼容的 Vite 项目，或从公开仓库构建并预览 Next.js 应用。

<table>
<tr>
<td width="50%" valign="top" align="center">

![创建新应用的起始页与右侧参考资料](https://github.com/user-attachments/assets/de704c51-9e5f-43d3-96e3-c031248742fc)

*从空白原型开始，或继续最近的项目。*

</td>
<td width="50%" valign="top" align="center">

![文档比对原型画板中的旧稿、新稿和差异清单](https://github.com/user-attachments/assets/7e7259c3-638d-427e-85d4-a567eafe3678)

*先排好两份文档和差异清单的位置。*

</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top" align="center">

![从原型生成应用代码的过程](https://github.com/user-attachments/assets/9d6280bf-1e19-4384-b558-cf8e73ba5a88)

*根据原型生成文档比对工具。*

</td>
<td width="50%" valign="top" align="center">

![修改应用时的进度蒙版和右侧追加要求](https://github.com/user-attachments/assets/cfc4e96e-d751-4107-be4d-3030453c6092)

*在同一项目追加要求，等待预览更新。*

</td>
</tr>
</table>

#### 从会话发布应用

把工作会话中的网页文件、预览或交互组件发布到本机「我的应用」，还可以将它添加到右侧「＋」菜单。中间工作区与侧栏共用已保存的数据。要改版时，回到原会话就能继续编辑并发布更新。

![发布应用窗口中显示预览、名称、图标和侧栏快捷方式](https://github.com/user-attachments/assets/c3e26c1a-c7ea-4697-b19e-ba0728a199fd)

*发布文档比对工具时，同时把它加入右侧「＋」菜单。*

![文档比对应用中的双栏原文、差异定位和导出选项](https://github.com/user-attachments/assets/b3433395-6402-47ce-835d-fae3cdee5415)

*两版文档同步滚动，可筛选改动、查看差异解读并导出 CSV。*

## 探索与个性化

探索页支持跨会话、看板和笔记搜索。六个页签分别提供用例演示、应用入口、近期文件、主智能体设置、桌面外观与订阅用量。

**快速开始**提供九个内置用例，逐步展示完整任务。中途退出后，可从上次停下的步骤继续播放。

![探索的快速开始页与内置用例](https://github.com/user-attachments/assets/7f89061a-337a-4a87-a884-c938c8344e67)

*从自选行情看板的演示开始。*

**应用程序**集中列出内置应用和已发布的工具。从最近项目可以回到原会话，继续修改应用。

**最近使用**按时间列出文件，选中文档即可在右侧预览，也可以进入知识库整理资料。

<table>
<tr>
<td width="50%" valign="top" align="center">

![应用程序目录中的内置应用和创建入口](https://github.com/user-attachments/assets/4ffd1329-3f7a-4dd0-86a0-791f35471ce8)

*从应用目录进入研究看板或创建新应用。*

</td>
<td width="50%" valign="top" align="center">

![最近使用的演示、文档和工作簿卡片](https://github.com/user-attachments/assets/ce8bcd6b-b58f-40d9-a122-d53611099046)

*从近期文件找回行业周报。*

</td>
</tr>
</table>

**我的分身**展示主智能体的角色、长期记忆和知识技能摘要。翻转工卡可查看模型和使用权限，点击对应条目可编辑设置。摘要每天更新。预览版还支持自定义三维形象。

![主智能体工卡和角色、长期记忆、知识技能摘要](https://github.com/user-attachments/assets/d8291e18-80d6-4030-ae36-929cd506e212)

*在分身工卡旁核对已保存的约定和可用技能。*

在**主题壁纸**中选择内置背景或添加自己的图片。在 macOS 和 Linux 上还可以使用动态背景，或根据提示词和参考图生成壁纸。

![探索中的主题壁纸预览和添加入口](https://github.com/user-attachments/assets/a305f3f6-1280-4e6e-8058-e6501ec24a3e)

*预览桌面背景，或加入自己的图片。*

登录后，在**管理用量**中查看订阅等级、剩余额度和下一次重置时间。

![订阅等级、五小时与每周的剩余额度和重置时间](https://github.com/user-attachments/assets/5f550a83-5a38-4271-bae2-7613b598974c)

*示例账户的五小时额度还剩 68%，本周额度还剩 43%。*

## 安装与更新

[官方下载页](https://updates.evanarts.com/download/ework-odyssey) · [安装指南](https://updates.evanarts.com/download/ework-odyssey?guide=1) · [更新日志](docs/releases/)

- **macOS · Apple Silicon**　[下载 DMG](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)。支持 macOS 12 及以上。打开磁盘映像，将 EWork Odyssey 拖入「应用程序」。
- **Windows · x64**　[下载 EXE](https://updates.evanarts.com/download/ework-odyssey-windows-x64-setup.exe)。运行安装程序，此通道提供 EWork Odyssey Dev 开发预览版。
- **Linux · x64 / ARM64**　[下载 x64 AppImage](https://updates.evanarts.com/download/ework-odyssey-linux-x64.AppImage) · [下载 ARM64 AppImage](https://updates.evanarts.com/download/ework-odyssey-linux-arm64.AppImage)。在使用 glibc 的系统上运行 `uname -m`，`x86_64` 对应 x64，`aarch64` 对应 ARM64。如已安装 Debian 版，请先退出。给 AppImage 添加执行权限后即可打开。[Linux 客户端手册](docs/sherlock-linux.md)

在 Mac 上也可以通过 Homebrew 安装。

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

在「设置 → 关于」检查更新。使用 Homebrew 更新时，先退出客户端，再依次运行以下两条命令。[安装与迁移说明](docs/sherlock-homebrew.md)

```sh
brew update
brew upgrade --cask ework-odyssey
```

## 本地开发

在源码目录运行 `npm ci`，再按[本地测试手册](docs/sherlock-local-test-runbook.md)构建并启动 macOS 客户端。客户端集成 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)，源码采用 [MIT 许可证](LICENSE)。
