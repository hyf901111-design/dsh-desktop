# EWork Odyssey 2.0.3

## 中文

- 主页会话 · 从主页打开笔记、表格、看板等会话后，侧栏仍显示全部类型的会话。无论按最近使用还是按工作区排列，都可以直接切换到下一项。
- 新建对话 · 点击侧栏的主页图标即可开始新对话。侧栏和「更多」菜单中已移除重复的新建对话入口。
- 图像画布 · 修复从工作区列表切换会话后，再次打开图像时可能进入普通对话的问题。
- Linux 窗口 · 去除 ARM64 和 x86_64 在 X11 桌面下主窗口两侧和底部的白边。仍可拖动四边或四角调整窗口大小。

## English

- Home · Open a note, spreadsheet, board or another session from Home and the sidebar keeps showing all session types. Switch directly between them in both Recent and Workspace views.
- New conversations · Select Home in the sidebar to start a conversation. We removed the duplicate shortcuts from the sidebar and the More menu.
- Image canvas · Fixed an issue where reopening an image after switching sessions in the workspace list could open a regular conversation instead.
- Linux windows · Removed the white border along the sides and bottom of the main window on ARM64 and x86_64 X11 desktops. You can still resize the window from any edge or corner.

## 安装验收

三端四个构建目标使用同一份 main 源码 `eea5d3db4f07e2ae153098edb425493ec8d8cd72`。构建前 199 项聚焦测试、类型检查和编译通过。安装后检查主窗口、聊天入口及中英文更新日志。使用本地模拟服务，分别验证 Kimi K3.1 Pro 和 MiniMax M4 的新会话及 EWork Odyssey Agent 身份回复。

- [macOS Apple Silicon](https://updates.evanarts.com/releases/v2.0.3/sherlock-mac-arm64.dmg) 应用和 DMG 通过 Developer ID 签名校验，本次按要求跳过 Apple 公证。兼容包通过旧版数据迁移和 DSH Desktop 共存检查。
- [Windows Dev x64](https://updates.evanarts.com/preview/windows/releases/v2.0.3/sherlock-dev-windows-x64-setup.exe) 在 Windows 上从 2.0.2 覆盖安装，核对用户数据、快捷方式和窗口控件。更新清单通过 Ed25519 签名验证。安装程序和主程序未签 Authenticode，继续由用户手动安装。
- Linux x86_64 的 [AppImage](https://updates.evanarts.com/releases/v2.0.3/sherlock-linux-x64.AppImage) 在隔离的 x86_64 环境运行，[Debian 包](https://updates.evanarts.com/releases/v2.0.3/sherlock-linux-x64.deb) 在 UOS 上从 2.0.2 覆盖安装。Linux ARM64 在原生架构虚拟机中分别运行 [AppImage](https://updates.evanarts.com/releases/v2.0.3/sherlock-linux-arm64.AppImage) 和 [Debian 包](https://updates.evanarts.com/releases/v2.0.3/sherlock-linux-arm64.deb)。两个架构均已检查 X11 窗口边缘、侧栏收放、中文输入、Unicode 剪贴板、全屏、最小化和关闭操作。AppImage 支持应用内差分更新，Debian 包需手动安装。

在 X11 整屏截图中检查窗口四边内外各 3 像素，未发现连续白边。精简 UOS 测试系统缺少中文字体，测试进程加载 Noto Sans CJK 后，原安装包中的中文看板名正常显示。

## 差分与分发

用 2.0.2 正式包和公开的 HTTP 206 分段响应重组 2.0.3，五个文件的 SHA-512 均与构建收据一致。下表以 MiB 计，AppImage 的索引已计入差分。上次差分取自 [2.0.2 发布记录](sherlock-2.0.2.md)。ARM64 本次首次有正式旧包可供跨版本验证。

| 目标 | 完整包 | 上次差分 | 本次差分 | 本次含新索引 | 复用数据 | 分段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| macOS 标准 ZIP | 879.60 | 44.52 | 115.61 | 116.49 | 763.99 | 234 |
| macOS 兼容 ZIP | 961.52 | 78.73 | 125.36 | 126.30 | 836.16 | 236 |
| Windows Dev x64 | 786.84 | 33.76 | 24.88 | 25.66 | 761.96 | 47 |
| Linux x86_64 AppImage | 862.83 | 17.33 | 12.36 | 12.36 | 850.47 | 18 |
| Linux ARM64 AppImage | 850.12 | — | 12.67 | 12.67 | 837.45 | 27 |

与上版相比，macOS 差分量增加。两套 ZIP 的时间戳检查通过，文件数量与上版一致。本次差分主要涉及电脑控制驱动、SDK 及客户端代码。分段重组只验证差分文件完整性，本次未进行全量升级重启测试。

已验证公开更新源、[下载入口](https://updates.evanarts.com/download/ework-odyssey)、缓存策略和分段读取。清理 2.0.2 的 8 个完整包，保留 macOS 两条通道和 Windows Dev 的旧版 blockmap。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/6835f76936f866543f20db6f6382020bdd0073b0) 已同步到 2.0.3，DMG 的 SHA-256 为 `431a0518d7c29c909b0803f2c9db4b0659b616fe51fc9d20534200bf9af1638b`。
