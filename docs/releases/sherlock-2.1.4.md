# EWork Odyssey 2.1.4

## 中文

- 剧院座位 · 同场观众可以看到彼此的分身入座、换座和回到原位。重新连接或更换主持人后，座位也会重新同步。
- 小镇导览 · 升级到 2.1.4 后首次进入主界面时，会再播放一次小镇导览。点「进入小镇」即可打开地图。
- 小镇顶栏 · 缩小积分与右侧展开按钮之间的空隙，保留各自的点击区域。
- 首页演示 · 九个示例减少了重复点击和输入完成后的等待，保留原有的鼠标移动和文字输入速度。
- 创建应用 · 文档比对原型的尺寸、文件入口和差异筛选位置更接近成品。首次生成时一并完成 AI 分析，方便对照原型和最终界面。
- 搭建工作台 · 行情面板默认使用新浪财经，添加后即可看到长江电力的行情。切换自选股，面板会跟着更新。
- 工作台联动 · 搭建时直接拖动端口连线，连好后就能查看效果。生成多页工作台时，切换页签即可浏览结果，省去逐个选中组件的步骤。
- 笔记与表格 · 笔记演示保留图表、行情和一次环比纠错，省去重复总结。表格分析在滚动时保留来源选区，方便追溯数据。
- 演示文稿 · 编辑演示集中在同一页上标注并修改一张图，便于比较修改前后的效果。
- 制作与生成 · 制作 PPT 和生成研报时，省去回看附件和分段回复之间的重复等待。编辑海报时，已聚焦的输入框可以直接输入。

## English

- Theater seating · See one another’s avatars sit down, change seats and return to their seats during a screening. Seats sync again after a reconnect or a change of host.
- Town tour · The first time you reach the home screen after upgrading to 2.1.4, the town tour plays once more. Select Enter town to open the map.
- Town toolbar · Your points and the button that opens the right panel now sit closer together. Both keep their original click areas.
- Home screen demos · All nine demos skip redundant clicks and shorten the wait after typing. Pointer movement and typing keep their previous pace.
- App creation · The document comparison prototype now matches the finished app more closely in size, file controls and filter placement. The first build includes AI analysis, so you can compare the prototype with the result right away.
- Building a workspace · The quotes panel in the demo now uses Sina Finance by default and shows China Yangtze Power as soon as you add it. Select another stock in the watchlist to update the panel.
- Workspace interactions · Drag directly between ports to connect components and see the result. The multi-page workspace demo switches tabs to show each page without selecting components one by one.
- Notes and spreadsheets · The notes demo keeps the chart, quotes and a month-over-month correction and skips a repeated summary. The spreadsheet demo keeps the source range selected as it scrolls.
- Presentation editing · The demo marks up and edits one image on the same slide so you can compare it before and after the change.
- Slides, reports and posters · The slides and research report demos skip a second look at attachments and repeated pauses between replies. The poster demo starts typing as soon as the text box has focus.

## 发布验证

构建提交为 `8f3121ba952496aabecea3a4257279f05cb1cadb`。macOS 标准与兼容通道、Windows x64 Dev、Linux x64 和 ARM64 已开放 2.1.4。设置中的「关于」页与五份线上更新清单逐条匹配，中英文各 10 条。

已看过 2.1.3 导览的用户首次进入 2.1.4 主界面时会看到小镇视频。三端点击「进入小镇」都能打开地图。使用同一配置再次启动时，导览不再弹出。右栏收起时积分与展开按钮相距 8 像素。剧院中双方都升级后可互相看到换座。

### 差分下载

以下数字以 MiB 为单位。客户端有上一版安装包时可复用相同片段。Linux 的新索引内嵌在 AppImage 中，旧索引从本机读取。Mac 和 Windows 在需要补取旧索引时参考「含新旧索引」一列。缓存缺失或校验失败时仍可下载完整包。

| 从 2.1.3 升级 | 变化的数据 | 含新索引 | 含新旧索引 | 完整包 | 含新索引占比 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mac 标准通道 | 16.78 | 17.67 | 18.57 | 894.94 | 1.97% |
| Mac 兼容通道 | 23.51 | 24.48 | 25.44 | 976.90 | 2.51% |
| Linux x64 | 23.53 | 24.43 | 24.43 | 870.58 | 2.81% |
| Linux ARM64 | 23.39 | 24.28 | 24.28 | 865.97 | 2.80% |
| Windows Dev x64 | 21.91 | 22.71 | 23.50 | 803.69 | 2.83% |

使用 2.1.0 至 2.1.3 的正式归档，在本地验证了 20 条差分路径。从公开地址分段取回五个通道的数据后，重建文件均与发布包逐字节相同。Windows Dev 另验证了从 2.1.2、2.1.0 和 2.0.1 重建。

Windows 11 ARM 虚拟机上的 x64 Dev 客户端通过签名清单从 2.1.3 升级，下载了 21.91 MiB 差分数据，保留原配置并自动重启，未触发完整包回退。安装器和主程序均无 Authenticode 签名，Windows 正式通道保持关闭。

### Mac 安装提示

标准包使用 Developer ID 签名，兼容包仍使用旧版签名。此次按要求跳过 Apple 公证。带下载隔离标记的公开 DMG 及其中的应用均未通过本机 Gatekeeper 检查，浏览器下载和 Homebrew 新装可能受阻。

Homebrew Cask 已同步到 [2.1.4](https://github.com/awake-ai-lab/homebrew-tap/commit/684d47befb98f7697f25058ffaa69976d6b3bd99)。DMG 的 SHA-256 为 `3cfc84fc137562e0a184eb7445ae98e50a6440040f3369887a2ef8bf9ab81170`。
