# EWork Odyssey 1.8.8

## 中文

- 自定义动态壁纸 · 在「探索 → 主题壁纸」添加壁纸，可上传参考图，也可只写提示词。生成时显示进度，可在弹窗内预览和保存，已保存的壁纸可从卡片上删除。
- 六种风格与动效 · 在同一个下拉菜单选择样式，壁纸会自动循环播放。ASCII 字符沿原图主体轮廓排布，平坦区域留白，光影沿字符柔和流动。
- 浅色主题 · 自定义壁纸的缩略图、悬停预览和应用后的背景都会随客户端切换浅色配色。
- 演示会话 · 修复部分演示会话悬停时不显示更多按钮的问题，可从菜单删除会话。
- 客户端版本 · 登录的客户端会向账号服务上报当前版本，便于排查版本相关问题。

## English

- Custom animated wallpapers · Open Explore → Theme Wallpapers to add a wallpaper using a reference image or a text prompt. Follow the generation progress, preview and save in the dialog, and delete saved wallpapers from their cards.
- Six styles with matching motion · Choose a style from one menu and the wallpaper loops automatically. ASCII characters trace the main subject, leaving flat areas open while light flows gently across the characters.
- Light theme · Custom wallpaper thumbnails, hover previews, and applied backgrounds follow the client’s light color scheme.
- Demo conversations · Fixed a missing More button on hover for some demo conversations. The menu lets you delete the conversation.
- Client version · Signed-in clients report their current version to the account service to help diagnose version-specific issues.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包，并保留旧签名更新通道。本次跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。AppImage 支持客户端内更新，Debian 包通过系统包管理器安装。
- Windows x64 沿用 EWork Odyssey Dev 开发预览和现有签名更新清单。
- 自定义动态壁纸入口适用于 macOS 和 Linux。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.8.8/sherlock-mac-arm64.dmg)
- Linux x64 [AppImage](https://updates.evanarts.com/releases/v1.8.8/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.8.8/sherlock-linux-x64.deb)
- [Windows x64 开发预览版](https://updates.evanarts.com/preview/windows/releases/v1.8.8/sherlock-dev-windows-x64-setup.exe)

## 发布验证

- 三个平台的安装包均由提交 `0633b795f51c9930cea3f6202c9ba833eff101a3` 构建。244 项聚焦测试与类型检查通过。
- macOS 和 Linux 实际安装后通过自定义壁纸生成、动效、保存和浅色卡片验证。Linux 的 AppImage 和 Debian 安装包均通过启动检查。Windows 开发预览通过实际安装、更新缓存和两种模型的对话检查。
- 公开更新入口均为 1.8.8。四条差分通道从 1.8.7 通过单段 Range/206 合成，合成文件与发布归档的 SHA-512 一致。旧包数据复用比例为macOS 标准约 89.5%、macOS 旧签名约 85.5%、Linux AppImage约 94.8%、Windows 开发预览约 94.7%。
- macOS 安装包通过磁盘映像完整性和 Developer ID 签名验证，旧签名更新通道保留。本次跳过 Apple 公证。
- Homebrew Cask 已同步。DMG SHA-256 为 `58f6071412f4723144163702120f7da708b1fa3dad438d5cbe9ba8fe4c0c1f09`。[Homebrew 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/daf4a860c8a9cd8456b7ce146f2f0ed77b99c806)
- 已按滚动规则清理 1.8.6 的六个旧安装文件，并确认两个 macOS 差分索引仍可访问。
