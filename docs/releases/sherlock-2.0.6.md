# EWork Odyssey 2.0.6

## 中文

- 保卫特洛伊 · 战役改为两章。第一章从木马中出发，随奥德修斯夜袭特洛伊。第二章转到特洛伊城邦阵营，守卫王宫。开场会提示当前阵营和目标。
- 夜袭操控 · 用 WASD 移动，鼠标瞄准，按住蓄力、松开发箭，近身点按挥刀。滚轮缩放，点击头像跟随队友。留意命中、受阻和警戒星级的变化。
- 四人小队 · 通过文字或语音指挥医生、刺客和大力士。每局城门方位和沿途任务会变，派谁去引敌、清障、救援或合力开门，由你决定。自由指挥、语音识别和队友配音需要联网。
- 王宫保卫战 · 敌军从同一座城门涌入，沿三条街道进攻王宫。观察各路兵力，调配防守，抵御五波进攻。
- 会话 · 根据第一条具体需求生成标题，减少标题截断和会话底部留白。继续修改图片、分镜或视频时会沿用前文要求。
- Windows Dev · 更新时遇到程序目录短暂占用，安装器会等待并重试。若切换失败，会保留旧版并提示错误代码。

## English

- Defend Troy · The campaign now has two chapters. Emerge from the wooden horse with Odysseus for a night raid, then switch sides to defend the Trojan palace. Each chapter opens with your faction and objective.
- Night raid · Move with WASD. Aim with the mouse, hold to draw, release to shoot and click at close range to strike with a blade. Zoom with the wheel or select a portrait to follow a companion. Watch for hits, blocked shots and alert stars.
- Four-person squad · Give typed or spoken orders to the healer, assassin and strongman. Gate locations and encounters vary. Choose who draws out guards, clears a path, treats wounds or opens the gate together. Free-form orders, speech recognition and companion voices require an internet connection.
- Palace defense · Troops enter through a single gate and split across three streets. Watch where they gather and reposition your defenses to hold the palace through five waves.
- Chats · Titles reflect the first specific request and are less likely to be cut off. Chats have less empty space at the bottom. Follow-up edits to images, storyboards and videos use the earlier conversation.
- Windows Dev · The installer waits and retries when the app folder is temporarily locked. If the switch fails, the installer keeps the previous copy and reports the error code.

## 发布验证

三端均从本地 `main` 的 `9ea7fd6ae3b2c41c130f33d4c60eb07b95319575` 构建。发布后的验收记录和 R2 清单更新不改变已签名的发布清单或安装包。

- macOS Apple Silicon 的标准版和兼容版已核对 Developer ID 签名、解包结果及应用完整性。公开下载的 DMG 与原始签名归档逐字节一致。按要求跳过 Apple 公证。Gatekeeper 将带下载标记的 DMG 和映像内的应用均判为未公证，直接启动未进入主界面，首次打开可能被系统拦截。确认应用可执行文件、签名资源和 CDHash 与本地安装副本一致后，使用该安装副本复测主界面、聊天和双语日志。
- Windows x64 继续使用 EWork Odyssey Dev。更新清单通过 Ed25519 验签，安装器和应用未签 Authenticode，Windows 稳定通道仍未启用。Windows 11 ARM 虚拟机上的普通用户分别从 2.0.1 和 2.0.5 原地升级，覆盖含空格路径和安装目录短暂占用的情形。另用 2.0.5 客户端从公开更新源下载，完成差分、安装和自动重启。原路径、用户数据标记、快捷方式和新版安装器缓存均通过核对。
- Linux x64 和 ARM64 仅发布 AppImage。两个架构均在独立 X11 环境中解包运行 AppRun，x64 另在统信 UOS 的 DDE/KWin 环境核对窗口、输入法、剪贴板和聊天入口。使用旧 Debian 安装包的用户请先退出应用，再手动打开同架构的 AppImage，参见[迁移说明](https://updates.evanarts.com/download/ework-odyssey?guide=1)。
- 三端均检查主界面、聊天入口、《保卫特洛伊》和“设置 → 关于”的中英文日志。两种模型的请求和身份提示由实际客户端接入隔离测试服务验证，未使用真实账号调用生产模型。发布前通过 346 项聚焦检查。Mac 和 Linux 的在线升级验证覆盖归档和差分重建，未执行整包覆盖升级。
- [统一下载页](https://updates.evanarts.com/download/ework-odyssey)已核对中英文下载与安装说明。16 条版本文件、索引和下载路径均核对了响应大小、缓存策略、SHA-512 和单段 Range。四条桌面更新源和 Windows Dev 签名清单均已确认版本为 2.0.6。

## 差分更新

从 2.0.5 更新至 2.0.6，另列 Windows 从 2.0.4 和 2.0.1 更新的结果。逐条使用旧归档和公网分段重建，并与新版完整归档核对 SHA-512 和文件内容。Linux 的索引位于 AppImage 内。Windows 2.0.5 客户端实际报告下载 23,556,169 字节增量数据，全程未切换为整包下载。表中占比按含新索引的下载量计算。

| 更新路径 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 占完整包 | 分段请求数 |
|---|---:|---:|---:|---:|---:|---:|
| Mac 标准版 | 15.47 | 16.35 | 17.23 | 881.59 | 1.85% | 195 |
| Mac 兼容版 | 21.91 | 22.86 | 23.80 | 963.53 | 2.37% | 198 |
| Windows Dev x64 | 22.46 | 23.25 | 24.03 | 790.27 | 2.94% | 42 |
| Linux x64 AppImage | 23.14 | 23.14 | 23.14 | 866.01 | 2.67% | 85 |
| Linux ARM64 AppImage | 24.25 | 24.25 | 24.25 | 853.30 | 2.84% | 78 |
| Windows Dev x64（从 2.0.4） | 29.33 | 30.12 | 30.90 | 790.27 | 3.81% | 57 |
| Windows Dev x64（从 2.0.1） | 43.85 | 44.63 | 45.41 | 790.27 | 5.65% | 90 |

已核对滚动清理后的下载状态。保留历史 Mac ZIP 和差分索引、Windows Dev 的 2.0.5 回退安装器以及所有 57 个 Windows 差分索引。归档 2.0.4 旧预览安装器后，重新验证了从 2.0.4 升级的差分重建。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/53d712f474e472aa4380952af18c1d849a79325a) 已同步到 2.0.6。DMG 的 SHA-256 为 `5345020fcf487d0584f2b5b75d90e7be278fce4dce1e7aa889e1eaa53a47f727`。
