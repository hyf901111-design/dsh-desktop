# EWork Odyssey 1.8.2

适用于 Apple Silicon Mac。

## 中文

- **创建应用** · 工作区生成应用源码时会显示蓝色呼吸光。修改现有应用时，如果模型只说明计划便结束，客户端会在原任务中自动接续一次。接续后任务仍未完成时，会说明当前进度。
- **应用欢迎页** · 从左侧入口打开尚未绑定会话的欢迎页时，隐藏顶栏的会话页签和展开按钮。打开已有项目或创建会话后即可切换页签。
- **表格和演示文稿用例** · 文件拖到工作区后才显示松手导入提示。松手导入后，演示继续播放。表格用例框选现金流调整明细后，右侧输入框会显示对应坐标。
- **断线重连** · 模型连接中断时，原任务会自动尝试重连，最多五次。进度显示为灰色状态行。五次均失败时，会在正文说明情况并提供「继续任务」入口。
- **上下文压缩** · 自动压缩开始时显示进度，完成后在对话里保留「上下文已自动压缩」提示。

## English

- **App creation** · The workspace border pulses blue while app source code is streaming. If the model ends an app-editing turn after giving only a plan, the client continues the same task once and reports its progress if work is still pending.
- **App welcome screens** · Opening a welcome screen from the sidebar hides the conversation tabs and their toggle until an existing project or a new session is opened.
- **Spreadsheet and presentation demos** · Drop hints appear when the file reaches the workspace. Playback continues after import. The spreadsheet demo shows the cash-flow selection coordinates in the right-hand composer.
- **Connection recovery** · An interrupted model request reconnects within the original task up to five times. A muted status line shows progress. If all five attempts fail, a message explains what happened and offers to continue the task.
- **Context compaction** · The conversation shows when automatic compaction starts and keeps a status line after completion.

## 发布范围

本版提供 macOS Apple Silicon 安装包、标准更新和旧签名兼容更新。安装包使用既有签名身份，本次跳过 Apple 公证。

## 发布验证

- 构建提交为 `b05200ed02d228f63c8327878a59cb6ada401e18`。90 项正式发布检查和 TypeScript 类型检查通过；应用创建、演示拖放、对话重连和压缩状态亦完成相关聚焦复核。
- Apple Silicon 标准安装包和旧签名兼容桥均通过签名及完整性校验。标准客户端已在隔离配置中进入主界面，验证现有值保留、旧配置迁移及与 DSH Desktop 并存。
- 两个正式更新源均显示 1.8.2，内含中英文更新日志。下载入口通过文件名、缓存策略与单段 Range 核对。 [macOS Apple Silicon 安装包](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)
- 以已验证的 1.8.1 ZIP 和公开 blockmap 重建差分包。两个通道均使用单段 Range/206，合成包 SHA-512 与签名构建一致。

| 通道 | 传输字节 | 复用字节 | Range 请求 |
| --- | ---: | ---: | ---: |
| 标准通道 | 90,397,276 | 949,842,063 | 250 |
| 旧签名兼容通道 | 143,775,950 | 982,965,365 | 385 |

- Homebrew Cask 已同步并核验。DMG 的 SHA-256 为 `bcc598df378386a8cdb0c2c51eb390a78d5fdefc0b2ebc1cd7b7c3c328ea60e9`。 [软件源提交](https://github.com/awake-ai-lab/homebrew-tap/commit/dab89492410fc4637b8731620629a97432a79dda)
- R2 精确清理 1.8.0 的 5 个版本资源，已复核保留的 1.8.1 和 1.8.2 资源。
