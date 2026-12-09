# EWork Odyssey 1.9.6

## 中文

- 聊天记录跨设备同步 · 在不同设备登录同一 EWork 账号，即可查看已同步的聊天记录和附件。旧设备升级后登录，会逐步补传仍保存在本机的历史。
- 删除会话同步到云端 · 删除会话时，同时删除当前账号对应的云端聊天记录，包括尚未在本机下载的消息。其他设备同步后会清除这段历史，之后收到的新消息照常显示。
- 关于 · 补齐 1.9.5 的中英文更新日志。

## English

- Cross-device chat history · Sign in to the same EWork account on another device to see synced messages and attachments. After updating and signing in on your previous device, it will gradually upload the history still available there.
- Cloud deletion for conversations · Deleting a conversation also removes its cloud history for your account, including messages that this device has not downloaded. Your other devices clear that history when they sync. New messages still appear.
- About · Added the missing Chinese and English release notes for 1.9.5.

## 发布范围

本版本接入 EWork 账号的聊天历史同步与会话删除。

## 云端部署

2026-12-09 已部署聊天服务并应用账号历史迁移 `0025_yigoutong_account_history.sql`。生产验收覆盖同账号双会话读取、账号隔离、附件恢复、整段会话删除、阻止旧缓存回传，以及删除后的新消息。验收使用隔离的合成账号，测试数据已清理。

## 三端安装包

- [macOS Apple Silicon DMG](https://updates.evanarts.com/releases/v1.9.6/sherlock-mac-arm64.dmg)
- [Linux x64 AppImage](https://updates.evanarts.com/releases/v1.9.6/sherlock-linux-x64.AppImage)
- [Linux x64 Debian 安装包](https://updates.evanarts.com/releases/v1.9.6/sherlock-linux-x64.deb)
- [Windows x64 Dev 安装包](https://updates.evanarts.com/preview/windows/releases/v1.9.6/sherlock-dev-windows-x64-setup.exe)

## 发布验收

- 三端从同一个 main 提交 5a0858bb9cc7f91165675db30f0b228ee2df7bac 构建。macOS Apple Silicon 和 Linux x64 通过正式更新源发布。Windows x64 按发行人的选择沿用 Dev 通道。
- macOS 最终 DMG 和内嵌 App 通过 Apple 公证、票据验证和 Gatekeeper 检查。已核对中英文「关于」页、聊天入口及旧签名兼容桥。通过公开下载入口重新获取 DMG，校验其与正式产物完全一致，安装后复测了启动、聊天、联系人及「关于」页。使用隔离目录验证了资料迁移、保留已有设置，以及 DSH Desktop 与 EWork Odyssey 同时运行。
- Linux x64 的 AppImage 和 Debian 包均完成实际客户端验收。Windows Dev 完成 1.9.5 到 1.9.6 的原路径覆盖安装，保留用户数据及快捷方式，验证了窗口控件、聊天和「关于」页。Windows 安装器和主程序均为未签名 Dev 包，公开更新清单通过 Ed25519 验签。
- 三端安装版在隔离验收环境中使用 Kimi K3.1 Pro 和 DeepSeek V4.1 Flash 路由，核对了 Harness 请求及 EWork Odyssey Agent 身份回复。模型上游由本地验收服务模拟。
- macOS 使用同一构建先行上传并通过差分验证的签名 ZIP。原始 ZIP 经时间戳归一化后与正式打包输出逐字节相同。首次切换发现 macOS 在线说明缺项后恢复了上一版入口，补齐双语说明后重新切换，公开更新源、固定下载、Range、缓存及软件包校验均通过。
- 从 1.9.5 在线重建四份 1.9.6 差分产物，SHA-512 一致。macOS Developer ID 下载 240.8 MiB（1564 次单段请求）、macOS 旧签名兼容包下载 322.9 MiB（1572 次单段请求）、Linux x64 AppImage 下载 26.2 MiB（44 次单段请求）、Windows x64 Dev 下载 20.9 MiB（21 次单段请求）。
- Homebrew Cask 已同步到 1.9.6，Tap 提交为 0619e308dfb1451464f72c8aa572dff119bff962，DMG SHA-256 为 e4922dcd4273ac54fa91e9bedeb71f87b67090e0e8669b46ad2e2bf37392ef71。
- R2 按保留策略清理 1.9.5 的旧安装包对象，保留兼容更新需要的 blockmap。
