# EWork Odyssey 1.8.7

## 中文

- **在对话中反馈问题** · 输入 /feedback，补充问题描述并按需添加截图。发送后，问题描述、截图和当前会话的诊断日志会一起提交，并在原对话中显示回执。
- **查看反馈日志** · 管理员可在管理后台的「问题反馈」中预览和下载诊断日志。消息中心里的「查看会话日志」入口与反馈正文对齐。
- **探索页和研究看板** · 探索页各页签切换时有平滑过渡。打开研究看板会话时，右侧优先显示对话，并按会话记住手动选择的文件页签。
- **从应用管理返回** · 从对话首页进入「管理我的应用」时右侧栏自动展开，点击返回后恢复首页原先的展开或收起状态。
- **首次升级提示** · 升级到 1.8.7 后，首次启动仍会展示「打造专属应用」介绍，可在「设置 → 关于」重看。
- **Windows 客户端更新** · 安装 1.8.7 开发预览后，可在「设置 → 关于」接收后续版本。旧安装包缓存和差分索引可用时，客户端只下载变更部分。

## English

- **Report an issue in chat** · Enter /feedback, describe the issue, and attach screenshots if needed. The report includes your description, screenshots, and the current conversation's diagnostic log. A confirmation appears in the conversation.
- **View feedback logs** · Admins can preview and download diagnostic logs in Problem Feedback. The notification center aligns the View Conversation Log action with the report text.
- **Explore and research boards** · Explore tabs transition smoothly. Research board conversations open with Chat in the right sidebar by default and remember when you select Files for a particular conversation.
- **Return from Manage My Apps** · Opening Manage My Apps from the chat home screen expands the right sidebar. Going back restores the sidebar's previous state.
- **First launch after updating** · The Build Your Own App introduction still appears once after updating to 1.8.7. Replay it from Settings → About.
- **Windows in-app updates** · After installing the 1.8.7 development preview, check for future releases from Settings → About. When the previous installer cache and blockmap are available, the app downloads only the changed parts.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包，并保留旧签名兼容更新通道。本次跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。AppImage 支持客户端内更新，Debian 包通过系统包管理器安装。
- Windows x64 提供 EWork Odyssey Dev 开发预览，更新清单使用独立签名。1.8.6 手动版需覆盖安装一次 1.8.7，之后即可接收客户端内更新。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.8.7/sherlock-mac-arm64.dmg)
- Linux x64 提供 [AppImage](https://updates.evanarts.com/releases/v1.8.7/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.8.7/sherlock-linux-x64.deb)。
- [Windows x64 开发预览版](https://updates.evanarts.com/preview/windows/releases/v1.8.7/sherlock-dev-windows-x64-setup.exe)

## 发布验证

- 三平台安装包均由提交 `3ab142b1383c1aa6d2f48875e974822bbb8fbcb4` 构建。macOS、Linux 和 Windows 均通过实际安装和启动检查，186 项发布聚焦检查通过。额外检查中的三项探索页账户菜单尺寸断言在 1.8.6 上也能复现。
- Cloudflare 的 macOS 标准及旧签名更新源、Linux x64 更新源和 Windows x64 开发预览签名清单均已公开。macOS DMG 从稳定下载入口获取后，通过 SHA-512、磁盘映像完整性和 Developer ID 签名验证。
- 公开地址的差分合成均通过单段 Range/206 和整包 SHA-512 验证。以 1.8.6 为基线，macOS 标准 ZIP 复用约 88.8%，旧签名 ZIP 约 84.7%，Linux AppImage 约 93.6%。Windows 用支持更新的隔离 1.8.6 测试包作基线，复用约 2.9%。已安装的公开 Windows 1.8.7 可读取生产签名清单并显示「已是最新版」。
- 在隔离 Windows 11 虚拟机中，从公开 1.8.7 更新到本地测试版。客户端拒绝被篡改的清单，通过 7 次单段 Range 下载约 1.35 MB，并完成安装和重启，保留了用户数据和下次更新所需的安装包缓存。验收使用短临时路径，并通过安装器的重试流程完成了低空间环境下的解包。
- Homebrew Cask 已同步至 1.8.7。DMG 的 SHA-256 为 `c154e73e40ceb9142794b007c49d7d87669fdd0a76f3b3e96fd61b8befd18ac1`。[Homebrew 同步提交](https://github.com/awake-ai-lab/homebrew-tap/commit/c15dcff2300db0f5b676b577e7cebe3b13b3bb2d)
- 已按滚动保留规则清理 1.8.5 的六个安装文件，并确认两个 macOS 差分索引仍可访问。
