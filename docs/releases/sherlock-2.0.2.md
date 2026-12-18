# EWork Odyssey 2.0.2

## 中文

- 侧栏与会话 · 「最近使用」和「工作区」视图在各应用间同步。可从工作区顶栏新建当前应用的工作。修复重开笔记时右侧对话一直加载的问题。
- 聊天与应用 · 智能体接待与其他聊天按时间混排。创建和管理应用共用最近项目，打开项目即可继续原来的对话。
- Siren beta · 在 Mac 上登录后，随声指令默认使用豆包 Seed ASR 流式识别。可以连续说出切换应用、打开面板和搜索等指令，停顿后按顺序执行。
- 塞壬之歌 · 在「管理用量」中切换游戏，穿过涌浪和沉船抵达小岛。通关开箱后显示实际补充的五小时额度，两款游戏共用开箱冷却时间。
- Linux ARM64 · 新增 AppImage 和 Debian 安装包。AppImage 支持应用内差分更新，Debian 版可从更新提示下载同架构安装包。

## English

- Sidebar and sessions · The Recent and Workspace views now carry across apps. Start fresh from the current app’s toolbar. Fixed a conversation that could keep loading when you reopened a note.
- Chats and apps · Agent reception and other chats now appear together in time order. Creating and managing apps share one recent projects list. Open a project to resume its conversation.
- Siren beta · When you sign in on a Mac, voice commands use Doubao Seed ASR streaming by default. Switch apps, open panels or search in sequence by pausing between commands.
- Song of the Sirens · Choose a game in Manage Usage. Navigate swells and wrecks to reach the island. Chests show how much of your five-hour quota you regained. Both games share one cooldown.
- Linux ARM64 · AppImage and Debian packages are now available. AppImage supports in-app differential updates. Debian users can download a matching installer from the update prompt.

## 安装与升级验收

三端四个构建目标使用同一份 main 源码 `d0bbc27810368e4b93136a93243a4d55d6e18604`。已在安装后检查主窗口、聊天入口和中英文更新记录。两条模型路径使用本地模拟服务完成验证。

- [macOS Apple Silicon](https://updates.evanarts.com/releases/v2.0.2/sherlock-mac-arm64.dmg) 的应用和磁盘映像通过 Developer ID 签名校验。本次按要求跳过 Apple 公证。兼容包通过旧版数据迁移和 DSH Desktop 共存检查。
- [Windows Dev x64](https://updates.evanarts.com/preview/windows/releases/v2.0.2/sherlock-dev-windows-x64-setup.exe) 在 Windows 环境从 2.0.1 覆盖安装，验证用户数据保留、快捷方式和窗口控制。更新清单使用 Ed25519 签名，安装程序未签 Authenticode。
- Linux x86-64 已运行 AppImage，并在 UOS 上验证 Debian 包从 2.0.1 覆盖安装。Linux ARM64 在原生架构虚拟机中分别运行 [AppImage](https://updates.evanarts.com/releases/v2.0.2/sherlock-linux-arm64.AppImage) 和 [Debian 包](https://updates.evanarts.com/releases/v2.0.2/sherlock-linux-arm64.deb)。两种架构均通过中文输入、Unicode 剪贴板和窗口操作检查。首页、游戏入口、游戏面板、聊天页共 16 处控件的位置和尺寸一致。无硬件加速的虚拟显示环境使用 SwiftShader 验证游戏封面和开场。
- ARM64 首次发布，尚无公开旧包。在隔离环境用版本标为 2.0.1 的测试副本验证 AppImage 分段下载、替换原文件、自动重启和新版本 SHA-512。Debian 安装版的更新操作指向 ARM64 的新安装包，需手动安装。

## 差分与分发

从正式 2.0.1 出发，使用公开 2.0.2 资源的 HTTP 206 响应重组下列文件。SHA-512 均与构建收据一致。下载量按 MiB 计，上次差分为 [2.0.0 升至 2.0.1](sherlock-2.0.1.md) 的结果。AppImage 已内嵌索引。

| 目标 | 完整包 | 上次差分 | 本次差分 | 本次含新索引 | 分段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| macOS 标准 ZIP | 878.21 | 13.67 | 44.52 | 45.39 | 265 |
| macOS 兼容 ZIP | 960.15 | 19.83 | 78.73 | 79.68 | 302 |
| Windows Dev x64 | 786.85 | 33.12 | 33.76 | 34.54 | 109 |
| Linux x64 AppImage | 862.83 | 11.70 | 17.33 | 17.33 | 45 |

ARM64 在公开分发端也通过了分段重组和哈希验证。其测试基线与正式包共用程序内容，因此不计入跨版本差分表。

已验证更新源、[下载入口](https://updates.evanarts.com/download/ework-odyssey)、缓存策略及分段读取。清理旧版完整包后保留 macOS 双通道和 Windows Dev 的旧版 blockmap。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/fabc8b420b902b935bba6f9e2da7c34286813eb8) 已同步到 2.0.2，DMG 的 SHA-256 为 `b2251758a00b62857b2236e35b7395d57e0227b8d8ec44fe5e3432dd7ad29d20`。
