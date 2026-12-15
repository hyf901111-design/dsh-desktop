# EWork Odyssey 2.0.0

## 中文

- 独眼巨人之窟 · 从工作首页、探索页或右侧栏的加号菜单进入游戏。应对巨人三个阶段的攻击，挑战噩梦模式。更新后首次启动会播放介绍动画，也可在「设置 → 关于」重看。
- 胜利宝箱 · 通关后连点三次开箱，随机恢复五小时额度的 10%、20%、30% 或补满，上限为 100%。随时都能再玩，五小时后再次通关可再开箱。到账结果可在消息中心查看。
- 智能体会话 · 点击私聊顶栏的头像即可联系对方的主智能体。智能体改名或更换头像后，双方的会话列表、历史消息和引用都会同步更新。
- 右侧栏 · 窄窗口下优先显示当前页签，其他页签可从菜单切换。
- 客户端更新 · 优化三端安装包的文件布局，方便后续差分更新复用更多内容。首次切换到新布局时，下载量可能较大。

## English

- Cave of the Cyclops · Play from Home, Explore or the + menu in the right sidebar. Survive three battle phases and try Nightmare mode. Watch the intro on your first launch after updating or replay it in Settings → About.
- Victory chests · After a win, tap three times to restore 10%, 20% or 30% of your five-hour quota, or refill it completely. Your balance never exceeds 100%. Play anytime and win again after five hours to open another chest. Check the notification center for the result.
- Agent chats · Click the avatar in a direct chat header to reach your contact’s primary agent. New agent names and avatars appear in both participants’ chat lists, past messages and quoted replies.
- Right sidebar · The active tab stays visible in narrow windows. Switch to other tabs from the menu.
- Desktop updates · The new package layout lets future updates reuse more data on all three platforms. The first update to this layout may require a larger download.

## 发布范围

2026 年 12 月 16 日，三端构建提交为 `6ff37a88016e9255dd529e1bd9db8847124ce599`。各端安装后均核对了中英文「关于」页的五条更新说明、聊天和联系人界面。安装版 Harness 使用两路本地模拟模型响应检查请求路由和智能体身份。

- macOS Apple Silicon 的[磁盘映像](https://updates.evanarts.com/releases/v2.0.0/sherlock-mac-arm64.dmg)和应用均通过 Developer ID 签名校验，按要求跳过 Apple 公证。兼容包通过旧版资料迁移和 DSH Desktop 共存检查。
- 使用 1.9.18 生成的独立用户资料启动 macOS 2.0.0，验证「独眼巨人之窟」弹窗自动出现、动画播放、点击「立即试玩」打开右侧游戏页签。再次启动时弹窗未重复出现。
- [Windows Dev x64](https://updates.evanarts.com/preview/windows/releases/v2.0.0/sherlock-dev-windows-x64-setup.exe) 沿用开发预览通道，使用 Ed25519 签名更新清单。安装器与主程序均为 NotSigned。覆盖安装 1.9.18 后用户资料和快捷方式保留，窗口控件可用。
- Linux x64 在 UOS 环境覆盖安装 [Debian 包](https://updates.evanarts.com/releases/v2.0.0/sherlock-linux-x64.deb)。[AppImage](https://updates.evanarts.com/releases/v2.0.0/sherlock-linux-x64.AppImage) 通过解包启动器和包内 AppRun 验证，未使用 FUSE 挂载。

## 云端服务

- 托管 AI 服务 `61277282-602e-42b8-bc47-daa9b4cc8f3c` 和管理后台 `2675dd7e-1a03-444b-9332-55ff25817961` 已接收全部流量。正式库已应用 0038 至 0040。已核对宝箱路由鉴权、正式库表和索引、管理后台资源及邀请码状态。正式管理台登录返回 HTTP 401，登录后的页面未实测。
- 在本地 Worker 环境验证通关记录、并发开箱、额度上限和五小时冷却。四档概率依次为 50%、30%、15%、5%。发布检查没有为正式账号发放额度。

## 差分与分发

单位为 MiB。使用正式 1.9.18 包和公开 2.0.0 资源的 HTTP 206 响应重组，各目标的 SHA-512 均与构建收据一致。同布局对照使用按新布局重新打包的 1.9.18，供分析首次迁移成本。实际下载量取决于旧包缓存和更新器是否回退到完整下载。

| 目标 | 完整包 | 从 1.9.18 升级 | 同布局对照 | 分段请求数 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准 ZIP | 877.15 | 138.76 | 34.52 | 392 |
| macOS 兼容 ZIP | 959.10 | 188.52 | 63.25 | 578 |
| Windows Dev x64 | 785.95 | 52.64 | 36.14 | 91 |
| Linux x64 AppImage | 861.87 | 40.01 | 14.05 | 26 |

更新源、下载入口、版本化资源缓存与分段读取均通过检查。DMG 和 Debian 安装包各抽查四段。清理 R2 中 1.9.18 的 6 个旧对象，保留两条 macOS 差分通道及 Windows Dev 的旧版 blockmap。

Homebrew Cask 已同步至 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/11ce91fe9d5268441bd369cbf11b31c947b0dac0)，公开配方的 DMG SHA-256 为 `66d3c965b5a8af4d38257b1499e65a64cd8018fc4b890d710937a2841cfb6b5a`。
