# EWork Odyssey 1.9.5

## 中文

- 探索演示 · 修复从研究看板启动笔记演示时意外中断，以及研报演示输入位置变化时停播的问题。表格等演示会显示当前模型，未配置时显示离线演示。
- 快捷入口 · 修复编辑左侧栏时移除按钮遮挡「更多」菜单的问题。从研究看板等页面也能加载聊天会话列表。
- 工作首页和研究看板 · 输入框恢复无描边的半透明磨砂效果，主题切换恢复扫光，并修复画布两侧短暂露出底色的问题。
- 群聊 · 普通群成员可以邀请联系人。新入群的智能体可以总结可见的群历史，引用回复可以继续交办任务，生成的文件可直接交付到原群。
- 智能体代发 · 可明确委托个人智能体给联系人或已加入的群聊发送纯文本消息，支持即时发送和定时发送。代发消息会显示智能体标识。

## English

- Explore demos · Fixed an interruption when launching the Notes demo from a research board and a playback failure when the research report demo's input position moved. Spreadsheet and other demos show the selected model or an offline demo label.
- Sidebar · Fixed remove buttons overlapping the More menu when editing shortcuts. The chat list can load from research boards and other pages.
- Work home and research boards · Restored the borderless frosted composer and theme transition, and fixed background flashes at the board edges.
- Group chats · Group members can invite contacts. Newly added agents can summarize visible group history, continue tasks from quoted replies, and deliver generated files directly to the originating chat.
- Agent messaging · Explicitly ask your personal agent to send a text message to a contact or a group you have joined, immediately or on a schedule. Messages sent by an agent are labeled.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包及旧签名兼容更新。本版跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。
- Windows x64 继续通过现有 EWork Odyssey Dev 通道提供。更新清单经签名验证，安装程序未做 Authenticode 签名。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.9.5/sherlock-mac-arm64.dmg)
- Linux x64 [AppImage](https://updates.evanarts.com/releases/v1.9.5/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.9.5/sherlock-linux-x64.deb)
- [Windows x64 Dev 安装包](https://updates.evanarts.com/preview/windows/releases/v1.9.5/sherlock-dev-windows-x64-setup.exe)

## 发布验证

- 三端更新入口已开放 1.9.5，发布归档均由提交 2695d7dad7bc5b2edc69d9dbaa7b1a225b6c67b7 生成。
- macOS 签名客户端的九个探索演示均完整播放，相关演示显示模型名称或离线演示标签。
- 用最终安装包验证三端真实主界面及聊天入口。Linux 实测 AppImage 和 UOS Debian 包。Windows 从 1.9.4 原位升级，核对含空格的安装目录、可执行文件、快捷方式和用户数据。
- 核对公开安装包的大小、校验值、单段 Range 和缓存规则。macOS DMG 完整下载后验证映像及 Developer ID 签名，按要求跳过 Apple 公证。Windows Dev 更新清单通过 Ed25519 验证，安装器和应用均为未签名预览包。
- macOS 和 Linux 从 1.9.4、Windows Dev 从 1.9.4 重建差分产物，SHA-512 均与 1.9.5 发布归档一致。传输量为 macOS Developer ID 100.5 MiB、macOS 兼容签名 148.8 MiB、Linux x64 AppImage 40.6 MiB、Windows x64 Dev 36.7 MiB。
- Homebrew Cask 已同步并从公开软件源核验。Tap 提交为 35832b5faa8e969d05e031d49e2150205c1de2d9，DMG SHA-256 为 e6e7c0d6e9639bee12a34b180ea51e6848d6a3347ab6bddd9f670324603abc8c。
- 归档清理了 1.9.4 的 6 个完整安装资源，并核验保留的差分索引。
