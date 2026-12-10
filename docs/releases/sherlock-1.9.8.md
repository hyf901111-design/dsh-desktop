# EWork Odyssey 1.9.8

## 中文

- 模型菜单 · 已登录且开通托管模型的用户可选择 MiniMax M4，支持文本对话和图片理解。
- 右侧栏 · 拖动分隔线可实时调整宽度，达到最窄时会出现轻微阻尼，越过阈值后平滑收起。按住鼠标回拉，可在同一次拖拽中重新展开。
- 左侧栏 · 折叠后悬停在「主页」或「聊天」上，会话面板从左侧滑入并淡入。移开时向左滑回并淡出，退场途中移回入口即可重新展开。
- 工作首页 · 输入框外圈的磨砂层更通透，能更自然地透出壁纸颜色。顶部的设备与工作区名称在亮色背景下也更容易看清。

## English

- Model menu · Signed-in users with hosted model access can choose MiniMax M4 for text conversations and image understanding.
- Right panel · Drag the divider to resize the panel in real time. The divider offers a little resistance at the minimum width, then the panel slides closed past the threshold. Drag back before releasing to reopen it.
- Left sidebar · With the sidebar collapsed, hover over Home or Chat to slide the conversation list in from the left and fade it in. Move away to slide it back and fade it out. Return to the entry while it is closing to reopen it.
- Work home · The frosted outer surface of the composer lets more of the wallpaper color show through. The device and workspace names remain easy to read over brighter backgrounds.

## 发布范围

统一构建提交为 `372322c625c7ba1d0faea53dd1f45c2c795bd828`。

- [macOS Apple Silicon DMG](https://updates.evanarts.com/releases/v1.9.8/sherlock-mac-arm64.dmg)。已核验 Developer ID 签名、DMG 校验值、安装和中英文「关于」。本次按发行要求跳过 Apple 公证。
- macOS 兼容通道已核验外层 `io.dsh.desktop` 的旧证书签名、内嵌 `com.evanarts.sherlock` 的正式签名和 Squirrel、Mantle、ReactiveObjC。与 DSH Desktop 同时运行时，两套数据各自保留，完成了旧目录迁移验收。
- Linux x64 已完成 [AppImage](https://updates.evanarts.com/releases/v1.9.8/sherlock-linux-x64.AppImage) 与 [Debian 安装包](https://updates.evanarts.com/releases/v1.9.8/sherlock-linux-x64.deb) 实装验证，覆盖聊天、联系人和窗口控件。
- [Windows Dev x64](https://updates.evanarts.com/preview/windows/releases/v1.9.8/sherlock-dev-windows-x64-setup.exe) 已在 GitHub Actions 中从 1.9.7 原位安装，保留安装路径、用户数据和快捷方式。安装器与主程序的 Authenticode 状态为 `NotSigned`，线上更新清单通过 Ed25519 验签。[构建](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48450457310)、[实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48450457310)。
- 三端在隔离环境验证了 Kimi K3.1 Pro 与 MiniMax M4 的客户端模型路由，使用本地模拟服务。另用已安装的 1.9.7 客户端通过生产网关验证了登录后的 MiniMax M4 选择和真实回复，并单独核对了方舟的真实图片输入与用量回执。
- 右侧栏阈值拖拽、左侧栏主页和聊天的悬停动效、工作首页调整及模型菜单的聚焦检查通过。1.9.8 中英文「关于」包含四项本版更新。

## 公开更新校验

两套 macOS ZIP 的时间戳归一化和 blockmap 核对均在上传前通过。公开更新源已核对版本、缓存策略、单段 Range、文件长度和 SHA-512。

| 1.9.7 → 1.9.8 | 差分字节 | 整包字节 | 差分比例 |
| --- | ---: | ---: | ---: |
| macOS 标准通道 | 272,529,667 | 918,110,407 | 29.7% |
| macOS 兼容通道 | 359,759,980 | 1,004,522,642 | 35.8% |
| Linux AppImage | 32,931,786 | 903,404,992 | 3.6% |
| Windows Dev | 43,519,681 | 823,282,366 | 5.3% |

四组差分均已用公开资源重组并与最终安装包核对 SHA-512。

- Homebrew Cask 已同步到 1.9.8。Tap 提交为 [`309a4efd7`](https://github.com/awake-ai-lab/homebrew-tap/commit/309a4efd729d6ace9f88d29eba382c0b511f5081)，DMG SHA-256 为 `1c4608d5ab8bfc11d68f8b57bdfe95d5cc7774198c081d157c6c4b9639d79353`。
- 已清理 1.9.8 发布时可滚动清理的最早版本 1.9.7 的 6 个对象，保留其 3 个差分索引。删除项返回 404，保留索引返回 200。
