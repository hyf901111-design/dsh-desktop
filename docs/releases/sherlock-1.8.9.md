# EWork Odyssey 1.8.9

## 中文

- 跨会话检索 · 可查找其他对话中的历史消息，并从引用打开原消息。工作区标题旁的圆环显示会话索引进度，悬停可查看百分比。
- 跨应用协作 · 可以在右侧同一段对话中检索知识库，并切换到演示等工作区继续操作。点击结果中的文件链接即可在右侧预览原文件。
- 演示续播 · 演示被切页或组件菜单打断后，点击一次「继续播放」即可回到原会话，从中断处接着运行。当前步骤需要重试时会自动重试。修复公司风格 PPT 的保存问题。
- 导航和任务状态 · 加快新建对话与返回主页，恢复插件和定时任务图标。任务完成或停止后，侧栏转圈和工作区光效随任务结束。研究看板标题根据用户需求生成。
- Windows 开发预览 · 修复覆盖安装误判、延后安装时的差分缓存匹配问题，并复用未改动的内置插件，减少升级占用。

## English

- Cross-chat search · Find messages from other chats and open the original message from its citation. Hover over the progress ring next to Workspaces to see the indexing percentage.
- Cross-app workflows · Search your knowledge base in the right-side chat, then switch the workspace to Presentations or another app within the same chat. Open linked source files in the right pane.
- Resume demos · After a navigation or component menu interruption, click Resume once to return to the original chat and pick up where you left off. The current step retries automatically when needed. Fixed saving company-style decks.
- Navigation and task status · New Chat and Home open faster. Restored the Plugins and Scheduled Tasks icons. The sidebar spinner and workspace glow clear when work ends or stops. Research board titles are generated from your request.
- Windows Dev Preview · Fixed false errors during in-place installs and mismatched differential caches when installation is deferred. Updates reuse unchanged bundled plugins to save disk space.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包及旧签名兼容更新。本次跳过 Apple 公证。
- Linux x64 提供支持客户端内更新的 AppImage，以及使用系统包管理器安装的 Debian 包。
- Windows x64 沿用 EWork Odyssey Dev 及现有签名更新清单。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.8.9/sherlock-mac-arm64.dmg)
- Linux x64 [AppImage](https://updates.evanarts.com/releases/v1.8.9/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.8.9/sherlock-linux-x64.deb)
- [Windows x64 开发预览版](https://updates.evanarts.com/preview/windows/releases/v1.8.9/sherlock-dev-windows-x64-setup.exe)

## 发布验证

- 三端从提交 `0808e63e48a9dceeada8d883bcbd62d2a9757a8d` 构建，294 项聚焦检查和类型检查通过。
- macOS 通过 Developer ID 签名、旧签名兼容桥和安装包完整性验证。本次跳过 Apple 公证。Linux x64 的 AppImage 和 Debian 安装包均通过实际安装启动。
- 在 Windows 11 中从已发布的 1.8.8 安装，通过客户端「设置 → 关于」使用隔离的签名更新源检查更新，差分下载约 56.4 MB。安装延后约 38 分钟后复用已校验的缓存，覆盖原目录并重启至 1.8.9，保留用户数据。
- 三端更新入口均已开放。四条通道的 1.8.8 → 1.8.9 差分下载经单段 Range 和 SHA-512 核验。
- Homebrew Cask 已同步。DMG SHA-256 为 `d445416d78d71177ee8725fbd64a84c489febb629a1e0940a99679092a96c555`。[Homebrew 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/5ccfd09ff6864164d7e1e7a80061e270c635b361)
