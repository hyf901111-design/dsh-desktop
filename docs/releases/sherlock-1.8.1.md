# EWork Odyssey 1.8.1

适用于 Apple Silicon Mac。以下覆盖 1.8.0 之后合入主分支的产品改动。测试和集成记录见[完整提交对比](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/compare/66715f449ee0...de0dd34aa)。

## 中文

- **动态壁纸** · 在「探索 → 主题壁纸」加入粒子潮汐、星河漫游、字符扰动、等离子流光、弦波流光和幽丝浮光。粒子潮汐按同屏对照调整了浪形、颗粒密度与起伏速度，空白处保留光标浮动和点击涟漪。六款壁纸支持深浅色、悬停预览和重启恢复。窄窗口的英文标题保持完整可读，调整窗口大小重新分页后仍按原顺序显示卡片。
- **应用欢迎页** · 为研究、表格、演示和图像补齐欢迎页与最近项目。顶部切换先进入对应欢迎页，保留原会话、标题和草稿，选定项目或发送首条消息后再创建或恢复会话。欢迎页保留右侧工作区，按当前项目显示对话，并统一文件拖入提示和深浅色新建按钮。
- **最近项目和右侧栏** · 最近项目统一顶栏及列表样式，窄窗口操作区可换行。返回最近项目时恢复右侧页签。右侧会话、回复操作和读写工具跟随中央实际可见的应用，知识库常驻，可从右侧拖入文件。
- **会话与顶栏** · 修复应用切换时标题重复或被覆盖、从历史打开图像时标题缺失、欢迎页标题丢失、默认侧栏页签顺序和顶栏菜单问题。最近与工作区会话使用一致的「更多」入口，修复悬停位置和新对话入口。搜索高亮与回车打开的会话一致。
- **对话稳定性** · 修复直接问答因运行上下文更新触发重复回复，以及要求禁用工具、限定回复格式时的重复生成。修复首页发送提示和流式文字顺序。为首轮标题生成预留足够输出预算，降低长期停留在临时标题的情况。模型没有可选推理档位时可直接打开模型列表。
- **工作状态反馈** · 右侧会话实际读写工作区时出现蓝色呼吸光。光效跟随应用读写和演示进度，柔化亮暗和显隐过渡，修复笔记或演示确认图表时的无关亮起。
- **研究组件库** · 组件按类别分组，把自定义组件提升为一级分类。新增可搜索、可与自选股联动的四类财务组件，改进原生图表与时间轴，完善研报、财报联动和财务报告期选择。组件说明更集中，弱化表内滚动条，去掉分红时间轴的重复展开入口。
- **研究工作台生成** · 根据研究管理、行情、行业、事件与组合任务选择合适的组件和视图。完整的原生组件配置可以直接生成看板。缺少面板时提供可修正提示，资讯组件缺省提示词时仍可生成。创建或重跑时准备正确的工作目录，保留显式指定的看板名称。通用规划提示更简洁，工具仍提供完整的面板和来源复用说明。
- **研究画布与协作** · 自动补位和一键整理保持稳定的阅读顺序，空看板也可执行整理。首屏更清楚地展示证据及后续节点。工作台阅读页签与实际栏目对齐，卡片高度随内容调整。共享看板显示消息排队状态，校准邀请状态并支持重试看板迁移。
- **行情演示** · 修复英文环境无法加入自选股。演示结束后回到指数概览，交接后自动恢复报价，切换组件时减少闪卡。
- **表格与 Excel** · 离开表格时记住当前工作表，切换历史会话前保存编辑。演示通过可见的工作簿落点导入文件。Excel 导出保留可编辑的表格和图表，恢复图表坐标轴并修正数值标签。
- **笔记** · 首次打开斜杠菜单时保留编辑焦点。统一笔记和表格的组件分类菜单。切换应用时保留笔记选区的修改建议。
- **演示文稿** · 补齐新建步骤、逐步演示中的选区引用和常用控件的中英文文案。编辑指定选区时保留相邻文本，修复窄窗口的英文子菜单截断，并提高对误触及短时布局变化的容错。
- **图像与探索演示** · 新增「新品首发海报」示例，展示逐层改稿并保留一次撤销。缩短从探索进入应用的首屏等待，图像和文档演示先显示界面再完成工作区绑定。修复图像演示模型选择、英文基金海报与画布关联以及会话就绪问题。引导演示准备期间切换工作区时，保留用户刚打开的界面。
- **图像错误提示** · 明确区分额度不足等生成失败原因，并提高深色模式下错误提示的对比度。
- **应用创建与本地化** · 补齐应用工厂、定时任务和演示批注的英文文案。README 新增应用创建的实机演示，介绍对话生成、原型画板、可操作预览、标注修改和应用发布。
- **定时任务** · 同步任务表单与默认执行工作区。
- **窗口与文件拖放** · 修复快速拖动 macOS 窗口边缘时尺寸没有及时变化，以及在知识库窗口内拖放文件中断的问题。
- **macOS 更新** · 修复应用路径别名导致更新器误判为不同应用。升级前只保存已加载的画布和办公编辑，避免触发多余保存。限制签名扫描并发，避免耗尽文件描述符。

## English

- **Animated wallpapers** · Explore → Wallpapers adds Contour Tide, Galaxy, Letter Glitch, Plasma, Line Waves, and Ghost Fibers. Side-by-side tuning refined the contours, particle density, and motion of Contour Tide. It responds to the pointer and creates ripples on click. All six support light and dark appearances, hover previews, and persistence across restarts. English titles remain readable in compact windows. Wallpaper cards retain their order when resizing changes pagination.
- **App welcome screens** · Research, Spreadsheets, Presentations, and Images have welcome screens and recent projects. The top bar opens the target welcome screen and keeps the current conversation, title, and draft until you select a project or send a first message. The right workspace remains available. File drop prompts and new buttons are consistent across appearances.
- **Recent projects and side pane** · Recent projects use a consistent toolbar and list. Actions can wrap in narrow windows, and returning restores the right-hand tab. Conversations, reply actions, and workspace tools follow the visible app. The knowledge library stays available for dragging in files.
- **Conversations and title bar** · Fixed duplicate, replaced, and missing titles when switching apps or reopening image history. Corrected side tab order and menus. Recent and workspace conversation rows have consistent More controls, including for new conversations. Search highlighting and Enter now select the same result.
- **Chat reliability** · Fixed duplicate replies triggered by context updates, shorthand that disables tools, or requests for a specific response format. Fixed the home send prompt and streaming text order. First-turn title generation has more output budget, and the model list opens directly when reasoning levels are unavailable.
- **Working feedback** · A blue pulse reflects workspace reads and writes in side conversations. It follows actual app and demo activity, with smoother transitions. Chart confirmation in Notes and Presentations no longer triggers an unrelated pulse.
- **Research component library** · Components are grouped by category, with custom components at the top level. Four searchable financial components link to the watchlist. Updated native charts, timelines, research and filing links, and reporting-period controls. Consolidated descriptions, softened table scrollbars, and removed redundant dividend timeline expand controls.
- **Research workbench generation** · The workbench selects components and views for research management, market, industry, event, and portfolio tasks. Complete native configurations can generate a board directly. Missing panels produce actionable feedback, and news widgets work without custom prompts. Creation and reruns use the correct working directory and preserve explicitly supplied board names. The general planning prompt is shorter, and the creation tool retains the full panel and reusable-source guidance.
- **Research canvas and collaboration** · Automatic placement and arrangement keep a stable reading order. Arrangement works on an empty board. The first view makes evidence and next steps easier to find. Reading tabs and card heights follow the current section. Shared boards show queued messages, more accurate invitation states, and a retry for board migration.
- **Market demo** · Fixed adding watchlist stocks in English. After the walkthrough or handoff, the index overview and live quotes resume. Component transitions flash less.
- **Spreadsheets and Excel** · The active sheet is remembered when leaving. Edits are saved before switching to conversation history. The demo imports files at a visible workbook drop target. Excel exports preserve editable tables and charts, show axes, and correct numeric chart labels.
- **Notes** · Opening the slash menu for the first time preserves editor focus. Notes and Spreadsheets use the same component categories. Switching apps preserves suggestions for a selected note passage.
- **Presentations** · Completed creation steps, selection references in step-by-step playback, and English/Chinese editor controls. Selection edits preserve adjacent text. English submenus fit narrow windows, and walkthroughs tolerate accidental input and brief layout changes.
- **Images and Explore demos** · Added a product-launch poster walkthrough that revises individual layers and keeps one undo step. Explore opens the target app sooner. Image and document demos show the app before workspace binding finishes. Fixed demo model selection, the English fund poster's canvas link, and conversation readiness. A demo preparing in the background preserves a workspace you have just opened.
- **Image errors** · Generation errors explain quota failures and have better contrast in dark mode.
- **App creation and localization** · Completed English copy for App Factory, scheduled tasks, and presentation annotations. The README shows the desktop workflow for creating an app by chat or sketch, trying the live preview, annotating changes, and publishing.
- **Scheduled tasks** · Kept the task form and its default execution workspace in sync.
- **Window and file drag** · Fixed dropped resize updates when dragging the macOS window edge quickly, and interrupted file drags inside the knowledge library.
- **macOS updates** · Fixed path aliases causing the updater to reject the same app. Before updating, the client saves only loaded canvases and office edits. Signature scan concurrency is bounded to avoid running out of file descriptors.

## 发布范围

本版提供 macOS Apple Silicon 安装包、标准应用内更新和旧签名兼容更新。使用原有签名身份，本次按要求跳过 Apple 公证。

## 发布验证

- 构建提交为 `c0f8d9ac8ba0f6e89fe8763288365b9582882f7d`。90 项正式发布检查和 TypeScript 类型检查通过；主题壁纸、应用创建、研究工作台和引导演示亦完成相关聚焦复核。
- Apple Silicon 标准安装包和旧签名兼容桥均通过签名及完整性校验。标准客户端已在隔离配置中进入主界面，验证现有值保留、旧配置迁移及与 DSH Desktop 并存。
- 两个正式更新源均显示 1.8.1，内含中英文更新日志。下载入口通过文件名、缓存策略与单段 Range 核对。 [macOS Apple Silicon 安装包](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)
- 以已验证的 1.8.0 ZIP 和公开 blockmap 重建差分包。两个通道均使用单段 Range/206，合成包 SHA-512 与签名构建一致。

| 通道 | 传输字节 | 复用字节 | Range 请求 |
| --- | ---: | ---: | ---: |
| 标准通道 | 123,985,336 | 916,249,057 | 294 |
| 旧签名兼容通道 | 175,701,438 | 951,034,231 | 421 |

- Homebrew Cask 已同步并核验。DMG 的 SHA-256 为 `184e54afea8f203494a77542bb281111fd0c9a1316488f0a4c72b5cae1407c81`。 [软件源提交](https://github.com/awake-ai-lab/homebrew-tap/commit/710bac01357a459d58bee4838fcb44d7568d6114)
- R2 精确清理 1.7.5 的 5 个版本资源，已复核保留的 1.8.0 和 1.8.1 资源。
