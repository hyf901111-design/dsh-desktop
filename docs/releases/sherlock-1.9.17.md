# EWork Odyssey 1.9.17

## 中文

- 多端同步 · 修复部分群聊协作回报导致同步中断的问题。在其他设备登录后，私聊和群聊都能继续补齐消息。
- 群聊资料 · 群成员列表显示自己的账号头像。建群时已在群内的成员也能在入群提示中看到自己的名字，后来受邀的成员按实际加入时间显示。点击聊天里的 HTML 附件，可直接在右侧预览网页。智能体优先简短回答日常问题，按需制作文件。
- 智能体管理 · 悬停在自己的智能体上即可移出群聊。删除智能体时，它会退出已加入的群。两种操作都会在群中显示提示，并保留历史消息。
- 侧栏拖动 · 修复拖动展开、收起或松手回弹时，搜索、主页、通知和头像重复闪动的问题。

## English

- Device sync · Fixed an issue where a group task report could interrupt syncing of both direct and group messages on other devices.
- Group details · The member list now shows your account photo. The initial join notice includes your name if you were there when the group was created. Later invitations keep their own timestamps. Click an HTML attachment in chat to preview the page in the right panel. Agents keep everyday replies brief and create files when needed.
- Agent management · Hover over your agent to remove it from a group. Deleting an agent removes it from all its groups. Each affected group shows a notice and keeps its chat history.
- Sidebar resizing · Fixed a flicker in Search, Home, notifications and the account avatar when dragging or releasing the sidebar.

## 发布范围

2026 年 12 月 14 日，三个客户端从同一提交构建并发布。构建提交为 `3c8347dc549554994826327261df959bb2f07f38`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.17/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.17/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.17/sherlock-linux-x64.deb)
- Windows Dev x64 在 GitHub 托管的 Windows Server 2022 虚拟机上从 1.9.16 原位安装到 1.9.17，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.17/sherlock-dev-windows-x64-setup.exe) · [原包实装复测](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/49214732114)
- 通过 158 项应用与发布聚焦测试、4 项聊天界面测试、10 项聊天与知识库预览测试、145 项聊天与智能体回归检查（部分与发布检查重合）、12 项侧栏拖动检查、2 项双语日志检查及 TypeScript 类型检查。Mac 本地安装包沿用 1.9.16 的测试配置启动并重启，核验了两次主界面和后台服务响应、以及再次启动时配置的复用。三端安装验收使用本地模拟服务检查两种模型的工作模式路由。

在 Chromium 中以 336 和 540 像素宽度验证安装包的 HTML 预览组件。消息服务、群聊知识库推理和场景矩阵通过本地测试。正式消息服务已部署，完成删除智能体时的群成员清理和退群提示迁移。

## 公开更新校验

公开更新源已核验 1.9.17 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.16 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.17 构建收据一致。

| 1.9.16 → 1.9.17 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 86,475,030 | 917,872,421 | 9.42% | 296 |
| macOS 兼容通道 | 145,314,713 | 1,004,074,609 | 14.47% | 446 |
| Linux AppImage | 31,975,797 | 903,495,206 | 3.54% | 23 |
| Windows Dev | 43,388,018 | 823,372,995 | 5.27% | 78 |

差分字节为成功重组所需的数据量，不含网络重试。本次校验覆盖公开差分下载和重组，未执行四个通道的完整自动更新流程。

- Homebrew Cask 已同步到 1.9.17，DMG SHA-256 为 `65667ee30645b7074c9f9802828f45a9f1dacf533a3e0b0950f78d1198f459bb`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/2d902c623b4612f39fdbbb307e9fcf3bbbe21f8f)
- 已按保留策略清理 1.9.16 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。
