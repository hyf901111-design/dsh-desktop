# EWork Odyssey 1.9.2

## 中文

- 易沟通智能体 · 可创建多个个人智能体，分别设置动画头像、名称、模型、角色提示词和知识库。联系人中的「我的智能体」支持折叠。
- 群聊协作 · 邀请自己的智能体入群，通过 @ 或引用它的消息发起任务。智能体思考时显示头像和动效，可把具体子任务交给群内其他智能体，并在收到反馈后汇总。群聊只会读取为该智能体指定的知识库。
- Athena · 可以按指定名称创建演示和表格，插图或写入后直接回读确认。多步任务结束后可在原会话继续追问。
- 表情回应 · 从消息工具栏快速添加或撤销表情回应，单聊和群聊中的其他成员可同步看到。更新默认表情，新增「狮零闪耀」「猿力觉醒」和自定义表情页签。
- 聊天体验 · 支持给自己发消息和文件、复制图片、按比例缩放并拖动查看图片。切回会话时保留原来的阅读位置，群成员加入记录持续可见，上传的新头像同步到联系人和最近会话。智能体会话可单独删除，子智能体可从设置中删除。
- 消息通知 · 管理员可发送全员通知，消息中心的新通知支持系统横幅。macOS 菜单栏可查看最近和进行中的任务，以及未读消息数。
- 群聊定时提醒和本机操作 · @ 自己的智能体可设置群聊定时提醒，到点由智能体发到原群，客户端退出后仍可送达。也可创建个人定时任务、操作发出指令的电脑和易工浏览器。
- 文档比对 · 应用欢迎页随右侧面板自适应，打开后可直接向智能体询问用途和当前可用操作。

## English

- Messaging agents · Create personal agents with their own animated avatars, names, models, role instructions, and knowledge libraries. Collapse the My Agents section in Contacts whenever you need more room.
- Group collaboration · Invite your agents to a group and start a task by mentioning them or replying to their messages. Their avatars show when they are thinking. Agents can delegate specific tasks and summarize the contributions. Group replies can use the knowledge library explicitly assigned to the agent.
- Athena · Create named presentations and spreadsheets, then verify inserted images and written cells in the same conversation. Continue with follow-up questions after a multi-step task finishes.
- Emoji reactions · Add or remove a reaction from the message toolbar. Participants see the change in direct and group chats. The emoji picker has a new default set, the Lion and Ape sticker packs, and a custom tab.
- Chat experience · Send yourself messages and files, copy images, or zoom and pan in the preview. Chats remember your reading position. Group join notices stay visible, and new profile photos sync to Contacts and Recent Chats. Delete an agent chat separately, or remove a secondary agent from its settings.
- Notifications · Administrators can broadcast announcements. New Notification Center items support system banners. On macOS, the menu bar shows recent and running tasks and your unread message count.
- Group reminders and local actions · Mention your own agent to schedule a reminder in the same group. Group reminders still go out when your desktop app is closed. You can also create personal schedules or ask the agent to operate your desktop and EWork browser.
- Document Compare · The welcome screen fits the right pane. Ask the agent what the open app does or which controls are available.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包和旧签名兼容更新。本次跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。
- Windows x64 通过现有 EWork Odyssey Dev 更新通道提供。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.9.2/sherlock-mac-arm64.dmg)
- Linux x64 [AppImage](https://updates.evanarts.com/releases/v1.9.2/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.9.2/sherlock-linux-x64.deb)
- [Windows x64 开发预览版](https://updates.evanarts.com/preview/windows/releases/v1.9.2/sherlock-dev-windows-x64-setup.exe)

## 发布验证

- 2026 年 12 月 7 日，macOS Apple Silicon、Linux x64 和 Windows x64 Dev 的更新入口同步开放 1.9.2。三端归档均由构建提交 `b3f164ec7d09f436cfc126466e77c642d7ac6452` 生成。
- 使用最终归档启动三个平台，验证真实主界面及易沟通的最近会话和联系人入口。Linux 验证了 AppImage 和 Debian 两种入口。
- 核对了公开安装包的大小、校验值、单段 Range 下载和缓存规则。macOS DMG 完整下载后验证了映像及 Developer ID 签名，本版按要求跳过 Apple 公证。Windows Dev 验证了签名更新清单，安装器和应用均为未签名预览包。
- 从 1.9.1 的本地包和线上差分数据重建后，四个包的 SHA-512 均与 1.9.2 发布归档一致。网络传输量分别为 macOS Developer ID 118.1 MiB、macOS 兼容签名 157.9 MiB、Linux x64 AppImage 51.3 MiB、Windows x64 Dev 52.7 MiB。
- Homebrew Cask 已同步并从公开软件源核验。Tap 提交为 `74daebf7ee9d84808f015b21e3c654d2d2ca00fe`，DMG SHA-256 为 `8199d1fc211befb76b9bce954c76539caecc2f71e56f37b9062a5cb6de95b43d`。
- 归档清理了 1.9.0 的 6 个完整安装资源，并核验了保留的差分索引。
