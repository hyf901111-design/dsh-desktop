# EWork Odyssey 2.0.5

## 中文

- 保卫特洛伊 · 从应用列表进入《伊利亚特篇》。从城墙防守切换到木马夜袭，最后接应城外大军。旧版战役进度会保留。
- 夜袭指挥 · 扮演奥德修斯，点击地面移动，用文字或连续语音指挥五名同伴。可以让队友分头侦察、设伏、包扎伤员，再合力转动绞盘。自由军令、语音识别和角色配音需要联网。
- 守军应变 · 巡卫会辨认喊声、盘问口令，遇伏时根据援手和伤势决定追击还是退守。避开岗楼视线，留意警钟和开门声。
- Siren beta · 在 Mac 上可以按名称打开已上架的应用，指着控件询问，再说「点这个」。遇到同名选项可按编号选择。跨页操作会等待目标页面加载并复核结果。
- 聊天 · 撤回自己的文字消息后可重新编辑，已有草稿会保留。重新发送前会核对提及的联系人和原引用。
- 首页与下载 · 修复快速翻页后应用入口偶尔无法点击的问题。新版下载页集中展示 Mac、Windows Dev 和 Linux，并区分 Linux 的 x86_64 和 ARM64 安装包。

## English

- Defend Troy · Open the Iliad campaign from your apps. Defend the walls, slip out of the wooden horse after dark, then let the Greek army into the city. Your previous campaign progress carries over.
- Night raid · Play as Odysseus. Click to move and give five companions typed or continuous voice orders. Scout separate routes, set an ambush, treat wounds and operate the winches together. Free-form orders, speech recognition and character voices require an internet connection.
- City guards · Sentries investigate shouts, challenge strangers and weigh wounds and nearby support before chasing or falling back. Avoid tower sightlines and listen for bells and winches.
- Siren beta · On Mac, open an available app by name, point to a control and ask about it, then say “click that.” Pick a number when names match. Siren waits for the destination view and checks the result.
- Chat · Edit your own recalled text without losing the current draft. Mentions and quoted messages are checked before you send again.
- Home and downloads · Fixed app shortcuts that could stop responding after quick page changes. The new download page lists Mac, Windows Dev and Linux, with separate Linux packages for x86_64 and ARM64.

## 发布验证

三端客户端均由提交 `b0e63f497c69b983eb93e658cc420d1ce2b23504` 构建。发布后的脚本和说明调整不改变已发布二进制。

- Mac 两个通道均验证了 Developer ID 签名、ZIP 解包与应用完整性。本版按要求跳过 Apple 公证。带下载标记的 DMG 和其中的应用均被 Gatekeeper 判定为未公证，首次打开可能被拦截。公开下载的 DMG 与签名归档逐字节一致，核对应用可执行文件、签名资源及 CDHash 后，在本地验收副本复测主界面和聊天入口。
- Windows x64 在 Windows 11 ARM 虚拟机中从 2.0.4 原地安装升级并保留原配置。沿用 Dev 预览通道，更新清单通过 Ed25519 验签。安装器没有 Authenticode 签名，Windows 稳定通道保持关闭。
- Linux x64 和 ARM64 都在独立的 X11 环境中解包运行 AppImage。x64 另在统信 UOS 验证了旧安装方式下的覆盖安装。2.0.5 只分发 AppImage。原 Debian 包用户需先退出旧版，手动打开同架构 AppImage，保留原配置目录。[迁移说明](https://updates.evanarts.com/download/ework-odyssey?guide=1)
- 三端都核对了应用主界面、聊天入口与双语更新日志。模型请求用隔离的上游测试服务核对。未执行生产账号联调或在线整包升级重启。
- [统一下载页](https://updates.evanarts.com/download/ework-odyssey) 的中英文入口已核对。公开更新清单和固定下载入口禁用缓存，版本文件允许长期缓存。分段下载返回 HTTP 206，响应范围及内容与归档一致。

## 差分更新

以 2.0.4 发行文件为基线，从公开地址请求增量数据，五个重组文件的 SHA-512 均与 2.0.5 构建归档一致。已缓存旧索引时参见「含新索引」列，缺失时参见「含新旧索引」列。Linux 索引内嵌于 AppImage。占比按含新索引的流量计算，不含协议开销。

| 从 2.0.4 更新 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 占完整包 | 分段请求数 |
|---|---:|---:|---:|---:|---:|---:|
| Mac 标准版 | 17.28 | 18.16 | 19.03 | 881.55 | 2.06% | 189 |
| Mac 兼容版 | 24.10 | 25.05 | 25.99 | 963.50 | 2.60% | 190 |
| Windows Dev x64 | 27.94 | 28.73 | 29.51 | 790.25 | 3.64% | 38 |
| Linux x64 AppImage | 30.92 | 30.92 | 30.92 | 866.13 | 3.57% | 42 |
| Linux ARM64 AppImage | 14.91 | 14.91 | 14.91 | 853.42 | 1.75% | 25 |

保留 2.0.4 两个 Mac ZIP、2.0.3 初版和修订版的四个 Mac ZIP 及对应索引。Windows Dev 保留 2.0.4 预览安装器和历史差分索引。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/c377a0ed62faa0a0eb5586a72173220bb76c5a0c) 已同步到 2.0.5，DMG 的 SHA-256 为 `904edd611a048b05368f35cd860dc55774357909c34164353733b2596247661c`。
