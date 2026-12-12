# EWork Odyssey 1.9.14

## 中文

- 升级启动 · 内置插件和依赖未变且关键文件齐全时直接复用，减少重复复制。需要安装插件时，客户端仍可响应退出操作。
- Mac 首次启动 · 升级后首次打开时，为后台服务预留更长的启动时间，减少慢启动时的超时提示。
- 自动恢复 · 后台服务启动超时后，客户端会在确认原进程退出后自动重试一次。启动日志也会记录各阶段耗时，方便排查。

## English

- Plugin reuse · Updates skip copying unchanged plugins and dependencies when key files are present. You can still quit while plugins are being installed.
- First launch on Mac · After an update, the background service has more time to start before the app reports a timeout.
- Automatic recovery · If startup times out, the app confirms the previous process has exited and retries once. Startup logs now include timings for each stage.

## 发布范围

三个客户端使用同一构建提交 `ed307572346c6a72b8765f76e2ca562d6cb50586`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.14/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.14/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.14/sherlock-linux-x64.deb)
- Windows Dev x64 从 1.9.13 原位安装到 1.9.14，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.14/sherlock-dev-windows-x64-setup.exe) · [构建与实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48976958967)
- 通过 219 项启动和发布聚焦测试、2 项双语日志检查及 TypeScript 类型检查。Mac 本地安装包沿用 1.9.13 的测试配置启动并重启，核验了插件目录复用、主界面和后台服务响应。三端安装验收使用本地模拟服务检查两种模型的工作模式路由。

## 公开更新校验

公开更新源已核验 1.9.14 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.13 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.14 构建收据一致。

| 1.9.13 → 1.9.14 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 80,593,648 | 918,213,062 | 8.8% | 280 |
| macOS 兼容通道 | 131,779,981 | 1,004,630,132 | 13.1% | 434 |
| Linux AppImage | 18,284,285 | 903,466,451 | 2.0% | 22 |
| Windows Dev | 30,267,058 | 823,348,806 | 3.7% | 48 |

- Homebrew Cask 已同步到 1.9.14，DMG SHA-256 为 `a52399085c94120c2fbc2f1e500734ff28bd80ebc279792f1085702770ae5600`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/a6211090e3a401b457be7c828fb20f47e32eadbd)
- 已精确清理最早可清理的 1.9.13 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
