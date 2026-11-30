# EWork Odyssey 1.8.4

适用于 Apple Silicon Mac。

## 中文

- **探索应用** · 在「探索 → 应用程序」浏览所有应用，点击图标即可打开。应用按页上下滚动，每页图标居中排列，悬停时背景淡入淡出。对话首页和探索页都可以管理或创建应用。
- **普通对话** · 重新打开已有对话，或从应用切回普通对话时，聊天内容显示在主区域。右侧会保留已选的文件或知识库页签。
- **创建应用** · 可以从对话描述想法、绘制参考原型，或在欢迎页点击骰子，从 50 条灵感中抽取一个可编辑的起点。
- **Next.js 应用** · 应用工厂支持从公开 GitHub 仓库构建和预览 Next.js 全栈项目。预览支持表单提交、保持登录状态，以及访问为项目配置的外部服务。
- **笔记与图像** · 笔记欢迎页支持新建笔记或导入 PDF、Word（.docx）、TXT 和 Markdown 文件。图像欢迎页提供导入图片和生成图像的入口。
- **macOS 全屏** · 修复高分辨率屏幕全屏后，侧栏图标和窗口内容可能闪烁或局部消失的问题。
- **壁纸与工作区外观** · 加深浅色「幽丝浮光」的丝带和粒子，壁纸缩略图同步更新。工作区蓝色呼吸光的明暗变化更清晰，应用预览滚动条跟随主题。

## English

- **Explore apps** · Browse and open all your apps in Explore → Applications. Scroll vertically between pages of centered icons. Tiles fade in and out on hover, and both Explore and the chat home screen offer shortcuts to manage or create apps.
- **Chat sidebar** · Reopening a conversation or returning from an app keeps chat in the main pane and preserves the selected Files or Knowledge tab in the sidebar.
- **App creation** · Start with a description in chat, sketch a reference prototype, or roll the die on the welcome screen to pick an editable idea from 50 prompts.
- **Next.js apps** · App Factory can build and preview full-stack Next.js projects from public GitHub repositories. Previews support form submissions, persistent sign-in, and access to external services configured for the project.
- **Notes and images** · Create a note or import PDF, Word (.docx), TXT, and Markdown files from the Notes welcome screen. The Images welcome screen offers shortcuts to import or generate an image.
- **macOS full screen** · Fixed intermittent flickering and missing sidebar icons or window content in full screen on high-resolution displays.
- **Wallpaper and workspace appearance** · Ghost Fibers now shows clearer ribbons and particles in light mode, including its preview. The blue workspace glow has a more distinct pulse, and app preview scrollbars follow the theme.

## 发布范围

本版提供 macOS Apple Silicon 安装包、标准更新和旧签名兼容更新，按本次发布要求跳过 Apple 公证。Linux x64 的独立开发分支保留在原工作区，单独验收与交付。

## 发布验证

- 构建提交为 `26a50ee742879f213a5486805a3066e6f3b04e48`。189 项聚焦测试和 TypeScript 类型检查通过。
- Developer ID 安装包和旧签名兼容桥均通过签名校验。已从签名客户端核验普通对话恢复时的右栏、文件页签选择、1.8.4「关于」页、配置迁移及与旧客户端配置并存。
- 两个公开更新源均提供 1.8.4 和中英文更新日志。已验证稳定下载入口、缓存策略、单段 Range 和安装包完整性。[macOS Apple Silicon 安装包](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)
- 使用 1.8.3 ZIP、公开差分索引与 Range/206 响应重建 1.8.4，两个通道的 SHA-512 均与签名构建一致。

| 通道 | 传输字节 | 复用字节 | Range 请求 |
| --- | ---: | ---: | ---: |
| 标准通道 | 100,427,076 | 940,312,857 | 234 |
| 旧签名兼容通道 | 144,196,422 | 983,120,228 | 393 |

- Homebrew Cask 已同步。DMG 的 SHA-256 为 `6f4f928642de5e12c66cfb6b08d05bbf889f282a778befe60ec2b36eed0d4ec8`。[软件源提交](https://github.com/awake-ai-lab/homebrew-tap/commit/2782a7e8f2a956b13f0d9877a989ee0527d2424d)
- R2 已清理 1.8.2 的 3 个旧安装包，并验证历史差分索引仍可访问。
