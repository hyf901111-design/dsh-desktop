# EWork Odyssey 1.8.6

## 中文

- **对话生成视频** · 在对话中描述想要的视频，即可使用 Seedance 生成。提示词可以指定时长、画面比例、清晰度和声音。卡片显示生成阶段和用时，出片后可预览、播放、暂停和下载。
- **模型断线续接** · 修复部分首响超时未触发重连的问题。输出中途断开时可续接原请求。点击「继续任务」时会保留近期已获成功回执的终端命令，便于接着做剩余工作。
- **恢复工作现场** · 切回会话时恢复离开前的工作区模式和右侧页签。不同模式使用对应的加载占位，光影贯穿整组占位。新建对话和返回首页时会收起右侧屏。
- **原型画板** · 右侧对话可以读取、绘制和修改当前原型，也可以根据原型生成可交互的应用预览。使用画笔时隐藏选框，切换到选择工具后可点选对象。
- **研究看板** · 打开大型看板或切换页签时，优先加载当前页的组件，占位与真实卡片布局更一致。创建新应用后，右侧对话更快识别当前工作区。
- **模型和语音** · 登录后可选 GLM 5.4，并可使用豆包流式语音转写。未登录时使用本机识别。修复 Windows 和 Linux 上停止语音输入后可能卡住的问题。
- **界面外观** · 统一 Windows 和 Linux 的菜单背景模糊。对话首页输入框改用中性内发光，主题列表移除「弦波流光」。
- **额度通知** · 后台重置额度后，消息中心会收到一条补给通知。
- **升级提示** · 升级到 1.8.6 后，首次启动时会显示新功能介绍。也可以在「设置 → 关于」重看。

## English

- **Generate videos in chat** · Describe a video to generate it with Seedance. Specify duration, aspect ratio, resolution and audio in the prompt. The card shows the generation stage and elapsed time. Play, pause or download the finished video in the preview.
- **Recover model connections** · Fixed some first-response timeouts that skipped automatic reconnection. Interrupted responses can resume from the original request. Continue Task preserves recent successful terminal command receipts so you can pick up the remaining work.
- **Return to your workspace** · Reopening a conversation restores its previous workspace mode and sidebar tab. Each mode has matching loading placeholders with one continuous shimmer. Starting a new chat or returning home closes the right sidebar.
- **Prototype canvas** · Use the side chat to read, draw and edit the current prototype, or turn it into an interactive app preview. Pen strokes are drawn without selection outlines. Switch to the selection tool to select objects.
- **Research boards** · Opening a large board or switching tabs loads the current tab's components first, with placeholders that better match the card layout. The side chat also recognizes a newly created app's workspace sooner.
- **Models and dictation** · Signed-in users can choose GLM 5.4 and use Doubao streaming transcription. Local recognition is available when signed out. Fixed cases where stopping dictation could leave the composer stuck on Windows and Linux.
- **Appearance** · Aligned menu background blur on Windows and Linux. The chat home composer uses a neutral inner glow, and the Line Waves wallpaper has been removed.
- **Quota notices** · The notification center now receives a notice when your usage quota is reset.
- **Upgrade introduction** · The feature introduction appears once after upgrading to 1.8.6. Replay it from Settings → About.

## 发布范围

- macOS Apple Silicon 提供 Developer ID 签名安装包，并保留旧签名兼容更新通道。本次跳过 Apple 公证。
- Linux x64 提供 AppImage 和 Debian 安装包。
- Windows x64 提供未签名的 EWork Odyssey Dev 开发预览，通过手动下载安装更新。

## 下载

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.8.6/sherlock-mac-arm64.dmg)。已安装的客户端也可使用内置更新。
- Linux x64 提供 [AppImage](https://updates.evanarts.com/releases/v1.8.6/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.8.6/sherlock-linux-x64.deb)。
- [Windows x64 开发预览版](https://updates.evanarts.com/releases/v1.8.6/sherlock-dev-windows-x64-setup.exe)。这是未签名的手动安装包，应用名称为 EWork Odyssey Dev。

## 发布验证

- 三端安装包均由 GitHub 私有仓库 `main` 的 `380d556cc060295d0f739e2a4b9487ab803e200c` 构建。137 项发布聚焦检查和 TypeScript 类型检查通过。
- macOS 使用 Developer ID 签名并通过安装包完整性校验，按本次发布要求跳过公证。Windows 11 在 ARM64 环境以 x64 仿真运行未签名的开发预览安装包。Linux 验证了 Debian 12 的 AppImage 和 UOS 20 的 Debian 安装包。
- 三端实际客户端均验证了从 1.8.5 升级后的首次启动介绍和再次启动。Windows 和 Linux 验证了菜单背景模糊、停止语音与离线转写。Kimi K3.1 Pro 和 DeepSeek V4 Pro 均从已安装客户端走通 Harness 路由，外部模型响应由本地验收环境模拟。
- macOS 两个通道及 Linux x64 更新源已公开验证。Windows 开发预览提供手动下载安装。Linux ARM64 更新源仍未启用。
- 额度重置通知的管理服务已随桌面版上线。生产入口和未登录拦截通过核验，额度重置及客户端接收通知的完整流程在隔离数据上验收。
- macOS 标准从 1.8.5 差分合成，实际传输了 109,232,310 字节，全部 261 次分段请求均返回 HTTP 206。合成包的 SHA-512 与最终安装归档一致。
- macOS 兼容从 1.8.5 差分合成，实际传输了 158,553,372 字节，全部 378 次分段请求均返回 HTTP 206。合成包的 SHA-512 与最终安装归档一致。
- Linux AppImage从 1.8.5 差分合成，实际传输了 61,514,999 字节，全部 59 次分段请求均返回 HTTP 206。合成包的 SHA-512 与最终安装归档一致。
- [Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/blob/5c58c1a0f4a201aeb9c9e7792b2bd81470927659/Casks/ework-odyssey.rb) 已同步，DMG 的 SHA-256 为 `6345d0fd17cddd1e0e20062ac533833bb0a299712b5bcf9a386e5423b9bf1009`。
- 清理了 1.8.4 的三份安装归档，保留该版本的两个 macOS 差分索引和 1.8.5 完整发布归档。
