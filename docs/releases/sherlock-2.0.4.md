# EWork Odyssey 2.0.4

## 中文

- Siren beta · 在 Mac 上登录后，连续说出操作时，Siren 会结合当前页面和选区理解指代。可以指着控件问用途，或按当前筛选条件追问文件、任务和插件。客户端内操作不移动系统鼠标。
- 演示与表格 · 可用语音按模板起草演示，指定页面修改标题、正文和演讲备注，或核对字号。也可说出表格里的名称来查数、按条件汇总和修改数值。复杂指令仍可能需要拆开说。
- 研究看板 · 用语音比较卡片、改标题或参照另一张卡片调整大小。操作前会核对当前看板和选区。
- 导入演示 · 保留 PowerPoint 文本框的禁止自动换行设置。署名和日期放在同一文本框时，减少日期被挤到下一行、遮住页脚的情况。
- 我的分身 · 在「探索」中翻看动态工卡，查看主智能体的设定、记忆和能力摘要，直接进入对应设置。摘要每天更新，修改后也会刷新。
- 智能体设置 · 在联系人中用简单模式描述需求，确认知识库、技能、记忆和访问权限。保存时同步所选技能，取消选择即可撤销对应授权。
- 最近使用 · 在「探索」里上下翻看最近文件，点卡片在右侧预览，也能直接进入知识库管理文件。
- 聊天搜索 · 从全局搜索或聊天的「最近会话」查找本机消息和联系人，点击消息结果回到原文。改善了搜索文字的对比度和摘要显示。
- 从对话创建应用 · 可将对话里的文件、预览或互动组件发布为本机应用，回到原对话继续改版。确认后可添加到右侧的「＋」菜单，中间工作区和右侧共用已保存的数据。
- 定时任务 · 在右侧对话里查看和修改当前任务表单，核对执行记录，管理可用工具。立即运行或删除前会请你确认。
- 插件与技能 · 可以在右侧对话中创建和修改个人技能、配置插件与 MCP、管理权限，并保留表单里还没保存的内容。
- 侧栏与图表 · 展开或收起侧栏都能拖动应用排序，放不下的入口收入「更多」。表格新图表会避开相邻计算列和已有图表，窄窗口优先排在数据下方。
- 伊萨卡之战 · 在右侧屏选八张牌组队，挑战三档难度的离线对手。升级开箱可解锁新卡牌，奖励仅用于本游戏。
- Mac 更新 · 改进标准版和兼容版的差分下载，保留上一版的更新文件，减少重复下载未改动的内容。

## English

- Siren beta · When signed in on Mac, point to a control to ask what it does or ask follow-up questions about filtered files, tasks and plugins. Siren uses the current view and selection for context. In-app actions leave your system pointer in place.
- Presentations and spreadsheets · Use voice to draft slides from a template, edit titles, body text and speaker notes, or check font sizes. Refer to records by name to look up values, calculate filtered totals and edit cells. You may need to split complex requests into shorter steps.
- Research boards · Compare cards, rename them or match another card’s size by voice. Siren checks the active board and selection before making changes.
- Imported presentations · PowerPoint text boxes retain their no-wrap setting. Author names and dates can share a line without pushing the date over the footer.
- My twin · Flip the interactive badge in Explore to review your primary agent’s profile, memory and capabilities, then open the relevant settings. Summaries refresh daily and after edits.
- Agent settings · In Contacts, describe your needs in Simple mode and review knowledge sources, skills, memory and permissions. Save to sync selected skills or deselect a skill to revoke access.
- Recent files · Scroll through recent files in Explore, preview them in the right pane or open the Knowledge Base to manage them.
- Chat search · Find contacts and local messages through global search or recent chats. Select a result to jump to the original message. Search text is easier to read and previews no longer get cut off.
- Apps from conversations · Turn files, previews or interactive components into local apps and update them in the original conversation. Add an app to the right pane’s + menu after confirmation. Both views share saved app data.
- Scheduled tasks · Use the conversation beside a task to edit its form, review run history and manage tools. Running immediately or deleting requires confirmation.
- Plugins and skills · Create and edit personal skills, configure plugins and MCP, and manage permissions in the right pane while keeping unsaved form edits.
- Sidebar and charts · Drag to reorder apps with the sidebar expanded or collapsed. Extra apps move into More. New spreadsheet charts avoid calculated columns and existing charts, and prefer a position below the data in narrow windows.
- Battle for Ithaca · Build an eight-card deck and face offline opponents at three difficulty levels in the right pane. Level up to unlock new cards in chests. Rewards apply only to this game.
- Mac updates · Both standard and compatibility builds keep the previous update files available and reuse unchanged data to reduce downloads.

## 安装验收

本次四个构建目标使用 main 提交 `0fab1c6f5db086fffdbb95baae93ec45fd35256b`。发布前通过 138 项发布相关测试、192 项功能专项测试、类型检查和编译。各平台使用本地模拟模型服务，验证新会话、模型切换、智能体身份回复和中英文更新日志。

- [macOS Apple Silicon](https://updates.evanarts.com/releases/v2.0.4/sherlock-mac-arm64.dmg) 通过 Developer ID 签名与磁盘映像完整性检查。本次跳过 Apple 公证。验证了兼容桥外层及内层签名、旧版数据迁移和 DSH Desktop 共存。
- [Windows Dev x64](https://updates.evanarts.com/preview/windows/releases/v2.0.4/sherlock-dev-windows-x64-setup.exe) 在 Windows 上从 2.0.3 覆盖安装并核对用户数据和快捷方式。沿用 Dev 预览通道，更新清单有 Ed25519 签名。安装程序和主程序未签 Authenticode，安装仍需用户确认。
- Linux x86_64 支持 [AppImage](https://updates.evanarts.com/releases/v2.0.4/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v2.0.4/sherlock-linux-x64.deb)。Linux ARM64 支持 [AppImage](https://updates.evanarts.com/releases/v2.0.4/sherlock-linux-arm64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v2.0.4/sherlock-linux-arm64.deb)。分别检查两种架构的启动、界面、模型会话和安装升级。

## 差分与分发

旧文件取自 2.0.3 实际发行包，macOS 分别覆盖初版和修订版两种缓存。使用公开地址的分段请求重组目标文件，核对完整文件的 SHA-512。含新索引一列统计缓存已有旧索引时的数据量，缺少旧索引时参见下一列。Linux AppImage 内嵌索引。比例按含新索引的大小计算。数据量不含传输协议开销。

| 从 2.0.3 更新 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 占完整包 |
|---|---:|---:|---:|---:|---:|
| Mac 标准版 · 修订包 | 42.45 | 43.33 | 44.21 | 880.10 | 4.92% |
| Mac 兼容版 · 修订包 | 51.49 | 52.44 | 53.38 | 962.05 | 5.45% |
| Mac 标准版 · 初版 | 134.95 | 135.82 | 136.70 | 880.10 | 15.43% |
| Mac 兼容版 · 初版 | 146.45 | 147.39 | 148.33 | 962.05 | 15.32% |
| Linux x64 AppImage | 35.14 | 35.14 | 35.14 | 864.66 | 4.06% |
| Linux ARM64 AppImage | 34.80 | 34.80 | 34.80 | 851.96 | 4.08% |
| Windows Dev x64 | 41.78 | 42.56 | 43.34 | 788.57 | 5.40% |

[统一下载页](https://updates.evanarts.com/download/ework-odyssey) 和各更新源已核对。保留 2.0.3 两条 Mac 通道的四个 ZIP 及各自的 blockmap，并保留 Windows Dev 的旧索引。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/ef8ae17ed7003ba880440d80071669fe1920afbf) 已同步到 2.0.4，DMG 的 SHA-256 为 `057a250a113a6bf629cf218c8e7aa8348f853c9c921b74c98d50f03d77423b22`。

## 公开更新源实测

Linux 用户从 2.0.3 AppImage 的「关于」页检查更新，下载完成后点「重启更新」。在两套隔离的 X11 桌面中，应用均自动重启到 2.0.4。升级前保存的笔记可重新打开，正文一致，追加内容后切换页面再打开也能读到。两个架构各通过 16 项窗口操作检查，包括四边和四角缩放、标题栏拖动、最大化、全屏及还原。复查 16 张完整桌面截图，未见连续白边。

| 环境 | 分段请求数 | 下载正文 MiB | 重启后完整性 |
|---|---:|---:|---|
| x86_64 指令转译及 AppImage 解包运行 | 67 | 35.14 | SHA-512 一致 |
| ARM64 虚拟机及 FUSE 挂载 | 64 | 34.80 | SHA-512 一致 |

统计取自客户端网络日志中 AppImage 的 HTTP 206 响应，不含更新清单、请求头和传输协议开销。Mac 和 Windows 验证了本地安装、公开差分重建与完整性，未执行线上更新后的自动重启。

两台测试机的 2.0.3 旧进程在进入重启阶段后，各记录了 10 条笔记请求处理器已注销的提示。进入重启阶段前未见该提示。2.0.4 启动后已核对原文和追加内容，未发现笔记丢失。
