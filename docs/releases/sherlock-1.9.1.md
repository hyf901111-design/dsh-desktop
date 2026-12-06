# EWork Odyssey 1.9.1

## 中文

- 文档比对 · 并排查看 PDF、Word 和文本，自动标出差异，支持同步滚动、连续查看 PDF 原页、导出 CSV，以及用当前账号的模型解读变更。
- 应用工厂 · 新应用按主题自动生成图标，生成完成即显示在顶栏，发布时默认沿用。仍可从图标库挑选或重新生成。
- 新功能介绍 · 更新后首次启动可观看「文档比对」演示，从创建原型、修改和生成应用，到导入两份 PDF、查看差异解读并发布。
- 易沟通消息 · 支持多选消息后删除、逐条转发或合并转发。转发记录可逐层打开，点击回复中的引用可定位原消息。
- 易沟通联系人 · 可折叠各组织并按姓名首字母浏览联系人。收起侧栏后，悬停易沟通图标可查看最近会话和消息时间。
- 易沟通附件 · 可从本地或右侧知识库把文件拖到聊天记录区作为待发送附件，拖入时会高亮可放置区域。

## English

- Document Compare · Review PDF, Word, and text documents side by side. Highlight changes automatically, scroll both panes together, read PDF pages continuously, export CSV, and analyze changes with your account’s model.
- App Factory · New apps get a themed icon that appears in the toolbar and is selected by default when publishing. Choose a library icon or generate a new one at any time before publishing.
- What’s New · On first launch after updating, watch the Document Compare demo. Follow the workflow from prototyping and editing to generating the app, comparing two PDFs, reviewing the analysis, and publishing.
- Messaging · Select multiple messages to delete, forward individually, or forward together. Open nested forwarded records and jump to the original message from a reply.
- Contacts · Collapse organizations and browse contacts by name initial. With the sidebar collapsed, hover over Messaging to see recent chats and message times.
- Attachments · Drag files from your computer or the Knowledge Library into the chat history to attach them. The drop area highlights while you drag.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包和旧签名兼容更新。本次跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。
- Windows x64 通过现有 EWork Odyssey Dev 更新通道提供。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.9.1/sherlock-mac-arm64.dmg)
- Linux x64 [AppImage](https://updates.evanarts.com/releases/v1.9.1/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.9.1/sherlock-linux-x64.deb)
- [Windows x64 开发预览版](https://updates.evanarts.com/preview/windows/releases/v1.9.1/sherlock-dev-windows-x64-setup.exe)

## 发布验证

- 2026 年 12 月 7 日，macOS Apple Silicon、Linux x64 和 Windows x64 Dev 的更新入口同步开放 1.9.1。三端归档均由构建提交 `c180fcbcf9d1155dd9e50e33594e41d8322d7d75` 生成。
- 使用最终归档启动三个平台，并模拟升级前的 1.9.0 客户端状态。均显示新版介绍和并排的「我知道了」「观看演示」按钮。macOS 验证了点击后启动文档比对演示。Linux 验证了 AppImage 和 Debian 两种入口。
- 核对了公开安装包的大小、校验值、单段 Range 下载和缓存规则。macOS DMG 完整下载后验证了映像及 Developer ID 签名，本版按要求跳过 Apple 公证。Windows Dev 验证了签名更新清单，安装器和应用均为未签名预览包。
- 从 1.9.0 的本地包和线上差分数据重建后，四个包的 SHA-512 均与 1.9.1 发布归档一致。网络传输量分别为 macOS Developer ID 103.6 MiB、macOS 兼容签名 151.9 MiB、Linux x64 AppImage 42.2 MiB、Windows x64 Dev 38.7 MiB。
- Homebrew Cask 已同步并从公开软件源核验。Tap 提交为 `70ed3d4166efd683615bb78fd23a5049104a0652`，DMG SHA-256 为 `da657b4c664e0e721ef876a6bacecfd99dcff313483728f8d87351087a2679f4`。
- 归档清理了 1.8.9 的六个完整安装资源。三个差分索引保留，公开地址已核验。
