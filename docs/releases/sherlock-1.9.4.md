# EWork Odyssey 1.9.4

## 中文

- 智能体记忆 · 每个智能体有独立记忆。在助手设置的知识库旁，可查看、编辑和启停记忆。
- 群聊记忆 · 本人在群里 @ 自己的智能体时，可以调用私聊里记住的偏好，也可以把群里的新偏好沉淀到同一份记忆。
- 记忆开关 · 修复开启时白色滑块超出轨道的问题。
- 聊天 · 后邀请的成员加入时，提示显示在会话的新消息下方。已有群可以邀请自己的智能体。联系人页收到未读消息时，最近会话页签显示红点。
- 群聊任务 · @ 自己的智能体时，可在已授权范围内操作本机和 EWork、查看实时进度，并把新生成的文件或明确指定的本机文件直接发到原群。
- 界面文案 · 易沟通更名为「聊天」，原对话模式更名为「工作」。通过「新建工作」创建的会话默认显示为「新工作」。移除重复贴纸。

- Windows x64 Dev · 延续 1.9.3 的安装修复。安装路径含空格时，升级可保留程序文件，并让客户端和快捷方式继续正常启动。

## English

- Agent memory · Each agent has its own memory. View, edit, or turn it on and off next to the knowledge library in Agent Settings.
- Group memory · Mention your own agent in a group to use preferences learned in direct chats or save new group-chat preferences to the same memory.
- Memory switch · Fixed the thumb extending beyond the track when turned on.
- Chat · Join notices for members invited later appear below the latest messages. Add your agents to existing groups. Recent Chats shows an unread dot while Contacts is open.
- Group tasks · Mention your own agent to use authorized local and EWork capabilities and see live progress. It can deliver generated files or explicitly requested local files directly to the originating group.
- Interface labels · The messaging app is now Chat and the conversation mode is now Work. New Work starts a session titled New Work. Removed a duplicate sticker.

- Windows x64 Dev · Carries forward the 1.9.3 installer fix. Upgrades from paths containing spaces preserve program files and keep the app and its shortcuts working.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包和旧签名兼容更新。本版跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。
- Windows x64 通过现有 EWork Odyssey Dev 更新通道提供。
- 三端统一为 1.9.4。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.9.4/sherlock-mac-arm64.dmg)
- Linux x64 [AppImage](https://updates.evanarts.com/releases/v1.9.4/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.9.4/sherlock-linux-x64.deb)
- [Windows x64 Dev 安装包](https://updates.evanarts.com/preview/windows/releases/v1.9.4/sherlock-dev-windows-x64-setup.exe)

## 发布验证

- 三端更新入口已开放 1.9.4，发布归档均由提交 78c4f2b728fddabbc627bd42beb248e077620d6a 生成。
- 用最终安装包验证三端真实主界面及聊天入口。Linux 实测 AppImage 和 UOS Debian 包。Windows 从 1.9.3 原位升级，核对含空格的安装目录、可执行文件、快捷方式和用户数据。
- 核对公开安装包的大小、校验值、单段 Range 和缓存规则。macOS DMG 完整下载后验证映像及 Developer ID 签名，按要求跳过 Apple 公证。Windows Dev 更新清单通过 Ed25519 验证，安装器和应用均为未签名预览包。
- macOS 和 Linux 从 1.9.2、Windows Dev 从 1.9.3 重建差分产物，SHA-512 均与 1.9.4 发布归档一致。传输量为 macOS Developer ID 102.0 MiB、macOS 兼容签名 151.4 MiB、Linux x64 AppImage 40.5 MiB、Windows x64 Dev 37.8 MiB。
- Homebrew Cask 已同步并从公开软件源核验。Tap 提交为 ae1967b1a1e9bd9b8608903159950ce593ec4ccb，DMG SHA-256 为 ebc06082356a080cc6367122fd0f817608e5130ef6cbb08c352d22e967519274。
- 归档清理了 1.9.1 的 6 个完整安装资源，并核验保留的差分索引。
