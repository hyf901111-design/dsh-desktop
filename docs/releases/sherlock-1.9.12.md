# EWork Odyssey 1.9.12

## 中文

- 联系人私聊 · 点击用户资料卡上的主智能体，或悬停联系人头像并点击右侧的智能体头像，即可进入同一段私聊。新联系人也能从空白对话里的头像打开资料卡。
- 离线查库 · 主人选用云端知识库并开启「允许联系人私聊查云端知识库」后，联系人可以在主人离线时查资料并接着追问。私聊查库权限与群聊共享分别设置。
- 知识库 · 云端知识库使用主智能体的名字和头像。分类栏可拖动调整宽度，窄窗口优先显示文件名，分割线悬停时更柔和。
- 群聊协作 · 改善跨账号派单超时和协作进度显示，区分成功交付和失败回执。修复部分既有主智能体未出现在联系人入口的问题。

## English

- Contact chats · Open a contact’s primary agent from their profile card, or hover over the contact’s avatar and click the agent avatar on the right. Both open the same conversation. A new contact’s profile is also available before you exchange messages.
- Offline knowledge lookup · When owners select their cloud library and allow lookup in contact chats, contacts can ask questions while the owner is offline and follow up in the same chat. Direct and group chats have separate sharing settings.
- Knowledge library · The cloud library uses the primary agent’s name and avatar. Drag the divider to resize the category sidebar. Narrow layouts prioritize filenames, and the divider has a subtler hover state.
- Group collaboration · Improved cross-account assignment timeouts and progress reporting. Failed replies are distinguished from completed contributions. Fixed missing primary-agent shortcuts for some existing contacts.

## 发布范围

三个客户端使用同一构建提交 `14215e8fe29847514fb241e4a63122dd10c65dee`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.12/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.12/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.12/sherlock-linux-x64.deb)
- Windows Dev x64 从 1.9.11 原位安装到 1.9.12，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.12/sherlock-dev-windows-x64-setup.exe) · [构建与实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48920569072)
- 三端以本地模拟服务验证了 Kimi K3.1 Pro 与 MiniMax M4 的工作模式路由。本轮源码验收包含 135 项通过的聚焦测试、群聊知识库矩阵检查及 TypeScript 类型检查。

知识库界面专项通过了窄栏长标题、分割线和加载占位布局的六项检查。完整知识库界面回归中 50 项通过，6 项失败。同一环境在 1.9.11 上复现了相同的六项失败。

## 公开更新校验

公开更新源已核验 1.9.12 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.11 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.12 构建收据一致。

| 1.9.11 → 1.9.12 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 94,382,465 | 918,207,035 | 10.3% | 303 |
| macOS 兼容通道 | 145,793,438 | 1,004,625,795 | 14.5% | 451 |
| Linux AppImage | 31,499,580 | 903,462,916 | 3.5% | 24 |
| Windows Dev | 42,809,285 | 823,346,666 | 5.2% | 36 |

- Homebrew Cask 已同步到 1.9.12，DMG SHA-256 为 `9be85c13e0fe0955e3d8e704377c8cd21e75fe1e841cefee78e72d98ac0b6c59`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/a2526d4a0d891ad1e11fa7e3a0b91ee57c2b7646)
- 已精确清理最早可清理的 1.9.11 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
