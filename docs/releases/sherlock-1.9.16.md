# EWork Odyssey 1.9.16

## 中文

- 技能配置 · 可为主智能体和子智能体分别选择多项技能。私聊和群聊中可调用 PPT 制作助手、研报写作等技能，交付的附件支持在右侧预览。
- 云端调用 · 可将自装技能的指令同步到云端，主人离线时联系人和群成员也能调用。改善私聊响应速度，遇到短暂中断时可自动重试一次。
- 群聊提及 · 智能体改名或更换头像后，已加入的群同步更新。修复改名或改回原名后 @ 智能体不回复的问题。
- 成员管理 · 可从群成员列表移出自己的智能体，保留历史消息和智能体配置，之后可重新邀请。

## English

- Agent skills · Select multiple skills for each primary agent and subagent. Use presentation and research report skills in direct and group chats, and preview delivered files in the right pane.
- Cloud skills · Sync instructions from installed skills so contacts and group members can use them while you are offline. Direct chats respond faster and can retry once after a temporary interruption.
- Group mentions · Existing groups now reflect changes to agent names and avatars. Fixed missed mentions after renaming an agent or restoring its original name.
- Member management · Remove your own agents from a group and invite them back later. Chat history and agent settings are preserved.

## 发布范围

2026 年 12 月 14 日，三个客户端从同一提交构建并发布。构建提交为 `268d31efee03828bfaf6b33db25b43d3c687d3dd`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.16/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.16/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.16/sherlock-linux-x64.deb)
- Windows Dev x64 在 GitHub 托管的 Windows Server 2022 虚拟机上从 1.9.15 原位安装到 1.9.16，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.16/sherlock-dev-windows-x64-setup.exe) · [构建与实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/49129817265)
- 通过 274 项功能和发布聚焦测试、2 项双语日志检查及 TypeScript 类型检查。Mac 本地安装包沿用 1.9.15 的测试配置启动并重启，核验了两次主界面和后台服务响应、插件内容一致性和再次启动时的目录复用。三端安装验收使用本地模拟服务检查两种模型的工作模式路由。

消息服务、群聊知识库推理和场景矩阵通过本地测试。

## 公开更新校验

公开更新源已核验 1.9.16 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.15 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.16 构建收据一致。

| 1.9.15 → 1.9.16 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 113,176,004 | 917,862,301 | 12.33% | 361 |
| macOS 兼容通道 | 165,182,890 | 1,004,062,515 | 16.45% | 531 |
| Linux AppImage | 41,993,242 | 903,486,530 | 4.65% | 22 |
| Windows Dev | 53,758,529 | 823,365,401 | 6.53% | 78 |

差分字节为成功重组所需的数据量，不含网络重试。本次校验覆盖公开差分下载和重组，未执行四个通道的完整自动更新流程。

- Homebrew Cask 已同步到 1.9.16，DMG SHA-256 为 `6d5c79f6fab8f30e5da639fe01ed7f9f03c8aaf3ee66cd4e88b4ecb110651cf6`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/6227a2c2900d2f752832e92b8c6f2356b351d878)
- 已按保留策略清理 1.9.15 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
