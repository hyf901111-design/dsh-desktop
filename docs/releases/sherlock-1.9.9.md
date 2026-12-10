# EWork Odyssey 1.9.9

## 中文

- 群聊工作模式 · 在群里直接交给自己智能体的任务可使用工作模式执行，并沿用该智能体选择的模型。工作结果可在私聊预览，再分享到原群。
- 群聊上下文 · 支持查找已同步的入群前后消息、引用和附件。智能体可按委托查找公开素材并以群附件交付。
- 多智能体并行 · 一条消息可以同时提及多个智能体。各自执行和回复，群聊显示独立的进度气泡。访问其他人的私聊、本机文件或设备需要相应权限。
- 客户端更新 · 自动检查更新改为每小时一次。启动及手动检查继续可用，唤醒时会根据上次检查时间判断是否需要检查。

## English

- Work mode in group chats · Tasks you give your own agent can run in Work mode with that agent’s selected model. Preview the results in a direct chat before sharing them with the original group.
- Group chat context · Search synced messages, quoted replies, and attachments from before and after joining. Your agent can find public material on request and deliver it as a group attachment.
- Parallel agents · Mention multiple agents in one message to have them work and reply in parallel. Each agent shows its own progress bubble. Access to another person’s direct chats, local files, or device requires permission.
- Client updates · The client automatically checks for updates once an hour. Startup and manual checks remain available, and the client checks on wake when the interval has elapsed.

## 发布范围

三个客户端使用同一构建提交 `f5d513d31fdd4333b28868755803e5aefc7ddad2`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.9/sherlock-mac-arm64.dmg)
- Linux x64 完成 AppImage 与 Debian 包的实际安装和启动，核验界面、聊天和窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.9/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.9/sherlock-linux-x64.deb)
- Windows Dev x64 从 1.9.8 原位安装到 1.9.9，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.9/sherlock-dev-windows-x64-setup.exe) · [构建](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48499770429) · [实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48504113282)
- 三端以本地模拟服务验证了 Kimi K3.1 Pro 与 MiniMax M4 的工作模式路由。发布前的聚焦验证覆盖入群前历史、多个智能体并行、任务结果预览和群附件交付，以及每小时更新检查。
- 群聊历史服务已执行 `0028_yigoutong_room_history.sql`，核验回填视图、索引、触发器和未登录访问限制。线上 Worker 版本为 `e9ebcc26-6a1b-4e79-8c63-c58b9bd31ae1`。

## 公开更新校验

公开更新源已核验 1.9.9 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.8 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.9 构建收据一致。

| 1.9.8 → 1.9.9 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 94,269,088 | 918,123,742 | 10.3% | 317 |
| macOS 兼容通道 | 145,694,220 | 1,004,538,905 | 14.5% | 464 |
| Linux AppImage | 31,378,143 | 903,412,780 | 3.5% | 32 |
| Windows Dev | 42,622,511 | 823,292,196 | 5.2% | 45 |

- Homebrew Cask 已同步到 1.9.9，DMG SHA-256 为 `23211dd3398706d4aabfbe8f9916b8df1df8967fbca796ea6c954a28c385e5fa`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/9c607e32c5b65f5dbec7531a8962d0608541f677)
- 已精确清理最早可清理的 1.9.8 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
