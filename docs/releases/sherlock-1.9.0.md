# EWork Odyssey 1.9.0

## 中文

- 易沟通 · 从侧栏进入组织通讯录、单聊和群聊。可通过用户 ID 添加跨组织联系人，并邀请他们入群。群聊支持提及成员。
- 消息与提醒 · 新消息支持桌面提醒和头像未读角标。缩短前台和后台查收间隔，切回窗口时立即查收。支持回复、转发、撤回，以及在本机删除消息和会话。
- 截图、录屏和文件 · 支持框选屏幕区域，截图后可标注，录屏默认保存为 MP4。文件可在右侧预览，聊天附件可在「文件」页签集中查看。
- 右侧对话 · 在易沟通里可请 AI 总结当前会话、提取待办或起草回复。回复草稿会填入沟通输入框，由你确认发送。
- 组织和个人资料 · 管理员可批量设置组织成员，支持用户加入多个组织，也可设置客户端显示名称。点击消息头像可查看资料，更换头像时可先裁剪和预览。
- 视频续接与客户端 · 缩短视频时长时沿用原始需求和参考图。修复内置网页遮住客户端菜单的问题。首次启动显示新功能介绍。

## English

- Messaging · Open the organization directory, direct messages, and group chats from the sidebar. Add contacts from other organizations by user ID and invite them to groups. Group chats support mentions.
- Messages and notifications · Get desktop notifications and unread counts on avatars. The app checks for messages more often and checks right away when you return to the window. Reply, forward, recall, or delete messages and chats on your device.
- Capture and files · Select a screen area to capture, annotate screenshots, and record to MP4 by default. Preview attachments in the right pane or browse them in the chat's Files tab.
- AI in the right pane · Summarize the current chat, extract action items, or draft a reply. Drafts appear in the message composer for you to review and send.
- Organizations and profiles · Admins can add members in bulk, assign users to multiple organizations, and set display names. Click a message avatar to see the profile, or crop and preview your own photo before saving it.
- Video follow-ups and desktop · Shortening a video keeps the original brief and reference images. Fixed embedded pages covering app menus. The first launch shows the What's New introduction.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包和旧签名兼容更新。本次跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。
- Windows x64 通过现有 EWork Odyssey Dev 更新通道提供。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.9.0/sherlock-mac-arm64.dmg)
- Linux x64 [AppImage](https://updates.evanarts.com/releases/v1.9.0/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.9.0/sherlock-linux-x64.deb)
- [Windows x64 开发预览版](https://updates.evanarts.com/preview/windows/releases/v1.9.0/sherlock-dev-windows-x64-setup.exe)


## 发布验证

- 2026 年 12 月 6 日开放三端更新。
- 三端从同一个提交 `24a6891676b790aa7ec6c4cd0ec2701a82dc7dd2` 构建。源码类型检查通过，发布及功能回归检查 297 项通过。录屏默认编码用例首次超时，独立复跑 3 项录屏检查均通过，文件原生预览 2 项通过。
- 在 macOS、Windows 11、Linux AppImage 和 UOS Debian 安装版启动实测首次启动介绍、易沟通入口和联系人切换。macOS Developer ID 签名与旧签名兼容桥通过验证，本次跳过 Apple 公证。Windows x64 延续 Dev 更新通道，NSIS 安装包沿用该通道的未签名格式，更新清单由现有 Ed25519 密钥签名。
- 三端更新入口已开放。1.8.9 → 1.9.0 的四条差分路径通过单段 Range 和 SHA-512 验证。实际差分传输量为 macOS Developer ID 97.7 MB、macOS 兼容更新 149.2 MB、Linux AppImage 32.1 MB、Windows Dev 44.3 MB。
- Homebrew Cask 已同步。DMG SHA-256 为 `b7a2d80816623c5850fe51740392900385db8a911d623fca07b908835db4c501`。[Homebrew 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/a4099a393fb0cf2b301ae81aba62b3201db65d32)
- R2 清理了 1.8.8 目录下 6 个符合保留规则的对象，并验证 macOS 和 Windows 差分索引继续可下载。
