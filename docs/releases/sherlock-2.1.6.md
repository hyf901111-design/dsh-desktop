# EWork Odyssey 2.1.6

## 中文

- 子智能体设置 · 在自己的工作室点击悬浮的子智能体，即可打开聊天里的设置，修改名字、头像和角色指令。保存后，工作室会同步更新。
- 工位操作 · 点击姓名牌拉近工位，点击显示屏进入奥德赛。到访他人的工作室时，访客无法修改主人的子智能体。
- 小镇外框 · 进入工作室、书房或办公区的显示屏时，保留小镇顶栏、左侧导航和应用区圆角。顶栏显示当前电脑的名字，可直接返回小镇。
- 显示器居中 · 显示器按顶栏下方的可用区域居中。调整窗口大小或连续进入多层屏幕时，画面、按钮和弹出菜单保持对齐。
- 小镇导览 · 升级到 2.1.6 后首次打开主界面时可再看一次小镇介绍。选择「进入小镇」即可打开地图。

## English

- Subagent settings · Select a floating subagent in your studio to open its Chat settings. Edit its name, avatar or instructions and the studio refreshes when you save.
- Workstation controls · Select a nameplate to zoom in or a monitor to open Odyssey. Visitors cannot edit the owner's subagents.
- Town window · The title bar, sidebar and rounded workspace stay visible when you enter a monitor in the studio, study or office. The title bar shows whose computer you are using and lets you return to town.
- Monitor alignment · The monitor is centered below the title bar. Buttons and menus stay aligned as you resize the window or enter another screen.
- Town tour · The tour plays once when you first open the home screen after upgrading to 2.1.6. Select Enter town to open the map.

## 发布验证

三端使用构建提交 `bca11049a5db4fd963c5d0fe2d3f64fb21587947`。macOS 标准和兼容、Windows x64 Dev、Linux x64 和 ARM64 五条更新通道均已开放 2.1.6。公开更新清单与「设置 → 关于」逐条核对，中英文各 5 条。

### 工作室与显示屏

在自己的工作室点击悬浮形象，可以用聊天应用的原有设置修改子智能体。点击姓名牌拉近工位，点击屏幕打开电脑。访客不能在他人的工作室编辑子智能体。

Mac 正式包在浅色和深色下均从电脑返回原工位，再点击子智能体更名。保存后，原工作室的姓名牌、电脑归属和聊天设置都显示新名字，另两位子智能体保持原状。使用隔离测试账号和本地服务，未修改真实用户资料。

进入显示屏后，顶栏显示小镇、电脑名称和「返回小镇」。外侧保留左栏和圆角。原小镇顶栏上的其他操作可在返回后使用。显示面板相对顶栏下方可用区域居中，内层客户端与显示面板对齐。Mac 两种主题实测横纵方向最大中心偏差为 0.000061 个 CSS 像素。在 1380 × 900 的窗口中，显示区左右各留 73.67 像素，上下各留 45.39 像素。机身下边框带指示灯，较厚，靠近应用区底边。浏览器另验了窗口缩放、嵌套进入、多页工作室和访客权限。

三端均使用已看过 2.1.5 介绍的配置启动，首次进入主界面显示小镇导览。选择「进入小镇」打开地图，同一配置重启不再弹出。

### 差分下载

| 2.1.5 → 2.1.6 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 含新索引占比 | 单段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mac 标准通道 | 14.30 | 15.20 | 16.09 | 895.16 | 1.70% | 178 |
| Mac 兼容通道 | 20.40 | 21.36 | 22.32 | 977.12 | 2.19% | 188 |
| Linux x64 | 22.09 | 22.99 | 22.99 | 870.80 | 2.64% | 28 |
| Linux ARM64 | 21.50 | 22.40 | 22.40 | 866.20 | 2.59% | 22 |
| Windows Dev x64 | 20.06 | 20.86 | 21.66 | 803.93 | 2.59% | 29 |
| Windows Dev x64（从 2.1.4） | 29.52 | 30.32 | 31.12 | 803.93 | 3.77% | 24 |
| Windows Dev x64（从 2.1.0） | 73.30 | 74.09 | 74.89 | 803.93 | 9.22% | 81 |
| Windows Dev x64（从 2.0.1） | 76.92 | 77.72 | 78.50 | 803.93 | 9.67% | 79 |

前五行是从 2.1.5 更新的数据。已缓存旧包时，参考「含新索引」一列。Mac 和 Windows 若还需下载旧索引，参考含新旧索引一列。Linux 的索引内嵌于 AppImage。缺少旧包缓存时可能下载完整包。

本地从 2.1.0 至 2.1.5 验证 30 条升级路径。通过公开地址按单段 Range 请求重建五份更新包，逐字节比较并核对 SHA-512，两份 Mac ZIP 解压后另验签名。还复核了 Windows 的直连地址和三个更早版本的缓存。未做全量覆盖升级测试。

### 新装与签名

Mac 标准包使用 Developer ID 签名，兼容包保留旧版签名。本版按要求跳过 Apple 公证。在本机给公开下载包加上下载隔离标记后，DMG 和应用均未通过 Gatekeeper 评估，浏览器下载或 Homebrew 新装可能受阻。

Windows 沿用 Dev 预览通道和签名更新清单。安装程序及主程序均无 Authenticode 签名，Windows 正式通道未启用。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/5ae8aab9b7f1f85c326c00a2bbd151234ef18363) 已更新至 2.1.6。公开文件和 Homebrew 解析结果均与安装包一致。DMG 的 SHA-256 为 `3ba1d7f0b328426115a27dd21443bd1b9bba7b46ea9366f08afc26e9eac780f1`。
