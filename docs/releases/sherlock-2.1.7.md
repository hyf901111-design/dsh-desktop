# EWork Odyssey 2.1.7

## 中文

- 临时工位 · 易方达组织内没有固定工位的成员，可以在数字富凯点击空位入座、使用电脑，也可以换座或离座。
- 返回上一层 · 从电脑退回刚才的办公区、书房或工作室。点击「返回小镇」可从任意一层直接回到小镇导航页。
- 显示器画面 · 按完整外框居中，保留屏幕内圆角。修复返回时画面错位、短暂露白和镜头跳动。
- 探索与输入 · 探索页、分身编辑和设置菜单跟随当前屏幕。输入或粘贴多行文字时，光标和正在编辑的内容保持可见。
- 用户管理 · 管理员生成邀请码时可预选组织，新用户注册后自动加入。用户列表支持按客户端版本号升序或降序排列。
- 小镇导览 · 升级到 2.1.7 后首次进入主界面时，再次显示小镇新功能介绍。点击「进入小镇」即可打开地图。

## English

- Shared desks · E Fund members without an assigned desk can select a free seat in the office, use its computer, switch desks or leave.
- Back one level · Return to the office, study or studio you just left. Select Back to town to go straight to the town map from any computer.
- Monitor view · The entire monitor is centered, with rounded inner corners. Fixed a white flash and a jump in the camera when going back.
- Explore and typing · Explore, twin settings and menus stay inside the current screen. The cursor stays in view when typing or pasting multiple lines.
- User management · Admins can select an organization when creating an invite code. New users join it on registration. Sort users by client version in either direction.
- Town tour · The tour appears once on your first visit to the home screen after updating to 2.1.7. Select Enter town to open the map.

## 发布验证

三端使用构建提交 `159af4c9a877329347deed0920db4d4322987681`。macOS 标准和兼容、Windows x64 Dev、Linux x64 和 ARM64 五条更新通道均已开放 2.1.7。公开更新清单与「设置 → 关于」逐条核对，中英文各 6 条。

### 数字富凯的临时工位

易方达组织内已开放数字分身、在富凯没有固定工位的成员可点击空位入座并使用电脑。鼠标停在可坐的椅子上时，青白色光圈标出位置，并提示「坐到 A08 工位」或要换去的工位号。服务端保留已分配给同事的工位，包括同事暂时离开的座位。两人同时选择一个空位时，仅一人能入座。换座失败时保留原座。退出办公区释放工位，异常断线后约 15 分钟到期。在 Mac 正式包中，使用隔离账号点击空椅入座。点击显示器和「使用电脑」均可打开本人的客户端，离座后空位数从 38 恢复到 39。Linux 两种架构均实测换座。Windows 仅检查了临时工位控件，未在该端动态入座。

### 小镇电脑的两种返回方式

在 Mac 正式包中，点击「返回上一层」可回到原来的办公区或工作室。从第二层电脑返回时，保留外层电脑。「返回小镇」直接打开导航页，可见办公区、图书馆、麦当劳和剧场。三条「返回上一层」路径共采集 331 帧，未检出空白帧，过渡结束时的最大位置与尺寸误差为 0.01 个 CSS 像素。直接返回地图时会短暂显示 EFUND TOWN 标志。对亮度检测标出的 12 帧逐帧核对，均能看到标志。浏览器测试还覆盖了保存期间误点侧栏、取消保存后再次返回。

Mac 工作室在 1380 × 900 的窗口中，完整显示器外框距应用区顶部 28.41 像素，距底部 28.45 像素。客户端与屏幕玻璃的中心偏差小于 0.03 像素。

在办公区和嵌套电脑中打开「探索」，检查了内外侧栏入口、账号菜单和弹窗。用隔离配置检验嵌套电脑和工作室中的输入、换行、长文和中文组合输入。客户端与测试账号均未使用用户的日常会话。

### 管理台

管理员生成邀请码时可选组织。已验证注册时加入预选组织、旧邀请码兼容，以及按客户端版本号排序。管理台与消息服务均已使用本版源码部署，核对了 0056、0057 两项增量变更和接口响应。注册和并发选座使用隔离数据，未在生产环境创建测试用户或邀请码。管理台脚本和样式文件与构建产物一致。线上 HTML 多出 Cloudflare 注入的访问统计标签，已单独核对。

### 小镇导览

三端均使用已看过 2.1.6 介绍的配置启动，首次进入主界面显示小镇导览。选择「进入小镇」打开地图，同一配置重启不再弹出。

### 差分下载

| 更新到 2.1.7 的通道 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 含新索引占比 | 单段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mac 标准通道 | 15.75 | 16.64 | 17.53 | 895.17 | 1.86% | 188 |
| Mac 兼容通道 | 21.98 | 22.94 | 23.90 | 977.13 | 2.35% | 199 |
| Linux x64 | 23.26 | 24.16 | 24.16 | 870.81 | 2.77% | 21 |
| Linux ARM64 | 23.15 | 24.05 | 24.05 | 866.20 | 2.78% | 21 |
| Windows Dev x64 | 21.81 | 22.61 | 23.41 | 803.93 | 2.81% | 22 |
| Windows Dev x64（从 2.1.5） | 22.34 | 23.14 | 23.94 | 803.93 | 2.88% | 33 |
| Windows Dev x64（从 2.1.0） | 73.27 | 74.07 | 74.87 | 803.93 | 9.21% | 80 |
| Windows Dev x64（从 2.0.1） | 77.01 | 77.81 | 78.58 | 803.93 | 9.68% | 77 |

前五行是从 2.1.6 更新的数据。已缓存旧包时，参考「含新索引」一列。Mac 和 Windows 若还需下载旧索引，参考含新旧索引一列。Linux 的索引内嵌于 AppImage。缺少旧包缓存时可能下载完整包。

本地从 2.1.0 至 2.1.6 验证 35 条升级路径。通过公开地址按单段 Range 请求重建五份更新包，逐字节比较并核对 SHA-512，两份 Mac ZIP 解压后另验签名。还复核了 Windows 的直连地址和三个更早版本的缓存。未做全量覆盖升级测试。

### 新装与签名

Mac 标准包使用 Developer ID 签名，兼容包保留旧版签名。本版按要求跳过 Apple 公证。在本机给公开下载包加上下载隔离标记后，DMG 和应用均未通过 Gatekeeper 评估，浏览器下载或 Homebrew 新装可能受阻。

Windows 沿用 Dev 预览通道和签名更新清单。安装程序及主程序均无 Authenticode 签名，Windows 正式通道未启用。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/344e7a9fbea78f3e61a555745084c45698155603) 已更新至 2.1.7。公开文件和 Homebrew 解析结果均与安装包一致。DMG 的 SHA-256 为 `53654b1f9b54748239a85c39d70342f1a5a9699d2dee4601d76d817d5d8da177`。
