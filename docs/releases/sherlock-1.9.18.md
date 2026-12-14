# EWork Odyssey 1.9.18

## 中文

- 智能体接待 · 联系人使用新版客户端向你的主智能体发消息后，你可以查看新会话，并以本人身份回复。升级前的私聊记录仍仅原访客可见。
- 会话列表 · 最近会话中的「智能体接待」统一显示最新消息和未读数。点击进入后，可按访客和智能体名称查找各自的会话。
- 返回操作 · 点击接待列表顶部整行即可返回最近会话，当前对话保持打开。收起侧栏后，也可以从快捷列表进入接待会话。
- 消息工具栏 · 修复点击消息或用键盘关闭菜单后，鼠标移开时工具栏仍停留的问题。

## English

- Agent inbox · When a contact using the new client messages your primary agent, you can view the new conversation and reply as yourself. Earlier private chats stay private to the original visitor.
- Conversation list · The agent inbox in Recent chats shows the latest message and total unread count. Open it to see separate conversations labeled with the visitor and agent names.
- Back navigation · Click anywhere on the top row to return to Recent chats without closing the current conversation. You can also open the inbox from the collapsed sidebar.
- Message toolbar · Fixed a toolbar that could remain visible after clicking a message or dismissing a menu with the keyboard and moving the pointer away.

## 发布范围

2026 年 12 月 14 日，三个客户端从同一提交构建并发布。构建提交为 `6e28dd84f02415d30cceda8c6712285a078d07a7`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.18/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.18/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.18/sherlock-linux-x64.deb)
- Windows Dev x64 在 GitHub 托管的 Windows Server 2022 虚拟机上从 1.9.17 原位安装到 1.9.18，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.18/sherlock-dev-windows-x64-setup.exe) · [构建与实装](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/49259813022)
- 通过 159 项应用与发布聚焦测试、12 项聊天界面测试、2 项本版双语日志检查及 TypeScript 类型检查。Mac 使用同一份测试配置从 1.9.17 切换到 1.9.18 后再次启动，核实升级时备份原插件目录并安装新依赖，再次启动复用更新后的插件目录。两次启动的主界面与后台服务响应均正常。三端实装检查以本地模拟服务验证两种模型的工作模式路由。

消息服务已部署版本 `dd0aeefa-9f96-47cf-bdb8-a57fc2495363`，正式数据库已应用迁移 0037。核对过队列、定时任务、推理服务绑定和历史会话的访问范围。消息服务、群聊知识库矩阵及推理测试覆盖跨账号接待、主人回复、历史私聊隔离和附件交付。

## 公开更新校验

公开更新源已核验 1.9.18 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.17 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.18 构建收据一致。

| 1.9.17 → 1.9.18 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 113,161,074 | 918,255,072 | 12.32% | 365 |
| macOS 兼容通道 | 166,168,610 | 1,004,675,064 | 16.54% | 521 |
| Linux AppImage | 42,001,374 | 903,499,310 | 4.65% | 23 |
| Windows Dev | 52,865,130 | 823,375,163 | 6.42% | 66 |

差分字节为成功重组所需的数据量，不含网络重试。本次校验覆盖公开差分下载和重组，未执行四个通道的完整自动更新流程。

- Homebrew Cask 已同步到 1.9.18，DMG SHA-256 为 `b8822372e60cd19767111340af1dc46f11639f7474ae13296432f02c387ea9b0`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/dcb27e470a14a3dac0a2fbe5fb8441691b30eb60)
- 已按保留策略清理 1.9.17 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
