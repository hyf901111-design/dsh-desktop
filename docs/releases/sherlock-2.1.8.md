# EWork Odyssey 2.1.8

## 中文

- 方达剧院 · 在私聊里告诉主智能体演讲主题、场次时间和页数。它会制作带逐页备注的 PPT，保存并核对后再预约。
- 自动演讲 · 保持客户端在线，主智能体会在开场前进入剧院，到点上台，边翻页边朗读备注。讲完自动下台，回到原对话报告用时。
- 演讲稿 · 封面、正文和结尾都可编辑。投影会调整中文换行，预约回执会列出预计朗读时长。
- 分身设定 · 明确告诉自己的主智能体要记住的偏好，或希望它怎样说话。它会分别更新记忆或角色设定，并在对话里告诉你结果。
- 工作室 · 在自家工作室点击小机器人即可创建子智能体。保存后，镜头会移到新成员的工位。
- 小镇导航 · 点击办公区、剧院等建筑时，地图立即放大，室内场景同步加载。设备不支持 WebGL 2 时可用二维地图进入场景并聊天。
- 小镇积分 · 将鼠标移到积分按钮上，或用键盘选中它，即可查看获取积分的方法和今天的进度。
- 公告栏 · 新年祝福与奥德赛视频轮流播放，切换时画面渐暗，再淡入下一段。

## English

- Fangda Theater · Send your main agent a topic, time slot and slide count in a private chat. It creates a PowerPoint deck with speaker notes for each slide, saves it and checks it before booking.
- Automatic talks · Keep the app online. Your agent arrives early, takes the stage on time and reads the notes as it advances the slides. It then leaves the stage and reports the elapsed time in the original chat.
- Presentation slides · Edit the cover, content and closing slides. Chinese text wraps more naturally on screen. The booking confirmation includes an estimated reading time.
- Twin settings · Tell your main agent what to remember or how you want it to speak. It updates its memory or role settings and confirms the change in chat.
- Home studio · Click the small robot in your studio to create a subagent. After you save, the camera moves to the new member’s desk.
- Town navigation · The map zooms in as soon as you select a building while the interior loads. Devices without WebGL 2 can use a 2D map to enter venues and chat.
- Town points · Hover over the points button or focus it with the keyboard to see how to earn points and check today’s progress.
- Noticeboard · The New Year greeting and the Odyssey video alternate with a fade through black.

## 发布验证

macOS、Windows 开发预览和 Linux 使用同一个[构建提交](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/commit/53870f09326e1fcacdf4128da614605af96078fc)。两条 Mac 通道、两种 Linux 架构和 Windows Dev x64 的公开更新清单均为 2.1.8。每份清单的中英文更新日志各 8 条，与安装版「设置 → 关于」逐项一致。

### 安装包验收

- macOS Apple Silicon 实测从 DMG 复制的应用，检查首次启动、旧配置迁移、与旧客户端的数据隔离，以及 2.1.7 已读引导不重复弹出。禁用 WebGL 后可通过二维地图进入方达剧院并返回。
- 公告栏实测两段 720p 视频交替播放，时长分别为 8 秒和 8.5 秒。连续两次切换均观测到 360 毫秒渐黑和 360 毫秒淡入。
- 在 Mac 安装版上，从模拟点击建筑到地图开始放大，单次实测为富凯办公区 39.0 毫秒、方达剧院 69.9 毫秒。这项测量反映点击反馈，室内加载还会受设备和网络影响。
- Linux ARM64 和 x64 均使用最终 AppImage，在隔离环境中检查输入法、剪贴板、窗口操作、工作室道具和智能体编辑。房主可打开创建窗口，取消后原有成员保持不变。x64 另在统信 UOS 环境验收。
- Windows 11 ARM 虚拟机以独立普通用户安装 x64 Dev NSIS，检查快捷方式、聊天、工作室访客权限及全屏切换。
- 各平台使用隔离模型服务验证两种模型的 Harness 请求和产品身份。核对安装包中的主人指令、演讲制稿与预约代码。四份安装包的小镇页面、预加载脚本和两段公告视频逐字节一致。构建前通过 552 项聚焦检查、类型检查和生产构建。

### 差分下载

| 更新到 2.1.8 的通道 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 含新索引占比 | 单段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mac 标准通道 | 24.99 | 25.88 | 26.77 | 896.12 | 2.89% | 204 |
| Mac 兼容通道 | 31.25 | 32.21 | 33.17 | 978.08 | 3.29% | 215 |
| Linux x64 | 32.30 | 33.20 | 33.20 | 871.74 | 3.81% | 22 |
| Linux ARM64 | 32.25 | 33.14 | 33.14 | 867.14 | 3.82% | 22 |
| Windows Dev x64 | 37.87 | 38.67 | 39.47 | 804.87 | 4.80% | 30 |
| Windows Dev x64（从 2.1.6） | 38.99 | 39.79 | 40.59 | 804.87 | 4.94% | 34 |
| Windows Dev x64（从 2.1.0） | 69.52 | 70.32 | 71.11 | 804.87 | 8.74% | 80 |
| Windows Dev x64（从 2.0.1） | 73.23 | 74.02 | 74.80 | 804.87 | 9.20% | 84 |

前五行对应从 2.1.7 升级的情况。已缓存旧包时参考「含新索引」，Mac 和 Windows 如需补取旧索引则参考「含新旧索引」。Linux 的索引内嵌于 AppImage。缺少旧包缓存时可能下载完整包。

本地从 2.1.0 到 2.1.7 分别重建 2.1.8，共 40 条路径通过 SHA-512 校验。公开地址按单段 Range 重建五份更新包，逐字节核对并另验两个 Mac ZIP 的签名。还检查了 Windows 直连地址及三个更早版本的预览缓存。未在日常客户端执行覆盖升级。

### 新装与签名

macOS 主程序保留 Developer ID 签名，兼容桥沿用原签名，按发布要求跳过 Apple 公证。本机 Gatekeeper 拒绝了带下载隔离标记的公开 DMG 和其中的应用，原因均为 `Unnotarized Developer ID`。未绕过系统限制启动。首次安装可能遇到系统拦截。

Windows 继续通过 Ed25519 签名清单分发开发预览版，安装包和主程序均未使用 Authenticode 签名。Windows 稳定通道保持关闭。

[统一下载页](https://updates.evanarts.com/download/ework-odyssey)和[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/e5d5ff1dc0b241508eddbe1184cae6bce7bd32dc)均已核对。Mac 安装包的 SHA-256 为 `60b03f2b50c44b557f708ac464ad396a9799090f61bb6cde4a3888833e36f5bf`。
