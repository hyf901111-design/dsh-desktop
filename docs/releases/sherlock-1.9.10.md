# EWork Odyssey 1.9.10

## 中文

- 群聊交付 · 直接交给自己智能体的文件任务可自动进入工作模式。生成的文件和找到的公开图片可作为附件发回原群，视频可在群内直接播放。
- 私聊结果 · 可直接查看需要私下交付的结果，并在确认后分享到原群。
- 云端知识库 · 在知识库中管理云端文件，并为智能体选择知识来源。主人离线时仍可用云端知识库问答，本地知识库需要主人客户端在线。
- 共享智能体 · 默认允许群成员提及，可在智能体权限中关闭。群内调用别人的智能体由发起人承担模型用量。
- 群聊上下文 · 按需查阅相关历史、引用和附件，本地工作记录显示原始请求及执行结果。改善多智能体协作和知识问答。
- 会话隔离 · 修复智能体私聊的新话题命令仍带上旧消息的问题。切换聊天时会关闭上一会话的附件预览。

## English

- Group deliverables · File tasks for your own agent can enter Work mode automatically. Generated files and public images can be attached in the original group, and videos play inline.
- Private results · Open results delivered privately and confirm before sharing them with the original group.
- Cloud knowledge · Manage cloud files in Knowledge and select a knowledge source for your agent. Cloud knowledge is available when the owner is offline. Local knowledge requires the owner’s client to be online.
- Shared agents · Group members can mention agents by default. Owners can turn this off in agent permissions. Model usage for requests to someone else’s agent is charged to the requester.
- Group context · Agents look up relevant messages, quoted replies, and attachments as needed. Local Work records show the original request and its results. Improved collaboration and knowledge answers.
- Conversation isolation · Starting a new topic in an agent direct chat now keeps old messages out of the new topic. Switching chats closes attachment previews from the previous chat.

## 发布范围

三个客户端使用同一构建提交 `b0980d89231a6c453875bf97c7faef679c60648f`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.10/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.10/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.10/sherlock-linux-x64.deb)
- Windows Dev x64 从 1.9.9 原位安装到 1.9.10，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.10/sherlock-dev-windows-x64-setup.exe) · [构建](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48701393120) · [实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48701393120) · [模型路由复测](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48709920317)
- 三端以本地模拟服务验证了 Kimi K3.1 Pro 与 MiniMax M4 的工作模式路由。发布前复测了群聊文件、搜图、原群交付、多智能体协作、新话题隔离和跨会话附件预览。
- 正式环境已复测跨账号知识问答。覆盖主人在线和离线、云端与本地知识库、禁用提及、发起人用量和重复请求。

## 公开更新校验

公开更新源已核验 1.9.10 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.9 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.10 构建收据一致。

| 1.9.9 → 1.9.10 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 108,333,494 | 918,181,425 | 11.8% | 332 |
| macOS 兼容通道 | 158,784,090 | 1,004,605,904 | 15.8% | 484 |
| Linux AppImage | 43,101,686 | 903,442,070 | 4.8% | 37 |
| Windows Dev | 56,237,831 | 823,329,166 | 6.8% | 69 |

- Homebrew Cask 已同步到 1.9.10，DMG SHA-256 为 `572daf409efddccdbf0b08ba86099e7b0b4a93b6ef2fd2c8842286a46013a23c`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/f11a42ba3a5bcc1d81c4436f1fc7521e9bfd18f7)
- 已精确清理最早可清理的 1.9.9 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
