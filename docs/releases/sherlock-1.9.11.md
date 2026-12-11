# EWork Odyssey 1.9.11

## 中文

- 智能体记忆 · 自动提炼长期偏好和约定。同一主题更新时合并旧值，不同场景的偏好分别保存。新话题优先查找与当前问题相关的记忆。
- 记忆管理 · 在助手设置中搜索记忆，并查看条目分类和最近确认日期。
- 派单草稿 · 新草稿使用本轮提供的任务信息和编号。明确要求续写时，可以沿用指定草稿中的内容。
- 任务回执 · 私聊派单显示「已派单」「等待回报」「已收到回报」等状态。直接问刚才的任务，就能查看结果和出处。
- 群聊协作 · 智能体可以在原群分派任务、等待实际回报后汇总，并把进度和附件发回原群。进行中的私聊工作可以追加要求。

## English

- Agent memory · Agents can extract lasting preferences and agreements, update an existing entry on the same topic, and retain separate preferences for different situations. New topics prioritize the memories relevant to the current request.
- Memory management · Search an agent’s memory in its settings and see each entry’s category and most recent confirmation date.
- Delegation drafts · New drafts use the task details and reference number from the current request. When you ask to revise an earlier draft, the agent can carry over the details you refer to.
- Task receipts · Direct chat shows plain-language statuses such as Assigned, Awaiting a reply, and Reply received. Ask about the task to see its result and source.
- Group collaboration · Agents can assign work in the original group, wait for actual replies before summarizing, and post progress and files there. You can add requirements to work in progress from a direct chat.

## 发布范围

三个客户端使用同一构建提交 `30a6f0bbdf88ff36c0815e350e280a6573709313`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.11/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.11/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.11/sherlock-linux-x64.deb)
- Windows Dev x64 从 1.9.10 原位安装到 1.9.11，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.11/sherlock-dev-windows-x64-setup.exe) · [构建与实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48802744806)
- 三端以本地模拟服务验证了 Kimi K3.1 Pro 与 MiniMax M4 的工作模式路由。本轮源码验收包含 360 项相关检查及 TypeScript 类型检查。

## 公开更新校验

公开更新源已核验 1.9.11 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.10 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.11 构建收据一致。

| 1.9.10 → 1.9.11 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 95,585,179 | 918,203,123 | 10.4% | 308 |
| macOS 兼容通道 | 138,742,411 | 1,004,622,804 | 13.8% | 459 |
| Linux AppImage | 31,220,121 | 903,449,739 | 3.5% | 19 |
| Windows Dev | 43,227,088 | 823,342,019 | 5.3% | 47 |

- Homebrew Cask 已同步到 1.9.11，DMG SHA-256 为 `7f25e763000a56ce4be0e9985f3dff23e76446bd1f920d7b0163de39053ab30a`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/f99734c4dcb8273e6000184ace67e00497443d1b)
- 已精确清理最早可清理的 1.9.10 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
