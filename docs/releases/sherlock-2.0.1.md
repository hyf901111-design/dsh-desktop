# EWork Odyssey 2.0.1

## 中文

- 客户端更新 · 新版下载完成后会在应用内提示。电脑唤醒或网络恢复后会补查更新，检查失败时自动重试。
- 智能体会话 · 联系人的主智能体能更准确地说明自己的名字和归属。「全部知识库」仅供你与自己的智能体私聊时查阅，联系人私聊和群聊均无法查阅。
- 浏览器 · 修复拖动左侧栏时网页偶尔向左闪动的问题。
- 独眼巨人之窟 · 改善贴近障碍物时的移动，减少鼠标移出战斗区域时的停顿。宝箱和通知改为显示实际补充的五小时额度百分比。
- 差分升级 · 调整 Mac 更新包的文件布局，减少小版本升级时重复下载的内容。

## English

- Desktop updates · An in-app prompt appears when an update is ready. The app checks again after wake or reconnect and retries failed checks.
- Agent chats · Contacts’ primary agents can better identify themselves and their owners. Only you can search your full library in a private chat with your agent. Contacts and groups cannot search it.
- Browser · Fixed a flicker that could shift the page to the left while resizing the sidebar.
- Cave of the Cyclops · Move more smoothly around obstacles and keep moving when the pointer leaves the arena. Chests and notifications now show the percentage of your five-hour quota actually restored.
- Differential updates · The Mac update package now reuses more unchanged files to reduce downloads for patch releases.

## 安装与升级验收

三端均由本地 main 提交 `3f1b90a815f628daada1821863ccf52b6bf130ff` 构建。客户端的中英文更新记录、主窗口和聊天入口均通过安装后检查。模型链路使用本地测试服务，未消耗正式用户额度。

- [macOS Apple Silicon](https://updates.evanarts.com/releases/v2.0.1/sherlock-mac-arm64.dmg) 的应用与磁盘映像通过 Developer ID 签名校验。本次按要求跳过 Apple 公证。旧签名兼容包通过资料迁移和 DSH Desktop 共存检查。
- [Windows Dev x64](https://updates.evanarts.com/preview/windows/releases/v2.0.1/sherlock-dev-windows-x64-setup.exe) 从 2.0.0 覆盖安装后保留用户资料和快捷方式。沿用 Ed25519 签名更新清单。安装器和主程序未使用 Authenticode 签名。
- Linux x64 在 UOS 环境覆盖安装 [Debian 包](https://updates.evanarts.com/releases/v2.0.1/sherlock-linux-x64.deb)，并在 X11 下通过解包启动器及 AppRun 验证 [AppImage](https://updates.evanarts.com/releases/v2.0.1/sherlock-linux-x64.AppImage)。此项未使用 FUSE 挂载。Debian 包仍为完整下载。

## 云端服务

- 消息服务 `0dae9f94-e652-4c1c-b3bb-12dcfba1aba8` 和托管 AI 服务 `6ee775e9-21cc-492a-8b3e-27025e507c00` 均已承接全部正式流量。已核对部署代码、正式路由鉴权和宝箱数据表及索引，无需新增迁移。
- 本地 Worker 检查覆盖跨账号智能体归属、知识库访问范围、通关回放、开箱并发、五小时冷却和额度上限。

## 差分与分发

以正式 2.0.0 为基线，使用公开 2.0.1 资源的 HTTP 206 响应重组升级包。四个目标的 SHA-512 均与构建收据一致。下表按 MiB 计。上次差分指 [1.9.18 升至 2.0.0](sherlock-2.0.0.md) 的分段下载量，本次为 2.0.0 升至 2.0.1。含新索引一列加上新版本的 blockmap，AppImage 已含内嵌索引。旧索引未缓存时还可能多下载约 0.8 至 1 MiB。旧安装包缓存缺失或校验失败时可能回退到完整下载。

| 目标 | 完整包 | 上次差分 | 本次差分 | 本次含新索引 | 分段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| macOS 标准 ZIP | 877.16 | 138.76 | 13.67 | 14.54 | 175 |
| macOS 兼容 ZIP | 959.08 | 188.52 | 19.83 | 20.77 | 183 |
| Windows Dev x64 | 785.93 | 52.64 | 33.12 | 33.90 | 70 |
| Linux x64 AppImage | 861.88 | 40.01 | 11.70 | 11.70 | 17 |

已验证公开更新源、下载入口、缓存策略及分段读取。DMG 和 Debian 包各抽查四段。清理 R2 中 2.0.0 的 6 个旧对象，保留两条 macOS 通道和 Windows Dev 的旧版 blockmap。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/b56fea008df1d9f892e3892af91fe18bc2c07065) 已同步到 2.0.1，DMG 的 SHA-256 为 `af118fd90c8fbf97ed8185121450fe25c8b8cf269a55bbe5138dbff47756831d`。
