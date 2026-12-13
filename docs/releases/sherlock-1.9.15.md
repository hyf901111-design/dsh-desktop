# EWork Odyssey 1.9.15

## 中文

- 快速开始 · 九个用例演示中断后，点击「继续播放」可从当前步骤接着演示。改善窗口切换、海报控件加载和笔记保存时的稳定性。
- 群聊协作 · 修复智能体点名后未实际派单的问题。需要补充内容时，可再请原协作者补充一轮，收到回报后再汇总。
- 智能体知识库 · 窄窗口下优先保留文件名，避免工具栏遮挡。点击文件可在右侧预览，通过操作菜单打开、下载、重命名、移动或删除文件。
- 设置 · 左侧菜单和返回应用按钮统一使用实心图标。

## English

- Quick start · Click Resume to continue any of the nine demos from the interrupted step. Window changes, poster controls and note saving are less likely to interrupt playback.
- Group chat · Fixed agent mentions that failed to assign work. The original collaborators can now provide one more round of input before the agent summarizes their replies.
- Agent knowledge base · Narrow windows preserve file names and keep toolbar controls accessible. Click a file to preview it on the right, or use its menu to open, download, rename, move or delete it.
- Settings · The sidebar and Back to app button now use matching filled icons.

## 发布范围

三个客户端使用同一构建提交 `2f267d27d449bed44c3b6655970f689ed5b21e50`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.15/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.15/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.15/sherlock-linux-x64.deb)
- Windows Dev x64 从 1.9.14 原位安装到 1.9.15，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.15/sherlock-dev-windows-x64-setup.exe) · [构建](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/49052347370) · [实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/49056222231)
- 通过 231 项功能和发布聚焦测试、2 项双语日志检查及 TypeScript 类型检查。Mac 本地安装包沿用 1.9.14 的测试配置启动并重启，核验了首次启动更新内置插件、再次启动复用插件目录，以及两次主界面和后台服务响应。三端安装验收使用本地模拟服务检查两种模型的工作模式路由。

群聊服务已配套上线。迁移保留原提及记录，支持向原协作者补充派单一次。消息服务和跨账号群聊测试在本地模拟环境通过。

## 公开更新校验

公开更新源已核验 1.9.15 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.14 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.15 构建收据一致。

| 1.9.14 → 1.9.15 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 95,728,802 | 918,218,612 | 10.4% | 294 |
| macOS 兼容通道 | 146,456,640 | 1,004,636,886 | 14.6% | 457 |
| Linux AppImage | 32,592,004 | 903,474,069 | 3.6% | 27 |
| Windows Dev | 44,104,573 | 823,355,388 | 5.4% | 65 |

差分字节为成功重组所需的数据量，不含网络重试。Windows 首轮有分段请求超时，复测将每段上限调为 1 MiB 后校验通过。此调整只用于校验脚本。

- Homebrew Cask 已同步到 1.9.15，DMG SHA-256 为 `c75e5a5660711a676188d36c77abc66b5dff460b695238820bb49b8d9687740d`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/830c03e71e620b7d3b5b02476152783aaae9f0ad)
- 已精确清理最早可清理的 1.9.14 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
