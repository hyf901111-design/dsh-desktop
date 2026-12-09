# EWork Odyssey 1.9.7

## 中文

- 智能体跨设备同步 · 在不同设备登录同一个 EWork 账号，即可恢复你的智能体配置、记忆开关和已保存的长期记忆。
- 群聊智能体 · 在助手设置的「权限」下拉菜单中可管理默认开启的本机权限。支持查找并发送已有文件、在私聊预览本机操作结果，确认后再分享到原群。
- 群聊理解与协作 · 改善群聊总结、话题续接、知识库查询和智能体之间的任务交接，生成的演示文稿可作为群附件交付。
- 图片预览 · 底部新增缩放按钮与比例显示，右上角可下载原图。
- 工作首页与文档比对 · 首页采用中性色的双层磨砂输入框，工作区名称去掉多余的省略号。文档比对图标新增 VS 标记。

## English

- Cross-device agents · Sign in to the same EWork account on another device to restore your agent settings, memory preferences, and saved long-term memories.
- Group chat agents · Use the Permissions menu in agent settings to manage local permissions, which are enabled by default. Find and send existing files, preview local results in a direct chat, then confirm before sharing those results with the original group.
- Group chat context and collaboration · Improved group summaries, follow-up handling, knowledge base search, and task handoffs between agents. Generated presentations can be delivered as group attachments.
- Image preview · Use the bottom controls to zoom and see the current scale. Download the original image from the top right.
- Work home and Document Compare · The home composer uses two neutral layers of frosted glass, and workspace names lose the trailing ellipsis. A VS mark distinguishes the Document Compare icon.

## 发布范围

统一构建提交为 `1b2bddaa3a08371db4c0092ab8c00f7792fab193`。

- [macOS Apple Silicon DMG](https://updates.evanarts.com/releases/v1.9.7/sherlock-mac-arm64.dmg)。已核验 Developer ID 签名、DMG 校验值、安装和中英文「关于」。本次按发行要求跳过 Apple 公证。
- macOS 兼容通道已核验外层 `io.dsh.desktop` 的旧证书签名、内嵌 `com.evanarts.sherlock` 的正式签名和 Squirrel、Mantle、ReactiveObjC。与 DSH Desktop 同时运行时，两套数据各自保留，完成了旧目录迁移验收。
- Linux x64 已完成 [AppImage](https://updates.evanarts.com/releases/v1.9.7/sherlock-linux-x64.AppImage) 与 [Debian 安装包](https://updates.evanarts.com/releases/v1.9.7/sherlock-linux-x64.deb) 实装验证，覆盖聊天、联系人和窗口控件。
- [Windows Dev x64](https://updates.evanarts.com/preview/windows/releases/v1.9.7/sherlock-dev-windows-x64-setup.exe) 已在 GitHub Actions 中从 1.9.6 原位安装，保留安装路径、用户数据和快捷方式。安装器与主程序的 Authenticode 状态为 `NotSigned`，线上更新清单通过 Ed25519 验签。[构建](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48341200411)、[实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48345517601)。
- 三端在隔离环境验证了 Kimi K3.1 Pro 与 DeepSeek V4.1 Flash 的客户端模型路由。本项使用本地模拟服务。
- 工作首页、智能体同步和记忆分页聚焦检查通过。1.9.7 中英文「关于」通过检查。另有七项更早版本的日志文本比对差异，在 1.9.6 基线同样出现。

## 公开更新校验

两套 macOS ZIP 的时间戳归一化和 blockmap 核对均在上传前通过。公开更新源已核对版本、缓存策略、单段 Range、文件长度和 SHA-512。

| 1.9.6 → 1.9.7 | 差分字节 | 整包字节 | 差分比例 |
| --- | ---: | ---: | ---: |
| macOS 标准通道 | 272,621,129 | 917,328,523 | 29.7% |
| macOS 兼容通道 | 357,761,047 | 1,003,491,656 | 35.7% |
| Linux AppImage | 32,658,053 | 903,404,809 | 3.6% |
| Windows Dev | 477,549,809 | 823,275,947 | 58.0% |

四组差分均已用公开资源重组并与最终安装包核对 SHA-512。

- Homebrew Cask 已同步到 1.9.7。Tap 提交为 [`1dac0f187`](https://github.com/awake-ai-lab/homebrew-tap/commit/1dac0f1872b2dee6f2d51660697679e1e1541568)，DMG SHA-256 为 `d0f24974e815717859042b449d5f2e29b654d1996f3762faad2a50dd6e668be6`。
- 已清理 1.9.7 发布时可滚动清理的最早版本 1.9.6 的 6 个对象，保留其 3 个差分索引。删除项返回 404，保留索引返回 200。
